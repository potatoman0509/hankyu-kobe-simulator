import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type CameraMode = 'free' | 'cab' | 'chase';

export interface TrainCameraAnchor {
  position: THREE.Vector3;
  forward: THREE.Vector3;
}

/**
 * Unified camera controller supporting:
 * - 'free': Wide-area Orbit/Pan/Zoom exploration across the 46km x 32km 5km-coverage region
 * - 'cab': Driver's seat forward view from the active train (including underground tunnels)
 * - 'chase': Smooth orbiting chase camera following the active train
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private mode: CameraMode = 'free';
  private chaseOffset = new THREE.Vector3(45, 32, 65);
  private smoothTarget = new THREE.Vector3();
  private smoothPos = new THREE.Vector3();
  private keysPressed = new Set<string>();
  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;

  constructor(canvas: HTMLCanvasElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 1.0, 95000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 42000;
    this.controls.screenSpacePanning = false;

    // Initial dramatic overview centered on Osaka-Umeda ~ Kobe corridor
    this.camera.position.set(16200, 1200, 4800);
    this.controls.target.set(15200, 10, 3850);
    this.controls.update();

    this.keyDownHandler = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keysPressed.add(e.code);
    };
    this.keyUpHandler = (e) => {
      this.keysPressed.delete(e.code);
    };
    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
  }

  getMode(): CameraMode {
    return this.mode;
  }

  setMode(mode: CameraMode, anchor?: TrainCameraAnchor): void {
    this.mode = mode;
    this.controls.enabled = mode === 'free';
    if (mode === 'chase' && anchor) {
      this.smoothTarget.copy(anchor.position);
      this.smoothPos.copy(anchor.position).add(this.chaseOffset);
    }
  }

  /** Jump the free camera smoothly to a world target (x, y, z). */
  flyTo(
    x: number,
    y: number,
    z: number,
    heightM = 650,
    offsetX = 480,
    offsetZ = 620,
  ): void {
    this.mode = 'free';
    this.controls.enabled = true;
    this.controls.target.set(x, y, z);
    this.camera.position.set(x + offsetX, y + heightM, z + offsetZ);
    this.controls.update();
  }

  update(dt: number, anchor?: TrainCameraAnchor): void {
    if (this.mode === 'free') {
      // Optional arrow-key panning scaled by camera altitude
      const alt = Math.max(40, this.camera.position.y);
      const panSpeed = alt * 1.15 * dt;
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() > 0.0001) forward.normalize();
      const right = new THREE.Vector3(-forward.z, 0, forward.x);

      const move = new THREE.Vector3();
      if (this.keysPressed.has('ArrowUp')) move.add(forward);
      if (this.keysPressed.has('ArrowDown')) move.sub(forward);
      if (this.keysPressed.has('ArrowRight')) move.add(right);
      if (this.keysPressed.has('ArrowLeft')) move.sub(right);

      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(panSpeed);
        this.camera.position.add(move);
        this.controls.target.add(move);
      }

      this.controls.update();
      return;
    }

    if (!anchor) return;

    if (this.mode === 'cab') {
      // Driver eye positioned cleanly ahead of the 19m lead car windshield for unobstructed forward view
      const eye = anchor.position
        .clone()
        .addScaledVector(anchor.forward, 10.6)
        .add(new THREE.Vector3(0, 3.2, 0));
      const look = eye.clone().addScaledVector(anchor.forward, 220);
      look.y -= 4.0;
      this.camera.position.copy(eye);
      this.camera.lookAt(look);
      this.controls.target.copy(anchor.position);
      return;
    }

    if (this.mode === 'chase') {
      const desiredPos = anchor.position
        .clone()
        .addScaledVector(anchor.forward, -85)
        .add(new THREE.Vector3(28, 36, 28));
      const alpha = 1 - Math.exp(-5.0 * dt);
      this.smoothPos.lerp(desiredPos, alpha);
      this.smoothTarget.lerp(anchor.position, alpha);
      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothTarget);
      this.controls.target.copy(this.smoothTarget);
    }
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    this.controls.dispose();
  }
}
