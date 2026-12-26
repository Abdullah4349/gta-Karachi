/**
 * World Partition 500×500 Unity-unit Sector Streamer (~2.5×2.5km on the ground at WORLD_GEO_SCALE 0.20), driven directly by OpenStreetMap roads,
 * building footprints, IndexedDB-cached live Overpass tiles, and imported GeoJSON.
 *
 * High-density Karachi urbanism:
 *   - Multi-style instanced facades (all ProceduralTexturePack facades + night emissive windows)
 *   - Road-hugging aligned streetfront buildings with Pakistani shop awnings & Urdu/English signs
 *   - Dense inner-block residential & commercial infill (~3-4× richer than flat sparse blocks)
 *   - Shipping container yards in Karachi Port / Keamari / Korangi industrial districts
 *   - Composite rooftop silhouettes (stairwells/parapets + cylindrical rooftop water tanks)
 *   - Streetlight poles with night-glow bulbs, roadside billboards, vendor umbrellas, jersey medians & palms
 */

import * as THREE from 'three';
import {
  getCoastlineZ,
  getWaterDepthAt,
  ImportedGeoDataset,
  isPointInCoastalWater,
  KARACHI_NEIGHBORHOODS,
  KarachiNeighborhood,
  LocalPoint,
  WORLD_GEO_SCALE,
  wgs84ToLocal,
} from './geoCoords';
import { isPointInFlyoverFootprint, isPointInRoundaboutArea } from './karachiStructures';
import { OsmKarachiStore, OsmRoadEdge } from './osmRoadData';
import { ProceduralTexturePack } from './textures';
import { CityCollider } from './types';

export const SECTOR_SIZE = 500;
const NEAR_RADIUS = 420;
const MID_RADIUS = 1050;
const UNLOAD_RADIUS = 1850;

export type SectorLod = 'near' | 'mid' | 'far';

export interface SectorStats {
  currentSectorKey: string;
  nearCount: number;
  midCount: number;
  farCount: number;
  unloadedTotal: number;
  activeColliders: number;
  estimatedMb: number;
  importedBuildings: number;
  importedRoads: number;
}

interface SectorBuildingData {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotationY: number;
  styleIdx: number;
  isRealFootprint: boolean;
  isStreetfront: boolean;
  tintHex: number;
  hasAwning: boolean;
  awningColor: number;
  hasTank: boolean;
}

interface SectorPropPlacement {
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  colorHex?: number;
}

export interface ChaiSpot {
  id: string;
  x: number;
  z: number;
}

interface SectorHandle {
  key: string;
  sx: number;
  sz: number;
  lod: SectorLod;
  group: THREE.Group;
  colliders: CityCollider[];
  chaiSpots: ChaiSpot[];
  colliderSynced: boolean;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

const MAZAR_POS = wgs84ToLocal(24.8754, 67.0409, WORLD_GEO_SCALE);
const EMPRESS_POS = wgs84ToLocal(24.8615, 67.0289, WORLD_GEO_SCALE);
const PORT_CRANE_POSITIONS = [
  wgs84ToLocal(24.8285, 66.9825, WORLD_GEO_SCALE),
  wgs84ToLocal(24.8270, 66.9890, WORLD_GEO_SCALE),
  wgs84ToLocal(24.8255, 66.9940, WORLD_GEO_SCALE),
];
const SEA_VIEW_PROM_RAW = wgs84ToLocal(24.7932, 67.0382, WORLD_GEO_SCALE);
const SEA_VIEW_PROM_POS = { x: SEA_VIEW_PROM_RAW.x, z: SEA_VIEW_PROM_RAW.z + 4 };
const AWNING_PALETTE = [0x155d47, 0x9b2c2c, 0x1d4e89, 0xd48c1c, 0x6b2d5c, 0x206a78];
const CONTAINER_COLORS = [0x9e2a2b, 0x1d4e89, 0x1e6045, 0xd97706, 0x475569];
const UMBRELLA_COLORS = [0xd9480f, 0x1971c2, 0x2b8a3e, 0xe67700, 0xa61e4d];

function hashSeed(sx: number, sz: number): number {
  const s = ((sx * 73856093) ^ (sz * 19349663) ^ 0x5f3759df) >>> 0;
  return (s % 2147483647) || 1337;
}

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getSectorKey(sx: number, sz: number): string {
  return `${sx},${sz}`;
}

function findDominantNeighborhood(cx: number, cz: number): KarachiNeighborhood {
  let best = KARACHI_NEIGHBORHOODS[0];
  let bestD = Infinity;
  for (const n of KARACHI_NEIGHBORHOODS) {
    const d = Math.hypot(n.x - cx, n.z - cz);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function isSegmentInBounds(a: LocalPoint, b: LocalPoint, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const mx = (a.x + b.x) * 0.5;
  const mz = (a.z + b.z) * 0.5;
  return mx >= minX && mx < maxX && mz >= minZ && mz < maxZ;
}

function sliceOwnedPolylines(
  points: LocalPoint[],
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): LocalPoint[][] {
  const runs: LocalPoint[][] = [];
  let cur: LocalPoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (isSegmentInBounds(a, b, minX, maxX, minZ, maxZ)) {
      if (cur.length === 0) cur.push(a);
      cur.push(b);
    } else if (cur.length >= 2) {
      runs.push(cur);
      cur = [];
    } else {
      cur = [];
    }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

function pickStyleForNeighborhood(nb: KarachiNeighborhood, rng: () => number, count: number): number {
  if (count <= 1) return 0;
  const r = rng();
  if (nb.style === 'commercial') {
    if (r < 0.36) return 2 % count;
    if (r < 0.62) return 7 % count;
    if (r < 0.80) return 1 % count;
    return Math.floor(rng() * count);
  }
  if (nb.style === 'colonial') {
    if (r < 0.35) return 0 % count;
    if (r < 0.62) return 1 % count;
    if (r < 0.82) return 5 % count;
    return Math.floor(rng() * count);
  }
  if (nb.style === 'coastal') {
    if (r < 0.4) return 3 % count;
    if (r < 0.72) return 2 % count;
    return Math.floor(rng() * count);
  }
  if (nb.style === 'industrial') {
    return (3 + Math.floor(rng() * 3)) % count;
  }
  // Dense residential: lively mix of apartment styles
  return Math.floor(rng() * count);
}

function pickTintForNeighborhood(nb: KarachiNeighborhood, rng: () => number): number {
  const pools: Record<KarachiNeighborhood['style'], number[]> = {
    colonial: [0xdcc9ab, 0xd4b692, 0xcab9a0, 0xdfd3bf, 0xc6a98a],
    commercial: [0xc4d3df, 0xd8d0c4, 0xb6c5d1, 0xcbd5dc, 0xe0d5c3],
    dense_residential: [0xdcc7ae, 0xcfb79b, 0xd2c3b4, 0xc2b3a3, 0xd9bfa4, 0xbec9c4],
    coastal: [0xe3e8eb, 0xe8dfd0, 0xd1dee3, 0xdcd2c2],
    industrial: [0xb6bcc2, 0xc2bfb7, 0xa8b0b8, 0xb8a99a],
    civic: [0xe2ddd2, 0xd8d1c4],
  };
  const pool = pools[nb.style] ?? pools.dense_residential;
  return pool[Math.floor(rng() * pool.length)];
}

function buildRibbonGeometry(
  points: LocalPoint[],
  width: number,
  y: number,
  sideOffset = 0,
  uvRepeatLength = 12,
  uvAcrossScale = 1
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumLen = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];

    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;

    const nx = -tz;
    const nz = tx;

    if (i > 0) {
      accumLen += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    }

    const cx = p.x + nx * sideOffset;
    const cz = p.z + nz * sideOffset;

    const lx = cx - nx * halfW;
    const lz = cz - nz * halfW;
    const rx = cx + nx * halfW;
    const rz = cz + nz * halfW;

    positions.push(lx, y, lz, rx, y, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    const vCoord = accumLen / uvRepeatLength;
    uvs.push(0, vCoord, uvAcrossScale, vCoord);

    if (i < points.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function buildDashedRibbonGeometry(
  points: LocalPoint[],
  width: number,
  y: number,
  sideOffset = 0,
  dashLen = 3.8,
  gapLen = 4.2
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const period = dashLen + gapLen;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1.5) continue;

    const tx = dx / segLen;
    const tz = dz / segLen;
    const nx = -tz;
    const nz = tx;

    for (let d = 0.5; d < segLen - 0.5; d += period) {
      const d0 = d;
      const d1 = Math.min(segLen - 0.25, d + dashLen);
      if (d1 - d0 < 1.0) break;

      const x0 = a.x + tx * d0 + nx * sideOffset;
      const z0 = a.z + tz * d0 + nz * sideOffset;
      const x1 = a.x + tx * d1 + nx * sideOffset;
      const z1 = a.z + tz * d1 + nz * sideOffset;

      positions.push(
        x0 - nx * halfW, y, z0 - nz * halfW,
        x0 + nx * halfW, y, z0 + nz * halfW,
        x1 - nx * halfW, y, z1 - nz * halfW,
        x1 + nx * halfW, y, z1 + nz * halfW
      );
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      indices.push(vertCount, vertCount + 1, vertCount + 2, vertCount + 1, vertCount + 3, vertCount + 2);
      vertCount += 4;
    }
  }

  if (vertCount === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function createRoadMarkingsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 256);
    ctx.fillStyle = 'rgba(245, 224, 178, 0.88)';
    ctx.fillRect(27, 22, 10, 96);
    ctx.fillRect(27, 150, 10, 86);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Repeats seamless textures by world-space instance scale inside InstancedMesh shaders
 * (no stretching over tall/wide buildings and no extra draw calls).
 */
function applyWorldTileUv(
  mat: THREE.MeshStandardMaterial,
  tileW: number,
  tileH: number,
  isWallBox: boolean,
  cacheKey: string
): THREE.MeshStandardMaterial {
  const tw = tileW.toFixed(3);
  const th = tileH.toFixed(3);
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    const scaleSnippet = isWallBox
      ? `
#ifdef USE_INSTANCING
  vec3 _iScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec2 _wTile = abs(normal.x) > 0.5
    ? vec2(_iScale.z / ${tw}, _iScale.y / ${th})
    : (abs(normal.z) > 0.5 ? vec2(_iScale.x / ${tw}, _iScale.y / ${th}) : vec2(_iScale.x / ${tw}, _iScale.z / ${tw}));
  #ifdef USE_MAP
    vMapUv *= _wTile;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv *= _wTile;
  #endif
  #ifdef USE_EMISSIVEMAP
    vEmissiveMapUv *= _wTile;
  #endif
#endif
`
      : `
#ifdef USE_INSTANCING
  vec2 _wTile = vec2(length(instanceMatrix[0].xyz) / ${tw}, length(instanceMatrix[1].xyz) / ${th});
  #ifdef USE_MAP
    vMapUv *= _wTile;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv *= _wTile;
  #endif
  #ifdef USE_EMISSIVEMAP
    vEmissiveMapUv *= _wTile;
  #endif
#endif
`;
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n${scaleSnippet}`);
  };
  return mat;
}

export class WorldStreamer {
  public readonly root = new THREE.Group();
  public readonly osmStore: OsmKarachiStore;
  private sectors = new Map<string, SectorHandle>();
  private textures: ProceduralTexturePack;
  private onSyncColliders: (bucketKey: string, colliders: CityCollider[]) => void;
  private onRemoveColliders: (bucketKey: string) => void;
  private unloadedTotal = 0;
  private lastCenterKey = '';
  private densityScale = 1.0;
  private lowQuality = false;
  private pendingRebuildKeys = new Set<string>();
  private buildQueue: Array<{ key: string; sx: number; sz: number; lod: SectorLod; dist: number }> = [];

  // Shared reusable geometries (disposed on dispose())
  private sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private sharedTankGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.4, 8);
  private sharedPoleGeo = new THREE.CylinderGeometry(0.08, 0.13, 6.2, 6);
  private sharedArmGeo = new THREE.BoxGeometry(1.7, 0.12, 0.12);
  private sharedBulbGeo = new THREE.SphereGeometry(0.18, 6, 6);
  private sharedTrunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 7.2, 6);
  private sharedCrownGeo = (() => {
    // 6-frond radial palm crown merged into ONE geometry for 1 draw call per sector!
    const fronds = 6;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const len = 3.2;
    const wid = 1.25;
    for (let f = 0; f < fronds; f++) {
      const ang = (f / fronds) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const droop = f % 2 === 0 ? -0.95 : -0.45;
      const base = f * 6;
      const pts: Array<[number, number, number, number, number]> = [
        [0, 0.12, -wid * 0.42, 0, 0],
        [0, 0.12, wid * 0.42, 0, 1],
        [len * 0.52, 0.52, -wid * 0.48, 0.5, 0],
        [len * 0.52, 0.52, wid * 0.48, 0.5, 1],
        [len, droop, -wid * 0.22, 1, 0],
        [len, droop, wid * 0.22, 1, 1],
      ];
      for (const [px, py, pz, u, v] of pts) {
        positions.push(px * cosA - pz * sinA, py, px * sinA + pz * cosA);
        normals.push(0, 1, 0);
        uvs.push(u, v);
      }
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3, base + 2, base + 4, base + 3, base + 3, base + 4, base + 5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  })();
  private sharedUmbrellaGeo = new THREE.ConeGeometry(1.8, 0.75, 8);
  private sharedUmbrellaPoleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.5, 5);
  private sharedBillboardFrameGeo = new THREE.BoxGeometry(9.6, 4.6, 0.4);
  private sharedBillboardPoleGeo = new THREE.CylinderGeometry(0.22, 0.3, 8.2, 6);
  private sharedShopSignGeo = new THREE.PlaneGeometry(5.6, 1.5);
  private sharedBillboardFaceGeo = new THREE.PlaneGeometry(9.1, 4.1);
  private sharedDividerGeo = new THREE.BoxGeometry(0.65, 0.78, 5.2);
  private sharedWireGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 4);
  private sharedZebraGeo = new THREE.PlaneGeometry(2.6, 0.52);
  private sharedSpeedBumpGeo = new THREE.BoxGeometry(1, 0.14, 0.85);
  private sharedGantryGeo = new THREE.BoxGeometry(18, 2.2, 0.45);
  private sharedShelterRoofGeo = new THREE.BoxGeometry(4.4, 0.18, 1.9);
  private sharedParkGeo = new THREE.PlaneGeometry(1, 1);
  private sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);

  // Shared materials
  private sharedRoadMat: THREE.MeshStandardMaterial;
  private sharedRoadMarkingMat: THREE.MeshBasicMaterial;
  private sharedCenterYellowMat: THREE.MeshBasicMaterial;
  private sharedLaneWhiteMat: THREE.MeshBasicMaterial;
  private sharedCurbMat: THREE.MeshStandardMaterial;
  private sharedSidewalkMat: THREE.MeshStandardMaterial;
  private sharedGroundMat: THREE.MeshStandardMaterial;
  private sharedMidMat: THREE.MeshStandardMaterial;
  private sharedFarMat: THREE.MeshBasicMaterial;
  private sharedRooftopMat: THREE.MeshStandardMaterial;
  private sharedTankMat: THREE.MeshStandardMaterial;
  private sharedAwningMat: THREE.MeshStandardMaterial;
  private sharedApronMat: THREE.MeshStandardMaterial;
  private sharedPoleMat: THREE.MeshStandardMaterial;
  private sharedBulbMat: THREE.MeshStandardMaterial;
  private sharedTrunkMat: THREE.MeshStandardMaterial;
  private sharedLeafMat: THREE.MeshStandardMaterial;
  private sharedUmbrellaMat: THREE.MeshStandardMaterial;
  private sharedDividerMat: THREE.MeshStandardMaterial;
  private sharedContainerMat: THREE.MeshStandardMaterial;
  private sharedWireMat: THREE.MeshBasicMaterial;
  private sharedZebraMat: THREE.MeshBasicMaterial;
  private sharedBumpMat: THREE.MeshStandardMaterial;
  private sharedGantryMat: THREE.MeshStandardMaterial;
  private sharedShelterMat: THREE.MeshStandardMaterial;
  private sharedWallMat: THREE.MeshStandardMaterial;
  private sharedParkMat: THREE.MeshStandardMaterial;
  private sharedCartMat: THREE.MeshStandardMaterial;
  private sharedDumpsterMat: THREE.MeshStandardMaterial;
  private sharedShopfrontMat: THREE.MeshStandardMaterial;
  private sharedAcMat: THREE.MeshStandardMaterial;
  private sharedBalconyMat: THREE.MeshStandardMaterial;
  private sharedLaundryMat: THREE.MeshStandardMaterial;
  private shopSignMats: THREE.MeshStandardMaterial[];
  private billboardMats: THREE.MeshStandardMaterial[];
  private markingTex: THREE.CanvasTexture;
  private facadeMats: THREE.MeshStandardMaterial[];
  private windowBayMats: THREE.MeshStandardMaterial[];
  private shopCellMats: THREE.MeshStandardMaterial[];

  private stats: SectorStats = {
    currentSectorKey: '0,0',
    nearCount: 0,
    midCount: 0,
    farCount: 0,
    unloadedTotal: 0,
    activeColliders: 0,
    estimatedMb: 18,
    importedBuildings: 0,
    importedRoads: 0,
  };

  constructor(
    textures: ProceduralTexturePack,
    osmStore: OsmKarachiStore,
    onSyncColliders: (bucketKey: string, colliders: CityCollider[]) => void,
    onRemoveColliders: (bucketKey: string) => void
  ) {
    this.textures = textures;
    this.osmStore = osmStore;
    this.onSyncColliders = onSyncColliders;
    this.onRemoveColliders = onRemoveColliders;

    this.markingTex = createRoadMarkingsTexture();

    this.sharedRoadMat = new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.asphaltRough,
      color: 0xc2c0ba,
      roughness: 0.92,
      metalness: 0.08,
      envMapIntensity: 1.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedApronMat = new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: textures.asphaltRough,
      color: 0xc2c0ba,
      roughness: 0.92,
      metalness: 0.08,
      envMapIntensity: 1.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedRoadMarkingMat = new THREE.MeshBasicMaterial({
      map: this.markingTex,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.sharedCenterYellowMat = new THREE.MeshBasicMaterial({
      color: 0xdfb142,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.sharedLaneWhiteMat = new THREE.MeshBasicMaterial({
      color: 0xe6e1d5,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.sharedCurbMat = new THREE.MeshStandardMaterial({
      map: textures.curbPainted,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xcbc3b5,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedSidewalkMat = new THREE.MeshStandardMaterial({
      map: textures.sidewalk,
      normalMap: textures.sidewalkNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0xbcb3a0,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedGroundMat = new THREE.MeshStandardMaterial({
      map: textures.concreteAlbedo,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0x7e725f,
      roughness: 0.96,
      metalness: 0.02,
    });
    this.sharedMidMat = new THREE.MeshStandardMaterial({
      map: textures.colonialPlaster,
      normalMap: textures.colonialNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0xa69b89,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.sharedFarMat = new THREE.MeshBasicMaterial({
      color: 0x908575,
    });
    this.sharedRooftopMat = new THREE.MeshStandardMaterial({
      map: textures.concreteAlbedo,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: 0x6b6459,
      roughness: 0.92,
      metalness: 0.05,
    });
    this.sharedTankMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8cb,
      roughness: 0.56,
      metalness: 0.14,
    });
    this.sharedAwningMat = new THREE.MeshStandardMaterial({
      map: textures.metalShutter,
      color: 0xe6e2da,
      roughness: 0.82,
      metalness: 0.12,
    });
    this.sharedPoleMat = new THREE.MeshStandardMaterial({
      color: 0x35393e,
      roughness: 0.58,
      metalness: 0.58,
    });
    this.sharedBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffb347,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    this.sharedTrunkMat = new THREE.MeshStandardMaterial({
      map: textures.palmBark,
      bumpMap: textures.palmBarkBump,
      bumpScale: 0.06,
      color: 0xc6b59f,
      roughness: 0.95,
    });
    this.sharedLeafMat = new THREE.MeshStandardMaterial({
      map: textures.palmFrond,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      color: 0xaebda0,
      roughness: 0.84,
      metalness: 0.02,
    });
    this.sharedUmbrellaMat = new THREE.MeshStandardMaterial({
      color: 0xd8d0c4,
      roughness: 0.84,
    });
    this.sharedDividerMat = new THREE.MeshStandardMaterial({
      map: textures.curbPainted,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xd2cbc0,
      roughness: 0.9,
    });
    this.sharedContainerMat = new THREE.MeshStandardMaterial({
      map: textures.containerMap,
      normalMap: textures.containerNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.56,
      metalness: 0.48,
      envMapIntensity: 1.25,
    });
    this.sharedWireMat = new THREE.MeshBasicMaterial({ color: 0x16181c });
    this.sharedZebraMat = new THREE.MeshBasicMaterial({
      color: 0xdcd6c8,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.sharedBumpMat = new THREE.MeshStandardMaterial({ color: 0xc9961d, roughness: 0.84 });
    this.sharedGantryMat = new THREE.MeshStandardMaterial({
      color: 0x14452e,
      emissive: 0x0a2e1c,
      emissiveIntensity: 0.22,
      roughness: 0.52,
    });
    this.sharedShelterMat = new THREE.MeshStandardMaterial({ color: 0x1a563d, roughness: 0.64, metalness: 0.22 });
    this.sharedWallMat = new THREE.MeshStandardMaterial({
      map: textures.concreteAlbedo,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0xa69882,
      roughness: 0.92,
    });
    this.sharedParkMat = new THREE.MeshStandardMaterial({ color: 0x3b5835, roughness: 0.96 });
    this.sharedCartMat = new THREE.MeshStandardMaterial({ color: 0xd2cabd, roughness: 0.82 });
    this.sharedDumpsterMat = new THREE.MeshStandardMaterial({ color: 0x264136, roughness: 0.68, metalness: 0.34 });
    this.sharedShopfrontMat = new THREE.MeshStandardMaterial({
      map: textures.shopfrontAtlas,
      normalMap: textures.shutterNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xd8d2c6,
      roughness: 0.78,
      metalness: 0.22,
    });
    this.sharedAcMat = new THREE.MeshStandardMaterial({
      color: 0xbcb8b0,
      roughness: 0.66,
      metalness: 0.32,
    });
    this.sharedBalconyMat = new THREE.MeshStandardMaterial({
      map: textures.concreteAlbedo,
      color: 0x9b9284,
      roughness: 0.94,
      metalness: 0.04,
    });
    this.sharedLaundryMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
    });

    // Wall mass materials: ONLY seamless plaster / concrete / stone tiled by world size (4.0m x 3.2m per floor)
    const wallSpecs = [
      { map: textures.colonialPlaster, normal: textures.colonialNormal, scale: 1.05 },
      { map: textures.concreteAlbedo, normal: textures.concreteNormal, scale: 1.1 },
      { map: textures.empressStone, normal: textures.empressNormal, scale: 1.25 },
    ];
    this.facadeMats = wallSpecs.map((spec, idx) =>
      applyWorldTileUv(
        new THREE.MeshStandardMaterial({
          map: spec.map,
          normalMap: spec.normal,
          normalScale: new THREE.Vector2(spec.scale, spec.scale),
          roughness: idx === 2 ? 0.82 : 0.9,
          metalness: 0.04,
        }),
        4.0,
        3.2,
        true,
        `wall_tile_${idx}`
      )
    );

    // Street-facing upper-floor facade planes (1 bay = 4.0m wide x 3.2m floor height, reflective glass skyscrapers!)
    this.windowBayMats = textures.windowBayTexs.map((tex, idx) => {
      const emTex = textures.windowBayEmissive[idx];
      const isModern = idx === 5;
      return applyWorldTileUv(
        new THREE.MeshStandardMaterial({
          map: tex,
          normalMap: isModern ? textures.shutterNormal : textures.concreteNormal,
          normalScale: new THREE.Vector2(isModern ? 0.45 : 0.85, isModern ? 0.45 : 0.85),
          emissive: emTex ? 0xffcc78 : 0x000000,
          emissiveMap: emTex ?? null,
          emissiveIntensity: 0.08,
          roughness: isModern ? 0.18 : 0.78,
          metalness: isModern ? 0.65 : 0.08,
          envMapIntensity: isModern ? 1.85 : 1.0,
        }),
        4.0,
        3.2,
        false,
        `win_bay_tile_${idx}`
      );
    });

    // Ground-floor repeating procedural single-bay shopfronts (1 bay = 4.5m wide x 3.6m tall)
    this.shopCellMats = textures.proceduralShopBays.map((tex, idx) =>
      applyWorldTileUv(
        new THREE.MeshStandardMaterial({
          map: tex,
          normalMap: textures.shutterNormal,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughness: 0.76,
          metalness: 0.22,
        }),
        4.5,
        3.6,
        false,
        `shop_cell_tile_${idx}`
      )
    );

    this.shopSignMats = textures.shopSigns.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xffe4aa,
          emissiveMap: tex,
          emissiveIntensity: 0.25,
          roughness: 0.45,
          side: THREE.DoubleSide,
        })
    );

    this.billboardMats = textures.billboards.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0xfff0cc,
          emissiveMap: tex,
          emissiveIntensity: 0.2,
          roughness: 0.38,
        })
    );

    this.osmStore.setOnTileUpdated((tileKey) => {
      this.pendingRebuildKeys.add(tileKey);
    });
  }

  public addImportedDataset(dataset: ImportedGeoDataset): void {
    this.osmStore.addImportedDataset(dataset);
    this.stats.importedBuildings += dataset.buildings.length;
    this.stats.importedRoads += dataset.roads.length;
    this.rebuildAllLoaded();
  }

  public setDensityScale(scale: number): void {
    const clamped = Math.max(0.45, Math.min(1.6, scale));
    if (Math.abs(clamped - this.densityScale) < 0.05) return;
    this.densityScale = clamped;
    this.rebuildAllLoaded();
  }

  public setLowQuality(isLow: boolean): void {
    if (this.lowQuality === isLow) return;
    this.lowQuality = isLow;
    this.rebuildAllLoaded();
  }

  public rebuildAllLoaded(): void {
    // Queue existing sectors for staggered rebuild (1 per frame) while keeping old meshes live until replaced
    for (const k of this.sectors.keys()) {
      this.pendingRebuildKeys.add(k);
    }
    this.lastCenterKey = '';
  }

  public applyAsphaltTexture(tex: THREE.Texture | null): void {
    if (!tex) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.sharedRoadMat.map = tex;
    this.sharedRoadMat.needsUpdate = true;
  }

  public applySidewalkTexture(tex: THREE.Texture | null): void {
    if (!tex) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.sharedSidewalkMat.map = tex;
    this.sharedSidewalkMat.needsUpdate = true;
  }

  public setRainWetness(rainFactor: number): void {
    this.sharedRoadMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, rainFactor);
    this.sharedRoadMat.metalness = THREE.MathUtils.lerp(0.06, 0.34, rainFactor);
    this.sharedRoadMat.color.setHex(rainFactor > 0.3 ? 0xa3a6ad : 0xd8d6d0);
  }

  public setNightFactor(factor: number): void {
    this.sharedBulbMat.emissiveIntensity = 0.2 + factor * 3.0;
    for (const m of this.windowBayMats) {
      if (m.emissiveMap) m.emissiveIntensity = 0.05 + factor * 0.9;
    }
    for (const m of this.shopSignMats) {
      m.emissiveIntensity = 0.22 + factor * 1.1;
    }
    for (const m of this.billboardMats) {
      m.emissiveIntensity = 0.15 + factor * 0.95;
    }
  }

  public update(playerX: number, playerZ: number, preloadNeighbors = true): void {
    const csx = Math.round(playerX / SECTOR_SIZE);
    const csz = Math.round(playerZ / SECTOR_SIZE);
    const centerKey = getSectorKey(csx, csz);

    if (preloadNeighbors && centerKey !== this.lastCenterKey) {
      this.lastCenterKey = centerKey;
      // Offline-first preload of neighboring bundled Karachi OSM sectors (never triggers Overpass).
      for (let pdx = -1; pdx <= 1; pdx++) {
        for (let pdz = -1; pdz <= 1; pdz++) {
          void this.osmStore.loadBundledSector(csx + pdx, csz + pdz);
        }
      }
    }

    const activeRadiusSectors = 3;
    const nearRadius = this.lowQuality ? 260 : NEAR_RADIUS;
    const queuedKeys = new Set<string>();
    const nextQueue: Array<{ key: string; sx: number; sz: number; lod: SectorLod; dist: number }> = [];

    for (let dx = -activeRadiusSectors; dx <= activeRadiusSectors; dx++) {
      for (let dz = -activeRadiusSectors; dz <= activeRadiusSectors; dz++) {
        const sx = csx + dx;
        const sz = csz + dz;
        const key = getSectorKey(sx, sz);

        const cx = sx * SECTOR_SIZE;
        const cz = sz * SECTOR_SIZE;
        if (cz - SECTOR_SIZE * 0.5 > getCoastlineZ(cx) + 140) continue;

        const dist = Math.hypot(cx - playerX, cz - playerZ);
        const desiredLod: SectorLod =
          dist <= nearRadius + SECTOR_SIZE * 0.48
            ? 'near'
            : dist <= MID_RADIUS + SECTOR_SIZE * 0.5
              ? 'mid'
              : 'far';

        const existing = this.sectors.get(key);
        const needsRebuild = this.pendingRebuildKeys.has(key);
        if (!existing || existing.lod !== desiredLod || needsRebuild) {
          if (!queuedKeys.has(key)) {
            queuedKeys.add(key);
            nextQueue.push({ key, sx, sz, lod: desiredLod, dist });
          }
        }
      }
    }

    // Build AT MOST ONE sector per frame (closest first), keeping old sector live until replacement finishes.
    if (nextQueue.length > 0) {
      nextQueue.sort((a, b) => a.dist - b.dist);
      this.buildQueue = nextQueue;
      const item = this.buildQueue.shift()!;
      const old = this.sectors.get(item.key);
      const built = this.buildSector(item.sx, item.sz, item.lod);
      this.sectors.set(item.key, built);
      this.root.add(built.group);
      if (item.lod === 'near' && built.colliders.length > 0) {
        this.onSyncColliders(`sector_${item.key}`, built.colliders);
        built.colliderSynced = true;
      } else if (old?.colliderSynced) {
        this.onRemoveColliders(`sector_${item.key}`);
      }
      if (old) {
        // Never remove colliders for the same key after syncing the replacement sector
        this.disposeSector(old, false);
      }
      this.pendingRebuildKeys.delete(item.key);
    } else {
      this.buildQueue = [];
    }

    let nearCount = 0;
    let midCount = 0;
    let farCount = 0;
    let activeColliders = 0;
    for (const [key, sector] of this.sectors.entries()) {
      const dist = Math.hypot(sector.sx * SECTOR_SIZE - playerX, sector.sz * SECTOR_SIZE - playerZ);
      if (dist > UNLOAD_RADIUS) {
        this.disposeSector(sector);
        this.sectors.delete(key);
        this.pendingRebuildKeys.delete(key);
        this.unloadedTotal++;
        continue;
      }
      if (sector.lod === 'near') {
        nearCount++;
        activeColliders += sector.colliders.length;
      } else if (sector.lod === 'mid') {
        midCount++;
      } else {
        farCount++;
      }
    }

    const totalLoaded = this.sectors.size;
    this.stats = {
      ...this.stats,
      currentSectorKey: centerKey,
      nearCount,
      midCount,
      farCount,
      unloadedTotal: this.unloadedTotal,
      activeColliders,
      estimatedMb: Math.round((totalLoaded * 2.8 + nearCount * 3.1 + 20) * 10) / 10,
    };
  }

  private renderRoadList(
    roads: OsmRoadEdge[],
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    lod: SectorLod,
    group: THREE.Group,
    geometries: THREE.BufferGeometry[]
  ): void {
    const renderedJunctions = new Set<string>();
    const maxRoads = lod === 'near' ? (this.lowQuality ? 160 : 240) : lod === 'mid' ? 140 : 85;
    const priorityOf = (hw: OsmRoadEdge['highway']) =>
      hw === 'motorway' || hw === 'trunk'
        ? 0
        : hw === 'primary'
          ? 1
          : hw === 'secondary'
            ? 2
            : hw === 'tertiary'
              ? 3
              : hw === 'residential'
                ? 4
                : hw === 'service'
                  ? 5
                  : 6;

    const sortedRoads = roads
      .filter((road) => {
        if (lod === 'far' && (road.highway === 'residential' || road.highway === 'service' || road.highway === 'footway')) {
          return false;
        }
        if (lod === 'mid' && (road.highway === 'service' || road.highway === 'footway')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => priorityOf(a.highway) - priorityOf(b.highway));

    let renderedCount = 0;
    for (const road of sortedRoads) {
      if (renderedCount >= maxRoads) break;

      const ownedRuns = sliceOwnedPolylines(road.points, minX, maxX, minZ, maxZ);
      if (ownedRuns.length === 0) continue;
      renderedCount++;

      const isFootway = road.highway === 'footway';
      const roadY = road.bridge ? 0.22 : isFootway ? 0.05 : 0.068;
      const uvAcross = Math.max(1, road.width / 7.5);

      // 1. Sub-layer pedestrian sidewalks (y=0.032) & granite curbs (y=0.048) placed BELOW asphalt (y=0.068)
      //    so crossing streets seamlessly interrupt curbs/sidewalks at every intersection with zero z-fighting.
      if (lod === 'near' && !isFootway && !road.bridge && road.width >= 7.5) {
        for (const pts of ownedRuns) {
          const swBedGeo = buildRibbonGeometry(pts, road.width + 6.0, 0.032, 0, 8, Math.max(2, (road.width + 6.0) / 3.0));
          if (swBedGeo) {
            const sm = new THREE.Mesh(swBedGeo, this.sharedSidewalkMat);
            sm.receiveShadow = true;
            group.add(sm);
            geometries.push(swBedGeo);
          }
          const curbBedGeo = buildRibbonGeometry(pts, road.width + 0.85, 0.048, 0, 8, 1);
          if (curbBedGeo) {
            const cm = new THREE.Mesh(curbBedGeo, this.sharedCurbMat);
            cm.receiveShadow = true;
            group.add(cm);
            geometries.push(curbBedGeo);
          }
        }
      }

      // 2. Asphalt carriageway ribbon + smooth circular corner/junction aprons
      for (const pts of ownedRuns) {
        const roadGeo = buildRibbonGeometry(pts, road.width, roadY, 0, isFootway ? 8 : 10, isFootway ? 1 : uvAcross);
        if (roadGeo) {
          const roadMesh = new THREE.Mesh(roadGeo, isFootway ? this.sharedSidewalkMat : this.sharedRoadMat);
          roadMesh.receiveShadow = lod === 'near';
          group.add(roadMesh);
          geometries.push(roadGeo);
        }
      }
      if (isFootway) continue;

      if (lod !== 'far') {
        for (const p of road.points) {
          if (p.x < minX || p.x >= maxX || p.z < minZ || p.z >= maxZ) continue;
          const jKey = `${Math.round(p.x / 2)},${Math.round(p.z / 2)}`;
          if (renderedJunctions.has(jKey)) continue;
          renderedJunctions.add(jKey);
          const capGeo = new THREE.CircleGeometry(road.width * 0.51, 14);
          capGeo.rotateX(-Math.PI / 2);
          const cap = new THREE.Mesh(capGeo, this.sharedApronMat);
          cap.position.set(p.x, roadY - 0.002, p.z);
          cap.receiveShadow = lod === 'near';
          group.add(cap);
          geometries.push(capGeo);
        }
      }

      // 3. Crisp lane markings, double-yellow boulevard dividers, and raised expressway medians
      if (lod === 'near' && road.width >= 7.5) {
        const isExpressway = road.width >= 17.5;
        const isBoulevard = road.width >= 14.5 && road.width < 17.5;

        for (const pts of ownedRuns) {
          if (isExpressway) {
            const medianGeo = buildRibbonGeometry(pts, 0.84, roadY + 0.075, 0, 6, 1);
            if (medianGeo) {
              const mm = new THREE.Mesh(medianGeo, this.sharedCurbMat);
              mm.receiveShadow = true;
              group.add(mm);
              geometries.push(medianGeo);
            }
            const laneOffset = road.width * 0.24;
            for (const s of [-1, 1]) {
              const laneDash = buildDashedRibbonGeometry(pts, 0.2, roadY + 0.015, laneOffset * s, 4.0, 4.6);
              if (laneDash) {
                group.add(new THREE.Mesh(laneDash, this.sharedLaneWhiteMat));
                geometries.push(laneDash);
              }
            }
          } else if (isBoulevard) {
            for (const s of [-1, 1]) {
              const centerDouble = buildRibbonGeometry(pts, 0.16, roadY + 0.015, 0.22 * s, 10, 1);
              if (centerDouble) {
                group.add(new THREE.Mesh(centerDouble, this.sharedCenterYellowMat));
                geometries.push(centerDouble);
              }
            }
            const laneOffset = road.width * 0.25;
            for (const s of [-1, 1]) {
              const laneDash = buildDashedRibbonGeometry(pts, 0.18, roadY + 0.014, laneOffset * s, 3.6, 4.4);
              if (laneDash) {
                group.add(new THREE.Mesh(laneDash, this.sharedLaneWhiteMat));
                geometries.push(laneDash);
              }
            }
          } else if (road.width >= 8.0) {
            const centerDash = buildDashedRibbonGeometry(pts, 0.22, roadY + 0.014, 0, 3.6, 4.2);
            if (centerDash) {
              group.add(new THREE.Mesh(centerDash, this.sharedCenterYellowMat));
              geometries.push(centerDash);
            }
          }

          if (road.width >= 11.5) {
            const edgeOffset = road.width * 0.5 - 0.35;
            for (const s of [-1, 1]) {
              const edgeLine = buildRibbonGeometry(pts, 0.15, roadY + 0.013, edgeOffset * s, 10, 1);
              if (edgeLine) {
                group.add(new THREE.Mesh(edgeLine, this.sharedLaneWhiteMat));
                geometries.push(edgeLine);
              }
            }
          }
        }
      }
    }
  }

  private buildSector(sx: number, sz: number, lod: SectorLod): SectorHandle {
    const key = getSectorKey(sx, sz);
    const cx = sx * SECTOR_SIZE;
    const cz = sz * SECTOR_SIZE;
    const minX = cx - SECTOR_SIZE * 0.5;
    const maxX = cx + SECTOR_SIZE * 0.5;
    const minZ = cz - SECTOR_SIZE * 0.5;
    const maxZ = cz + SECTOR_SIZE * 0.5;

    const group = new THREE.Group();
    group.name = `osm_sector_${key}_${lod}`;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const colliders: CityCollider[] = [];

    // Fetch real OSM parks/water first so sector terrain carves realistic coastal & creek basins
    const osmParks = this.osmStore.getParksInBounds(minX, maxX, minZ, maxZ);
    const osmWater = this.osmStore.getWaterInBounds(minX, maxX, minZ, maxZ);
    const pointInPoly = (px: number, pz: number, poly: Array<{ x: number; z: number }>) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, zi = poly[i].z;
        const xj = poly[j].x, zj = poly[j].z;
        if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-6) + xi) {
          inside = !inside;
        }
      }
      return inside;
    };

    // Subdivided ground terrain carved cleanly below sea/harbor/creek water levels
    const gGeo = new THREE.PlaneGeometry(SECTOR_SIZE, SECTOR_SIZE, 14, 14);
    gGeo.rotateX(-Math.PI / 2);
    const gPos = gGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gPos.count; i++) {
      const vx = cx + gPos.getX(i);
      const vz = cz + gPos.getZ(i);
      let depth = getWaterDepthAt(vx, vz);
      if (depth <= 0 && osmWater.length > 0) {
        for (const wt of osmWater) {
          if (pointInPoly(vx, vz, wt.polygon)) {
            depth = 1.25;
            break;
          }
        }
      }
      if (depth > 0) {
        gPos.setY(i, -Math.max(0.45, depth));
      } else {
        gPos.setY(i, -0.05);
      }
    }
    gGeo.computeVertexNormals();
    gGeo.computeBoundingSphere();
    const ground = new THREE.Mesh(gGeo, this.sharedGroundMat);
    ground.position.set(cx, 0, cz);
    ground.receiveShadow = lod === 'near';
    group.add(ground);
    geometries.push(gGeo);

    // Ensure sparse pockets & outer neighborhoods have cohesive local connecting streets before rendering
    this.osmStore.synthesizeSectorLocalGrid(sx, sz, SECTOR_SIZE);
    const roads = this.osmStore.getRoadsInBounds(minX - 60, maxX + 60, minZ - 60, maxZ + 60);
    this.renderRoadList(roads, minX, maxX, minZ, maxZ, lod, group, geometries);

    const nb = findDominantNeighborhood(cx, cz);
    const rng = makeRng(hashSeed(sx, sz));
    const facadeCount = this.facadeMats.length;
    const bldgs: SectorBuildingData[] = [];

    const poles: SectorPropPlacement[] = [];
    const trees: SectorPropPlacement[] = [];
    const umbrellas: SectorPropPlacement[] = [];
    const dividers: SectorPropPlacement[] = [];
    const billboardSpots: SectorPropPlacement[] = [];
    const shopSignSpots: Array<{ x: number; y: number; z: number; rotY: number; matIdx: number }> = [];
    const containerSpots: SectorPropPlacement[] = [];
    const wireSpans: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
    const shelters: SectorPropPlacement[] = [];
    const carts: SectorPropPlacement[] = [];
    const chaiSets: SectorPropPlacement[] = [];
    const dumpsters: SectorPropPlacement[] = [];
    const bumps: Array<{ x: number; z: number; rotY: number; w: number }> = [];
    const zebras: Array<{ x: number; z: number; rotY: number; w: number }> = [];
    const gantries: Array<{ x: number; z: number; rotY: number }> = [];
    const parks: Array<{ x: number; z: number; w: number; d: number }> = [];
    const walls: Array<{ x: number; z: number; w: number; d: number; rotY: number }> = [];

    const isProtectedPlaza = (x: number, z: number, pad = 0) => {
      if (
        Math.hypot(x - EMPRESS_POS.x, z - EMPRESS_POS.z) < 28 + pad ||
        Math.hypot(x - MAZAR_POS.x, z - MAZAR_POS.z) < 42 + pad ||
        isPointInRoundaboutArea(x, z, 3 + pad) !== null ||
        isPointInFlyoverFootprint(x, z, 3.5 + pad * 0.4, 3 + pad * 0.4) !== null
      ) {
        return true;
      }
      for (const cp of PORT_CRANE_POSITIONS) {
        if (Math.hypot(x - cp.x, z - cp.z) < 15 + pad) return true;
      }
      // Sea View Promenade (rotated -0.22 rad, 320m x 12m boardwalk)
      const dxp = x - SEA_VIEW_PROM_POS.x;
      const dzp = z - SEA_VIEW_PROM_POS.z;
      if (Math.abs(dxp) < 175 && Math.abs(dzp) < 45) {
        const cosP = Math.cos(0.22);
        const sinP = Math.sin(0.22);
        const lx = dxp * cosP + dzp * sinP;
        const lz = -dxp * sinP + dzp * cosP;
        if (Math.abs(lx) < 164 + pad && Math.abs(lz) < 8 + pad) return true;
      }
      return false;
    };

    // 0. Real OSM parks & water polygons (respect green spaces & ponds/harbours)
    const isProtectedOpenSpace = (x: number, z: number) => {
      if (isPointInCoastalWater(x, z, 6)) return true;
      for (const pk of osmParks) {
        if (pointInPoly(x, z, pk.polygon)) return true;
      }
      for (const wt of osmWater) {
        if (pointInPoly(x, z, wt.polygon)) return true;
      }
      return false;
    };

    if (lod !== 'far' && (osmParks.length > 0 || osmWater.length > 0)) {
      const addPolyPatch = (poly: Array<{ x: number; z: number }>, mat: THREE.Material, y: number) => {
        if (poly.length < 3) return;
        const shape = new THREE.Shape();
        shape.moveTo(poly[0].x, -poly[0].z);
        for (let i = 1; i < poly.length; i++) shape.lineTo(poly[i].x, -poly[i].z);
        shape.closePath();
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = y;
        mesh.receiveShadow = lod === 'near';
        group.add(mesh);
        geometries.push(geo);
      };
      if (osmParks.length > 0) {
        const parkMat = new THREE.MeshStandardMaterial({ color: 0x38663b, roughness: 0.96, metalness: 0.0 });
        materials.push(parkMat);
        for (const pk of osmParks.slice(0, lod === 'near' ? 45 : 18)) {
          addPolyPatch(pk.polygon, parkMat, 0.015);
        }
      }
      if (osmWater.length > 0) {
        const waterMat = new THREE.MeshStandardMaterial({ color: 0x11637a, roughness: 0.16, metalness: 0.42 });
        materials.push(waterMat);
        for (const wt of osmWater.slice(0, 14)) {
          addPolyPatch(wt.polygon, waterMat, -0.04);
        }
      }
    }

    // Spatial deduplication helpers so buildings and roadside props NEVER duplicate/stack
    const bldgCells = new Map<string, Array<{ x: number; z: number; hw: number; hd: number }>>();
    const bldgOverlapFree = (x: number, z: number, w: number, d: number, pad = -0.35): boolean => {
      const hw = w * 0.5;
      const hd = d * 0.5;
      const span = Math.max(hw, hd);
      const cell = 32;
      const cx0 = Math.floor((x - span - 20) / cell);
      const cx1 = Math.floor((x + span + 20) / cell);
      const cz0 = Math.floor((z - span - 20) / cell);
      const cz1 = Math.floor((z + span + 20) / cell);
      for (let gx = cx0; gx <= cx1; gx++) {
        for (let gz = cz0; gz <= cz1; gz++) {
          const list = bldgCells.get(`${gx},${gz}`);
          if (!list) continue;
          for (const o of list) {
            // Fast bounding separation check (prevents duplicate/overlapping boxes)
            if (Math.abs(x - o.x) < (hw + o.hw) * 0.72 + pad && Math.abs(z - o.z) < (hd + o.hd) * 0.72 + pad) {
              return false;
            }
          }
        }
      }
      return true;
    };
    const registerBuilding = (b: SectorBuildingData) => {
      bldgs.push(b);
      const cell = 32;
      const gx = Math.floor(b.x / cell);
      const gz = Math.floor(b.z / cell);
      const key2 = `${gx},${gz}`;
      const list = bldgCells.get(key2) ?? [];
      list.push({ x: b.x, z: b.z, hw: b.w * 0.5, hd: b.d * 0.5 });
      bldgCells.set(key2, list);
    };

    const propCells = new Map<string, Array<{ x: number; z: number }>>();
    const isPropSpotFree = (x: number, z: number, minSep = 3.2): boolean => {
      const cell = 12;
      const gx = Math.floor(x / cell);
      const gz = Math.floor(z / cell);
      const minSq = minSep * minSep;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = propCells.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (const p of list) {
            const ddx = x - p.x;
            const ddz = z - p.z;
            if (ddx * ddx + ddz * ddz < minSq) return false;
          }
        }
      }
      return true;
    };
    const markPropSpot = (x: number, z: number) => {
      const cell = 12;
      const key2 = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
      const list = propCells.get(key2) ?? [];
      list.push({ x, z });
      propCells.set(key2, list);
    };

    // 1. Real OSM / GeoJSON footprints: trim overhanging edges cleanly off roads instead of deleting blocks!
    const allRealFootprints = this.osmStore.getBuildingsInBounds(minX, maxX, minZ, maxZ);
    const maxReal = lod === 'near' ? (this.lowQuality ? 170 : 280) : lod === 'mid' ? 120 : 60;
    const seenRealIds = new Set<string>();
    const sortedReal = [...allRealFootprints].sort((a, b) => b.w * b.d - a.w * a.d);
    let realPlacedCount = 0;
    for (const fp of sortedReal) {
      if (realPlacedCount >= maxReal) break;
      if (seenRealIds.has(fp.id)) continue;
      seenRealIds.add(fp.id);
      if (isProtectedPlaza(fp.x, fp.z, 4)) continue;
      if (isPointInCoastalWater(fp.x, fp.z, 8)) continue;
      const fitted = this.osmStore.fitOrientedBoxClearOfRoads(fp.x, fp.z, fp.w, fp.d, fp.rotationY, 0.35, 4.0);
      if (!fitted) continue;
      if (isProtectedPlaza(fitted.x, fitted.z, 4)) continue;
      if (isPointInCoastalWater(fitted.x, fitted.z, 6)) continue;
      if (!bldgOverlapFree(fitted.x, fitted.z, fitted.w, fitted.d, -0.5)) continue;
      realPlacedCount++;
      registerBuilding({
        x: fitted.x,
        z: fitted.z,
        w: fitted.w,
        d: fitted.d,
        h: fp.h,
        rotationY: fp.rotationY,
        styleIdx: pickStyleForNeighborhood(nb, rng, facadeCount),
        isRealFootprint: true,
        isStreetfront: false,
        tintHex: pickTintForNeighborhood(nb, rng),
        hasAwning: fp.styleHint === 'commercial' && rng() > 0.4,
        awningColor: AWNING_PALETTE[Math.floor(rng() * AWNING_PALETTE.length)],
        hasTank: rng() > 0.35,
      });
    }

    // 2. ROAD-HUGGING buildings, streetlights, trees, awnings, billboards & Urdu signs!
    // Accumulates arc-length across the ENTIRE road polyline so short curved segments
    // never get skipped and spacing stays continuous across segment vertices.
    if (lod === 'near' || lod === 'mid') {
      const roadSampleStep = lod === 'near' ? 20 : 38;
      for (const road of roads) {
        if (road.points.length < 2) continue;
        if (road.highway === 'footway' || road.highway === 'service') continue;
        const isMajor = road.highway === 'motorway' || road.highway === 'trunk' || road.highway === 'primary';
        let accumDist = 0;
        let nextSampleDist = roadSampleStep * 0.5;
        let sampleIdx = 0;
        const lastPoleBySide: Record<1 | -1, { x: number; z: number } | null> = { 1: null, [-1]: null };
        const roadFrontsBySide: Record<1 | -1, Array<SectorBuildingData & { roadDist: number }>> = { 1: [], [-1]: [] };

        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i];
          const b = road.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.01) continue;

          const segStart = accumDist;
          const segEnd = accumDist + len;
          accumDist = segEnd;

          const tx = dx / len;
          const tz = dz / len;
          const nx = -tz;
          const nz = tx;
          const roadRotY = Math.atan2(dx, dz);

          while (nextSampleDist <= segEnd) {
            const localDist = nextSampleDist - segStart;
            const s = sampleIdx++;
            nextSampleDist += roadSampleStep;

            const px = a.x + tx * localDist;
            const pz = a.z + tz * localDist;
            if (px < minX || px >= maxX || pz < minZ || pz >= maxZ) continue;
            if (isPointInCoastalWater(px, pz, 8)) continue;

            // Streetlights, overhead power wires, bus stops, carts, chai tables, zebras & boulevard trees
            // Every roadside prop checks clearance against ALL intersecting/parallel roads AND deduplicates overlaps.
            if (lod === 'near') {
              const side: 1 | -1 = s % 2 === 0 ? 1 : -1;
              const curbD = road.width * 0.5 + 2.8;
              const lx = px + nx * curbD * side;
              const lz = pz + nz * curbD * side;
              const prevPole = lastPoleBySide[side];
              if (
                !isProtectedPlaza(lx, lz, 4) &&
                !isPointInCoastalWater(lx, lz, 5) &&
                !this.osmStore.isNearAnyRoad(lx, lz, 1.6) &&
                isPropSpotFree(lx, lz, 4.0)
              ) {
                markPropSpot(lx, lz);
                poles.push({
                  x: lx,
                  z: lz,
                  rotY: roadRotY + (side > 0 ? Math.PI : 0),
                });
                // Tangled Karachi overhead power wires linking consecutive same-side poles (near LOD only, skipped on low preset)
                if (!this.lowQuality && prevPole && Math.hypot(lx - prevPole.x, lz - prevPole.z) < 42 && wireSpans.length < 48) {
                  wireSpans.push({ ax: prevPole.x, az: prevPole.z, bx: lx, bz: lz });
                }
                lastPoleBySide[side] = { x: lx, z: lz };
              }

              if (rng() < (isMajor ? 0.58 : 0.36) * Math.min(1.25, this.densityScale)) {
                const txPos = px - nx * (curbD + 0.8) * side;
                const tzPos = pz - nz * (curbD + 0.8) * side;
                if (
                  !isProtectedPlaza(txPos, tzPos, 4) &&
                  !isPointInCoastalWater(txPos, tzPos, 5) &&
                  !this.osmStore.isNearAnyRoad(txPos, tzPos, 1.8) &&
                  isPropSpotFree(txPos, tzPos, 4.5) &&
                  bldgOverlapFree(txPos, tzPos, 2.0, 2.0, 0.5)
                ) {
                  markPropSpot(txPos, tzPos);
                  trees.push({ x: txPos, z: tzPos, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.6 });
                }
              }

              // Vendor umbrellas near bustling bazaars & coastal promenades
              if ((nb.style === 'colonial' || nb.style === 'coastal') && rng() < 0.2 * this.densityScale) {
                const ux = px + nx * (curbD + 1.4) * side;
                const uz = pz + nz * (curbD + 1.4) * side;
                if (
                  !isProtectedPlaza(ux, uz, 4) &&
                  !isPointInCoastalWater(ux, uz, 5) &&
                  !this.osmStore.isNearAnyRoad(ux, uz, 2.2) &&
                  isPropSpotFree(ux, uz, 3.8) &&
                  bldgOverlapFree(ux, uz, 2.0, 2.0, 0.5)
                ) {
                  markPropSpot(ux, uz);
                  umbrellas.push({
                    x: ux,
                    z: uz,
                    rotY: 0,
                    colorHex: UMBRELLA_COLORS[Math.floor(rng() * UMBRELLA_COLORS.length)],
                  });
                }
              }

              // Fruit / sabzi pushcarts (thelas) tucked off the carriageway
              if (nb.style !== 'industrial' && rng() < 0.14 * this.densityScale && carts.length < 14) {
                const cx2 = px + nx * (road.width * 0.5 + 2.6) * side;
                const cz2 = pz + nz * (road.width * 0.5 + 2.6) * side;
                if (
                  !isProtectedPlaza(cx2, cz2, 3) &&
                  !isPointInCoastalWater(cx2, cz2, 6) &&
                  !this.osmStore.isNearAnyRoad(cx2, cz2, 2.0) &&
                  isPropSpotFree(cx2, cz2, 3.5) &&
                  bldgOverlapFree(cx2, cz2, 2.2, 2.2, 0.5)
                ) {
                  markPropSpot(cx2, cz2);
                  carts.push({
                    x: cx2,
                    z: cz2,
                    rotY: roadRotY,
                    colorHex: [0xc2410c, 0x15803d, 0xb45309, 0xbe123c][Math.floor(rng() * 4)],
                  });
                }
              }

              // Roadside chai dhaba seating clusters
              if ((nb.style === 'colonial' || nb.style === 'dense_residential' || nb.style === 'coastal') && rng() < 0.12 * this.densityScale && chaiSets.length < 12) {
                const dx2 = px - nx * (road.width * 0.5 + 3.2) * side;
                const dz2 = pz - nz * (road.width * 0.5 + 3.2) * side;
                if (
                  !isProtectedPlaza(dx2, dz2, 4) &&
                  !isPointInCoastalWater(dx2, dz2, 6) &&
                  !this.osmStore.isNearAnyRoad(dx2, dz2, 2.4) &&
                  isPropSpotFree(dx2, dz2, 3.6) &&
                  bldgOverlapFree(dx2, dz2, 2.0, 2.0, 0.5)
                ) {
                  markPropSpot(dx2, dz2);
                  chaiSets.push({ x: dx2, z: dz2, rotY: roadRotY });
                }
              }

              // Bus stop shelters on primary/secondary corridors (well clear of cross-streets)
              if ((road.highway === 'primary' || road.highway === 'secondary') && s % 6 === 2 && shelters.length < 6) {
                const sx2 = px + nx * (road.width * 0.5 + 3.4) * side;
                const sz2 = pz + nz * (road.width * 0.5 + 3.4) * side;
                if (
                  !isProtectedPlaza(sx2, sz2, 6) &&
                  !isPointInCoastalWater(sx2, sz2, 6) &&
                  !this.osmStore.isNearAnyRoad(sx2, sz2, 2.8) &&
                  isPropSpotFree(sx2, sz2, 6.0) &&
                  bldgOverlapFree(sx2, sz2, 4.0, 1.5, 0.5)
                ) {
                  markPropSpot(sx2, sz2);
                  shelters.push({ x: sx2, z: sz2, rotY: roadRotY });
                }
              }

              // Dumpsters tucked well behind sidewalks
              if (rng() < 0.1 * this.densityScale && dumpsters.length < 14) {
                const bx2 = px + nx * (road.width * 0.5 + 3.2) * side;
                const bz2 = pz + nz * (road.width * 0.5 + 3.2) * side;
                if (
                  !isProtectedPlaza(bx2, bz2, 3) &&
                  !isPointInCoastalWater(bx2, bz2, 5) &&
                  !this.osmStore.isNearAnyRoad(bx2, bz2, 2.2) &&
                  isPropSpotFree(bx2, bz2, 3.4) &&
                  bldgOverlapFree(bx2, bz2, 2.0, 2.0, 0.5)
                ) {
                  markPropSpot(bx2, bz2);
                  dumpsters.push({ x: bx2, z: bz2, rotY: roadRotY });
                }
              }

              // Subtle speed breakers on residential streets away from intersections, flyovers & roundabouts
              if (
                road.highway === 'residential' &&
                s > 0 &&
                s % 5 === 2 &&
                !road.bridge &&
                bumps.length < 10 &&
                !isPointInRoundaboutArea(px, pz, 4) &&
                !isPointInFlyoverFootprint(px, pz, 3, 4)
              ) {
                bumps.push({ x: px, z: pz, rotY: roadRotY, w: road.width * 0.88 });
              }

              // Zebra crosswalk stripes cleanly set back from road approaches, roundabouts & flyovers
              if (s === 0 && road.width >= 9 && !road.bridge && zebras.length < 24) {
                const zOff = localDist < len - 6 ? 4.5 : 0;
                const zx = px + tx * zOff;
                const zz = pz + tz * zOff;
                if (
                  !isPointInCoastalWater(zx, zz, 4) &&
                  !isPointInRoundaboutArea(zx, zz, 3) &&
                  !isPointInFlyoverFootprint(zx, zz, 2, 2)
                ) {
                  zebras.push({ x: zx, z: zz, rotY: roadRotY, w: road.width * 0.82 });
                }
              }

              // Occasional tall Karachi billboard on major roads (checked at actual offset position)
              if (isMajor && s % 5 === 0 && billboardSpots.length < 5) {
                const bbx = px + nx * (road.width * 0.5 + 5.2) * side;
                const bbz = pz + nz * (road.width * 0.5 + 5.2) * side;
                if (
                  !isProtectedPlaza(bbx, bbz, 8) &&
                  !isPointInCoastalWater(bbx, bbz, 6) &&
                  !this.osmStore.isNearAnyRoad(bbx, bbz, 3.2) &&
                  isPropSpotFree(bbx, bbz, 12.0) &&
                  bldgOverlapFree(bbx, bbz, 3.0, 3.0, 0.8)
                ) {
                  markPropSpot(bbx, bbz);
                  billboardSpots.push({
                    x: bbx,
                    z: bbz,
                    rotY: roadRotY + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
                  });
                }
              }
            }

            // Spawn aligned streetfront buildings facing BOTH sides of the road (without deleting real OSM footprints)!
            // Local X (w) runs along the street frontage; local Z (d) runs back from the street.
            // Local +Z ALWAYS points directly toward the road centerline.
            for (const side of [-1, 1]) {
              if (bldgs.length >= (lod === 'near' ? 240 : 120)) break;
              if (rng() > (lod === 'near' ? 0.85 * nb.buildingDensity + 0.12 : 0.55)) continue;

              const w = 11.5 + rng() * 6.5; // frontage width along road (local X)
              const d = 10 + rng() * 9; // depth perpendicular to road (local Z)
              const setback = road.width * 0.5 + 4.1 + d * 0.5;
              const bx = px + nx * setback * side;
              const bz = pz + nz * setback * side;

              if (bx < minX + 4 || bx >= maxX - 4 || bz < minZ + 4 || bz >= maxZ - 4) continue;
              if (isPointInCoastalWater(bx, bz, 10)) continue;
              if (isProtectedPlaza(bx, bz, 6)) continue;
              if (isProtectedOpenSpace(bx, bz)) continue;
              const faceRotY = side > 0 ? roadRotY + Math.PI * 0.5 : roadRotY - Math.PI * 0.5;
              const fitted = this.osmStore.fitOrientedBoxClearOfRoads(bx, bz, w, d, faceRotY, 0.75, 4.8);
              if (!fitted) continue;
              if (isPointInCoastalWater(fitted.x, fitted.z, 8)) continue;
              if (!bldgOverlapFree(fitted.x, fitted.z, fitted.w, fitted.d, -0.15)) continue;
              const fx = Math.sin(faceRotY);
              const fz = Math.cos(faceRotY);

              const h = THREE.MathUtils.clamp(
                nb.avgHeight * (0.45 + rng() * 1.35) + (isMajor && rng() > 0.65 ? 10 : 0),
                6.5,
                nb.maxHeight
              );
              const isCommercialFront = nb.style === 'colonial' || nb.style === 'commercial' || rng() > 0.45;
              const frontData: SectorBuildingData = {
                x: fitted.x,
                z: fitted.z,
                w: fitted.w,
                d: fitted.d,
                h,
                rotationY: faceRotY,
                styleIdx: pickStyleForNeighborhood(nb, rng, this.windowBayMats.length),
                isRealFootprint: false,
                isStreetfront: true,
                tintHex: pickTintForNeighborhood(nb, rng),
                hasAwning: lod === 'near' && isCommercialFront && rng() > 0.3,
                awningColor: AWNING_PALETTE[Math.floor(rng() * AWNING_PALETTE.length)],
                hasTank: rng() > 0.4,
              };
              registerBuilding(frontData);
              roadFrontsBySide[side as 1 | -1].push({ ...frontData, roadDist: segStart + localDist });

              // Mount glowing Urdu/English Pakistani shop sign protruding straight over the sidewalk!
              if (lod === 'near' && isCommercialFront && shopSignSpots.length < 32 && rng() < 0.48) {
                const faceOffset = fitted.d * 0.5 + 0.24;
                shopSignSpots.push({
                  x: fitted.x + fx * faceOffset,
                  y: 3.9 + rng() * 0.45,
                  z: fitted.z + fz * faceOffset,
                  rotY: faceRotY,
                  matIdx: Math.floor(rng() * this.shopSignMats.length),
                });
              }
            }
          }
        }

        // Close gaps between neighboring streetfront buildings on the same side of this road (> 1.2 m and < 14 m)
        for (const side of [-1, 1] as const) {
          const list = roadFrontsBySide[side];
          if (list.length < 2) continue;
          list.sort((u, v) => u.roadDist - v.roadDist);
          for (let g = 0; g < list.length - 1; g++) {
            const prev = list[g];
            const curr = list[g + 1];
            const pfx = Math.sin(prev.rotationY);
            const pfz = Math.cos(prev.rotationY);
            const cfx = Math.sin(curr.rotationY);
            const cfz = Math.cos(curr.rotationY);
            // Skip sharp turns / different street angles
            if (pfx * cfx + pfz * cfz < 0.85) continue;
            const centerSep = Math.hypot(curr.x - prev.x, curr.z - prev.z);
            const gap = centerSep - (prev.w + curr.w) * 0.5;
            if (gap <= 1.2 || gap >= 14.0) continue;

            const infillW = gap + 0.3;
            const infillD = Math.min(prev.d, curr.d);
            // Align infill front edge flush with average neighbor front face along the sidewalk
            const frontMidX = (prev.x + pfx * (prev.d * 0.5) + curr.x + cfx * (curr.d * 0.5)) * 0.5;
            const frontMidZ = (prev.z + pfz * (prev.d * 0.5) + curr.z + cfz * (curr.d * 0.5)) * 0.5;
            const ix = frontMidX - pfx * (infillD * 0.5);
            const iz = frontMidZ - pfz * (infillD * 0.5);

            if (ix < minX + 4 || ix >= maxX - 4 || iz < minZ + 4 || iz >= maxZ - 4) continue;
            if (isPointInCoastalWater(ix, iz, 10)) continue;
            if (isProtectedPlaza(ix, iz, 5)) continue;
            if (!this.osmStore.isOrientedBoxClearOfRoads(ix, iz, infillW, infillD, prev.rotationY, 0.75)) continue;
            if (!bldgOverlapFree(ix, iz, infillW, infillD, -0.2)) continue;

            registerBuilding({
              x: ix,
              z: iz,
              w: infillW,
              d: infillD,
              h: Math.min(prev.h, curr.h),
              rotationY: prev.rotationY,
              styleIdx: prev.styleIdx,
              isRealFootprint: false,
              isStreetfront: true,
              tintHex: prev.tintHex,
              hasAwning: lod === 'near' && (prev.hasAwning || curr.hasAwning),
              awningColor: prev.awningColor,
              hasTank: false,
            });
          }
        }
      }
    }

    // 3. Deterministic Empty-Space Block Sweep: fills EVERY buildable pocket north of coastal water
    // with street-aligned structures, courtyards, container stacks, or pocket green parks.
    const maxBldgsBudget =
      lod === 'near'
        ? Math.round(380 * Math.max(0.65, Math.min(1.25, this.densityScale)))
        : lod === 'mid'
          ? 170
          : 72;
    const sweepStep = lod === 'near' ? 20 : lod === 'mid' ? 32 : 48;
    const candidatePlots: Array<[number, number]> = [
      [16.5, 14.5],
      [12.5, 11.0],
      [9.0, 8.2],
      [6.2, 6.0],
    ];

    for (let gz = minZ + 12; gz <= maxZ - 12 && bldgs.length < maxBldgsBudget; gz += sweepStep) {
      for (let gx = minX + 12; gx <= maxX - 12 && bldgs.length < maxBldgsBudget; gx += sweepStep) {
        const bx = gx + (rng() - 0.5) * 4.5;
        const bz = gz + (rng() - 0.5) * 4.5;
        if (isPointInCoastalWater(bx, bz, 10)) continue;
        if (isProtectedPlaza(bx, bz, 6)) continue;
        if (isProtectedOpenSpace(bx, bz)) continue;
        if (!bldgOverlapFree(bx, bz, 6.0, 6.0, -0.3)) continue;

        const nearestRd = this.osmStore.findNearestRoadPoint(bx, bz);
        const baseRotY = Number.isFinite(nearestRd.heading) ? nearestRd.heading : (rng() - 0.5) * 0.25;

        // Occasional neighborhood green park + shade tree grove instead of monotonous concrete
        if (lod === 'near' && parks.length < 9 && rng() < 0.08) {
          const pw = 20 + rng() * 18;
          const pd = 20 + rng() * 18;
          if (
            !isPointInCoastalWater(bx, bz, 14) &&
            this.osmStore.isOrientedBoxClearOfRoads(bx, bz, pw, pd, 0, 1.5) &&
            bldgOverlapFree(bx, bz, pw, pd, 0.8)
          ) {
            parks.push({ x: bx, z: bz, w: pw, d: pd });
            for (let pt = 0; pt < 5; pt++) {
              const ptx = bx + (rng() - 0.5) * (pw - 5);
              const ptz = bz + (rng() - 0.5) * (pd - 5);
              if (!this.osmStore.isNearAnyRoad(ptx, ptz, 1.8) && isPropSpotFree(ptx, ptz, 3.6)) {
                markPropSpot(ptx, ptz);
                trees.push({
                  x: ptx,
                  z: ptz,
                  rotY: rng() * Math.PI * 2,
                  scale: 0.9 + rng() * 0.5,
                });
              }
            }
            continue;
          }
        }

        let fitted: { x: number; z: number; w: number; d: number } | null = null;
        for (let ci = 0; ci < candidatePlots.length; ci++) {
          const [cw0, cd0] = candidatePlots[ci];
          const cw = cw0 + (rng() - 0.5) * 2.4;
          const cd = cd0 + (rng() - 0.5) * 2.4;
          const cand = this.osmStore.fitOrientedBoxClearOfRoads(bx, bz, cw, cd, baseRotY, 0.75, 4.5);
          if (!cand) continue;
          if (isPointInCoastalWater(cand.x, cand.z, 8)) continue;
          if (!bldgOverlapFree(cand.x, cand.z, cand.w, cand.d, -0.25)) continue;
          fitted = cand;
          break;
        }

        if (!fitted) {
          // Fill leftover narrow wedges beside streets with urban shade trees so zero dead land remains
          if (
            lod === 'near' &&
            trees.length < 130 &&
            !this.osmStore.isNearAnyRoad(bx, bz, 2.2) &&
            isPropSpotFree(bx, bz, 5.2) &&
            bldgOverlapFree(bx, bz, 2.4, 2.4, 0.4)
          ) {
            markPropSpot(bx, bz);
            trees.push({ x: bx, z: bz, rotY: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.45 });
          }
          continue;
        }

        // Compound perimeter walls in dense residential neighborhoods
        if (
          lod === 'near' &&
          nb.style === 'dense_residential' &&
          walls.length < 24 &&
          rng() < 0.14 &&
          this.osmStore.isOrientedBoxClearOfRoads(fitted.x, fitted.z, fitted.w + 3.6, fitted.d + 3.6, baseRotY, 1.0)
        ) {
          walls.push({ x: fitted.x, z: fitted.z, w: fitted.w + 3.6, d: fitted.d + 3.6, rotY: baseRotY });
        }

        // Industrial port/Korangi plots also receive stacked shipping containers
        if (lod === 'near' && nb.style === 'industrial' && rng() < 0.28 && containerSpots.length < 32) {
          const cRotY = baseRotY;
          if (
            this.osmStore.isOrientedBoxClearOfRoads(fitted.x, fitted.z, 6.2, 2.5, cRotY, 1.4) &&
            isPropSpotFree(fitted.x, fitted.z, 6.8)
          ) {
            markPropSpot(fitted.x, fitted.z);
            const stacks = 1 + Math.floor(rng() * 3);
            for (let st = 0; st < stacks; st++) {
              containerSpots.push({
                x: fitted.x,
                z: fitted.z + st * 0.01,
                rotY: cRotY,
                scale: st,
                colorHex: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)],
              });
            }
            continue;
          }
        }

        const h = THREE.MathUtils.clamp(nb.avgHeight * (0.48 + rng() * 1.25), 6.5, nb.maxHeight);
        registerBuilding({
          x: fitted.x,
          z: fitted.z,
          w: fitted.w,
          d: fitted.d,
          h,
          rotationY: baseRotY,
          styleIdx: pickStyleForNeighborhood(nb, rng, facadeCount),
          isRealFootprint: false,
          isStreetfront: false,
          tintHex: pickTintForNeighborhood(nb, rng),
          hasAwning: false,
          awningColor: 0x155d47,
          hasTank: rng() > 0.35,
        });
      }
    }

    // 4. Render Multi-Style Buildings (separate InstancedMesh per facade material!)
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    if (bldgs.length > 0) {
      if (lod === 'far' || lod === 'mid') {
        const mat = lod === 'far' ? this.sharedFarMat : this.sharedMidMat;
        const inst = new THREE.InstancedMesh(this.sharedBoxGeo, mat, bldgs.length);
        bldgs.forEach((b, idx) => {
          dummy.position.set(b.x, b.h * 0.5, b.z);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.scale.set(b.w, b.h, b.d);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(b.tintHex).offsetHSL(0, 0, (rng() - 0.5) * 0.14);
          inst.setColorAt(idx, tint);
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      } else {
        // Wall masses bucketed ONLY across seamless plaster / concrete / stone (never perspective photos!)
        const wallBuckets = new Map<number, SectorBuildingData[]>();
        for (const b of bldgs) {
          const wallIdx = b.styleIdx % this.facadeMats.length;
          const list = wallBuckets.get(wallIdx) ?? [];
          list.push(b);
          wallBuckets.set(wallIdx, list);
        }

        for (const [wallIdx, list] of wallBuckets.entries()) {
          const mat = this.facadeMats[wallIdx];
          const inst = new THREE.InstancedMesh(this.sharedBoxGeo, mat, list.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          list.forEach((b, idx) => {
            dummy.position.set(b.x, b.h * 0.5, b.z);
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(b.w, b.h, b.d);
            dummy.updateMatrix();
            inst.setMatrixAt(idx, dummy.matrix);
            tint.setHex(b.tintHex).lerp(new THREE.Color(0xc8c0b4), 0.42).offsetHSL(0, 0, (rng() - 0.5) * 0.08);
            inst.setColorAt(idx, tint);

            const cosR = Math.abs(Math.cos(b.rotationY));
            const sinR = Math.abs(Math.sin(b.rotationY));
            const hw = b.w * 0.5;
            const hd = b.d * 0.5;
            const aabbHalfX = hw * cosR + hd * sinR;
            const aabbHalfZ = hw * sinR + hd * cosR;
            colliders.push({
              minX: b.x - aabbHalfX,
              maxX: b.x + aabbHalfX,
              minZ: b.z - aabbHalfZ,
              maxZ: b.z + aabbHalfZ,
              cx: b.x,
              cz: b.z,
              halfW: hw,
              halfD: hd,
              rotationY: b.rotationY,
              height: b.h,
              isSolid: true,
              tag: b.isRealFootprint ? 'osm_building' : `sector_${nb.id}`,
            });
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          inst.computeBoundingSphere();
          group.add(inst);
        }

        const streetList = bldgs.filter((b) => b.isStreetfront);

        // Front-only upper-floor window facade planes (+ corner side-street window plane on exposed corners)
        if (streetList.length > 0) {
          type WinPlaneEntry = { x: number; y: number; z: number; rotY: number; w: number; h: number; tintHex: number };
          const winBuckets = new Map<number, WinPlaneEntry[]>();
          const pushWin = (wIdx: number, entry: WinPlaneEntry) => {
            const list = winBuckets.get(wIdx) ?? [];
            list.push(entry);
            winBuckets.set(wIdx, list);
          };

          for (const b of streetList) {
            if (b.h <= 4.4) continue;
            const wIdx = b.styleIdx % this.windowBayMats.length;
            const fx = Math.sin(b.rotationY);
            const fz = Math.cos(b.rotationY);
            const rx = Math.cos(b.rotationY);
            const rz = -Math.sin(b.rotationY);
            const upperH = Math.max(0.8, b.h - 3.6);
            const dist = b.d * 0.5 + 0.05;
            pushWin(wIdx, {
              x: b.x + fx * dist,
              y: 3.6 + upperH * 0.5,
              z: b.z + fz * dist,
              rotY: b.rotationY,
              w: b.w,
              h: upperH,
              tintHex: b.tintHex,
            });

            // Corner buildings: add a second window plane facing the exposed side street
            for (const side of [-1, 1] as const) {
              const probeX = b.x + side * rx * (b.w * 0.5 + 5.0);
              const probeZ = b.z + side * rz * (b.w * 0.5 + 5.0);
              if (!this.osmStore.isNearAnyRoad(probeX, probeZ, 4.5)) continue;
              const blocked = streetList.some(
                (other) => other !== b && Math.hypot(other.x - probeX, other.z - probeZ) < Math.max(other.w, other.d) * 0.5 + 1.5
              );
              if (blocked) continue;
              const sideDist = b.w * 0.5 + 0.05;
              pushWin(wIdx, {
                x: b.x + side * rx * sideDist,
                y: 3.6 + upperH * 0.5,
                z: b.z + side * rz * sideDist,
                rotY: b.rotationY + side * Math.PI * 0.5,
                w: b.d,
                h: upperH,
                tintHex: b.tintHex,
              });
              break; // one exposed side-street corner plane per corner building
            }
          }
          for (const [wIdx, list] of winBuckets.entries()) {
            const winInst = new THREE.InstancedMesh(this.sharedPlaneGeo, this.windowBayMats[wIdx], list.length);
            winInst.castShadow = false;
            winInst.receiveShadow = true;
            list.forEach((wp, idx) => {
              dummy.position.set(wp.x, wp.y, wp.z);
              dummy.rotation.set(0, wp.rotY, 0);
              dummy.scale.set(wp.w, wp.h, 1);
              dummy.updateMatrix();
              winInst.setMatrixAt(idx, dummy.matrix);
              tint.setHex(wp.tintHex).lerp(new THREE.Color(0xffffff), 0.55);
              winInst.setColorAt(idx, tint);
            });
            winInst.instanceMatrix.needsUpdate = true;
            if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
            winInst.computeBoundingSphere();
            group.add(winInst);
          }

          // Front-only ground-floor shop planes: repeating clean procedural single-bay shutters (4.5 m x 3.6 m)
          const shopBuckets = new Map<number, SectorBuildingData[]>();
          streetList.forEach((b, idx) => {
            const sIdx = idx % this.shopCellMats.length;
            const list = shopBuckets.get(sIdx) ?? [];
            list.push(b);
            shopBuckets.set(sIdx, list);
          });
          for (const [sIdx, list] of shopBuckets.entries()) {
            const shopInst = new THREE.InstancedMesh(this.sharedPlaneGeo, this.shopCellMats[sIdx], list.length);
            shopInst.castShadow = false;
            shopInst.receiveShadow = true;
            list.forEach((b, idx) => {
              const fx = Math.sin(b.rotationY);
              const fz = Math.cos(b.rotationY);
              const dist = b.d * 0.5 + 0.08;
              dummy.position.set(b.x + fx * dist, 1.8, b.z + fz * dist);
              dummy.rotation.set(0, b.rotationY, 0);
              dummy.scale.set(b.w, 3.6, 1);
              dummy.updateMatrix();
              shopInst.setMatrixAt(idx, dummy.matrix);
            });
            shopInst.instanceMatrix.needsUpdate = true;
            shopInst.computeBoundingSphere();
            group.add(shopInst);
          }
        }

        // Flat concrete roof caps + protruding top cornice overhangs + grounded base plinth skirts + 4-bar parapets
        const parapetInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedRooftopMat, bldgs.length * 4);
        const capInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedRooftopMat, bldgs.length);
        const roofCapInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedRooftopMat, bldgs.length);
        const plinthInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedRooftopMat, bldgs.length);
        parapetInst.castShadow = true;
        parapetInst.receiveShadow = true;
        capInst.castShadow = !this.lowQuality;
        capInst.receiveShadow = true;
        roofCapInst.castShadow = !this.lowQuality;
        roofCapInst.receiveShadow = true;
        plinthInst.castShadow = false;
        plinthInst.receiveShadow = true;
        const acTargets = streetList.length > 0 ? streetList : [];
        const acInst = acTargets.length > 0
          ? new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedAcMat, acTargets.length)
          : null;

        let pIdx = 0;
        const parapetT = 0.28;
        const parapetH = 0.72;
        bldgs.forEach((b, idx) => {
          const fx = Math.sin(b.rotationY);
          const fz = Math.cos(b.rotationY);
          const rx = Math.cos(b.rotationY);
          const rz = -Math.sin(b.rotationY);

          // Ground-floor dark concrete plinth skirt anchors every building solidly into sidewalk (eliminates floating box look)
          dummy.position.set(b.x, 0.34, b.z);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.scale.set(b.w + 0.32, 0.68, b.d + 0.32);
          dummy.updateMatrix();
          plinthInst.setMatrixAt(idx, dummy.matrix);

          // Protruding stepped concrete cornice overhang cap for strong sunlit roof shadow relief
          dummy.position.set(b.x, b.h + 0.14, b.z);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.scale.set(b.w + 0.48, 0.32, b.d + 0.48);
          dummy.updateMatrix();
          roofCapInst.setMatrixAt(idx, dummy.matrix);

          // 4 thin perimeter parapet edge walls (~0.28 m thick, 0.72 m tall)
          const py = b.h + parapetH * 0.5 + 0.22;
          const fbOff = b.d * 0.5 - parapetT * 0.5;
          const lrOff = b.w * 0.5 - parapetT * 0.5;
          const lrSpan = Math.max(0.2, b.d - parapetT * 2);

          // Front edge
          dummy.position.set(b.x + fx * fbOff, py, b.z + fz * fbOff);
          dummy.scale.set(b.w, parapetH, parapetT);
          dummy.updateMatrix();
          parapetInst.setMatrixAt(pIdx++, dummy.matrix);
          // Back edge
          dummy.position.set(b.x - fx * fbOff, py, b.z - fz * fbOff);
          dummy.updateMatrix();
          parapetInst.setMatrixAt(pIdx++, dummy.matrix);
          // Left edge
          dummy.position.set(b.x - rx * lrOff, py, b.z - rz * lrOff);
          dummy.scale.set(parapetT, parapetH, lrSpan);
          dummy.updateMatrix();
          parapetInst.setMatrixAt(pIdx++, dummy.matrix);
          // Right edge
          dummy.position.set(b.x + rx * lrOff, py, b.z + rz * lrOff);
          dummy.updateMatrix();
          parapetInst.setMatrixAt(pIdx++, dummy.matrix);

          // Rooftop stairwell / mumty block offset slightly backward
          dummy.position.set(b.x - fx * (b.d * 0.16) - rx * (b.w * 0.12), b.h + 1.18, b.z - fz * (b.d * 0.16) - rz * (b.w * 0.12));
          dummy.scale.set(b.w * 0.44, 1.48, b.d * 0.40);
          dummy.updateMatrix();
          capInst.setMatrixAt(idx, dummy.matrix);
        });

        if (acInst) {
          acInst.castShadow = false;
          acTargets.forEach((b, idx) => {
            const fx = Math.sin(b.rotationY);
            const fz = Math.cos(b.rotationY);
            const rx = Math.cos(b.rotationY);
            const rz = -Math.sin(b.rotationY);
            const lateral = ((idx % 2 === 0 ? -1 : 1) * b.w) * 0.24;
            const outDist = b.d * 0.5 + 0.28;
            dummy.position.set(
              b.x + fx * outDist + rx * lateral,
              Math.min(b.h - 1.1, 5.2 + (idx % 3) * 3.1),
              b.z + fz * outDist + rz * lateral
            );
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(1.05, 0.72, 0.52);
            dummy.updateMatrix();
            acInst.setMatrixAt(idx, dummy.matrix);
          });
          acInst.instanceMatrix.needsUpdate = true;
          acInst.computeBoundingSphere();
          group.add(acInst);
        }

        plinthInst.instanceMatrix.needsUpdate = true;
        roofCapInst.instanceMatrix.needsUpdate = true;
        parapetInst.instanceMatrix.needsUpdate = true;
        capInst.instanceMatrix.needsUpdate = true;
        plinthInst.computeBoundingSphere();
        roofCapInst.computeBoundingSphere();
        parapetInst.computeBoundingSphere();
        capInst.computeBoundingSphere();
        group.add(plinthInst, roofCapInst, parapetInst, capInst);

        // Near-LOD (non-low) balconies on every second floor of streetfronts > 7 m + optional laundry lines
        if (!this.lowQuality && streetList.length > 0) {
          const balconyPlacements: Array<{ x: number; y: number; z: number; rotY: number; w: number; hasLaundry: boolean }> = [];
          for (const b of streetList) {
            if (b.h <= 7.0) continue;
            const fx = Math.sin(b.rotationY);
            const fz = Math.cos(b.rotationY);
            const bw = Math.min(b.w * 0.62, 6.4);
            const outDist = b.d * 0.5 + 0.55;
            for (let by = 6.8; by < b.h - 1.2; by += 6.4) {
              balconyPlacements.push({
                x: b.x + fx * outDist,
                y: by,
                z: b.z + fz * outDist,
                rotY: b.rotationY,
                w: bw,
                hasLaundry: rng() < 0.35,
              });
            }
          }
          if (balconyPlacements.length > 0) {
            const balconyInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedBalconyMat, balconyPlacements.length);
            balconyInst.castShadow = false;
            balconyInst.receiveShadow = true;
            balconyPlacements.forEach((bp, idx) => {
              dummy.position.set(bp.x, bp.y, bp.z);
              dummy.rotation.set(0, bp.rotY, 0);
              dummy.scale.set(bp.w, 0.22, 1.1);
              dummy.updateMatrix();
              balconyInst.setMatrixAt(idx, dummy.matrix);
            });
            balconyInst.instanceMatrix.needsUpdate = true;
            balconyInst.computeBoundingSphere();
            group.add(balconyInst);

            const laundryList = balconyPlacements.filter((bp) => bp.hasLaundry);
            if (laundryList.length > 0) {
              const LAUNDRY_COLORS = [0xc94a38, 0x3b6e8c, 0xd8c99b, 0x4f7a5e, 0x8f5670, 0xdedad0];
              const laundryInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedLaundryMat, laundryList.length * 2);
              laundryInst.castShadow = false;
              laundryInst.receiveShadow = false;
              let li = 0;
              laundryList.forEach((lp, idx) => {
                const fx = Math.sin(lp.rotY);
                const fz = Math.cos(lp.rotY);
                // Box 1: thin clothesline rail
                dummy.position.set(lp.x + fx * 0.38, lp.y + 1.05, lp.z + fz * 0.38);
                dummy.rotation.set(0, lp.rotY, 0);
                dummy.scale.set(lp.w * 0.72, 0.04, 0.04);
                dummy.updateMatrix();
                laundryInst.setMatrixAt(li, dummy.matrix);
                tint.setHex(0x2a2c30);
                laundryInst.setColorAt(li, tint);
                li++;

                // Box 2: hanging cloth sheet
                dummy.position.set(lp.x + fx * 0.38, lp.y + 0.72, lp.z + fz * 0.38);
                dummy.scale.set(lp.w * 0.42, 0.62, 0.05);
                dummy.updateMatrix();
                laundryInst.setMatrixAt(li, dummy.matrix);
                tint.setHex(LAUNDRY_COLORS[idx % LAUNDRY_COLORS.length]);
                laundryInst.setColorAt(li, tint);
                li++;
              });
              laundryInst.instanceMatrix.needsUpdate = true;
              if (laundryInst.instanceColor) laundryInst.instanceColor.needsUpdate = true;
              laundryInst.computeBoundingSphere();
              group.add(laundryInst);
            }
          }
        }

        // Stepped upper crown tiers on tall Karachi high-rises (>24m) using seamless concrete wall material
        const towerList = bldgs.filter((b) => b.h > 24);
        if (towerList.length > 0) {
          const crownInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.facadeMats[1 % this.facadeMats.length], towerList.length);
          crownInst.castShadow = true;
          crownInst.receiveShadow = true;
          towerList.forEach((b, idx) => {
            const extraH = 3.2 + (b.h - 24) * 0.16;
            dummy.position.set(b.x, b.h + extraH * 0.5, b.z);
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(b.w * 0.74, extraH, b.d * 0.72);
            dummy.updateMatrix();
            crownInst.setMatrixAt(idx, dummy.matrix);
            tint.setHex(b.tintHex).offsetHSL(0, 0, 0.06);
            crownInst.setColorAt(idx, tint);
          });
          crownInst.instanceMatrix.needsUpdate = true;
          if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
          crownInst.computeBoundingSphere();
          group.add(crownInst);
        }

        // Cylindrical rooftop water tanks rotated in building local frame (signature Karachi skyline detail!)
        const tankList = bldgs.filter((b) => b.hasTank);
        if (tankList.length > 0) {
          const tankInst = new THREE.InstancedMesh(this.sharedTankGeo, this.sharedTankMat, tankList.length);
          tankInst.castShadow = true;
          tankInst.receiveShadow = true;
          tankList.forEach((b, idx) => {
            const fx = Math.sin(b.rotationY);
            const fz = Math.cos(b.rotationY);
            const rx = Math.cos(b.rotationY);
            const rz = -Math.sin(b.rotationY);
            const extraOffset = b.h > 24 ? 3.2 + (b.h - 24) * 0.16 : 0;
            dummy.position.set(
              b.x + rx * (b.w * 0.22) - fx * (b.d * 0.18),
              b.h + 0.8 + extraOffset,
              b.z + rz * (b.w * 0.22) - fz * (b.d * 0.18)
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(0.85 + rng() * 0.3);
            dummy.updateMatrix();
            tankInst.setMatrixAt(idx, dummy.matrix);
          });
          tankInst.instanceMatrix.needsUpdate = true;
          tankInst.computeBoundingSphere();
          group.add(tankInst);
        }

        // Ground-floor storefront awnings protruding strictly forward along building facing direction (+Z) over the sidewalk
        const awningList = bldgs.filter((b) => b.hasAwning && b.isStreetfront);
        if (awningList.length > 0) {
          const awnInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedAwningMat, awningList.length);
          awnInst.castShadow = false;
          awnInst.receiveShadow = true;
          awningList.forEach((b, idx) => {
            const fx = Math.sin(b.rotationY);
            const fz = Math.cos(b.rotationY);
            const overhangDepth = 1.65;
            const outDist = b.d * 0.5 + overhangDepth * 0.5;
            dummy.position.set(b.x + fx * outDist, 3.42, b.z + fz * outDist);
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(b.w * 0.92, 0.22, overhangDepth);
            dummy.updateMatrix();
            awnInst.setMatrixAt(idx, dummy.matrix);
            tint.setHex(b.awningColor);
            awnInst.setColorAt(idx, tint);
          });
          awnInst.instanceMatrix.needsUpdate = true;
          if (awnInst.instanceColor) awnInst.instanceColor.needsUpdate = true;
          awnInst.computeBoundingSphere();
          group.add(awnInst);
        }
      }
    }

    // 5. Street furniture instancing on NEAR tier
    if (lod === 'near') {
      // Streetlights + glowing bulbs (solid pole colliders!)
      if (poles.length > 0) {
        const poleInst = new THREE.InstancedMesh(this.sharedPoleGeo, this.sharedPoleMat, poles.length);
        const armInst = new THREE.InstancedMesh(this.sharedArmGeo, this.sharedPoleMat, poles.length);
        const bulbInst = new THREE.InstancedMesh(this.sharedBulbGeo, this.sharedBulbMat, poles.length);
        poles.forEach((p, idx) => {
          dummy.position.set(p.x, 3.1, p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          poleInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(p.x + Math.cos(p.rotY) * 0.75, 6.1, p.z - Math.sin(p.rotY) * 0.75);
          dummy.updateMatrix();
          armInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(p.x + Math.cos(p.rotY) * 1.45, 5.95, p.z - Math.sin(p.rotY) * 1.45);
          dummy.updateMatrix();
          bulbInst.setMatrixAt(idx, dummy.matrix);

          colliders.push({
            minX: p.x - 0.24,
            maxX: p.x + 0.24,
            minZ: p.z - 0.24,
            maxZ: p.z + 0.24,
            cx: p.x,
            cz: p.z,
            halfW: 0.24,
            halfD: 0.24,
            rotationY: 0,
            height: 6.2,
            isSolid: true,
            tag: 'pole',
          });
        });
        poleInst.instanceMatrix.needsUpdate = true;
        armInst.instanceMatrix.needsUpdate = true;
        bulbInst.instanceMatrix.needsUpdate = true;
        poleInst.computeBoundingSphere();
        armInst.computeBoundingSphere();
        bulbInst.computeBoundingSphere();
        group.add(poleInst, armInst, bulbInst);
      }

      // Boulevard trees & coastal palms (solid trunk colliders!)
      if (trees.length > 0) {
        const trunkInst = new THREE.InstancedMesh(this.sharedTrunkGeo, this.sharedTrunkMat, trees.length);
        const crownInst = new THREE.InstancedMesh(this.sharedCrownGeo, this.sharedLeafMat, trees.length);
        trees.forEach((t, idx) => {
          const sc = t.scale ?? 1;
          dummy.position.set(t.x, 3.6 * sc, t.z);
          dummy.rotation.set(0, t.rotY, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(t.x, 7.1 * sc, t.z);
          dummy.rotation.set(0, t.rotY + idx * 0.9, 0);
          dummy.scale.set(sc * 1.15, sc * 1.15, sc * 1.15);
          dummy.updateMatrix();
          crownInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(0x889978).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.12);
          crownInst.setColorAt(idx, tint);

          const tr = 0.42 * sc;
          colliders.push({
            minX: t.x - tr,
            maxX: t.x + tr,
            minZ: t.z - tr,
            maxZ: t.z + tr,
            cx: t.x,
            cz: t.z,
            halfW: tr,
            halfD: tr,
            rotationY: 0,
            height: 6.5 * sc,
            isSolid: true,
            tag: 'tree',
          });
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        crownInst.instanceMatrix.needsUpdate = true;
        if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
        trunkInst.computeBoundingSphere();
        crownInst.computeBoundingSphere();
        group.add(trunkInst, crownInst);
      }

      // Colorful bazaar / coastal vendor umbrellas (solid stand colliders!)
      if (umbrellas.length > 0) {
        const uPoleInst = new THREE.InstancedMesh(this.sharedUmbrellaPoleGeo, this.sharedPoleMat, umbrellas.length);
        const uTopInst = new THREE.InstancedMesh(this.sharedUmbrellaGeo, this.sharedUmbrellaMat, umbrellas.length);
        umbrellas.forEach((u, idx) => {
          dummy.position.set(u.x, 1.25, u.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          uPoleInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(u.x, 2.75, u.z);
          dummy.updateMatrix();
          uTopInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(u.colorHex ?? 0xd9480f);
          uTopInst.setColorAt(idx, tint);

          colliders.push({
            minX: u.x - 0.35,
            maxX: u.x + 0.35,
            minZ: u.z - 0.35,
            maxZ: u.z + 0.35,
            cx: u.x,
            cz: u.z,
            halfW: 0.35,
            halfD: 0.35,
            rotationY: 0,
            height: 2.8,
            isSolid: true,
            tag: 'umbrella',
          });
        });
        uPoleInst.instanceMatrix.needsUpdate = true;
        uTopInst.instanceMatrix.needsUpdate = true;
        if (uTopInst.instanceColor) uTopInst.instanceColor.needsUpdate = true;
        uPoleInst.computeBoundingSphere();
        uTopInst.computeBoundingSphere();
        group.add(uPoleInst, uTopInst);
      }

      // Highway concrete jersey dividers
      if (dividers.length > 0) {
        const divInst = new THREE.InstancedMesh(this.sharedDividerGeo, this.sharedDividerMat, dividers.length);
        dividers.forEach((d, idx) => {
          dummy.position.set(d.x, 0.39, d.z);
          dummy.rotation.set(0, d.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          divInst.setMatrixAt(idx, dummy.matrix);
        });
        divInst.instanceMatrix.needsUpdate = true;
        divInst.computeBoundingSphere();
        group.add(divInst);
      }

      // Stacked shipping containers for Karachi Port / Keamari / Korangi
      if (containerSpots.length > 0) {
        const cInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedContainerMat, containerSpots.length);
        const maxStackAtPos = new Map<string, number>();
        for (const c of containerSpots) {
          const k = `${c.x.toFixed(1)},${c.z.toFixed(1)}`;
          maxStackAtPos.set(k, Math.max(maxStackAtPos.get(k) ?? 0, (c.scale ?? 0) + 1));
        }
        containerSpots.forEach((c, idx) => {
          const stackIdx = c.scale ?? 0;
          dummy.position.set(c.x, 1.3 + stackIdx * 2.65, c.z);
          dummy.rotation.set(0, c.rotY, 0);
          dummy.scale.set(6.2, 2.6, 2.5);
          dummy.updateMatrix();
          cInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(c.colorHex ?? 0x1d4e89);
          cInst.setColorAt(idx, tint);
          if (stackIdx === 0) {
            const cosR = Math.abs(Math.cos(c.rotY));
            const sinR = Math.abs(Math.sin(c.rotY));
            const hw = 3.1;
            const hd = 1.25;
            const hx = hw * cosR + hd * sinR;
            const hz = hw * sinR + hd * cosR;
            const stacks = maxStackAtPos.get(`${c.x.toFixed(1)},${c.z.toFixed(1)}`) ?? 1;
            colliders.push({
              minX: c.x - hx,
              maxX: c.x + hx,
              minZ: c.z - hz,
              maxZ: c.z + hz,
              cx: c.x,
              cz: c.z,
              halfW: hw,
              halfD: hd,
              rotationY: c.rotY,
              height: stacks * 2.65,
              isSolid: true,
              tag: 'container',
            });
          }
        });
        cInst.instanceMatrix.needsUpdate = true;
        if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
        cInst.computeBoundingSphere();
        group.add(cInst);
      }

      // Overhead tangled Karachi power cables linking poles (near LOD only, skipped on low preset)
      if (!this.lowQuality && wireSpans.length > 0) {
        const wireInst = new THREE.InstancedMesh(this.sharedWireGeo, this.sharedWireMat, wireSpans.length);
        wireInst.castShadow = false;
        const up = new THREE.Vector3(0, 1, 0);
        const dir = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        wireSpans.forEach((ws, idx) => {
          const mx = (ws.ax + ws.bx) * 0.5;
          const mz = (ws.az + ws.bz) * 0.5;
          dir.set(ws.bx - ws.ax, 0, ws.bz - ws.az);
          const len = dir.length();
          dir.normalize();
          quat.setFromUnitVectors(up, dir);
          dummy.position.set(mx, 5.75, mz);
          dummy.quaternion.copy(quat);
          dummy.scale.set(1, len, 1);
          dummy.updateMatrix();
          wireInst.setMatrixAt(idx, dummy.matrix);
        });
        dummy.quaternion.identity();
        wireInst.instanceMatrix.needsUpdate = true;
        wireInst.computeBoundingSphere();
        group.add(wireInst);
      }

      // Neighborhood parks & greenery squares
      if (parks.length > 0) {
        const parkInst = new THREE.InstancedMesh(this.sharedParkGeo, this.sharedParkMat, parks.length);
        parks.forEach((pk, idx) => {
          dummy.position.set(pk.x, 0.015, pk.z);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(pk.w, pk.d, 1);
          dummy.updateMatrix();
          parkInst.setMatrixAt(idx, dummy.matrix);
        });
        parkInst.instanceMatrix.needsUpdate = true;
        parkInst.computeBoundingSphere();
        group.add(parkInst);
      }

      // Low residential compound perimeter walls aligned with plot heading
      if (walls.length > 0) {
        const wallInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedWallMat, walls.length * 2);
        let wi = 0;
        walls.forEach((wl) => {
          const hw = wl.w * 0.5;
          const hd = wl.d * 0.5;
          const fx = Math.sin(wl.rotY);
          const fz = Math.cos(wl.rotY);
          const cosR = Math.abs(fz);
          const sinR = Math.abs(fx);
          const hx = hw * cosR + 0.21 * sinR;
          const hz = hw * sinR + 0.21 * cosR;
          for (const dirSign of [-1, 1] as const) {
            const wx = wl.x + fx * hd * dirSign;
            const wz = wl.z + fz * hd * dirSign;
            dummy.position.set(wx, 0.9, wz);
            dummy.rotation.set(0, wl.rotY, 0);
            dummy.scale.set(wl.w, 1.8, 0.42);
            dummy.updateMatrix();
            wallInst.setMatrixAt(wi++, dummy.matrix);
            colliders.push({
              minX: wx - hx,
              maxX: wx + hx,
              minZ: wz - hz,
              maxZ: wz + hz,
              cx: wx,
              cz: wz,
              halfW: hw,
              halfD: 0.21,
              rotationY: wl.rotY,
              height: 1.8,
              isSolid: true,
              tag: 'compound_wall',
            });
          }
        });
        wallInst.instanceMatrix.needsUpdate = true;
        wallInst.computeBoundingSphere();
        group.add(wallInst);
      }

      // Bus stop shelters (solid OBB colliders!)
      if (shelters.length > 0) {
        const sRoof = new THREE.InstancedMesh(this.sharedShelterRoofGeo, this.sharedShelterMat, shelters.length);
        const sBack = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedPoleMat, shelters.length);
        shelters.forEach((sh, idx) => {
          dummy.position.set(sh.x, 2.7, sh.z);
          dummy.rotation.set(0, sh.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sRoof.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(sh.x, 1.35, sh.z);
          dummy.scale.set(4.1, 2.6, 0.16);
          dummy.updateMatrix();
          sBack.setMatrixAt(idx, dummy.matrix);

          const cosR = Math.abs(Math.cos(sh.rotY));
          const sinR = Math.abs(Math.sin(sh.rotY));
          const hw = 2.05;
          const hd = 0.45;
          const hx = hw * cosR + hd * sinR;
          const hz = hw * sinR + hd * cosR;
          colliders.push({
            minX: sh.x - hx,
            maxX: sh.x + hx,
            minZ: sh.z - hz,
            maxZ: sh.z + hz,
            cx: sh.x,
            cz: sh.z,
            halfW: hw,
            halfD: hd,
            rotationY: sh.rotY,
            height: 2.8,
            isSolid: true,
            tag: 'bus_shelter',
          });
        });
        sRoof.instanceMatrix.needsUpdate = true;
        sBack.instanceMatrix.needsUpdate = true;
        sRoof.computeBoundingSphere();
        sBack.computeBoundingSphere();
        group.add(sRoof, sBack);
      }

      // Fruit / sabzi pushcarts (thelas — solid OBB colliders!)
      if (carts.length > 0) {
        const cartBase = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedCartMat, carts.length);
        const cartPile = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedCartMat, carts.length);
        carts.forEach((c, idx) => {
          dummy.position.set(c.x, 0.72, c.z);
          dummy.rotation.set(0, c.rotY, 0);
          dummy.scale.set(1.3, 0.9, 2.2);
          dummy.updateMatrix();
          cartBase.setMatrixAt(idx, dummy.matrix);
          tint.setHex(0x6c4c30);
          cartBase.setColorAt(idx, tint);

          dummy.position.set(c.x, 1.28, c.z);
          dummy.scale.set(1.1, 0.34, 1.8);
          dummy.updateMatrix();
          cartPile.setMatrixAt(idx, dummy.matrix);
          tint.setHex(c.colorHex ?? 0xd97706);
          cartPile.setColorAt(idx, tint);

          const cosR = Math.abs(Math.cos(c.rotY));
          const sinR = Math.abs(Math.sin(c.rotY));
          const hw = 0.65;
          const hd = 1.1;
          const hx = hw * cosR + hd * sinR;
          const hz = hw * sinR + hd * cosR;
          colliders.push({
            minX: c.x - hx,
            maxX: c.x + hx,
            minZ: c.z - hz,
            maxZ: c.z + hz,
            cx: c.x,
            cz: c.z,
            halfW: hw,
            halfD: hd,
            rotationY: c.rotY,
            height: 1.45,
            isSolid: true,
            tag: 'cart',
          });
        });
        cartBase.instanceMatrix.needsUpdate = true;
        cartPile.instanceMatrix.needsUpdate = true;
        if (cartBase.instanceColor) cartBase.instanceColor.needsUpdate = true;
        if (cartPile.instanceColor) cartPile.instanceColor.needsUpdate = true;
        cartBase.computeBoundingSphere();
        cartPile.computeBoundingSphere();
        group.add(cartBase, cartPile);
      }

      // Roadside chai dhaba tables + overhead warm glow bulbs (solid OBB colliders!)
      if (chaiSets.length > 0) {
        const tblInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedCartMat, chaiSets.length);
        const bulbInst = new THREE.InstancedMesh(this.sharedBulbGeo, this.sharedBulbMat, chaiSets.length);
        chaiSets.forEach((cs, idx) => {
          dummy.position.set(cs.x, 0.52, cs.z);
          dummy.rotation.set(0, cs.rotY, 0);
          dummy.scale.set(1.5, 0.78, 1.1);
          dummy.updateMatrix();
          tblInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(0x1f6f54);
          tblInst.setColorAt(idx, tint);

          dummy.position.set(cs.x, 2.8, cs.z);
          dummy.scale.setScalar(1.15);
          dummy.updateMatrix();
          bulbInst.setMatrixAt(idx, dummy.matrix);

          const cosR = Math.abs(Math.cos(cs.rotY));
          const sinR = Math.abs(Math.sin(cs.rotY));
          const hw = 0.75;
          const hd = 0.55;
          const hx = hw * cosR + hd * sinR;
          const hz = hw * sinR + hd * cosR;
          colliders.push({
            minX: cs.x - hx,
            maxX: cs.x + hx,
            minZ: cs.z - hz,
            maxZ: cs.z + hz,
            cx: cs.x,
            cz: cs.z,
            halfW: hw,
            halfD: hd,
            rotationY: cs.rotY,
            height: 0.92,
            isSolid: true,
            tag: 'chai_table',
          });
        });
        tblInst.instanceMatrix.needsUpdate = true;
        bulbInst.instanceMatrix.needsUpdate = true;
        if (tblInst.instanceColor) tblInst.instanceColor.needsUpdate = true;
        tblInst.computeBoundingSphere();
        bulbInst.computeBoundingSphere();
        group.add(tblInst, bulbInst);
      }

      // Curbside metal dumpsters (solid OBB colliders!)
      if (dumpsters.length > 0) {
        const dInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedDumpsterMat, dumpsters.length);
        dumpsters.forEach((dp, idx) => {
          dummy.position.set(dp.x, 0.65, dp.z);
          dummy.rotation.set(0, dp.rotY, 0);
          dummy.scale.set(1.25, 1.25, 1.85);
          dummy.updateMatrix();
          dInst.setMatrixAt(idx, dummy.matrix);

          const cosR = Math.abs(Math.cos(dp.rotY));
          const sinR = Math.abs(Math.sin(dp.rotY));
          const hw = 0.625;
          const hd = 0.925;
          const hx = hw * cosR + hd * sinR;
          const hz = hw * sinR + hd * cosR;
          colliders.push({
            minX: dp.x - hx,
            maxX: dp.x + hx,
            minZ: dp.z - hz,
            maxZ: dp.z + hz,
            cx: dp.x,
            cz: dp.z,
            halfW: hw,
            halfD: hd,
            rotationY: dp.rotY,
            height: 1.3,
            isSolid: true,
            tag: 'dumpster',
          });
        });
        dInst.instanceMatrix.needsUpdate = true;
        dInst.computeBoundingSphere();
        group.add(dInst);
      }

      // Residential speed breakers (yellow-black rumble humps)
      if (bumps.length > 0) {
        const bInst = new THREE.InstancedMesh(this.sharedSpeedBumpGeo, this.sharedBumpMat, bumps.length);
        bumps.forEach((bp, idx) => {
          dummy.position.set(bp.x, 0.11, bp.z);
          dummy.rotation.set(0, bp.rotY, 0);
          dummy.scale.set(bp.w, 1, 1);
          dummy.updateMatrix();
          bInst.setMatrixAt(idx, dummy.matrix);
        });
        bInst.instanceMatrix.needsUpdate = true;
        bInst.computeBoundingSphere();
        group.add(bInst);
      }

      // Zebra crosswalk stripes
      if (zebras.length > 0) {
        const zInst = new THREE.InstancedMesh(this.sharedZebraGeo, this.sharedZebraMat, zebras.length * 4);
        let zi = 0;
        zebras.forEach((zb) => {
          const rightX = Math.cos(zb.rotY);
          const rightZ = -Math.sin(zb.rotY);
          for (let k = -1.5; k <= 1.5; k += 1) {
            const off = k * (zb.w * 0.22);
            dummy.position.set(zb.x + rightX * off, 0.084, zb.z + rightZ * off);
            dummy.rotation.set(-Math.PI / 2, 0, -zb.rotY + Math.PI * 0.5);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            zInst.setMatrixAt(zi++, dummy.matrix);
          }
        });
        zInst.instanceMatrix.needsUpdate = true;
        zInst.computeBoundingSphere();
        group.add(zInst);
      }

      // Overhead green highway gantry signs on Shahrah / trunk expressways
      if (gantries.length > 0) {
        const gBoard = new THREE.InstancedMesh(this.sharedGantryGeo, this.sharedGantryMat, gantries.length);
        const gLegs = new THREE.InstancedMesh(this.sharedPoleGeo, this.sharedPoleMat, gantries.length * 2);
        let li = 0;
        gantries.forEach((gn, idx) => {
          dummy.position.set(gn.x, 7.6, gn.z);
          dummy.rotation.set(0, gn.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          gBoard.setMatrixAt(idx, dummy.matrix);

          const rx = Math.cos(gn.rotY) * 10.6;
          const rz = -Math.sin(gn.rotY) * 10.6;
          dummy.position.set(gn.x + rx, 4.1, gn.z + rz);
          dummy.scale.set(1.6, 1.35, 1.6);
          dummy.updateMatrix();
          gLegs.setMatrixAt(li++, dummy.matrix);
          dummy.position.set(gn.x - rx, 4.1, gn.z - rz);
          dummy.updateMatrix();
          gLegs.setMatrixAt(li++, dummy.matrix);
        });
        gBoard.instanceMatrix.needsUpdate = true;
        gLegs.instanceMatrix.needsUpdate = true;
        gBoard.computeBoundingSphere();
        gLegs.computeBoundingSphere();
        group.add(gBoard, gLegs);
      }

      // Urdu + English shopfront signs facing the street
      for (const ss of shopSignSpots) {
        const m = new THREE.Mesh(this.sharedShopSignGeo, this.shopSignMats[ss.matIdx]);
        m.position.set(ss.x, ss.y, ss.z);
        m.rotation.y = ss.rotY;
        group.add(m);
      }

      // Tall overhead Karachi billboards (solid support pole colliders!)
      billboardSpots.forEach((bb, idx) => {
        const bGroup = new THREE.Group();
        bGroup.position.set(bb.x, 0, bb.z);
        bGroup.rotation.y = bb.rotY;

        const pole = new THREE.Mesh(this.sharedBillboardPoleGeo, this.sharedPoleMat);
        pole.position.y = 4.1;
        const frame = new THREE.Mesh(this.sharedBillboardFrameGeo, this.sharedPoleMat);
        frame.position.y = 9.2;
        const faceMat = this.billboardMats[idx % this.billboardMats.length];
        const faceFront = new THREE.Mesh(this.sharedBillboardFaceGeo, faceMat);
        faceFront.position.set(0, 9.2, 0.22);
        const faceBack = new THREE.Mesh(this.sharedBillboardFaceGeo, faceMat);
        faceBack.position.set(0, 9.2, -0.22);
        faceBack.rotation.y = Math.PI;
        bGroup.add(pole, frame, faceFront, faceBack);
        group.add(bGroup);

        colliders.push({
          minX: bb.x - 0.45,
          maxX: bb.x + 0.45,
          minZ: bb.z - 0.45,
          maxZ: bb.z + 0.45,
          cx: bb.x,
          cz: bb.z,
          halfW: 0.45,
          halfD: 0.45,
          rotationY: 0,
          height: 9.5,
          isSolid: true,
          tag: 'billboard',
        });
      });

      // District name signboards
      for (const n of KARACHI_NEIGHBORHOODS) {
        if (n.x < minX || n.x >= maxX || n.z < minZ || n.z >= maxZ) continue;
        if (n.id === 'empress_market') continue;
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0d261f';
          ctx.fillRect(0, 0, 512, 128);
          ctx.strokeStyle = '#f5b31a';
          ctx.lineWidth = 8;
          ctx.strokeRect(4, 4, 504, 120);
          ctx.fillStyle = '#f7f2e8';
          ctx.font = 'bold 42px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(n.name.toUpperCase(), 256, 62);
          ctx.fillStyle = '#f5b31a';
          ctx.font = '32px sans-serif';
          ctx.fillText(n.urdu, 256, 106);
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const boardMat = new THREE.MeshStandardMaterial({
          map: tex,
          emissive: 0x221b0c,
          emissiveIntensity: 0.45,
          side: THREE.DoubleSide,
        });
        const boardGeo = new THREE.PlaneGeometry(14, 3.5);
        const board = new THREE.Mesh(boardGeo, boardMat);
        board.position.set(n.x, 12.5, n.z);
        group.add(board);
        geometries.push(boardGeo);
        materials.push(boardMat);
        textures.push(tex);
      }
    }

    const chaiSpots: ChaiSpot[] = [];
    if (lod === 'near') {
      carts.forEach((c, idx) => chaiSpots.push({ id: `${key}_cart_${idx}`, x: c.x, z: c.z }));
      chaiSets.forEach((cs, idx) => chaiSpots.push({ id: `${key}_chai_${idx}`, x: cs.x, z: cs.z }));
    }

    return {
      key,
      sx,
      sz,
      lod,
      group,
      colliders,
      chaiSpots,
      colliderSynced: false,
      geometries,
      materials,
      textures,
    };
  }

  private disposeSector(sector: SectorHandle, removeColliders = true): void {
    this.root.remove(sector.group);
    if (removeColliders && sector.colliderSynced) {
      this.onRemoveColliders(`sector_${sector.key}`);
      sector.colliderSynced = false;
    }
    sector.geometries.forEach((g) => g.dispose());
    sector.materials.forEach((m) => m.dispose());
    sector.textures.forEach((t) => t.dispose());
  }

  /**
   * Re-registers all currently loaded near-LOD sector colliders into Rapier.
   * Needed right after async Rapier WASM initialization finishes, because initial
   * sectors are built synchronously while the physics world is not yet ready.
   */
  public resyncAllNearColliders(): void {
    for (const s of this.sectors.values()) {
      if (s.lod === 'near' && s.colliders.length > 0) {
        this.onSyncColliders(`sector_${s.key}`, s.colliders);
        s.colliderSynced = true;
      }
    }
  }

  public getStats(): SectorStats {
    return this.stats;
  }

  public getExtraCollidersNear(x: number, z: number, radius: number): CityCollider[] {
    const out: CityCollider[] = [];
    for (const s of this.sectors.values()) {
      if (s.lod !== 'near') continue;
      if (Math.hypot(s.sx * SECTOR_SIZE - x, s.sz * SECTOR_SIZE - z) > SECTOR_SIZE + radius) continue;
      for (const c of s.colliders) out.push(c);
    }
    return out;
  }

  public getChaiSpotsNear(x: number, z: number, radius: number): ChaiSpot[] {
    const out: ChaiSpot[] = [];
    for (const s of this.sectors.values()) {
      if (s.lod !== 'near') continue;
      if (Math.hypot(s.sx * SECTOR_SIZE - x, s.sz * SECTOR_SIZE - z) > SECTOR_SIZE + radius) continue;
      for (const cs of s.chaiSpots) {
        if (Math.hypot(cs.x - x, cs.z - z) <= radius) out.push(cs);
      }
    }
    return out;
  }

  public dispose(): void {
    for (const s of this.sectors.values()) {
      this.disposeSector(s);
    }
    this.sectors.clear();
    this.markingTex.dispose();
    this.sharedBoxGeo.dispose();
    this.sharedTankGeo.dispose();
    this.sharedPoleGeo.dispose();
    this.sharedArmGeo.dispose();
    this.sharedBulbGeo.dispose();
    this.sharedTrunkGeo.dispose();
    this.sharedCrownGeo.dispose();
    this.sharedUmbrellaGeo.dispose();
    this.sharedUmbrellaPoleGeo.dispose();
    this.sharedBillboardFrameGeo.dispose();
    this.sharedBillboardPoleGeo.dispose();
    this.sharedShopSignGeo.dispose();
    this.sharedBillboardFaceGeo.dispose();
    this.sharedDividerGeo.dispose();
    this.sharedWireGeo.dispose();
    this.sharedZebraGeo.dispose();
    this.sharedSpeedBumpGeo.dispose();
    this.sharedGantryGeo.dispose();
    this.sharedShelterRoofGeo.dispose();
    this.sharedParkGeo.dispose();
    this.sharedPlaneGeo.dispose();
    this.sharedRoadMat.dispose();
    this.sharedApronMat.dispose();
    this.sharedRoadMarkingMat.dispose();
    this.sharedCenterYellowMat.dispose();
    this.sharedLaneWhiteMat.dispose();
    this.sharedCurbMat.dispose();
    this.sharedSidewalkMat.dispose();
    this.sharedGroundMat.dispose();
    this.sharedMidMat.dispose();
    this.sharedFarMat.dispose();
    this.sharedRooftopMat.dispose();
    this.sharedTankMat.dispose();
    this.sharedAwningMat.dispose();
    this.sharedPoleMat.dispose();
    this.sharedBulbMat.dispose();
    this.sharedTrunkMat.dispose();
    this.sharedLeafMat.dispose();
    this.sharedUmbrellaMat.dispose();
    this.sharedDividerMat.dispose();
    this.sharedContainerMat.dispose();
    this.sharedWireMat.dispose();
    this.sharedZebraMat.dispose();
    this.sharedBumpMat.dispose();
    this.sharedGantryMat.dispose();
    this.sharedShelterMat.dispose();
    this.sharedWallMat.dispose();
    this.sharedParkMat.dispose();
    this.sharedCartMat.dispose();
    this.sharedDumpsterMat.dispose();
    this.sharedShopfrontMat.dispose();
    this.sharedAcMat.dispose();
    this.sharedBalconyMat.dispose();
    this.sharedLaundryMat.dispose();
    this.facadeMats.forEach((m) => m.dispose());
    this.windowBayMats.forEach((m) => m.dispose());
    this.shopCellMats.forEach((m) => m.dispose());
    this.shopSignMats.forEach((m) => m.dispose());
    this.billboardMats.forEach((m) => m.dispose());
  }
}
