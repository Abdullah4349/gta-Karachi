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
import { ARABIAN_SEA_COASTLINE_LOCAL, WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';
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
  tag?: string
): void {
  list.push({
    minX: x - w * 0.5,
    maxX: x + w * 0.5,
    minZ: z - d * 0.5,
    maxZ: z + d * 0.5,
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
  const lawn = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 0.9, 24), lawn);
  base.position.y = 0.45;
  base.receiveShadow = true;
  g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(11.2, 0.38, 6, 28), marble);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.85;
  g.add(ring);

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const pivot = new THREE.Group();
    pivot.rotation.y = ang;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 16.5, 2.2), marble);
    blade.position.set(0, 8.6, 4.1);
    blade.rotation.x = -0.22;
    blade.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.25, 4.2, 4), marble);
    tip.position.set(0, 18.2, 1.9);
    tip.rotation.x = -0.28;
    pivot.add(blade, tip);
    g.add(pivot);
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
    roughness: 0.88,
    metalness: 0.06,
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

  // 2b. Teen Talwar landmark (Clifton Chowrangi)
  const talwarGeo = wgs84ToLocal(24.8286, 67.0328, WORLD_GEO_SCALE);
  const talwarGroup = buildTeenTalwarLandmark();
  talwarGroup.position.set(talwarGeo.x + 16, 0, talwarGeo.z - 12);
  root.add(talwarGroup);
  addCollider(colliders, talwarGeo.x + 16, talwarGeo.z - 12, 12, 12, 18, 'teen_talwar');

  // 2c. Merewether Clock Tower (Tower / I.I. Chundrigar)
  const towerGeo = wgs84ToLocal(24.8495, 66.9965, WORLD_GEO_SCALE);
  const towerGroup = buildMerewetherTowerLandmark();
  towerGroup.position.set(towerGeo.x - 16, 0, towerGeo.z + 10);
  root.add(towerGroup);
  addCollider(colliders, towerGeo.x - 16, towerGeo.z + 10, 9, 9, 28, 'merewether_tower');

  // 2d. Numaish Fountain Roundabout (M.A. Jinnah Corridor)
  const numaishGeo = wgs84ToLocal(24.8726, 67.0398, WORLD_GEO_SCALE);
  const numaishGroup = buildNumaishFountain();
  numaishGroup.position.set(numaishGeo.x - 14, 0, numaishGeo.z + 14);
  root.add(numaishGroup);
  addCollider(colliders, numaishGeo.x - 14, numaishGeo.z + 14, 11, 11, 6, 'numaish_fountain');

  // 2e. Karachi Port Gantry Cranes overlooking Keamari Harbor
  const cranePositions: Array<[number, number]> = [
    [24.8285, 66.9825],
    [24.8270, 66.9890],
    [24.8255, 66.9940],
  ];
  cranePositions.forEach(([lat, lng]) => {
    const cp = wgs84ToLocal(lat, lng, WORLD_GEO_SCALE);
    const crane = buildPortGantryCrane();
    crane.position.set(cp.x, 0, cp.z);
    root.add(crane);
  });

  // 2f. Sea View Coastal Promenade (boardwalk, benches, palms & kiosks)
  const promPos = wgs84ToLocal(24.7932, 67.0382, WORLD_GEO_SCALE);
  const prom = buildSeaViewPromenade();
  prom.position.set(promPos.x, 0, promPos.z + 4);
  prom.rotation.y = -0.22;
  root.add(prom);

  // 3. Curved sandy Clifton / Sea View beach ribbon following real coastline polyline
  const beachPts = ARABIAN_SEA_COASTLINE_LOCAL;
  const beachPos: number[] = [];
  const beachNorm: number[] = [];
  const beachIdx: number[] = [];
  for (let i = 0; i < beachPts.length; i++) {
    const p = beachPts[i];
    beachPos.push(p.x, -0.02, p.z - 28, p.x, -0.04, p.z + 26);
    beachNorm.push(0, 1, 0, 0, 1, 0);
    if (i < beachPts.length - 1) {
      const b = i * 2;
      beachIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const beachGeo = new THREE.BufferGeometry();
  beachGeo.setAttribute('position', new THREE.Float32BufferAttribute(beachPos, 3));
  beachGeo.setAttribute('normal', new THREE.Float32BufferAttribute(beachNorm, 3));
  beachGeo.setIndex(beachIdx);
  const beachMat = new THREE.MeshStandardMaterial({
    color: 0xd6c096,
    roughness: 0.96,
    metalness: 0.02,
  });
  const beachMesh = new THREE.Mesh(beachGeo, beachMat);
  beachMesh.receiveShadow = true;
  root.add(beachMesh);

  // 4. Continuous animated Arabian Sea water plane south of real shoreline
  const oceanGeo = new THREE.PlaneGeometry(7600, 3200, 48, 24);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0c4c63,
    roughness: 0.22,
    metalness: 0.35,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  // Position centered south of Clifton Sea View coastline
  const seaViewPt = wgs84ToLocal(24.7942, 67.0372, WORLD_GEO_SCALE);
  oceanMesh.position.set(0, -0.35, seaViewPt.z + 1580);
  root.add(oceanMesh);

  const baseOceanY = new Float32Array(oceanGeo.attributes.position.count);
  for (let i = 0; i < baseOceanY.length; i++) {
    baseOceanY[i] = oceanGeo.attributes.position.getY(i);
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

    const g = new THREE.Group();
    g.position.set(sig.x + 8.5, 0, sig.z + 8.5);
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

    signals.push({ x: sig.x, z: sig.z, axis, redMat, amberMat, greenMat });
  });

  // Glow lamp material placeholder so day/night system integrates cleanly
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xffb84d,
    emissiveIntensity: 0.15,
  });
  streetLampMats.push(lampBulbMat);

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
      const pos = oceanGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const wave = Math.sin(vx * 0.018 + time * 1.1) * 0.22 + Math.cos(vz * 0.024 + time * 0.85) * 0.16;
        pos.setY(i, baseOceanY[i] + wave);
      }
      pos.needsUpdate = true;
    },
    setNightFactor(factor: number) {
      for (const m of streetLampMats) m.emissiveIntensity = 0.08 + factor * 2.4;
      for (const m of emissiveFacadeMats) m.emissiveIntensity = factor * 0.65;
      for (const m of signEmissiveMats) m.emissiveIntensity = 0.18 + factor * 1.1;
      for (const sp of glowSprites) sp.visible = factor > 0.25;
      oceanMat.color.setHex(factor > 0.65 ? 0x06202e : 0x0c4c63);
    },
    setRainWetness(rainFactor: number) {
      roadMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, rainFactor);
      oceanMat.roughness = THREE.MathUtils.lerp(0.22, 0.36, rainFactor);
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
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    },
  };
}
