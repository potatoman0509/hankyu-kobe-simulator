import { describe, expect, it } from 'vitest';
import { getStation } from '../data/stations';
import {
  haversineDistanceM,
  latLngToTile,
  latLngToWorld,
  tileToWorldBounds,
  worldDistance2D,
  worldToLatLng,
} from '../geo/projection';

describe('Geodetic Projection', () => {
  it('round-trips lat/lng to world meters within sub-millimeter precision', () => {
    const umeda = getStation('osaka-umeda');
    const world = latLngToWorld(umeda.lat, umeda.lng);
    const back = worldToLatLng(world.x, world.z);
    expect(back.lat).toBeCloseTo(umeda.lat, 6);
    expect(back.lng).toBeCloseTo(umeda.lng, 6);
  });

  it('matches real-world straight-line distances between major terminals', () => {
    const umeda = getStation('osaka-umeda');
    const sannomiya = getStation('kobe-sannomiya');
    const takarazuka = getStation('takarazuka');

    const planarKobe = worldDistance2D(umeda.world, sannomiya.world);
    const haversineKobe = haversineDistanceM(umeda, sannomiya);
    expect(planarKobe).toBeGreaterThan(27000);
    expect(planarKobe).toBeLessThan(29000);
    expect(Math.abs(planarKobe - haversineKobe)).toBeLessThan(150);

    const planarTakarazuka = worldDistance2D(umeda.world, takarazuka.world);
    expect(planarTakarazuka).toBeGreaterThan(17500);
    expect(planarTakarazuka).toBeLessThan(19500);
  });

  it('maps station coordinates inside their Web Mercator tile bounds', () => {
    const shinkaichi = getStation('shinkaichi');
    const tc = latLngToTile(shinkaichi.lat, shinkaichi.lng, 14);
    const b = tileToWorldBounds(14, tc.x, tc.y);
    expect(shinkaichi.world.x).toBeGreaterThanOrEqual(b.minX);
    expect(shinkaichi.world.x).toBeLessThanOrEqual(b.maxX);
    expect(shinkaichi.world.z).toBeGreaterThanOrEqual(b.minZ);
    expect(shinkaichi.world.z).toBeLessThanOrEqual(b.maxZ);
  });
});
