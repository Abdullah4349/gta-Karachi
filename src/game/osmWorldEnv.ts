/**
 * Lightweight OpenStreetMap Karachi Environment Shell.
 *
 * Replaces the legacy fixed rectangular grid cityBuilder with:
 *   - Real-coordinate Empress Market (Saddar origin)
 *   - Real-coordinate Mazar-e-Quaid marble mausoleum & ceremonial terraces
 *   - Real-coordinate 3-phase traffic signals at major Karachi intersections
 *   - Curved Arabian Sea beach apron & continuous animated ocean plane
 */

import * as THREE from 'three';
import { buildDetailedEmpressMarket } from './empressArchitecture';
import {
  ARABIAN_SEA_COASTLINE_LOCAL,
  getCoastlineZ,
  KARACHI_COASTAL_WATER_LOCAL,
  WORLD_GEO_SCALE,
  wgs84ToLocal,
} from './geoCoords';
import {
  getFlyoverPierPositions,
  isPointInFlyoverFootprint,
  isPointInRoundaboutArea,
  ALL_KARACHI_BRIDGES,
  KARACHI_ROUNDABOUTS,
  KarachiFlyoverDef,
  KarachiRoundaboutDef,
} from './karachiStructures';
import { SIGNAL_INTERSECTIONS_OSM } from './osmRoadData';
import { ProceduralTexturePack } from './textures';
import { CityCollider } from './types';

export interface TrafficSignalHandle {
  x: number;
  z: number;
  axis: 'ns' | 'ew';
  redMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

export interface BuiltCity {
  root: THREE.Group;
  colliders: CityCollider[];
  streetLampMats: THREE.MeshStandardMaterial[];
  emissiveFacadeMats: THREE.MeshStandardMaterial[];
  signEmissiveMats: THREE.MeshStandardMaterial[];
  glowSprites: THREE.Sprite[];
  signals: TrafficSignalHandle[];
  oceanMesh: THREE.Mesh;
  roadMat: THREE.MeshStandardMaterial;
  roadMats: THREE.MeshStandardMaterial[];
  updateOcean: (time: number) => void;
  setNightFactor: (factor: number) => void;
  setRainWetness: (rainFactor: number) => void;
  applyPhotographicTextures: (maps: {
    asphalt?: THREE.Texture | null;
    empressStone?: THREE.Texture | null;
    colonialPlaster?: THREE.Texture | null;
    metalShutter?: THREE.Texture | null;
    sidewalk?: THREE.Texture | null;
    concrete?: THREE.Texture | null;
  }) => void;
  replaceLandmarkWithGltf: (landmark: 'empress' | 'mazar', sceneObj: THREE.Object3D) => void;
  dispose: () => void;
}

function addCollider(
  list: CityCollider[],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  tag?: string,
  rotationY = 0
): void {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const cosR = Math.abs(Math.cos(rotationY));
  const sinR = Math.abs(Math.sin(rotationY));
  const hx = hw * cosR + hd * sinR;
  const hz = hw * sinR + hd * cosR;
  list.push({
    minX: x - hx,
    maxX: x + hx,
    minZ: z - hz,
    maxZ: z + hz,
    cx: x,
    cz: z,
    halfW: hw,
    halfD: hd,
    rotationY,
    height: h,
    isSolid: true,
    tag,
  });
}

function addCircleCollider(
  list: CityCollider[],
  x: number,
  z: number,
  radius: number,
  h: number,
  tag?: string
): void {
  list.push({
    minX: x - radius,
    maxX: x + radius,
    minZ: z - radius,
    maxZ: z + radius,
    cx: x,
    cz: z,
    radius,
    height: h,
    isSolid: true,
    tag,
  });
}

function buildMazarEQuaidLandmark(): THREE.Group {
  const g = new THREE.Group();
  const marble = new THREE.MeshStandardMaterial({
    color: 0xf4f1ea,
    roughness: 0.34,
    metalness: 0.06,
  });
  const marbleTrim = new THREE.MeshStandardMaterial({
    color: 0xd9d2c4,
    roughness: 0.48,
    metalness: 0.08,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0e6d82,
    roughness: 0.14,
    metalness: 0.45,
  });
  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x36643a,
    roughness: 0.92,
  });

  // Grand surrounding green terrace
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(62, 0.3, 62), lawnMat);
  lawn.position.y = 0.15;
  lawn.receiveShadow = true;
  g.add(lawn);

  // Two stepped ceremonial plinths
  const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(36, 1.8, 36), marbleTrim);
  plinth1.position.y = 1.05;
  plinth1.receiveShadow = true;
  g.add(plinth1);

  const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 24), marble);
  plinth2.position.y = 2.6;
  plinth2.receiveShadow = true;
  g.add(plinth2);

  // Iconic square mausoleum chamber
  const chamber = new THREE.Mesh(new THREE.BoxGeometry(16, 12.5, 16), marble);
  chamber.position.y = 9.5;
  chamber.castShadow = true;
  chamber.receiveShadow = true;
  g.add(chamber);

  // Four recessed dark archways (composite silhouette!)
  const archMat = new THREE.MeshStandardMaterial({ color: 0x1e252c, roughness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(5.2, 7.6, 0.7), archMat);
    const angle = (i * Math.PI) / 2;
    a.position.set(Math.sin(angle) * 8.0, 7.2, Math.cos(angle) * 8.0);
    a.rotation.y = angle;
    g.add(a);
  }

  // Iconic curved marble dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(7.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54), marble);
  dome.position.y = 15.6;
  dome.castShadow = true;
  g.add(dome);

  // Brass finial spire
  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.35, 3.6, 8),
    new THREE.MeshStandardMaterial({ color: 0xf5b31a, metalness: 0.85, roughness: 0.22 })
  );
  spire.position.y = 23.6;
  g.add(spire);

  // Ceremonial reflection pool facing south
  const pool = new THREE.Mesh(new THREE.BoxGeometry(8, 0.25, 20), waterMat);
  pool.position.set(0, 0.35, 24);
  g.add(pool);

  return g;
}

function buildTeenTalwarLandmark(): THREE.Group {
  const g = new THREE.Group();
  const marble = new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.32, metalness: 0.08 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3b4d3f, roughness: 0.72 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.4, 0.75, 24), trim);
  base.position.y = 0.38;
  base.receiveShadow = true;
  g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7.0, 0.32, 6, 28), marble);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.72;
  g.add(ring);

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const pivot = new THREE.Group();
    pivot.rotation.y = ang;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.05, 16.0, 2.05), marble);
    blade.position.set(0, 8.3, 3.4);
    blade.rotation.x = -0.21;
    blade.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.15, 4.0, 4), marble);
    tip.position.set(0, 17.6, 1.4);
    tip.rotation.x = -0.27;
    pivot.add(blade, tip);
    g.add(pivot);
  }
  return g;
}

function buildDoTalwarLandmark(): THREE.Group {
  const g = new THREE.Group();
  const marble = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.34, metalness: 0.1 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.35, metalness: 0.7 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 1.1, 20), marble);
  plinth.position.y = 0.55;
  plinth.receiveShadow = true;
  g.add(plinth);

  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.85, 13.0, 1.75), marble);
    blade.position.set(side * 1.9, 6.8, 0);
    blade.rotation.z = side * 0.24;
    blade.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.2, 4), gold);
    tip.position.set(side * 0.3, 14.3, 0);
    tip.rotation.z = side * 0.28;
    g.add(blade, tip);
  }
  return g;
}

function buildSubmarineChowkMonument(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.25 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });

  const cradle1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.1), baseMat);
  cradle1.position.set(0, 0.8, -2.5);
  const cradle2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 1.1), baseMat);
  cradle2.position.set(0, 0.8, 2.5);
  g.add(cradle1, cradle2);

  // Cylindrical submarine hull + rounded nose/tail caps
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 8.6, 16), hullMat);
  hull.rotation.x = Math.PI / 2;
  hull.position.y = 2.4;
  hull.castShadow = true;
  const bow = new THREE.Mesh(new THREE.SphereGeometry(1.35, 14, 12), hullMat);
  bow.scale.set(1, 1, 1.45);
  bow.position.set(0, 2.4, 4.3);
  const stern = new THREE.Mesh(new THREE.ConeGeometry(1.32, 2.6, 14), hullMat);
  stern.rotation.x = -Math.PI / 2;
  stern.position.set(0, 2.4, -5.5);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.24, 8.4), accentMat);
  stripe.position.y = 2.0;

  // Conning tower (sail) + periscope
  const sail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.2, 2.5), hullMat);
  sail.position.set(0, 4.2, 0.6);
  sail.castShadow = true;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 6), baseMat);
  mast.position.set(0, 5.8, 0.8);
  g.add(hull, bow, stern, stripe, sail, mast);
  return g;
}

function buildCharMinarLandmark(): THREE.Group {
  const g = new THREE.Group();
  const cream = new THREE.MeshStandardMaterial({ color: 0xefe3cb, roughness: 0.72 });
  const green = new THREE.MeshStandardMaterial({ color: 0x155e43, roughness: 0.48, metalness: 0.15 });
  const darkArch = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.8 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 7.2), cream);
  plinth.position.y = 0.55;
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.4, 5.6), cream);
  body.position.y = 3.2;
  body.castShadow = true;
  const topDome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), green);
  topDome.position.y = 5.4;
  g.add(plinth, body, topDome);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.0, 0.35), darkArch);
    arch.position.set(Math.sin(a) * 2.75, 2.5, Math.cos(a) * 2.75);
    arch.rotation.y = a;
    g.add(arch);
  }
  for (const sx of [-2.6, 2.6]) {
    for (const sz of [-2.6, 2.6]) {
      const minar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.54, 9.2, 10), cream);
      minar.position.set(sx, 4.8, sz);
      minar.castShadow = true;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), green);
      cap.position.set(sx, 9.5, sz);
      g.add(minar, cap);
    }
  }
  return g;
}

function buildFiveStarMonument(): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xe5dfd3, roughness: 0.62 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe6a825, roughness: 0.32, metalness: 0.68 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.4, 0.9, 10), stone);
  base.position.y = 0.45;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 7.5, 5), stone);
  col.position.y = 4.4;
  col.castShadow = true;
  const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(2.0, 0), gold);
  starCore.position.y = 9.4;
  starCore.scale.set(1.2, 1.2, 0.45);
  starCore.castShadow = true;
  g.add(base, col, starCore);
  return g;
}

function buildPillarMonument(): THREE.Group {
  const g = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: 0x165e44, roughness: 0.55 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xece6d8, roughness: 0.68 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.0, 0.9, 16), stone);
  base.position.y = 0.45;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.2, 8.2, 8), green);
  shaft.position.y = 4.9;
  shaft.castShadow = true;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.8, 8), stone);
  tip.position.y = 9.8;
  g.add(base, shaft, tip);
  return g;
}

function buildGardenMonument(): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.78 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x624934, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7a34, roughness: 0.76 });
  const planter = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 0.7, 14), stone);
  planter.position.y = 0.35;
  g.add(planter);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const tx = Math.cos(a) * 1.45;
    const tz = Math.sin(a) * 1.45;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 5.4 + (i % 2) * 0.9, 6), trunkMat);
    trunk.position.set(tx, 3.0, tz);
    trunk.castShadow = true;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.0, 7), leafMat);
    crown.position.set(tx, 6.0 + (i % 2) * 0.9, tz);
    g.add(trunk, crown);
  }
  return g;
}

function buildMerewetherTowerLandmark(): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xd9bf9a, roughness: 0.82, metalness: 0.05 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xa68964, roughness: 0.78 });
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffc66d,
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.2, 8.6), trim);
  plinth.position.y = 1.1;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(6.2, 14.5, 6.2), stone);
  shaft.position.y = 9.4;
  shaft.castShadow = true;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.1, 7.6), trim);
  cornice.position.y = 16.9;
  const clockBox = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.4, 5.6), stone);
  clockBox.position.y = 19.6;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 9.2, 4), trim);
  spire.position.y = 26.2;
  spire.rotation.y = Math.PI * 0.25;
  g.add(plinth, shaft, cornice, clockBox, spire);

  for (let i = 0; i < 4; i++) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(1.45, 16), faceMat);
    const a = (i * Math.PI) / 2;
    dial.position.set(Math.sin(a) * 2.86, 19.7, Math.cos(a) * 2.86);
    dial.rotation.y = a;
    g.add(dial);
  }
  return g;
}

function buildNumaishFountain(): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xe2dbce, roughness: 0.65 });
  const water = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.3, roughness: 0.16, metalness: 0.5 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6.6, 0.55, 8, 28), stone);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.55;
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.3, 0.5, 24), water);
  basin.position.y = 0.35;
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 3.8, 12), stone);
  pedestal.position.y = 2.0;
  const jet = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.8, 10), water);
  jet.position.y = 5.1;
  g.add(rim, basin, pedestal, jet);
  return g;
}

function buildPortGantryCrane(): THREE.Group {
  const g = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd99118, roughness: 0.5, metalness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.55 });
  const legGeo = new THREE.BoxGeometry(1.2, 24, 1.2);
  for (const lx of [-5, 5]) {
    for (const lz of [-4, 4]) {
      const leg = new THREE.Mesh(legGeo, yellow);
      leg.position.set(lx, 12, lz);
      leg.castShadow = true;
      g.add(leg);
    }
  }
  const cross = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.2, 9.5), yellow);
  cross.position.y = 22;
  const boom = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 34), yellow);
  boom.position.set(0, 24.5, 9);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.6, 4.4), dark);
  cab.position.set(0, 20.5, 2.2);
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.6), dark);
  trolley.position.set(0, 22.8, 14);
  g.add(cross, boom, cab, trolley);
  return g;
}

function buildSeaViewPromenade(): THREE.Group {
  const g = new THREE.Group();
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xc8bfa9, roughness: 0.88 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65, metalness: 0.35 });
  const kioskRoof = new THREE.MeshStandardMaterial({ color: 0x155d47, roughness: 0.6 });
  const kioskBody = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.78 });
  const palmTrunk = new THREE.MeshStandardMaterial({ color: 0x614833, roughness: 0.94 });
  const palmLeaf = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.78 });

  const walk = new THREE.Mesh(new THREE.BoxGeometry(320, 0.24, 9.5), tileMat);
  walk.position.y = 0.12;
  walk.receiveShadow = true;
  g.add(walk);

  for (let x = -148; x <= 148; x += 18) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.52, 0.8), benchMat);
    bench.position.set(x, 0.5, 2.2);
    g.add(bench);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 9.2, 6), palmTrunk);
    trunk.position.set(x + 7, 4.6, -2.5);
    const frond = new THREE.Mesh(new THREE.ConeGeometry(3.2, 2.8, 7), palmLeaf);
    frond.position.set(x + 7, 9.4, -2.5);
    g.add(trunk, frond);

    if (Math.abs(x) % 54 === 4) {
      const kBody = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.1, 3.8), kioskBody);
      kBody.position.set(x - 6, 1.7, -1.6);
      const kRoof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.45, 4.6), kioskRoof);
      kRoof.position.set(x - 6, 3.4, -1.6);
      g.add(kBody, kRoof);
    }
  }
  return g;
}

export function buildOsmKarachiEnvironment(textures: ProceduralTexturePack): BuiltCity {
  const root = new THREE.Group();
  root.name = 'osm_karachi_environment';
  const colliders: CityCollider[] = [];
  const streetLampMats: THREE.MeshStandardMaterial[] = [];
  const emissiveFacadeMats: THREE.MeshStandardMaterial[] = [];
  const signEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const glowSprites: THREE.Sprite[] = [];
  const signals: TrafficSignalHandle[] = [];

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.asphaltRough,
    color: 0xc2c0ba,
    roughness: 0.92,
    metalness: 0.08,
    envMapIntensity: 1.25,
  });

  // 1. Empress Market at its real WGS84 origin (offset slightly off Preedy St so road stays clear)
  const empressGeo = wgs84ToLocal(24.8619, 67.0294, WORLD_GEO_SCALE);
  const empressRes = buildDetailedEmpressMarket(textures, empressGeo.x, empressGeo.z);
  let empressGroup: THREE.Object3D = empressRes.group;
  empressGroup.scale.setScalar(0.68);
  empressRes.emissiveMats.forEach((m) => emissiveFacadeMats.push(m));
  root.add(empressGroup);
  addCollider(colliders, empressGeo.x, empressGeo.z, 26, 20, 26, 'empress_market');

  // 2. Mazar-e-Quaid mausoleum at its real WGS84 landmark coordinates
  const mazarGeo = wgs84ToLocal(24.8754, 67.0409, WORLD_GEO_SCALE);
  let mazarGroup: THREE.Object3D = buildMazarEQuaidLandmark();
  mazarGroup.position.set(mazarGeo.x, 0, mazarGeo.z);
  root.add(mazarGroup);
  addCollider(colliders, mazarGeo.x, mazarGeo.z, 18, 18, 22, 'mazar_e_quaid');

  // 2b. All 17 Greater Karachi Roundabouts (Chowrangis) with circular driving rings, curbs & monuments
  const rbCurbMat = new THREE.MeshStandardMaterial({ color: 0xd6d1c6, roughness: 0.78 });
  const rbLawnMat = new THREE.MeshStandardMaterial({ color: 0x35693d, roughness: 0.9 });
  const rbStripeMat = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.72 });

  const buildMonument = (rb: KarachiRoundaboutDef): THREE.Group => {
    switch (rb.monumentType) {
      case 'talwar3':
        return buildTeenTalwarLandmark();
      case 'talwar2':
        return buildDoTalwarLandmark();
      case 'submarine':
        return buildSubmarineChowkMonument();
      case 'charminar':
        return buildCharMinarLandmark();
      case 'clock':
        return buildMerewetherTowerLandmark();
      case 'star5':
        return buildFiveStarMonument();
      case 'fountain': {
        const ftn = buildNumaishFountain();
        const s = Math.min(1, (rb.innerRadius - 0.6) / 6.8);
        ftn.scale.setScalar(s);
        return ftn;
      }
      case 'pillar':
        return buildPillarMonument();
      case 'garden':
      default:
        return buildGardenMonument();
    }
  };

  for (const rb of KARACHI_ROUNDABOUTS) {
    const rbGroup = new THREE.Group();
    rbGroup.name = rb.id;
    rbGroup.position.set(rb.x, 0, rb.z);

    // Circular multi-lane asphalt apron
    const ringGeo = new THREE.RingGeometry(Math.max(1, rb.innerRadius - 0.2), rb.outerRadius, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, roadMat);
    ringMesh.position.y = 0.088;
    ringMesh.receiveShadow = true;
    rbGroup.add(ringMesh);

    // Circular lane divider marking
    const midR = (rb.innerRadius + rb.outerRadius) * 0.52;
    const laneRingGeo = new THREE.RingGeometry(midR - 0.14, midR + 0.14, 36);
    laneRingGeo.rotateX(-Math.PI / 2);
    const laneRing = new THREE.Mesh(laneRingGeo, rbStripeMat);
    laneRing.position.y = 0.102;
    rbGroup.add(laneRing);

    // Outer edge lane line
    const outerLineGeo = new THREE.RingGeometry(rb.outerRadius - 0.28, rb.outerRadius - 0.05, 36);
    outerLineGeo.rotateX(-Math.PI / 2);
    const outerLine = new THREE.Mesh(outerLineGeo, rbStripeMat);
    outerLine.position.y = 0.102;
    rbGroup.add(outerLine);

    // Central raised island + painted stone curb + grassy top
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.innerRadius - 0.06, rb.innerRadius + 0.22, 0.44, 32),
      rbCurbMat
    );
    island.position.y = 0.22;
    island.receiveShadow = true;
    rbGroup.add(island);

    const lawnCap = new THREE.Mesh(new THREE.CircleGeometry(rb.innerRadius - 0.35, 32), rbLawnMat);
    lawnCap.rotation.x = -Math.PI / 2;
    lawnCap.position.y = 0.45;
    lawnCap.receiveShadow = true;
    rbGroup.add(lawnCap);

    const monument = buildMonument(rb);
    monument.position.y = 0.42;
    rbGroup.add(monument);

    root.add(rbGroup);
    addCircleCollider(colliders, rb.x, rb.z, rb.innerRadius + 0.15, 6.0, `roundabout_${rb.id}`);
  }

  // 2c. All 21 Greater Karachi Flyovers & Bridges (sloped ramps, concrete piers, barriers, lamps)
  const bridgeConcreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteAlbedo,
    bumpMap: textures.concreteBump,
    bumpScale: 0.03,
    color: 0xc2bcb0,
    roughness: 0.86,
    metalness: 0.05,
  });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.82 });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xe6ad1e, roughness: 0.65 });
  const steelPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.48, metalness: 0.65 });
  const gantryGreenMat = new THREE.MeshStandardMaterial({ color: 0x115e3b, roughness: 0.55 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xffb84d,
    emissiveIntensity: 0.15,
  });
  streetLampMats.push(lampBulbMat);

  const buildFlyover = (f: KarachiFlyoverDef): void => {
    const fg = new THREE.Group();
    fg.name = f.id;
    fg.position.set(f.x, 0, f.z);
    fg.rotation.y = f.heading;

    const hw = f.width * 0.5;
    const t = f.deckThickness;
    const driveW = f.width - 0.78;
    const halfDeck = f.deckLength * 0.5;

    // 1. Flat elevated bridge deck slab + asphalt + centerline + Jersey barriers
    const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(f.width, t, f.deckLength), bridgeConcreteMat);
    deckSlab.position.set(0, f.deckY - t * 0.5, 0);
    deckSlab.castShadow = true;
    deckSlab.receiveShadow = true;
    fg.add(deckSlab);

    const deckAsphalt = new THREE.Mesh(new THREE.PlaneGeometry(driveW, f.deckLength), roadMat);
    deckAsphalt.rotation.x = -Math.PI / 2;
    deckAsphalt.position.set(0, f.deckY + 0.015, 0);
    deckAsphalt.receiveShadow = true;
    fg.add(deckAsphalt);

    const centerStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.24, f.deckLength), yellowLineMat);
    centerStripe.rotation.x = -Math.PI / 2;
    centerStripe.position.set(0, f.deckY + 0.025, 0);
    fg.add(centerStripe);

    for (const side of [-1, 1]) {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.92, f.deckLength), barrierMat);
      barrier.position.set(side * (hw - 0.19), f.deckY + 0.44, 0);
      barrier.castShadow = true;
      barrier.receiveShadow = true;
      fg.add(barrier);

      // Under-deck longitudinal prestressed concrete girder beam
      const girder = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, f.deckLength), bridgeConcreteMat);
      girder.position.set(side * (hw - 1.35), f.deckY - t - 0.24, 0);
      fg.add(girder);
    }

    // 2. Entry (-v) and Exit (+v) sloped ramps aligned flush to y = 0 and y = deckY
    const pitchRad = Math.atan2(f.deckY, f.rampLength);
    const slopeLen = Math.hypot(f.rampLength, f.deckY);
    const rampCenterY = f.deckY * 0.5 - t * 0.5 * Math.cos(pitchRad);

    for (const sign of [-1, 1] as const) {
      const rampGroup = new THREE.Group();
      rampGroup.position.set(0, rampCenterY, sign * (halfDeck + f.rampLength * 0.5));
      // Entry ramp (sign = -1) climbs UP along +Z -> rx = -pitchRad; Exit ramp (sign = +1) descends along +Z -> rx = +pitchRad
      rampGroup.rotation.x = sign === -1 ? -pitchRad : pitchRad;

      const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(f.width, t, slopeLen), bridgeConcreteMat);
      rampSlab.castShadow = true;
      rampSlab.receiveShadow = true;
      rampGroup.add(rampSlab);

      const rampAsphalt = new THREE.Mesh(new THREE.PlaneGeometry(driveW, slopeLen), roadMat);
      rampAsphalt.rotation.x = -Math.PI / 2;
      rampAsphalt.position.y = t * 0.5 + 0.015;
      rampAsphalt.receiveShadow = true;
      rampGroup.add(rampAsphalt);

      const rampStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.24, slopeLen), yellowLineMat);
      rampStripe.rotation.x = -Math.PI / 2;
      rampStripe.position.y = t * 0.5 + 0.025;
      rampGroup.add(rampStripe);

      for (const side of [-1, 1]) {
        const rBarrier = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.92, slopeLen), barrierMat);
        rBarrier.position.set(side * (hw - 0.19), t * 0.5 + 0.44, 0);
        rBarrier.castShadow = true;
        rampGroup.add(rBarrier);
      }

      // Solid concrete embankment buttress near upper transition so ramps feel grounded
      const buttressH = f.deckY * 0.52;
      const buttressLen = f.rampLength * 0.42;
      const buttress = new THREE.Mesh(
        new THREE.BoxGeometry(f.width - 0.9, buttressH, buttressLen),
        bridgeConcreteMat
      );
      buttress.position.set(0, buttressH * 0.5, sign * (halfDeck + buttressLen * 0.5 + 1.2));
      buttress.castShadow = true;
      buttress.receiveShadow = true;
      fg.add(buttress);

      fg.add(rampGroup);
    }

    // 3. Hammerhead median piers keeping the cross-roadway under (0, 0) completely open
    const pierOffsets = f.deckLength >= 78 ? [-f.deckLength * 0.44, -18, 18, f.deckLength * 0.44] : [-f.deckLength * 0.44, f.deckLength * 0.44];
    const shaftH = Math.max(2.0, f.deckY - t - 0.55);
    for (const vOff of pierOffsets) {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, shaftH, 12), bridgeConcreteMat);
      shaft.position.set(0, shaftH * 0.5, vOff);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      fg.add(shaft);

      const capBeam = new THREE.Mesh(new THREE.BoxGeometry(f.width * 0.86, 0.72, 1.55), bridgeConcreteMat);
      capBeam.position.set(0, f.deckY - t - 0.36, vOff);
      capBeam.castShadow = true;
      fg.add(capBeam);
    }

    // 4. Bridge streetlamp poles along the deck edges + overhead highway gantry at entry
    const lampStep = Math.max(18, f.deckLength * 0.45);
    for (let v = -halfDeck + 8; v <= halfDeck - 8; v += lampStep) {
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.4, 6), steelPoleMat);
        pole.position.set(side * (hw - 0.22), f.deckY + 2.8, v);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), steelPoleMat);
        arm.position.set(side * (hw - 0.85), f.deckY + 4.95, v);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), lampBulbMat);
        bulb.position.set(side * (hw - 1.45), f.deckY + 4.88, v);
        fg.add(pole, arm, bulb);
      }
    }

    // Green overhead highway sign gantry at deck entrance
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.8, 6), steelPoleMat);
      leg.position.set(side * (hw - 0.22), f.deckY + 2.6, -halfDeck + 2.5);
      fg.add(leg);
    }
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(f.width, 0.22, 0.22), steelPoleMat);
    gantryBeam.position.set(0, f.deckY + 4.9, -halfDeck + 2.5);
    const gantrySign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(7.5, f.width * 0.65), 1.35, 0.18), gantryGreenMat);
    gantrySign.position.set(0, f.deckY + 4.85, -halfDeck + 2.38);
    fg.add(gantryBeam, gantrySign);

    root.add(fg);

    // Register cylinder colliders for ground-level median pier columns
    for (const pier of getFlyoverPierPositions(f)) {
      addCircleCollider(colliders, pier.x, pier.z, pier.radius, f.deckY - t, `${f.id}_pier`);
    }
  };

  for (const fly of ALL_KARACHI_BRIDGES) {
    buildFlyover(fly);
  }

  // 2e. Karachi Port Gantry Cranes overlooking Keamari Harbor
  const cranePositions: Array<[number, number]> = [
    [24.8285, 66.9825],
    [24.8270, 66.9890],
    [24.8255, 66.9940],
  ];
  cranePositions.forEach(([lat, lng], idx) => {
    const cp = wgs84ToLocal(lat, lng, WORLD_GEO_SCALE);
    const crane = buildPortGantryCrane();
    crane.position.set(cp.x, 0, cp.z);
    root.add(crane);
    // Solid colliders for the 4 gantry crane support legs so vehicles cannot pass through them
    for (const lx of [-5, 5]) {
      for (const lz of [-4, 4]) {
        addCollider(colliders, cp.x + lx, cp.z + lz, 1.5, 1.5, 24, `port_crane_${idx}`);
      }
    }
  });

  // 2f. Sea View Coastal Promenade (boardwalk, benches, palms & kiosks)
  const promPos = wgs84ToLocal(24.7932, 67.0382, WORLD_GEO_SCALE);
  const prom = buildSeaViewPromenade();
  const promRotY = -0.22;
  const promBaseZ = promPos.z + 4;
  prom.position.set(promPos.x, 0, promBaseZ);
  prom.rotation.y = promRotY;
  root.add(prom);
  const cosP = Math.cos(promRotY);
  const sinP = Math.sin(promRotY);
  const toPromWorld = (lx: number, lz: number) => ({
    x: promPos.x + lx * cosP + lz * sinP,
    z: promBaseZ - lx * sinP + lz * cosP,
  });
  for (let x = -148; x <= 148; x += 18) {
    const benchW = toPromWorld(x, 2.2);
    addCollider(colliders, benchW.x, benchW.z, 2.6, 0.8, 0.8, 'promenade_bench', promRotY);
    const palmW = toPromWorld(x + 7, -2.5);
    addCollider(colliders, palmW.x, palmW.z, 0.72, 0.72, 9.2, 'promenade_palm', promRotY);
    if (Math.abs(x) % 54 === 4) {
      const kioskW = toPromWorld(x - 6, -1.6);
      addCollider(colliders, kioskW.x, kioskW.z, 5.2, 3.8, 3.4, 'promenade_kiosk', promRotY);
    }
  }

  // 3. Curved sandy Clifton / Sea View / Sandspit beach ribbon sloping cleanly under sea level
  const beachPts = ARABIAN_SEA_COASTLINE_LOCAL;
  const beachPos: number[] = [];
  const beachNorm: number[] = [];
  const beachUvs: number[] = [];
  const beachIdx: number[] = [];
  for (let i = 0; i < beachPts.length; i++) {
    const p = beachPts[i];
    const u = i / Math.max(1, beachPts.length - 1);
    // 3 cross-shore vertices per sample: dry berm (-38m), waterline berm (-6m), wet seabed (+42m)
    beachPos.push(
      p.x, -0.02, p.z - 38,
      p.x, 0.04, p.z - 6,
      p.x, -0.92, p.z + 42
    );
    beachNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    beachUvs.push(u * 60, 0, u * 60, 0.45, u * 60, 1);
    if (i < beachPts.length - 1) {
      const b = i * 3;
      beachIdx.push(
        b, b + 1, b + 3,
        b + 1, b + 4, b + 3,
        b + 1, b + 2, b + 4,
        b + 2, b + 5, b + 4
      );
    }
  }
  const beachGeo = new THREE.BufferGeometry();
  beachGeo.setAttribute('position', new THREE.Float32BufferAttribute(beachPos, 3));
  beachGeo.setAttribute('normal', new THREE.Float32BufferAttribute(beachNorm, 3));
  beachGeo.setAttribute('uv', new THREE.Float32BufferAttribute(beachUvs, 2));
  beachGeo.setIndex(beachIdx);
  beachGeo.computeVertexNormals();
  beachGeo.computeBoundingSphere();
  const beachMat = new THREE.MeshStandardMaterial({
    map: textures.sand,
    normalMap: textures.sandNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xd8c39b,
    roughness: 0.92,
    metalness: 0.02,
  });
  const beachMesh = new THREE.Mesh(beachGeo, beachMat);
  beachMesh.receiveShadow = true;
  root.add(beachMesh);

  // 4. GPU-animated Fresnel Coastal Ocean Shader (Arabian Sea + Karachi Harbour + Creeks)
  const waterUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0c5b73,
    roughness: 0.12,
    metalness: 0.25,
    envMapIntensity: 1.85,
  });
  oceanMat.customProgramCacheKey = () => 'karachi_coastal_water_v2';
  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uNight = waterUniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 _wPosPre = modelMatrix * vec4(transformed, 1.0);
float _swell = sin(_wPosPre.x * 0.024 + uTime * 1.35) * 0.16
  + cos(_wPosPre.z * 0.031 - uTime * 1.05) * 0.12
  + sin((_wPosPre.x + _wPosPre.z) * 0.062 + uTime * 1.9) * 0.06;
transformed.y += _swell;
vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uNight;
varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// Multi-octave animated sea wave normals for realistic specular sun glints
float _wx = vWaterWorldPos.x;
float _wz = vWaterWorldPos.z;
float _dhx = cos(_wx * 0.14 + uTime * 1.55) * 0.11
  + sin((_wx * 0.27 - _wz * 0.19) + uTime * 2.15) * 0.075
  + cos((_wx * 0.58 + _wz * 0.42) - uTime * 2.8) * 0.04;
float _dhz = sin(_wz * 0.17 - uTime * 1.35) * 0.11
  + cos((_wz * 0.29 + _wx * 0.16) + uTime * 1.95) * 0.075
  + sin((_wz * 0.53 - _wx * 0.45) + uTime * 2.65) * 0.04;
vec3 _waveN = normalize(vec3(-_dhx, 1.0, -_dhz));
normal = normalize(mix(normal, normalize((viewMatrix * vec4(_waveN, 0.0)).xyz), 0.72));`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 _viewDirW = normalize(cameraPosition - vWaterWorldPos);
float _ndotv = clamp(abs(_viewDirW.y), 0.0, 1.0);
float _fresnel = pow(1.0 - _ndotv, 3.2);
float _shallowBlend = clamp((vWaterWorldPos.z - 940.0) / 1450.0, 0.0, 1.0);
vec3 _nearTurquoise = mix(vec3(0.06, 0.48, 0.54), vec3(0.02, 0.12, 0.20), uNight);
vec3 _deepArabian = mix(vec3(0.02, 0.16, 0.30), vec3(0.01, 0.05, 0.12), uNight);
vec3 _skyReflect = mix(vec3(0.56, 0.72, 0.84), vec3(0.06, 0.11, 0.20), uNight);
vec3 _baseWater = mix(_nearTurquoise, _deepArabian, _shallowBlend);
diffuseColor.rgb = mix(_baseWater, _skyReflect, _fresnel * 0.68);

// Shoreline animated breaking surf & whitecap foam
float _rippleA = sin(vWaterWorldPos.x * 0.18 + uTime * 1.7 + sin(vWaterWorldPos.z * 0.12));
float _rippleB = cos(vWaterWorldPos.z * 0.22 - uTime * 1.45 + cos(vWaterWorldPos.x * 0.09));
float _whitecap = smoothstep(0.62, 0.97, (_rippleA + _rippleB) * 0.5);
float _surfWave = pow(sin(vWaterWorldPos.z * 0.24 - uTime * 2.2) * 0.5 + 0.5, 4.0) * (1.0 - smoothstep(0.0, 0.16, _shallowBlend));
float _foamAmt = clamp(_whitecap * 0.28 + _surfWave * 0.78, 0.0, 0.85);
vec3 _foamCol = mix(vec3(0.90, 0.95, 0.98), vec3(0.22, 0.32, 0.40), uNight);
diffuseColor.rgb = mix(diffuseColor.rgb, _foamCol, _foamAmt);`
      );
  };

  // 4a. Continuous Shoreline-Following Arabian Sea Strip (tracks Sandspit/Manora -> Clifton -> Sea View -> DHA -> Korangi)
  const cols = 128;
  const rows = 16;
  const seaMinX = -4800;
  const seaMaxX = 5600;
  const seaDepth = 3600;
  const seaPos: number[] = [];
  const seaNorm: number[] = [];
  const seaUv: number[] = [];
  const seaIdx: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    // Concentrate vertex resolution near the shoreline wave zone (quadratic spacing)
    const distFromShore = -22 + v * v * seaDepth;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const wx = seaMinX + (seaMaxX - seaMinX) * u;
      const wz = getCoastlineZ(wx) + distFromShore;
      seaPos.push(wx, -0.14, wz);
      seaNorm.push(0, 1, 0);
      seaUv.push(u * 40, v * 20);
    }
  }
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      seaIdx.push(a, d, b, b, d, e);
    }
  }
  const oceanGeo = new THREE.BufferGeometry();
  oceanGeo.setAttribute('position', new THREE.Float32BufferAttribute(seaPos, 3));
  oceanGeo.setAttribute('normal', new THREE.Float32BufferAttribute(seaNorm, 3));
  oceanGeo.setAttribute('uv', new THREE.Float32BufferAttribute(seaUv, 2));
  oceanGeo.setIndex(seaIdx);
  oceanGeo.computeBoundingSphere();

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'arabian_sea_coastal_strip';
  oceanMesh.receiveShadow = true;
  root.add(oceanMesh);

  // 4b. Karachi Harbour, Chinna Creek, Boat Basin, Lyari Estuary, Gizri Creek & Korangi Creek Water Bodies
  for (const wb of KARACHI_COASTAL_WATER_LOCAL) {
    if (wb.polygon.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(wb.polygon[0].x, -wb.polygon[0].z);
    for (let i = 1; i < wb.polygon.length; i++) {
      shape.lineTo(wb.polygon[i].x, -wb.polygon[i].z);
    }
    shape.closePath();
    const creekGeo = new THREE.ShapeGeometry(shape, 4);
    creekGeo.rotateX(-Math.PI / 2);
    creekGeo.computeBoundingSphere();
    const creekMesh = new THREE.Mesh(creekGeo, oceanMat);
    creekMesh.name = wb.id;
    creekMesh.position.y = -0.05;
    creekMesh.receiveShadow = true;
    root.add(creekMesh);
  }

  // 5. Real Karachi 3-phase traffic signals at major OSM intersections
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 5.8, 6);
  const armGeo = new THREE.BoxGeometry(2.8, 0.16, 0.16);
  const boxGeo = new THREE.BoxGeometry(0.52, 1.35, 0.42);
  const lensGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x383e46, metalness: 0.6, roughness: 0.45 });

  SIGNAL_INTERSECTIONS_OSM.forEach((sig, idx) => {
    const axis: 'ns' | 'ew' = idx % 2 === 0 ? 'ns' : 'ew';
    const redMat = new THREE.MeshStandardMaterial({ color: 0x3b1010, emissive: 0xff2b2b, emissiveIntensity: 0 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0x3b2c0a, emissive: 0xffb300, emissiveIntensity: 0 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x0b3b1e, emissive: 0x16f065, emissiveIntensity: 0 });

    let poleX = sig.x + 8.5;
    let poleZ = sig.z + 8.5;

    // Push pole cleanly outside any roundabout asphalt ring or flyover ramp footprint
    const nearRb = isPointInRoundaboutArea(poleX, poleZ, 2.2);
    if (nearRb) {
      const ang = Math.atan2(poleZ - nearRb.z, poleX - nearRb.x) || 0.78;
      poleX = nearRb.x + Math.cos(ang) * (nearRb.outerRadius + 2.4);
      poleZ = nearRb.z + Math.sin(ang) * (nearRb.outerRadius + 2.4);
    }
    const nearFly = isPointInFlyoverFootprint(poleX, poleZ, 2.8, 2.8);
    if (nearFly) {
      const cosH = Math.cos(nearFly.heading);
      const sinH = Math.sin(nearFly.heading);
      poleX = sig.x + cosH * (nearFly.width * 0.5 + 4.8);
      poleZ = sig.z - sinH * (nearFly.width * 0.5 + 4.8);
    }

    const g = new THREE.Group();
    g.position.set(poleX, 0, poleZ);
    if (axis === 'ew') g.rotation.y = Math.PI * 0.5;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 2.9;
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(-1.3, 5.4, 0);
    const head = new THREE.Mesh(boxGeo, poleMat);
    head.position.set(-2.3, 4.9, 0);

    const rLens = new THREE.Mesh(lensGeo, redMat);
    rLens.position.set(-2.3, 5.28, 0.22);
    const aLens = new THREE.Mesh(lensGeo, amberMat);
    aLens.position.set(-2.3, 4.9, 0.22);
    const gLens = new THREE.Mesh(lensGeo, greenMat);
    gLens.position.set(-2.3, 4.52, 0.22);

    g.add(pole, arm, head, rLens, aLens, gLens);
    root.add(g);
    addCollider(colliders, poleX, poleZ, 0.45, 0.45, 5.8, 'traffic_signal');

    signals.push({ x: sig.x, z: sig.z, axis, redMat, amberMat, greenMat });
  });

  return {
    root,
    colliders,
    streetLampMats,
    emissiveFacadeMats,
    signEmissiveMats,
    glowSprites,
    signals,
    oceanMesh,
    roadMat,
    roadMats: [roadMat],
    updateOcean(time: number) {
      waterUniforms.uTime.value = time;
    },
    setNightFactor(factor: number) {
      for (const m of streetLampMats) m.emissiveIntensity = 0.08 + factor * 2.4;
      for (const m of emissiveFacadeMats) m.emissiveIntensity = factor * 0.65;
      for (const m of signEmissiveMats) m.emissiveIntensity = 0.18 + factor * 1.1;
      for (const sp of glowSprites) sp.visible = factor > 0.25;
      waterUniforms.uNight.value = factor;
      oceanMat.color.setHex(factor > 0.65 ? 0x06202e : 0x11637a);
    },
    setRainWetness(rainFactor: number) {
      roadMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, rainFactor);
      oceanMat.roughness = THREE.MathUtils.lerp(0.16, 0.34, rainFactor);
    },
    applyPhotographicTextures(maps) {
      if (maps.asphalt) {
        maps.asphalt.wrapS = THREE.RepeatWrapping;
        maps.asphalt.wrapT = THREE.RepeatWrapping;
        maps.asphalt.colorSpace = THREE.SRGBColorSpace;
        roadMat.map = maps.asphalt;
        roadMat.needsUpdate = true;
      }
      if (maps.empressStone) {
        maps.empressStone.wrapS = THREE.RepeatWrapping;
        maps.empressStone.wrapT = THREE.RepeatWrapping;
        maps.empressStone.colorSpace = THREE.SRGBColorSpace;
        empressRes.stoneMat.map = maps.empressStone;
        empressRes.stoneMat.needsUpdate = true;
      }
    },
    replaceLandmarkWithGltf(landmark: 'empress' | 'mazar', sceneObj: THREE.Object3D) {
      if (landmark === 'empress') {
        root.remove(empressGroup);
        sceneObj.position.copy(empressGroup.position);
        root.add(sceneObj);
        empressGroup = sceneObj;
      } else {
        root.remove(mazarGroup);
        sceneObj.position.copy(mazarGroup.position);
        root.add(sceneObj);
        mazarGroup = sceneObj;
      }
    },
    dispose() {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mat = mesh.material;
        if (Array.isArray(mat)) {
          for (const m of mat) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        } else if (mat && !disposedMats.has(mat)) {
          disposedMats.add(mat);
          mat.dispose();
        }
      });
    },
  };
}
