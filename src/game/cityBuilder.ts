import * as THREE from 'three';
import {
  BEACH_START_Z,
  EW_ROADS,
  NS_ROADS,
  OCEAN_START_Z,
  ROAD_HALF,
  ROAD_WIDTH,
  SIGNAL_INTERSECTIONS,
  WORLD_LIMIT,
} from './cityConfig';
import { buildDetailedEmpressMarket, decorateColonialFacade } from './empressArchitecture';
import { buildSaddarStreetDetails } from './saddarDetails';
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
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    height: h,
    isSolid: true,
    tag,
  });
}

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildKarachiCity(textures: ProceduralTexturePack): BuiltCity {
  const root = new THREE.Group();
  const colliders: CityCollider[] = [];
  const streetLampMats: THREE.MeshStandardMaterial[] = [];
  const emissiveFacadeMats: THREE.MeshStandardMaterial[] = [];
  const signEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const glowSprites: THREE.Sprite[] = [];
  const signals: TrafficSignalHandle[] = [];
  const roadMats: THREE.MeshStandardMaterial[] = [];
  const sidewalkMats: THREE.MeshStandardMaterial[] = [];
  const rng = makeRng(1947);

  // 1. Base terrain extending into horizon fog
  const land = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({
      color: 0xa99778,
      bumpMap: textures.concreteBump,
      bumpScale: 0.12,
      roughness: 0.95,
      metalness: 0.02,
    })
  );
  land.rotation.x = -Math.PI / 2;
  land.position.set(0, -0.02, -160);
  land.receiveShadow = true;
  root.add(land);

  // Clifton / Sea View beach sand with ripple bump map
  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(920, 62),
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      bumpMap: textures.sandBump,
      bumpScale: 0.18,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, 0.0, BEACH_START_Z + 22);
  beach.receiveShadow = true;
  root.add(beach);

  // Animated Arabian Sea water with realistic coastal foam shoreline
  const oceanGeo = new THREE.PlaneGeometry(1400, 620, 48, 22);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x0b4257) },
    uShallowColor: { value: new THREE.Color(0x287b8c) },
    uFoamColor: { value: new THREE.Color(0xdce8eb) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.45, -0.6).normalize() },
    uNightFactor: { value: 0.0 },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float w1 = sin(pos.x * 0.045 + uTime * 1.45) * 0.32;
        float w2 = cos(pos.z * 0.07 + uTime * 1.15) * 0.24;
        float w3 = sin((pos.x + pos.z) * 0.12 - uTime * 1.9) * 0.11;
        pos.y += w1 + w2 + w3;
        vWave = w1 + w2 + w3;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      uniform float uNightFactor;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPos;
      void main() {
        // Distance from Clifton shoreline (vUv.y == 1 is north/beach edge)
        float shore = smoothstep(0.92, 0.995, vUv.y);
        vec3 water = mix(uDeepColor, uShallowColor, smoothstep(0.65, 0.99, vUv.y));
        // Subtle Fresnel sky tint
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(viewDir.y, 0.0), 3.0);
        water = mix(water, vec3(0.45, 0.62, 0.72) * (1.0 - uNightFactor * 0.75), fresnel * 0.45);
        // Sun specular shimmer on ripples
        vec3 n = normalize(vec3(cos(vWorldPos.x * 0.08 + uTime) * 0.12, 1.0, sin(vWorldPos.z * 0.1 + uTime) * 0.12));
        vec3 h = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, h), 0.0), 48.0) * (1.0 - uNightFactor * 0.85);
        water += vec3(1.0, 0.92, 0.76) * spec * 0.95;
        // Rolling white shoreline foam
        float foamLine = smoothstep(0.28, 0.6, sin(vUv.y * 190.0 - uTime * 2.2 + sin(vWorldPos.x * 0.12)) * 0.5 + 0.5) * shore;
        float crestFoam = smoothstep(0.44, 0.66, vWave) * 0.25;
        water = mix(water, uFoamColor * (1.0 - uNightFactor * 0.65), clamp(foamLine * 0.75 + crestFoam, 0.0, 0.88));
        gl_FragColor = vec4(water, 1.0);
      }
    `,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(0, -0.35, OCEAN_START_Z + 308);
  root.add(oceanMesh);

  // Sea View concrete seawall promenade with balusters
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xbdb4a4,
    bumpMap: textures.concreteBump,
    bumpScale: 0.12,
    roughness: 0.88,
  });
  const seawall = new THREE.Mesh(new THREE.BoxGeometry(245, 0.95, 1.3), concreteMat);
  seawall.position.set(60, 0.45, BEACH_START_Z - 1.5);
  seawall.castShadow = true;
  seawall.receiveShadow = true;
  root.add(seawall);

  const promMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.08,
    roughness: 0.88,
  });
  sidewalkMats.push(promMat);
  const prom = new THREE.Mesh(new THREE.PlaneGeometry(245, 8.5), promMat);
  prom.rotation.x = -Math.PI / 2;
  prom.position.set(60, 0.08, BEACH_START_Z - 5.8);
  prom.receiveShadow = true;
  root.add(prom);

  // 2. High-detail PBR Asphalt Road Network
  const baseRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.16,
    roughnessMap: textures.asphaltRough,
    roughness: 0.92,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  roadMats.push(baseRoadMat);

  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xe6d4a2,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xdcd8cc,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const curbStripeMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.86 });
  const yellowBarrierMat = new THREE.MeshStandardMaterial({ color: 0xc99628, roughness: 0.78 });

  const roadMinX = -155;
  const roadMaxX = 165;
  const roadMinZ = -155;
  const roadMaxZ = 122;
  const roadLenNS = roadMaxZ - roadMinZ;
  const roadLenEW = roadMaxX - roadMinX;

  NS_ROADS.forEach((rx) => {
    const tex = textures.asphalt.clone();
    tex.needsUpdate = true;
    tex.repeat.set(1.5, roadLenNS / 22);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const bTex = textures.asphaltBump.clone();
    bTex.needsUpdate = true;
    bTex.repeat.set(1.5, roadLenNS / 22);
    bTex.wrapS = THREE.RepeatWrapping;
    bTex.wrapT = THREE.RepeatWrapping;
    const rTex = textures.asphaltRough.clone();
    rTex.needsUpdate = true;
    rTex.repeat.set(1.5, roadLenNS / 22);
    rTex.wrapS = THREE.RepeatWrapping;
    rTex.wrapT = THREE.RepeatWrapping;

    const mat = baseRoadMat.clone();
    mat.map = tex;
    mat.bumpMap = bTex;
    mat.roughnessMap = rTex;
    roadMats.push(mat);

    const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, roadLenNS), mat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(rx, 0.02, (roadMinZ + roadMaxZ) / 2);
    rMesh.receiveShadow = true;
    root.add(rMesh);

    for (let z = roadMinZ + 4; z < roadMaxZ - 4; z += 9) {
      if (EW_ROADS.some((ez) => Math.abs(z - ez) < ROAD_HALF + 3)) continue;
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 4.2), dashMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(rx, 0.036, z);
      root.add(d);
    }
  });

  EW_ROADS.forEach((rz) => {
    const tex = textures.asphalt.clone();
    tex.needsUpdate = true;
    tex.repeat.set(roadLenEW / 22, 1.5);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const bTex = textures.asphaltBump.clone();
    bTex.needsUpdate = true;
    bTex.repeat.set(roadLenEW / 22, 1.5);
    bTex.wrapS = THREE.RepeatWrapping;
    bTex.wrapT = THREE.RepeatWrapping;

    const mat = baseRoadMat.clone();
    mat.map = tex;
    mat.bumpMap = bTex;
    roadMats.push(mat);

    const rMesh = new THREE.Mesh(new THREE.PlaneGeometry(roadLenEW, ROAD_WIDTH), mat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set((roadMinX + roadMaxX) / 2, 0.025, rz);
    rMesh.receiveShadow = true;
    root.add(rMesh);

    for (let x = roadMinX + 4; x < roadMaxX - 4; x += 9) {
      if (NS_ROADS.some((nx) => Math.abs(x - nx) < ROAD_HALF + 3)) continue;
      const d = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.26), dashMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, 0.04, rz);
      root.add(d);
    }
  });

  // Instanced Manhole Covers along roads
  const manPositions: Array<[number, number]> = [];
  NS_ROADS.forEach((rx) => {
    for (let z = -110; z <= 100; z += 36) {
      manPositions.push([rx + (rng() > 0.5 ? 2.8 : -2.8), z]);
    }
  });
  const manGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.03, 12);
  const manMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.65, metalness: 0.68 });
  const manMesh = new THREE.InstancedMesh(manGeo, manMat, manPositions.length);
  const dummy = new THREE.Object3D();
  manPositions.forEach(([mx, mz], i) => {
    dummy.position.set(mx, 0.04, mz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    manMesh.setMatrixAt(i, dummy.matrix);
  });
  manMesh.instanceMatrix.needsUpdate = true;
  manMesh.computeBoundingSphere();
  root.add(manMesh);

  // Crosswalks & Signal Poles
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.5, metalness: 0.72 });
  SIGNAL_INTERSECTIONS.forEach(({ x, z }) => {
    for (let i = -3; i <= 3; i++) {
      const sN = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 3.1), zebraMat);
      sN.rotation.x = -Math.PI / 2;
      sN.position.set(x + i * 2.0, 0.043, z - ROAD_HALF - 2.1);
      const sS = sN.clone();
      sS.position.z = z + ROAD_HALF + 2.1;

      const sW = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.05), zebraMat);
      sW.rotation.x = -Math.PI / 2;
      sW.position.set(x - ROAD_HALF - 2.1, 0.043, z + i * 2.0);
      const sE = sW.clone();
      sE.position.x = x + ROAD_HALF + 2.1;
      root.add(sN, sS, sW, sE);
    }

    const addSignalPole = (px: number, pz: number, rotY: number, axis: 'ns' | 'ew') => {
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      g.rotation.y = rotY;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.4, 8), poleMat);
      mast.position.y = 3.2;
      mast.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 2.3), poleMat);
      arm.position.set(0, 6.0, 1.05);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.28, 0.36), poleMat);
      box.position.set(0, 5.4, 1.95);
      const redMat = new THREE.MeshStandardMaterial({ color: 0x3b0b0b, emissive: 0xff2211, emissiveIntensity: 0 });
      const amberMat = new THREE.MeshStandardMaterial({ color: 0x3b2a08, emissive: 0xffb300, emissiveIntensity: 0 });
      const greenMat = new THREE.MeshStandardMaterial({ color: 0x0a381e, emissive: 0x22e56b, emissiveIntensity: 0 });
      const lGeo = new THREE.CircleGeometry(0.13, 10);
      const rL = new THREE.Mesh(lGeo, redMat);
      rL.position.set(0, 5.76, 2.14);
      const aL = new THREE.Mesh(lGeo, amberMat);
      aL.position.set(0, 5.4, 2.14);
      const gL = new THREE.Mesh(lGeo, greenMat);
      gL.position.set(0, 5.04, 2.14);
      g.add(mast, arm, box, rL, aL, gL);
      root.add(g);
      signals.push({ x, z, axis, redMat, amberMat, greenMat });
    };
    addSignalPole(x + ROAD_HALF + 1.2, z + ROAD_HALF + 1.2, Math.PI, 'ns');
    addSignalPole(x - ROAD_HALF - 1.2, z + ROAD_HALF + 1.2, Math.PI / 2, 'ew');
  });

  // 3. Raised Sidewalk City Blocks with curb striping
  const sidewalkBaseMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.08,
    roughness: 0.9,
    metalness: 0.02,
  });
  function createBlockPad(minX: number, maxX: number, minZ: number, maxZ: number, colorTint?: number): THREE.Mesh {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const mat = sidewalkBaseMat.clone();
    if (colorTint) mat.color.setHex(colorTint);
    sidewalkMats.push(mat);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), mat);
    pad.position.set(cx, 0.1, cz);
    pad.receiveShadow = true;
    root.add(pad);

    for (let k = -Math.floor(w / 6); k <= Math.floor(w / 6); k += 2) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.26), curbStripeMat);
      strip.position.set(cx + k * 2.8, 0.11, cz + d / 2 - 0.08);
      root.add(strip);
      const strip2 = strip.clone();
      strip2.position.z = cz - d / 2 + 0.08;
      root.add(strip2);
    }
    return pad;
  }

  // Shared realistic building facade materials
  const facadeMats = textures.buildingFacades.map((tex, idx) => {
    const isModern = idx === 2 || idx === 7;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: isModern ? undefined : textures.concreteBump,
      bumpScale: 0.08,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.emissiveWindows[idx],
      emissiveIntensity: 0.14,
      roughness: isModern ? 0.26 : 0.86,
      metalness: isModern ? 0.62 : 0.05,
    });
    emissiveFacadeMats.push(mat);
    return mat;
  });

  const shopSignMats = textures.shopSigns.map((tex) => {
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.24,
      roughness: 0.42,
      metalness: 0.1,
    });
    signEmissiveMats.push(mat);
    return mat;
  });

  // Collect rooftop prop instances (tanks & satellite dishes)
  const tankPositions: Array<[number, number, number, number]> = [];
  const dishPositions: Array<[number, number, number]> = [];

  function addShopBuilding(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    facadeIdx: number,
    signFace: 'n' | 's' | 'e' | 'w' | 'none' = 's',
    addMural = false
  ): void {
    const mat = facadeMats[facadeIdx % facadeMats.length];
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.set(x, 0.2 + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Rooftop parapet trim
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.6, d + 0.4), concreteMat);
    parapet.position.set(x, 0.2 + h + 0.24, z);
    root.add(parapet);

    // Register rooftop water tank & satellite dish for instancing
    if (rng() > 0.25) {
      tankPositions.push([x + (rng() - 0.5) * w * 0.45, 0.2 + h + 1.1, z + (rng() - 0.5) * d * 0.45, rng() > 0.5 ? 0 : 1]);
    }
    if (rng() > 0.35) {
      dishPositions.push([x + (rng() - 0.5) * w * 0.5, 0.2 + h + 0.95, z + (rng() - 0.5) * d * 0.5]);
    }

    // Authentic Pakistani wall mural / poster accent
    if (addMural) {
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(w * 0.72, 6.4), 3.1),
        new THREE.MeshStandardMaterial({ map: textures.graffitiDecal, roughness: 0.85 })
      );
      decal.position.set(x, 2.3, z + d / 2 + 0.06);
      root.add(decal);
    }

    if (signFace !== 'none') {
      const signMat = shopSignMats[Math.floor(rng() * shopSignMats.length)];
      const sw = (signFace === 'n' || signFace === 's' ? w : d) * 0.82;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.7, 0.22), signMat);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(sw + 0.5, 0.14, 1.95),
        new THREE.MeshStandardMaterial({
          color: [0x8c2e24, 0x165c49, 0x1e4275, 0xa87620][Math.floor(rng() * 4)],
          roughness: 0.86,
        })
      );
      awning.rotation.x = 0.2;
      if (signFace === 's') {
        sign.position.set(x, 4.15, z + d / 2 + 0.16);
        awning.position.set(x, 3.15, z + d / 2 + 0.9);
      } else if (signFace === 'n') {
        sign.position.set(x, 4.15, z - d / 2 - 0.16);
        sign.rotation.y = Math.PI;
        awning.position.set(x, 3.15, z - d / 2 - 0.9);
        awning.rotation.x = -0.2;
      } else if (signFace === 'e') {
        sign.position.set(x + w / 2 + 0.16, 4.15, z);
        sign.rotation.y = Math.PI / 2;
        awning.position.set(x + w / 2 + 0.9, 3.15, z);
        awning.rotation.y = Math.PI / 2;
      } else {
        sign.position.set(x - w / 2 - 0.16, 4.15, z);
        sign.rotation.y = -Math.PI / 2;
        awning.position.set(x - w / 2 - 0.9, 3.15, z);
        awning.rotation.y = -Math.PI / 2;
      }
      root.add(sign, awning);
    }

    // Add authentic colonial-era balconies, wrought-iron railings, cornices & AC units
    if ((facadeIdx === 0 || facadeIdx === 1 || facadeIdx === 3 || facadeIdx === 4 || facadeIdx === 5) && signFace !== 'none') {
      decorateColonialFacade(root, x, z, w, d, h, signFace, concreteMat);
    }

    addCollider(colliders, x, z, w, d, h + 1, 'building');
  }

  // 4. HERO LANDMARK: EMPRESS MARKET (Indo-Saracenic Gothic Arched Colonial Landmark)
  createBlockPad(ROAD_HALF + 2, 64 - ROAD_HALF - 2, -56 + ROAD_HALF + 2, -ROAD_HALF - 2, 0xc2b296);
  const empressBuild = buildDetailedEmpressMarket(textures, 32, -28);
  empressBuild.emissiveMats.forEach((m) => signEmissiveMats.push(m));
  let empressGroup: THREE.Group = empressBuild.group;
  root.add(empressGroup);
  addCollider(colliders, 32, -28, 37, 25, 42, 'empress_market');

  // 4b. Authentic Saddar Street Props: Rickshaw Stand, Mechanic Shop, Chai Dhaba, Drain Grates & Cables
  const saddarDetails = buildSaddarStreetDetails(textures, colliders, glowSprites);
  saddarDetails.lampMats.forEach((m) => streetLampMats.push(m));
  root.add(saddarDetails.group);

  // 5. HERO LANDMARK: MAZAR-E-QUAID + fluttering Pakistani Flag
  createBlockPad(64 + ROAD_HALF + 2, 160, -158, -56 - ROAD_HALF - 2, 0xcad3c6);
  {
    const mx = 112;
    const mz = -108;
    const marbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1eee6,
      roughness: 0.2,
      metalness: 0.05,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
    });
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x386a3e, roughness: 0.95 });
    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d7a94,
      roughness: 0.08,
      metalness: 0.22,
      clearcoat: 0.95,
    });

    const lawn = new THREE.Mesh(new THREE.BoxGeometry(72, 0.24, 72), lawnMat);
    lawn.position.set(mx, 0.16, mz);
    lawn.receiveShadow = true;
    root.add(lawn);

    // Ceremonial marble walkway + reflective pools
    const walkS = new THREE.Mesh(new THREE.BoxGeometry(11, 0.27, 36), marbleMat);
    walkS.position.set(mx, 0.18, mz + 18);
    const poolS = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, 18), poolMat);
    poolS.position.set(mx, 0.21, mz + 24);
    const poolW = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 7.6), poolMat);
    poolW.position.set(mx - 24, 0.21, mz);
    root.add(walkS, poolS, poolW);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(31, 3.4, 31), marbleMat);
    plinth.position.set(mx, 1.7, mz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const step = new THREE.Mesh(new THREE.BoxGeometry(34, 1.2, 34), marbleMat);
    step.position.set(mx, 0.6, mz);
    root.add(step, plinth);

    const cube = new THREE.Mesh(new THREE.BoxGeometry(18.5, 14, 18.5), marbleMat);
    cube.position.set(mx, 3.4 + 7, mz);
    cube.castShadow = true;
    cube.receiveShadow = true;
    root.add(cube);

    const portalMat = new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.65 });
    [
      [0, 9.3, 0],
      [0, -9.3, 0],
      [9.3, 0, Math.PI / 2],
      [-9.3, 0, Math.PI / 2],
    ].forEach(([ox, oz, ry]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(5.8, 8.8, 0.32), portalMat);
      p.position.set(mx + ox, 3.4 + 4.4, mz + oz);
      p.rotation.y = ry;
      root.add(p);
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(8.6, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52), marbleMat);
    dome.position.set(mx, 3.4 + 13.7, mz);
    dome.castShadow = true;
    const finial = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 3.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xe6b842, roughness: 0.22, metalness: 0.9 })
    );
    finial.position.set(mx, 3.4 + 23.5, mz);
    root.add(dome, finial);

    // Tall flagpole with Pakistani Flag
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 18, 8), poleMat);
    flagPole.position.set(mx - 20, 9, mz + 24);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.2),
      new THREE.MeshStandardMaterial({ map: textures.flagTexture, side: THREE.DoubleSide, roughness: 0.7 })
    );
    flag.position.set(mx - 17.4, 16.2, mz + 24);
    root.add(flagPole, flag);

    addCollider(colliders, mx, mz, 32, 32, 26, 'mazar_e_quaid');
  }

  // 6. Elevated SHAHRAH-E-FAISAL Concrete Flyover Overpass (East Avenue visual landmark)
  {
    const fx = 104;
    const fzStart = -44;
    const fzEnd = 98;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.35, fzEnd - fzStart), concreteMat);
    deck.position.set(fx, 8.6, (fzStart + fzEnd) / 2);
    deck.castShadow = true;
    deck.receiveShadow = true;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, fzEnd - fzStart), concreteMat);
    railL.position.set(fx - 5.05, 9.55, (fzStart + fzEnd) / 2);
    const railR = railL.clone();
    railR.position.x = fx + 5.05;
    root.add(deck, railL, railR);

    for (let z = -34; z <= 88; z += 30) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 8.6, 12), concreteMat);
      pier.position.set(fx, 4.3, z);
      pier.castShadow = true;
      root.add(pier);
      addCollider(colliders, fx, z, 2.8, 2.8, 8.6, 'flyover_pier');
    }
  }

  // 7. District Architecture Blocks
  // Saddar NW
  createBlockPad(-56 + ROAD_HALF + 2, -ROAD_HALF - 2, -56 + ROAD_HALF + 2, -ROAD_HALF - 2);
  addShopBuilding(-28, -36, 18, 12, 14, 0, 's', true);
  addShopBuilding(-16, -20, 12, 11, 10, 1, 'e');
  addShopBuilding(-36, -18, 14, 12, 12, 3, 's');

  // Saddar SW
  createBlockPad(-56 + ROAD_HALF + 2, -ROAD_HALF - 2, ROAD_HALF + 2, 56 - ROAD_HALF - 2);
  addShopBuilding(-36, 20, 14, 12, 13, 1, 'e');
  addShopBuilding(-28, 38, 20, 12, 16, 0, 'n', true);
  addShopBuilding(-16, 18, 10, 10, 9, 3, 's');

  // Saddar SE
  createBlockPad(ROAD_HALF + 2, 64 - ROAD_HALF - 2, ROAD_HALF + 2, 56 - ROAD_HALF - 2);
  addShopBuilding(22, 22, 14, 12, 12, 0, 'w');
  addShopBuilding(42, 20, 14, 13, 15, 1, 's');
  addShopBuilding(32, 39, 24, 11, 18, 3, 'n', true);

  // BURNS ROAD Food Street + Warm Overhead String Lights & Sidewalk Tables
  createBlockPad(-120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2, -56 + ROAD_HALF + 2, -ROAD_HALF - 2);
  addShopBuilding(-88, -32, 26, 14, 12, 1, 's');
  addShopBuilding(-78, -17, 14, 10, 10, 3, 's');
  addShopBuilding(-98, -17, 14, 10, 11, 0, 's');

  createBlockPad(-120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2, ROAD_HALF + 2, 56 - ROAD_HALF - 2);
  addShopBuilding(-88, 20, 26, 12, 12, 0, 'n');
  addShopBuilding(-80, 37, 16, 12, 15, 1, 'n');
  addShopBuilding(-100, 37, 14, 12, 13, 3, 'n');

  // Burns Road glowing fairy-light strings across street
  const stringWireMat = new THREE.LineBasicMaterial({ color: 0x22201d });
  for (let x = -102; x <= -70; x += 8) {
    const pts = [new THREE.Vector3(x, 7.6, -10.5), new THREE.Vector3(x, 6.7, 0), new THREE.Vector3(x, 7.6, 10.5)];
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), stringWireMat));
    for (let z = -7; z <= 7; z += 3.5) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.glowSprite,
          color: 0xffc873,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      sp.position.set(x, 6.8 + Math.abs(z) * 0.08, z);
      sp.scale.set(1.6, 1.6, 1);
      root.add(sp);
      glowSprites.push(sp);
    }
  }
  // Outdoor restaurant dining tables on Burns Road sidewalk
  for (let x = -98; x <= -74; x += 6) {
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.9), new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.6 }));
    tTop.position.set(x, 0.95, 10.8);
    const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.78, 6), poleMat);
    tLeg.position.set(x, 0.56, 10.8);
    root.add(tTop, tLeg);
  }

  // SHAHRAH-E-FAISAL Glass Commercial Towers
  createBlockPad(64 + ROAD_HALF + 2, 128 - ROAD_HALF - 2, -56 + ROAD_HALF + 2, -ROAD_HALF - 2);
  addShopBuilding(88, -26, 16, 16, 38, 2, 's');
  addShopBuilding(114, -28, 12, 14, 30, 7, 'w');

  createBlockPad(64 + ROAD_HALF + 2, 128 - ROAD_HALF - 2, ROAD_HALF + 2, 56 - ROAD_HALF - 2);
  addShopBuilding(86, 26, 17, 16, 44, 2, 'w');
  addShopBuilding(114, 28, 11, 14, 32, 7, 'n');

  createBlockPad(64 + ROAD_HALF + 2, 128 - ROAD_HALF - 2, 56 + ROAD_HALF + 2, 112 - ROAD_HALF - 2);
  addShopBuilding(88, 82, 18, 16, 28, 7, 'w');
  addShopBuilding(114, 84, 11, 14, 22, 2, 'n');

  for (let z = -100; z <= 80; z += 44) {
    if (Math.abs(z) < 20) continue;
    addShopBuilding(152, z, 18, 20, 24 + Math.floor(rng() * 26), rng() > 0.4 ? 2 : 7, 'w');
  }

  // LYARI Vibrant Residential District + Laundry Lines
  createBlockPad(-56 + ROAD_HALF + 2, 64 - ROAD_HALF - 2, -120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2);
  addShopBuilding(-28, -92, 16, 14, 12, 4, 's', true);
  addShopBuilding(-6, -88, 16, 16, 16, 5, 's');
  addShopBuilding(18, -92, 14, 14, 13, 6, 's');
  addShopBuilding(42, -88, 14, 16, 15, 4, 's');

  createBlockPad(-120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2, -120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2);
  addShopBuilding(-98, -92, 16, 16, 14, 5, 's', true);
  addShopBuilding(-78, -88, 14, 16, 12, 6, 's');

  for (let x = -130; x <= 40; x += 34) {
    addShopBuilding(x, -148, 20, 16, 11 + Math.floor(rng() * 14), 4 + Math.floor(rng() * 3), 'none');
  }

  // KARACHI PORT: Corrugated Containers, Warehouse, Cranes & Docked Cargo Ship!
  createBlockPad(-120 + ROAD_HALF + 2, -56 - ROAD_HALF - 2, 56 + ROAD_HALF + 2, 112 - ROAD_HALF - 2, 0x95999e);
  const containerColors = [0xa8382c, 0x1e587f, 0x1b6d4c, 0xc27e1c, 0x5c4c3c];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const stacks = 1 + Math.floor(rng() * 3);
      for (let s = 0; s < stacks; s++) {
        const cx = -104 + c * 9;
        const cz = 74 + r * 7.5;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(7.8, 2.7, 3.0),
          new THREE.MeshStandardMaterial({
            map: textures.containerMap,
            bumpMap: textures.containerBump,
            bumpScale: 0.12,
            color: containerColors[Math.floor(rng() * containerColors.length)],
            roughness: 0.62,
            metalness: 0.38,
          })
        );
        mesh.position.set(cx, 0.2 + 1.35 + s * 2.7, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
      addCollider(colliders, -104 + c * 9, 74 + r * 7.5, 7.8, 3.2, 8, 'container');
    }
  }
  // Harbor Warehouse Shed
  const warehouse = new THREE.Mesh(
    new THREE.BoxGeometry(24, 9.5, 16),
    new THREE.MeshStandardMaterial({ color: 0x727c84, bumpMap: textures.containerBump, bumpScale: 0.1, roughness: 0.72, metalness: 0.3 })
  );
  warehouse.position.set(-142, 4.9, 86);
  warehouse.castShadow = true;
  root.add(warehouse);
  addCollider(colliders, -142, 86, 24, 16, 10, 'warehouse');

  // Towering Gantry Cranes
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xb94228, roughness: 0.55, metalness: 0.45 });
  [-136, -158].forEach((cx) => {
    const cz = 116;
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 26, 1.4), craneMat);
    leg1.position.set(cx - 3.2, 13, cz);
    const leg2 = leg1.clone();
    leg2.position.x = cx + 3.2;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.2, 1.4), craneMat);
    cross.position.set(cx, 18, cz);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.9, 36), craneMat);
    boom.position.set(cx, 24, cz + 13);
    leg1.castShadow = true;
    boom.castShadow = true;
    root.add(leg1, leg2, cross, boom);
    addCollider(colliders, cx, cz, 8, 4, 26, 'crane');
  });

  // Docked Cargo Ship out in Arabian Sea off Karachi Port!
  {
    const ship = new THREE.Group();
    ship.position.set(-132, 0.2, OCEAN_START_Z + 22);
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(58, 7.5, 14),
      new THREE.MeshStandardMaterial({ color: 0x1d252b, roughness: 0.65, metalness: 0.45 })
    );
    hull.position.y = 3.2;
    const redBoot = new THREE.Mesh(
      new THREE.BoxGeometry(58.4, 1.8, 14.3),
      new THREE.MeshStandardMaterial({ color: 0x8f2922, roughness: 0.72 })
    );
    redBoot.position.y = 0.6;
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 11.5, 12.5),
      new THREE.MeshStandardMaterial({ color: 0xe6e1d5, roughness: 0.68 })
    );
    bridge.position.set(-20, 12.2, 0);
    const stack = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.7, 5, 10),
      new THREE.MeshStandardMaterial({ color: 0xc84b31, roughness: 0.58 })
    );
    stack.position.set(-22, 19.5, 0);
    ship.add(hull, redBoot, bridge, stack);
    for (let i = 0; i < 4; i++) {
      const sc = new THREE.Mesh(
        new THREE.BoxGeometry(8, 3.2, 10.5),
        new THREE.MeshStandardMaterial({
          map: textures.containerMap,
          color: containerColors[i % containerColors.length],
          roughness: 0.65,
        })
      );
      sc.position.set(-6 + i * 9, 8.6, 0);
      ship.add(sc);
    }
    root.add(ship);
  }

  // CLIFTON residential blocks & Beachfront Umbrella Kiosks
  createBlockPad(-56 + ROAD_HALF + 2, 64 - ROAD_HALF - 2, 56 + ROAD_HALF + 2, 112 - ROAD_HALF - 2);
  addShopBuilding(-24, 84, 20, 14, 15, 3, 's');
  addShopBuilding(32, 84, 22, 14, 19, 2, 's');

  for (let x = -18; x <= 96; x += 26) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6), poleMat);
    pole.position.set(x, 1.6, BEACH_START_Z + 8);
    const umb = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 1.1, 8),
      new THREE.MeshStandardMaterial({ color: x % 52 === 0 ? 0x1e6b58 : 0xb8462c, roughness: 0.86 })
    );
    umb.position.set(x, 3.3, BEACH_START_Z + 8);
    umb.castShadow = true;
    root.add(pole, umb);
  }

  // 8. Roadside Karachi Props: Vendors, Bus Stop, Transformers, Jersey Barriers, Generators
  function addVendorStall(x: number, z: number, colorHex: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0.2, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.4), new THREE.MeshStandardMaterial({ color: 0x624835, roughness: 0.86 }));
    base.position.y = 0.5;
    base.castShadow = true;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 1.9), new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.8 }));
    canopy.position.y = 2.3;
    canopy.castShadow = true;
    const pGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.85, 6);
    [
      [-1.18, -0.6],
      [1.18, -0.6],
      [-1.18, 0.6],
      [1.18, 0.6],
    ].forEach(([px, pz]) => {
      const p = new THREE.Mesh(pGeo, poleMat);
      p.position.set(px, 1.38, pz);
      g.add(p);
    });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0b3, emissive: 0xffb347, emissiveIntensity: 0.6 });
    streetLampMats.push(lampMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lampMat);
    bulb.position.y = 2.08;
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: textures.glowSprite, color: 0xffc66d, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    sp.position.y = 2.05;
    sp.scale.set(2.4, 2.4, 1);
    glowSprites.push(sp);
    g.add(base, canopy, bulb, sp);
    root.add(g);
    addCollider(colliders, x, z, 2.6, 1.6, 2.5, 'stall');
  }

  addVendorStall(12.5, 17.5, 0xa83828);
  addVendorStall(-12.5, 16, 0x176e4e);
  addVendorStall(-12.5, -14, 0xb8841c);
  addVendorStall(12.5, -16, 0x205175);
  addVendorStall(-69, 10, 0xa83828);
  addVendorStall(-75, -10, 0xb8841c);
  addVendorStall(14, 122, 0x176e4e);
  addVendorStall(48, 122, 0x205175);

  // Pakistani Bus Stop Shelter in Saddar
  {
    const bs = new THREE.Group();
    bs.position.set(10.5, 0.2, 34);
    bs.rotation.y = -Math.PI / 2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.16, 2.2), new THREE.MeshStandardMaterial({ color: 0x0f5c43, roughness: 0.6 }));
    roof.position.y = 2.75;
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.1, 0.14), new THREE.MeshStandardMaterial({ color: 0x2d3a46, roughness: 0.5 }));
    back.position.set(0, 1.35, -0.95);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.55), new THREE.MeshStandardMaterial({ color: 0x8a6d4b, roughness: 0.85 }));
    bench.position.set(0, 0.55, -0.5);
    bs.add(roof, back, bench);
    root.add(bs);
  }

  // Yellow/Black Concrete Jersey Barriers & Road Construction cones
  [
    [9.2, -38, 0],
    [9.2, -34, 0],
    [-9.2, 38, 0],
    [54, 14, Math.PI / 2],
    [54, 18, Math.PI / 2],
  ].forEach(([bx, bz, ry]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.92, 2.8), yellowBarrierMat);
    bar.position.set(bx, 0.46, bz);
    bar.rotation.y = ry;
    bar.castShadow = true;
    root.add(bar);
  });

  // Electric Transformer on twin H-pole in Saddar
  {
    const tr = new THREE.Group();
    tr.position.set(-11.2, 0.2, -26);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7.6, 8), concreteMat);
    p1.position.set(0, 3.8, -1.1);
    const p2 = p1.clone();
    p2.position.z = 1.1;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.45, 2.0), new THREE.MeshStandardMaterial({ color: 0x455259, roughness: 0.6, metalness: 0.65 }));
    box.position.set(0, 4.4, 0);
    tr.add(p1, p2, box);
    root.add(tr);
  }

  // Iconic Billboards
  const billboardPositions: Array<[number, number, number, number]> = [
    [14, -44, 0, 0],
    [76, -8, -Math.PI / 2, 1],
    [-68, -10, Math.PI / 2, 2],
    [32, 100, Math.PI, 3],
  ];
  billboardPositions.forEach(([bx, bz, ry, texIdx]) => {
    const g = new THREE.Group();
    g.position.set(bx, 0, bz);
    g.rotation.y = ry;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 8.8, 8), poleMat);
    leg.position.y = 4.4;
    leg.castShadow = true;
    const signMat = new THREE.MeshStandardMaterial({
      map: textures.billboards[texIdx % textures.billboards.length],
      emissive: new THREE.Color(0xffffff),
      emissiveMap: textures.billboards[texIdx % textures.billboards.length],
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    signEmissiveMats.push(signMat);
    const board = new THREE.Mesh(new THREE.BoxGeometry(11.0, 5.4, 0.45), [poleMat, poleMat, poleMat, poleMat, signMat, signMat]);
    board.position.y = 11.0;
    board.castShadow = true;
    g.add(leg, board);
    root.add(g);
  });

  // 9. Instanced Rooftop Water Tanks & Satellite Dishes
  if (tankPositions.length > 0) {
    const tankGeo = new THREE.CylinderGeometry(0.68, 0.68, 1.35, 10);
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
    const tankMesh = new THREE.InstancedMesh(tankGeo, tankMat, tankPositions.length);
    const col = new THREE.Color();
    tankPositions.forEach(([tx, ty, tz, kind], i) => {
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tankMesh.setMatrixAt(i, dummy.matrix);
      col.setHex(kind === 0 ? 0xd8d1c2 : 0x265b8c);
      tankMesh.setColorAt(i, col);
    });
    tankMesh.instanceMatrix.needsUpdate = true;
    if (tankMesh.instanceColor) tankMesh.instanceColor.needsUpdate = true;
    tankMesh.computeBoundingSphere();
    root.add(tankMesh);
  }
  if (dishPositions.length > 0) {
    const dishGeo = new THREE.SphereGeometry(0.62, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45);
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xd0d5da, roughness: 0.42, metalness: 0.6, side: THREE.DoubleSide });
    const dishMesh = new THREE.InstancedMesh(dishGeo, dishMat, dishPositions.length);
    dishPositions.forEach(([dx, dy, dz], i) => {
      dummy.position.set(dx, dy, dz);
      dummy.rotation.set(Math.PI * 0.65, rng() * Math.PI * 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dishMesh.setMatrixAt(i, dummy.matrix);
    });
    dishMesh.instanceMatrix.needsUpdate = true;
    dishMesh.computeBoundingSphere();
    root.add(dishMesh);
  }

  // 10. Instanced Streetlights + Soft Glow Halos
  const lampPositions: Array<{ x: number; z: number; rotY: number }> = [];
  for (let z = -100; z <= 100; z += 28) {
    if (EW_ROADS.some((ez) => Math.abs(z - ez) < ROAD_HALF + 3)) continue;
    lampPositions.push({ x: ROAD_HALF + 1.4, z, rotY: -Math.PI / 2 });
    lampPositions.push({ x: -ROAD_HALF - 1.4, z, rotY: Math.PI / 2 });
    lampPositions.push({ x: 64 + ROAD_HALF + 1.4, z, rotY: -Math.PI / 2 });
  }
  for (let x = -40; x <= 116; x += 28) {
    if (NS_ROADS.some((nx) => Math.abs(x - nx) < ROAD_HALF + 3)) continue;
    lampPositions.push({ x, z: 112 + ROAD_HALF + 1.4, rotY: Math.PI });
  }

  const lampPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 7.0, 6), poleMat, lampPositions.length);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe8b5, emissive: 0xffb84d, emissiveIntensity: 0.3, roughness: 0.3 });
  streetLampMats.push(bulbMat);
  const lampHeads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 0.24, 0.55), bulbMat, lampPositions.length);
  lampPositions.forEach((lp, i) => {
    dummy.position.set(lp.x, 3.5, lp.z);
    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoles.setMatrixAt(i, dummy.matrix);

    const dx = Math.sin(lp.rotY) * 0.7;
    const dz = Math.cos(lp.rotY) * 0.7;
    dummy.position.set(lp.x + dx, 7.0, lp.z + dz);
    dummy.updateMatrix();
    lampHeads.setMatrixAt(i, dummy.matrix);

    // Glow halo sprite for dramatic Karachi night lighting
    if (i % 2 === 0) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.glowSprite,
          color: 0xffcb78,
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      sp.position.set(lp.x + dx, 6.75, lp.z + dz);
      sp.scale.set(7.5, 7.5, 1);
      root.add(sp);
      glowSprites.push(sp);
    }
  });
  lampPoles.instanceMatrix.needsUpdate = true;
  lampHeads.instanceMatrix.needsUpdate = true;
  lampPoles.computeBoundingSphere();
  lampHeads.computeBoundingSphere();
  root.add(lampPoles, lampHeads);

  // Dense Karachi Overhead Electric Cables
  const wireMat = new THREE.LineBasicMaterial({ color: 0x16181c });
  [-1, 1].forEach((side) => {
    for (let w = 0; w < 3; w++) {
      const pts = [
        new THREE.Vector3(side * (9.8 + w * 0.5), 6.4 - w * 0.25, -42),
        new THREE.Vector3(side * (9.8 + w * 0.5), 5.3 - w * 0.22, -20),
        new THREE.Vector3(side * (9.8 + w * 0.5), 6.4 - w * 0.25, 0),
        new THREE.Vector3(side * (9.8 + w * 0.5), 5.4 - w * 0.2, 24),
        new THREE.Vector3(side * (9.8 + w * 0.5), 6.4 - w * 0.25, 44),
      ];
      root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.CatmullRomCurve3(pts).getPoints(24)), wireMat));
    }
  });

  // 11. REAL Alpha-Cutout Multi-Frond Palm Trees (Clifton, Mazar, Saddar!)
  const palmSpots: Array<{ x: number; z: number; scale: number }> = [];
  for (let x = -46; x <= 146; x += 14) {
    palmSpots.push({ x, z: BEACH_START_Z - 4 + (rng() - 0.5) * 2.5, scale: 0.9 + rng() * 0.35 });
  }
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    palmSpots.push({ x: 112 + Math.cos(ang) * 32, z: -108 + Math.sin(ang) * 32, scale: 0.85 + rng() * 0.3 });
  }
  [
    [13, -13],
    [50, -13],
    [13, -43],
    [50, -43],
    [-12, -40],
    [76, 12],
    [76, 44],
  ].forEach(([tx, tz]) => palmSpots.push({ x: tx, z: tz, scale: 0.95 + rng() * 0.25 }));

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x614935, bumpMap: textures.concreteBump, bumpScale: 0.14, roughness: 0.94 });
  const frondMat = new THREE.MeshStandardMaterial({
    map: textures.palmFrond,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.28, 7.2, 7), trunkMat, palmSpots.length);
  trunks.castShadow = true;
  const frondsPerTree = 6;
  const frondGeo = new THREE.PlaneGeometry(3.8, 1.85);
  frondGeo.translate(1.8, 0, 0);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length * frondsPerTree);

  palmSpots.forEach((p, idx) => {
    dummy.position.set(p.x, 3.5 * p.scale, p.z);
    dummy.rotation.set(0.05 * (rng() - 0.5), rng() * Math.PI, 0.05 * (rng() - 0.5));
    dummy.scale.set(p.scale, p.scale, p.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    const topY = 7.0 * p.scale;
    for (let f = 0; f < frondsPerTree; f++) {
      const fIdx = idx * frondsPerTree + f;
      const yaw = (f / frondsPerTree) * Math.PI * 2 + rng() * 0.3;
      dummy.position.set(p.x, topY, p.z);
      dummy.rotation.set(0.25, yaw, -0.32 - (f % 2) * 0.22);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      fronds.setMatrixAt(fIdx, dummy.matrix);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  fronds.computeBoundingSphere();
  root.add(trunks, fronds);

  // World Ocean boundary
  addCollider(colliders, 0, OCEAN_START_Z + 1, WORLD_LIMIT * 3, 2, 10, 'ocean');

  return {
    root,
    colliders,
    streetLampMats,
    emissiveFacadeMats,
    signEmissiveMats,
    glowSprites,
    signals,
    oceanMesh,
    roadMat: baseRoadMat,
    roadMats,
    updateOcean: (time: number) => {
      oceanUniforms.uTime.value = time;
    },
    setNightFactor: (factor: number) => {
      oceanUniforms.uNightFactor.value = factor;
      const lampIntensity = 0.2 + factor * 3.4;
      streetLampMats.forEach((m) => (m.emissiveIntensity = lampIntensity));
      emissiveFacadeMats.forEach((m) => (m.emissiveIntensity = 0.06 + factor * 0.95));
      signEmissiveMats.forEach((m) => (m.emissiveIntensity = 0.18 + factor * 1.15));
      const glowOp = 0.04 + factor * 0.44;
      glowSprites.forEach((s) => (s.material.opacity = glowOp));
    },
    setRainWetness: (rainFactor: number) => {
      const targetRough = THREE.MathUtils.lerp(0.92, 0.22, rainFactor);
      const targetMetal = THREE.MathUtils.lerp(0.06, 0.28, rainFactor);
      roadMats.forEach((m) => {
        m.roughness = targetRough;
        m.metalness = targetMetal;
      });
    },
    applyPhotographicTextures: (maps) => {
      if (maps.asphalt) {
        roadMats.forEach((m) => {
          const prev = m.map;
          const clone = maps.asphalt!.clone();
          clone.needsUpdate = true;
          if (prev) clone.repeat.copy(prev.repeat);
          clone.wrapS = THREE.RepeatWrapping;
          clone.wrapT = THREE.RepeatWrapping;
          m.map = clone;
          m.needsUpdate = true;
        });
      }
      if (maps.empressStone) {
        const clone = maps.empressStone.clone();
        clone.needsUpdate = true;
        clone.repeat.set(2.5, 1.5);
        clone.wrapS = THREE.RepeatWrapping;
        clone.wrapT = THREE.RepeatWrapping;
        empressBuild.stoneMat.map = clone;
        empressBuild.stoneMat.needsUpdate = true;
      }
      if (maps.colonialPlaster) {
        const clone = maps.colonialPlaster.clone();
        clone.needsUpdate = true;
        clone.repeat.set(2.0, 1.2);
        clone.wrapS = THREE.RepeatWrapping;
        clone.wrapT = THREE.RepeatWrapping;
        empressBuild.creamMat.map = clone;
        empressBuild.creamMat.needsUpdate = true;
      }
      if (maps.concrete) {
        const clone = maps.concrete.clone();
        clone.needsUpdate = true;
        clone.repeat.set(2.0, 2.0);
        clone.wrapS = THREE.RepeatWrapping;
        clone.wrapT = THREE.RepeatWrapping;
        concreteMat.map = clone;
        concreteMat.needsUpdate = true;
      }
      if (maps.sidewalk) {
        sidewalkMats.forEach((m) => {
          const clone = maps.sidewalk!.clone();
          clone.needsUpdate = true;
          clone.repeat.set(6, 6);
          clone.wrapS = THREE.RepeatWrapping;
          clone.wrapT = THREE.RepeatWrapping;
          m.map = clone;
          m.needsUpdate = true;
        });
      }
      if (maps.metalShutter) {
        const clone = maps.metalShutter.clone();
        clone.needsUpdate = true;
        clone.repeat.set(2.2, 1.2);
        clone.wrapS = THREE.RepeatWrapping;
        clone.wrapT = THREE.RepeatWrapping;
        saddarDetails.shutterMats.forEach((m) => {
          m.map = clone;
          m.color.setHex(0xffffff);
          m.needsUpdate = true;
        });
      }
    },
    replaceLandmarkWithGltf: (landmark: 'empress' | 'mazar', sceneObj: THREE.Object3D) => {
      if (landmark === 'empress') {
        root.remove(empressGroup);
        const wrapper = new THREE.Group();
        wrapper.position.set(32, 0, -28);
        const box = new THREE.Box3().setFromObject(sceneObj);
        const size = box.getSize(new THREE.Vector3());
        const scale = 34 / Math.max(size.x, size.z, 0.001);
        sceneObj.scale.setScalar(scale);
        const sb = new THREE.Box3().setFromObject(sceneObj);
        sceneObj.position.y -= sb.min.y;
        sceneObj.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        wrapper.add(sceneObj);
        empressGroup = wrapper;
        root.add(empressGroup);
      }
    },
    dispose: () => {
      empressBuild.clockDialTex.dispose();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}
