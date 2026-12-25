import * as THREE from 'three';

export type CharacterPose =
  | 'none'
  | 'punch1'
  | 'punch2'
  | 'kick'
  | 'block'
  | 'dodge'
  | 'ready'
  | 'aim'
  | 'shoot'
  | 'reload'
  | 'hit'
  | 'talk'
  | 'knockdown'
  | 'recover';

export interface CharacterHandle {
  group: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  setWeaponVisible: (visible: boolean) => void;
  setPose: (pose: CharacterPose, poseProgress?: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  updateAnimation: (speed: number, dt: number, isGrounded: boolean, time: number) => void;
}

const SKIN_COLORS = [0xc99672, 0xb67d57, 0xd4a480, 0xa86f4d, 0x976040];
const SHOE_MAT = new THREE.MeshStandardMaterial({ color: 0x1d1814, roughness: 0.78, metalness: 0.08 });
const SOLE_MAT = new THREE.MeshStandardMaterial({ color: 0x3b332c, roughness: 0.92, metalness: 0.02 });
const GUN_MAT = new THREE.MeshStandardMaterial({ color: 0x1e242b, metalness: 0.74, roughness: 0.34 });
const BARREL_MAT = new THREE.MeshStandardMaterial({ color: 0x929ba6, metalness: 0.85, roughness: 0.24 });

// Shared material & atlas-region caches so crowds never allocate duplicate materials per character
const cachedFaceTexMap = new Map<string, THREE.Texture>();
const cachedFabricTexMap = new Map<string, THREE.Texture>();
const cachedCharMatMap = new Map<string, THREE.MeshStandardMaterial>();
const cachedShadowMatMap = new Map<string, THREE.MeshBasicMaterial>();
const SHARED_BELT_MAT = new THREE.MeshStandardMaterial({ color: 0x1b1917, roughness: 0.55, metalness: 0.15 });
const SHARED_BUCKLE_MAT = new THREE.MeshStandardMaterial({ color: 0xc99c2c, metalness: 0.82, roughness: 0.28 });
const SHARED_BADGE_MAT = new THREE.MeshStandardMaterial({ color: 0xd4a934, metalness: 0.84, roughness: 0.22 });
const SHARED_PACK_MAT = new THREE.MeshStandardMaterial({ color: 0x24303c, roughness: 0.84 });
const SHARED_BRIM_MAT = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.42, metalness: 0.18 });
const SHARED_HELMET_MAT = new THREE.MeshPhysicalMaterial({ color: 0x1b2128, roughness: 0.24, metalness: 0.25, clearcoat: 0.8 });
const SHARED_VISOR_MAT = new THREE.MeshPhysicalMaterial({ color: 0x0b0e12, roughness: 0.1, metalness: 0.4, clearcoat: 1.0 });

function getOrCreateCharMat(key: string, create: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let m = cachedCharMatMap.get(key);
  if (!m) {
    m = create();
    cachedCharMatMap.set(key, m);
  }
  return m;
}

// Shared lazy singleton loader for /assets/textures/karachi_char_atlas.jpg
let sharedCharAtlas: THREE.Texture | null = null;
function getDefaultCharAtlas(): THREE.Texture {
  if (sharedCharAtlas) return sharedCharAtlas;
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = 512;
  fallbackCanvas.height = 512;
  const ctx = fallbackCanvas.getContext('2d')!;
  ctx.fillStyle = '#a87450';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) {
    for (let r = 0; r < 2; r++) {
      const ox = i * 128;
      const oy = r * 128;
      ctx.fillStyle = r === 0 ? '#ae7956' : '#9c6848';
      ctx.fillRect(ox, oy, 128, 128);
      ctx.fillStyle = '#eae4dc';
      ctx.fillRect(ox + 34, oy + 46, 18, 7);
      ctx.fillRect(ox + 76, oy + 46, 18, 7);
      ctx.fillStyle = '#201410';
      ctx.fillRect(ox + 40, oy + 47, 6, 5);
      ctx.fillRect(ox + 82, oy + 47, 6, 5);
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(ox + 30, oy + 38, 24, 4);
      ctx.fillRect(ox + 74, oy + 38, 24, 4);
      ctx.fillStyle = '#7c4c40';
      ctx.fillRect(ox + 48, oy + 84, 32, 6);
    }
  }
  const swatches = ['#cfc6b2', '#8e825f', '#3d5572', '#a05a48'];
  swatches.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(idx * 128, 256, 128, 256);
  });

  const tex = new THREE.CanvasTexture(fallbackCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ctx.drawImage(img, 0, 0, 512, 512);
    tex.needsUpdate = true;
  };
  img.src = '/assets/textures/karachi_char_atlas.jpg';

  sharedCharAtlas = tex;
  return tex;
}

/**
 * Generates a sub-region texture clone sharing the same underlying image/canvas
 * so UV transforms work cleanly per face or fabric swatch without extra GPU decode.
 */
function makeAtlasRegionTexture(
  base: THREE.Texture,
  u0: number,
  v0: number,
  u1: number,
  v1: number
): THREE.Texture {
  const t = base.clone();
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.offset.set(u0, v0);
  t.repeat.set(u1 - u0, v1 - v0);
  t.needsUpdate = true;
  return t;
}

// Keep weak ref list so when fallback canvas finishes loading the real photo, cloned regions refresh
const pendingRegionUpdates: THREE.Texture[] = [];
let photoRefreshHooked = false;
function getFaceRegionTexture(base: THREE.Texture, col: number, row: number): THREE.Texture {
  const key = `${base.uuid}:${col}:${row}`;
  const existing = cachedFaceTexMap.get(key);
  if (existing) return existing;
  // Top half of karachi_char_atlas.jpg holds 4x2 grid of South Asian faces:
  // row 0 -> top band (v 0.75..1.0), row 1 -> upper-mid band (v 0.50..0.75)
  const u0 = col * 0.25 + 0.01;
  const u1 = (col + 1) * 0.25 - 0.01;
  const vTop = row === 0 ? 1.0 : 0.75;
  const vBot = row === 0 ? 0.75 : 0.5;
  const reg = makeAtlasRegionTexture(base, u0, vBot + 0.01, u1, vTop - 0.01);
  attachRefreshHook(base, reg);
  cachedFaceTexMap.set(key, reg);
  return reg;
}

function getFabricRegionTexture(base: THREE.Texture, swatchIndex: number): THREE.Texture {
  // Bottom half holds 4 vertical fabric strips (cream cotton, khaki police, denim, dupatta)
  const idx = ((swatchIndex % 4) + 4) % 4;
  const key = `${base.uuid}:${idx}`;
  const existing = cachedFabricTexMap.get(key);
  if (existing) return existing;
  const u0 = idx * 0.25 + 0.01;
  const u1 = (idx + 1) * 0.25 - 0.01;
  const reg = makeAtlasRegionTexture(base, u0, 0.02, u1, 0.48);
  attachRefreshHook(base, reg);
  cachedFabricTexMap.set(key, reg);
  return reg;
}

function attachRefreshHook(base: THREE.Texture, clone: THREE.Texture): void {
  if (base !== sharedCharAtlas) return;
  pendingRegionUpdates.push(clone);
  if (photoRefreshHooked) return;
  photoRefreshHooked = true;
  const check = window.setInterval(() => {
    const src = (base.image as HTMLCanvasElement | undefined);
    if (src && src.width === 512) {
      pendingRegionUpdates.forEach((t) => {
        t.needsUpdate = true;
      });
    }
  }, 450);
  // Stop polling after 6s once photo has decoded
  window.setTimeout(() => window.clearInterval(check), 6000);
}

// ---------------------------------------------------------------------------
// Shared Low-Poly Anatomical Human Geometry Kit (ZERO Capsule / ZERO Sphere!)
// ---------------------------------------------------------------------------
interface SharedHumanGeos {
  skull: THREE.BufferGeometry;
  hairCap: THREE.BufferGeometry;
  ear: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  pelvis: THREE.BufferGeometry;
  kurtaHem: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  shoeUpper: THREE.BufferGeometry;
  shoeSole: THREE.BufferGeometry;
}

let cachedGeos: SharedHumanGeos | null = null;

/**
 * Sculpted San Andreas-style human skull from subdivided BoxGeometry.
 * Includes brow ridge, cheekbone flare, tapered jaw, chin, flattened temples,
 * rounded cranium crown, nose bridge extrusion, and planar front face UVs.
 */
function buildSculptedSkullGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.18, 0.23, 0.20, 6, 8, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x / 0.09; // -1..1
    const ny = v.y / 0.115; // -1..1
    const nz = v.z / 0.10; // -1..1

    // Spherize slightly while preserving crisp anatomical planes
    const rLen = Math.sqrt(nx * nx * 0.72 + ny * ny * 0.62 + nz * nz * 0.76);
    const round = Math.max(0.82, Math.min(1.18, 1.0 / Math.max(0.65, rLen * 0.88)));
    let x = v.x * round;
    let y = v.y * round;
    let z = v.z * round;

    // Narrow jaw & taper chin
    if (ny < -0.15) {
      const jawT = Math.min(1, (-0.15 - ny) / 0.85);
      x *= 1.0 - jawT * 0.34;
      if (nz > 0) z += jawT * 0.012; // subtle forward chin projection
      else z *= 1.0 - jawT * 0.38; // tuck under skull back
    }

    // Cheekbone flare
    if (ny > -0.25 && ny < 0.22 && nz > 0.2) {
      const cheek = Math.exp(-Math.pow((ny - 0.0) * 4.5, 2));
      x *= 1.0 + cheek * 0.09;
      z += cheek * 0.01;
    }

    // Brow ridge & slight forehead slope
    if (ny > 0.25 && ny < 0.62 && nz > 0.35) {
      const brow = Math.exp(-Math.pow((ny - 0.36) * 5.2, 2));
      z += brow * 0.018;
    }
    if (ny > 0.55) {
      z -= (ny - 0.55) * 0.025;
      x *= 1.0 - (ny - 0.55) * 0.16;
    }

    // Subtle nose bridge bump along center front
    if (nz > 0.62 && Math.abs(nx) < 0.26 && ny > -0.34 && ny < 0.28) {
      const noseW = 1.0 - Math.abs(nx) / 0.26;
      const noseH = ny < 0.22 ? Math.sin(((ny + 0.34) / 0.56) * Math.PI) : 0;
      const noseTip = ny < -0.05 ? (0.28 + ny) * 0.08 : 0.018;
      z += noseW * noseH * Math.max(0.012, noseTip);
    }

    // Subtle recessed eye sockets
    if (nz > 0.55 && ny > 0.06 && ny < 0.32 && Math.abs(nx) > 0.2 && Math.abs(nx) < 0.72) {
      z -= 0.012;
    }

    pos.setXYZ(i, x, y, z);

    // Front face (+Z, material group 4) maps directly onto the face photo cell.
    // All other faces use flat matte skinMat so the face photo never bleeds onto sides or back.
    if (nz > 0.85) {
      const fu = THREE.MathUtils.clamp((x / 0.098) * 0.45 + 0.5, 0.05, 0.95);
      const fv = THREE.MathUtils.clamp((y / 0.118) * 0.45 + 0.5, 0.05, 0.95);
      uv.setXY(i, fu, fv);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hair shell mesh covering the crown, temples, and the full back of the skull down to the nape.
 * Open across the front forehead so the face reads cleanly from the front, while from behind
 * the chase camera sees continuous hair down to the neck.
 */
function buildHairShellGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.198, 0.235, 0.218, 6, 8, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x / 0.099;
    const ny = v.y / 0.1175;
    const nz = v.z / 0.109;
    const rLen = Math.sqrt(nx * nx * 0.72 + ny * ny * 0.66 + nz * nz * 0.74);
    const round = Math.max(0.84, Math.min(1.12, 1.0 / Math.max(0.68, rLen * 0.88)));
    let x = v.x * round;
    let y = v.y * round;
    let z = v.z * round;

    // Shift shell so crown sits neatly on top of skull while back wraps all the way down to the nape
    y += 0.008;

    // Keep the front face open (pull lower-front vertices up above the brow & slightly back)
    if (nz > 0.22 && ny < 0.36) {
      const openT = Math.min(1, (0.36 - ny) / 1.36);
      y += openT * 0.125;
      z -= openT * 0.055;
    }

    // Taper sideburns cleanly around the temples
    if (Math.abs(nx) > 0.65 && nz > -0.1 && nz <= 0.22 && ny < -0.15) {
      const sbT = Math.min(1, (-0.15 - ny) / 0.85);
      y += sbT * 0.075;
    }

    // Cover full back of skull downward to the nape and taper gently toward the neck
    if (nz < -0.15 && ny < -0.05) {
      const napeT = Math.min(1, (-0.05 - ny) / 0.95);
      y -= napeT * 0.032; // reach cleanly down to nape
      x *= 1.0 - napeT * 0.24;
      z += napeT * 0.022; // hug occipital curve into neck
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Small flat tapered ear wedge angled gently against the temple (replaces box ear).
 */
function buildEarWedgeGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.016, 0.054, 0.034, 1, 3, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.027; // -1 lobe -> +1 helix top
    const nz = z / 0.017; // -1 rear -> +1 front
    // Taper bottom lobe narrower and curve top helix slightly back
    if (ny < 0) z *= 1.0 + ny * 0.28;
    if (nz < 0) x *= 0.65;
    if (ny > 0.3) x *= 0.82;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Simple rounded mitten wedge (replaces box hand): tapered wrist, cupped palm, rounded fingertip edge.
 */
function buildMittenHandGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.048, 0.102, 0.062, 2, 4, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.051; // -1 fingertips -> +1 wrist
    if (ny > 0.35) {
      const wt = (ny - 0.35) / 0.65;
      x *= 1.0 - wt * 0.24;
      z *= 1.0 - wt * 0.34;
    } else if (ny < -0.25) {
      const ft = (-0.25 - ny) / 0.75;
      x *= 1.0 - ft * 0.32;
      z *= 1.0 - ft * 0.28;
      // Gentle inward finger curl
      x -= ft * 0.008;
    }
    // Slight thumb pad bump along front edge (+Z)
    if (z > 0.018 && ny > -0.2 && ny < 0.45) {
      z += 0.012;
      y -= 0.006;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Trapezoid broad-shouldered human torso (shoulders wider than head, tapered waist, chest/back contour).
 */
function buildTrapezoidTorsoGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.215, 0.16, 0.50, 8, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + 0.25) / 0.5; // 0 waist -> 1 shoulders
    // Broad anatomical shoulders at top, athletic ribcage taper
    const xScale = 1.02 + Math.pow(t, 1.2) * 0.16;
    const zScale = 0.62 + Math.sin(t * Math.PI) * 0.14;
    x *= xScale;
    z *= zScale;
    // Subtle chest forward swell & rounded back
    if (z > 0 && t > 0.38 && t < 0.88) z += 0.024 * Math.sin(((t - 0.38) / 0.5) * Math.PI);
    // Slight slope down toward outer shoulder caps
    let ny = y;
    if (t > 0.85 && Math.abs(x) > 0.16) ny -= 0.028;
    pos.setXYZ(i, x, ny, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPelvisGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.162, 0.155, 0.18, 8, 2);
  geo.scale(1.04, 1.0, 0.68);
  geo.computeVertexNormals();
  return geo;
}

function buildKurtaHemGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.175, 0.215, 0.28, 8, 2);
  geo.scale(1.02, 1.0, 0.7);
  geo.computeVertexNormals();
  return geo;
}

function buildLimbSegmentGeo(topR: number, botR: number, len: number, radial = 7, calfBulge = 0): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, len, radial, 3);
  if (calfBulge !== 0) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + len / 2) / len; // 0 bottom -> 1 top
      const bulge = Math.exp(-Math.pow((t - 0.62) * 3.8, 2)) * calfBulge;
      const z = pos.getZ(i);
      pos.setZ(i, z - (z < 0 ? bulge * 1.1 : -bulge * 0.35));
      pos.setX(i, pos.getX(i) * (1 + bulge * 3.2));
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function buildShoeUpperGeo(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.105, 0.068, 0.235, 2, 2, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    // Taper toe box downward and inward
    if (z > 0.04) {
      const t = (z - 0.04) / 0.078;
      x *= 1.0 - t * 0.26;
      if (y > 0) y -= t * 0.022;
    }
    // Slight heel cup curve
    if (z < -0.05 && y > 0) x *= 0.88;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function getSharedHumanGeos(): SharedHumanGeos {
  if (cachedGeos) return cachedGeos;
  cachedGeos = {
    skull: buildSculptedSkullGeo(),
    hairCap: buildHairShellGeo(),
    ear: buildEarWedgeGeo(),
    neck: new THREE.CylinderGeometry(0.056, 0.068, 0.13, 7),
    torso: buildTrapezoidTorsoGeo(),
    pelvis: buildPelvisGeo(),
    kurtaHem: buildKurtaHemGeo(),
    upperArm: buildLimbSegmentGeo(0.064, 0.050, 0.29, 7, 0.008),
    forearm: buildLimbSegmentGeo(0.049, 0.037, 0.27, 7, 0.005),
    hand: buildMittenHandGeo(),
    thigh: buildLimbSegmentGeo(0.088, 0.066, 0.43, 8, 0.012),
    shin: buildLimbSegmentGeo(0.064, 0.045, 0.39, 7, 0.015),
    shoeUpper: buildShoeUpperGeo(),
    shoeSole: new THREE.BoxGeometry(0.112, 0.024, 0.245),
  };
  return cachedGeos;
}

/**
 * Shared compact seated anatomical human builder for motorcycles & Qingqi rickshaw drivers.
 * Uses ZERO CapsuleGeometry or SphereGeometry.
 */
export function createSeatedRiderMesh(
  shirtColor: string | number,
  pantsColor: string | number,
  hasHelmet = false,
  skinIndex = 1
): THREE.Group {
  const geos = getSharedHumanGeos();
  const atlas = getDefaultCharAtlas();
  const faceTex = getFaceRegionTexture(atlas, (skinIndex % 3) + 1, 0);
  const shirtTex = getFabricRegionTexture(atlas, 0);
  const pantsTex = getFabricRegionTexture(atlas, 2);

  const skinHex = SKIN_COLORS[skinIndex % SKIN_COLORS.length];
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, color: 0xffffff, roughness: 0.66, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72, metalness: 0.02 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTex, color: new THREE.Color(shirtColor), roughness: 0.86, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ map: pantsTex, color: new THREE.Color(pantsColor), roughness: 0.9, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 0.88 });

  const rider = new THREE.Group();

  // Pelvis & torso slightly leaned forward onto handlebars
  const pelvis = new THREE.Mesh(geos.pelvis, pantsMat);
  pelvis.position.set(0, 0.05, 0);
  pelvis.castShadow = true;
  rider.add(pelvis);

  const torso = new THREE.Mesh(geos.torso, shirtMat);
  torso.position.set(0, 0.34, 0.06);
  torso.rotation.x = 0.28;
  torso.castShadow = true;
  rider.add(torso);

  // Neck + sculpted head
  const neck = new THREE.Mesh(geos.neck, skinMat);
  neck.position.set(0, 0.60, 0.13);
  neck.rotation.x = 0.22;
  const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(geos.skull, headMats);
  head.position.set(0, 0.72, 0.16);
  head.rotation.x = 0.06;
  head.castShadow = true;
  const hair = new THREE.Mesh(geos.hairCap, hairMat);
  hair.position.set(0, 0.728, 0.148);
  rider.add(neck, head, hair);

  if (hasHelmet) {
    const shell = new THREE.Mesh(geos.hairCap, SHARED_HELMET_MAT);
    shell.scale.set(1.16, 1.32, 1.18);
    shell.position.set(0, 0.73, 0.16);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.06), SHARED_VISOR_MAT);
    visor.position.set(0, 0.72, 0.27);
    rider.add(shell, visor);
  }

  // Arms reaching forward to handlebars
  [-1, 1].forEach((side) => {
    const armGrp = new THREE.Group();
    armGrp.position.set(side * 0.22, 0.50, 0.10);
    armGrp.rotation.x = -0.96;
    armGrp.rotation.z = side * -0.14;
    const upper = new THREE.Mesh(geos.upperArm, shirtMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    const fore = new THREE.Mesh(geos.forearm, skinMat);
    fore.position.set(0, -0.36, 0.06);
    fore.rotation.x = -0.45;
    fore.castShadow = true;
    const hand = new THREE.Mesh(geos.hand, skinMat);
    hand.position.set(0, -0.50, 0.12);
    armGrp.add(upper, fore, hand);
    rider.add(armGrp);

    // Bent seated legs
    const legGrp = new THREE.Group();
    legGrp.position.set(side * 0.12, 0.04, 0.03);
    const thigh = new THREE.Mesh(geos.thigh, pantsMat);
    thigh.position.set(0, -0.02, 0.20);
    thigh.rotation.x = Math.PI * 0.44;
    thigh.castShadow = true;
    const shin = new THREE.Mesh(geos.shin, pantsMat);
    shin.position.set(0, -0.26, 0.34);
    shin.rotation.x = -0.14;
    shin.castShadow = true;
    const shoe = new THREE.Mesh(geos.shoeUpper, SHOE_MAT);
    shoe.position.set(0, -0.44, 0.38);
    legGrp.add(thigh, shin, shoe);
    rider.add(legGrp);
  });

  return rider;
}

export function createCharacter(
  opts: {
    shirtColor: string;
    pantsColor: string;
    skinIndex?: number;
    hasCap?: boolean;
    capColor?: string;
    hasWaistcoat?: boolean;
    hasDupatta?: boolean;
    hasBackpack?: boolean;
    hasApron?: boolean;
    isPolice?: boolean;
    scale?: number;
    shadowTex?: THREE.CanvasTexture;
    charAtlas?: THREE.Texture;
  }
): CharacterHandle {
  const geos = getSharedHumanGeos();
  const atlas = opts.charAtlas ?? getDefaultCharAtlas();
  const skinIdx = opts.skinIndex ?? 0;

  // Choose realistic South Asian face cell from karachi_char_atlas.jpg
  // Female characters (hasDupatta) pick female cells; men pick male cells
  const isFemale = Boolean(opts.hasDupatta);
  const faceCol = isFemale ? [0, 1, 2, 3][skinIdx % 4] : [1, 2, 3, 0][skinIdx % 4];
  const faceRow = isFemale ? (faceCol === 0 ? 0 : 1) : (faceCol === 0 ? 1 : 0);
  const faceTex = getFaceRegionTexture(atlas, faceCol, faceRow);

  // Pick realistic fabric texture swatch
  const shirtSwatch = opts.isPolice ? 1 : isFemale ? 3 : 0;
  const pantsSwatch = opts.isPolice ? 1 : skinIdx % 2 === 0 ? 0 : 2;
  const shirtTex = getFabricRegionTexture(atlas, shirtSwatch);
  const pantsTex = getFabricRegionTexture(atlas, pantsSwatch);

  const group = new THREE.Group();
  const body = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  body.scale.setScalar(scale);
  group.add(body);

  // Subtle soft contact shadow backup underneath feet (real sun shadows do the heavy lifting)
  if (opts.shadowTex) {
    let shMat = cachedShadowMatMap.get(opts.shadowTex.uuid);
    if (!shMat) {
      shMat = new THREE.MeshBasicMaterial({ map: opts.shadowTex, transparent: true, depthWrite: false, opacity: 0.34 });
      cachedShadowMatMap.set(opts.shadowTex.uuid, shMat);
    }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.76 * scale, 0.76 * scale), shMat);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.018;
    group.add(sh);
  }

  const isPolice = Boolean(opts.isPolice);
  const faceMat = getOrCreateCharMat(
    `face:${atlas.uuid}:${faceCol}:${faceRow}`,
    () =>
      new THREE.MeshStandardMaterial({
        map: faceTex,
        color: 0xffffff,
        roughness: 0.64,
        metalness: 0.02,
      })
  );
  const skinMat = getOrCreateCharMat(
    `skin:${skinIdx % SKIN_COLORS.length}`,
    () =>
      new THREE.MeshStandardMaterial({
        color: SKIN_COLORS[skinIdx % SKIN_COLORS.length],
        roughness: 0.68,
        metalness: 0.02,
      })
  );
  const shirtMat = getOrCreateCharMat(
    `shirt:${atlas.uuid}:${skinIdx}:${opts.shirtColor}:${isPolice}:${isFemale}`,
    () =>
      new THREE.MeshStandardMaterial({
        map: shirtTex,
        color: isPolice ? new THREE.Color('#9a9276') : new THREE.Color(opts.shirtColor).lerp(new THREE.Color('#999286'), 0.14),
        roughness: 0.88,
        metalness: 0.02,
      })
  );
  const pantsMat = getOrCreateCharMat(
    `pants:${atlas.uuid}:${skinIdx % 2}:${opts.pantsColor}:${isPolice}`,
    () =>
      new THREE.MeshStandardMaterial({
        map: pantsTex,
        color: isPolice ? new THREE.Color('#4a4a3f') : new THREE.Color(opts.pantsColor).lerp(new THREE.Color('#706c64'), 0.1),
        roughness: 0.9,
        metalness: 0.02,
      })
  );
  const hairMat = getOrCreateCharMat(
    `hair:${skinIdx % 5 === 4}`,
    () =>
      new THREE.MeshStandardMaterial({
        color: skinIdx % 5 === 4 ? 0x2d2926 : 0x161210,
        roughness: 0.86,
        metalness: 0.04,
      })
  );

  // 1) Broad-shouldered trapezoid torso & pelvis (total height ~1.78 m)
  const pelvis = new THREE.Mesh(geos.pelvis, pantsMat);
  pelvis.position.y = 0.88;
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  body.add(pelvis);

  const torso = new THREE.Mesh(geos.torso, shirtMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Subtle kurta / shirt hem skirt over hips (for authentic shalwar kameez silhouette)
  if (!opts.isPolice) {
    const hem = new THREE.Mesh(geos.kurtaHem, shirtMat);
    hem.position.y = 0.82;
    hem.castShadow = true;
    hem.receiveShadow = true;
    body.add(hem);
  }

  // Optional waistcoat (waskat)
  if (opts.hasWaistcoat) {
    const vestMat = getOrCreateCharMat(
      `vest:${atlas.uuid}:${shirtSwatch}`,
      () =>
        new THREE.MeshStandardMaterial({
          map: shirtTex,
          color: 0x25282c,
          roughness: 0.82,
          metalness: 0.04,
        })
    );
    const vest = new THREE.Mesh(geos.torso, vestMat);
    vest.scale.set(1.03, 0.88, 1.04);
    vest.position.y = 1.16;
    vest.castShadow = true;
    body.add(vest);
  }

  // Optional draped dupatta / shawl (textured fabric!)
  if (opts.hasDupatta) {
    const shawlColor = opts.capColor ?? '#a43e34';
    const shawlMat = getOrCreateCharMat(
      `shawl:${atlas.uuid}:${shawlColor}`,
      () =>
        new THREE.MeshStandardMaterial({
          map: getFabricRegionTexture(atlas, 3),
          color: new THREE.Color(shawlColor),
          roughness: 0.86,
        })
    );
    const shoulderWrap = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.09, 0.28), shawlMat);
    shoulderWrap.position.set(0, 1.40, 0.0);
    shoulderWrap.castShadow = true;
    const drapeL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.055), shawlMat);
    drapeL.position.set(-0.19, 1.10, -0.14);
    drapeL.rotation.z = -0.05;
    const drapeR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.48, 0.055), shawlMat);
    drapeR.position.set(0.18, 1.13, 0.12);
    drapeR.rotation.z = 0.08;
    body.add(shoulderWrap, drapeL, drapeR);
  }

  // Optional backpack
  if (opts.hasBackpack) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.39, 0.15), SHARED_PACK_MAT);
    pack.position.set(0, 1.21, -0.18);
    pack.castShadow = true;
    body.add(pack);
  }

  // Optional chaiwala / shop vendor apron
  if (opts.hasApron) {
    const apronMat = getOrCreateCharMat(
      `apron:${atlas.uuid}:${shirtSwatch}`,
      () => new THREE.MeshStandardMaterial({ map: shirtTex, color: 0xd9d2c2, roughness: 0.9 })
    );
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, 0.04), apronMat);
    apron.position.set(0, 0.98, 0.145);
    body.add(apron);
  }

  // Optional Karachi Police leather duty belt, brass buckle, shoulder epaulettes & badge
  if (opts.isPolice) {
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.055, 8), SHARED_BELT_MAT);
    belt.scale.set(1.06, 1, 0.72);
    belt.position.y = 0.95;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.025), SHARED_BUCKLE_MAT);
    buckle.position.set(0, 0.95, 0.125);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.02), SHARED_BADGE_MAT);
    badge.position.set(-0.095, 1.28, 0.135);
    const epL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.05), SHARED_BELT_MAT);
    epL.position.set(-0.19, 1.425, 0);
    const epR = epL.clone();
    epR.position.x = 0.19;
    body.add(belt, buckle, badge, epL, epR);
  }

  // 2) Tapered Neck + Sculpted Skull + Ears + Hair Shell
  const neck = new THREE.Mesh(geos.neck, skinMat);
  neck.position.set(0, 1.48, 0.0);
  neck.castShadow = true;

  // Material group 4 (+Z) gets the face photo; sides, back, top, and bottom stay flat matte skin
  const headMats = [skinMat, skinMat, skinMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(geos.skull, headMats);
  head.position.set(0, 1.655, 0.015);
  head.castShadow = true;
  head.receiveShadow = true;

  const earL = new THREE.Mesh(geos.ear, skinMat);
  earL.position.set(-0.094, 1.648, -0.002);
  earL.rotation.y = 0.18;
  const earR = earL.clone();
  earR.position.x = 0.094;
  earR.rotation.y = -0.18;

  const hair = new THREE.Mesh(geos.hairCap, hairMat);
  hair.position.set(0, 1.662, 0.002);
  hair.castShadow = true;

  body.add(neck, head, earL, earR, hair);

  // Peaked police cap or casual Karachi cap / Sindhi topi
  if (opts.hasCap) {
    const capHex = opts.capColor ?? (opts.isPolice ? '#1e2733' : '#2c3d2d');
    const capMat = getOrCreateCharMat(
      `cap:${capHex}`,
      () => new THREE.MeshStandardMaterial({ color: capHex, roughness: 0.72, metalness: 0.05 })
    );
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.098, 0.055, 8), capMat);
    band.position.set(0, 1.755, 0.008);
    band.scale.set(1.02, 1, 1.12);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.105, 0.045, 8), capMat);
    crown.position.set(0, 1.795, 0.006);
    crown.scale.set(1.02, 1, 1.16);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.018, 0.115), SHARED_BRIM_MAT);
    brim.position.set(0, 1.732, 0.105);
    brim.rotation.x = 0.14;
    body.add(band, crown, brim);
  }

  // 3) Articulated Left Arm (shoulder -> upper arm -> forearm -> sculpted hand)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.255, 1.385, 0);
  const laUpper = new THREE.Mesh(geos.upperArm, shirtMat);
  laUpper.position.y = -0.145;
  laUpper.castShadow = true;
  const laFore = new THREE.Mesh(geos.forearm, opts.isPolice ? shirtMat : skinMat);
  laFore.position.set(0, -0.39, 0.018);
  laFore.rotation.x = -0.14;
  laFore.castShadow = true;
  const laHand = new THREE.Mesh(geos.hand, skinMat);
  laHand.position.set(0, -0.54, 0.036);
  laHand.castShadow = true;
  leftArm.add(laUpper, laFore, laHand);
  body.add(leftArm);

  // 4) Articulated Right Arm + Mounted Pistol
  const rightArm = new THREE.Group();
  rightArm.position.set(0.255, 1.385, 0);
  const raUpper = laUpper.clone();
  const raFore = laFore.clone();
  const raHand = laHand.clone();
  rightArm.add(raUpper, raFore, raHand);

  // Detailed low-poly handgun mounted straight in right hand.
  // Rotated +90° around X so when rightArm raises -90° to aim (+Z forward), the barrel points straight ahead (+Z).
  const pistolGroup = new THREE.Group();
  pistolGroup.position.set(0, -0.56, 0.045);
  pistolGroup.rotation.x = Math.PI / 2;
  pistolGroup.visible = false;
  const gunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.125, 0.064), GUN_MAT);
  gunGrip.position.set(0, -0.02, -0.015);
  gunGrip.rotation.x = 0.22;
  const gunSlide = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.24), GUN_MAT);
  gunSlide.position.set(0, 0.058, 0.075);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.075, 8), BARREL_MAT);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.058, 0.21);
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.058, 0.25);
  pistolGroup.add(gunGrip, gunSlide, gunBarrel, muzzleAnchor);
  rightArm.add(pistolGroup);
  body.add(rightArm);

  // 5) Articulated Legs (thigh -> shin with calf contour -> sculpted shoe flat on y = 0)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.102, 0.84, 0);
  const llThigh = new THREE.Mesh(geos.thigh, pantsMat);
  llThigh.position.y = -0.215;
  llThigh.castShadow = true;
  llThigh.receiveShadow = true;
  const llShin = new THREE.Mesh(geos.shin, pantsMat);
  llShin.position.y = -0.585;
  llShin.castShadow = true;
  llShin.receiveShadow = true;
  const lShoe = new THREE.Mesh(geos.shoeUpper, SHOE_MAT);
  lShoe.position.set(0, -0.785, 0.055);
  lShoe.castShadow = true;
  const lSole = new THREE.Mesh(geos.shoeSole, SOLE_MAT);
  lSole.position.set(0, -0.828, 0.055);
  leftLeg.add(llThigh, llShin, lShoe, lSole);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.102, 0.84, 0);
  rightLeg.add(llThigh.clone(), llShin.clone(), lShoe.clone(), lSole.clone());
  body.add(rightLeg);

  let phase = skinIdx * 1.37;
  let activePose: CharacterPose = 'none';
  let activePoseProgress = 0;

  return {
    group,
    body,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    setWeaponVisible: (visible: boolean) => {
      pistolGroup.visible = visible;
    },
    setPose: (pose: CharacterPose, poseProgress = 0.5) => {
      activePose = pose;
      activePoseProgress = poseProgress;
    },
    getMuzzleWorldPos: (out: THREE.Vector3) => {
      group.updateMatrixWorld(true);
      return muzzleAnchor.getWorldPosition(out);
    },
    updateAnimation: (speed: number, dt: number, isGrounded: boolean, time: number) => {
      if (activePose === 'knockdown') {
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -Math.PI * 0.47, 12, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.24, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.45, 10, dt);
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.15, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.1, 10, dt);
        return;
      }
      if (activePose === 'recover') {
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.18, 8, dt);
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.08, 8, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.7, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.7, 10, dt);
        return;
      }
      body.rotation.x = THREE.MathUtils.damp(
        body.rotation.x,
        activePose === 'hit' ? -0.32 : activePose === 'dodge' ? 0.25 : speed > 4.2 ? 0.08 : 0,
        14,
        dt
      );

      if (activePose === 'punch1') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        rightArm.rotation.x = -1.55 * thrust - 0.35;
        rightArm.rotation.y = -0.25 * thrust;
        leftArm.rotation.x = -0.95;
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.42 * thrust, 18, dt);
        return;
      }
      if (activePose === 'punch2') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        leftArm.rotation.x = -1.62 * thrust - 0.3;
        leftArm.rotation.y = 0.28 * thrust;
        rightArm.rotation.x = -0.95;
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, -0.45 * thrust, 18, dt);
        return;
      }
      if (activePose === 'kick') {
        const thrust = Math.sin(activePoseProgress * Math.PI);
        rightLeg.rotation.x = -1.48 * thrust;
        leftLeg.rotation.x = 0.18 * thrust;
        leftArm.rotation.x = -0.9;
        rightArm.rotation.x = 0.45 * thrust;
        body.rotation.x = -0.18 * thrust;
        return;
      }
      if (activePose === 'hit') {
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 16, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.5, 16, dt);
        return;
      }

      body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 14, dt);
      rightArm.rotation.y = THREE.MathUtils.damp(rightArm.rotation.y, 0, 14, dt);
      leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0, 14, dt);

      if (!isGrounded) {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.45, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.35, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.8, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.6, 10, dt);
        return;
      }
      if (speed > 0.35) {
        const freq = 5.4 + speed * 0.92;
        phase += dt * freq;
        const swing = Math.min(0.84, 0.22 + speed * 0.082);
        leftLeg.rotation.x = Math.sin(phase) * swing;
        rightLeg.rotation.x = -Math.sin(phase) * swing;
        if (activePose === 'aim' || activePose === 'shoot') {
          rightArm.rotation.x = activePose === 'shoot' ? -1.74 : -Math.PI * 0.5;
          leftArm.rotation.x = activePose === 'shoot' ? -1.38 : -1.28;
          leftArm.rotation.y = 0.36;
        } else if (activePose === 'ready') {
          rightArm.rotation.x = -0.68;
          leftArm.rotation.x = -Math.sin(phase) * swing * 0.55;
        } else if (activePose === 'reload') {
          rightArm.rotation.x = -0.92;
          leftArm.rotation.x = -0.82 + Math.sin(time * 9.0) * 0.16;
        } else if (activePose === 'block') {
          leftArm.rotation.x = -1.45;
          rightArm.rotation.x = -1.45;
        } else {
          leftArm.rotation.x = -Math.sin(phase) * swing * 0.82;
          rightArm.rotation.x = Math.sin(phase) * swing * 0.82;
        }
        // Subtle San Andreas hip bob + shoulder roll
        body.position.y = Math.abs(Math.cos(phase)) * Math.min(0.068, speed * 0.009);
        body.rotation.z = Math.sin(phase) * Math.min(0.045, speed * 0.007);
      } else {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 12, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 12, dt);
        if (activePose === 'aim' || activePose === 'shoot') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, activePose === 'shoot' ? -1.74 : -Math.PI * 0.5, 22, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, activePose === 'shoot' ? -1.38 : -1.30, 18, dt);
          leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0.36, 16, dt);
        } else if (activePose === 'ready') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.62, 12, dt);
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, Math.sin(time * 2 + phase) * 0.04, 8, dt);
        } else if (activePose === 'reload') {
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.92, 16, dt);
          leftArm.rotation.x = -0.82 + Math.sin(time * 9.0) * 0.16;
        } else if (activePose === 'block') {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.55, 18, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -1.55, 18, dt);
        } else if (activePose === 'talk') {
          leftArm.rotation.x = -0.35 + Math.sin(time * 5.2 + phase) * 0.25;
          rightArm.rotation.x = -0.45 + Math.cos(time * 4.4 + phase) * 0.28;
        } else {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, Math.sin(time * 2 + phase) * 0.04, 8, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -Math.sin(time * 2 + phase) * 0.04, 8, dt);
        }
        body.position.y = Math.sin(time * 2.1 + phase) * 0.012;
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 10, dt);
      }
    },
  };
}
