import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { VehicleId } from './types';
import { VEHICLE_SPECS } from './vehicleData';

export interface VehicleModelHandle {
  group: THREE.Group;
  bodyTilt: THREE.Group;
  wheels: THREE.Object3D[];
  wheelBaseYs: number[];
  frontWheelPivots: THREE.Object3D[];
  paintMaterial: THREE.MeshPhysicalMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  taillightMaterial: THREE.MeshStandardMaterial;
  brakeActive: boolean;
  setHeadlights: (on: boolean) => void;
  setBraking: (on: boolean) => void;
  setReversing?: (on: boolean) => void;
  setDriverVisible?: (visible: boolean) => void;
  setTurning: (dir: -1 | 0 | 1, blinkOn: boolean) => void;
  setColor: (hex: string) => void;
}

const WHEEL_MAT = new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.9, metalness: 0.06 });
const RIM_MAT = new THREE.MeshStandardMaterial({ color: 0xcbd2da, roughness: 0.22, metalness: 0.88 });
const CHROME_MAT = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.12, metalness: 0.95 });
const GLASS_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x14222f,
  roughness: 0.06,
  metalness: 0.22,
  clearcoat: 1.0,
  clearcoatRoughness: 0.05,
  transparent: true,
  opacity: 0.62,
});
const TRIM_MAT = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.82, metalness: 0.12 });
const SEAT_MAT = new THREE.MeshStandardMaterial({ color: 0x352c25, roughness: 0.9, metalness: 0.04 });
const DASH_MAT = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.72, metalness: 0.08 });

function makeWheel(radius: number, width: number, isBike = false): THREE.Group {
  const wheel = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, isBike ? 18 : 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, WHEEL_MAT);
  tire.castShadow = true;
  wheel.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.63, radius * 0.63, width + 0.025, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, RIM_MAT);
  wheel.add(rim);

  // Hub cap + 3 cross spokes for readable spinning motion
  const hubGeo = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 8);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, TRIM_MAT));

  const spGeo = new THREE.BoxGeometry(width + 0.04, radius * 1.15, radius * 0.12);
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(spGeo, TRIM_MAT);
    sp.rotation.x = (i * Math.PI) / 3;
    wheel.add(sp);
  }
  return wheel;
}

function makeBeveledProfile(pts: Array<[number, number]>, width: number, bevel = 0.06): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Rotate so X->+Z (length forward), Y->+Y (up), extrusion depth centered on X (width)
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function addShadow(group: THREE.Group, tex: THREE.CanvasTexture, w: number, l: number): void {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.32, l * 1.26),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.6 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.032;
  group.add(shadow);
}

function addPlate(parent: THREE.Object3D, tex: THREE.CanvasTexture, y: number, z: number, rotY = 0): void {
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.15),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.15 })
  );
  plate.position.set(0, y, z);
  plate.rotation.y = rotY;
  parent.add(plate);
}

function addLightPair(
  parent: THREE.Object3D,
  xOffset: number,
  y: number,
  z: number,
  w: number,
  h: number,
  mat: THREE.Material
): void {
  const geo = new THREE.BoxGeometry(w, h, 0.09);
  const left = new THREE.Mesh(geo, mat);
  left.position.set(-xOffset, y, z);
  const right = new THREE.Mesh(geo, mat);
  right.position.set(xOffset, y, z);
  parent.add(left, right);
}

function addHeadlightCones(parent: THREE.Object3D, xOffset: number, y: number, z: number): THREE.Mesh[] {
  const coneGeo = new THREE.PlaneGeometry(1.4, 7.5);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 3.75);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe6ad,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const l = new THREE.Mesh(coneGeo, coneMat);
  l.position.set(-xOffset, y * 0.42, z);
  const r = new THREE.Mesh(coneGeo, coneMat);
  r.position.set(xOffset, y * 0.42, z);
  parent.add(l, r);
  return [l, r];
}

function addInterior(parent: THREE.Object3D, width: number, y: number, zDash: number, zRear: number): void {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(width - 0.34, 0.28, 0.38), DASH_MAT);
  dash.position.set(0, y + 0.16, zDash);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 12), TRIM_MAT);
  wheel.position.set(width * 0.24, y + 0.3, zDash - 0.16);
  wheel.rotation.x = 0.45;
  const fSeatL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.48), SEAT_MAT);
  fSeatL.position.set(-width * 0.22, y + 0.12, zDash - 0.58);
  const fSeatR = fSeatL.clone();
  fSeatR.position.x = width * 0.22;
  const bench = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.48, 0.46), SEAT_MAT);
  bench.position.set(0, y + 0.12, zRear);
  parent.add(dash, wheel, fSeatL, fSeatR, bench);
}

export function createVehicleModel(
  id: VehicleId,
  textures: ProceduralTexturePack,
  colorOverride?: string
): VehicleModelHandle {
  const spec = VEHICLE_SPECS[id];
  const colorHex = colorOverride || spec.defaultColor;

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.92,
    clearcoatRoughness: 0.09,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.45,
    roughness: 0.15,
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0xaa1a15,
    emissive: 0xff2211,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  const indLeftMat = new THREE.MeshStandardMaterial({
    color: 0x8f5200,
    emissive: 0xffa600,
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  const indRightMat = new THREE.MeshStandardMaterial({
    color: 0x8f5200,
    emissive: 0xffa600,
    emissiveIntensity: 0,
    roughness: 0.25,
  });

  const group = new THREE.Group();
  const bodyTilt = new THREE.Group();
  group.add(bodyTilt);
  addShadow(group, textures.contactShadow, spec.width, spec.length);

  const wheels: THREE.Object3D[] = [];
  const wheelBaseYs: number[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  let headlightCones: THREE.Mesh[] = [];
  let driverGroup: THREE.Group | null = null;
  let reverseLightMat: THREE.MeshStandardMaterial | null = null;

  const makeRiderSilhouette = (yOffset: number, zOffset: number, leanFwd = 0.18, shirtHex = 0x1d4e89): THREE.Group => {
    const r = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xb87e58, roughness: 0.72 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.85 });
    const pantMat = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.88 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.3, metalness: 0.25 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 4, 8), shirtMat);
    torso.position.set(0, 0.42, 0);
    torso.rotation.x = leanFwd;
    torso.castShadow = true;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), id === 'qingqi' ? skinMat : helmetMat);
    head.position.set(0, 0.76, leanFwd * 0.35);
    head.castShadow = true;

    const legGeo = new THREE.CapsuleGeometry(0.068, 0.34, 4, 6);
    const lLeg = new THREE.Mesh(legGeo, pantMat);
    lLeg.position.set(-0.15, 0.14, 0.08);
    lLeg.rotation.x = -0.55;
    const rLeg = lLeg.clone();
    rLeg.position.x = 0.15;

    const armGeo = new THREE.CapsuleGeometry(0.052, 0.3, 4, 6);
    const lArm = new THREE.Mesh(armGeo, shirtMat);
    lArm.position.set(-0.2, 0.46, 0.2);
    lArm.rotation.x = -0.95;
    const rArm = lArm.clone();
    rArm.position.x = 0.2;

    r.add(torso, head, lLeg, rLeg, lArm, rArm);
    r.position.set(0, yOffset, zOffset);
    r.visible = false;
    return r;
  };

  if (id === 'mehran' || id === 'alto') {
    const isAlto = id === 'alto';
    const wR = isAlto ? 0.29 : 0.27;
    const len = spec.length;
    const wid = spec.width;

    // Beveled realistic hatchback side profile
    const profile: Array<[number, number]> = isAlto
      ? [
          [-1.68, wR + 0.04],
          [-1.62, wR + 0.56],
          [-1.32, wR + 1.08],
          [0.24, wR + 1.12],
          [0.82, wR + 0.62],
          [1.64, wR + 0.48],
          [1.7, wR + 0.04],
        ]
      : [
          [-1.66, wR + 0.04],
          [-1.64, wR + 0.52],
          [-1.34, wR + 1.02],
          [0.22, wR + 1.04],
          [0.64, wR + 0.54],
          [1.62, wR + 0.46],
          [1.68, wR + 0.04],
        ];
    const hull = new THREE.Mesh(makeBeveledProfile(profile, wid, 0.06), paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyTilt.add(hull);

    // Interior seats & dashboard visible through tinted glass
    addInterior(bodyTilt, wid, wR + 0.36, 0.55, -0.82);

    // Glass greenhouse wrap
    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(wid - 0.14, 0.42, isAlto ? 1.72 : 1.65), GLASS_MAT);
    glassBox.position.set(0, wR + 0.78, -0.45);
    bodyTilt.add(glassBox);

    // Bumpers & side skirts
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.06, 0.2, 0.22), TRIM_MAT);
    fBumper.position.set(0, wR + 0.1, len / 2 + 0.01);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.06, 0.22, 0.2), TRIM_MAT);
    rBumper.position.set(0, wR + 0.11, -len / 2 - 0.01);
    bodyTilt.add(fBumper, rBumper);

    // Grille + chrome Suzuki emblem strip
    const grille = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.48, 0.16, 0.08), TRIM_MAT);
    grille.position.set(0, wR + 0.28, len / 2 + 0.01);
    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.44, 0.04, 0.09), CHROME_MAT);
    chromeBar.position.set(0, wR + 0.29, len / 2 + 0.02);
    bodyTilt.add(grille, chromeBar);

    // Side mirrors
    const mirrorGeo = new THREE.BoxGeometry(0.16, 0.09, 0.08);
    const mL = new THREE.Mesh(mirrorGeo, TRIM_MAT);
    mL.position.set(-wid / 2 - 0.06, wR + 0.62, 0.55);
    const mR = mL.clone();
    mR.position.x = wid / 2 + 0.06;
    bodyTilt.add(mL, mR);

    // Roof rails for Mehran
    if (!isAlto) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.72, 0.04, 0.95), CHROME_MAT);
      rack.position.set(0, wR + 1.07, -0.45);
      bodyTilt.add(rack);
    }

    addLightPair(bodyTilt, wid * 0.34, wR + 0.32, len / 2 + 0.01, 0.28, 0.14, headlightMaterial);
    addLightPair(bodyTilt, wid * 0.35, wR + 0.35, -len / 2 - 0.01, 0.24, 0.18, taillightMaterial);

    // Turn indicators (front & rear corners)
    const indGeo = new THREE.BoxGeometry(0.12, 0.09, 0.1);
    const flInd = new THREE.Mesh(indGeo, indLeftMat);
    flInd.position.set(-wid * 0.44, wR + 0.32, len / 2 + 0.01);
    const rlInd = flInd.clone();
    rlInd.position.z = -len / 2 - 0.01;
    const frInd = new THREE.Mesh(indGeo, indRightMat);
    frInd.position.set(wid * 0.44, wR + 0.32, len / 2 + 0.01);
    const rrInd = frInd.clone();
    rrInd.position.z = -len / 2 - 0.01;
    bodyTilt.add(flInd, rlInd, frInd, rrInd);

    addPlate(bodyTilt, textures.plateTexture, wR + 0.12, len / 2 + 0.13, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.13, -len / 2 - 0.13, Math.PI);
    reverseLightMat = new THREE.MeshStandardMaterial({ color: 0x333840, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 });
    addLightPair(bodyTilt, wid * 0.21, wR + 0.34, -len / 2 - 0.02, 0.12, 0.09, reverseLightMat);
    headlightCones = addHeadlightCones(bodyTilt, wid * 0.34, wR + 0.3, len / 2 + 0.05);

    const wheelOffsets: Array<[number, number, boolean]> = [
      [-wid / 2 + 0.03, len * 0.33, true],
      [wid / 2 - 0.03, len * 0.33, true],
      [-wid / 2 + 0.03, -len * 0.32, false],
      [wid / 2 - 0.03, -len * 0.32, false],
    ];
    wheelOffsets.forEach(([wx, wz, front]) => {
      const w = makeWheel(wR, 0.21);
      if (front) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, wR, wz);
        pivot.add(w);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        w.position.set(wx, wR, wz);
        group.add(w);
      }
      wheels.push(w);
      wheelBaseYs.push(wR);
    });
  } else if (id === 'corolla' || id === 'civic') {
    const isCivic = id === 'civic';
    const wR = 0.33;
    const len = spec.length;
    const wid = spec.width;

    // Sculpted beveled 3-box / fastback sedan profile
    const profile: Array<[number, number]> = isCivic
      ? [
          [-2.26, wR + 0.08],
          [-2.18, wR + 0.56],
          [-1.58, wR + 0.62],
          [-0.86, wR + 1.02],
          [0.34, wR + 1.0],
          [1.08, wR + 0.52],
          [2.22, wR + 0.38],
          [2.28, wR + 0.08],
        ]
      : [
          [-2.22, wR + 0.08],
          [-2.16, wR + 0.58],
          [-1.44, wR + 0.6],
          [-0.88, wR + 1.06],
          [0.32, wR + 1.06],
          [1.06, wR + 0.56],
          [2.16, wR + 0.44],
          [2.22, wR + 0.08],
        ];
    const hull = new THREE.Mesh(makeBeveledProfile(profile, wid, 0.07), paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyTilt.add(hull);

    addInterior(bodyTilt, wid, wR + 0.34, 0.72, -0.95);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(wid - 0.14, 0.36, 1.88), GLASS_MAT);
    glassBand.position.set(0, wR + 0.78, -0.24);
    bodyTilt.add(glassBand);

    // Shark-fin antenna + chrome window trim
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.18), paintMaterial);
    fin.position.set(0, wR + 1.09, -0.78);
    bodyTilt.add(fin);

    // Sport spoiler for Civic
    if (isCivic) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.88, 0.06, 0.24), paintMaterial);
      wing.position.set(0, wR + 0.74, -len / 2 + 0.22);
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.16), TRIM_MAT);
      pL.position.set(-wid * 0.3, wR + 0.64, -len / 2 + 0.22);
      const pR = pL.clone();
      pR.position.x = wid * 0.3;
      bodyTilt.add(wing, pL, pR);
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.54, 0.18, 0.1), TRIM_MAT);
    grille.position.set(0, wR + 0.26, len / 2 + 0.01);
    const chromeStrip = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.58, 0.05, 0.11), CHROME_MAT);
    chromeStrip.position.set(0, wR + 0.37, len / 2 + 0.02);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.04, 0.12, len + 0.06), TRIM_MAT);
    skirt.position.set(0, wR + 0.07, 0);
    bodyTilt.add(grille, chromeStrip, skirt);

    const mGeo = new THREE.BoxGeometry(0.18, 0.09, 0.1);
    const mL = new THREE.Mesh(mGeo, paintMaterial);
    mL.position.set(-wid / 2 - 0.07, wR + 0.62, 0.72);
    const mR = mL.clone();
    mR.position.x = wid / 2 + 0.07;
    bodyTilt.add(mL, mR);

    addLightPair(bodyTilt, wid * 0.36, wR + 0.36, len / 2 + 0.01, 0.36, 0.12, headlightMaterial);
    addLightPair(bodyTilt, wid * 0.36, wR + 0.44, -len / 2 - 0.01, 0.42, 0.14, taillightMaterial);

    const indGeo = new THREE.BoxGeometry(0.14, 0.08, 0.1);
    const flInd = new THREE.Mesh(indGeo, indLeftMat);
    flInd.position.set(-wid * 0.46, wR + 0.36, len / 2 + 0.02);
    const rlInd = flInd.clone();
    rlInd.position.z = -len / 2 - 0.02;
    const frInd = new THREE.Mesh(indGeo, indRightMat);
    frInd.position.set(wid * 0.46, wR + 0.36, len / 2 + 0.02);
    const rrInd = frInd.clone();
    rrInd.position.z = -len / 2 - 0.02;
    bodyTilt.add(flInd, rlInd, frInd, rrInd);

    addPlate(bodyTilt, textures.plateTexture, wR + 0.15, len / 2 + 0.07, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.32, -len / 2 - 0.07, Math.PI);
    reverseLightMat = new THREE.MeshStandardMaterial({ color: 0x333840, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 });
    addLightPair(bodyTilt, wid * 0.2, wR + 0.43, -len / 2 - 0.02, 0.14, 0.09, reverseLightMat);
    headlightCones = addHeadlightCones(bodyTilt, wid * 0.36, wR + 0.34, len / 2 + 0.06);

    const exhGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.18, 10);
    exhGeo.rotateX(Math.PI / 2);
    const exL = new THREE.Mesh(exhGeo, CHROME_MAT);
    exL.position.set(-0.48, wR + 0.07, -len / 2 - 0.06);
    const exR = exL.clone();
    exR.position.x = 0.48;
    bodyTilt.add(exL, exR);

    const offsets: Array<[number, number, boolean]> = [
      [-wid / 2 + 0.03, len * 0.31, true],
      [wid / 2 - 0.03, len * 0.31, true],
      [-wid / 2 + 0.03, -len * 0.31, false],
      [wid / 2 - 0.03, -len * 0.31, false],
    ];
    offsets.forEach(([wx, wz, front]) => {
      const w = makeWheel(wR, 0.25);
      if (front) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, wR, wz);
        pivot.add(w);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        w.position.set(wx, wR, wz);
        group.add(w);
      }
      wheels.push(w);
      wheelBaseYs.push(wR);
    });
  } else if (id === 'bus') {
    const wR = 0.48;
    const len = spec.length;
    const wid = spec.width;

    const artMat = new THREE.MeshStandardMaterial({
      map: textures.truckArt,
      roughness: 0.38,
      metalness: 0.22,
    });
    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(wid, 1.12, len), artMat);
    lowerHull.position.y = wR + 0.58;
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyTilt.add(lowerHull);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(wid - 0.02, 1.32, len - 0.08), paintMaterial);
    upper.position.y = wR + 1.78;
    upper.castShadow = true;
    bodyTilt.add(upper);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.03, 0.72, len - 0.65), GLASS_MAT);
    winBand.position.set(0, wR + 1.7, -0.06);
    bodyTilt.add(winBand);

    // Classic W-11 Pakistani Taj/Chamki decorative forehead crown
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(wid * 0.94, 0.52, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xe6a822, roughness: 0.28, metalness: 0.52 })
    );
    crown.position.set(0, wR + 2.6, len / 2 - 0.28);
    bodyTilt.add(crown);

    // Roof luggage rack with strapped cargo bundles
    const rack = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.88, 0.14, len * 0.76), CHROME_MAT);
    rack.position.set(0, wR + 2.52, -0.45);
    const bundle1 = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.42, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x3b6e5c, roughness: 0.9 })
    );
    bundle1.position.set(-0.3, wR + 2.74, -1.2);
    const bundle2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.36, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x8c4a2e, roughness: 0.9 })
    );
    bundle2.position.set(0.35, wR + 2.72, 0.6);
    bodyTilt.add(rack, bundle1, bundle2);

    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.12, 0.3, 0.28), CHROME_MAT);
    fBumper.position.set(0, wR + 0.15, len / 2 + 0.06);
    bodyTilt.add(fBumper);

    addLightPair(bodyTilt, wid * 0.38, wR + 0.42, len / 2 + 0.02, 0.34, 0.22, headlightMaterial);
    addLightPair(bodyTilt, wid * 0.4, wR + 0.46, -len / 2 - 0.02, 0.28, 0.34, taillightMaterial);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.16, len / 2 + 0.22, 0);
    headlightCones = addHeadlightCones(bodyTilt, wid * 0.38, wR + 0.4, len / 2 + 0.1);

    const offsets: Array<[number, number, boolean]> = [
      [-wid / 2 + 0.08, len * 0.32, true],
      [wid / 2 - 0.08, len * 0.32, true],
      [-wid / 2 + 0.08, -len * 0.3, false],
      [wid / 2 - 0.08, -len * 0.3, false],
    ];
    offsets.forEach(([wx, wz, front]) => {
      const w = makeWheel(wR, 0.36);
      if (front) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, wR, wz);
        pivot.add(w);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        w.position.set(wx, wR, wz);
        group.add(w);
      }
      wheels.push(w);
      wheelBaseYs.push(wR);
    });
  } else if (id === 'qingqi') {
    const wR = 0.24;
    const len = spec.length;
    const wid = spec.width;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(wid, 0.16, len * 0.85), TRIM_MAT);
    deck.position.set(0, wR + 0.12, -0.1);
    deck.castShadow = true;
    bodyTilt.add(deck);

    // Decorative painted backplate with truck art
    const backArt = new THREE.Mesh(
      new THREE.BoxGeometry(wid, 0.56, len * 0.58),
      new THREE.MeshStandardMaterial({ map: textures.truckArt, color: paintMaterial.color, roughness: 0.42 })
    );
    backArt.position.set(0, wR + 0.46, -0.45);
    backArt.castShadow = true;
    bodyTilt.add(backArt);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.74, 0.5), paintMaterial);
    cowl.position.set(0, wR + 0.49, len * 0.35);
    cowl.castShadow = true;
    bodyTilt.add(cowl);

    const fWind = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, 0.52, 0.06), GLASS_MAT);
    fWind.position.set(0, wR + 1.02, len * 0.26);
    fWind.rotation.x = -0.18;
    bodyTilt.add(fWind);

    // Padded side passenger benches
    const benchL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 1.15), SEAT_MAT);
    benchL.position.set(-wid * 0.34, wR + 0.56, -0.45);
    const benchR = benchL.clone();
    benchR.position.x = wid * 0.34;
    bodyTilt.add(benchL, benchR);

    // Welded tubular steel cage posts
    const postGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.05, 8);
    [
      [-wid / 2 + 0.06, -len * 0.42],
      [wid / 2 - 0.06, -len * 0.42],
      [-wid / 2 + 0.06, len * 0.2],
      [wid / 2 - 0.06, len * 0.2],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(postGeo, CHROME_MAT);
      post.position.set(px, wR + 0.96, pz);
      bodyTilt.add(post);
    });

    // Iconic green/yellow multi-ribbed canvas canopy
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x167850, roughness: 0.82 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.1, 0.14, len * 0.9), canopyMat);
    canopy.position.set(0, wR + 1.5, -0.1);
    canopy.castShadow = true;
    const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.12, 0.06, 0.16), new THREE.MeshStandardMaterial({ color: 0xe6a822, roughness: 0.45 }));
    crownTrim.position.set(0, wR + 1.56, len * 0.32);
    bodyTilt.add(canopy, crownTrim);

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), headlightMaterial);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, wR + 0.48, len * 0.56);
    bodyTilt.add(hl);
    headlightCones = addHeadlightCones(bodyTilt, 0.0, wR + 0.42, len * 0.58);

    addLightPair(bodyTilt, wid * 0.38, wR + 0.35, -len * 0.45, 0.18, 0.14, taillightMaterial);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.2, len * 0.56, 0);

    const fPivot = new THREE.Group();
    fPivot.position.set(0, wR, len * 0.36);
    const fWheel = makeWheel(wR, 0.17, true);
    fPivot.add(fWheel);
    group.add(fPivot);
    frontWheelPivots.push(fPivot);
    wheels.push(fWheel);
    wheelBaseYs.push(wR);

    const rL = makeWheel(wR, 0.19);
    rL.position.set(-wid / 2 + 0.04, wR, -len * 0.32);
    const rR = makeWheel(wR, 0.19);
    rR.position.set(wid / 2 - 0.04, wR, -len * 0.32);
    group.add(rL, rR);
    wheels.push(rL, rR);
    wheelBaseYs.push(wR, wR);

    driverGroup = makeRiderSilhouette(wR + 0.42, 0.18, 0.08, 0x165d48);
    bodyTilt.add(driverGroup);
  } else {
    // Detailed Honda CD 70 & Yamaha YBR 125 Motorcycles
    const isYamaha = id === 'yamaha';
    const wR = isYamaha ? 0.33 : 0.31;

    const engine = new THREE.Mesh(
      new THREE.BoxGeometry(0.29, 0.35, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x8f979e, roughness: 0.32, metalness: 0.82 })
    );
    engine.position.set(0, wR + 0.16, 0.02);
    engine.castShadow = true;
    bodyTilt.add(engine);

    const tank = new THREE.Mesh(
      new THREE.CapsuleGeometry(isYamaha ? 0.16 : 0.13, 0.36, 6, 12),
      paintMaterial
    );
    tank.rotation.x = Math.PI / 2 - (isYamaha ? 0.12 : 0.02);
    tank.position.set(0, wR + 0.5, 0.16);
    tank.castShadow = true;
    bodyTilt.add(tank);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.74), SEAT_MAT);
    seat.position.set(0, wR + 0.43, -0.34);
    seat.castShadow = true;
    bodyTilt.add(seat);

    // Chrome rear grab rail + mudguard
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.34), paintMaterial);
    tail.position.set(0, wR + 0.43, -0.78);
    const guardF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.4), CHROME_MAT);
    guardF.position.set(0, wR + 0.33, 0.7);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.058, 0.98, 10), CHROME_MAT);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(0.19, wR + 0.05, -0.34);
    bodyTilt.add(tail, guardF, pipe);

    // Rear shock absorber springs
    const shockGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8);
    const shL = new THREE.Mesh(shockGeo, CHROME_MAT);
    shL.position.set(-0.14, wR + 0.24, -0.58);
    shL.rotation.x = 0.25;
    const shR = shL.clone();
    shR.position.x = 0.14;
    bodyTilt.add(shL, shR);

    const forkGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.78, 8);
    const forkL = new THREE.Mesh(forkGeo, CHROME_MAT);
    forkL.position.set(-0.09, wR + 0.28, 0.62);
    forkL.rotation.x = 0.25;
    const forkR = forkL.clone();
    forkR.position.x = 0.09;
    bodyTilt.add(forkL, forkR);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.76, 8), CHROME_MAT);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, wR + 0.68, 0.5);
    bodyTilt.add(bar);

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14), headlightMaterial);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, wR + 0.56, 0.68);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), taillightMaterial);
    tl.position.set(0, wR + 0.43, -0.96);
    bodyTilt.add(hl, tl);
    headlightCones = addHeadlightCones(bodyTilt, 0.0, wR + 0.46, 0.72);

    const fPivot = new THREE.Group();
    fPivot.position.set(0, wR, 0.72);
    const fW = makeWheel(wR, 0.13, true);
    fPivot.add(fW);
    group.add(fPivot);
    frontWheelPivots.push(fPivot);
    wheels.push(fW);
    wheelBaseYs.push(wR);

    const rW = makeWheel(wR, 0.15, true);
    rW.position.set(0, wR, -0.7);
    group.add(rW);
    wheels.push(rW);
    wheelBaseYs.push(wR);

    driverGroup = makeRiderSilhouette(wR + 0.34, -0.18, 0.24, isYamaha ? 0x1b4e8c : 0x265e4c);
    bodyTilt.add(driverGroup);
  }

  return {
    group,
    bodyTilt,
    wheels,
    wheelBaseYs,
    frontWheelPivots,
    paintMaterial,
    headlightMaterial,
    taillightMaterial,
    brakeActive: false,
    setHeadlights: (on: boolean) => {
      headlightMaterial.emissiveIntensity = on ? 3.2 : 0.45;
      taillightMaterial.emissiveIntensity = on ? 1.6 : 0.35;
      headlightCones.forEach((c) => {
        (c.material as THREE.MeshBasicMaterial).opacity = on ? 0.16 : 0.0;
      });
    },
    setBraking: (on: boolean) => {
      taillightMaterial.emissiveIntensity = on ? 3.8 : 0.65;
    },
    setReversing: (on: boolean) => {
      if (reverseLightMat) reverseLightMat.emissiveIntensity = on ? 3.0 : 0;
    },
    setDriverVisible: (visible: boolean) => {
      if (driverGroup) driverGroup.visible = visible;
    },
    setTurning: (dir: -1 | 0 | 1, blinkOn: boolean) => {
      indLeftMat.emissiveIntensity = dir === 1 && blinkOn ? 3.4 : 0;
      indRightMat.emissiveIntensity = dir === -1 && blinkOn ? 3.4 : 0;
    },
    setColor: (hex: string) => {
      paintMaterial.color.set(hex);
    },
  };
}

export interface PoliceLightbarHandle {
  update: (active: boolean, time: number) => void;
}

export function attachPoliceLightbar(handle: VehicleModelHandle, y = 1.54): PoliceLightbarHandle {
  const bar = new THREE.Group();
  bar.position.set(0, y, -0.05);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.24), TRIM_MAT);
  const redMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0c2461, emissive: 0x3b82f6, emissiveIntensity: 0 });
  const redLens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.2), redMat);
  redLens.position.set(-0.28, 0.06, 0);
  const blueLens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.2), blueMat);
  blueLens.position.set(0.28, 0.06, 0);
  bar.add(frame, redLens, blueLens);
  handle.bodyTilt.add(bar);

  return {
    update: (active: boolean, time: number) => {
      if (!active) {
        redMat.emissiveIntensity = 0;
        blueMat.emissiveIntensity = 0;
        return;
      }
      const flip = Math.floor(time * 8.5) % 2 === 0;
      redMat.emissiveIntensity = flip ? 3.8 : 0.2;
      blueMat.emissiveIntensity = flip ? 0.2 : 3.8;
    },
  };
}

