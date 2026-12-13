import * as THREE from 'three';
import {
  RAILWAY_ROUTES,
  sampleRouteAtDistance,
  type RailwayRoute,
} from '../data/routes';
import { STATIONS, type StationDef } from '../data/stations';
import { sampleAnalyticalElevation } from './TerrainTileManager';

const TRACK_GAUGE_OFFSET = 2.1; // Half-centerline spacing between up/down double tracks (m)

function createStationSignTexture(station: StationDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Hankyu-style clean station board with high contrast
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 128);

    const accent = station.lines.includes('takarazuka')
      ? '#E86A17'
      : station.lines.includes('kobe')
        ? '#0072BC'
        : '#D9381E';
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 512, 18);
    ctx.fillRect(0, 114, 512, 14);

    // Station code badge
    ctx.fillStyle = accent;
    ctx.fillRect(16, 30, 108, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px "Noto Sans Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(station.code, 70, 64);

    // Japanese name + Romaji
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 42px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(station.name, 142, 58);

    ctx.fillStyle = '#4b5563';
    ctx.font = '600 20px sans-serif';
    ctx.fillText(
      `${station.romaji}${station.structure === 'underground' ? ' [地下]' : ''}`,
      144,
      96,
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds 3D railway infrastructure for all 4 routes:
 * - Double-track bed & gleaming rails
 * - Elevated viaduct piers & Yodogawa / Mukogawa steel truss bridges
 * - Kobe Kosoku underground illuminated tunnel tubes (visible in Cab View & X-Ray mode)
 * - Station platforms & readable billboard station signs
 */
export class RailwayBuilder {
  readonly group = new THREE.Group();
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(getElevation: (x: number, z: number) => number = sampleAnalyticalElevation) {
    this.group.name = 'RailwayInfrastructure';

    for (const route of RAILWAY_ROUTES) {
      this.buildRouteGeometry(route, getElevation);
    }
    this.buildStations(getElevation);
  }

  private buildRouteGeometry(
    route: RailwayRoute,
    getElevation: (x: number, z: number) => number,
  ): void {
    const stepM = 35;
    const count = Math.max(2, Math.ceil(route.totalLengthM / stepM));

    const surfacePoints: THREE.Vector3[] = [];
    const undergroundPoints: THREE.Vector3[] = [];

    const lineColor = new THREE.Color(route.colorHex);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.35,
      metalness: 0.75,
    });
    const ballastMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.92,
      metalness: 0.05,
    });
    const viaductMat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.82,
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.6,
    });
    const tunnelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: lineColor.clone().multiplyScalar(0.35),
      emissiveIntensity: 0.85,
      roughness: 0.7,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    });
    this.disposables.push(railMat, ballastMat, viaductMat, bridgeMat, tunnelMat);

    // Sample points along the route
    const samples: Array<{
      pos: THREE.Vector3;
      tangentX: number;
      tangentZ: number;
      segmentType: string;
      groundY: number;
    }> = [];

    for (let i = 0; i <= count; i++) {
      const dist = Math.min(route.totalLengthM, i * stepM);
      const pose = sampleRouteAtDistance(route, dist, 0);
      const groundY = getElevation(pose.x, pose.z);
      const y = groundY + pose.elevationOffsetM;
      const pos = new THREE.Vector3(pose.x, y, pose.z);
      samples.push({
        pos,
        tangentX: pose.tangentX,
        tangentZ: pose.tangentZ,
        segmentType: pose.segmentType,
        groundY,
      });

      if (pose.segmentType === 'underground') {
        undergroundPoints.push(pos);
      } else {
        surfacePoints.push(pos);
      }
    }

    // Continuous route ribbon (high visibility from both cab view and 20km overview)
    const ribbonPts = samples.map((s) => s.pos);
    const curve = new THREE.CatmullRomCurve3(ribbonPts);
    const tubeSegments = Math.min(900, count * 2);

    // Main trackbed
    const bedGeo = new THREE.TubeGeometry(curve, tubeSegments, 3.2, 6, false);
    bedGeo.scale(1, 0.28, 1); // Flatten into a ballast/deck profile
    // Wait: scaling TubeGeometry directly scales coordinates around origin! Don't scale geometry in world space.
    bedGeo.dispose();

    // Build proper flat trackbed & rails strip in world space
    this.buildTrackStrip(samples, ballastMat, railMat, lineColor);

    // Build underground tunnel casing for underground segments
    if (undergroundPoints.length >= 2) {
      const uCurve = new THREE.CatmullRomCurve3(undergroundPoints);
      const tunnelGeo = new THREE.TubeGeometry(
        uCurve,
        Math.min(300, undergroundPoints.length * 2),
        5.8,
        10,
        false,
      );
      const tunnelMesh = new THREE.Mesh(tunnelGeo, tunnelMat);
      this.group.add(tunnelMesh);
      this.disposables.push(tunnelGeo);
    }

    // Build viaduct piers & bridge trusses at intervals
    const pierGeo = new THREE.BoxGeometry(2.8, 1, 2.8);
    const trussGeo = new THREE.BoxGeometry(9.6, 5.5, 22);
    this.disposables.push(pierGeo, trussGeo);

    const pierTransforms: Array<{ x: number; y: number; z: number; h: number }> = [];
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      if (s.segmentType === 'elevated' || s.segmentType === 'bridge') {
        const h = Math.max(2, s.pos.y - s.groundY);
        pierTransforms.push({
          x: s.pos.x,
          y: s.groundY + h * 0.5,
          z: s.pos.z,
          h,
        });
      }
      if (s.segmentType === 'bridge') {
        const truss = new THREE.Mesh(trussGeo, bridgeMat);
        truss.position.set(s.pos.x, s.pos.y + 3.0, s.pos.z);
        truss.rotation.y = Math.atan2(s.tangentX, s.tangentZ);
        this.group.add(truss);
      }
    }

    if (pierTransforms.length > 0) {
      const piers = new THREE.InstancedMesh(pierGeo, viaductMat, pierTransforms.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pierTransforms.length; i++) {
        const p = pierTransforms[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.set(1, p.h, 1);
        dummy.updateMatrix();
        piers.setMatrixAt(i, dummy.matrix);
      }
      piers.instanceMatrix.needsUpdate = true;
      this.group.add(piers);
    }

    // High-altitude route color guide line so all lines are clearly legible from 15km overview
    const guidePts = samples.map((s) => new THREE.Vector3(s.pos.x, s.pos.y + 1.1, s.pos.z));
    const guideGeo = new THREE.BufferGeometry().setFromPoints(guidePts);
    const guideMat = new THREE.LineBasicMaterial({
      color: lineColor,
      transparent: true,
      opacity: 0.92,
    });
    const guideLine = new THREE.Line(guideGeo, guideMat);
    this.group.add(guideLine);
    this.disposables.push(guideGeo, guideMat);
  }

  private buildTrackStrip(
    samples: Array<{
      pos: THREE.Vector3;
      tangentX: number;
      tangentZ: number;
      segmentType: string;
    }>,
    ballastMat: THREE.Material,
    railMat: THREE.Material,
    accentColor: THREE.Color,
  ): void {
    const n = samples.length;
    if (n < 2) return;

    const halfWidth = 4.4;
    const positions = new Float32Array(n * 2 * 3);
    const indices: number[] = [];

    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const rx = -s.tangentZ;
      const rz = s.tangentX;
      const base = i * 6;
      positions[base] = s.pos.x - rx * halfWidth;
      positions[base + 1] = s.pos.y - 0.15;
      positions[base + 2] = s.pos.z - rz * halfWidth;
      positions[base + 3] = s.pos.x + rx * halfWidth;
      positions[base + 4] = s.pos.y - 0.15;
      positions[base + 5] = s.pos.z + rz * halfWidth;

      if (i < n - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    bedGeo.setIndex(indices);
    bedGeo.computeVertexNormals();
    const bedMesh = new THREE.Mesh(bedGeo, ballastMat);
    this.group.add(bedMesh);
    this.disposables.push(bedGeo);

    // Four steel rails (2 tracks x 2 rails)
    const railOffsets = [
      -TRACK_GAUGE_OFFSET - 0.72,
      -TRACK_GAUGE_OFFSET + 0.72,
      TRACK_GAUGE_OFFSET - 0.72,
      TRACK_GAUGE_OFFSET + 0.72,
    ];
    for (const offset of railOffsets) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        const s = samples[i];
        const rx = -s.tangentZ;
        const rz = s.tangentX;
        pts.push(new THREE.Vector3(s.pos.x + rx * offset, s.pos.y + 0.12, s.pos.z + rz * offset));
      }
      const rGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const rLine = new THREE.Line(rGeo, railMat);
      this.group.add(rLine);
      this.disposables.push(rGeo);
    }

    // Subtle glowing rail-side marker for underground visibility
    const markerMat = new THREE.LineBasicMaterial({ color: accentColor });
    this.disposables.push(markerMat);
  }

  private buildStations(getElevation: (x: number, z: number) => number): void {
    const platformGeo = new THREE.BoxGeometry(16, 1.8, 120);
    const canopyGeo = new THREE.BoxGeometry(17.5, 0.5, 110);
    const platformMat = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      roughness: 0.75,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
      metalness: 0.2,
    });
    this.disposables.push(platformGeo, canopyGeo, platformMat, canopyMat);

    for (const station of STATIONS) {
      const groundY = getElevation(station.world.x, station.world.z);
      const y = groundY + station.elevationOffsetM;

      // Orient station along its primary route
      let yaw = 0;
      for (const route of RAILWAY_ROUTES) {
        const stop = route.stops.find((st) => st.station.id === station.id);
        if (stop) {
          const pose = sampleRouteAtDistance(route, stop.distanceM, 0);
          yaw = Math.atan2(pose.tangentX, pose.tangentZ);
          break;
        }
      }

      const stGroup = new THREE.Group();
      stGroup.position.set(station.world.x, y, station.world.z);
      stGroup.rotation.y = yaw;

      const plat = new THREE.Mesh(platformGeo, platformMat);
      plat.position.y = 0.2;
      stGroup.add(plat);

      const canopy = new THREE.Mesh(canopyGeo, canopyMat);
      canopy.position.y = 5.4;
      stGroup.add(canopy);

      this.group.add(stGroup);

      // Station name billboard sprite (floats cleanly above platform or surface for underground)
      const signTex = createStationSignTexture(station);
      const spriteMat = new THREE.SpriteMaterial({
        map: signTex,
        depthTest: false,
        transparent: true,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const labelY = station.structure === 'underground' ? groundY + 34 : y + 36;
      sprite.position.set(station.world.x, labelY, station.world.z);
      const scaleW = station.isMajorHub ? 170 : 125;
      sprite.scale.set(scaleW, scaleW * 0.25, 1);
      sprite.renderOrder = 20;
      this.group.add(sprite);
      this.disposables.push(signTex, spriteMat);
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
