import { describe, expect, it } from 'vitest';
import { getStation, STATIONS } from '../data/stations';
import {
  compute5kmUnionContourSegments,
  computeCoverageAreaKm2,
  COVERAGE_RADIUS_M,
  isPointIn5kmCoverage,
  isTileIntersecting5kmCoverage,
} from '../geo/coverage';
import { latLngToTile } from '../geo/projection';

describe('5km Station Coverage Spatial Index', () => {
  it('covers all 41 stations and points 4.9km from each station', () => {
    expect(STATIONS.length).toBe(41);
    for (const s of STATIONS) {
      expect(isPointIn5kmCoverage(s.world.x, s.world.z)).toBe(true);
      expect(isPointIn5kmCoverage(s.world.x + 4900, s.world.z)).toBe(true);
    }
  });

  it('excludes points more than 5km beyond the outermost stations', () => {
    const umeda = getStation('osaka-umeda');
    // 8km east of Osaka-Umeda is outside every station's 5km radius
    expect(isPointIn5kmCoverage(umeda.world.x + 8000, umeda.world.z)).toBe(false);
    // 8km west of Nishidai is outside every station's 5km radius
    const nishidai = getStation('nishidai');
    expect(isPointIn5kmCoverage(nishidai.world.x - 8000, nishidai.world.z)).toBe(false);
  });

  it('detects tile intersection for stations and generates a non-empty union contour', () => {
    const rokko = getStation('rokko');
    const tc = latLngToTile(rokko.lat, rokko.lng, 12);
    expect(isTileIntersecting5kmCoverage(12, tc.x, tc.y)).toBe(true);

    const segments = compute5kmUnionContourSegments(500);
    expect(segments.length).toBeGreaterThan(100);

    const areaKm2 = computeCoverageAreaKm2(500);
    // 41 stations along ~60km total corridor with 5km radius -> roughly 550-900 km^2
    expect(COVERAGE_RADIUS_M).toBe(5000);
    expect(areaKm2).toBeGreaterThan(500);
    expect(areaKm2).toBeLessThan(1000);
  });
});
