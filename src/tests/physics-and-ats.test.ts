import { describe, expect, it } from 'vitest';
import { evaluateStationStop } from '../sim/DrivingEvaluator';
import { evaluateSignalAndAts } from '../sim/SignalSystem';
import { stepTrainPhysics, type TrainPhysicsState } from '../sim/TrainPhysics';

describe('Train Physics, Signal/ATS, and Driving Evaluator', () => {
  it('accelerates on P4 and decelerates to stop on B7, with uphill gradient reducing acceleration', () => {
    const flatStart: TrainPhysicsState = {
      speedMs: 0,
      accelMs2: 0,
      jerkMs3: 0,
      notch: 4,
      gradientPermille: 0,
    };
    const flatStep = stepTrainPhysics(flatStart, 1.0, 0, false);
    const uphillStep = stepTrainPhysics(flatStart, 1.0, 25, false); // 25‰ uphill

    expect(flatStep.nextState.speedMs).toBeGreaterThan(0.8);
    expect(uphillStep.nextState.speedMs).toBeLessThan(flatStep.nextState.speedMs);

    // Braking from 20 m/s
    let state: TrainPhysicsState = {
      speedMs: 20,
      accelMs2: 0,
      jerkMs3: 0,
      notch: -7,
      gradientPermille: 0,
    };
    for (let i = 0; i < 25; i++) {
      state = stepTrainPhysics(state, 1.0, 0, false).nextState;
    }
    expect(state.speedMs).toBe(0);
  });

  it('triggers Yellow/Red signal aspects and ATS EB on overspeed', () => {
    const green = evaluateSignalAndAts({
      currentSpeedKmh: 85,
      trackSpeedLimitKmh: 110,
      aheadTrainDistanceM: 3000,
      previouslyEbActive: false,
    });
    expect(green.aspect).toBe('G');
    expect(green.atsAlarm).toBe(false);
    expect(green.atsEbActive).toBe(false);

    const yellowOverspeed = evaluateSignalAndAts({
      currentSpeedKmh: 62,
      trackSpeedLimitKmh: 110,
      aheadTrainDistanceM: 900,
      previouslyEbActive: false,
    });
    expect(yellowOverspeed.aspect).toBe('Y');
    expect(yellowOverspeed.effectiveSpeedLimitKmh).toBe(45);
    expect(yellowOverspeed.atsAlarm).toBe(true);
    expect(yellowOverspeed.atsEbActive).toBe(true);

    const red = evaluateSignalAndAts({
      currentSpeedKmh: 30,
      trackSpeedLimitKmh: 90,
      aheadTrainDistanceM: 300,
      previouslyEbActive: false,
    });
    expect(red.aspect).toBe('R');
    expect(red.atsEbActive).toBe(true);
  });

  it('grades station stops accurately from S to C', () => {
    const sRank = evaluateStationStop({
      stationName: '西宮北口',
      stopErrorM: 0.3,
      scheduleDelaySec: 2,
      atsViolations: 0,
      harshBrakes: 0,
    });
    expect(sRank.grade).toBe('S');
    expect(sRank.score).toBe(100);

    const cRank = evaluateStationStop({
      stationName: '十三',
      stopErrorM: 15.0,
      scheduleDelaySec: 45,
      atsViolations: 2,
      harshBrakes: 3,
    });
    expect(cRank.grade).toBe('C');
    expect(cRank.score).toBeLessThan(65);
  });
});
