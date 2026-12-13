import { getRoute, type RouteId } from './routes';

export type TimetablePreset = 'morning_rush' | 'daytime' | 'evening_rush';
export type TrainServiceType =
  | 'limited_express' // 特急
  | 'commuter_limited_express' // 通勤特急
  | 'express' // 急行
  | 'semi_express' // 準急
  | 'local' // 普通
  | 'direct_limited_express'; // 直通特急（阪神・山陽）

export type OperatorLivery = 'hankyu' | 'hanshin' | 'sanyo' | 'shintetsu';

export interface ServicePatternDef {
  id: string;
  routeId: RouteId;
  serviceType: TrainServiceType;
  serviceLabel: string;
  livery: OperatorLivery;
  carCount: number;
  /** Direction: 1 = forward along route waypoints (e.g. Umeda -> Kobe/Takarazuka), -1 = reverse */
  direction: 1 | -1;
  /** Headway in seconds (e.g. 600 = 10-minute cycle) */
  headwaySec: number;
  /** Phase offset within headway cycle (seconds) */
  phaseOffsetSec: number;
  /** Scheduled stop station IDs in travel order */
  stopStationIds: string[];
  /** Target average cruise speed ratio relative to track speed limit */
  cruiseSpeedFactor: number;
  /** Dwell time at intermediate stops (seconds) */
  dwellSec: number;
}

export interface PresetConfig {
  id: TimetablePreset;
  label: string;
  startTimeSec: number; // Seconds from 00:00
  description: string;
  patterns: ServicePatternDef[];
}

const TAKARAZUKA_ALL = [
  'osaka-umeda',
  'nakatsu',
  'juso',
  'mikuni',
  'shonai',
  'hattori-tenjin',
  'sone',
  'okamachi',
  'toyonaka',
  'hotarugaike',
  'ishibashi-handaimae',
  'ikeda',
  'kawanishi-noseguchi',
  'hibarigaoka-hanayashiki',
  'yamamoto',
  'nakayama-kannon',
  'mefu-jinja',
  'kiyoshikojin',
  'takarazuka',
];

const TAKARAZUKA_EXPRESS = [
  'osaka-umeda',
  'juso',
  'toyonaka',
  'hotarugaike',
  'ishibashi-handaimae',
  'ikeda',
  'kawanishi-noseguchi',
  'hibarigaoka-hanayashiki',
  'yamamoto',
  'nakayama-kannon',
  'mefu-jinja',
  'kiyoshikojin',
  'takarazuka',
];

const KOBE_ALL_SHINKAICHI = [
  'osaka-umeda',
  'nakatsu',
  'juso',
  'kanzakigawa',
  'sonoda',
  'tsukaguchi',
  'mukonoso',
  'nishinomiya-kitaguchi',
  'shukugawa',
  'ashiyagawa',
  'okamoto',
  'mikage',
  'rokko',
  'oji-koen',
  'kasuganomichi',
  'kobe-sannomiya',
  'hanakuma',
  'kosoku-kobe',
  'shinkaichi',
];

const KOBE_LIMITED_EXPRESS = [
  'osaka-umeda',
  'juso',
  'nishinomiya-kitaguchi',
  'shukugawa',
  'okamoto',
  'kobe-sannomiya',
  'hanakuma',
  'kosoku-kobe',
  'shinkaichi',
];

const KOBE_COMMUTER_LIMITED_EXPRESS = [
  'osaka-umeda',
  'juso',
  'tsukaguchi',
  'nishinomiya-kitaguchi',
  'shukugawa',
  'okamoto',
  'kobe-sannomiya',
  'hanakuma',
  'kosoku-kobe',
  'shinkaichi',
];

const HANSHIN_SANYO_ALL = [
  'motomachi',
  'nishimotomachi',
  'kosoku-kobe',
  'shinkaichi',
  'daikai',
  'kosoku-nagata',
  'nishidai',
];

const HANSHIN_SANYO_DIRECT_LTD = [
  'motomachi',
  'kosoku-kobe',
  'shinkaichi',
  'kosoku-nagata',
  'nishidai',
];

const SHINTETSU_NAMBOKU = ['shinkaichi', 'minatogawa'];

function makeBidirectionalPatterns(
  base: Omit<ServicePatternDef, 'id' | 'direction' | 'stopStationIds'> & {
    idPrefix: string;
    forwardStops: string[];
    reversePhaseShiftSec?: number;
  },
): ServicePatternDef[] {
  const revShift = base.reversePhaseShiftSec ?? Math.round(base.headwaySec * 0.5);
  return [
    {
      ...base,
      id: `${base.idPrefix}_down`,
      direction: 1,
      stopStationIds: base.forwardStops,
    },
    {
      ...base,
      id: `${base.idPrefix}_up`,
      direction: -1,
      phaseOffsetSec: (base.phaseOffsetSec + revShift) % base.headwaySec,
      stopStationIds: [...base.forwardStops].reverse(),
    },
  ];
}

export const TIMETABLE_PRESETS: Record<TimetablePreset, PresetConfig> = {
  daytime: {
    id: 'daytime',
    label: '平日日中（10分サイクル）',
    startTimeSec: 12 * 3600, // 12:00:00
    description: '阪急神戸線（特急・普通各10分毎）、宝塚線（急行・普通各10分毎）、神戸高速直通の標準パターンダイヤ',
    patterns: [
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_ltd',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'limited_express',
        serviceLabel: '特急',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 600,
        phaseOffsetSec: 0,
        forwardStops: KOBE_LIMITED_EXPRESS,
        cruiseSpeedFactor: 0.96,
        dwellSec: 25,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_loc',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 600,
        phaseOffsetSec: 120,
        forwardStops: KOBE_ALL_SHINKAICHI,
        cruiseSpeedFactor: 0.88,
        dwellSec: 20,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_exp',
        routeId: 'hankyu_takarazuka',
        serviceType: 'express',
        serviceLabel: '急行',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 600,
        phaseOffsetSec: 60,
        forwardStops: TAKARAZUKA_EXPRESS,
        cruiseSpeedFactor: 0.94,
        dwellSec: 22,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_loc',
        routeId: 'hankyu_takarazuka',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 600,
        phaseOffsetSec: 240,
        forwardStops: TAKARAZUKA_ALL,
        cruiseSpeedFactor: 0.86,
        dwellSec: 18,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'hs_dltd',
        routeId: 'hanshin_sanyo_tozai',
        serviceType: 'direct_limited_express',
        serviceLabel: '直通特急',
        livery: 'sanyo',
        carCount: 6,
        headwaySec: 900,
        phaseOffsetSec: 180,
        forwardStops: HANSHIN_SANYO_DIRECT_LTD,
        cruiseSpeedFactor: 0.94,
        dwellSec: 22,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'hs_loc',
        routeId: 'hanshin_sanyo_tozai',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hanshin',
        carCount: 4,
        headwaySec: 600,
        phaseOffsetSec: 360,
        forwardStops: HANSHIN_SANYO_ALL,
        cruiseSpeedFactor: 0.86,
        dwellSec: 18,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'st_loc',
        routeId: 'shintetsu_namboku',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'shintetsu',
        carCount: 4,
        headwaySec: 480,
        phaseOffsetSec: 90,
        forwardStops: SHINTETSU_NAMBOKU,
        cruiseSpeedFactor: 0.85,
        dwellSec: 25,
      }),
    ],
  },

  morning_rush: {
    id: 'morning_rush',
    label: '朝ラッシュ（07:30〜）',
    startTimeSec: 7 * 3600 + 30 * 60, // 07:30:00
    description: '通勤特急・急行・普通が高密度運行（6〜8分間隔）する平日朝ラッシュダイヤ',
    patterns: [
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_cltd',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'commuter_limited_express',
        serviceLabel: '通勤特急',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 420,
        phaseOffsetSec: 0,
        forwardStops: KOBE_COMMUTER_LIMITED_EXPRESS,
        cruiseSpeedFactor: 0.96,
        dwellSec: 30,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_loc',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 420,
        phaseOffsetSec: 180,
        forwardStops: KOBE_ALL_SHINKAICHI,
        cruiseSpeedFactor: 0.88,
        dwellSec: 25,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_exp',
        routeId: 'hankyu_takarazuka',
        serviceType: 'express',
        serviceLabel: '急行',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 420,
        phaseOffsetSec: 60,
        forwardStops: TAKARAZUKA_EXPRESS,
        cruiseSpeedFactor: 0.94,
        dwellSec: 28,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_loc',
        routeId: 'hankyu_takarazuka',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 480,
        phaseOffsetSec: 210,
        forwardStops: TAKARAZUKA_ALL,
        cruiseSpeedFactor: 0.86,
        dwellSec: 24,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'hs_dltd',
        routeId: 'hanshin_sanyo_tozai',
        serviceType: 'direct_limited_express',
        serviceLabel: '直通特急',
        livery: 'hanshin',
        carCount: 6,
        headwaySec: 600,
        phaseOffsetSec: 120,
        forwardStops: HANSHIN_SANYO_DIRECT_LTD,
        cruiseSpeedFactor: 0.94,
        dwellSec: 26,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'st_loc',
        routeId: 'shintetsu_namboku',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'shintetsu',
        carCount: 4,
        headwaySec: 360,
        phaseOffsetSec: 60,
        forwardStops: SHINTETSU_NAMBOKU,
        cruiseSpeedFactor: 0.85,
        dwellSec: 25,
      }),
    ],
  },

  evening_rush: {
    id: 'evening_rush',
    label: '夕方ラッシュ（18:00〜）',
    startTimeSec: 18 * 3600, // 18:00:00
    description: '大阪梅田発の特急・急行・準急が連続発車する夕方帰宅時間帯ダイヤ',
    patterns: [
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_ltd',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'limited_express',
        serviceLabel: '特急',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 480,
        phaseOffsetSec: 0,
        forwardStops: KOBE_LIMITED_EXPRESS,
        cruiseSpeedFactor: 0.96,
        dwellSec: 28,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'kb_loc',
        routeId: 'hankyu_kobe_tozai',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 480,
        phaseOffsetSec: 200,
        forwardStops: KOBE_ALL_SHINKAICHI,
        cruiseSpeedFactor: 0.88,
        dwellSec: 24,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_exp',
        routeId: 'hankyu_takarazuka',
        serviceType: 'express',
        serviceLabel: '急行',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 480,
        phaseOffsetSec: 90,
        forwardStops: TAKARAZUKA_EXPRESS,
        cruiseSpeedFactor: 0.94,
        dwellSec: 26,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'tk_loc',
        routeId: 'hankyu_takarazuka',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'hankyu',
        carCount: 8,
        headwaySec: 540,
        phaseOffsetSec: 260,
        forwardStops: TAKARAZUKA_ALL,
        cruiseSpeedFactor: 0.86,
        dwellSec: 22,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'hs_dltd',
        routeId: 'hanshin_sanyo_tozai',
        serviceType: 'direct_limited_express',
        serviceLabel: '直通特急',
        livery: 'sanyo',
        carCount: 6,
        headwaySec: 600,
        phaseOffsetSec: 150,
        forwardStops: HANSHIN_SANYO_DIRECT_LTD,
        cruiseSpeedFactor: 0.94,
        dwellSec: 24,
      }),
      ...makeBidirectionalPatterns({
        idPrefix: 'st_loc',
        routeId: 'shintetsu_namboku',
        serviceType: 'local',
        serviceLabel: '普通',
        livery: 'shintetsu',
        carCount: 4,
        headwaySec: 420,
        phaseOffsetSec: 90,
        forwardStops: SHINTETSU_NAMBOKU,
        cruiseSpeedFactor: 0.85,
        dwellSec: 25,
      }),
    ],
  },
};

export interface ScheduledStopEntry {
  stationId: string;
  stationName: string;
  distanceM: number;
  arrivalOffsetSec: number;
  departureOffsetSec: number;
}

/**
 * Compute realistic stop-to-stop arrival/departure schedule offsets for a ServicePatternDef
 * based on actual track distances and service speed factor.
 */
export function computePatternSchedule(pattern: ServicePatternDef): {
  entries: ScheduledStopEntry[];
  totalTripSec: number;
} {
  const route = getRoute(pattern.routeId);
  const stopMap = new Map(route.stops.map((s) => [s.station.id, s]));

  const entries: ScheduledStopEntry[] = [];
  let t = 0;

  for (let i = 0; i < pattern.stopStationIds.length; i++) {
    const sid = pattern.stopStationIds[i];
    const stop = stopMap.get(sid);
    if (!stop) continue;

    if (i > 0) {
      const prev = entries[entries.length - 1];
      const dist = Math.abs(stop.distanceM - prev.distanceM);
      // Realistic average speed including acceleration/deceleration
      const avgKmh = Math.max(36, route.maxSpeedKmh * pattern.cruiseSpeedFactor * 0.72);
      const runSec = Math.max(45, dist / (avgKmh / 3.6) + 22);
      t += runSec;
    }

    const arrivalOffsetSec = t;
    const dwell = i === 0 || i === pattern.stopStationIds.length - 1 ? 30 : pattern.dwellSec;
    t += dwell;

    entries.push({
      stationId: sid,
      stationName: stop.station.name,
      distanceM: stop.distanceM,
      arrivalOffsetSec,
      departureOffsetSec: t,
    });
  }

  return { entries, totalTripSec: t };
}
