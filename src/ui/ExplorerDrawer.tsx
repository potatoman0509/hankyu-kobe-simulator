import React, { useState } from 'react';
import { Button, Checkbox, ChipLabel, Divider, Select } from '../components/dads';
import { LANDMARKS, STATIONS, type LineGroup } from '../data/stations';
import type { TimeOfDay } from '../world/EnvironmentManager';
import type { SimUiSnapshot } from '../world/SimulatorEngine';
import type { MapLayerType } from '../world/TerrainTileManager';

interface ExplorerDrawerProps {
  open: boolean;
  snapshot: SimUiSnapshot;
  onJumpStation: (stationId: string) => void;
  onClearStationRings: () => void;
  onJumpLandmark: (landmarkId: string) => void;
  onRideTrain: (trainId: string, mode: 'cab' | 'chase') => void;
  onTakeManual: (trainId: string, manual: boolean) => void;
  onChangeMapLayer: (layer: MapLayerType) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onToggleUnion5km: (visible: boolean) => void;
  onToggleBuildings: (visible: boolean) => void;
  onToggleXray: (enabled: boolean) => void;
}

type DrawerTab = 'stations' | 'trains' | 'settings';

const LINE_TABS: Array<{ id: LineGroup; label: string; color: string }> = [
  { id: 'takarazuka', label: '宝塚線', color: '#E86A17' },
  { id: 'kobe', label: '神戸線', color: '#0072BC' },
  { id: 'kobe_kosoku', label: '神戸高速', color: '#D9381E' },
];

export const ExplorerDrawer: React.FC<ExplorerDrawerProps> = ({
  open,
  snapshot,
  onJumpStation,
  onClearStationRings,
  onJumpLandmark,
  onRideTrain,
  onTakeManual,
  onChangeMapLayer,
  onChangeTimeOfDay,
  onToggleUnion5km,
  onToggleBuildings,
  onToggleXray,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('stations');
  const [lineFilter, setLineFilter] = useState<LineGroup>('kobe');

  if (!open) return null;

  const filteredStations = STATIONS.filter((s) => s.lines.includes(lineFilter));

  return (
    <aside
      className="fixed top-[84px] xl:top-[64px] left-3 bottom-3 z-20 w-[340px] max-w-[calc(100vw-24px)] bg-white/95 backdrop-blur-md border border-solid-gray-300 rounded-12 shadow-lg text-solid-gray-900 flex flex-col overflow-hidden"
      aria-label="沿線探索・ダイヤ操作パネル"
    >
      {/* Main Tabs */}
      <div className="flex border-b border-solid-gray-300 bg-solid-gray-50 p-1.5 gap-1" role="tablist">
        {(
          [
            ['stations', '駅・5km探索'],
            ['trains', `運行ダイヤ (${snapshot.trains.length})`],
            ['settings', '地図・表示'],
          ] as const
        ).map(([tab, label]) => (
          <Button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            variant={activeTab === tab ? 'solid-fill' : 'text'}
            size="xs"
            className="flex-1"
            onClick={() => setActiveTab(tab)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto dads-scroll p-3 space-y-4">
        {activeTab === 'stations' && (
          <>
            {/* Quick Landmarks */}
            <section aria-label="主要ビューポイント">
              <h2 className="text-std-16B-170 text-solid-gray-900 mb-2">主要ビューポイント</h2>
              <div className="grid grid-cols-1 gap-1.5">
                {LANDMARKS.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => onJumpLandmark(lm.id)}
                    className="text-left px-3 py-2 rounded-8 border border-solid-gray-300 bg-solid-gray-50 hover:bg-blue-50 hover:border-blue-700 focus-visible:outline focus-visible:outline-4 focus-visible:outline-black focus-visible:bg-yellow-300 transition-colors"
                  >
                    <div className="text-sm font-bold text-solid-gray-900">{lm.name}</div>
                    <div className="text-xs text-solid-gray-600 line-clamp-1">{lm.description}</div>
                  </button>
                ))}
              </div>
            </section>

            <Divider />

            {/* Station Jump + 5km Ring Selector */}
            <section aria-label="全41駅ジャンプと5km圏リング">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-std-16B-170 text-solid-gray-900">駅一覧（クリックで5km圏表示）</h2>
                {snapshot.selectedStationId && (
                  <Button variant="text" size="xs" onClick={onClearStationRings}>
                    リング解除
                  </Button>
                )}
              </div>

              <div className="flex gap-1 mb-2">
                {LINE_TABS.map((lt) => (
                  <Button
                    key={lt.id}
                    variant={lineFilter === lt.id ? 'solid-fill' : 'outline'}
                    size="xs"
                    className="flex-1"
                    onClick={() => setLineFilter(lt.id)}
                  >
                    {lt.label}
                  </Button>
                ))}
              </div>

              <ul className="space-y-1">
                {filteredStations.map((st) => {
                  const selected = snapshot.selectedStationId === st.id;
                  return (
                    <li key={st.id}>
                      <button
                        type="button"
                        onClick={() => onJumpStation(st.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-8 border text-left transition-colors focus-visible:outline focus-visible:outline-4 focus-visible:outline-black focus-visible:bg-yellow-300 ${
                          selected
                            ? 'bg-blue-50 border-blue-900 font-bold'
                            : 'bg-white border-solid-gray-200 hover:bg-solid-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-solid-gray-800 text-white">
                            {st.code}
                          </span>
                          <span className="text-sm text-solid-gray-900">{st.name}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {st.structure === 'underground' && (
                            <ChipLabel variant="filled-1" color="purple">
                              地下
                            </ChipLabel>
                          )}
                          {st.isMajorHub && (
                            <ChipLabel variant="filled-1" color="orange">
                              主要
                            </ChipLabel>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}

        {activeTab === 'trains' && (
          <section aria-label="現在運行中の列車一覧" className="space-y-2">
            <p className="text-xs text-solid-gray-700">
              実在の運転パターンに沿って全4路線で同時運行中。任意の列車に「乗車（前面展望）」または「手動運転」へ引き継ぎできます。
            </p>
            <div className="space-y-2">
              {snapshot.trains.map((t) => {
                const isFocused = snapshot.focusedTrain?.id === t.id;
                const nextStop = t.schedule[t.nextStopIndex];
                const speedKmh = Math.round(t.physics.speedMs * 3.6);
                const dest = t.schedule[t.schedule.length - 1]?.stationName ?? '';
                return (
                  <div
                    key={t.id}
                    className={`p-2.5 rounded-8 border ${
                      isFocused
                        ? 'border-blue-900 bg-blue-50/70'
                        : 'border-solid-gray-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-xs font-bold text-solid-gray-700">
                          {t.trainNumber}
                        </span>
                        <ChipLabel
                          variant="filled-2"
                          color={
                            t.pattern.serviceType.includes('limited')
                              ? 'red'
                              : t.pattern.serviceType === 'express'
                                ? 'orange'
                                : 'blue'
                          }
                        >
                          {t.pattern.serviceLabel}
                        </ChipLabel>
                        <span className="text-xs font-bold text-solid-gray-900">{dest}行</span>
                      </div>
                      <span className="font-mono-num text-xs font-bold text-blue-1000">
                        {speedKmh} km/h
                      </span>
                    </div>

                    <div className="text-xs text-solid-gray-600 mb-2 flex items-center justify-between">
                      <span>
                        次: {nextStop ? nextStop.stationName : '終点'}
                        {t.isUnderground ? '（地下区間）' : ''}
                      </span>
                      <span className="font-mono-num">
                        {t.isPlayerControlled ? '手動運転中' : t.isStoppedAtStation ? '停車中' : 'AI走行'}
                      </span>
                    </div>

                    <div className="flex gap-1.5">
                      <Button
                        variant="outline"
                        size="xs"
                        className="flex-1"
                        onClick={() => onRideTrain(t.id, 'cab')}
                      >
                        前面展望
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        className="flex-1"
                        onClick={() => onRideTrain(t.id, 'chase')}
                      >
                        追従
                      </Button>
                      <Button
                        variant={t.isPlayerControlled ? 'solid-fill' : 'outline'}
                        size="xs"
                        className="flex-1"
                        onClick={() => onTakeManual(t.id, !t.isPlayerControlled)}
                      >
                        {t.isPlayerControlled ? 'AIへ戻す' : '手動運転'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === 'settings' && (
          <section aria-label="地図・3D表示設定" className="space-y-4">
            <div>
              <label
                htmlFor="map-layer-select"
                className="block text-sm font-bold text-solid-gray-900 mb-1"
              >
                国土地理院 地図レイヤー
              </label>
              <Select
                id="map-layer-select"
                blockSize="sm"
                value={snapshot.mapLayer}
                onChange={(e) => onChangeMapLayer(e.target.value as MapLayerType)}
                className="w-full"
              >
                <option value="seamlessphoto">シームレス航空写真（推奨）</option>
                <option value="std">標準地図（道路・施設明瞭）</option>
                <option value="pale">淡色地図（路線・5km圏強調）</option>
              </Select>
            </div>

            <div>
              <label
                htmlFor="time-of-day-select"
                className="block text-sm font-bold text-solid-gray-900 mb-1"
              >
                時間帯・ライティング
              </label>
              <Select
                id="time-of-day-select"
                blockSize="sm"
                value={snapshot.timeOfDay}
                onChange={(e) => onChangeTimeOfDay(e.target.value as TimeOfDay)}
                className="w-full"
              >
                <option value="day">昼間（快晴）</option>
                <option value="sunset">夕方（サンセット）</option>
                <option value="night">夜間（街灯・窓明かり）</option>
              </Select>
            </div>

            <Divider />

            <div className="space-y-2.5">
              <Checkbox
                size="sm"
                checked={snapshot.showUnion5km}
                onChange={(e) => onToggleUnion5km(e.target.checked)}
              >
                全41駅 5km包絡エリア境界を表示
              </Checkbox>
              <Checkbox
                size="sm"
                checked={snapshot.showBuildings}
                onChange={(e) => onToggleBuildings(e.target.checked)}
              >
                沿線・市街地の3D建物を表示
              </Checkbox>
              <Checkbox
                size="sm"
                checked={snapshot.xrayMode}
                onChange={(e) => onToggleXray(e.target.checked)}
              >
                地表透過モード（神戸高速地下線を確認）
              </Checkbox>
            </div>

            <Divider />

            {/* Telemetry info card */}
            <div className="p-3 rounded-8 bg-solid-gray-50 border border-solid-gray-300 text-xs space-y-1">
              <div className="font-bold text-solid-gray-900 mb-1">広域5km圏 テレメトリ</div>
              <div className="flex justify-between">
                <span className="text-solid-gray-600">最寄り駅</span>
                <span className="font-mono-num font-bold">
                  {snapshot.nearestStationName} ({(snapshot.nearestStationDistM / 1000).toFixed(2)} km)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-solid-gray-600">カメラ高度</span>
                <span className="font-mono-num font-bold">{snapshot.cameraAltM.toLocaleString()} m</span>
              </div>
              <div className="flex justify-between">
                <span className="text-solid-gray-600">読込済み地理院タイル</span>
                <span className="font-mono-num font-bold">{snapshot.loadedTiles} 枚</span>
              </div>
              <div className="flex justify-between">
                <span className="text-solid-gray-600">5km網羅面積</span>
                <span className="font-mono-num font-bold">約 {snapshot.coverageAreaKm2} km²</span>
              </div>
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
