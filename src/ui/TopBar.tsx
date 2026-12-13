import React from 'react';
import { Button, ChipLabel, Select } from '../components/dads';
import { TIMETABLE_PRESETS, type TimetablePreset } from '../data/timetable';
import type { CameraMode } from '../world/CameraController';
import type { SimUiSnapshot } from '../world/SimulatorEngine';

interface TopBarProps {
  snapshot: SimUiSnapshot;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onChangePreset: (preset: TimetablePreset) => void;
  onChangeTimeScale: (scale: number) => void;
  onChangeCameraMode: (mode: CameraMode) => void;
  onToggleXray: () => void;
  onToggleMute: () => void;
}

function formatClock(totalSec: number): string {
  const s = Math.floor(totalSec) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const TopBar: React.FC<TopBarProps> = ({
  snapshot,
  drawerOpen,
  onToggleDrawer,
  onChangePreset,
  onChangeTimeScale,
  onChangeCameraMode,
  onToggleXray,
  onToggleMute,
}) => {
  return (
    <header
      className="fixed top-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-b border-solid-gray-300 text-solid-gray-900 shadow-sm"
      role="banner"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        {/* Left: Drawer toggle + Title + Clock */}
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="xs"
            onClick={onToggleDrawer}
            aria-expanded={drawerOpen}
            aria-label="探索・設定パネルを開閉"
          >
            {drawerOpen ? 'パネルを閉じる' : '駅・ダイヤパネル'}
          </Button>

          <div className="flex items-center gap-2">
            <span className="inline-block w-3 h-6 rounded-sm bg-[#5c1a2e]" aria-hidden="true" />
            <div>
              <h1 className="text-std-16B-170 leading-tight text-solid-gray-900">
                阪急・神戸高速 5km圏3Dシミュレーター
              </h1>
              <p className="text-oln-12N-100 text-solid-gray-600 hidden sm:block">
                宝塚線・神戸線・神戸高速鉄道（全41駅／5km圏 約{snapshot.coverageAreaKm2}km²網羅）
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 pl-2 border-l border-solid-gray-300">
            <span className="font-mono-num text-std-18B-160 text-blue-1000" aria-label="シミュレーション時刻">
              {formatClock(snapshot.simTimeSec)}
            </span>
            <ChipLabel variant="filled-1" color="blue">
              運行中 {snapshot.trains.length}編成
            </ChipLabel>
          </div>
        </div>

        {/* Center/Right: Timetable, Speed, Camera, X-Ray, Audio */}
        <div className="flex flex-wrap items-center gap-2">
          <Select
            blockSize="sm"
            aria-label="ダイヤ種別を選択"
            value={snapshot.preset}
            onChange={(e) => onChangePreset(e.target.value as TimetablePreset)}
            className="!h-9 !py-1 !text-sm !w-44"
          >
            {(Object.keys(TIMETABLE_PRESETS) as TimetablePreset[]).map((key) => (
              <option key={key} value={key}>
                {TIMETABLE_PRESETS[key].label}
              </option>
            ))}
          </Select>

          {/* Time scale controls */}
          <div className="flex items-center gap-1 bg-solid-gray-50 p-1 rounded-8 border border-solid-gray-300" role="group" aria-label="シミュレーション速度倍率">
            {[0, 1, 5, 20].map((scale) => (
              <Button
                key={scale}
                variant={snapshot.timeScale === scale ? 'solid-fill' : 'text'}
                size="xs"
                onClick={() => onChangeTimeScale(scale)}
              >
                {scale === 0 ? '停止' : `${scale}x`}
              </Button>
            ))}
          </div>

          {/* Camera mode selector */}
          <div className="flex items-center gap-1 bg-solid-gray-50 p-1 rounded-8 border border-solid-gray-300" role="group" aria-label="カメラ視点切替">
            {(
              [
                ['free', '自由俯瞰'],
                ['cab', '運転席'],
                ['chase', '列車追従'],
              ] as const
            ).map(([mode, label]) => (
              <Button
                key={mode}
                variant={snapshot.cameraMode === mode ? 'solid-fill' : 'text'}
                size="xs"
                onClick={() => onChangeCameraMode(mode)}
              >
                {label}
              </Button>
            ))}
          </div>

          {/* Underground X-Ray toggle */}
          <Button
            variant={snapshot.xrayMode ? 'solid-fill' : 'outline'}
            size="xs"
            onClick={onToggleXray}
            aria-pressed={snapshot.xrayMode}
            title="神戸高速鉄道の地下区間を地表から透過確認します"
          >
            地下透過 {snapshot.xrayMode ? 'ON' : 'OFF'}
          </Button>

          {/* Sound toggle */}
          <Button
            variant={!snapshot.muted ? 'solid-fill' : 'outline'}
            size="xs"
            onClick={onToggleMute}
            aria-pressed={!snapshot.muted}
          >
            {snapshot.muted ? '音声 OFF' : '音声 ON'}
          </Button>
        </div>
      </div>
    </header>
  );
};
