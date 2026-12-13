import * as THREE from 'three';
import { TrainAudioEngine } from '../audio/TrainAudioEngine';
import { getRoute, sampleRouteAtDistance } from '../data/routes';
import { getStation, LANDMARKS } from '../data/stations';
import type { TimetablePreset } from '../data/timetable';
import { computeCoverageAreaKm2, getNearestStation } from '../geo/coverage';
import type { StopEvaluationResult } from '../sim/DrivingEvaluator';
import { TimetableEngine, type ActiveTrain } from '../sim/TimetableEngine';
import { createTrainConsistMesh, type TrainConsistMesh } from '../sim/TrainMeshFactory';
import type { MasterNotch } from '../sim/TrainPhysics';
import { BuildingManager } from './BuildingManager';
import { CameraController, type CameraMode } from './CameraController';
import { CoverageOverlay } from './CoverageOverlay';
import { EnvironmentManager, type TimeOfDay } from './EnvironmentManager';
import { RailwayBuilder } from './RailwayBuilder';
import {
  TerrainTileManager,
  type MapLayerType,
} from './TerrainTileManager';

export interface SimUiSnapshot {
  simTimeSec: number;
  preset: TimetablePreset;
  timeScale: number;
  cameraMode: CameraMode;
  mapLayer: MapLayerType;
  timeOfDay: TimeOfDay;
  xrayMode: boolean;
  showUnion5km: boolean;
  showBuildings: boolean;
  selectedStationId: string | null;
  muted: boolean;
  loadedTiles: number;
  coverageAreaKm2: number;
  cameraX: number;
  cameraZ: number;
  cameraAltM: number;
  nearestStationName: string;
  nearestStationDistM: number;
  trains: ActiveTrain[];
  focusedTrain: ActiveTrain | null;
  latestEvaluation: StopEvaluationResult | null;
}

const TRACK_LATERAL_OFFSET_M = 2.1;

/**
 * Top-level Three.js + Railway Simulation Orchestrator.
 * Owns the WebGL render loop, terrain tile streaming, 3D train meshes,
 * audio synthesis, and pushes throttled state snapshots to React UI.
 */
export class SimulatorEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cameraCtrl: CameraController;
  private environment: EnvironmentManager;
  private terrain: TerrainTileManager;
  private buildings: BuildingManager;
  private railways: RailwayBuilder;
  private coverageOverlay: CoverageOverlay;
  private timetable: TimetableEngine;
  private audio: TrainAudioEngine;

  private trainsGroup = new THREE.Group();
  private trainMeshes = new Map<string, TrainConsistMesh>();
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private lastUiPushTime = 0;
  private resizeObserver: ResizeObserver;
  private onSnapshot: (snap: SimUiSnapshot) => void;

  private showUnion5km = true;
  private selectedStationId: string | null = 'osaka-umeda';
  private latestEvaluation: StopEvaluationResult | null = null;
  private coverageAreaKm2: number;

  constructor(container: HTMLElement, onSnapshot: (snap: SimUiSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.coverageAreaKm2 = Math.round(computeCoverageAreaKm2(350));

    this.scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.cameraCtrl = new CameraController(this.renderer.domElement, width / height);
    this.environment = new EnvironmentManager(this.scene);

    this.terrain = new TerrainTileManager();
    this.scene.add(this.terrain.group);

    const sampleElev = (x: number, z: number) => this.terrain.sampleElevationAt(x, z);

    this.buildings = new BuildingManager(sampleElev);
    this.scene.add(this.buildings.group);

    this.railways = new RailwayBuilder(sampleElev);
    this.scene.add(this.railways.group);

    this.coverageOverlay = new CoverageOverlay(sampleElev);
    this.coverageOverlay.setSelectedStation(this.selectedStationId);
    this.scene.add(this.coverageOverlay.group);

    this.trainsGroup.name = 'ActiveTrains';
    this.scene.add(this.trainsGroup);

    this.audio = new TrainAudioEngine();
    this.timetable = new TimetableEngine(sampleElev, {
      onEvaluation: (res) => {
        this.latestEvaluation = res;
      },
      onDepartureBell: () => {
        this.audio.playDepartureBell();
      },
    });

    this.syncTrainMeshes();

    // Start focused on Osaka-Umeda with a clean angle toward Yodogawa & Rokko mountains
    const umeda = getStation('osaka-umeda');
    this.cameraCtrl.flyTo(umeda.world.x, 12, umeda.world.z, 820, 680, 920);

    this.resizeObserver = new ResizeObserver(() => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.renderer.setSize(w, h);
      this.cameraCtrl.resize(w, h);
    });
    this.resizeObserver.observe(container);

    this.lastFrameTime = performance.now();
    this.pushSnapshot();
    this.loop(this.lastFrameTime);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    // 1. Advance timetable & train physics
    this.timetable.update(dt);

    // 2. Sync 3D train consist positions along splines
    this.updateTrainMeshes();

    // 3. Update camera (free / cab / chase)
    const focused = this.timetable.getFocusedTrain();
    const anchor = focused
      ? {
          position: new THREE.Vector3(focused.worldX, focused.worldY, focused.worldZ),
          forward: new THREE.Vector3(focused.forwardX, 0, focused.forwardZ).normalize(),
        }
      : undefined;
    this.cameraCtrl.update(dt, anchor);

    // 4. Stream GSI terrain/map tiles for camera focus
    this.terrain.update(this.cameraCtrl.camera.position, this.cameraCtrl.controls.target);

    // 5. Update synthesized Web Audio based on focused train
    if (focused && (this.cameraCtrl.getMode() === 'cab' || this.cameraCtrl.getMode() === 'chase' || focused.isPlayerControlled)) {
      this.audio.update({
        speedMs: focused.physics.speedMs,
        notch: focused.physics.notch,
        atsAlarm: focused.signal.atsAlarm,
        dt,
      });
    } else {
      this.audio.update({ speedMs: 0, notch: 0, atsAlarm: false, dt });
    }

    // 6. Render frame
    this.renderer.render(this.scene, this.cameraCtrl.camera);

    // 7. Throttled UI state sync (~10 Hz)
    if (now - this.lastUiPushTime >= 100) {
      this.lastUiPushTime = now;
      this.pushSnapshot();
    }
  };

  private syncTrainMeshes(): void {
    // Clear existing meshes
    for (const m of this.trainMeshes.values()) {
      this.trainsGroup.remove(m.root);
    }
    this.trainMeshes.clear();

    for (const train of this.timetable.getAllTrains()) {
      const consist = createTrainConsistMesh(train.livery, train.carCount, train.isPlayerControlled);
      this.trainsGroup.add(consist.root);
      this.trainMeshes.set(train.id, consist);
    }
  }

  private updateTrainMeshes(): void {
    for (const train of this.timetable.getAllTrains()) {
      const consist = this.trainMeshes.get(train.id);
      if (!consist) continue;

      const route = getRoute(train.routeId);
      const latOffset = train.direction === 1 ? -TRACK_LATERAL_OFFSET_M : TRACK_LATERAL_OFFSET_M;

      for (let c = 0; c < consist.cars.length; c++) {
        const carDist = train.distanceM - train.direction * (c * consist.carSpacingM);
        const pose = sampleRouteAtDistance(route, carDist, latOffset);
        const groundY = this.terrain.sampleElevationAt(pose.x, pose.z);
        const car = consist.cars[c];
        car.position.set(pose.x, groundY + pose.elevationOffsetM, pose.z);
        const fx = pose.tangentX * train.direction;
        const fz = pose.tangentZ * train.direction;
        car.rotation.y = Math.atan2(fx, fz);
      }
    }
  }

  private pushSnapshot(): void {
    const camPos = this.cameraCtrl.camera.position;
    const target = this.cameraCtrl.controls.target;
    const nearest = getNearestStation(target.x, target.z);

    this.onSnapshot({
      simTimeSec: this.timetable.getSimTimeSec(),
      preset: this.timetable.getPreset(),
      timeScale: this.timetable.getTimeScale(),
      cameraMode: this.cameraCtrl.getMode(),
      mapLayer: this.terrain.getLayer(),
      timeOfDay: this.environment.getTimeOfDay(),
      xrayMode: this.terrain.isXrayMode(),
      showUnion5km: this.showUnion5km,
      showBuildings: this.buildings.isVisible(),
      selectedStationId: this.selectedStationId,
      muted: this.audio.isMuted(),
      loadedTiles: this.terrain.getLoadedTileCount(),
      coverageAreaKm2: this.coverageAreaKm2,
      cameraX: target.x,
      cameraZ: target.z,
      cameraAltM: Math.max(0, Math.round(camPos.y)),
      nearestStationName: nearest.station.name,
      nearestStationDistM: Math.round(nearest.distanceM),
      trains: this.timetable.getAllTrains(),
      focusedTrain: this.timetable.getFocusedTrain(),
      latestEvaluation: this.latestEvaluation,
    });
  }

  // === Public Commands for UI ===

  setTimetablePreset(preset: TimetablePreset): void {
    this.timetable.loadPreset(preset);
    this.syncTrainMeshes();
    this.latestEvaluation = null;
    this.pushSnapshot();
  }

  setTimeScale(scale: number): void {
    this.timetable.setTimeScale(scale);
    this.pushSnapshot();
  }

  setCameraMode(mode: CameraMode): void {
    const focused = this.timetable.getFocusedTrain();
    const anchor = focused
      ? {
          position: new THREE.Vector3(focused.worldX, focused.worldY, focused.worldZ),
          forward: new THREE.Vector3(focused.forwardX, 0, focused.forwardZ).normalize(),
        }
      : undefined;
    this.cameraCtrl.setMode(mode, anchor);
    this.pushSnapshot();
  }

  setMapLayer(layer: MapLayerType): void {
    this.terrain.setLayer(layer);
    this.pushSnapshot();
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.environment.setTimeOfDay(tod);
    this.buildings.setNightMode(tod === 'night');
    this.pushSnapshot();
  }

  setXrayMode(enabled: boolean): void {
    this.terrain.setXrayMode(enabled);
    this.buildings.setXrayMode(enabled);
    this.pushSnapshot();
  }

  setShowUnion5km(visible: boolean): void {
    this.showUnion5km = visible;
    this.coverageOverlay.setUnionVisible(visible);
    this.pushSnapshot();
  }

  setShowBuildings(visible: boolean): void {
    this.buildings.setVisible(visible);
    this.pushSnapshot();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
    this.pushSnapshot();
  }

  playHorn(): void {
    this.audio.playHorn();
  }

  jumpToStation(stationId: string): void {
    const st = getStation(stationId);
    this.selectedStationId = stationId;
    this.coverageOverlay.setSelectedStation(stationId);
    const groundY = this.terrain.sampleElevationAt(st.world.x, st.world.z);
    if (st.structure === 'underground') {
      // Automatically enable X-Ray when inspecting underground Kobe Kosoku stations in Free mode
      this.setXrayMode(true);
    }
    this.cameraCtrl.flyTo(st.world.x, groundY, st.world.z, 540, 420, 560);
    this.pushSnapshot();
  }

  clearStationRings(): void {
    this.selectedStationId = null;
    this.coverageOverlay.setSelectedStation(null);
    this.pushSnapshot();
  }

  jumpToLandmark(landmarkId: string): void {
    const lm = LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    const groundY = this.terrain.sampleElevationAt(lm.world.x, lm.world.z);
    this.cameraCtrl.flyTo(
      lm.world.x,
      groundY,
      lm.world.z,
      lm.cameraHeightM,
      lm.cameraOffsetX,
      lm.cameraOffsetZ,
    );
    this.pushSnapshot();
  }

  jumpToWorldPoint(x: number, z: number): void {
    const groundY = this.terrain.sampleElevationAt(x, z);
    const currentAlt = Math.max(450, Math.min(8000, this.cameraCtrl.camera.position.y));
    this.cameraCtrl.flyTo(x, groundY, z, currentAlt, currentAlt * 0.45, currentAlt * 0.55);
    this.pushSnapshot();
  }

  rideTrain(trainId: string, mode: 'cab' | 'chase' = 'cab'): void {
    this.timetable.focusTrain(trainId);
    this.setCameraMode(mode);
  }

  takeManualControl(trainId: string, manual: boolean): void {
    this.timetable.setManualControl(trainId, manual);
    this.syncTrainMeshes();
    if (manual) {
      this.setCameraMode('cab');
    }
    this.pushSnapshot();
  }

  setPlayerNotch(notch: MasterNotch): void {
    this.timetable.setPlayerNotch(notch);
    this.pushSnapshot();
  }

  dismissEvaluation(): void {
    this.latestEvaluation = null;
    this.pushSnapshot();
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.cameraCtrl.dispose();
    this.terrain.dispose();
    this.buildings.dispose();
    this.railways.dispose();
    this.coverageOverlay.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
