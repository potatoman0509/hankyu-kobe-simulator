import * as THREE from 'three';
import { STATIONS } from '../data/stations';
import { getNearestStation, isPointIn5kmCoverage } from '../geo/coverage';
import { latLngToWorld } from '../geo/projection';
import { sampleAnalyticalElevation } from './TerrainTileManager';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates lightweight procedural 3D urban buildings across the 5km station corridor
 * using a single InstancedMesh (thousands of buildings at 60fps) plus iconic landmarks.
 */
export class BuildingManager {
  readonly group = new THREE.Group();
  private instancedMesh: THREE.InstancedMesh;
  private buildingMat: THREE.MeshStandardMaterial;
  private landmarksGroup = new THREE.Group();
  private visible = true;

  constructor(getElevation: (x: number, z: number) => number = sampleAnalyticalElevation) {
    this.group.name = 'UrbanBuildings';

    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);

    this.buildingMat = new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: 0.78,
      metalness: 0.08,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0.0,
    });

    const transforms: Array<{
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      rotY: number;
      color: THREE.Color;
    }> = [];

    const rand = seededRandom(20260412);
    const palette = [
      new THREE.Color(0xd7dbe0),
      new THREE.Color(0xc8ced6),
      new THREE.Color(0xdfd8cc),
      new THREE.Color(0xb8c2cc),
      new THREE.Color(0xe3e5e8),
    ];

    // Generate dense urban clusters around every station and extending across the 5km corridor
    for (const station of STATIONS) {
      const count = Math.round(70 + station.urbanDensity * 140);
      const maxRadius = 2600 + station.urbanDensity * 1600;

      for (let i = 0; i < count; i++) {
        // Biased distribution: denser near station, sparser toward 5km edge
        const r = Math.pow(rand(), 1.35) * maxRadius;
        if (r < 65) continue; // Keep track/platform corridor clear

        const angle = rand() * Math.PI * 2;
        const wx = station.world.x + Math.cos(angle) * r;
        const wz = station.world.z + Math.sin(angle) * r;

        if (!isPointIn5kmCoverage(wx, wz)) continue;
        const elev = getElevation(wx, wz);
        // Skip Osaka Bay sea level and steep Rokko mountain slopes (> 140m)
        if (elev < 1.2 || elev > 140) continue;

        const nearest = getNearestStation(wx, wz);
        if (nearest.distanceM < 55) continue;

        const cbdFactor =
          station.urbanDensity * Math.max(0.15, 1.0 - r / (maxRadius * 0.9));
        const isTower = cbdFactor > 0.62 && rand() < 0.16;

        const w = isTower ? 22 + rand() * 26 : 12 + rand() * 18;
        const d = isTower ? 22 + rand() * 26 : 12 + rand() * 18;
        const h = isTower
          ? 42 + rand() * 95 * station.urbanDensity
          : 7 + rand() * (14 + cbdFactor * 30);

        transforms.push({
          x: wx,
          y: elev - 0.5,
          z: wz,
          w,
          h,
          d,
          rotY: (Math.floor(rand() * 4) * Math.PI) / 4 + (rand() - 0.5) * 0.15,
          color: palette[Math.floor(rand() * palette.length)],
        });
      }
    }

    this.instancedMesh = new THREE.InstancedMesh(geo, this.buildingMat, transforms.length);
    this.instancedMesh.castShadow = false;
    this.instancedMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.w, t.h, t.d);
      dummy.updateMatrix();
      this.instancedMesh.setMatrixAt(i, dummy.matrix);
      this.instancedMesh.setColorAt(i, t.color);
    }
    this.instancedMesh.instanceMatrix.needsUpdate = true;
    if (this.instancedMesh.instanceColor) {
      this.instancedMesh.instanceColor.needsUpdate = true;
    }

    this.group.add(this.instancedMesh);
    this.buildIconicLandmarks(getElevation);
    this.group.add(this.landmarksGroup);
  }

  private buildIconicLandmarks(getElevation: (x: number, z: number) => number): void {
    // 1. Kobe Port Tower (iconic red hyperboloid tower near Meriken Park)
    const portPos = latLngToWorld(34.6826, 135.1867);
    const portElev = Math.max(2, getElevation(portPos.x, portPos.z));
    const portTower = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 13, 108, 16, 1, false),
      new THREE.MeshStandardMaterial({
        color: 0xc8232c,
        roughness: 0.4,
        metalness: 0.35,
      }),
    );
    portTower.position.set(portPos.x, portElev + 54, portPos.z);
    this.landmarksGroup.add(portTower);

    // 2. Umeda Sky Building / Hankyu Terminal Twin Towers
    const umedaPos = latLngToWorld(34.7052, 135.4904);
    const umedaElev = Math.max(3, getElevation(umedaPos.x, umedaPos.z));
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8ea8c3,
      roughness: 0.25,
      metalness: 0.65,
    });
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(28, 173, 28), glassMat);
    t1.position.set(umedaPos.x - 24, umedaElev + 86.5, umedaPos.z);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(28, 173, 28), glassMat);
    t2.position.set(umedaPos.x + 24, umedaElev + 86.5, umedaPos.z);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(76, 14, 34), glassMat);
    bridge.position.set(umedaPos.x, umedaElev + 165, umedaPos.z);
    this.landmarksGroup.add(t1, t2, bridge);

    // 3. Takarazuka Grand Theater (distinctive terracotta-roofed landmark)
    const tkPos = latLngToWorld(34.8072, 135.3465);
    const tkElev = Math.max(25, getElevation(tkPos.x, tkPos.z));
    const theaterBody = new THREE.Mesh(
      new THREE.BoxGeometry(80, 26, 55),
      new THREE.MeshStandardMaterial({ color: 0xede3d2, roughness: 0.7 }),
    );
    theaterBody.position.set(tkPos.x, tkElev + 13, tkPos.z);
    const theaterRoof = new THREE.Mesh(
      new THREE.ConeGeometry(48, 16, 4),
      new THREE.MeshStandardMaterial({ color: 0xb55239, roughness: 0.6 }),
    );
    theaterRoof.rotation.y = Math.PI / 4;
    theaterRoof.position.set(tkPos.x, tkElev + 34, tkPos.z);
    this.landmarksGroup.add(theaterBody, theaterRoof);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
  }

  isVisible(): boolean {
    return this.visible;
  }

  setNightMode(isNight: boolean): void {
    this.buildingMat.emissive.setHex(isNight ? 0x3b3526 : 0x000000);
    this.buildingMat.emissiveIntensity = isNight ? 0.55 : 0.0;
    this.buildingMat.needsUpdate = true;
  }

  setXrayMode(enabled: boolean): void {
    this.buildingMat.transparent = enabled;
    this.buildingMat.opacity = enabled ? 0.18 : 1.0;
    this.buildingMat.depthWrite = !enabled;
    this.buildingMat.needsUpdate = true;
  }

  dispose(): void {
    this.instancedMesh.geometry.dispose();
    this.buildingMat.dispose();
  }
}
