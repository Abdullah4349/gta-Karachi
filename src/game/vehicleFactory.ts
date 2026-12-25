import * as THREE from 'three';
import { createSeatedRiderMesh } from './characterFactory';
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
  setDamage: (amount: number) => void;
}

const RIM_MAT = new THREE.MeshStandardMaterial({ color: 0xbac2cb, roughness: 0.24, metalness: 0.88 });
const DARK_RIM_MAT = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.36, metalness: 0.78 });
const BRAKE_DISC_MAT = new THREE.MeshStandardMaterial({ color: 0x5c626a, roughness: 0.48, metalness: 0.72 });
const CHROME_MAT = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.14, metalness: 0.94 });
const GLASS_MAT = new THREE.MeshPhysicalMaterial({
  color: 0x0b1218,
  roughness: 0.05,
  metalness: 0.18,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
  transparent: true,
  opacity: 0.56,
  envMapIntensity: 1.4,
});
const WELL_MAT = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.96, metalness: 0.04 });
const TRIM_MAT = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.78, metalness: 0.16 });
const SEAM_MAT = new THREE.MeshBasicMaterial({ color: 0x0d0f12 });
const SEAT_MAT = new THREE.MeshStandardMaterial({ color: 0x2c241e, roughness: 0.92, metalness: 0.02 });
const DASH_MAT = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.78, metalness: 0.08 });
const ENGINE_MAT = new THREE.MeshStandardMaterial({ color: 0x6c737a, roughness: 0.42, metalness: 0.76 });
const CANOPY_MAT = new THREE.MeshStandardMaterial({ color: 0x203528, roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });

// Lazy soft radial headlight road pool texture (never a sharp triangle!)
let cachedBeamTex: THREE.CanvasTexture | null = null;
function getSoftBeamTexture(): THREE.CanvasTexture {
  if (cachedBeamTex) return cachedBeamTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);
  const g = ctx.createRadialGradient(64, 240, 6, 64, 140, 130);
  g.addColorStop(0, 'rgba(255,232,175,0.62)');
  g.addColorStop(0.35, 'rgba(255,222,150,0.24)');
  g.addColorStop(0.75, 'rgba(255,210,130,0.06)');
  g.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(48, 256);
  ctx.lineTo(0, 0);
  ctx.lineTo(128, 0);
  ctx.lineTo(80, 256);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedBeamTex = tex;
  return tex;
}

/**
 * Treaded tire with rounded sidewall profile, concave rim, brake disc, and alloy/wire spokes.
 */
function makeWheel(
  radius: number,
  width: number,
  textures: ProceduralTexturePack,
  opts: { isBike?: boolean; isBus?: boolean; isSport?: boolean } = {}
): THREE.Group {
  const wheel = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTread,
    bumpMap: textures.tireBump,
    bumpScale: 0.025,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.06,
  });

  // Profiled rounded tire via LatheGeometry rotated onto X axle
  const rimR = opts.isBike ? radius * 0.72 : radius * 0.62;
  const hw = width * 0.5;
  const pts = [
    new THREE.Vector2(rimR, -hw * 0.84),
    new THREE.Vector2(radius * 0.90, -hw),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(radius * 0.90, hw),
    new THREE.Vector2(rimR, hw * 0.84),
  ];
  const tireGeo = new THREE.LatheGeometry(pts, opts.isBike ? 22 : 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  // Outer metallic rim lip barrel
  const barrelGeo = new THREE.CylinderGeometry(rimR + 0.008, rimR + 0.008, width * 0.86, 16, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(barrelGeo, opts.isSport ? DARK_RIM_MAT : RIM_MAT));

  // Inner dark rim face + brake disc rotor
  const discGeo = new THREE.CylinderGeometry(rimR * 0.76, rimR * 0.76, width * 0.35, 14);
  discGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(discGeo, BRAKE_DISC_MAT));

  // Center hub cap + lug nuts
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.28, rimR * 0.28, width * 0.96, 10);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, opts.isBus ? DARK_RIM_MAT : CHROME_MAT));

  // Spokes (wire spokes on bike, 5-spoke alloys on cars/bus)
  const spokeCount = opts.isBike ? 8 : opts.isBus ? 6 : 5;
  const spokeThick = opts.isBike ? radius * 0.025 : radius * 0.095;
  const spGeo = new THREE.BoxGeometry(width * 0.82, rimR * 1.88, spokeThick);
  for (let i = 0; i < spokeCount; i++) {
    const sp = new THREE.Mesh(spGeo, opts.isSport ? DARK_RIM_MAT : RIM_MAT);
    sp.rotation.x = (i * Math.PI) / spokeCount;
    wheel.add(sp);
  }
  return wheel;
}

function makeBeveledProfile(pts: Array<[number, number]>, width: number, bevel = 0.045): THREE.ExtrudeGeometry {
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
    curveSegments: 3,
  });
  // Extrusion centered along X (width), shape X maps to +Z (forward), shape Y maps to +Y
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function addShadow(group: THREE.Group, tex: THREE.CanvasTexture, w: number, l: number): void {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.24, l * 1.18),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.48 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  group.add(shadow);
}

function addPlate(parent: THREE.Object3D, tex: THREE.CanvasTexture, y: number, z: number, rotY = 0): void {
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.14),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.18 })
  );
  plate.position.set(0, y, z);
  plate.rotation.y = rotY;
  parent.add(plate);
}

function addWheelArchLiner(parent: THREE.Object3D, x: number, y: number, z: number, r: number, w: number): void {
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.14, r * 1.14, w + 0.08, 12, 1, false, 0, Math.PI), WELL_MAT);
  arch.rotation.z = Math.PI / 2;
  arch.rotation.y = Math.PI / 2;
  arch.position.set(x, y, z);
  parent.add(arch);
}

function addHeadlightRoadPools(parent: THREE.Object3D, xOffset: number, z: number, len = 8.2): THREE.Mesh[] {
  const beamGeo = new THREE.PlaneGeometry(2.1, len);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, len * 0.5);
  const beamMat = new THREE.MeshBasicMaterial({
    map: getSoftBeamTexture(),
    color: 0xffdea0,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const l = new THREE.Mesh(beamGeo, beamMat);
  l.position.set(-xOffset, 0.04, z);
  const r = new THREE.Mesh(beamGeo, beamMat);
  r.position.set(xOffset, 0.04, z);
  parent.add(l, r);
  return [l, r];
}

function addDetailedInterior(
  parent: THREE.Object3D,
  width: number,
  floorY: number,
  zDash: number,
  zFrontSeat: number,
  zRearSeat: number
): void {
  const dash = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.26, 0.42), DASH_MAT);
  dash.position.set(0, floorY + 0.34, zDash);

  // Instrument cluster hood + steering column & wheel (right-hand drive for Karachi!)
  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.14), TRIM_MAT);
  cluster.position.set(-width * 0.24, floorY + 0.49, zDash - 0.05);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 7, 14), TRIM_MAT);
  wheel.position.set(-width * 0.24, floorY + 0.42, zDash - 0.26);
  wheel.rotation.x = 0.42;

  // Front bucket seats + headrests
  const seatBaseGeo = new THREE.BoxGeometry(0.46, 0.12, 0.48);
  const seatBackGeo = new THREE.BoxGeometry(0.44, 0.48, 0.10);
  const headRestGeo = new THREE.BoxGeometry(0.20, 0.14, 0.09);
  [-1, 1].forEach((side) => {
    const sb = new THREE.Mesh(seatBaseGeo, SEAT_MAT);
    sb.position.set(side * width * 0.24, floorY + 0.16, zFrontSeat);
    const bk = new THREE.Mesh(seatBackGeo, SEAT_MAT);
    bk.position.set(side * width * 0.24, floorY + 0.42, zFrontSeat - 0.21);
    bk.rotation.x = -0.18;
    const hr = new THREE.Mesh(headRestGeo, SEAT_MAT);
    hr.position.set(side * width * 0.24, floorY + 0.72, zFrontSeat - 0.26);
    parent.add(sb, bk, hr);
  });

  // Rear bench seat
  const benchBase = new THREE.Mesh(new THREE.BoxGeometry(width - 0.30, 0.14, 0.44), SEAT_MAT);
  benchBase.position.set(0, floorY + 0.18, zRearSeat);
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(width - 0.30, 0.48, 0.12), SEAT_MAT);
  benchBack.position.set(0, floorY + 0.44, zRearSeat - 0.20);
  benchBack.rotation.x = -0.14;

  // Floor carpet tub so cabin never looks hollow
  const tub = new THREE.Mesh(new THREE.BoxGeometry(width - 0.18, 0.08, Math.abs(zDash - zRearSeat) + 0.65), WELL_MAT);
  tub.position.set(0, floorY, (zDash + zRearSeat) * 0.5);

  parent.add(tub, dash, cluster, wheel, benchBase, benchBack);
}

function addCarPillarsAndGlass(
  parent: THREE.Object3D,
  paintMat: THREE.MeshPhysicalMaterial,
  w: number,
  beltY: number,
  roofY: number,
  zWindBot: number,
  zWindTop: number,
  zRearTop: number,
  zRearBot: number
): void {
  const cabinW = w * 0.90;
  const roofW = w * 0.80;
  const cabinH = roofY - beltY;
  const midY = beltY + cabinH * 0.5;

  // Solid painted roof slab
  const roofLen = zWindTop - zRearTop;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.075, roofLen + 0.08), paintMat);
  roof.position.set(0, roofY, (zWindTop + zRearTop) * 0.5);
  roof.castShadow = true;
  roof.receiveShadow = true;
  parent.add(roof);

  // Sloped front windshield (physical reflective dark glass!)
  const wfLen = Math.hypot(cabinH, zWindBot - zWindTop);
  const wfAng = Math.atan2(zWindBot - zWindTop, cabinH);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(roofW - 0.06, wfLen - 0.02), GLASS_MAT);
  windshield.position.set(0, midY, (zWindBot + zWindTop) * 0.5);
  windshield.rotation.x = -wfAng;
  parent.add(windshield);

  // Sloped rear windshield
  const wrLen = Math.hypot(cabinH, zRearTop - zRearBot);
  const wrAng = Math.atan2(zRearTop - zRearBot, cabinH);
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(roofW - 0.08, wrLen - 0.02), GLASS_MAT);
  rearGlass.position.set(0, midY, (zRearTop + zRearBot) * 0.5);
  rearGlass.rotation.x = wrAng;
  parent.add(rearGlass);

  // Side windows + painted A/B/C pillars on left & right
  const pillarGeo = new THREE.BoxGeometry(0.065, wfLen + 0.02, 0.07);
  const cPillarGeo = new THREE.BoxGeometry(0.075, wrLen + 0.02, 0.14);
  const bPillarGeo = new THREE.BoxGeometry(0.055, cabinH + 0.02, 0.09);

  [-1, 1].forEach((side) => {
    const px = side * (roofW * 0.5);
    const tiltZ = side * 0.11;

    const aP = new THREE.Mesh(pillarGeo, paintMat);
    aP.position.set(px, midY, (zWindBot + zWindTop) * 0.5);
    aP.rotation.x = -wfAng;
    aP.rotation.z = tiltZ;

    const cP = new THREE.Mesh(cPillarGeo, paintMat);
    cP.position.set(px, midY, (zRearTop + zRearBot) * 0.5);
    cP.rotation.x = wrAng;
    cP.rotation.z = tiltZ;

    const bP = new THREE.Mesh(bPillarGeo, TRIM_MAT);
    bP.position.set(px + side * 0.025, midY, (zWindTop + zRearTop) * 0.52);
    bP.rotation.z = tiltZ;

    // Transparent tinted side glass strip inside pillars
    const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(roofLen + (zWindBot - zWindTop) * 0.52, cabinH - 0.06), GLASS_MAT);
    sideGlass.position.set(px + side * 0.015, midY, (zWindBot + zRearBot) * 0.5);
    sideGlass.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    sideGlass.rotation.z = -tiltZ * side * 0.6;

    // Side wing mirror
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.04), TRIM_MAT);
    arm.position.set(side * (cabinW * 0.5 + 0.04), beltY + 0.12, zWindBot - 0.18);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.10), TRIM_MAT);
    mirror.position.set(side * (cabinW * 0.5 + 0.11), beltY + 0.13, zWindBot - 0.21);

    // Door panel vertical seam + door handles
    const seamZ = (zWindTop + zRearTop) * 0.52;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.01, beltY - 0.44, 0.014), SEAM_MAT);
    seam.position.set(side * (w * 0.502), beltY - 0.26, seamZ);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.12), TRIM_MAT);
    handle.position.set(side * (w * 0.506), beltY - 0.10, seamZ + 0.24);

    parent.add(aP, bP, cP, sideGlass, arm, mirror, seam, handle);
  });
}

function addLampLenses(
  parent: THREE.Object3D,
  xOffset: number,
  y: number,
  z: number,
  w: number,
  h: number,
  mat: THREE.Material,
  housing = true,
  rightMat?: THREE.Material
): void {
  const geo = new THREE.BoxGeometry(w, h, 0.055);
  [-1, 1].forEach((side) => {
    if (housing) {
      const bz = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.04), TRIM_MAT);
      bz.position.set(side * xOffset, y, z - 0.012);
      parent.add(bz);
    }
    const lensMat = side > 0 && rightMat ? rightMat : mat;
    const lens = new THREE.Mesh(geo, lensMat);
    lens.position.set(side * xOffset, y, z);
    parent.add(lens);
  });
}

export function createVehicleModel(
  id: VehicleId,
  textures: ProceduralTexturePack,
  colorOverride?: string
): VehicleModelHandle {
  const spec = VEHICLE_SPECS[id];
  const colorHex = colorOverride || spec.defaultColor;

  const basePaintColor = new THREE.Color(colorHex);
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: basePaintColor.clone(),
    roughness: 0.28,
    metalness: 0.38,
    clearcoat: 0.88,
    clearcoatRoughness: 0.11,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xf6eed6,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.16,
    roughness: 0.16,
    metalness: 0.22,
  });
  const leftHeadlightMaterial = headlightMaterial.clone();

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0x8f1a16,
    emissive: 0xe62014,
    emissiveIntensity: 0.2,
    roughness: 0.22,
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
  let frontBumperMesh: THREE.Object3D | null = null;
  let frontBumperBaseY = 0;
  let frontBumperBaseRotX = 0;
  let headlightsOn = false;
  let damageAmount = 0;
  const damagedColorTmp = new THREE.Color();

  // Lightweight hood smoke sprite shown when damage > 0.55
  const smokeMat = new THREE.SpriteMaterial({
    map: textures.glowSprite,
    color: 0x454a52,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hoodSmokeSprite = new THREE.Sprite(smokeMat);
  hoodSmokeSprite.position.set(0, Math.max(1.0, spec.height * 0.65), spec.length * 0.34);
  hoodSmokeSprite.scale.set(1.15, 1.15, 1);
  hoodSmokeSprite.visible = false;
  bodyTilt.add(hoodSmokeSprite);

  if (id === 'mehran' || id === 'alto') {
    const isAlto = id === 'alto';
    const wR = isAlto ? 0.28 : 0.26;
    const len = spec.length;
    const wid = spec.width;
    const beltY = wR + (isAlto ? 0.56 : 0.52);
    const roofY = wR + (isAlto ? 1.15 : 1.08);

    // Lower hull ONLY (separate cabin pillars & dark physical glass reveal interior!)
    const lowerProfile: Array<[number, number]> = isAlto
      ? [
          [-len * 0.49, wR - 0.02],
          [-len * 0.49, beltY - 0.02],
          [len * 0.20, beltY],
          [len * 0.46, wR + 0.46],
          [len * 0.49, wR + 0.26],
          [len * 0.49, wR - 0.02],
        ]
      : [
          [-len * 0.49, wR - 0.02],
          [-len * 0.49, beltY - 0.02],
          [len * 0.22, beltY - 0.01],
          [len * 0.48, wR + 0.43],
          [len * 0.49, wR + 0.22],
          [len * 0.49, wR - 0.02],
        ];
    const hull = new THREE.Mesh(makeBeveledProfile(lowerProfile, wid, 0.04), paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyTilt.add(hull);

    // Dark lower rocker sills
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.015, 0.11, len * 0.62), TRIM_MAT);
    rocker.position.set(0, wR - 0.01, 0);
    bodyTilt.add(rocker);

    // Interior dashboard, RHD steering wheel, seats, rear bench
    addDetailedInterior(bodyTilt, wid, wR + 0.06, len * 0.16, -0.05, -0.82);

    // Open pillars + dark reflective glass panes + wing mirrors + door seams
    addCarPillarsAndGlass(
      bodyTilt,
      paintMaterial,
      wid,
      beltY,
      roofY,
      len * 0.22,
      isAlto ? len * 0.04 : len * 0.07,
      isAlto ? -len * 0.36 : -len * 0.40,
      -len * 0.47
    );

    // Bumpers (black plastic on classic Khyber 800, body-colored on Saddar Kei)
    const bumpMat = isAlto ? paintMaterial : TRIM_MAT;
    const fBump = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.04, 0.20, 0.18), bumpMat);
    fBump.position.set(0, wR + 0.09, len * 0.49 + 0.04);
    frontBumperMesh = fBump;
    frontBumperBaseY = fBump.position.y;
    frontBumperBaseRotX = fBump.rotation.x;
    const rBump = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.04, 0.20, 0.18), bumpMat);
    rBump.position.set(0, wR + 0.10, -len * 0.49 - 0.04);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.56, 0.14, 0.06), WELL_MAT);
    grille.position.set(0, wR + 0.33, len * 0.49 + 0.01);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 8), CHROME_MAT);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(wid * 0.32, wR - 0.02, -len * 0.51);
    bodyTilt.add(fBump, rBump, grille, exhaust);

    // Separate headlight lenses, orange indicators, taillights, reverse lamps
    addLampLenses(bodyTilt, wid * 0.36, wR + 0.35, len * 0.49 + 0.02, 0.28, 0.14, leftHeadlightMaterial, true, headlightMaterial);
    addLampLenses(bodyTilt, wid * 0.39, wR + 0.34, -len * 0.49 - 0.02, 0.26, 0.16, taillightMaterial);
    reverseLightMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0 });
    addLampLenses(bodyTilt, wid * 0.21, wR + 0.34, -len * 0.49 - 0.02, 0.10, 0.09, reverseLightMat, false);

    const indGeo = new THREE.BoxGeometry(0.09, 0.09, 0.05);
    const iFL = new THREE.Mesh(indGeo, indLeftMat);
    iFL.position.set(-wid * 0.47, wR + 0.35, len * 0.49 + 0.01);
    const iRL = iFL.clone();
    iRL.position.z = -len * 0.49 - 0.01;
    const iFR = new THREE.Mesh(indGeo, indRightMat);
    iFR.position.set(wid * 0.47, wR + 0.35, len * 0.49 + 0.01);
    const iRR = iFR.clone();
    iRR.position.z = -len * 0.49 - 0.01;
    bodyTilt.add(iFL, iRL, iFR, iRR);

    addPlate(bodyTilt, textures.plateTexture, wR + 0.09, len * 0.49 + 0.14, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.10, -len * 0.49 - 0.14, Math.PI);
    headlightCones = addHeadlightRoadPools(bodyTilt, wid * 0.35, len * 0.52);

    // 4 wheels tucked inside dark wheel arch liners
    const zF = len * 0.32;
    const zR = -len * 0.33;
    const wX = wid * 0.5 - 0.06;
    [
      { x: -wX, z: zF, front: true },
      { x: wX, z: zF, front: true },
      { x: -wX, z: zR, front: false },
      { x: wX, z: zR, front: false },
    ].forEach((pos) => {
      addWheelArchLiner(bodyTilt, pos.x, wR + 0.02, pos.z, wR, 0.17);
      const wObj = makeWheel(wR, 0.17, textures);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, wR, pos.z);
        pivot.add(wObj);
        group.add(pivot);
        frontWheelPivots.push(pivot);
        wheelBaseYs.push(wR);
      } else {
        wObj.position.set(pos.x, wR, pos.z);
        group.add(wObj);
        wheelBaseYs.push(wR);
      }
      wheels.push(wObj);
    });
  } else if (id === 'corolla' || id === 'civic') {
    const isCivic = id === 'civic';
    const wR = isCivic ? 0.32 : 0.31;
    const len = spec.length;
    const wid = spec.width;
    const beltY = wR + (isCivic ? 0.54 : 0.58);
    const roofY = wR + (isCivic ? 1.03 : 1.11);

    // Classic 3-box sedan lower silhouette (long hood + cabin deck + trunk)
    const lowerProfile: Array<[number, number]> = [
      [-len * 0.49, wR - 0.02],
      [-len * 0.49, wR + (isCivic ? 0.50 : 0.54)],
      [-len * 0.30, beltY + 0.02],
      [len * 0.22, beltY],
      [len * 0.47, wR + (isCivic ? 0.40 : 0.47)],
      [len * 0.49, wR + 0.22],
      [len * 0.49, wR - 0.02],
    ];
    const hull = new THREE.Mesh(makeBeveledProfile(lowerProfile, wid, 0.048), paintMaterial);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyTilt.add(hull);

    // Chrome side trim molding on Indus Classic / sport skirt on Clifton RS
    const sideTrim = new THREE.Mesh(
      new THREE.BoxGeometry(wid + 0.025, isCivic ? 0.12 : 0.045, len * 0.58),
      isCivic ? TRIM_MAT : CHROME_MAT
    );
    sideTrim.position.set(0, isCivic ? wR - 0.01 : wR + 0.28, 0);
    bodyTilt.add(sideTrim);

    addDetailedInterior(bodyTilt, wid, wR + 0.05, len * 0.16, 0.06, -0.78);

    addCarPillarsAndGlass(
      bodyTilt,
      paintMaterial,
      wid,
      beltY,
      roofY,
      len * 0.20,
      isCivic ? len * 0.03 : len * 0.06,
      isCivic ? -len * 0.24 : -len * 0.26,
      -len * 0.36
    );

    // Bumpers, chrome grille, dual exhaust on Civic, rear lip spoiler
    const fBump = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.05, 0.22, 0.22), paintMaterial);
    fBump.position.set(0, wR + 0.11, len * 0.49 + 0.02);
    frontBumperMesh = fBump;
    frontBumperBaseY = fBump.position.y;
    frontBumperBaseRotX = fBump.rotation.x;
    const rBump = new THREE.BoxGeometry(wid + 0.05, 0.23, 0.22);
    const rBumpMesh = new THREE.Mesh(rBump, paintMaterial);
    rBumpMesh.position.set(0, wR + 0.12, -len * 0.49 - 0.02);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.52, 0.15, 0.06), WELL_MAT);
    grille.position.set(0, wR + 0.33, len * 0.49 + 0.01);
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.50, 0.035, 0.075), CHROME_MAT);
    grilleBar.position.set(0, wR + 0.35, len * 0.49 + 0.015);
    bodyTilt.add(fBump, rBumpMesh, grille, grilleBar);

    if (isCivic) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.86, 0.045, 0.20), paintMaterial);
      sp.position.set(0, beltY + 0.06, -len * 0.46);
      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.12), TRIM_MAT);
        leg.position.set(side * wid * 0.32, beltY + 0.01, -len * 0.46);
        const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 8), CHROME_MAT);
        ex.rotation.x = Math.PI / 2;
        ex.position.set(side * wid * 0.28, wR - 0.01, -len * 0.51);
        bodyTilt.add(leg, ex);
      });
      bodyTilt.add(sp);
    } else {
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 8), CHROME_MAT);
      ex.rotation.x = Math.PI / 2;
      ex.position.set(wid * 0.30, wR - 0.01, -len * 0.51);
      bodyTilt.add(ex);
    }

    addLampLenses(bodyTilt, wid * 0.36, wR + 0.34, len * 0.49 + 0.02, 0.34, 0.12, leftHeadlightMaterial, true, headlightMaterial);
    addLampLenses(bodyTilt, wid * 0.36, wR + 0.38, -len * 0.49 - 0.02, 0.36, 0.14, taillightMaterial);
    reverseLightMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0 });
    addLampLenses(bodyTilt, wid * 0.17, wR + 0.38, -len * 0.49 - 0.02, 0.12, 0.09, reverseLightMat, false);

    const indGeo = new THREE.BoxGeometry(0.09, 0.08, 0.05);
    const iFL = new THREE.Mesh(indGeo, indLeftMat);
    iFL.position.set(-wid * 0.46, wR + 0.34, len * 0.49 + 0.01);
    const iRL = iFL.clone();
    iRL.position.z = -len * 0.49 - 0.01;
    const iFR = new THREE.Mesh(indGeo, indRightMat);
    iFR.position.set(wid * 0.46, wR + 0.34, len * 0.49 + 0.01);
    const iRR = iFR.clone();
    iRR.position.z = -len * 0.49 - 0.01;
    bodyTilt.add(iFL, iRL, iFR, iRR);

    addPlate(bodyTilt, textures.plateTexture, wR + 0.11, len * 0.49 + 0.13, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.28, -len * 0.49 - 0.13, Math.PI);
    headlightCones = addHeadlightRoadPools(bodyTilt, wid * 0.35, len * 0.52);

    const zF = len * 0.30;
    const zR = -len * 0.30;
    const wX = wid * 0.5 - 0.07;
    [
      { x: -wX, z: zF, front: true },
      { x: wX, z: zF, front: true },
      { x: -wX, z: zR, front: false },
      { x: wX, z: zR, front: false },
    ].forEach((pos) => {
      addWheelArchLiner(bodyTilt, pos.x, wR + 0.02, pos.z, wR, 0.21);
      const wObj = makeWheel(wR, 0.21, textures, { isSport: isCivic });
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, wR, pos.z);
        pivot.add(wObj);
        group.add(pivot);
        frontWheelPivots.push(pivot);
        wheelBaseYs.push(wR);
      } else {
        wObj.position.set(pos.x, wR, pos.z);
        group.add(wObj);
        wheelBaseYs.push(wR);
      }
      wheels.push(wObj);
    });
  } else if (id === 'bus') {
    const wR = 0.48;
    const len = spec.length;
    const wid = spec.width;
    const beltY = wR + 1.04;
    const roofY = wR + 2.02;
    const frontZ = len * 0.5;
    const rearZ = -len * 0.5;
    const fAxleZ = len * 0.30;
    const rAxleZ = -len * 0.28;
    const archR = wR + 0.12;

    // Build side-profile extruded lower hull with real semicircular wheel-arch cutouts + contoured nose!
    const buildBusLowerShape = (): THREE.Shape => {
      const sh = new THREE.Shape();
      // Start rear bottom skirt corner
      sh.moveTo(rearZ + 0.08, wR - 0.10);
      // Sweep forward along lower skirt to rear wheel arch
      sh.lineTo(rAxleZ - archR, wR - 0.10);
      sh.absarc(rAxleZ, wR + 0.02, archR, Math.PI, 0, true);
      // Middle belly skirt between axles
      sh.lineTo(fAxleZ - archR, wR - 0.10);
      sh.absarc(fAxleZ, wR + 0.02, archR, Math.PI, 0, true);
      // Front overhang & rounded classic W-11 nose curve
      sh.lineTo(frontZ - 0.10, wR - 0.10);
      sh.quadraticCurveTo(frontZ + 0.08, wR - 0.08, frontZ + 0.10, wR + 0.22);
      sh.lineTo(frontZ + 0.06, beltY - 0.04);
      sh.quadraticCurveTo(frontZ + 0.04, beltY + 0.03, frontZ - 0.12, beltY + 0.03);
      // Beltline running back to tail
      sh.lineTo(rearZ + 0.10, beltY + 0.03);
      sh.quadraticCurveTo(rearZ - 0.06, beltY + 0.02, rearZ - 0.06, beltY - 0.12);
      sh.lineTo(rearZ - 0.06, wR + 0.02);
      sh.quadraticCurveTo(rearZ - 0.05, wR - 0.10, rearZ + 0.08, wR - 0.10);
      sh.closePath();
      return sh;
    };

    const busLowerGeo = new THREE.ExtrudeGeometry(buildBusLowerShape(), {
      depth: wid - 0.08,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 8,
    });
    busLowerGeo.translate(0, 0, -(wid - 0.08) / 2);
    busLowerGeo.rotateY(-Math.PI / 2);
    const lowerHull = new THREE.Mesh(busLowerGeo, paintMaterial);
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyTilt.add(lowerHull);

    // Ornate Karachi W-11 truck-art lower side panel strips
    const artMat = new THREE.MeshStandardMaterial({
      map: textures.truckArt,
      roughness: 0.44,
      metalness: 0.16,
    });
    const artMidStrip = new THREE.PlaneGeometry(len * 0.40, 0.56);
    const artFrontStrip = new THREE.PlaneGeometry(len * 0.13, 0.50);
    [-1, 1].forEach((side) => {
      const strip = new THREE.Mesh(artMidStrip, artMat);
      strip.position.set(side * (wid * 0.5 + 0.014), wR + 0.58, (fAxleZ + rAxleZ) * 0.5);
      strip.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const rearStrip = new THREE.Mesh(artFrontStrip, artMat);
      rearStrip.position.set(side * (wid * 0.5 + 0.014), wR + 0.58, rearZ + len * 0.09);
      rearStrip.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      bodyTilt.add(strip, rearStrip);
    });

    // Dark recessed cabin floor + lower tub
    const floorTub = new THREE.Mesh(new THREE.BoxGeometry(wid - 0.20, 0.14, len - 0.36), WELL_MAT);
    floorTub.position.set(0, wR + 0.42, 0);
    bodyTilt.add(floorTub);

    // Extruded contoured roofline cap & brow (rounded front windshield header + tapered tail crown!)
    const roofProfile: Array<[number, number]> = [
      [rearZ + 0.04, roofY - 0.06],
      [rearZ + 0.18, roofY + 0.26],
      [rearZ + 0.55, roofY + 0.34],
      [frontZ - 0.55, roofY + 0.34],
      [frontZ - 0.12, roofY + 0.24],
      [frontZ + 0.02, roofY - 0.04],
    ];
    const roofHull = new THREE.Mesh(makeBeveledProfile(roofProfile, wid + 0.02, 0.045), paintMaterial);
    roofHull.castShadow = true;
    roofHull.receiveShadow = true;
    bodyTilt.add(roofHull);

    // Chrome decorative Karachi W-11 roof crown & welded luggage rack rails
    const crown = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.84, 0.12, len * 0.72), CHROME_MAT);
    crown.position.set(0, roofY + 0.39, -0.35);
    const rackRailGeo = new THREE.BoxGeometry(0.06, 0.18, len * 0.70);
    [-1, 1].forEach((side) => {
      const rail = new THREE.Mesh(rackRailGeo, TRIM_MAT);
      rail.position.set(side * wid * 0.42, roofY + 0.46, -0.35);
      bodyTilt.add(rail);
    });
    const rearLadder = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.85, 0.06), CHROME_MAT);
    rearLadder.position.set(wid * 0.28, wR + 1.38, rearZ - 0.06);
    bodyTilt.add(crown, rearLadder);

    // Row of REAL individual recessed passenger window panes + painted pillars + rubber gaskets
    const winCount = 6;
    const winSpanZ = len * 0.84;
    const winStartZ = -winSpanZ * 0.5;
    const bayStep = winSpanZ / winCount;
    const winH = roofY - beltY - 0.10;
    const winMidY = beltY + winH * 0.5 + 0.02;
    const paneGeo = new THREE.PlaneGeometry(bayStep - 0.22, winH - 0.04);
    const mullionGeo = new THREE.BoxGeometry(0.05, winH - 0.04, 0.04);
    const pillarGeo = new THREE.BoxGeometry(0.095, winH + 0.16, 0.16);
    const sillRailGeo = new THREE.BoxGeometry(0.085, 0.06, winSpanZ + 0.24);

    [-1, 1].forEach((side) => {
      const wx = side * (wid * 0.5 - 0.02);
      // Horizontal belt trim & upper drip rail framing the window row
      const botRail = new THREE.Mesh(sillRailGeo, CHROME_MAT);
      botRail.position.set(wx + side * 0.02, beltY + 0.04, 0);
      const topRail = new THREE.Mesh(sillRailGeo, TRIM_MAT);
      topRail.position.set(wx + side * 0.01, roofY - 0.04, 0);
      bodyTilt.add(botRail, topRail);

      for (let i = 0; i <= winCount; i++) {
        const pz = winStartZ + i * bayStep;
        const pil = new THREE.Mesh(pillarGeo, paintMaterial);
        pil.position.set(wx, winMidY, pz);
        pil.castShadow = true;
        bodyTilt.add(pil);

        if (i < winCount) {
          const wz = pz + bayStep * 0.5;
          const pane = new THREE.Mesh(paneGeo, GLASS_MAT);
          pane.position.set(wx - side * 0.02, winMidY, wz);
          pane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
          const div = new THREE.Mesh(mullionGeo, TRIM_MAT);
          div.position.set(wx - side * 0.005, winMidY, wz);
          bodyTilt.add(pane, div);
        }
      }

      // Corner wide A-pillar & D-pillar connecting hull to roof
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, winH + 0.18, 0.26), paintMaterial);
      aPillar.position.set(wx, winMidY, frontZ - 0.14);
      aPillar.rotation.x = 0.08;
      const dPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, winH + 0.18, 0.28), paintMaterial);
      dPillar.position.set(wx, winMidY, rearZ + 0.14);
      bodyTilt.add(aPillar, dPillar);

      // Wing mirrors on tubular stalks
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.04), CHROME_MAT);
      stalk.position.set(side * (wid * 0.5 + 0.12), beltY + 0.48, frontZ - 0.08);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.16), TRIM_MAT);
      mir.position.set(side * (wid * 0.5 + 0.24), beltY + 0.38, frontZ - 0.04);
      bodyTilt.add(stalk, mir);
    });

    // Split front panoramic windshield + center divider + wipers + rear glass window
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(wid - 0.24, winH + 0.02), GLASS_MAT);
    wf.position.set(0, winMidY + 0.01, frontZ + 0.04);
    wf.rotation.x = -0.07;
    const wfDiv = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH + 0.08, 0.06), TRIM_MAT);
    wfDiv.position.set(0, winMidY + 0.01, frontZ + 0.06);
    wfDiv.rotation.x = -0.07;
    const rearWin = new THREE.Mesh(new THREE.PlaneGeometry(wid - 0.46, winH - 0.12), GLASS_MAT);
    rearWin.position.set(0, winMidY + 0.02, rearZ - 0.06);
    rearWin.rotation.y = Math.PI;
    bodyTilt.add(wf, wfDiv, rearWin);

    // Interior bus seat rows + dashboard + RHD steering wheel visible through windows
    const dash = new THREE.Mesh(new THREE.BoxGeometry(wid - 0.30, 0.38, 0.55), DASH_MAT);
    dash.position.set(0, beltY - 0.02, frontZ - 0.42);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 7, 14), TRIM_MAT);
    wheel.position.set(-wid * 0.28, beltY + 0.12, frontZ - 0.72);
    wheel.rotation.x = 0.5;
    bodyTilt.add(dash, wheel);
    for (let r = rearZ + 1.05; r <= frontZ - 1.55; r += 1.05) {
      [-1, 1].forEach((side) => {
        const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.46), SEAT_MAT);
        seatBase.position.set(side * (wid * 0.27), wR + 0.88, r);
        const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.58, 0.12), SEAT_MAT);
        seatBack.position.set(side * (wid * 0.27), wR + 1.22, r - 0.18);
        bodyTilt.add(seatBase, seatBack);
      });
    }

    // Illuminated route destination board above windshield
    const destBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 0.26),
      new THREE.MeshStandardMaterial({
        color: 0x0b3d28,
        emissive: 0xd8a836,
        emissiveIntensity: 0.32,
        roughness: 0.4,
      })
    );
    destBoard.position.set(0, roofY + 0.10, frontZ + 0.06);

    // Chrome front/rear bumpers, recessed radiator grille, lamps & license plate
    const fBump = new THREE.Mesh(new THREE.BoxGeometry(wid + 0.08, 0.26, 0.20), CHROME_MAT);
    fBump.position.set(0, wR + 0.06, frontZ + 0.12);
    frontBumperMesh = fBump;
    frontBumperBaseY = fBump.position.y;
    frontBumperBaseRotX = fBump.rotation.x;
    const rBump = fBump.clone();
    rBump.position.z = rearZ - 0.10;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.44, 0.06), WELL_MAT);
    grille.position.set(0, wR + 0.46, frontZ + 0.08);
    const grilleSlats = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.045, 0.07), CHROME_MAT);
    grilleSlats.position.set(0, wR + 0.54, frontZ + 0.09);
    const grilleSlats2 = grilleSlats.clone();
    grilleSlats2.position.y = wR + 0.38;

    bodyTilt.add(destBoard, fBump, rBump, grille, grilleSlats, grilleSlats2);
    addLampLenses(bodyTilt, 0.86, wR + 0.44, frontZ + 0.10, 0.28, 0.18, leftHeadlightMaterial, true, headlightMaterial);
    addLampLenses(bodyTilt, 0.86, wR + 0.50, rearZ - 0.06, 0.24, 0.24, taillightMaterial);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.07, frontZ + 0.23, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.08, rearZ - 0.21, Math.PI);
    headlightCones = addHeadlightRoadPools(bodyTilt, 0.85, frontZ + 0.14, 11.5);

    // 4 heavy bus wheels neatly inside extruded wheel-arch cutouts + dark inner liners
    const wX = wid * 0.5 - 0.16;
    [
      { x: -wX, z: fAxleZ, front: true },
      { x: wX, z: fAxleZ, front: true },
      { x: -wX, z: rAxleZ, front: false },
      { x: wX, z: rAxleZ, front: false },
    ].forEach((pos) => {
      addWheelArchLiner(bodyTilt, pos.x, wR + 0.02, pos.z, wR, 0.34);
      const wObj = makeWheel(wR, 0.34, textures, { isBus: true });
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, wR, pos.z);
        pivot.add(wObj);
        group.add(pivot);
        frontWheelPivots.push(pivot);
        wheelBaseYs.push(wR);
      } else {
        wObj.position.set(pos.x, wR, pos.z);
        group.add(wObj);
        wheelBaseYs.push(wR);
      }
      wheels.push(wObj);
    });
  } else if (id === 'qingqi') {
    const wR = 0.24;
    const len = spec.length;
    const wid = spec.width;
    const rAxleZ = -len * 0.26;
    const rearZ = -len * 0.46;
    const frontZ = len * 0.46;

    // 1) Side-profile extruded lower hull with flared rear wheel arch + curved front mudguard apron!
    const buildQingqiHullShape = (): THREE.Shape => {
      const sh = new THREE.Shape();
      sh.moveTo(rearZ + 0.06, wR + 0.06);
      sh.lineTo(rAxleZ - (wR + 0.08), wR + 0.06);
      sh.absarc(rAxleZ, wR, wR + 0.08, Math.PI, 0, true);
      sh.lineTo(len * 0.16, wR + 0.06);
      sh.lineTo(len * 0.28, wR + 0.18);
      sh.lineTo(len * 0.28, wR + 0.28);
      // Curved low boarding step sloping up into rear passenger seat rail
      sh.lineTo(len * 0.02, wR + 0.26);
      sh.lineTo(-len * 0.06, wR + 0.56);
      sh.lineTo(rearZ + 0.16, wR + 0.62);
      sh.quadraticCurveTo(rearZ - 0.04, wR + 0.60, rearZ - 0.04, wR + 0.42);
      sh.lineTo(rearZ - 0.02, wR + 0.14);
      sh.quadraticCurveTo(rearZ, wR + 0.06, rearZ + 0.06, wR + 0.06);
      sh.closePath();
      return sh;
    };
    const qHullGeo = new THREE.ExtrudeGeometry(buildQingqiHullShape(), {
      depth: wid - 0.08,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 6,
    });
    qHullGeo.translate(0, 0, -(wid - 0.08) / 2);
    qHullGeo.rotateY(-Math.PI / 2);
    const qHull = new THREE.Mesh(qHullGeo, paintMaterial);
    qHull.castShadow = true;
    qHull.receiveShadow = true;
    bodyTilt.add(qHull);

    // Flared painted front steel cowl & rounded nose fairing wrapping the handlebars
    const noseShape = new THREE.Shape();
    noseShape.moveTo(len * 0.22, wR + 0.18);
    noseShape.lineTo(frontZ - 0.04, wR + 0.20);
    noseShape.quadraticCurveTo(frontZ + 0.07, wR + 0.36, frontZ + 0.02, wR + 0.62);
    noseShape.quadraticCurveTo(frontZ - 0.04, wR + 0.84, len * 0.28, wR + 0.90);
    noseShape.lineTo(len * 0.20, wR + 0.82);
    noseShape.lineTo(len * 0.22, wR + 0.18);
    noseShape.closePath();
    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: wid * 0.56,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 6,
    });
    noseGeo.translate(0, 0, -(wid * 0.56) / 2);
    noseGeo.rotateY(-Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, paintMaterial);
    nose.castShadow = true;
    bodyTilt.add(nose);

    // Framed raked glass windshield + wiper bar + tubular A-pillars
    const windFrame = new THREE.Mesh(new THREE.BoxGeometry(wid * 0.72, 0.56, 0.04), TRIM_MAT);
    windFrame.position.set(0, wR + 1.12, len * 0.24);
    windFrame.rotation.x = -0.22;
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(wid * 0.64, 0.48), GLASS_MAT);
    wind.position.set(0, wR + 1.12, len * 0.265);
    wind.rotation.x = -0.22;
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.02), TRIM_MAT);
    wiper.position.set(0.08, wR + 1.00, len * 0.295);
    wiper.rotation.z = 0.42;
    wiper.rotation.x = -0.22;
    bodyTilt.add(windFrame, wind, wiper);

    // 2) Decorated curved Karachi truck-art REAR SHELL (rounded back cowling wrapping shoulders!)
    const artMat = new THREE.MeshStandardMaterial({
      map: textures.truckArt,
      roughness: 0.44,
      metalness: 0.16,
      side: THREE.DoubleSide,
    });
    const rearShellPts: Array<[number, number]> = [
      [rearZ + 0.02, wR + 0.22],
      [rearZ - 0.06, wR + 0.60],
      [rearZ - 0.02, wR + 1.05],
      [rearZ + 0.14, wR + 1.32],
      [rearZ + 0.24, wR + 1.30],
      [rearZ + 0.14, wR + 1.02],
      [rearZ + 0.10, wR + 0.58],
      [rearZ + 0.12, wR + 0.24],
    ];
    const rearShellGeo = makeBeveledProfile(rearShellPts, wid + 0.02, 0.03);
    const rearShell = new THREE.Mesh(rearShellGeo, artMat);
    rearShell.castShadow = true;
    bodyTilt.add(rearShell);

    // Decorative side truck-art trim bands along rear passenger flank
    const sideArtGeo = new THREE.PlaneGeometry(len * 0.36, 0.32);
    [-1, 1].forEach((side) => {
      const sa = new THREE.Mesh(sideArtGeo, artMat);
      sa.position.set(side * (wid * 0.5 + 0.008), wR + 0.40, -len * 0.22);
      sa.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, len * 0.42), SEAT_MAT);
      bench.position.set(side * (wid * 0.33), wR + 0.44, -len * 0.20);
      const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, len * 0.42), SEAT_MAT);
      backPad.position.set(side * (wid * 0.46), wR + 0.64, -len * 0.20);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len * 0.44, 6), CHROME_MAT);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(side * (wid * 0.44), wR + 0.84, -len * 0.18);
      bodyTilt.add(sa, bench, backPad, rail);
    });

    // 3) Arched ribbed FABRIC CANOPY (real curved canvas roof + transverse metal hoops + side valance flaps!)
    const canopyShape = new THREE.Shape();
    const cw = wid * 0.54;
    canopyShape.absarc(0, 0, cw, 0, Math.PI, false);
    const canopyArcGeo = new THREE.ExtrudeGeometry(canopyShape, {
      depth: len * 0.72,
      bevelEnabled: false,
      curveSegments: 12,
    });
    canopyArcGeo.translate(0, 0, -(len * 0.72) / 2);
    canopyArcGeo.scale(1.0, 0.38, 1.0);
    const canopy = new THREE.Mesh(canopyArcGeo, CANOPY_MAT);
    canopy.position.set(0, wR + 1.24, -len * 0.08);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    bodyTilt.add(canopy);

    // Side rolled canvas valance trim + chrome rib hoops under the canopy
    const valanceGeo = new THREE.BoxGeometry(0.04, 0.14, len * 0.72);
    [-1, 1].forEach((side) => {
      const val = new THREE.Mesh(valanceGeo, CANOPY_MAT);
      val.position.set(side * cw, wR + 1.20, -len * 0.08);
      bodyTilt.add(val);
    });
    const ribGeo = new THREE.TorusGeometry(cw * 0.96, 0.018, 5, 14, Math.PI);
    [-0.36, -0.06, 0.22].forEach((rzOff) => {
      const rib = new THREE.Mesh(ribGeo, CHROME_MAT);
      rib.scale.set(1.0, 0.36, 1.0);
      rib.position.set(0, wR + 1.23, rzOff);
      bodyTilt.add(rib);
    });

    // Tubular chrome canopy stanchions
    const pipeGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.78, 6);
    [
      [-wid * 0.43, len * 0.20, 0.14],
      [wid * 0.43, len * 0.20, 0.14],
      [-wid * 0.45, -len * 0.12, 0],
      [wid * 0.45, -len * 0.12, 0],
    ].forEach(([px, pz, tilt]) => {
      const pipe = new THREE.Mesh(pipeGeo, CHROME_MAT);
      pipe.position.set(px, wR + 0.90, pz);
      pipe.rotation.x = -tilt;
      bodyTilt.add(pipe);
    });

    // Driver saddle, chrome handlebars, round headlight, mudguard fork
    const dSeat = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.12, 0.36), SEAT_MAT);
    dSeat.position.set(0, wR + 0.42, 0.36);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.66, 6), CHROME_MAT);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, wR + 0.76, 0.66);
    const frontFender = new THREE.Mesh(new THREE.CylinderGeometry(wR + 0.05, wR + 0.05, 0.18, 10, 1, false, 0, Math.PI), paintMaterial);
    frontFender.rotation.z = Math.PI / 2;
    frontFender.rotation.y = Math.PI / 2;
    frontFender.position.set(0, wR + 0.02, len * 0.38);

    const hlBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.08, 12), CHROME_MAT);
    hlBezel.rotation.x = Math.PI / 2;
    hlBezel.position.set(0, wR + 0.48, frontZ + 0.05);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.085, 12), leftHeadlightMaterial);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, wR + 0.48, frontZ + 0.06);

    bodyTilt.add(dSeat, bar, frontFender, hlBezel, hl);
    addLampLenses(bodyTilt, wid * 0.36, wR + 0.40, rearZ - 0.05, 0.16, 0.12, taillightMaterial);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.24, frontZ + 0.09, 0);
    addPlate(bodyTilt, textures.plateTexture, wR + 0.24, rearZ - 0.07, Math.PI);
    headlightCones = addHeadlightRoadPools(bodyTilt, 0.22, frontZ + 0.08, 6.8);

    // Real anatomical seated driver (zero capsules/spheres!)
    driverGroup = createSeatedRiderMesh('#3a5f78', '#222428', false, 2);
    driverGroup.position.set(0, wR + 0.46, 0.34);
    driverGroup.visible = false;
    bodyTilt.add(driverGroup);

    // 3 treaded wheels (single front steerable wheel + twin rear inside arch liners)
    const fW = makeWheel(wR, 0.13, textures, { isBike: true });
    const fPivot = new THREE.Group();
    fPivot.position.set(0, wR, len * 0.38);
    fPivot.add(fW);
    group.add(fPivot);
    frontWheelPivots.push(fPivot);
    wheels.push(fW);
    wheelBaseYs.push(wR);

    [-wid * 0.44, wid * 0.44].forEach((rx) => {
      addWheelArchLiner(bodyTilt, rx, wR + 0.01, rAxleZ, wR, 0.16);
      const rw = makeWheel(wR, 0.16, textures);
      rw.position.set(rx, wR, rAxleZ);
      group.add(rw);
      wheels.push(rw);
      wheelBaseYs.push(wR);
    });
  } else if (id === 'boat') {
    // Sleek Fiberglass Arabian Sea Harbour Speedboat (V-hull + teak cockpit + outboard engine)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 2.9);          // sharp pointed bow (+Z after rotate)
    hullShape.quadraticCurveTo(0.88, 1.9, 1.08, 0.4);
    hullShape.lineTo(1.06, -2.55);
    hullShape.quadraticCurveTo(1.02, -2.8, 0.72, -2.8);
    hullShape.lineTo(-0.72, -2.8);
    hullShape.quadraticCurveTo(-1.02, -2.8, -1.06, -2.55);
    hullShape.lineTo(-1.08, 0.4);
    hullShape.quadraticCurveTo(-0.88, 1.9, 0, 2.9);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    });
    hullGeo.rotateX(Math.PI / 2);
    // Shift vertices slightly to create a crisp V-deadrise keel tapering toward the bow
    const hp = hullGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const vx = hp.getX(i);
      const vy = hp.getY(i);
      const vz = hp.getZ(i);
      if (vy < -0.3) {
        const pinch = Math.max(0.42, 1.0 - Math.max(0, vz - 0.2) * 0.16);
        hp.setX(i, vx * pinch);
        const keelDrop = Math.max(0, 1.0 - Math.abs(vx) * 0.85) * 0.24;
        hp.setY(i, vy - keelDrop);
      }
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, paintMaterial);
    hull.position.y = 0.72;
    hull.castShadow = true;
    hull.receiveShadow = true;

    // Sporty hull waterline stripe
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.3 });
    const stripeGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.12, bevelEnabled: false });
    stripeGeo.rotateX(Math.PI / 2);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.scale.set(1.018, 1, 1.005);
    stripe.position.y = 0.44;

    // Teak cockpit deck inlay & white gunwale coaming
    const teakMat = new THREE.MeshStandardMaterial({ color: 0x92623a, roughness: 0.86, metalness: 0.04 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 3.15), teakMat);
    deck.position.set(0, 0.56, -0.78);
    deck.receiveShadow = true;

    const bowDeck = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.1, 1.35), paintMaterial);
    bowDeck.position.set(0, 0.76, 1.3);
    bowDeck.rotation.x = 0.05;

    // Wraparound tinted marine windshield with aluminum frame
    const windFront = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.44, 0.06), GLASS_MAT);
    windFront.position.set(0, 1.03, 0.48);
    windFront.rotation.x = -0.52;
    const windL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.72), GLASS_MAT);
    windL.position.set(-0.88, 0.99, 0.08);
    windL.rotation.x = -0.18;
    const windR = windL.clone();
    windR.position.x = 0.88;
    const windFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.04, 0.08), CHROME_MAT);
    windFrame.position.set(0, 1.22, 0.38);

    // Helm console + marine steering wheel + throttle lever
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.52, 0.48), DASH_MAT);
    consoleBox.position.set(0.32, 0.8, 0.25);
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 6, 14), TRIM_MAT);
    wheelRing.position.set(0.32, 0.92, -0.02);
    wheelRing.rotation.x = -0.35;

    // Captain & passenger seats + rear cushioned bench
    const seatCushionMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72, metalness: 0.05 });
    const captainSeatBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.52), seatCushionMat);
    captainSeatBase.position.set(0.34, 0.72, -0.45);
    const captainSeatBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.12), seatCushionMat);
    captainSeatBack.position.set(0.34, 1.0, -0.68);
    const passSeatBase = captainSeatBase.clone();
    passSeatBase.position.x = -0.36;
    const passSeatBack = captainSeatBack.clone();
    passSeatBack.position.x = -0.36;
    const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.36, 0.62), seatCushionMat);
    rearBench.position.set(0, 0.74, -1.78);
    const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 0.14), seatCushionMat);
    rearBack.position.set(0, 1.02, -2.06);

    // Chrome bow grab rails
    const railL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.85, 6), CHROME_MAT);
    railL.rotation.x = Math.PI / 2;
    railL.rotation.z = -0.22;
    railL.position.set(-0.56, 0.98, 1.55);
    const railR = railL.clone();
    railR.rotation.z = 0.22;
    railR.position.x = 0.56;

    // Outboard engine pod + cowling + skeg/propeller on transom
    const outboardCowl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.62), TRIM_MAT);
    outboardCowl.position.set(0, 0.94, -2.86);
    outboardCowl.castShadow = true;
    const outboardShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.28), ENGINE_MAT);
    outboardShaft.position.set(0, 0.34, -2.92);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 6), CHROME_MAT);
    prop.rotation.x = Math.PI / 2;
    prop.position.set(0, 0.08, -3.05);

    // Navigation lights (port red, starboard green) + bow searchlight
    const navPortMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.9 });
    const navStbdMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x11ee55, emissiveIntensity: 1.9 });
    const navPort = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.12), navPortMat);
    navPort.position.set(-0.88, 0.9, 1.25);
    const navStbd = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.12), navStbdMat);
    navStbd.position.set(0.88, 0.9, 1.25);
    const bowLight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10), headlightMaterial);
    bowLight.rotation.x = Math.PI / 2;
    bowLight.position.set(0, 0.9, 2.55);

    bodyTilt.add(
      hull,
      stripe,
      deck,
      bowDeck,
      windFront,
      windL,
      windR,
      windFrame,
      consoleBox,
      wheelRing,
      captainSeatBase,
      captainSeatBack,
      passSeatBase,
      passSeatBack,
      rearBench,
      rearBack,
      railL,
      railR,
      outboardCowl,
      outboardShaft,
      prop,
      navPort,
      navStbd,
      bowLight
    );
    headlightCones = addHeadlightRoadPools(bodyTilt, 0.0, 2.65, 11.5);

    // Seated captain mesh
    driverGroup = createSeatedRiderMesh('#0284c7', '#1e293b', false, 1);
    driverGroup.position.set(0.34, 0.62, -0.35);
    driverGroup.visible = false;
    bodyTilt.add(driverGroup);

    // Push propeller into wheels[] so throttle spins it automatically!
    wheels.push(prop);
    wheelBaseYs.push(0.08);
  } else {
    // Detailed Motorcycles: Commuter 70 (cd70) & Street 125 (yamaha)
    const isSport = id === 'yamaha';
    const wR = isSport ? 0.32 : 0.30;

    // Tubular steel cradle frame
    const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.04, 6), TRIM_MAT);
    topTube.rotation.x = Math.PI / 2 - 0.15;
    topTube.position.set(0, wR + 0.44, 0.02);
    const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.62, 6), TRIM_MAT);
    downTube.rotation.x = 0.42;
    downTube.position.set(0, wR + 0.24, 0.34);

    // Sculpted fuel tank
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(isSport ? 0.14 : 0.11, isSport ? 0.11 : 0.10, isSport ? 0.62 : 0.56, 10),
      paintMaterial
    );
    tank.rotation.x = Math.PI / 2;
    tank.scale.set(isSport ? 1.15 : 0.96, 1, 0.88);
    tank.position.set(0, wR + (isSport ? 0.56 : 0.50), 0.16);
    tank.castShadow = true;

    // Finned air-cooled engine block & crankcase
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.34), ENGINE_MAT);
    engine.position.set(0, wR + 0.18, 0.10);
    const finGeo = new THREE.BoxGeometry(0.27, 0.015, 0.22);
    for (let fy = 0; fy < 4; fy++) {
      const fin = new THREE.Mesh(finGeo, DARK_RIM_MAT);
      fin.position.set(0, wR + 0.22 + fy * 0.036, 0.14);
      bodyTilt.add(fin);
    }

    // Padded vinyl seat + rear grab rail + mudguard
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.72), SEAT_MAT);
    seat.position.set(0, wR + (isSport ? 0.46 : 0.44), -0.34);
    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.48), isSport ? paintMaterial : CHROME_MAT);
    rearFender.position.set(0, wR + 0.34, -0.78);
    rearFender.rotation.x = 0.24;

    // Rear swingarm, twin shock springs & chain guard
    const chainGuard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.62), TRIM_MAT);
    chainGuard.position.set(0.12, wR + 0.05, -0.44);
    [-0.12, 0.12].forEach((sx) => {
      const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), CHROME_MAT);
      shock.position.set(sx, wR + 0.22, -0.58);
      shock.rotation.x = 0.28;
      bodyTilt.add(shock);
    });

    // Chrome exhaust pipe
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.92, 8), CHROME_MAT);
    exhaust.rotation.x = Math.PI / 2 - 0.10;
    exhaust.position.set(0.16, wR + 0.04, -0.36);

    // Front telescopic forks, mudguard, handlebars, mirrors, headlight
    [-0.08, 0.08].forEach((fx) => {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), CHROME_MAT);
      fork.position.set(fx, wR + 0.34, 0.56);
      fork.rotation.x = -0.32;
      bodyTilt.add(fork);
    });
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.38), isSport ? paintMaterial : CHROME_MAT);
    frontFender.position.set(0, wR + 0.32, 0.70);
    frontFender.rotation.x = 0.22;

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), CHROME_MAT);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, wR + 0.70, 0.44);

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.09, 0.09, 12), leftHeadlightMaterial);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, wR + 0.58, 0.62);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.06), taillightMaterial);
    tl.position.set(0, wR + 0.44, -0.84);

    bodyTilt.add(topTube, downTube, tank, engine, seat, rearFender, chainGuard, exhaust, frontFender, handlebar, hl, tl);
    headlightCones = addHeadlightRoadPools(bodyTilt, 0.0, 0.64, 7.6);

    // Real anatomical seated rider wearing helmet (ZERO capsules/spheres!)
    driverGroup = createSeatedRiderMesh(isSport ? '#202630' : '#42494f', '#242b34', true, 1);
    driverGroup.position.set(0, wR + 0.46, -0.14);
    driverGroup.visible = false;
    bodyTilt.add(driverGroup);

    // 2 treaded spoked wheels
    const fW = makeWheel(wR, 0.095, textures, { isBike: true, isSport });
    const fPivot = new THREE.Group();
    fPivot.position.set(0, wR, 0.70);
    fPivot.add(fW);
    group.add(fPivot);
    frontWheelPivots.push(fPivot);
    wheels.push(fW);
    wheelBaseYs.push(wR);

    const rW = makeWheel(wR, 0.115, textures, { isBike: true, isSport });
    rW.position.set(0, wR, -0.68);
    group.add(rW);
    wheels.push(rW);
    wheelBaseYs.push(wR);
  }

  const handle: VehicleModelHandle = {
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
      headlightsOn = on;
      headlightMaterial.emissiveIntensity = on ? 2.4 : 0.16;
      leftHeadlightMaterial.emissiveIntensity = damageAmount > 0.25 ? 0.02 : on ? 2.4 : 0.16;
      if (!handle.brakeActive) {
        taillightMaterial.emissiveIntensity = on ? 0.85 : 0.2;
      }
      headlightCones.forEach((cone, idx) => {
        const m = cone.material as THREE.MeshBasicMaterial;
        const leftDead = idx === 0 && damageAmount > 0.25;
        // Soft night road pools only when headlights are actually active
        m.opacity = on && !leftDead ? 0.28 : 0;
      });
    },
    setBraking: (on: boolean) => {
      handle.brakeActive = on;
      taillightMaterial.emissiveIntensity = on ? 2.8 : 0.35;
    },
    setReversing: (on: boolean) => {
      if (reverseLightMat) reverseLightMat.emissiveIntensity = on ? 2.2 : 0;
    },
    setDriverVisible: (visible: boolean) => {
      if (driverGroup) driverGroup.visible = visible;
    },
    setTurning: (dir: -1 | 0 | 1, blinkOn: boolean) => {
      indLeftMat.emissiveIntensity = dir === 1 && blinkOn ? 2.6 : 0;
      indRightMat.emissiveIntensity = dir === -1 && blinkOn ? 2.6 : 0;
    },
    setColor: (hex: string) => {
      basePaintColor.set(hex);
      damagedColorTmp.copy(basePaintColor).multiplyScalar(1 - damageAmount * 0.42);
      paintMaterial.color.copy(damagedColorTmp);
    },
    setDamage: (amount: number) => {
      const d = THREE.MathUtils.clamp(amount, 0, 1);
      damageAmount = d;
      damagedColorTmp.copy(basePaintColor).multiplyScalar(1 - d * 0.42);
      paintMaterial.color.copy(damagedColorTmp);
      paintMaterial.roughness = THREE.MathUtils.lerp(0.28, 0.90, d);
      paintMaterial.clearcoat = THREE.MathUtils.lerp(0.88, 0.08, d);
      leftHeadlightMaterial.emissiveIntensity = d > 0.25 ? 0.02 : headlightsOn ? 2.4 : 0.16;
      if (headlightCones.length > 0) {
        const m = headlightCones[0].material as THREE.MeshBasicMaterial;
        m.opacity = headlightsOn && d <= 0.25 ? 0.28 : 0;
      }
      if (frontBumperMesh) {
        frontBumperMesh.rotation.x = frontBumperBaseRotX + d * 0.22;
        frontBumperMesh.position.y = frontBumperBaseY - d * 0.06;
      }
      if (d > 0.55) {
        hoodSmokeSprite.visible = true;
        const pulse = 0.85 + Math.sin(performance.now() * 0.008) * 0.18;
        smokeMat.opacity = Math.min(0.68, (d - 0.50) * 1.35) * pulse;
        hoodSmokeSprite.scale.setScalar(1.0 + (d - 0.55) * 1.4 * pulse);
        smokeMat.color.setHex(d > 0.8 ? 0x2a2d32 : 0x5c626b);
      } else {
        hoodSmokeSprite.visible = false;
        smokeMat.opacity = 0;
      }
    },
  };

  return handle;
}

export interface PoliceLightbarHandle {
  update: (active: boolean, time: number) => void;
}

export type PoliceUnitClass = 'patrol' | 'interceptor' | 'tactical';

/**
 * Mounts a sturdy metallic Sindh Police strobe lightbar onto a patrol vehicle roof,
 * plus optional side livery bands and steel PIT push-bar bumper.
 */
export function attachPoliceLightbar(
  handle: VehicleModelHandle,
  roofY: number,
  unitClass: PoliceUnitClass = 'patrol',
  vehicleWidth = 1.78,
  vehicleLength = 4.55
): PoliceLightbarHandle {
  const barGroup = new THREE.Group();
  barGroup.position.set(0, roofY, unitClass === 'tactical' ? 0.65 : -0.05);

  const barScale = unitClass === 'tactical' ? 1.24 : 1.0;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.08 * barScale, 0.06, 0.22), TRIM_MAT);
  const redMat = new THREE.MeshStandardMaterial({
    color: 0x7f1414,
    emissive: 0xff2222,
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x14337f,
    emissive: 0x2277ff,
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const redLens = new THREE.Mesh(new THREE.BoxGeometry(0.42 * barScale, 0.095, 0.19), redMat);
  redLens.position.set(-0.29 * barScale, 0.048, 0);
  const blueLens = new THREE.Mesh(new THREE.BoxGeometry(0.42 * barScale, 0.095, 0.19), blueMat);
  blueLens.position.set(0.29 * barScale, 0.048, 0);
  const centerPod = new THREE.Mesh(new THREE.BoxGeometry(0.14 * barScale, 0.105, 0.20), CHROME_MAT);
  centerPod.position.set(0, 0.048, 0);

  barGroup.add(frame, redLens, blueLens, centerPod);
  handle.bodyTilt.add(barGroup);

  // Sindh Police livery stripes along doors & hood + heavy push-bar bullbar
  const liveryMat = new THREE.MeshStandardMaterial({
    color: unitClass === 'patrol' ? 0x132b57 : unitClass === 'interceptor' ? 0xdbe3ee : 0x1e293b,
    roughness: 0.45,
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: unitClass === 'tactical' ? 0xb91c1c : 0xe0aa28,
    roughness: 0.4,
    metalness: 0.25,
  });
  const doorStripeGeo = new THREE.BoxGeometry(vehicleWidth + 0.035, 0.16, vehicleLength * 0.46);
  const doorStripe = new THREE.Mesh(doorStripeGeo, liveryMat);
  doorStripe.position.set(0, unitClass === 'tactical' ? 1.15 : 0.64, -0.05);
  const accentTrim = new THREE.Mesh(
    new THREE.BoxGeometry(vehicleWidth + 0.042, 0.045, vehicleLength * 0.46),
    accentMat
  );
  accentTrim.position.set(0, unitClass === 'tactical' ? 1.24 : 0.73, -0.05);
  handle.bodyTilt.add(doorStripe, accentTrim);

  // Hood / front shield stripe
  const hoodStripe = new THREE.Mesh(
    new THREE.BoxGeometry(vehicleWidth * 0.48, 0.025, vehicleLength * 0.18),
    liveryMat
  );
  hoodStripe.position.set(0, unitClass === 'tactical' ? 1.54 : 0.85, vehicleLength * 0.32);
  handle.bodyTilt.add(hoodStripe);

  // Reinforced PIT steel push-bar on front bumper
  const pushbarGroup = new THREE.Group();
  pushbarGroup.position.set(0, 0.56, vehicleLength * 0.5 + 0.12);
  const pushW = unitClass === 'tactical' ? vehicleWidth * 0.62 : vehicleWidth * 0.46;
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(pushW, 0.075, 0.09), TRIM_MAT);
  barTop.position.y = 0.15;
  const barMid = new THREE.Mesh(new THREE.BoxGeometry(pushW * 0.94, 0.06, 0.08), TRIM_MAT);
  barMid.position.y = -0.02;
  const uprightGeo = new THREE.BoxGeometry(0.08, 0.34, 0.10);
  const upL = new THREE.Mesh(uprightGeo, TRIM_MAT);
  upL.position.x = -pushW * 0.36;
  const upR = new THREE.Mesh(uprightGeo, TRIM_MAT);
  upR.position.x = pushW * 0.36;
  pushbarGroup.add(barTop, barMid, upL, upR);
  handle.bodyTilt.add(pushbarGroup);

  return {
    update: (active: boolean, time: number) => {
      if (!active) {
        redMat.emissiveIntensity = 0;
        blueMat.emissiveIntensity = 0;
        return;
      }
      // Authentic GTA-style double-strobe wig-wag cadence
      const step = Math.floor(time * 11) % 6;
      const redOn = step === 0 || step === 2 || step === 5;
      const blueOn = step === 1 || step === 3 || step === 4;
      redMat.emissiveIntensity = redOn ? 3.8 : 0.1;
      blueMat.emissiveIntensity = blueOn ? 3.8 : 0.1;
    },
  };
}
