import { describe, expect, it } from 'vitest';
import { TimetableEngine } from '../sim/TimetableEngine';

describe('TimetableEngine', () => {
  const flatElev = () => 5;

  it('populates active trains across all 4 routes for morning, daytime, and evening presets', () => {
    const engine = new TimetableEngine(flatElev);

    for (const preset of ['daytime', 'morning_rush', 'evening_rush'] as const) {
      engine.loadPreset(preset);
      const trains = engine.getAllTrains();
      expect(trains.length).toBeGreaterThan(15);

      const routeIds = new Set(trains.map((t) => t.routeId));
      expect(routeIds.has('hankyu_takarazuka')).toBe(true);
      expect(routeIds.has('hankyu_kobe_tozai')).toBe(true);
      expect(routeIds.has('hanshin_sanyo_tozai')).toBe(true);
      expect(routeIds.has('shintetsu_namboku')).toBe(true);
    }
  });

  it('advances trains smoothly on update and supports manual control takeover', () => {
    const engine = new TimetableEngine(flatElev);
    const t0 = engine.getSimTimeSec();
    const focused = engine.getFocusedTrain();
    expect(focused).not.toBeNull();

    engine.setTimeScale(5);
    engine.update(0.1);
    expect(engine.getSimTimeSec()).toBeGreaterThan(t0);

    if (focused) {
      engine.setManualControl(focused.id, true);
      expect(engine.getFocusedTrain()?.isPlayerControlled).toBe(true);
      expect(engine.getTimeScale()).toBe(1);
      engine.setPlayerNotch(4);
      expect(engine.getFocusedTrain()?.physics.notch).toBe(4);
    }
  });
});
