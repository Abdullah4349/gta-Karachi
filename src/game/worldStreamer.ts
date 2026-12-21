/**
 * World Partition 500×500m Sector Streamer driven directly by OpenStreetMap roads,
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
  ImportedGeoDataset,
  KARACHI_NEIGHBORHOODS,
  KarachiNeighborhood,
  LocalPoint,
  WORLD_GEO_SCALE,
  wgs84ToLocal,
} from './geoCoords';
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

interface SectorHandle {
  key: string;
  sx: number;
  sz: number;
  lod: SectorLod;
  group: THREE.Group;
  colliders: CityCollider[];
  colliderSynced: boolean;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

const MAZAR_POS = wgs84ToLocal(24.8754, 67.0409, WORLD_GEO_SCALE);
const EMPRESS_POS = wgs84ToLocal(24.8615, 67.0289, WORLD_GEO_SCALE);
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
  uvRepeatLength = 12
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
    uvs.push(0, vCoord, 1, vCoord);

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
  private pendingRebuildKeys = new Set<string>();

  // Shared reusable geometries (disposed on dispose())
  private sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private sharedTankGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.4, 8);
  private sharedPoleGeo = new THREE.CylinderGeometry(0.08, 0.13, 6.2, 6);
  private sharedArmGeo = new THREE.BoxGeometry(1.7, 0.12, 0.12);
  private sharedBulbGeo = new THREE.SphereGeometry(0.18, 6, 6);
  private sharedTrunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 7.2, 6);
  private sharedCrownGeo = new THREE.ConeGeometry(2.6, 2.7, 7);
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

  // Shared materials
  private sharedRoadMat: THREE.MeshStandardMaterial;
  private sharedRoadMarkingMat: THREE.MeshBasicMaterial;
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
  private shopSignMats: THREE.MeshStandardMaterial[];
  private billboardMats: THREE.MeshStandardMaterial[];
  private markingTex: THREE.CanvasTexture;
  private facadeMats: THREE.MeshStandardMaterial[];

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
      color: 0xd8d6d0,
      roughness: 0.88,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedApronMat = new THREE.MeshStandardMaterial({
      color: 0x3b3d42,
      roughness: 0.9,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedRoadMarkingMat = new THREE.MeshBasicMaterial({
      map: this.markingTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.sharedSidewalkMat = new THREE.MeshStandardMaterial({
      map: textures.sidewalk,
      color: 0xc8bfa9,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.sharedGroundMat = new THREE.MeshStandardMaterial({
      color: 0x9c8c72,
      roughness: 0.96,
      metalness: 0.02,
    });
    this.sharedMidMat = new THREE.MeshStandardMaterial({
      color: 0xc4b7a2,
      roughness: 0.88,
      metalness: 0.08,
    });
    this.sharedFarMat = new THREE.MeshBasicMaterial({
      color: 0x968b7a,
    });
    this.sharedRooftopMat = new THREE.MeshStandardMaterial({
      color: 0x6f695e,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.sharedTankMat = new THREE.MeshStandardMaterial({
      color: 0xd5dce0,
      roughness: 0.45,
      metalness: 0.15,
    });
    this.sharedAwningMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.sharedPoleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.52,
      metalness: 0.55,
    });
    this.sharedBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffb347,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    this.sharedTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4632,
      roughness: 0.95,
    });
    this.sharedLeafMat = new THREE.MeshStandardMaterial({
      color: 0x2f6b3a,
      roughness: 0.8,
    });
    this.sharedUmbrellaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
    });
    this.sharedDividerMat = new THREE.MeshStandardMaterial({
      color: 0xb7b2a8,
      roughness: 0.92,
    });
    this.sharedContainerMat = new THREE.MeshStandardMaterial({
      map: textures.containerMap,
      roughness: 0.62,
      metalness: 0.35,
    });
    this.sharedWireMat = new THREE.MeshBasicMaterial({ color: 0x16191e });
    this.sharedZebraMat = new THREE.MeshBasicMaterial({
      color: 0xf4f0e6,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.sharedBumpMat = new THREE.MeshStandardMaterial({ color: 0xe5a514, roughness: 0.78 });
    this.sharedGantryMat = new THREE.MeshStandardMaterial({
      color: 0x0f5132,
      emissive: 0x0a3822,
      emissiveIntensity: 0.28,
      roughness: 0.45,
    });
    this.sharedShelterMat = new THREE.MeshStandardMaterial({ color: 0x196848, roughness: 0.58, metalness: 0.2 });
    this.sharedWallMat = new THREE.MeshStandardMaterial({ color: 0xbda98d, roughness: 0.92 });
    this.sharedParkMat = new THREE.MeshStandardMaterial({ color: 0x35693d, roughness: 0.96 });
    this.sharedCartMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74 });
    this.sharedDumpsterMat = new THREE.MeshStandardMaterial({ color: 0x264b3b, roughness: 0.7, metalness: 0.25 });

    // Multi-facade PBR materials WITH night-glowing window emissive maps
    this.facadeMats = textures.buildingFacades.map((tex, idx) => {
      const emTex = textures.emissiveWindows[idx];
      const isGlass = idx === 2 || idx === 7;
      return new THREE.MeshStandardMaterial({
        map: tex,
        emissive: emTex ? 0xffcc78 : 0x000000,
        emissiveMap: emTex ?? null,
        emissiveIntensity: 0.08,
        roughness: isGlass ? 0.3 : 0.86,
        metalness: isGlass ? 0.55 : 0.04,
      });
    });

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

  public rebuildAllLoaded(): void {
    for (const [k, s] of this.sectors.entries()) {
      this.disposeSector(s);
      this.sectors.delete(k);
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
    for (const m of this.facadeMats) {
      if (m.emissiveMap) m.emissiveIntensity = 0.05 + factor * 0.9;
    }
    for (const m of this.shopSignMats) {
      m.emissiveIntensity = 0.22 + factor * 1.1;
    }
    for (const m of this.billboardMats) {
      m.emissiveIntensity = 0.15 + factor * 0.95;
    }
  }

  public update(playerX: number, playerZ: number): void {
    const csx = Math.round(playerX / SECTOR_SIZE);
    const csz = Math.round(playerZ / SECTOR_SIZE);
    const centerKey = getSectorKey(csx, csz);

    if (centerKey !== this.lastCenterKey) {
      this.lastCenterKey = centerKey;
      void this.osmStore.ensureTileLoaded(csx, csz, SECTOR_SIZE, false);
    }

    if (this.pendingRebuildKeys.size > 0) {
      for (const key of this.pendingRebuildKeys) {
        const existing = this.sectors.get(key);
        if (existing) {
          this.disposeSector(existing);
          this.sectors.delete(key);
        }
      }
      this.pendingRebuildKeys.clear();
    }

    const activeRadiusSectors = 3;
    let nearCount = 0;
    let midCount = 0;
    let farCount = 0;
    let activeColliders = 0;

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
          dist <= NEAR_RADIUS + SECTOR_SIZE * 0.48
            ? 'near'
            : dist <= MID_RADIUS + SECTOR_SIZE * 0.5
              ? 'mid'
              : 'far';

        const existing = this.sectors.get(key);
        if (!existing || existing.lod !== desiredLod) {
          if (existing) this.disposeSector(existing);
          const built = this.buildSector(sx, sz, desiredLod);
          this.sectors.set(key, built);
          this.root.add(built.group);
          if (desiredLod === 'near' && built.colliders.length > 0) {
            this.onSyncColliders(`sector_${key}`, built.colliders);
            built.colliderSynced = true;
          }
        }

        const active = this.sectors.get(key)!;
        if (active.lod === 'near') {
          nearCount++;
          activeColliders += active.colliders.length;
        } else if (active.lod === 'mid') {
          midCount++;
        } else {
          farCount++;
        }
      }
    }

    for (const [key, sector] of this.sectors.entries()) {
      const dist = Math.hypot(sector.sx * SECTOR_SIZE - playerX, sector.sz * SECTOR_SIZE - playerZ);
      if (dist > UNLOAD_RADIUS) {
        this.disposeSector(sector);
        this.sectors.delete(key);
        this.unloadedTotal++;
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

    for (const road of roads) {
      if (lod === 'far' && (road.highway === 'residential' || road.highway === 'service')) continue;

      let ownsAny = false;
      for (let i = 0; i < road.points.length - 1; i++) {
        if (isSegmentInBounds(road.points[i], road.points[i + 1], minX, maxX, minZ, maxZ)) {
          ownsAny = true;
          break;
        }
      }
      if (!ownsAny) continue;

      const roadGeo = buildRibbonGeometry(road.points, road.width, 0.03, 0, 14);
      if (roadGeo) {
        const roadMesh = new THREE.Mesh(roadGeo, this.sharedRoadMat);
        roadMesh.receiveShadow = lod === 'near';
        group.add(roadMesh);
        geometries.push(roadGeo);
      }

      if (lod !== 'far') {
        for (const p of road.points) {
          if (p.x < minX || p.x >= maxX || p.z < minZ || p.z >= maxZ) continue;
          const jKey = `${Math.round(p.x / 2)},${Math.round(p.z / 2)}`;
          if (renderedJunctions.has(jKey)) continue;
          renderedJunctions.add(jKey);
          const capGeo = new THREE.CircleGeometry(road.width * 0.56, 12);
          capGeo.rotateX(-Math.PI / 2);
          const cap = new THREE.Mesh(capGeo, this.sharedApronMat);
          cap.position.set(p.x, 0.025, p.z);
          group.add(cap);
          geometries.push(capGeo);
        }
      }

      if (lod === 'near' && road.width >= 7.5) {
        if (road.width >= 10) {
          const markGeo = buildRibbonGeometry(road.points, 0.42, 0.055, 0, 12);
          if (markGeo) {
            group.add(new THREE.Mesh(markGeo, this.sharedRoadMarkingMat));
            geometries.push(markGeo);
          }
        }

        const curbOffset = road.width * 0.5 + 1.5;
        const leftCurb = buildRibbonGeometry(road.points, 3.0, 0.09, -curbOffset, 10);
        const rightCurb = buildRibbonGeometry(road.points, 3.0, 0.09, curbOffset, 10);
        if (leftCurb) {
          const lm = new THREE.Mesh(leftCurb, this.sharedSidewalkMat);
          lm.receiveShadow = true;
          group.add(lm);
          geometries.push(leftCurb);
        }
        if (rightCurb) {
          const rm = new THREE.Mesh(rightCurb, this.sharedSidewalkMat);
          rm.receiveShadow = true;
          group.add(rm);
          geometries.push(rightCurb);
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

    // Ground slab north of real coastline
    const coastZ = getCoastlineZ(cx);
    const landMaxZ = Math.min(maxZ, coastZ + 8);
    if (landMaxZ > minZ) {
      const landD = landMaxZ - minZ;
      const gGeo = new THREE.PlaneGeometry(SECTOR_SIZE, landD);
      gGeo.rotateX(-Math.PI / 2);
      const ground = new THREE.Mesh(gGeo, this.sharedGroundMat);
      ground.position.set(cx, -0.05, minZ + landD * 0.5);
      ground.receiveShadow = lod === 'near';
      group.add(ground);
      geometries.push(gGeo);
    }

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

    const isProtectedPlaza = (x: number, z: number, pad = 0) =>
      Math.hypot(x - EMPRESS_POS.x, z - EMPRESS_POS.z) < 28 + pad ||
      Math.hypot(x - MAZAR_POS.x, z - MAZAR_POS.z) < 42 + pad;

    // 1. Real OSM / GeoJSON footprints
    const realFootprints = this.osmStore.getBuildingsInBounds(minX, maxX, minZ, maxZ);
    for (const fp of realFootprints) {
      if (isProtectedPlaza(fp.x, fp.z)) continue;
      if (fp.z > getCoastlineZ(fp.x) - 10) continue;
      bldgs.push({
        x: fp.x,
        z: fp.z,
        w: fp.w,
        d: fp.d,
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
    // Spawns tightly oriented along BOTH sides of every real OpenStreetMap road in NEAR sectors
    if (lod === 'near' || lod === 'mid') {
      const roadSampleStep = lod === 'near' ? 20 : 38;
      for (const road of roads) {
        const isMajor = road.highway === 'motorway' || road.highway === 'trunk' || road.highway === 'primary';
        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i];
          const b = road.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 12) continue;
          const tx = dx / len;
          const tz = dz / len;
          const nx = -tz;
          const nz = tx;
          const roadRotY = Math.atan2(dx, dz);

          const steps = Math.floor(len / roadSampleStep);
          for (let s = 1; s < steps; s++) {
            const distAlong = s * roadSampleStep;
            const px = a.x + tx * distAlong;
            const pz = a.z + tz * distAlong;
            if (px < minX || px >= maxX || pz < minZ || pz >= maxZ) continue;
            if (pz > getCoastlineZ(px) - 10) continue;

            // Concrete median dividers on wide trunk/motorway boulevards
            if (lod === 'near' && (road.highway === 'trunk' || road.highway === 'motorway') && s % 1 === 0) {
              dividers.push({ x: px, z: pz, rotY: roadRotY });
            }

            // Streetlights, overhead power wires, bus stops, carts, chai tables, zebras & boulevard trees
            if (lod === 'near') {
              const side = s % 2 === 0 ? 1 : -1;
              const curbD = road.width * 0.5 + 2.4;
              const lx = px + nx * curbD * side;
              const lz = pz + nz * curbD * side;
              const prevPole = poles.length > 0 ? poles[poles.length - 1] : null;
              if (!isProtectedPlaza(lx, lz, 4) && lz < getCoastlineZ(lx) - 6) {
                poles.push({
                  x: lx,
                  z: lz,
                  rotY: roadRotY + (side > 0 ? Math.PI : 0),
                });
                // Tangled Karachi overhead power wires linking adjacent same-side street poles
                if (this.densityScale >= 0.9 && prevPole && Math.hypot(lx - prevPole.x, lz - prevPole.z) < 46 && wireSpans.length < 48) {
                  wireSpans.push({ ax: prevPole.x, az: prevPole.z, bx: lx, bz: lz });
                }
              }

              if (rng() < (isMajor ? 0.68 : 0.45) * Math.min(1.25, this.densityScale)) {
                const txPos = px - nx * (curbD + 0.6) * side;
                const tzPos = pz - nz * (curbD + 0.6) * side;
                if (!isProtectedPlaza(txPos, tzPos, 4) && tzPos < getCoastlineZ(txPos) - 5) {
                  trees.push({ x: txPos, z: tzPos, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.6 });
                }
              }

              // Vendor umbrellas near bustling bazaars & coastal promenades
              if ((nb.style === 'colonial' || nb.style === 'coastal') && rng() < 0.25 * this.densityScale) {
                const ux = px + nx * (curbD + 1.2) * side;
                const uz = pz + nz * (curbD + 1.2) * side;
                if (!isProtectedPlaza(ux, uz, 4) && uz < getCoastlineZ(ux) - 5) {
                  umbrellas.push({
                    x: ux,
                    z: uz,
                    rotY: 0,
                    colorHex: UMBRELLA_COLORS[Math.floor(rng() * UMBRELLA_COLORS.length)],
                  });
                }
              }

              // Fruit / sabzi pushcarts (thelas) along bazaar curbs
              if (nb.style !== 'industrial' && rng() < 0.16 * this.densityScale && carts.length < 18) {
                const cx2 = px + nx * (road.width * 0.5 + 1.65) * side;
                const cz2 = pz + nz * (road.width * 0.5 + 1.65) * side;
                if (!isProtectedPlaza(cx2, cz2, 3) && cz2 < getCoastlineZ(cx2) - 6) {
                  carts.push({
                    x: cx2,
                    z: cz2,
                    rotY: roadRotY,
                    colorHex: [0xc2410c, 0x15803d, 0xb45309, 0xbe123c][Math.floor(rng() * 4)],
                  });
                }
              }

              // Roadside chai dhaba seating clusters
              if ((nb.style === 'colonial' || nb.style === 'dense_residential' || nb.style === 'coastal') && rng() < 0.14 * this.densityScale && chaiSets.length < 16) {
                const dx2 = px - nx * (road.width * 0.5 + 2.8) * side;
                const dz2 = pz - nz * (road.width * 0.5 + 2.8) * side;
                if (!isProtectedPlaza(dx2, dz2, 4) && dz2 < getCoastlineZ(dx2) - 6) {
                  chaiSets.push({ x: dx2, z: dz2, rotY: roadRotY });
                }
              }

              // Bus stop shelters on primary/secondary corridors
              if ((road.highway === 'primary' || road.highway === 'secondary') && s % 6 === 2 && shelters.length < 8) {
                const sx2 = px + nx * (road.width * 0.5 + 2.4) * side;
                const sz2 = pz + nz * (road.width * 0.5 + 2.4) * side;
                if (!isProtectedPlaza(sx2, sz2, 6) && sz2 < getCoastlineZ(sz2) - 6) {
                  shelters.push({ x: sx2, z: sz2, rotY: roadRotY });
                }
              }

              // Dumpsters tucked beside sidewalks
              if (rng() < 0.12 * this.densityScale && dumpsters.length < 20) {
                const bx2 = px + nx * (road.width * 0.5 + 3.0) * side;
                const bz2 = pz + nz * (road.width * 0.5 + 3.0) * side;
                if (!isProtectedPlaza(bx2, bz2, 3)) {
                  dumpsters.push({ x: bx2, z: bz2, rotY: roadRotY });
                }
              }

              // Speed breakers on residential / tertiary roads
              if ((road.highway === 'residential' || road.highway === 'tertiary') && s % 4 === 2 && bumps.length < 14) {
                bumps.push({ x: px, z: pz, rotY: roadRotY, w: road.width * 0.88 });
              }

              // Zebra crosswalk stripes near road ends / major spacing
              if (s === 1 && road.width >= 9 && zebras.length < 24) {
                zebras.push({ x: px, z: pz, rotY: roadRotY, w: road.width * 0.82 });
              }

              // Overhead green highway gantry signs on Shahrah / trunk expressways
              if ((road.highway === 'trunk' || road.highway === 'motorway') && s % 7 === 3 && gantries.length < 3) {
                gantries.push({ x: px, z: pz, rotY: roadRotY });
              }

              // Occasional tall Karachi billboard on major roads
              if (isMajor && s % 5 === 0 && billboardSpots.length < 5 && !isProtectedPlaza(px, pz, 8)) {
                billboardSpots.push({
                  x: px + nx * (road.width * 0.5 + 4.8) * side,
                  z: pz + nz * (road.width * 0.5 + 4.8) * side,
                  rotY: roadRotY + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
                });
              }
            }

            // Spawn aligned streetfront buildings facing BOTH sides of the road!
            for (const side of [-1, 1]) {
              if (bldgs.length >= (lod === 'near' ? 185 : 95)) break;
              if (rng() > (lod === 'near' ? 0.78 * nb.buildingDensity + 0.14 : 0.45)) continue;

              const w = 10 + rng() * 9; // frontage depth along perpendicular
              const d = 12 + rng() * 6; // frontage length along road
              const setback = road.width * 0.5 + 4.0 + w * 0.5;
              const bx = px + nx * setback * side;
              const bz = pz + nz * setback * side;

              if (bx < minX + 4 || bx >= maxX - 4 || bz < minZ + 4 || bz >= maxZ - 4) continue;
              if (bz > getCoastlineZ(bx) - 14) continue;
              if (isProtectedPlaza(bx, bz, 6)) continue;
              if (this.osmStore.isNearAnyRoad(bx, bz, Math.min(w, d) * 0.42)) continue;

              const h = THREE.MathUtils.clamp(
                nb.avgHeight * (0.45 + rng() * 1.35) + (isMajor && rng() > 0.65 ? 10 : 0),
                6.5,
                nb.maxHeight
              );
              const isCommercialFront = nb.style === 'colonial' || nb.style === 'commercial' || rng() > 0.45;
              bldgs.push({
                x: bx,
                z: bz,
                w,
                d,
                h,
                rotationY: roadRotY,
                styleIdx: pickStyleForNeighborhood(nb, rng, facadeCount),
                isRealFootprint: false,
                isStreetfront: true,
                tintHex: pickTintForNeighborhood(nb, rng),
                hasAwning: lod === 'near' && isCommercialFront && rng() > 0.3,
                awningColor: AWNING_PALETTE[Math.floor(rng() * AWNING_PALETTE.length)],
                hasTank: rng() > 0.4,
              });

              // Mount glowing Urdu/English Pakistani shop sign facing the street!
              if (lod === 'near' && isCommercialFront && shopSignSpots.length < 28 && rng() < 0.42) {
                const faceOffset = w * 0.5 + 0.18;
                shopSignSpots.push({
                  x: bx - nx * faceOffset * side,
                  y: 3.9 + rng() * 0.7,
                  z: bz - nz * faceOffset * side,
                  rotY: roadRotY + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
                  matIdx: Math.floor(rng() * this.shopSignMats.length),
                });
              }
            }
          }
        }
      }
    }

    // 3. Dense Inner-Block Infill (fills background blocks with varied Karachi mid-rises, parks & compound walls!)
    const targetTotal = Math.round(
      (lod === 'near' ? 195 * nb.buildingDensity : lod === 'mid' ? 90 * nb.buildingDensity : 32 * nb.buildingDensity) *
        (lod === 'near' ? Math.max(0.55, Math.min(1.25, this.densityScale)) : 1.0)
    );
    let attempts = 0;
    while (bldgs.length < targetTotal && attempts < targetTotal * 3) {
      attempts++;
      const bx = minX + 14 + rng() * (SECTOR_SIZE - 28);
      const bz = minZ + 14 + rng() * (SECTOR_SIZE - 28);
      if (bz > getCoastlineZ(bx) - 18) continue;
      if (isProtectedPlaza(bx, bz, 6)) continue;

      const w = 11 + rng() * 20;
      const d = 11 + rng() * 20;
      if (this.osmStore.isNearAnyRoad(bx, bz, Math.max(w, d) * 0.52 + 3.0)) continue;

      // Occasional neighborhood green park patch with trees instead of flat tan void
      if (lod === 'near' && parks.length < 6 && rng() < 0.08) {
        const pw = 24 + rng() * 26;
        const pd = 24 + rng() * 26;
        if (!this.osmStore.isNearAnyRoad(bx, bz, Math.max(pw, pd) * 0.5)) {
          parks.push({ x: bx, z: bz, w: pw, d: pd });
          for (let pt = 0; pt < 5; pt++) {
            trees.push({
              x: bx + (rng() - 0.5) * (pw - 6),
              z: bz + (rng() - 0.5) * (pd - 6),
              rotY: rng() * Math.PI * 2,
              scale: 0.9 + rng() * 0.5,
            });
          }
          continue;
        }
      }

      // Compound perimeter wall around occasional residential plots
      if (lod === 'near' && nb.style === 'dense_residential' && walls.length < 22 && rng() < 0.16) {
        walls.push({ x: bx, z: bz, w: w + 4, d: d + 4, rotY: 0 });
      }

      // Industrial port zones get colorful stacked shipping container clusters too!
      if (lod === 'near' && nb.style === 'industrial' && rng() < 0.35 && containerSpots.length < 26) {
        const stacks = 1 + Math.floor(rng() * 3);
        for (let st = 0; st < stacks; st++) {
          containerSpots.push({
            x: bx,
            z: bz + st * 0.01,
            rotY: (Math.floor(rng() * 2) * Math.PI) / 2,
            scale: st, // used as vertical stack index
            colorHex: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)],
          });
        }
        continue;
      }

      const h = THREE.MathUtils.clamp(nb.avgHeight * (0.5 + rng() * 1.3), 7, nb.maxHeight);
      bldgs.push({
        x: bx,
        z: bz,
        w,
        d,
        h,
        rotationY: (rng() - 0.5) * 0.18,
        styleIdx: pickStyleForNeighborhood(nb, rng, facadeCount),
        isRealFootprint: false,
        isStreetfront: false,
        tintHex: pickTintForNeighborhood(nb, rng),
        hasAwning: false,
        awningColor: 0x155d47,
        hasTank: rng() > 0.35,
      });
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
        // Bucket by facade style index so neighboring buildings look genuinely diverse!
        const buckets = new Map<number, SectorBuildingData[]>();
        for (const b of bldgs) {
          const list = buckets.get(b.styleIdx) ?? [];
          list.push(b);
          buckets.set(b.styleIdx, list);
        }

        for (const [styleIdx, list] of buckets.entries()) {
          const mat = this.facadeMats[styleIdx % this.facadeMats.length];
          const inst = new THREE.InstancedMesh(this.sharedBoxGeo, mat, list.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          list.forEach((b, idx) => {
            dummy.position.set(b.x, b.h * 0.5, b.z);
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(b.w, b.h, b.d);
            dummy.updateMatrix();
            inst.setMatrixAt(idx, dummy.matrix);
            tint.setHex(b.tintHex).offsetHSL(0, 0, (rng() - 0.5) * 0.14);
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

        // Rooftop stairwell/parapet caps
        const capInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedRooftopMat, bldgs.length);
        bldgs.forEach((b, idx) => {
          dummy.position.set(b.x, b.h + 0.7, b.z);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.scale.set(b.w * 0.56, 1.4, b.d * 0.52);
          dummy.updateMatrix();
          capInst.setMatrixAt(idx, dummy.matrix);
        });
        capInst.instanceMatrix.needsUpdate = true;
        capInst.computeBoundingSphere();
        group.add(capInst);

        // Stepped upper crown tiers on tall Karachi high-rises (>24m) for varied skylines
        const towerList = bldgs.filter((b) => b.h > 24);
        if (towerList.length > 0) {
          const crownInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.facadeMats[2 % this.facadeMats.length], towerList.length);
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

        // Cylindrical rooftop water tanks (signature Karachi skyline detail!)
        const tankList = bldgs.filter((b) => b.hasTank);
        if (tankList.length > 0) {
          const tankInst = new THREE.InstancedMesh(this.sharedTankGeo, this.sharedTankMat, tankList.length);
          tankList.forEach((b, idx) => {
            const extraOffset = b.h > 24 ? 3.2 + (b.h - 24) * 0.16 : 0;
            dummy.position.set(b.x + b.w * 0.22, b.h + 0.7 + extraOffset, b.z - b.d * 0.18);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(0.85 + rng() * 0.3);
            dummy.updateMatrix();
            tankInst.setMatrixAt(idx, dummy.matrix);
          });
          tankInst.instanceMatrix.needsUpdate = true;
          tankInst.computeBoundingSphere();
          group.add(tankInst);
        }

        // Colorful Pakistani ground-floor storefront awnings
        const awningList = bldgs.filter((b) => b.hasAwning);
        if (awningList.length > 0) {
          const awnInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedAwningMat, awningList.length);
          awningList.forEach((b, idx) => {
            dummy.position.set(b.x, 3.05, b.z);
            dummy.rotation.set(0, b.rotationY, 0);
            dummy.scale.set(b.w + 1.9, 0.32, b.d + 1.6);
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
      // Streetlights + glowing bulbs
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
        });
        poleInst.instanceMatrix.needsUpdate = true;
        armInst.instanceMatrix.needsUpdate = true;
        bulbInst.instanceMatrix.needsUpdate = true;
        poleInst.computeBoundingSphere();
        armInst.computeBoundingSphere();
        bulbInst.computeBoundingSphere();
        group.add(poleInst, armInst, bulbInst);
      }

      // Boulevard trees & coastal palms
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

          dummy.position.set(t.x, 7.6 * sc, t.z);
          dummy.scale.set(sc * 1.05, sc * 1.1, sc * 1.05);
          dummy.updateMatrix();
          crownInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(0x2f6b3a).offsetHSL((rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.14);
          crownInst.setColorAt(idx, tint);
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        crownInst.instanceMatrix.needsUpdate = true;
        if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
        trunkInst.computeBoundingSphere();
        crownInst.computeBoundingSphere();
        group.add(trunkInst, crownInst);
      }

      // Colorful bazaar / coastal vendor umbrellas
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
        containerSpots.forEach((c, idx) => {
          const stackIdx = c.scale ?? 0;
          dummy.position.set(c.x, 1.3 + stackIdx * 2.65, c.z);
          dummy.rotation.set(0, c.rotY, 0);
          dummy.scale.set(6.2, 2.6, 2.5);
          dummy.updateMatrix();
          cInst.setMatrixAt(idx, dummy.matrix);
          tint.setHex(c.colorHex ?? 0x1d4e89);
          cInst.setColorAt(idx, tint);
        });
        cInst.instanceMatrix.needsUpdate = true;
        if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
        cInst.computeBoundingSphere();
        group.add(cInst);
      }

      // Overhead tangled Karachi power cables linking poles
      if (wireSpans.length > 0) {
        const wireInst = new THREE.InstancedMesh(this.sharedWireGeo, this.sharedWireMat, wireSpans.length);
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

      // Low residential compound perimeter walls
      if (walls.length > 0) {
        const wallInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedWallMat, walls.length * 2);
        let wi = 0;
        walls.forEach((wl) => {
          dummy.position.set(wl.x, 0.9, wl.z - wl.d * 0.5);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(wl.w, 1.8, 0.42);
          dummy.updateMatrix();
          wallInst.setMatrixAt(wi++, dummy.matrix);
          dummy.position.set(wl.x, 0.9, wl.z + wl.d * 0.5);
          dummy.updateMatrix();
          wallInst.setMatrixAt(wi++, dummy.matrix);
        });
        wallInst.instanceMatrix.needsUpdate = true;
        wallInst.computeBoundingSphere();
        group.add(wallInst);
      }

      // Bus stop shelters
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
        });
        sRoof.instanceMatrix.needsUpdate = true;
        sBack.instanceMatrix.needsUpdate = true;
        sRoof.computeBoundingSphere();
        sBack.computeBoundingSphere();
        group.add(sRoof, sBack);
      }

      // Fruit / sabzi pushcarts (thelas)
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
        });
        cartBase.instanceMatrix.needsUpdate = true;
        cartPile.instanceMatrix.needsUpdate = true;
        if (cartBase.instanceColor) cartBase.instanceColor.needsUpdate = true;
        if (cartPile.instanceColor) cartPile.instanceColor.needsUpdate = true;
        cartBase.computeBoundingSphere();
        cartPile.computeBoundingSphere();
        group.add(cartBase, cartPile);
      }

      // Roadside chai dhaba tables + overhead warm glow bulbs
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
        });
        tblInst.instanceMatrix.needsUpdate = true;
        bulbInst.instanceMatrix.needsUpdate = true;
        if (tblInst.instanceColor) tblInst.instanceColor.needsUpdate = true;
        tblInst.computeBoundingSphere();
        bulbInst.computeBoundingSphere();
        group.add(tblInst, bulbInst);
      }

      // Curbside metal dumpsters
      if (dumpsters.length > 0) {
        const dInst = new THREE.InstancedMesh(this.sharedBoxGeo, this.sharedDumpsterMat, dumpsters.length);
        dumpsters.forEach((dp, idx) => {
          dummy.position.set(dp.x, 0.65, dp.z);
          dummy.rotation.set(0, dp.rotY, 0);
          dummy.scale.set(1.25, 1.25, 1.85);
          dummy.updateMatrix();
          dInst.setMatrixAt(idx, dummy.matrix);
        });
        dInst.instanceMatrix.needsUpdate = true;
        dInst.computeBoundingSphere();
        group.add(dInst);
      }

      // Residential speed breakers (yellow-black rumble humps)
      if (bumps.length > 0) {
        const bInst = new THREE.InstancedMesh(this.sharedSpeedBumpGeo, this.sharedBumpMat, bumps.length);
        bumps.forEach((bp, idx) => {
          dummy.position.set(bp.x, 0.08, bp.z);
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
            dummy.position.set(zb.x + rightX * off, 0.058, zb.z + rightZ * off);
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

      // Tall overhead Karachi billboards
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

    return {
      key,
      sx,
      sz,
      lod,
      group,
      colliders,
      colliderSynced: false,
      geometries,
      materials,
      textures,
    };
  }

  private disposeSector(sector: SectorHandle): void {
    this.root.remove(sector.group);
    if (sector.colliderSynced) {
      this.onRemoveColliders(`sector_${sector.key}`);
      sector.colliderSynced = false;
    }
    sector.geometries.forEach((g) => g.dispose());
    sector.materials.forEach((m) => m.dispose());
    sector.textures.forEach((t) => t.dispose());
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
    this.sharedRoadMat.dispose();
    this.sharedApronMat.dispose();
    this.sharedRoadMarkingMat.dispose();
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
    this.facadeMats.forEach((m) => m.dispose());
    this.shopSignMats.forEach((m) => m.dispose());
    this.billboardMats.forEach((m) => m.dispose());
  }
}
