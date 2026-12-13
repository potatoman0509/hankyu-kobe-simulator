import { STATIONS, type StationDef } from '../data/stations';
import {
  tileToWorldBounds,
  type WorldBounds,
  type WorldPoint2D,
} from './projection';

/** Exact 5 km coverage radius around every station (meters). */
export const COVERAGE_RADIUS_M = 5000;
const COVERAGE_RADIUS_SQ = COVERAGE_RADIUS_M * COVERAGE_RADIUS_M;

/** Overall world bounding box enclosing the union of all 41 stations' 5 km circles. */
export const COVERAGE_WORLD_BOUNDS: WorldBounds = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of STATIONS) {
    if (s.world.x - COVERAGE_RADIUS_M < minX) minX = s.world.x - COVERAGE_RADIUS_M;
    if (s.world.x + COVERAGE_RADIUS_M > maxX) maxX = s.world.x + COVERAGE_RADIUS_M;
    if (s.world.z - COVERAGE_RADIUS_M < minZ) minZ = s.world.z - COVERAGE_RADIUS_M;
    if (s.world.z + COVERAGE_RADIUS_M > maxZ) maxZ = s.world.z + COVERAGE_RADIUS_M;
  }
  return { minX, maxX, minZ, maxZ };
})();

/** Check if a world coordinate (x, z) lies within 5 km of at least one target station. */
export function isPointIn5kmCoverage(x: number, z: number): boolean {
  if (
    x < COVERAGE_WORLD_BOUNDS.minX ||
    x > COVERAGE_WORLD_BOUNDS.maxX ||
    z < COVERAGE_WORLD_BOUNDS.minZ ||
    z > COVERAGE_WORLD_BOUNDS.maxZ
  ) {
    return false;
  }
  for (let i = 0; i < STATIONS.length; i++) {
    const dx = x - STATIONS[i].world.x;
    const dz = z - STATIONS[i].world.z;
    if (dx * dx + dz * dz <= COVERAGE_RADIUS_SQ) {
      return true;
    }
  }
  return false;
}

/** Find the nearest target station and planar distance in meters from (x, z). */
export function getNearestStation(
  x: number,
  z: number,
): { station: StationDef; distanceM: number } {
  let best = STATIONS[0];
  let bestSq = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const s = STATIONS[i];
    const dx = x - s.world.x;
    const dz = z - s.world.z;
    const sq = dx * dx + dz * dz;
    if (sq < bestSq) {
      bestSq = sq;
      best = s;
    }
  }
  return { station: best, distanceM: Math.sqrt(bestSq) };
}

/**
 * Check if a world-space AABB intersects the union of all 5 km station disks.
 * Uses exact circle-vs-AABB distance test so zero 5 km area is ever missed.
 */
export function doesBoundsIntersect5kmCoverage(bounds: WorldBounds): boolean {
  if (
    bounds.maxX < COVERAGE_WORLD_BOUNDS.minX ||
    bounds.minX > COVERAGE_WORLD_BOUNDS.maxX ||
    bounds.maxZ < COVERAGE_WORLD_BOUNDS.minZ ||
    bounds.minZ > COVERAGE_WORLD_BOUNDS.maxZ
  ) {
    return false;
  }
  for (let i = 0; i < STATIONS.length; i++) {
    const sx = STATIONS[i].world.x;
    const sz = STATIONS[i].world.z;
    const cx = Math.max(bounds.minX, Math.min(sx, bounds.maxX));
    const cz = Math.max(bounds.minZ, Math.min(sz, bounds.maxZ));
    const dx = sx - cx;
    const dz = sz - cz;
    if (dx * dx + dz * dz <= COVERAGE_RADIUS_SQ) {
      return true;
    }
  }
  return false;
}

/** Check if a Web Mercator tile intersects the 5 km station coverage envelope. */
export function isTileIntersecting5kmCoverage(z: number, tx: number, ty: number): boolean {
  const bounds = tileToWorldBounds(z, tx, ty);
  return doesBoundsIntersect5kmCoverage(bounds);
}

/**
 * Compute approximate boundary segments of the union of all 5 km station disks
 * using Marching Squares on a uniform grid. Returns line segments [a, b].
 */
export function compute5kmUnionContourSegments(
  cellSizeM = 350,
): Array<[WorldPoint2D, WorldPoint2D]> {
  const pad = cellSizeM * 2;
  const minX = COVERAGE_WORLD_BOUNDS.minX - pad;
  const maxX = COVERAGE_WORLD_BOUNDS.maxX + pad;
  const minZ = COVERAGE_WORLD_BOUNDS.minZ - pad;
  const maxZ = COVERAGE_WORLD_BOUNDS.maxZ + pad;

  const cols = Math.ceil((maxX - minX) / cellSizeM);
  const rows = Math.ceil((maxZ - minZ) / cellSizeM);

  // Signed distance field: negative inside 5km union, positive outside
  const sdf = new Float32Array((cols + 1) * (rows + 1));
  for (let r = 0; r <= rows; r++) {
    const z = minZ + r * cellSizeM;
    for (let c = 0; c <= cols; c++) {
      const x = minX + c * cellSizeM;
      let minDist = Infinity;
      for (let i = 0; i < STATIONS.length; i++) {
        const d = Math.hypot(x - STATIONS[i].world.x, z - STATIONS[i].world.z);
        if (d < minDist) minDist = d;
      }
      sdf[r * (cols + 1) + c] = minDist - COVERAGE_RADIUS_M;
    }
  }

  const segments: Array<[WorldPoint2D, WorldPoint2D]> = [];
  const interp = (
    x1: number,
    z1: number,
    v1: number,
    x2: number,
    z2: number,
    v2: number,
  ): WorldPoint2D => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, -v1 / denom));
    return { x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t };
  };

  for (let r = 0; r < rows; r++) {
    const z0 = minZ + r * cellSizeM;
    const z1 = z0 + cellSizeM;
    for (let c = 0; c < cols; c++) {
      const x0 = minX + c * cellSizeM;
      const x1 = x0 + cellSizeM;

      const v00 = sdf[r * (cols + 1) + c]; // TL
      const v10 = sdf[r * (cols + 1) + (c + 1)]; // TR
      const v11 = sdf[(r + 1) * (cols + 1) + (c + 1)]; // BR
      const v01 = sdf[(r + 1) * (cols + 1) + c]; // BL

      const mask =
        (v00 < 0 ? 8 : 0) |
        (v10 < 0 ? 4 : 0) |
        (v11 < 0 ? 2 : 0) |
        (v01 < 0 ? 1 : 0);

      if (mask === 0 || mask === 15) continue;

      const top = () => interp(x0, z0, v00, x1, z0, v10);
      const right = () => interp(x1, z0, v10, x1, z1, v11);
      const bottom = () => interp(x0, z1, v01, x1, z1, v11);
      const left = () => interp(x0, z0, v00, x0, z1, v01);

      switch (mask) {
        case 1:
        case 14:
          segments.push([left(), bottom()]);
          break;
        case 2:
        case 13:
          segments.push([bottom(), right()]);
          break;
        case 3:
        case 12:
          segments.push([left(), right()]);
          break;
        case 4:
        case 11:
          segments.push([top(), right()]);
          break;
        case 5:
          segments.push([left(), top()]);
          segments.push([bottom(), right()]);
          break;
        case 6:
        case 9:
          segments.push([top(), bottom()]);
          break;
        case 7:
        case 8:
          segments.push([left(), top()]);
          break;
        case 10:
          segments.push([left(), bottom()]);
          segments.push([top(), right()]);
          break;
      }
    }
  }

  return segments;
}

/** Estimate total area (km²) of the union of all 5 km disks via grid integration. */
export function computeCoverageAreaKm2(stepM = 250): number {
  let insideCount = 0;
  for (let z = COVERAGE_WORLD_BOUNDS.minZ; z <= COVERAGE_WORLD_BOUNDS.maxZ; z += stepM) {
    for (let x = COVERAGE_WORLD_BOUNDS.minX; x <= COVERAGE_WORLD_BOUNDS.maxX; x += stepM) {
      if (isPointIn5kmCoverage(x, z)) insideCount++;
    }
  }
  return (insideCount * stepM * stepM) / 1_000_000;
}
