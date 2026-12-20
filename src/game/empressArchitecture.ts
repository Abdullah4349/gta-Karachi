import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';

function makeClockDialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  // Aged ivory face
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 240);
  grad.addColorStop(0, '#fff9e6');
  grad.addColorStop(0.75, '#f0e2be');
  grad.addColorStop(1, '#c9b385');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 244, 0, Math.PI * 2);
  ctx.fill();

  // Outer brass bezel ring & minute track
  ctx.strokeStyle = '#332518';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 228, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const r0 = isHour ? 196 : 206;
    const r1 = 222;
    ctx.strokeStyle = '#2c2015';
    ctx.lineWidth = isHour ? 6 : 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Roman numerals
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#22170e';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(numerals[i], cx + Math.cos(a) * 164, cy + Math.sin(a) * 164);
  }

  // Inner ornamental circle
  ctx.strokeStyle = '#7e5a2d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 126, 0, Math.PI * 2);
  ctx.stroke();

  // Clock hands (set to iconic 5:20 Karachi golden hour!)
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#18120c';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(0.95) * 96, cy + Math.sin(0.95) * 96);
  ctx.stroke();

  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(0.52) * 144, cy + Math.sin(0.52) * 144);
  ctx.stroke();

  ctx.fillStyle = '#9c7228';
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Extruded Indo-Saracenic pointed Gothic arch bay panel (real cutout, NOT a flat box).
 */
function makePointedArchPanelGeo(bayW: number, bayH: number, archW: number, archSpringY: number, archPeakY: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-bayW / 2, 0);
  shape.lineTo(bayW / 2, 0);
  shape.lineTo(bayW / 2, bayH);
  shape.lineTo(-bayW / 2, bayH);
  shape.closePath();

  const hole = new THREE.Path();
  const hw = archW / 2;
  hole.moveTo(-hw, 0);
  hole.lineTo(hw, 0);
  hole.lineTo(hw, archSpringY);
  hole.quadraticCurveTo(hw * 0.92, archPeakY - 0.55, 0, archPeakY);
  hole.quadraticCurveTo(-hw * 0.92, archPeakY - 0.55, -hw, archSpringY);
  hole.closePath();
  shape.holes.push(hole);

  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 10,
  });
}

export interface EmpressBuildResult {
  group: THREE.Group;
  emissiveMats: THREE.MeshStandardMaterial[];
  stoneMat: THREE.MeshStandardMaterial;
  creamMat: THREE.MeshStandardMaterial;
  clockDialTex: THREE.CanvasTexture;
}

export function buildDetailedEmpressMarket(
  textures: ProceduralTexturePack,
  x: number,
  z: number
): EmpressBuildResult {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const emissiveMats: THREE.MeshStandardMaterial[] = [];

  const stoneTex = textures.empressStone.clone();
  stoneTex.needsUpdate = true;
  stoneTex.repeat.set(3, 1.5);
  stoneTex.wrapS = THREE.RepeatWrapping;
  stoneTex.wrapT = THREE.RepeatWrapping;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    bumpMap: textures.empressBump,
    bumpScale: 0.28,
    roughness: 0.84,
    metalness: 0.04,
  });
  const redSandMat = new THREE.MeshStandardMaterial({
    color: 0x8d4831,
    bumpMap: textures.empressBump,
    bumpScale: 0.2,
    roughness: 0.82,
    metalness: 0.04,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xd9c9aa,
    bumpMap: textures.concreteBump,
    bumpScale: 0.09,
    roughness: 0.8,
  });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x6f3926,
    roughness: 0.68,
    metalness: 0.14,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6aa48,
    roughness: 0.26,
    metalness: 0.9,
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x2a1f18,
    emissive: 0xffb35c,
    emissiveIntensity: 0.16,
    roughness: 0.9,
  });
  emissiveMats.push(darkRecessMat);

  const clockDialTex = makeClockDialTexture();
  const clockFaceMat = new THREE.MeshStandardMaterial({
    map: clockDialTex,
    emissive: new THREE.Color(0xffe6a8),
    emissiveMap: clockDialTex,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  emissiveMats.push(clockFaceMat);

  // 1. Stepped Heritage Plinth + Entrance Steps
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(38.5, 0.45, 26.5), creamMat);
  step1.position.y = 0.22;
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(36.8, 0.55, 24.8), creamMat);
  step2.position.y = 0.72;
  step2.receiveShadow = true;
  group.add(step1, step2);

  // Broad ceremonial steps on South & North fronts
  [-1, 1].forEach((dir) => {
    const stair = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 2.2), stoneMat);
    stair.position.set(0, 0.22, dir * 13.6);
    stair.receiveShadow = true;
    group.add(stair);
  });

  // 2. Inner recessed hall (warm shadowed market interior behind open arches)
  const coreHall = new THREE.Mesh(new THREE.BoxGeometry(31.2, 9.2, 19.2), darkRecessMat);
  coreHall.position.y = 1.0 + 4.6;
  group.add(coreHall);

  // 3. True Pointed Indo-Saracenic Arched Arcade (South & North: 7 bays; East & West: 5 bays)
  const nsArchGeo = makePointedArchPanelGeo(4.4, 7.6, 2.75, 4.1, 6.25, 0.9);
  const ewArchGeo = makePointedArchPanelGeo(3.9, 7.6, 2.4, 4.1, 6.1, 0.9);
  const pierGeo = new THREE.BoxGeometry(0.92, 9.2, 1.35);
  const capGeo = new THREE.BoxGeometry(1.32, 0.46, 1.65);
  const baseGeo = new THREE.BoxGeometry(1.26, 0.65, 1.6);

  for (let i = -3; i <= 3; i++) {
    const bx = i * 4.4;
    // South arcade
    const aS = new THREE.Mesh(nsArchGeo, stoneMat);
    aS.position.set(bx, 1.0, 10.6);
    aS.castShadow = true;
    aS.receiveShadow = true;
    group.add(aS);
    // North arcade
    const aN = new THREE.Mesh(nsArchGeo, stoneMat);
    aN.position.set(bx, 1.0, -11.5);
    aN.castShadow = true;
    aN.receiveShadow = true;
    group.add(aN);
  }
  // Dividing stone piers with capitals & bases along South/North
  for (let i = -3; i <= 4; i++) {
    const px = i * 4.4 - 2.2;
    [-11.05, 11.05].forEach((pz) => {
      const pier = new THREE.Mesh(pierGeo, creamMat);
      pier.position.set(px, 1.0 + 4.6, pz);
      pier.castShadow = true;
      const cap = new THREE.Mesh(capGeo, redSandMat);
      cap.position.set(px, 8.95, pz);
      const base = new THREE.Mesh(baseGeo, redSandMat);
      base.position.set(px, 1.32, pz);
      group.add(pier, cap, base);
    });
  }

  for (let j = -2; j <= 2; j++) {
    const bz = j * 3.9;
    const aE = new THREE.Mesh(ewArchGeo, stoneMat);
    aE.rotation.y = Math.PI / 2;
    aE.position.set(15.6, 1.0, bz);
    aE.castShadow = true;
    const aW = new THREE.Mesh(ewArchGeo, stoneMat);
    aW.rotation.y = Math.PI / 2;
    aW.position.set(-16.5, 1.0, bz);
    aW.castShadow = true;
    group.add(aE, aW);
  }

  // 4. Banded Molded Cornices, Red Sandstone String Course & Roof Balustrade
  const frieze = new THREE.Mesh(new THREE.BoxGeometry(34.6, 1.25, 22.8), redSandMat);
  frieze.position.y = 9.25;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(36.0, 0.72, 24.4), creamMat);
  cornice.position.y = 10.25;
  cornice.castShadow = true;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(35.0, 1.05, 23.4), stoneMat);
  parapet.position.y = 11.12;
  group.add(frieze, cornice, parapet);

  // Decorative parapet merlons/crenellations
  const merlonGeo = new THREE.BoxGeometry(0.95, 0.55, 0.55);
  for (let mx = -16; mx <= 16; mx += 2.0) {
    [-11.55, 11.55].forEach((mz) => {
      const m = new THREE.Mesh(merlonGeo, creamMat);
      m.position.set(mx, 11.9, mz);
      group.add(m);
    });
  }

  // Upper Clerestory Hall + Pitched Roof
  const upperHall = new THREE.Mesh(new THREE.BoxGeometry(27.5, 3.6, 15.5), redSandMat);
  upperHall.position.y = 13.0;
  upperHall.castShadow = true;
  const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(28.6, 0.55, 16.6), creamMat);
  upperCornice.position.y = 15.05;
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.9, 14.2), domeMat);
  roofCap.position.y = 15.7;
  group.add(upperHall, upperCornice, roofCap);

  // Upper lancet arched windows
  const lancetGeo = new THREE.BoxGeometry(1.1, 1.85, 0.25);
  for (let wx = -11; wx <= 11; wx += 3.6) {
    if (Math.abs(wx) < 2.2) continue;
    [-7.82, 7.82].forEach((wz) => {
      const w = new THREE.Mesh(lancetGeo, darkRecessMat);
      w.position.set(wx, 13.15, wz);
      group.add(w);
    });
  }

  // 5. Four Octagonal Corner Turrets with Ribbed Domes & Finials
  [
    [-16.4, -10.8],
    [16.4, -10.8],
    [-16.4, 10.8],
    [16.4, 10.8],
  ].forEach(([tx, tz]) => {
    const tShaft = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.55, 14.8, 8), stoneMat);
    tShaft.position.set(tx, 1.0 + 7.4, tz);
    tShaft.castShadow = true;
    const tBand = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.6, 0.65, 8), redSandMat);
    tBand.position.set(tx, 11.4, tz);
    const tCap = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.5, 0.72, 8), creamMat);
    tCap.position.set(tx, 16.1, tz);
    const tDome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), domeMat);
    tDome.scale.set(1, 1.25, 1);
    tDome.position.set(tx, 16.45, tz);
    tDome.castShadow = true;
    const tFinial = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.75, 8), brassMat);
    tFinial.position.set(tx, 20.1, tz);
    group.add(tShaft, tBand, tCap, tDome, tFinial);
  });

  // 6. Iconic 140ft Central Clock Tower (multi-tiered with corner pinnacles + Roman dials!)
  const towerBase = new THREE.Mesh(new THREE.BoxGeometry(7.8, 19.5, 7.8), stoneMat);
  towerBase.position.y = 1.0 + 9.75;
  towerBase.castShadow = true;
  const towerTrim1 = new THREE.Mesh(new THREE.BoxGeometry(8.55, 0.72, 8.55), redSandMat);
  towerTrim1.position.y = 18.6;
  const towerTrim2 = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.6, 8.9), creamMat);
  towerTrim2.position.y = 20.5;
  group.add(towerBase, towerTrim1, towerTrim2);

  // Corner stone quoins / pinnacles around clock gallery
  const pinShaftGeo = new THREE.BoxGeometry(1.15, 10.6, 1.15);
  const pinSpireGeo = new THREE.ConeGeometry(0.75, 3.4, 4);
  [
    [-3.45, -3.45],
    [3.45, -3.45],
    [-3.45, 3.45],
    [3.45, 3.45],
  ].forEach(([px, pz]) => {
    const ps = new THREE.Mesh(pinShaftGeo, creamMat);
    ps.position.set(px, 25.8, pz);
    const pSp = new THREE.Mesh(pinSpireGeo, domeMat);
    pSp.rotation.y = Math.PI / 4;
    pSp.position.set(px, 32.8, pz);
    group.add(ps, pSp);
  });

  // Clock gallery tier
  const clockStage = new THREE.Mesh(new THREE.BoxGeometry(6.6, 9.6, 6.6), creamMat);
  clockStage.position.y = 25.6;
  clockStage.castShadow = true;
  group.add(clockStage);

  // 4 Real Roman-Numeral Clock Faces + Brass Bezels
  const dialGeo = new THREE.CircleGeometry(1.88, 28);
  const bezelGeo = new THREE.TorusGeometry(1.94, 0.14, 10, 28);
  [
    { pos: [0, 26.2, 3.36], rot: [0, 0, 0] },
    { pos: [0, 26.2, -3.36], rot: [0, Math.PI, 0] },
    { pos: [3.36, 26.2, 0], rot: [0, Math.PI / 2, 0] },
    { pos: [-3.36, 26.2, 0], rot: [0, -Math.PI / 2, 0] },
  ].forEach((f) => {
    const dial = new THREE.Mesh(dialGeo, clockFaceMat);
    dial.position.set(f.pos[0], f.pos[1], f.pos[2]);
    dial.rotation.set(f.rot[0], f.rot[1], f.rot[2]);
    const bezel = new THREE.Mesh(bezelGeo, brassMat);
    bezel.position.copy(dial.position);
    bezel.rotation.copy(dial.rotation);
    group.add(dial, bezel);
  });

  // Upper Belfry Cap & Tapered Octagonal Spire
  const belfryTrim = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.85, 7.6), redSandMat);
  belfryTrim.position.y = 30.8;
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.7, 2.2, 8), stoneMat);
  spireBase.position.y = 32.3;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 11.8, 8), domeMat);
  spire.position.y = 39.2;
  spire.castShadow = true;
  const mainFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.24, 3.6, 8), brassMat);
  mainFinial.position.y = 46.2;
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), brassMat);
  finialOrb.position.y = 45.2;
  group.add(belfryTrim, spireBase, spire, mainFinial, finialOrb);

  // Heritage plaza benches & iron bollards in front of South steps
  const benchWood = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.86 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.55, metalness: 0.72 });
  [-11, -7.5, 7.5, 11].forEach((bx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.58), benchWood);
    seat.position.set(bx, 0.62, 14.3);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.5), ironMat);
    legL.position.set(bx - 0.82, 0.34, 14.3);
    const legR = legL.clone();
    legR.position.x = bx + 0.82;
    group.add(seat, legL, legR);
  });
  for (let bx = -16; bx <= 16; bx += 4) {
    if (Math.abs(bx) < 6) continue;
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.92, 8), ironMat);
    bollard.position.set(bx, 0.46, 15.8);
    group.add(bollard);
  }

  return { group, emissiveMats, stoneMat, creamMat, clockDialTex };
}

/**
 * Adds authentic colonial-era architectural trim (recessed balconies with iron railings,
 * cornice bands, louvered shutters, AC outdoor units) to Saddar shop buildings so they
 * do not read as plain extruded boxes.
 */
export function decorateColonialFacade(
  parent: THREE.Group,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  face: 'n' | 's' | 'e' | 'w',
  creamMat: THREE.MeshStandardMaterial
): void {
  const railMat = new THREE.MeshStandardMaterial({ color: 0x1f2428, roughness: 0.55, metalness: 0.7 });
  const acMat = new THREE.MeshStandardMaterial({ color: 0xd0cec4, roughness: 0.72, metalness: 0.25 });
  const horiz = face === 'n' || face === 's';
  const span = horiz ? w : d;
  const rotY = face === 's' ? 0 : face === 'n' ? Math.PI : face === 'e' ? Math.PI / 2 : -Math.PI / 2;

  const deco = new THREE.Group();
  deco.position.set(x, 0.2, z);
  deco.rotation.y = rotY;
  const fz = (horiz ? d : w) / 2;

  // Mid-height colonial string cornice
  const band = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.34, 0.45), creamMat);
  band.position.set(0, Math.min(5.2, h * 0.42), fz + 0.1);
  deco.add(band);

  // Upper floor projecting balconies with wrought-iron railings
  const floors = Math.floor(h / 4.6);
  for (let fl = 1; fl < floors; fl++) {
    const by = fl * 4.2 + 1.4;
    if (by > h - 1.6) break;
    const balW = Math.min(span * 0.44, 5.2);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.22, 1.15), creamMat);
    slab.position.set(0, by, fz + 0.52);
    slab.castShadow = true;
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.08, 0.08), railMat);
    railTop.position.set(0, by + 0.92, fz + 1.02);
    deco.add(slab, railTop);
    for (let rx = -balW / 2 + 0.25; rx <= balW / 2 - 0.2; rx += 0.55) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, 0.05), railMat);
      bar.position.set(rx, by + 0.5, fz + 1.02);
      deco.add(bar);
    }

    // Outdoor split-AC condenser unit on facade corner
    if (fl % 2 === 1 && span > 8) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.42), acMat);
      ac.position.set(span * 0.36, by + 1.1, fz + 0.22);
      deco.add(ac);
    }
  }

  parent.add(deco);
}
