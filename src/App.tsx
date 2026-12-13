import React, { useEffect, useRef, useState } from 'react';
import { DrivingHUD } from './ui/DrivingHUD';
import { ExplorerDrawer } from './ui/ExplorerDrawer';
import { MiniMap } from './ui/MiniMap';
import { TopBar } from './ui/TopBar';
import { SimulatorEngine, type SimUiSnapshot } from './world/SimulatorEngine';

export const App: React.FC = () => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulatorEngine | null>(null);
  const [snapshot, setSnapshot] = useState<SimUiSnapshot | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const engine = new SimulatorEngine(container, (snap) => {
      setSnapshot(snap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-solid-gray-900">
      {/* Full-viewport 3D WebGL Canvas */}
      <div
        ref={viewportRef}
        className="w-full h-full"
        role="application"
        aria-label="阪急宝塚線・神戸線・神戸高速鉄道 3Dシミュレータービューポート"
      />

      {snapshot && (
        <>
          <TopBar
            snapshot={snapshot}
            drawerOpen={drawerOpen}
            onToggleDrawer={() => setDrawerOpen((v) => !v)}
            onChangePreset={(p) => engineRef.current?.setTimetablePreset(p)}
            onChangeTimeScale={(s) => engineRef.current?.setTimeScale(s)}
            onChangeCameraMode={(m) => engineRef.current?.setCameraMode(m)}
            onToggleXray={() => engineRef.current?.setXrayMode(!snapshot.xrayMode)}
            onToggleMute={() => engineRef.current?.setMuted(!snapshot.muted)}
          />

          <ExplorerDrawer
            open={drawerOpen}
            snapshot={snapshot}
            onJumpStation={(id) => engineRef.current?.jumpToStation(id)}
            onClearStationRings={() => engineRef.current?.clearStationRings()}
            onJumpLandmark={(id) => engineRef.current?.jumpToLandmark(id)}
            onRideTrain={(id, mode) => engineRef.current?.rideTrain(id, mode)}
            onTakeManual={(id, manual) => engineRef.current?.takeManualControl(id, manual)}
            onChangeMapLayer={(l) => engineRef.current?.setMapLayer(l)}
            onChangeTimeOfDay={(tod) => engineRef.current?.setTimeOfDay(tod)}
            onToggleUnion5km={(v) => engineRef.current?.setShowUnion5km(v)}
            onToggleBuildings={(v) => engineRef.current?.setShowBuildings(v)}
            onToggleXray={(v) => engineRef.current?.setXrayMode(v)}
          />

          <DrivingHUD
            snapshot={snapshot}
            onSetNotch={(n) => engineRef.current?.setPlayerNotch(n)}
            onToggleManual={(id, manual) => engineRef.current?.takeManualControl(id, manual)}
            onPlayHorn={() => engineRef.current?.playHorn()}
            onDismissEvaluation={() => engineRef.current?.dismissEvaluation()}
          />

          <MiniMap
            snapshot={snapshot}
            onClickWorld={(x, z) => engineRef.current?.jumpToWorldPoint(x, z)}
          />
        </>
      )}
    </div>
  );
};

export default App;
