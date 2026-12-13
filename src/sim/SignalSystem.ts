export type SignalAspect = 'G' | 'Y' | 'R';

export interface SignalAndAtsStatus {
  aspect: SignalAspect;
  trackSpeedLimitKmh: number;
  signalSpeedLimitKmh: number;
  effectiveSpeedLimitKmh: number;
  aheadTrainDistanceM: number | null;
  atsAlarm: boolean;
  atsEbActive: boolean;
  overspeedKmh: number;
}

/**
 * Evaluate block signaling aspect and ATS protection status for a train.
 *
 * Block rules:
 * - Ahead train < 550m -> Red (R, 0 km/h)
 * - Ahead train < 1,250m -> Yellow (Y, 45 km/h)
 * - Otherwise -> Green (G, track limit)
 *
 * ATS rules:
 * - Overspeed > 3 km/h triggers ATS alarm chime
 * - Overspeed > 8 km/h (or approaching R signal at > 20 km/h) triggers ATS Emergency Brake (EB)
 */
export function evaluateSignalAndAts(params: {
  currentSpeedKmh: number;
  trackSpeedLimitKmh: number;
  aheadTrainDistanceM: number | null;
  previouslyEbActive: boolean;
}): SignalAndAtsStatus {
  const { currentSpeedKmh, trackSpeedLimitKmh, aheadTrainDistanceM, previouslyEbActive } =
    params;

  let aspect: SignalAspect = 'G';
  let signalSpeedLimitKmh = trackSpeedLimitKmh;

  if (aheadTrainDistanceM !== null) {
    if (aheadTrainDistanceM < 550) {
      aspect = 'R';
      signalSpeedLimitKmh = 0;
    } else if (aheadTrainDistanceM < 1250) {
      aspect = 'Y';
      signalSpeedLimitKmh = Math.min(trackSpeedLimitKmh, 45);
    }
  }

  const effectiveSpeedLimitKmh = Math.min(trackSpeedLimitKmh, signalSpeedLimitKmh);
  const overspeedKmh = Math.max(0, currentSpeedKmh - effectiveSpeedLimitKmh);

  const atsAlarm = overspeedKmh > 3 || (aspect === 'R' && currentSpeedKmh > 12);
  let atsEbActive = previouslyEbActive;

  if (overspeedKmh > 8 || (aspect === 'R' && currentSpeedKmh > 22)) {
    atsEbActive = true;
  } else if (previouslyEbActive && currentSpeedKmh < 1.0 && aspect !== 'R') {
    // ATS EB releases automatically once the train has come to a full stop
    atsEbActive = false;
  }

  return {
    aspect,
    trackSpeedLimitKmh,
    signalSpeedLimitKmh,
    effectiveSpeedLimitKmh,
    aheadTrainDistanceM,
    atsAlarm,
    atsEbActive,
    overspeedKmh,
  };
}
