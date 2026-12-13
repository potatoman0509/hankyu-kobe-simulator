import { latLngToWorld, worldDistance2D, type WorldPoint2D } from '../geo/projection';
import { getStation, type LineGroup, type StationDef } from './stations';

export type RouteId =
  | 'hankyu_takarazuka'
  | 'hankyu_kobe_tozai'
  | 'hanshin_sanyo_tozai'
  | 'shintetsu_namboku';

export type TrackSegmentType = 'surface' | 'elevated' | 'bridge' | 'underground';

export interface RouteWaypoint {
  world: WorldPoint2D;
  distanceM: number;
  elevationOffsetM: number;
  segmentType: TrackSegmentType;
  speedLimitKmh: number;
  stationId?: string;
}

export interface RouteStationStop {
  station: StationDef;
  distanceM: number;
}

export interface RailwayRoute {
  id: RouteId;
  name: string;
  shortName: string;
  lineGroup: LineGroup;
  colorHex: string;
  maxSpeedKmh: number;
  totalLengthM: number;
  waypoints: RouteWaypoint[];
  stops: RouteStationStop[];
}

interface RawNode {
  stationId?: string;
  lat?: number;
  lng?: number;
  elevationOffsetM: number;
  segmentType: TrackSegmentType;
  speedLimitKmh: number;
}

function buildRoute(
  id: RouteId,
  name: string,
  shortName: string,
  lineGroup: LineGroup,
  colorHex: string,
  maxSpeedKmh: number,
  rawNodes: RawNode[],
): RailwayRoute {
  const waypoints: RouteWaypoint[] = [];
  const stops: RouteStationStop[] = [];
  let cumDist = 0;

  for (let i = 0; i < rawNodes.length; i++) {
    const node = rawNodes[i];
    let world: WorldPoint2D;
    let station: StationDef | undefined;

    if (node.stationId) {
      station = getStation(node.stationId);
      world = station.world;
    } else if (node.lat !== undefined && node.lng !== undefined) {
      world = latLngToWorld(node.lat, node.lng);
    } else {
      throw new Error(`Route ${id} node ${i} missing stationId and lat/lng`);
    }

    if (i > 0) {
      cumDist += worldDistance2D(waypoints[i - 1].world, world);
    }

    waypoints.push({
      world,
      distanceM: cumDist,
      elevationOffsetM: node.elevationOffsetM,
      segmentType: node.segmentType,
      speedLimitKmh: node.speedLimitKmh,
      stationId: node.stationId,
    });

    if (station) {
      stops.push({ station, distanceM: cumDist });
    }
  }

  return {
    id,
    name,
    shortName,
    lineGroup,
    colorHex,
    maxSpeedKmh,
    totalLengthM: cumDist,
    waypoints,
    stops,
  };
}

export const RAILWAY_ROUTES: RailwayRoute[] = [
  // 1. Hankyu Takarazuka Main Line (Osaka-Umeda -> Takarazuka)
  buildRoute(
    'hankyu_takarazuka',
    '阪急宝塚本線（大阪梅田〜宝塚）',
    '宝塚線',
    'takarazuka',
    '#E86A17',
    100,
    [
      { stationId: 'osaka-umeda', elevationOffsetM: 9.5, segmentType: 'elevated', speedLimitKmh: 55 },
      { stationId: 'nakatsu', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 75 },
      // Yodogawa River Bridge
      { lat: 34.7148, lng: 135.4867, elevationOffsetM: 9.0, segmentType: 'bridge', speedLimitKmh: 85 },
      { stationId: 'juso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 65 },
      { stationId: 'mikuni', elevationOffsetM: 7.0, segmentType: 'elevated', speedLimitKmh: 90 },
      { stationId: 'shonai', elevationOffsetM: 1.0, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'hattori-tenjin', elevationOffsetM: 1.0, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'sone', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'okamachi', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 90 },
      { stationId: 'toyonaka', elevationOffsetM: 8.0, segmentType: 'elevated', speedLimitKmh: 90 },
      { stationId: 'hotarugaike', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'ishibashi-handaimae', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 85 },
      { stationId: 'ikeda', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'kawanishi-noseguchi', elevationOffsetM: 8.0, segmentType: 'elevated', speedLimitKmh: 85 },
      { stationId: 'hibarigaoka-hanayashiki', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'yamamoto', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 100 },
      { stationId: 'nakayama-kannon', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 100 },
      { stationId: 'mefu-jinja', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'kiyoshikojin', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 85 },
      { stationId: 'takarazuka', elevationOffsetM: 6.5, segmentType: 'elevated', speedLimitKmh: 55 },
    ],
  ),

  // 2. Hankyu Kobe Main Line + Kobe Kosoku Tozai Line (Osaka-Umeda -> Kobe-Sannomiya -> Shinkaichi)
  buildRoute(
    'hankyu_kobe_tozai',
    '阪急神戸本線・神戸高速線（大阪梅田〜神戸三宮〜新開地）',
    '神戸線・高速線',
    'kobe',
    '#0072BC',
    115,
    [
      { stationId: 'osaka-umeda', elevationOffsetM: 9.5, segmentType: 'elevated', speedLimitKmh: 55 },
      { stationId: 'nakatsu', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 80 },
      // Yodogawa River Bridge
      { lat: 34.7147, lng: 135.4865, elevationOffsetM: 9.0, segmentType: 'bridge', speedLimitKmh: 90 },
      { stationId: 'juso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 75 },
      { stationId: 'kanzakigawa', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'sonoda', elevationOffsetM: 7.5, segmentType: 'elevated', speedLimitKmh: 115 },
      { stationId: 'tsukaguchi', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'mukonoso', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 115 },
      // Mukogawa River Bridge
      { lat: 34.7490, lng: 135.3750, elevationOffsetM: 7.5, segmentType: 'bridge', speedLimitKmh: 115 },
      { stationId: 'nishinomiya-kitaguchi', elevationOffsetM: 1.5, segmentType: 'surface', speedLimitKmh: 95 },
      { stationId: 'shukugawa', elevationOffsetM: 5.0, segmentType: 'elevated', speedLimitKmh: 115 },
      { stationId: 'ashiyagawa', elevationOffsetM: 6.0, segmentType: 'elevated', speedLimitKmh: 115 },
      { stationId: 'okamoto', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'mikage', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 110 },
      { stationId: 'rokko', elevationOffsetM: 1.2, segmentType: 'surface', speedLimitKmh: 105 },
      { stationId: 'oji-koen', elevationOffsetM: 6.5, segmentType: 'elevated', speedLimitKmh: 105 },
      { stationId: 'kasuganomichi', elevationOffsetM: 7.0, segmentType: 'elevated', speedLimitKmh: 95 },
      { stationId: 'kobe-sannomiya', elevationOffsetM: 8.5, segmentType: 'elevated', speedLimitKmh: 65 },
      // Underground tunnel portal descent west of Kobe-Sannomiya
      { lat: 34.6896, lng: 135.1872, elevationOffsetM: -4.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'hanakuma', elevationOffsetM: -13.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kosoku-kobe', elevationOffsetM: -14.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 55 },
    ],
  ),

  // 3. Kobe Kosoku Tozai Line (Hanshin / Sanyo Through: Motomachi -> Kosoku-Kobe -> Shinkaichi -> Nishidai)
  buildRoute(
    'hanshin_sanyo_tozai',
    '神戸高速鉄道 東西線（元町〜高速神戸〜新開地〜西代）',
    '神戸高速・東西',
    'kobe_kosoku',
    '#D9381E',
    75,
    [
      { stationId: 'motomachi', elevationOffsetM: -13.5, segmentType: 'underground', speedLimitKmh: 60 },
      { stationId: 'nishimotomachi', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'kosoku-kobe', elevationOffsetM: -14.5, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 65 },
      { stationId: 'daikai', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 75 },
      { stationId: 'kosoku-nagata', elevationOffsetM: -14.0, segmentType: 'underground', speedLimitKmh: 75 },
      { stationId: 'nishidai', elevationOffsetM: -12.0, segmentType: 'underground', speedLimitKmh: 55 },
    ],
  ),

  // 4. Kobe Kosoku Namboku Line (Shintetsu: Shinkaichi -> Minatogawa)
  buildRoute(
    'shintetsu_namboku',
    '神戸高速鉄道 南北線（新開地〜湊川）',
    '神戸高速・南北',
    'kobe_kosoku',
    '#008C52',
    60,
    [
      { stationId: 'shinkaichi', elevationOffsetM: -15.0, segmentType: 'underground', speedLimitKmh: 50 },
      { lat: 34.6775, lng: 135.1682, elevationOffsetM: -15.2, segmentType: 'underground', speedLimitKmh: 55 },
      { stationId: 'minatogawa', elevationOffsetM: -15.5, segmentType: 'underground', speedLimitKmh: 45 },
    ],
  ),
];

export const ROUTE_BY_ID: ReadonlyMap<RouteId, RailwayRoute> = new Map(
  RAILWAY_ROUTES.map((r) => [r.id, r]),
);

export function getRoute(id: RouteId): RailwayRoute {
  const r = ROUTE_BY_ID.get(id);
  if (!r) throw new Error(`Unknown route id: ${id}`);
  return r;
}

export interface SampledTrackPose {
  x: number;
  z: number;
  elevationOffsetM: number;
  tangentX: number;
  tangentZ: number;
  segmentType: TrackSegmentType;
  speedLimitKmh: number;
}

/**
 * Sample world position, tangent, elevation offset, segment type, and speed limit
 * at a given distance along a RailwayRoute.
 */
export function sampleRouteAtDistance(
  route: RailwayRoute,
  distanceM: number,
  lateralOffsetM = 0,
): SampledTrackPose {
  const clamped = Math.max(0, Math.min(route.totalLengthM, distanceM));
  const wps = route.waypoints;

  let idx = 0;
  for (let i = 0; i < wps.length - 1; i++) {
    if (clamped >= wps[i].distanceM && clamped <= wps[i + 1].distanceM) {
      idx = i;
      break;
    }
  }
  const a = wps[idx];
  const b = wps[Math.min(idx + 1, wps.length - 1)];
  const segLen = Math.max(1e-3, b.distanceM - a.distanceM);
  const t = Math.max(0, Math.min(1, (clamped - a.distanceM) / segLen));

  const dx = b.world.x - a.world.x;
  const dz = b.world.z - a.world.z;
  const len = Math.hypot(dx, dz) || 1;
  const tangentX = dx / len;
  const tangentZ = dz / len;

  // Right-hand perpendicular vector in XZ plane: (-tangentZ, tangentX)
  const rightX = -tangentZ;
  const rightZ = tangentX;

  const x = a.world.x + dx * t + rightX * lateralOffsetM;
  const z = a.world.z + dz * t + rightZ * lateralOffsetM;
  const elevationOffsetM = a.elevationOffsetM + (b.elevationOffsetM - a.elevationOffsetM) * t;
  const segmentType = t < 0.5 ? a.segmentType : b.segmentType;
  const speedLimitKmh = Math.min(a.speedLimitKmh, b.speedLimitKmh);

  return {
    x,
    z,
    elevationOffsetM,
    tangentX,
    tangentZ,
    segmentType,
    speedLimitKmh,
  };
}
