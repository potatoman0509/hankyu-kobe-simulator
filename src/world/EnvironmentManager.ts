import * as THREE from 'three';

export type TimeOfDay = 'day' | 'sunset' | 'night';

/**
 * Manages scene lighting, sky background, atmospheric fog, and time-of-day transitions.
 */
export class EnvironmentManager {
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private currentTime: TimeOfDay = 'day';

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    this.sunLight.position.set(12000, 18000, 9000);
    this.scene.add(this.sunLight);

    this.setTimeOfDay('day');
  }

  getTimeOfDay(): TimeOfDay {
    return this.currentTime;
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.currentTime = tod;
    if (tod === 'day') {
      const sky = new THREE.Color(0x93c5fd);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0xbcd8f5, 0.000018);
      this.sunLight.color.setHex(0xfffbeb);
      this.sunLight.intensity = 1.4;
      this.sunLight.position.set(12000, 18000, 9000);
      this.hemiLight.color.setHex(0xe0f2fe);
      this.hemiLight.groundColor.setHex(0x3f4e45);
      this.hemiLight.intensity = 0.85;
    } else if (tod === 'sunset') {
      const sky = new THREE.Color(0xd97757);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0xc87d63, 0.000024);
      this.sunLight.color.setHex(0xffa96b);
      this.sunLight.intensity = 1.5;
      this.sunLight.position.set(-18000, 5200, 6000);
      this.hemiLight.color.setHex(0xfed7aa);
      this.hemiLight.groundColor.setHex(0x2e2938);
      this.hemiLight.intensity = 0.65;
    } else {
      const sky = new THREE.Color(0x0b132b);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0x0f172a, 0.000028);
      this.sunLight.color.setHex(0x93c5fd);
      this.sunLight.intensity = 0.42;
      this.sunLight.position.set(-8000, 14000, -10000);
      this.hemiLight.color.setHex(0x1e3a5f);
      this.hemiLight.groundColor.setHex(0x090d16);
      this.hemiLight.intensity = 0.5;
    }
  }
}
