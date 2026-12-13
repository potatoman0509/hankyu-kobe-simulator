/**
 * Geodetic projection utilities for the Hankyu / Kobe Kosoku 3D Simulator.
 *
 * World coordinate system (Three.js right-handed, units = meters):
 *  +X = East
 *  +Y = Elevation above sea level (meters)
 *  -Z = North (+Z = South)
 */

export const ORIGIN_LAT = 34.74;
export const ORIGIN_LNG = 135.33;

const EARTH_RADIUS_M = 6378137.0;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const METERS_PER_DEG_LAT = EARTH_RADIUS_M * DEG2RAD; // ~111,319.49 m
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * Math.cos(ORIGIN_LAT * DEG2RAD); // ~91,488 m at 34.74N

export interface WorldPoint2D {
  x: number;
  z: number;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number; // North (more negative Z)
  maxZ: number; // South (more positive Z)
}

/** Convert WGS84 (lat, lng) to local world coordinates (x = East, z = South) in meters. */
export function latLngToWorld(lat: number, lng: number): WorldPoint2D {
  const x = (lng - ORIGIN_LNG) * METERS_PER_DEG_LNG;
  const z = -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT;
  return { x, z };
}

/** Convert local world coordinates (x, z) back to WGS84 (lat, lng). */
export function worldToLatLng(x: number, z: number): LatLng {
  const lat = ORIGIN_LAT - z / METERS_PER_DEG_LAT;
  const lng = ORIGIN_LNG + x / METERS_PER_DEG_LNG;
  return { lat, lng };
}

/** Compute planar distance in meters between two world points. */
export function worldDistance2D(a: WorldPoint2D, b: WorldPoint2D): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Haversine distance in meters between two WGS84 coordinates. */
export function haversineDistanceM(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG2RAD;
  const dLng = (b.lng - a.lng) * DEG2RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * DEG2RAD) * Math.cos(b.lat * DEG2RAD) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Convert WGS84 (lat, lng) to Web Mercator Slippy Tile (x, y) at zoom z. */
export function latLngToTile(lat: number, lng: number, z: number): TileCoord {
  const n = Math.pow(2, z);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = lat * DEG2RAD;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return { z, x, y };
}

/** Convert Slippy Tile corner (tx, ty) at zoom z to WGS84 (lat, lng). */
export function tileCornerToLatLng(z: number, tx: number, ty: number): LatLng {
  const n = Math.pow(2, z);
  const lng = (tx / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n)));
  const lat = latRad * RAD2DEG;
  return { lat, lng };
}

/** Get the world-space bounding box of a Web Mercator tile (z, tx, ty). */
export function tileToWorldBounds(z: number, tx: number, ty: number): WorldBounds {
  const nw = tileCornerToLatLng(z, tx, ty);
  const se = tileCornerToLatLng(z, tx + 1, ty + 1);
  const pNW = latLngToWorld(nw.lat, nw.lng);
  const pSE = latLngToWorld(se.lat, se.lng);
  return {
    minX: Math.min(pNW.x, pSE.x),
    maxX: Math.max(pNW.x, pSE.x),
    minZ: Math.min(pNW.z, pSE.z),
    maxZ: Math.max(pNW.z, pSE.z),
  };
}
