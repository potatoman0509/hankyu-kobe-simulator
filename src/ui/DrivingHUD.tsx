import React, { useEffect } from 'react';
import { Button, ChipLabel } from '../components/dads';
import { clampNotch, formatNotchLabel, type MasterNotch } from '../sim/TrainPhysics';
import type { SimUiSnapshot } from '../world/SimulatorEngine';

interface DrivingHUDProps {
  snapshot: SimUiSnapshot;
  onSetNotch: (notch: MasterNotch) => void;
  onToggleManual: (trainId: string, manual: boolean) => void;
  onPlayHorn: () => void;
  onDismissEvaluation: () => void;
}

const NOTCH_STEPS: MasterNotch[] = [-8, -7, -5, -3, -1, 0, 1, 2, 3, 4];

export const DrivingHUD: React.FC<DrivingHUDProps> = ({
  snapshot,
  onSetNotch,
  onToggleManual,
  onPlayHorn,
  onDismissEvaluation,
}) => {
  const train = snapshot.focusedTrain;

  // Keyboard shortcuts for authentic driving (W/S notch, N coast, Space EB, H horn)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!train) return;

      if (e.code === 'KeyH') {
        onPlayHorn();
        return;
      }
      if (!train.isPlayerControlled) return;

      if (e.code === 'KeyW') {
        e.preventDefault();
        onSetNotch(clampNotch(train.physics.notch + 1));
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        onSetNotch(clampNotch(train.physics.notch - 1));
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        onSetNotch(0);
      } else if (e.code === 'Space') {
        e.preventDefault();
        onSetNotch(-8);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [train, onSetNotch, onPlayHorn]);

  if (!train) return null;

  const speedKmh = train.physics.speedMs * 3.6;
  const nextStop = train.schedule[train.nextStopIndex];
  const distToNext = nextStop
    ? Math.max(0, Math.round((nextStop.distanceM - train.distanceM) * train.direction))
    : 0;
  const grad = train.physics.gradientPermille;

  return (
    <>
      {/* Station Stop Evaluation Toast */}
      {snapshot.latestEvaluation && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-4 z-30 w-80 bg-white border-2 border-blue-900 rounded-12 shadow-xl p-4 text-solid-gray-900"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-blue-900 text-white font-mono-num text-xl font-bold">
                {snapshot.latestEvaluation.grade}
              </span>
              <div>
                <div className="text-sm font-bold">{snapshot.latestEvaluation.stationName} 停車評価</div>
                <div className="font-mono-num text-xs text-solid-gray-600">
                  総合スコア {snapshot.latestEvaluation.score} / 100
                </div>
              </div>
            </div>
            <Button variant="text" size="xs" onClick={onDismissEvaluation}>
              閉じる
            </Button>
          </div>
          <p className="text-xs text-solid-gray-800 mb-2">{snapshot.latestEvaluation.comment}</p>
          <div className="grid grid-cols-2 gap-1 text-xs font-mono-num bg-solid-gray-50 p-2 rounded-8">
            <div>
              停止誤差: {snapshot.latestEvaluation.stopErrorM >= 0 ? '+' : ''}
              {snapshot.latestEvaluation.stopErrorM.toFixed(1)}m
            </div>
            <div>
              定時差: {snapshot.latestEvaluation.scheduleDelaySec >= 0 ? '+' : ''}
              {snapshot.latestEvaluation.scheduleDelaySec}秒
            </div>
            <div>ATS作動: {snapshot.latestEvaluation.atsViolations}回</div>
            <div>急制動: {snapshot.latestEvaluation.harshBrakes}回</div>
          </div>
        </div>
      )}

      {/* Main Bottom Cab HUD */}
      <section
        aria-label="列車運転HUD"
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[680px] max-w-[calc(100vw-24px)] bg-solid-gray-900/92 backdrop-blur-md border border-solid-gray-600 rounded-12 shadow-2xl text-white px-4 py-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-solid-gray-700">
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-xs px-2 py-0.5 rounded bg-solid-gray-800 text-solid-gray-200">
              {train.trainNumber}
            </span>
            <ChipLabel
              variant="filled-2"
              color={train.pattern.serviceType.includes('limited') ? 'red' : 'orange'}
            >
              {train.pattern.serviceLabel}
            </ChipLabel>
            <span className="text-sm font-bold">
              次駅: {nextStop ? nextStop.stationName : '終点'}
            </span>
            <span className="font-mono-num text-sm text-cyan-300 font-bold">
              残 {distToNext >= 1000 ? `${(distToNext / 1000).toFixed(2)} km` : `${distToNext} m`}
            </span>
            {train.isUnderground && (
              <ChipLabel variant="filled-2" color="purple">
                地下区間
              </ChipLabel>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`font-mono-num text-xs px-2 py-0.5 rounded font-bold ${
                Math.abs(train.delaySec) <= 10
                  ? 'bg-emerald-900/80 text-emerald-200'
                  : 'bg-amber-900/80 text-amber-200'
              }`}
            >
              {Math.abs(train.delaySec) <= 5
                ? '定時'
                : `${train.delaySec > 0 ? '延着 +' : '早着 '}${train.delaySec}秒`}
            </span>
            <Button variant="outline" size="xs" onClick={onPlayHorn} className="!bg-white">
              警笛 (H)
            </Button>
            <Button
              variant={train.isPlayerControlled ? 'solid-fill' : 'outline'}
              size="xs"
              className={train.isPlayerControlled ? '' : '!bg-white'}
              onClick={() => onToggleManual(train.id, !train.isPlayerControlled)}
            >
              {train.isPlayerControlled ? '手動運転中（解除）' : 'この列車を手動運転'}
            </Button>
          </div>
        </div>

        {/* Instruments Row */}
        <div className="grid grid-cols-12 gap-3 items-center">
          {/* Speedometer */}
          <div className="col-span-3 flex flex-col">
            <span className="text-[11px] text-solid-gray-400">速度 / 制限</span>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono-num text-3xl font-bold leading-none ${
                  train.signal.overspeedKmh > 0 ? 'text-red-400' : 'text-white'
                }`}
              >
                {speedKmh.toFixed(0)}
              </span>
              <span className="text-xs text-solid-gray-400">
                / {train.signal.effectiveSpeedLimitKmh} km/h
              </span>
            </div>
            <div className="text-[11px] font-mono-num text-solid-gray-300 mt-1">
              勾配: {grad >= 0 ? '+' : ''}
              {grad.toFixed(1)} ‰
            </div>
          </div>

          {/* Signal & ATS Lamp */}
          <div className="col-span-3 flex items-center gap-2.5 bg-solid-gray-800/80 rounded-8 px-2.5 py-2">
            <div className="flex flex-col gap-1" aria-label={`信号現示 ${train.signal.aspect}`}>
              <span
                className={`w-3.5 h-3.5 rounded-full ${
                  train.signal.aspect === 'G' ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-solid-gray-700'
                }`}
              />
              <span
                className={`w-3.5 h-3.5 rounded-full ${
                  train.signal.aspect === 'Y' ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-solid-gray-700'
                }`}
              />
              <span
                className={`w-3.5 h-3.5 rounded-full ${
                  train.signal.aspect === 'R' ? 'bg-red-500 shadow-[0_0_8px_#ef4444]' : 'bg-solid-gray-700'
                }`}
              />
            </div>
            <div className="text-xs leading-tight">
              <div className="font-bold">
                信号:{' '}
                {train.signal.aspect === 'G'
                  ? '進行 (G)'
                  : train.signal.aspect === 'Y'
                    ? '注意 (45)'
                    : '停止 (R)'}
              </div>
              <div
                className={`font-mono-num font-bold mt-0.5 ${
                  train.signal.atsEbActive
                    ? 'text-red-400 animate-pulse'
                    : train.signal.atsAlarm
                      ? 'text-amber-300 animate-pulse'
                      : 'text-emerald-300'
                }`}
              >
                {train.signal.atsEbActive
                  ? 'ATS 非常制動!'
                  : train.signal.atsAlarm
                    ? 'ATS 速度警報'
                    : 'ATS 正常'}
              </div>
            </div>
          </div>

          {/* One-Handle Master Controller */}
          <div className="col-span-6">
            <div className="flex items-center justify-between text-[11px] text-solid-gray-300 mb-1">
              <span>
                マスコン:{' '}
                <strong className="font-mono-num text-sm text-cyan-300">
                  {formatNotchLabel(train.physics.notch)}
                </strong>
              </span>
              <span className="hidden sm:inline">
                W:力行 / S:ブレーキ / N:惰行 / Space:EB
              </span>
            </div>
            <div className="grid grid-cols-10 gap-1">
              {NOTCH_STEPS.map((n) => {
                const active = train.physics.notch === n;
                const isEb = n === -8;
                const isBrake = n < 0 && !isEb;
                const isPower = n > 0;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={!train.isPlayerControlled}
                    onClick={() => onSetNotch(n)}
                    className={`h-8 rounded text-xs font-mono-num font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300 ${
                      active
                        ? isEb
                          ? 'bg-red-600 text-white ring-2 ring-white'
                          : isBrake
                            ? 'bg-amber-500 text-black ring-2 ring-white'
                            : isPower
                              ? 'bg-emerald-500 text-black ring-2 ring-white'
                              : 'bg-sky-400 text-black ring-2 ring-white'
                        : 'bg-solid-gray-800 text-solid-gray-300 hover:bg-solid-gray-700 disabled:opacity-50'
                    }`}
                  >
                    {formatNotchLabel(n)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
};
