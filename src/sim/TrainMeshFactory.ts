import * as THREE from 'three';
import type { OperatorLivery } from '../data/timetable';

export interface TrainConsistMesh {
  root: THREE.Group;
  cars: THREE.Group[];
  carLengthM: number;
  carSpacingM: number;
}

const LIVERY_COLORS: Record<
  OperatorLivery,
  { body: number; roof: number; stripe: number; accent: number }
> = {
  // Authentic Hankyu Maroon + Ivory roof band
  hankyu: {
    body: 0x5c1a2e,
    roof: 0xf4efe6,
    stripe: 0xf4efe6,
    accent: 0xc0a060,
  },
  // Hanshin Orange / Silver express
  hanshin: {
    body: 0xd9dce0,
    roof: 0x94a3b8,
    stripe: 0xf05a22,
    accent: 0x1d4ed8,
  },
  // Sanyo Electric Railway Crimson / Silver
  sanyo: {
    body: 0xe2e8f0,
    roof: 0x94a3b8,
    stripe: 0xc81e32,
    accent: 0x1e293b,
  },
  // Kobe Electric Railway (Shintetsu) Red & Cream
  shintetsu: {
    body: 0xf5efe0,
    roof: 0xb91c1c,
    stripe: 0xdc2626,
    accent: 0x7f1d1d,
  },
};

const CAR_LENGTH_M = 19.0;
const CAR_SPACING_M = 19.6;
const CAR_WIDTH_M = 2.8;
const CAR_HEIGHT_M = 3.65;

/**
 * Factory creating articulated 3D train consists (each car positioned independently
 * along the track curve) with authentic operator liveries and headlights/taillights.
 */
export function createTrainConsistMesh(
  livery: OperatorLivery,
  carCount: number,
  isPlayer = false,
): TrainConsistMesh {
  const palette = LIVERY_COLORS[livery];
  const root = new THREE.Group();
  const cars: THREE.Group[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: palette.body,
    roughness: 0.32,
    metalness: 0.25,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: palette.roof,
    roughness: 0.55,
    metalness: 0.1,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: palette.stripe,
    roughness: 0.4,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x334155,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.7,
  });
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff7cc });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const playerBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const bodyGeo = new THREE.BoxGeometry(CAR_WIDTH_M, CAR_HEIGHT_M * 0.84, CAR_LENGTH_M);
  const roofGeo = new THREE.BoxGeometry(CAR_WIDTH_M * 0.96, CAR_HEIGHT_M * 0.16, CAR_LENGTH_M * 0.99);
  const stripeGeo = new THREE.BoxGeometry(CAR_WIDTH_M + 0.06, 0.38, CAR_LENGTH_M * 0.995);
  const winGeo = new THREE.BoxGeometry(CAR_WIDTH_M + 0.08, 1.05, CAR_LENGTH_M * 0.84);
  const lampGeo = new THREE.BoxGeometry(0.45, 0.28, 0.15);

  for (let i = 0; i < carCount; i++) {
    const car = new THREE.Group();

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = CAR_HEIGHT_M * 0.42 + 0.55;
    car.add(body);

    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = CAR_HEIGHT_M * 0.92 + 0.55;
    car.add(roof);

    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.y =
      livery === 'hankyu' ? CAR_HEIGHT_M * 0.8 + 0.55 : CAR_HEIGHT_M * 0.45 + 0.55;
    car.add(stripe);

    const win = new THREE.Mesh(winGeo, windowMat);
    win.position.y = CAR_HEIGHT_M * 0.58 + 0.55;
    car.add(win);

    // Front headlights on car 0 (+Z is forward in local car space)
    if (i === 0) {
      const hlL = new THREE.Mesh(lampGeo, headLightMat);
      hlL.position.set(-0.85, 1.65, CAR_LENGTH_M * 0.5 + 0.05);
      const hlR = new THREE.Mesh(lampGeo, headLightMat);
      hlR.position.set(0.85, 1.65, CAR_LENGTH_M * 0.5 + 0.05);
      car.add(hlL, hlR);

      if (isPlayer) {
        const beacon = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.5, 4), playerBeaconMat);
        beacon.rotation.x = Math.PI;
        beacon.position.set(0, 9.5, 0);
        car.add(beacon);
      }
    }

    // Rear taillights on last car
    if (i === carCount - 1) {
      const tlL = new THREE.Mesh(lampGeo, tailLightMat);
      tlL.position.set(-0.85, 1.65, -CAR_LENGTH_M * 0.5 - 0.05);
      const tlR = new THREE.Mesh(lampGeo, tailLightMat);
      tlR.position.set(0.85, 1.65, -CAR_LENGTH_M * 0.5 - 0.05);
      car.add(tlL, tlR);
    }

    cars.push(car);
    root.add(car);
  }

  return {
    root,
    cars,
    carLengthM: CAR_LENGTH_M,
    carSpacingM: CAR_SPACING_M,
  };
}
