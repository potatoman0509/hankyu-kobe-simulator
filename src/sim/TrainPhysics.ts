/**
 * Realistic Japanese commuter EMU train physics model (Hankyu 1000/9000 series class).
 *
 * Notch convention:
 *   +4 .. +1 : Power (P4 max .. P1)
 *    0       : Coast (N)
 *   -1 .. -7 : Service Brake (B1 .. B7)
 *   -8       : Emergency Brake (EB)
 */

export type MasterNotch = -8 | -7 | -6 | -5 | -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;

export interface TrainPhysicsState {
  /** Speed in m/s (always >= 0) */
  speedMs: number;
  /** Current acceleration in m/s^2 */
  accelMs2: number;
  /** Instantaneous jerk in m/s^3 (for ride comfort evaluation) */
  jerkMs3: number;
  /** Commanded master controller notch */
  notch: MasterNotch;
  /** Current track gradient in permille (‰, positive = uphill in travel direction) */
  gradientPermille: number;
}

const GRAVITY = 9.80665;
const MAX_POWER_ACCEL = 0.92; // ~3.3 km/h/s (typical Hankyu 1000 series)
const MAX_SERVICE_DECEL = 1.12; // ~4.0 km/h/s at B7
const EMERGENCY_DECEL = 1.38; // ~5.0 km/h/s at EB

export function formatNotchLabel(notch: MasterNotch): string {
  if (notch > 0) return `P${notch}`;
  if (notch === 0) return 'N';
  if (notch === -8) return 'EB';
  return `B${Math.abs(notch)}`;
}

export function clampNotch(n: number): MasterNotch {
  const clamped = Math.max(-8, Math.min(4, Math.round(n)));
  return clamped as MasterNotch;
}

/**
 * Step train longitudinal physics by dt seconds.
 * Includes:
 * - Speed-dependent traction curve (constant torque below 45 km/h, tapering above)
 * - Davis rolling + aerodynamic resistance
 * - Real elevation gradient resistance (g * gradient)
 * - Service & emergency braking with zero-speed clamping
 */
export function stepTrainPhysics(
  state: TrainPhysicsState,
  dt: number,
  gradientPermille: number,
  atsEmergencyActive = false,
): { distanceDeltaM: number; nextState: TrainPhysicsState } {
  const effectiveNotch: MasterNotch = atsEmergencyActive ? -8 : state.notch;
  const v = Math.max(0, state.speedMs);
  const vKmh = v * 3.6;

  // 1. Tractive or braking acceleration (m/s^2)
  let commandAccel = 0;
  if (effectiveNotch > 0) {
    const powerFraction = effectiveNotch / 4;
    // Constant acceleration up to ~48 km/h, then hyperbolic power taper
    const speedTaper = vKmh <= 48 ? 1.0 : Math.max(0.22, 48 / vKmh);
    commandAccel = MAX_POWER_ACCEL * powerFraction * speedTaper;
  } else if (effectiveNotch < 0) {
    if (effectiveNotch === -8) {
      commandAccel = -EMERGENCY_DECEL;
    } else {
      commandAccel = -MAX_SERVICE_DECEL * (Math.abs(effectiveNotch) / 7);
    }
  }

  // 2. Davis running resistance (rolling + mechanical + aerodynamic drag) in m/s^2
  const davisResist =
    v > 0.01 ? 0.014 + 0.00028 * v + 0.000042 * v * v : 0;

  // 3. Gradient resistance: positive gradientPermille = uphill -> resists forward motion
  const gradSlope = gradientPermille / 1000;
  const gradAccel = -GRAVITY * gradSlope;

  let netAccel = commandAccel - davisResist + gradAccel;

  // Holding brake prevents rollback when stopped and brake is applied
  if (v < 0.02 && effectiveNotch < 0) {
    netAccel = 0;
  }

  let nextSpeed = v + netAccel * dt;
  if (nextSpeed <= 0) {
    nextSpeed = 0;
    if (effectiveNotch <= 0) {
      netAccel = 0;
    }
  }

  // Cap physical top speed at 130 km/h (36.11 m/s)
  const maxPhysSpeed = 130 / 3.6;
  if (nextSpeed > maxPhysSpeed) {
    nextSpeed = maxPhysSpeed;
    netAccel = Math.min(0, netAccel);
  }

  const jerkMs3 = dt > 1e-4 ? (netAccel - state.accelMs2) / dt : 0;
  const distanceDeltaM = ((v + nextSpeed) * 0.5) * dt;

  return {
    distanceDeltaM,
    nextState: {
      speedMs: nextSpeed,
      accelMs2: netAccel,
      jerkMs3,
      notch: state.notch,
      gradientPermille,
    },
  };
}
