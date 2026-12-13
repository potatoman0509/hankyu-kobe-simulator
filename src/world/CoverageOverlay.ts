import * as THREE from 'three';
import { getStation } from '../data/stations';
import {
  compute5kmUnionContourSegments,
  COVERAGE_RADIUS_M,
} from '../geo/coverage';
import { sampleAnalyticalElevation } from './TerrainTileManager';

/**
 * Renders the 5km station coverage overlays in 3D space:
 * 1. Union envelope contour of all 41 stations' 5km radii
 * 2. Concentric 1km / 3km / 5km rings around the currently selected station
 */
export class CoverageOverlay {
  readonly group = new THREE.Group();
  private unionLine: THREE.LineSegments;
  private stationRingsGroup = new THREE.Group();
  private selectedStationId: string | null = null;
  private getElevation: (x: number, z: number) => number;

  constructor(getElevation: (x: number, z: number) => number = sampleAnalyticalElevation) {
    this.group.name = 'CoverageOverlay';
    this.getElevation = getElevation;

    // 1. Build union 5km contour segments
    const segments = compute5kmUnionContourSegments(380);
    const positions = new Float32Array(segments.length * 2 * 3);
    for (let i = 0; i < segments.length; i++) {
      const [a, b] = segments[i];
      const ya = this.getElevation(a.x, a.z) + 18;
      const yb = this.getElevation(b.x, b.z) + 18;
      const idx = i * 6;
      positions[idx] = a.x;
      positions[idx + 1] = ya;
      positions[idx + 2] = a.z;
      positions[idx + 3] = b.x;
      positions[idx + 4] = yb;
      positions[idx + 5] = b.z;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    });
    this.unionLine = new THREE.LineSegments(geo, mat);
    this.unionLine.renderOrder = 10;
    this.group.add(this.unionLine);

    this.group.add(this.stationRingsGroup);
  }

  setUnionVisible(visible: boolean): void {
    this.unionLine.visible = visible;
  }

  setSelectedStation(stationId: string | null): void {
    if (this.selectedStationId === stationId) return;
    this.selectedStationId = stationId;

    // Clear previous rings
    while (this.stationRingsGroup.children.length > 0) {
      const child = this.stationRingsGroup.children[0] as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
      this.stationRingsGroup.remove(child);
    }

    if (!stationId) return;
    const station = getStation(stationId);
    const rings = [
      { radius: 1000, color: 0xfacc15, opacity: 0.7 },
      { radius: 3000, color: 0xfb923c, opacity: 0.75 },
      { radius: COVERAGE_RADIUS_M, color: 0x22d3ee, opacity: 0.95 },
    ];

    const segs = 96;
    for (const r of rings) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const wx = station.world.x + Math.cos(theta) * r.radius;
        const wz = station.world.z + Math.sin(theta) * r.radius;
        const wy = this.getElevation(wx, wz) + 22;
        pts.push(new THREE.Vector3(wx, wy, wz));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: r.color,
        transparent: true,
        opacity: r.opacity,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 12;
      this.stationRingsGroup.add(line);
    }
  }

  dispose(): void {
    this.unionLine.geometry.dispose();
    (this.unionLine.material as THREE.Material).dispose();
    this.setSelectedStation(null);
  }
}
