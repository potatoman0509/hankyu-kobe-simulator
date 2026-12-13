import * as THREE from 'three';
import {
  COVERAGE_WORLD_BOUNDS,
  isTileIntersecting5kmCoverage,
} from '../geo/coverage';
import {
  latLngToTile,
  latLngToWorld,
  tileToWorldBounds,
  worldToLatLng,
} from '../geo/projection';

export type MapLayerType = 'seamlessphoto' | 'std' | 'pale';

interface TileEntry {
  key: string;
  z: number;
  x: number;
  y: number;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  demGrid: Float32Array | null;
  gridSize: number;
  lastUsedFrame: number;
  textureLayer: MapLayerType;
  disposed: boolean;
}

const GSI_DEM_URL = (z: number, x: number, y: number) =>
  `https://cyberjapandata.gsi.go.jp/xyz/dem_png/${z}/${x}/${y}.png`;

const GSI_TEX_URL = (layer: MapLayerType, z: number, x: number, y: number) => {
  const ext = layer === 'seamlessphoto' ? 'jpg' : 'png';
  return `https://cyberjapandata.gsi.go.jp/xyz/${layer}/${z}/${x}/${y}.${ext}`;
};

// Reference peaks for accurate analytical fallback elevation (Rokko range, Kabutoyama, Mayasan, Osaka Bay)
const ROKKO_MAIN = latLngToWorld(34.7777, 135.2637); // 931m
const MAYA_PEAK = latLngToWorld(34.7332, 135.2043); // 702m
const KABUTO_PEAK = latLngToWorld(34.7764, 135.3304); // 309m
const NAKAYAMA_PEAK = latLngToWorld(34.842, 135.365); // 478m
const TAKATORI_PEAK = latLngToWorld(34.679, 135.136); // 328m
const BAY_CENTER = latLngToWorld(34.655, 135.32);

/**
 * Analytical fallback elevation model (meters) for the Hanshin / Rokko / Osaka Plain region.
 * Used immediately before GSI DEM tiles arrive and as offline fallback.
 */
export function sampleAnalyticalElevation(x: number, z: number): number {
  const gauss = (cx: number, cz: number, amp: number, sx: number, sz: number) => {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    return amp * Math.exp(-0.5 * (dx * dx + dz * dz));
  };

  let h = 4.0;
  // Rokko mountain range ridge
  h += gauss(ROKKO_MAIN.x, ROKKO_MAIN.z, 910, 5800, 3200);
  h += gauss(MAYA_PEAK.x, MAYA_PEAK.z, 660, 4200, 2600);
  h += gauss(KABUTO_PEAK.x, KABUTO_PEAK.z, 260, 2200, 1900);
  h += gauss(NAKAYAMA_PEAK.x, NAKAYAMA_PEAK.z, 430, 5200, 2800);
  h += gauss(TAKATORI_PEAK.x, TAKATORI_PEAK.z, 290, 2600, 2000);

  // Gentle slope from north-west hills toward Osaka Bay in the south
  const latLng = worldToLatLng(x, z);
  // Coastline roughly slopes from (34.675, 135.19) to (34.715, 135.42)
  const coastLat = 34.675 + Math.max(0, latLng.lng - 135.18) * 0.14;
  if (latLng.lat < coastLat - 0.008) {
    return 0; // Osaka Bay sea level
  }
  const distFromBay = Math.hypot((x - BAY_CENTER.x) / 14000, (z - BAY_CENTER.z) / 5500);
  if (distFromBay < 0.85 && latLng.lat < coastLat) {
    return 0;
  }

  return Math.max(0.5, h);
}

/**
 * Dynamic GSI (Geospatial Information Authority of Japan) Terrain & Map Tile Manager.
 * Streams DEM PNG elevation and Seamless Photo / Standard / Pale map tiles for every
 * tile intersecting the 5km coverage envelope around all 41 target stations.
 */
export class TerrainTileManager {
  readonly group = new THREE.Group();
  private tiles = new Map<string, TileEntry>();
  private loadingKeys = new Set<string>();
  private frameCounter = 0;
  private currentLayer: MapLayerType = 'seamlessphoto';
  private xrayMode = false;
  private maxConcurrentLoads = 10;
  private activeLoads = 0;
  private textureLoader = new THREE.TextureLoader();
  private demCanvas: HTMLCanvasElement;
  private demCtx: CanvasRenderingContext2D | null;
  private fallbackTexture: THREE.CanvasTexture;
  private baseFloorMesh: THREE.Mesh;

  /** Callback invoked when a tile finishes loading its DEM, useful for building placement. */
  onTileReady?: (z: number, tx: number, ty: number) => void;

  constructor() {
    this.group.name = 'TerrainTiles';
    this.textureLoader.setCrossOrigin('anonymous');

    this.demCanvas = document.createElement('canvas');
    this.demCanvas.width = 256;
    this.demCanvas.height = 256;
    this.demCtx = this.demCanvas.getContext('2d', { willReadFrequently: true });

    this.fallbackTexture = this.createFallbackTexture();

    // Subtle sea/base plane beneath all tiles so there are never visual voids
    const width = COVERAGE_WORLD_BOUNDS.maxX - COVERAGE_WORLD_BOUNDS.minX + 40000;
    const depth = COVERAGE_WORLD_BOUNDS.maxZ - COVERAGE_WORLD_BOUNDS.minZ + 40000;
    const baseGeo = new THREE.PlaneGeometry(width, depth);
    baseGeo.rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x163854,
      roughness: 0.72,
      metalness: 0.12,
    });
    this.baseFloorMesh = new THREE.Mesh(baseGeo, baseMat);
    this.baseFloorMesh.position.set(
      (COVERAGE_WORLD_BOUNDS.minX + COVERAGE_WORLD_BOUNDS.maxX) * 0.5,
      -0.8,
      (COVERAGE_WORLD_BOUNDS.minZ + COVERAGE_WORLD_BOUNDS.maxZ) * 0.5,
    );
    this.baseFloorMesh.receiveShadow = true;
    this.group.add(this.baseFloorMesh);
  }

  private createFallbackTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#3c4c42';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  getLayer(): MapLayerType {
    return this.currentLayer;
  }

  setLayer(layer: MapLayerType): void {
    if (this.currentLayer === layer) return;
    this.currentLayer = layer;
    for (const entry of this.tiles.values()) {
      entry.textureLayer = layer;
      this.loadTileTexture(entry);
    }
  }

  isXrayMode(): boolean {
    return this.xrayMode;
  }

  setXrayMode(enabled: boolean): void {
    this.xrayMode = enabled;
    for (const entry of this.tiles.values()) {
      this.applyXrayToMaterial(entry.mesh.material);
    }
    const baseMat = this.baseFloorMesh.material as THREE.MeshStandardMaterial;
    baseMat.transparent = enabled;
    baseMat.opacity = enabled ? 0.25 : 1.0;
    baseMat.depthWrite = !enabled;
    baseMat.needsUpdate = true;
  }

  private applyXrayToMaterial(mat: THREE.MeshStandardMaterial): void {
    mat.transparent = this.xrayMode;
    mat.opacity = this.xrayMode ? 0.34 : 1.0;
    mat.depthWrite = !this.xrayMode;
    mat.wireframe = false;
    mat.needsUpdate = true;
  }

  getLoadedTileCount(): number {
    return this.tiles.size;
  }

  /**
   * Sample elevation in meters at world (x, z), preferring the highest-zoom loaded GSI DEM tile
   * and falling back to the analytical regional heightmap.
   */
  sampleElevationAt(x: number, z: number): number {
    const ll = worldToLatLng(x, z);
    for (const zoom of [14, 13, 12]) {
      const tc = latLngToTile(ll.lat, ll.lng, zoom);
      const entry = this.tiles.get(`${zoom}/${tc.x}/${tc.y}`);
      if (entry && entry.demGrid) {
        const b = tileToWorldBounds(zoom, tc.x, tc.y);
        const u = Math.max(0, Math.min(1, (x - b.minX) / Math.max(1e-3, b.maxX - b.minX)));
        const v = Math.max(0, Math.min(1, (z - b.minZ) / Math.max(1e-3, b.maxZ - b.minZ)));
        const gs = entry.gridSize;
        const gx = Math.min(gs - 1, Math.floor(u * (gs - 1)));
        const gz = Math.min(gs - 1, Math.floor(v * (gs - 1)));
        return entry.demGrid[gz * gs + gx];
      }
    }
    return sampleAnalyticalElevation(x, z);
  }

  /**
   * Update visible tiles around the camera target.
   * Ensures 100% of the 5km station envelope is covered at Zoom 12 base,
   * and upgrades tiles near the camera to Zoom 13 and Zoom 14 for crisp detail.
   */
  update(cameraPos: THREE.Vector3, targetPos: THREE.Vector3): void {
    this.frameCounter++;
    const desiredKeys = new Set<string>();

    // 1. Always ensure base Zoom 12 coverage of the full 5km envelope (~30 tiles total)
    const nwLL = worldToLatLng(COVERAGE_WORLD_BOUNDS.minX, COVERAGE_WORLD_BOUNDS.minZ);
    const seLL = worldToLatLng(COVERAGE_WORLD_BOUNDS.maxX, COVERAGE_WORLD_BOUNDS.maxZ);
    const tNW12 = latLngToTile(nwLL.lat, nwLL.lng, 12);
    const tSE12 = latLngToTile(seLL.lat, seLL.lng, 12);

    for (let tx = Math.min(tNW12.x, tSE12.x); tx <= Math.max(tNW12.x, tSE12.x); tx++) {
      for (let ty = Math.min(tNW12.y, tSE12.y); ty <= Math.max(tNW12.y, tSE12.y); ty++) {
        if (isTileIntersecting5kmCoverage(12, tx, ty)) {
          desiredKeys.add(`12/${tx}/${ty}`);
        }
      }
    }

    // 2. High-detail Zoom 14 tiles around the camera target when camera altitude < 4,500m
    const camAlt = Math.max(10, cameraPos.y);
    const focusLL = worldToLatLng(targetPos.x, targetPos.z);

    if (camAlt < 4500) {
      const center14 = latLngToTile(focusLL.lat, focusLL.lng, 14);
      const radius = camAlt < 1200 ? 2 : 1;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          const tx = center14.x + dx;
          const ty = center14.y + dy;
          if (isTileIntersecting5kmCoverage(14, tx, ty)) {
            desiredKeys.add(`14/${tx}/${ty}`);
          }
        }
      }
    } else if (camAlt < 12000) {
      // Mid-detail Zoom 13 ring
      const center13 = latLngToTile(focusLL.lat, focusLL.lng, 13);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const tx = center13.x + dx;
          const ty = center13.y + dy;
          if (isTileIntersecting5kmCoverage(13, tx, ty)) {
            desiredKeys.add(`13/${tx}/${ty}`);
          }
        }
      }
    }

    // Mark used & create/request missing tiles
    for (const key of desiredKeys) {
      const existing = this.tiles.get(key);
      if (existing) {
        existing.lastUsedFrame = this.frameCounter;
        // Slight vertical offset by zoom so higher-res tiles cleanly overlay base tiles without z-fighting
        existing.mesh.position.y = existing.z === 14 ? 0.6 : existing.z === 13 ? 0.3 : 0.0;
      } else if (!this.loadingKeys.has(key) && this.activeLoads < this.maxConcurrentLoads) {
        const [zStr, xStr, yStr] = key.split('/');
        this.spawnTile(Number(zStr), Number(xStr), Number(yStr), key);
      }
    }

    // LRU Eviction for high-zoom tiles (keep Zoom 12 base tiles cached)
    if (this.tiles.size > 90) {
      for (const [key, entry] of this.tiles) {
        if (entry.z > 12 && this.frameCounter - entry.lastUsedFrame > 180) {
          this.disposeTile(key, entry);
        }
      }
    }
  }

  private spawnTile(z: number, tx: number, ty: number, key: string): void {
    const bounds = tileToWorldBounds(z, tx, ty);
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxZ - bounds.minZ;
    const segments = z >= 14 ? 32 : 24;
    const gridSize = segments + 1;

    const geo = new THREE.PlaneGeometry(width, depth, segments, segments);
    geo.rotateX(-Math.PI / 2);

    // Pre-populate vertices with analytical fallback elevation so terrain is instant
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const centerX = (bounds.minX + bounds.maxX) * 0.5;
    const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const wx = centerX + pos.getX(i);
      const wz = centerZ + pos.getZ(i);
      pos.setY(i, sampleAnalyticalElevation(wx, wz));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.fallbackTexture,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: z === 14 ? -2 : z === 13 ? -1 : 0,
      polygonOffsetUnits: z === 14 ? -2 : z === 13 ? -1 : 0,
    });
    this.applyXrayToMaterial(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(centerX, z === 14 ? 0.6 : z === 13 ? 0.3 : 0.0, centerZ);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const entry: TileEntry = {
      key,
      z,
      x: tx,
      y: ty,
      mesh,
      demGrid: null,
      gridSize,
      lastUsedFrame: this.frameCounter,
      textureLayer: this.currentLayer,
      disposed: false,
    };
    this.tiles.set(key, entry);
    this.loadingKeys.add(key);
    this.activeLoads++;

    Promise.allSettled([this.loadTileTexture(entry), this.loadTileDem(entry)]).finally(() => {
      this.loadingKeys.delete(key);
      this.activeLoads = Math.max(0, this.activeLoads - 1);
      if (!entry.disposed && this.onTileReady) {
        this.onTileReady(z, tx, ty);
      }
    });
  }

  private loadTileTexture(entry: TileEntry): Promise<void> {
    const layer = entry.textureLayer;
    const url = GSI_TEX_URL(layer, entry.z, entry.x, entry.y);
    return new Promise((resolve) => {
      this.textureLoader.load(
        url,
        (tex) => {
          if (entry.disposed || entry.textureLayer !== layer) {
            tex.dispose();
            resolve();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          const prevMap = entry.mesh.material.map;
          entry.mesh.material.map = tex;
          entry.mesh.material.needsUpdate = true;
          if (prevMap && prevMap !== this.fallbackTexture) {
            prevMap.dispose();
          }
          resolve();
        },
        undefined,
        () => {
          // Keep fallback texture quietly on network/offline error
          resolve();
        },
      );
    });
  }

  private loadTileDem(entry: TileEntry): Promise<void> {
    const url = GSI_DEM_URL(entry.z, entry.x, entry.y);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (entry.disposed || !this.demCtx) {
          resolve();
          return;
        }
        try {
          this.demCtx.clearRect(0, 0, 256, 256);
          this.demCtx.drawImage(img, 0, 0, 256, 256);
          const pixels = this.demCtx.getImageData(0, 0, 256, 256).data;

          const gs = entry.gridSize;
          const demGrid = new Float32Array(gs * gs);
          const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;

          for (let rz = 0; rz < gs; rz++) {
            const py = Math.min(255, Math.round((rz / (gs - 1)) * 255));
            for (let rx = 0; rx < gs; rx++) {
              const px = Math.min(255, Math.round((rx / (gs - 1)) * 255));
              const idx = (py * 256 + px) * 4;
              const r = pixels[idx];
              const g = pixels[idx + 1];
              const b = pixels[idx + 2];
              const raw = r * 65536 + g * 256 + b;
              let elev = 0;
              if (raw === 8388608) {
                elev = 0; // GSI NoData (ocean/water)
              } else if (raw < 8388608) {
                elev = raw * 0.01;
              } else {
                elev = (raw - 16777216) * 0.01;
              }
              elev = Math.max(0, Math.min(1200, elev));
              demGrid[rz * gs + rx] = elev;
              pos.setY(rz * gs + rx, elev);
            }
          }

          entry.demGrid = demGrid;
          pos.needsUpdate = true;
          entry.mesh.geometry.computeVertexNormals();
        } catch {
          // Ignore tainted canvas / decode failure; analytical fallback stays active
        }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    });
  }

  private disposeTile(key: string, entry: TileEntry): void {
    entry.disposed = true;
    this.group.remove(entry.mesh);
    if (entry.mesh.material.map && entry.mesh.material.map !== this.fallbackTexture) {
      entry.mesh.material.map.dispose();
    }
    entry.mesh.material.dispose();
    entry.mesh.geometry.dispose();
    this.tiles.delete(key);
  }

  dispose(): void {
    for (const [key, entry] of this.tiles) {
      this.disposeTile(key, entry);
    }
    this.fallbackTexture.dispose();
    this.baseFloorMesh.geometry.dispose();
    (this.baseFloorMesh.material as THREE.Material).dispose();
  }
}
