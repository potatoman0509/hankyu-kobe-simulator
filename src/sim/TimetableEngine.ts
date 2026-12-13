import { getRoute, sampleRouteAtDistance, type RouteId } from '../data/routes';
import {
  computePatternSchedule,
  TIMETABLE_PRESETS,
  type OperatorLivery,
  type ScheduledStopEntry,
  type ServicePatternDef,
  type TimetablePreset,
} from '../data/timetable';
import { evaluateStationStop, type StopEvaluationResult } from './DrivingEvaluator';
import { evaluateSignalAndAts, type SignalAndAtsStatus } from './SignalSystem';
import {
  stepTrainPhysics,
  type MasterNotch,
  type TrainPhysicsState,
} from './TrainPhysics';

export interface ActiveTrain {
  id: string;
  trainNumber: string;
  pattern: ServicePatternDef;
  routeId: RouteId;
  livery: OperatorLivery;
  carCount: number;
  direction: 1 | -1;
  /** Distance from route start (m) */
  distanceM: number;
  /** World 3D position of leading car */
  worldX: number;
  worldY: number;
  worldZ: number;
  forwardX: number;
  forwardZ: number;
  isUnderground: boolean;
  physics: TrainPhysicsState;
  signal: SignalAndAtsStatus;
  /** True when controlled manually by the user */
  isPlayerControlled: boolean;
  /** Timetable tracking */
  schedule: ScheduledStopEntry[];
  departureOriginTimeSec: number;
  nextStopIndex: number;
  dwellRemainingSec: number;
  isStoppedAtStation: boolean;
  delaySec: number;
  /** Manual driving evaluation accumulators for current leg */
  legAtsViolations: number;
  legHarshBrakes: number;
  lastEvaluation: StopEvaluationResult | null;
}

export interface TimetableSnapshot {
  simTimeSec: number;
  preset: TimetablePreset;
  timeScale: number;
  trains: ActiveTrain[];
  focusedTrainId: string | null;
}

const TRACK_LATERAL_OFFSET_M = 2.1; // Left-hand running in Japan!

/**
 * Core Railway Simulation & Real-World Pattern Timetable Dispatcher.
 * Manages all AI trains across Hankyu Takarazuka, Hankyu Kobe, and Kobe Kosoku lines,
 * plus seamless manual takeover of any train with full physics, ATS, and stop evaluation.
 */
export class TimetableEngine {
  private preset: TimetablePreset = 'daytime';
  private simTimeSec: number = TIMETABLE_PRESETS.daytime.startTimeSec;
  private timeScale = 1;
  private trains = new Map<string, ActiveTrain>();
  private focusedTrainId: string | null = null;
  private getElevation: (x: number, z: number) => number;
  private onEvaluationCallback?: (result: StopEvaluationResult) => void;
  private onDepartureBellCallback?: () => void;

  constructor(
    getElevation: (x: number, z: number) => number,
    callbacks?: {
      onEvaluation?: (result: StopEvaluationResult) => void;
      onDepartureBell?: () => void;
    },
  ) {
    this.getElevation = getElevation;
    this.onEvaluationCallback = callbacks?.onEvaluation;
    this.onDepartureBellCallback = callbacks?.onDepartureBell;
    this.loadPreset('daytime');
  }

  getPreset(): TimetablePreset {
    return this.preset;
  }

  getSimTimeSec(): number {
    return this.simTimeSec;
  }

  getTimeScale(): number {
    return this.timeScale;
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0, Math.min(20, scale));
  }

  getFocusedTrain(): ActiveTrain | null {
    if (!this.focusedTrainId) return null;
    return this.trains.get(this.focusedTrainId) ?? null;
  }

  getAllTrains(): ActiveTrain[] {
    return Array.from(this.trains.values());
  }

  /**
   * Load a timetable preset (morning_rush / daytime / evening_rush) and pre-populate
   * all trains currently mid-journey along all 4 routes so the network is immediately alive.
   */
  loadPreset(preset: TimetablePreset): void {
    this.preset = preset;
    const cfg = TIMETABLE_PRESETS[preset];
    this.simTimeSec = cfg.startTimeSec;
    this.trains.clear();

    let seq = 1001;
    for (const pattern of cfg.patterns) {
      const { entries, totalTripSec } = computePatternSchedule(pattern);
      if (entries.length < 2) continue;

      // Spawn trains spaced by headwaySec that are currently active within [0, totalTripSec]
      const numActive = Math.max(1, Math.ceil(totalTripSec / pattern.headwaySec));
      for (let k = 0; k < numActive; k++) {
        const elapsedSec = (k * pattern.headwaySec + pattern.phaseOffsetSec) % totalTripSec;
        const originTime = this.simTimeSec - elapsedSec;

        // Interpolate initial distance & stop index from schedule
        let stopIdx = 1;
        let distM = entries[0].distanceM;
        let dwellRem = 0;
        let isStopped = false;

        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (elapsedSec <= e.departureOffsetSec) {
            if (elapsedSec >= e.arrivalOffsetSec) {
              // Dwelling at station i
              distM = e.distanceM;
              stopIdx = Math.min(entries.length - 1, i + 1);
              dwellRem = Math.max(1, e.departureOffsetSec - elapsedSec);
              isStopped = true;
            } else if (i > 0) {
              const prev = entries[i - 1];
              const frac =
                (elapsedSec - prev.departureOffsetSec) /
                Math.max(1, e.arrivalOffsetSec - prev.departureOffsetSec);
              distM = prev.distanceM + (e.distanceM - prev.distanceM) * Math.max(0, Math.min(1, frac));
              stopIdx = i;
              isStopped = false;
            }
            break;
          }
        }

        const trainId = `${pattern.id}_${k}`;
        const trainNumber = `${pattern.routeId === 'hankyu_takarazuka' ? 'T' : pattern.routeId === 'hankyu_kobe_tozai' ? 'K' : pattern.routeId === 'hanshin_sanyo_tozai' ? 'H' : 'S'}${seq++}`;

        const train = this.createTrainInstance({
          id: trainId,
          trainNumber,
          pattern,
          schedule: entries,
          departureOriginTimeSec: originTime,
          distanceM: distM,
          nextStopIndex: stopIdx,
          dwellRemainingSec: dwellRem,
          isStoppedAtStation: isStopped,
        });
        this.trains.set(trainId, train);
      }
    }

    // Focus the first Hankyu Kobe Limited Express heading west by default
    const defaultTrain =
      Array.from(this.trains.values()).find(
        (t) => t.routeId === 'hankyu_kobe_tozai' && t.direction === 1,
      ) ?? Array.from(this.trains.values())[0];
    this.focusedTrainId = defaultTrain ? defaultTrain.id : null;
  }

  private createTrainInstance(params: {
    id: string;
    trainNumber: string;
    pattern: ServicePatternDef;
    schedule: ScheduledStopEntry[];
    departureOriginTimeSec: number;
    distanceM: number;
    nextStopIndex: number;
    dwellRemainingSec: number;
    isStoppedAtStation: boolean;
  }): ActiveTrain {
    const route = getRoute(params.pattern.routeId);
    // Japan left-hand traffic: forward (+1) keeps left (-offset), reverse (-1) keeps right (+offset)
    const latOffset = params.pattern.direction === 1 ? -TRACK_LATERAL_OFFSET_M : TRACK_LATERAL_OFFSET_M;
    const pose = sampleRouteAtDistance(route, params.distanceM, latOffset);
    const groundY = this.getElevation(pose.x, pose.z);

    return {
      id: params.id,
      trainNumber: params.trainNumber,
      pattern: params.pattern,
      routeId: params.pattern.routeId,
      livery: params.pattern.livery,
      carCount: params.pattern.carCount,
      direction: params.pattern.direction,
      distanceM: params.distanceM,
      worldX: pose.x,
      worldY: groundY + pose.elevationOffsetM,
      worldZ: pose.z,
      forwardX: pose.tangentX * params.pattern.direction,
      forwardZ: pose.tangentZ * params.pattern.direction,
      isUnderground: pose.segmentType === 'underground',
      physics: {
        speedMs: params.isStoppedAtStation ? 0 : 14,
        accelMs2: 0,
        jerkMs3: 0,
        notch: params.isStoppedAtStation ? -4 : 0,
        gradientPermille: 0,
      },
      signal: {
        aspect: 'G',
        trackSpeedLimitKmh: pose.speedLimitKmh,
        signalSpeedLimitKmh: pose.speedLimitKmh,
        effectiveSpeedLimitKmh: pose.speedLimitKmh,
        aheadTrainDistanceM: null,
        atsAlarm: false,
        atsEbActive: false,
        overspeedKmh: 0,
      },
      isPlayerControlled: false,
      schedule: params.schedule,
      departureOriginTimeSec: params.departureOriginTimeSec,
      nextStopIndex: params.nextStopIndex,
      dwellRemainingSec: params.dwellRemainingSec,
      isStoppedAtStation: params.isStoppedAtStation,
      delaySec: 0,
      legAtsViolations: 0,
      legHarshBrakes: 0,
      lastEvaluation: null,
    };
  }

  /** Select a train to follow or inspect. */
  focusTrain(trainId: string): void {
    if (this.trains.has(trainId)) {
      this.focusedTrainId = trainId;
    }
  }

  /** Toggle manual driving takeover on the specified (or currently focused) train. */
  setManualControl(trainId: string, manual: boolean): void {
    for (const t of this.trains.values()) {
      t.isPlayerControlled = false;
    }
    const target = this.trains.get(trainId);
    if (!target) return;
    this.focusedTrainId = trainId;
    target.isPlayerControlled = manual;
    if (manual) {
      target.legAtsViolations = 0;
      target.legHarshBrakes = 0;
      // Set timeScale to 1x when taking manual control for accurate driving feel
      if (this.timeScale > 1 || this.timeScale === 0) {
        this.timeScale = 1;
      }
    }
  }

  /** Apply a manual master controller notch to the currently player-controlled train. */
  setPlayerNotch(notch: MasterNotch): void {
    const train = this.getFocusedTrain();
    if (!train || !train.isPlayerControlled) return;
    train.physics.notch = notch;
  }

  /** Advance the entire railway simulation by realDt seconds. */
  update(realDt: number): void {
    const clampedRealDt = Math.min(0.1, Math.max(0, realDt));
    const simDt = clampedRealDt * this.timeScale;
    if (simDt <= 0) return;

    // Sub-step when running at high timeScale (5x/20x) for physics stability
    const steps = this.timeScale > 4 ? Math.ceil(this.timeScale / 2) : 1;
    const stepDt = simDt / steps;

    for (let s = 0; s < steps; s++) {
      this.simTimeSec = (this.simTimeSec + stepDt) % 86400;
      this.stepAllTrains(stepDt);
    }
  }

  private stepAllTrains(dt: number): void {
    const allTrains = Array.from(this.trains.values());

    for (const train of allTrains) {
      const route = getRoute(train.routeId);
      const latOffset = train.direction === 1 ? -TRACK_LATERAL_OFFSET_M : TRACK_LATERAL_OFFSET_M;
      const pose = sampleRouteAtDistance(route, train.distanceM, latOffset);

      // Compute real track gradient from elevation 30m ahead
      const aheadDist = Math.max(0, Math.min(route.totalLengthM, train.distanceM + train.direction * 30));
      const aheadPose = sampleRouteAtDistance(route, aheadDist, latOffset);
      const yNow = this.getElevation(pose.x, pose.z) + pose.elevationOffsetM;
      const yAhead = this.getElevation(aheadPose.x, aheadPose.z) + aheadPose.elevationOffsetM;
      const distSpan = Math.max(1, Math.abs(aheadDist - train.distanceM));
      const gradientPermille = Math.max(-35, Math.min(35, ((yAhead - yNow) / distSpan) * 1000));

      // Find closest ahead train on the same route & direction
      let minAheadDist: number | null = null;
      for (const other of allTrains) {
        if (other.id === train.id || other.routeId !== train.routeId || other.direction !== train.direction) {
          continue;
        }
        const delta = (other.distanceM - train.distanceM) * train.direction;
        if (delta > 0 && (minAheadDist === null || delta < minAheadDist)) {
          minAheadDist = delta;
        }
      }

      // Evaluate signal & ATS
      const prevEb = train.signal.atsEbActive;
      train.signal = evaluateSignalAndAts({
        currentSpeedKmh: train.physics.speedMs * 3.6,
        trackSpeedLimitKmh: pose.speedLimitKmh,
        aheadTrainDistanceM: minAheadDist,
        previouslyEbActive: prevEb,
      });

      if (train.isPlayerControlled && train.signal.atsEbActive && !prevEb) {
        train.legAtsViolations++;
      }

      const nextStop = train.schedule[train.nextStopIndex];
      const distToNextStop = nextStop
        ? (nextStop.distanceM - train.distanceM) * train.direction
        : 0;

      // Update delay vs timetable
      if (nextStop) {
        const expectedArr = (train.departureOriginTimeSec + nextStop.arrivalOffsetSec) % 86400;
        let diff = this.simTimeSec - expectedArr;
        if (diff > 43200) diff -= 86400;
        if (diff < -43200) diff += 86400;
        train.delaySec = Math.round(diff);
      }

      // AI Driver Controller
      if (!train.isPlayerControlled) {
        this.runAiDriver(train, distToNextStop, dt);
      } else {
        // Player station stop detection & evaluation
        this.checkPlayerStationStop(train, distToNextStop, dt);
      }

      // Step longitudinal physics
      const { distanceDeltaM, nextState } = stepTrainPhysics(
        train.physics,
        dt,
        gradientPermille,
        train.signal.atsEbActive,
      );

      if (train.isPlayerControlled && Math.abs(nextState.jerkMs3) > 3.2 && nextState.speedMs > 1) {
        train.legHarshBrakes++;
      }

      train.physics = nextState;
      train.distanceM += distanceDeltaM * train.direction;

      // Handle terminal turnaround / loop
      if (
        (train.direction === 1 && train.distanceM >= route.totalLengthM - 5) ||
        (train.direction === -1 && train.distanceM <= 5)
      ) {
        this.resetTrainToOrigin(train);
      }

      // Refresh world pose
      const newPose = sampleRouteAtDistance(route, train.distanceM, latOffset);
      const newGroundY = this.getElevation(newPose.x, newPose.z);
      train.worldX = newPose.x;
      train.worldY = newGroundY + newPose.elevationOffsetM;
      train.worldZ = newPose.z;
      train.forwardX = newPose.tangentX * train.direction;
      train.forwardZ = newPose.tangentZ * train.direction;
      train.isUnderground = newPose.segmentType === 'underground';
    }
  }

  private runAiDriver(train: ActiveTrain, distToNextStop: number, dt: number): void {
    if (train.isStoppedAtStation) {
      train.physics.notch = -5;
      train.dwellRemainingSec -= dt;
      if (train.dwellRemainingSec <= 0) {
        train.isStoppedAtStation = false;
        if (train.id === this.focusedTrainId && this.onDepartureBellCallback) {
          this.onDepartureBellCallback();
        }
      }
      return;
    }

    const v = train.physics.speedMs;
    const targetLimitMs =
      (train.signal.effectiveSpeedLimitKmh * train.pattern.cruiseSpeedFactor) / 3.6;

    // Braking distance with comfortable 0.72 m/s^2 deceleration
    const brakingDist = (v * v) / (2 * 0.72);

    if (distToNextStop <= 4 && v < 1.2) {
      // Arrived at scheduled stop
      train.physics.speedMs = 0;
      train.physics.notch = -5;
      train.isStoppedAtStation = true;
      train.dwellRemainingSec = train.pattern.dwellSec;
      train.nextStopIndex = Math.min(train.schedule.length - 1, train.nextStopIndex + 1);
      return;
    }

    if (distToNextStop <= brakingDist + 25) {
      const reqDecel = (v * v) / Math.max(4, 2 * Math.max(1, distToNextStop));
      const bNotch = Math.min(7, Math.max(1, Math.round((reqDecel / 1.12) * 7)));
      train.physics.notch = -bNotch as MasterNotch;
    } else if (v > targetLimitMs + 0.8) {
      train.physics.notch = -2;
    } else if (v < targetLimitMs - 1.5) {
      train.physics.notch = 4;
    } else {
      train.physics.notch = 0;
    }
  }

  private checkPlayerStationStop(train: ActiveTrain, distToNextStop: number, dt: number): void {
    const nextStop = train.schedule[train.nextStopIndex];
    if (!nextStop) return;

    if (train.isStoppedAtStation) {
      train.dwellRemainingSec -= dt;
      if (train.dwellRemainingSec <= 0 && train.physics.notch > 0) {
        train.isStoppedAtStation = false;
        if (this.onDepartureBellCallback) this.onDepartureBellCallback();
      }
      return;
    }

    // If player stops within ±28m of the next scheduled stop platform
    if (Math.abs(distToNextStop) <= 28 && train.physics.speedMs < 0.15) {
      const result = evaluateStationStop({
        stationName: nextStop.stationName,
        stopErrorM: -distToNextStop,
        scheduleDelaySec: train.delaySec,
        atsViolations: train.legAtsViolations,
        harshBrakes: train.legHarshBrakes,
      });
      train.lastEvaluation = result;
      train.legAtsViolations = 0;
      train.legHarshBrakes = 0;
      train.isStoppedAtStation = true;
      train.dwellRemainingSec = 5;
      train.nextStopIndex = Math.min(train.schedule.length - 1, train.nextStopIndex + 1);
      if (this.onEvaluationCallback) {
        this.onEvaluationCallback(result);
      }
    } else if (distToNextStop < -45) {
      // Passed station without stopping -> advance to next stop
      train.nextStopIndex = Math.min(train.schedule.length - 1, train.nextStopIndex + 1);
    }
  }

  private resetTrainToOrigin(train: ActiveTrain): void {
    const firstStop = train.schedule[0];
    if (!firstStop) return;
    train.distanceM = firstStop.distanceM;
    train.nextStopIndex = 1;
    train.departureOriginTimeSec = this.simTimeSec;
    train.isStoppedAtStation = true;
    train.dwellRemainingSec = 15;
    train.physics.speedMs = 0;
    train.physics.notch = -4;
    train.delaySec = 0;
  }
}
