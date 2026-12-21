/**
 * Unified OpenStreetMap Road Graph, Building Footprints, IndexedDB Tile Cache,
 * and throttled live Overpass API sector fetcher for Greater Karachi.
 *
 * All coordinates are projected to local metric space anchored at
 * Empress Market (24.8615° N, 67.0289° E) via geoCoords.ts.
 */

import { ImportedGeoDataset, LocalPoint, localToWgs84, WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';

export type OsmHighwayClass =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'residential'
  | 'service';

export interface OsmRoadEdge {
  id: string;
  name: string;
  highway: OsmHighwayClass;
  width: number; // total carriageway width (m)
  lanes: number;
  oneway: boolean;
  points: LocalPoint[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  source: 'baseline' | 'overpass' | 'geojson';
}

export interface OsmBuildingFootprint {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotationY: number;
  styleHint: 'colonial' | 'commercial' | 'residential' | 'industrial' | 'coastal';
  source: 'overpass' | 'geojson';
}

export interface OsmTileRecord {
  key: string; // `${sx},${sz}` matching 500m sector grid
  version: number;
  fetchedAt: number;
  roads: OsmRoadEdge[];
  buildings: OsmBuildingFootprint[];
  source: 'overpass' | 'cached';
}

export type OsmFetchState = 'baseline' | 'fetching' | 'live' | 'cached' | 'rate_limited' | 'offline';

export interface OsmStatusSnapshot {
  state: OsmFetchState;
  lastTileKey: string;
  cachedTiles: number;
  liveRoads: number;
  liveBuildings: number;
  baselineRoads: number;
  importedRoads: number;
  importedBuildings: number;
  lastError: string | null;
}

export interface SignalIntersectionDef {
  id: string;
  name: string;
  x: number;
  z: number;
}

const CACHE_DB_NAME = 'gta_karachi_osm_v1';
const CACHE_STORE = 'tiles';
const TILE_SCHEMA_VERSION = 1;
const TILE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const SECTOR_COOLDOWN_MS = 45_000;

export function getRoadWidthForClass(hw: OsmHighwayClass): number {
  switch (hw) {
    case 'motorway':
    case 'trunk':
      return 20;
    case 'primary':
      return 16;
    case 'secondary':
      return 13;
    case 'tertiary':
      return 10.5;
    case 'residential':
      return 8.5;
    case 'service':
      return 6.5;
  }
}

export function getRoadLanesForClass(hw: OsmHighwayClass): number {
  if (hw === 'motorway' || hw === 'trunk') return 4;
  if (hw === 'primary' || hw === 'secondary') return 2;
  return 2;
}

function normalizeHighway(raw: unknown): OsmHighwayClass | null {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'motorway' || s === 'motorway_link') return 'motorway';
  if (s === 'trunk' || s === 'trunk_link') return 'trunk';
  if (s === 'primary' || s === 'primary_link') return 'primary';
  if (s === 'secondary' || s === 'secondary_link') return 'secondary';
  if (s === 'tertiary' || s === 'tertiary_link') return 'tertiary';
  if (s === 'residential' || s === 'unclassified' || s === 'living_street') return 'residential';
  if (s === 'service') return 'service';
  return null;
}

function computeBounds(points: LocalPoint[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

function makeBaselineRoad(
  id: string,
  name: string,
  highway: OsmHighwayClass,
  latLngs: Array<[number, number]>,
  widthOverride?: number,
  oneway = false
): OsmRoadEdge {
  const points = latLngs.map(([lat, lng]) => wgs84ToLocal(lat, lng, WORLD_GEO_SCALE));
  const width = widthOverride ?? getRoadWidthForClass(highway);
  return {
    id,
    name,
    highway,
    width,
    lanes: getRoadLanesForClass(highway),
    oneway,
    points,
    ...computeBounds(points),
    source: 'baseline',
  };
}

// ===== Authentic Embedded OpenStreetMap Arterial & Street Baseline (WGS84) =====
// Guarantees an instant zero-latency real Greater Karachi street network before any live Overpass response arrives.
export const BASELINE_KARACHI_ROADS: OsmRoadEdge[] = [
  // Core Historic Saddar & Empress Market streets
  makeBaselineRoad('osm_ma_jinnah', 'M.A. Jinnah Road', 'primary', [
    [24.8495, 66.9965], // Tower
    [24.8528, 67.0020], // Merewether / Kharadar
    [24.8568, 67.0098], // Civil Hospital / Light House
    [24.8599, 67.0165], // Urdu Bazaar / Regal edge
    [24.8622, 67.0242], // Jama Cloth / Empress north-west
    [24.8632, 67.0294], // Empress Market North
    [24.8675, 67.0345], // Numaish Chowrangi
    [24.8726, 67.0398], // Mazar-e-Quaid west gate
    [24.8794, 67.0432], // Guru Mandir
    [24.8888, 67.0462], // Lasbela / Tin Hatti approach
  ], 17),

  makeBaselineRoad('osm_preedy_st', 'Preedy Street', 'secondary', [
    [24.8622, 67.0242],
    [24.8615, 67.0289], // Empress Market front
    [24.8602, 67.0348], // Lines Area / Saddar east
    [24.8609, 67.0422], // Corridor III link
  ], 13),

  makeBaselineRoad('osm_zaibunnisa', 'Zaibunnisa Street', 'secondary', [
    [24.8615, 67.0289], // Empress Market
    [24.8582, 67.0282], // Bohri Bazaar / Saddar center
    [24.8548, 67.0274], // Regal / Zainab Market
    [24.8505, 67.0270], // Metropole junction
  ], 12),

  makeBaselineRoad('osm_abdullah_haroon', 'Abdullah Haroon Road', 'primary', [
    [24.8632, 67.0294], // Empress Market
    [24.8596, 67.0315], // Saddar electronics
    [24.8554, 67.0319], // Atrium / Zainab
    [24.8512, 67.0316], // Metropole Hotel
    [24.8468, 67.0314], // Frere Hall / FTC link
  ], 14),

  makeBaselineRoad('osm_mansfield', 'Syedna Burhanuddin / Mansfield St', 'tertiary', [
    [24.8624, 67.0268],
    [24.8578, 67.0252],
    [24.8542, 67.0245],
    [24.8516, 67.0256],
  ], 10),

  makeBaselineRoad('osm_burns_rd', 'Burns Road (Food Street)', 'secondary', [
    [24.8598, 67.0165], // MA Jinnah link
    [24.8578, 67.0185], // Fresco Chowk
    [24.8554, 67.0196], // Burns Road heart
    [24.8528, 67.0218], // Arts Council / Shaheen link
    [24.8505, 67.0270], // Connects to Zaibunnisa / Metropole
  ], 11.5),

  makeBaselineRoad('osm_ziauddin', 'Dr. Ziauddin Ahmed Road', 'primary', [
    [24.8568, 67.0098], // Light House / MA Jinnah
    [24.8535, 67.0145], // DJ Science College
    [24.8492, 67.0205], // Shaheen / PIDC
    [24.8454, 67.0264], // PIDC / Club Rd
    [24.8388, 67.0280], // Boat Basin / Clifton bridge
  ], 14),

  makeBaselineRoad('osm_ii_chundrigar', 'I.I. Chundrigar Road', 'primary', [
    [24.8495, 66.9965], // Tower
    [24.8488, 67.0038], // Merewether / Banks
    [24.8485, 67.0110], // Habib Bank Plaza
    [24.8489, 67.0185], // Shaheen Complex
    [24.8454, 67.0264], // PIDC Chowk
  ], 16),

  makeBaselineRoad('osm_club_road', 'Club Road', 'primary', [
    [24.8454, 67.0264], // PIDC
    [24.8470, 67.0314], // Metropole South / Frere Hall
    [24.8504, 67.0385], // Hockey Club / Cantt
    [24.8528, 67.0435], // Gora Qabaristan / Shahrah-e-Faisal start
  ], 16),

  // Major Karachi Expressways & Arterials
  makeBaselineRoad('osm_shahrah_faisal', 'Shahrah-e-Faisal', 'trunk', [
    [24.8512, 67.0316], // Metropole
    [24.8528, 67.0435], // Gora Qabaristan
    [24.8568, 67.0518], // FTC Flyover
    [24.8614, 67.0630], // Nursery
    [24.8655, 67.0752], // Baloch Colony
    [24.8712, 67.0908], // Karsaz
    [24.8788, 67.1105], // Drigh Road
    [24.8842, 67.1365], // Natha Khan / Shah Faisal
    [24.8925, 67.1965], // Malir Halt / Airport corridor
  ], 21),

  makeBaselineRoad('osm_clifton_road', 'Clifton Road & Teen Talwar', 'primary', [
    [24.8512, 67.0316], // Metropole
    [24.8442, 67.0322], // Frere Hall / Three Swords north
    [24.8355, 67.0325], // Clifton Bridge
    [24.8286, 67.0328], // Teen Talwar
    [24.8195, 67.0318], // Do Talwar
    [24.8112, 67.0298], // Clifton Block 4
    [24.8005, 67.0318], // Sea View approach
    [24.7942, 67.0372], // Sea View beach front
  ], 16.5),

  makeBaselineRoad('osm_seaview_drive', 'Sea View / Abdul Sattar Edhi Ave', 'primary', [
    [24.8148, 66.9990], // Boat Basin coastal link
    [24.8086, 67.0165], // Clifton Block 2 coast
    [24.7995, 67.0285], // Village / McDonald's coast
    [24.7942, 67.0372], // Sea View main
    [24.7832, 67.0545], // DHA Phase 6 coast
    [24.7735, 67.0790], // DHA Phase 8 coast
    [24.7720, 67.1080], // Creek Vista
  ], 15.5),

  makeBaselineRoad('osm_mai_kolachi', 'Mai Kolachi Bypass & MT Khan Rd', 'trunk', [
    [24.8495, 66.9965], // Tower
    [24.8390, 66.9945], // Native Jetty / Port
    [24.8300, 66.9862], // Keamari Docks
    [24.8195, 66.9795], // Keamari Harbour
  ], 16),

  makeBaselineRoad('osm_mai_kolachi_east', 'Mai Kolachi Link', 'trunk', [
    [24.8390, 66.9945], // Native Jetty
    [24.8365, 67.0110], // Lalazar
    [24.8330, 67.0225], // Mai Kolachi Bridge
    [24.8286, 67.0328], // Teen Talwar / Boat Basin
  ], 16),

  makeBaselineRoad('osm_ckz_road', 'Chaudhry Khaliq-uz-Zaman Road', 'primary', [
    [24.8286, 67.0328], // Teen Talwar
    [24.8294, 67.0445], // Gizri Bridge west
    [24.8322, 67.0558], // Submarine Chowk
    [24.8415, 67.0642], // Korangi Rd / Defence Mor
    [24.8568, 67.0518], // Connects north to FTC / Shahrah
  ], 14.5),

  makeBaselineRoad('osm_sunset_blvd', 'Sunset Boulevard (DHA)', 'primary', [
    [24.8322, 67.0558], // Submarine Chowk
    [24.8210, 67.0585], // DHA Phase 2
    [24.8058, 67.0612], // DHA Phase 4/5
    [24.7910, 67.0665], // DHA Phase 6
    [24.7735, 67.0790], // Sea View east
  ], 15),

  makeBaselineRoad('osm_korangi_road', 'Korangi Road & Expressway', 'trunk', [
    [24.8415, 67.0642], // Defence Mor
    [24.8368, 67.0840], // Akhtar Colony / Qayyumabad
    [24.8318, 67.1105], // Korangi Crossing
    [24.8322, 67.1295], // Korangi Industrial
    [24.8435, 67.1930], // Landhi
    [24.7810, 67.2740], // Port Qasim
  ], 18),

  makeBaselineRoad('osm_korangi_link_faisal', 'Shahrah-e-Qaideen / Tariq Rd Link', 'secondary', [
    [24.8614, 67.0630], // Nursery
    [24.8698, 67.0598], // Tariq Road center
    [24.8754, 67.0409], // Mazar-e-Quaid East
  ], 13.5),

  makeBaselineRoad('osm_shahrah_qaideen', 'Shahrah-e-Qaideen', 'primary', [
    [24.8614, 67.0630], // Nursery
    [24.8665, 67.0528], // Society / PECHS
    [24.8726, 67.0422], // Mazar-e-Quaid south-east
    [24.8754, 67.0409], // Mazar-e-Quaid main plaza
  ], 15.5),

  makeBaselineRoad('osm_bahadurabad', 'Bahadurabad / Khalid bin Waleed Rd', 'secondary', [
    [24.8698, 67.0598], // Tariq Rd
    [24.8768, 67.0642], // PECHS Block 2
    [24.8821, 67.0680], // Char Minar Chowrangi
    [24.8888, 67.0742], // Stadium Rd link
  ], 13),

  makeBaselineRoad('osm_university_rd', 'University Road', 'trunk', [
    [24.8794, 67.0432], // Guru Mandir
    [24.8855, 67.0558], // Jail Chowrangi
    [24.8962, 67.0715], // Civic Centre / Hassan Square
    [24.9098, 67.0885], // Baitul Mukarram
    [24.9182, 67.0998], // NIPA Chowrangi
    [24.9225, 67.1162], // Safari Park
    [24.9182, 67.1310], // Gulistan-e-Jauhar link
    [24.8925, 67.1965], // Malir Cantt / Model Colony
  ], 19),

  makeBaselineRoad('osm_stadium_road', 'Stadium Road', 'primary', [
    [24.8712, 67.0908], // Karsaz
    [24.8824, 67.0825], // Aga Khan Hospital
    [24.8902, 67.0752], // National Stadium
    [24.8962, 67.0715], // Hassan Square
  ], 15),

  makeBaselineRoad('osm_rashid_minhas', 'Rashid Minhas Road', 'trunk', [
    [24.8788, 67.1105], // Drigh Road
    [24.8968, 67.1082], // Millennium Mall
    [24.9182, 67.0998], // NIPA Chowrangi
    [24.9345, 67.0878], // Lucky One Mall
    [24.9488, 67.0775], // Water Pump / Sohrab Goth
  ], 18),

  makeBaselineRoad('osm_lyari_exp', 'Lyari Expressway & North Corridor', 'motorway', [
    [24.8390, 66.9945], // Port / Mauripur
    [24.8595, 66.9905], // Sher Shah / Lyari west
    [24.8726, 66.9956], // Lyari center
    [24.8880, 67.0185], // Golimar
    [24.9112, 67.0315], // Nazimabad
    [24.9388, 67.0435], // North Nazimabad
    [24.9488, 67.0775], // Sohrab Goth
    [24.9785, 67.0650], // North Karachi
    [25.0210, 67.0615], // Surjani Town
  ], 20),

  makeBaselineRoad('osm_shahrah_pakistan', 'Shahrah-e-Pakistan', 'trunk', [
    [24.8888, 67.0462], // Tin Hatti
    [24.9041, 67.0491], // Liaquatabad
    [24.9225, 67.0585], // Karimabad
    [24.9385, 67.0680], // Water Pump
    [24.9488, 67.0775], // Sohrab Goth
  ], 17),

  makeBaselineRoad('osm_mauripur_link', 'Mauripur / Chakiwara Link', 'secondary', [
    [24.8495, 66.9965], // Tower
    [24.8632, 66.9998], // Lea Market / Chakiwara
    [24.8726, 66.9956], // Lyari
  ], 12.5),

  // Local Saddar cross-streets around Empress Market so spawn area feels genuinely urban
  makeBaselineRoad('osm_saddar_ring_e', 'Corridor III / Lines Area Link', 'tertiary', [
    [24.8675, 67.0345], // Numaish
    [24.8609, 67.0422], // Preedy East
    [24.8528, 67.0435], // Shahrah-e-Faisal
  ], 12),

  makeBaselineRoad('osm_regal_cross', 'Regal Chowk Street', 'tertiary', [
    [24.8599, 67.0165], // MA Jinnah
    [24.8580, 67.0225], // Regal
    [24.8582, 67.0282], // Zaibunnisa
    [24.8596, 67.0315], // Abdullah Haroon
  ], 10),

  makeBaselineRoad('osm_sarmad_st', 'Sarmad / Atrium Cross St', 'tertiary', [
    [24.8548, 67.0274],
    [24.8554, 67.0319],
    [24.8568, 67.0378],
  ], 10),

  makeBaselineRoad('osm_mazar_north_loop', 'Mazar-e-Quaid Promenade', 'secondary', [
    [24.8726, 67.0398],
    [24.8775, 67.0392],
    [24.8794, 67.0432],
  ], 12),
];

// Working 3-phase traffic signals placed at real iconic Karachi intersections
const RAW_SIGNAL_INTERSECTIONS: Array<{ id: string; name: string; lat: number; lng: number }> = [
  { id: 'sig_empress', name: 'Empress Market Chowk', lat: 24.8615, lng: 67.0289 },
  { id: 'sig_numaish', name: 'Numaish Chowrangi', lat: 24.8675, lng: 67.0345 },
  { id: 'sig_metropole', name: 'Metropole Crossing', lat: 24.8512, lng: 67.0316 },
  { id: 'sig_pidc', name: 'PIDC Chowk', lat: 24.8454, lng: 67.0264 },
  { id: 'sig_teen_talwar', name: 'Teen Talwar', lat: 24.8286, lng: 67.0328 },
  { id: 'sig_tower', name: 'Tower Junction', lat: 24.8495, lng: 66.9965 },
  { id: 'sig_fresco', name: 'Fresco / Burns Road', lat: 24.8578, lng: 67.0185 },
  { id: 'sig_nursery', name: 'Nursery Flyover', lat: 24.8614, lng: 67.0630 },
  { id: 'sig_ftc', name: 'FTC Crossing', lat: 24.8568, lng: 67.0518 },
  { id: 'sig_guru_mandir', name: 'Guru Mandir', lat: 24.8794, lng: 67.0432 },
  { id: 'sig_hassan_sq', name: 'Hassan Square', lat: 24.8962, lng: 67.0715 },
  { id: 'sig_nipa', name: 'NIPA Chowrangi', lat: 24.9182, lng: 67.0998 },
  { id: 'sig_karsaz', name: 'Karsaz Junction', lat: 24.8712, lng: 67.0908 },
];

export const SIGNAL_INTERSECTIONS_OSM: SignalIntersectionDef[] = RAW_SIGNAL_INTERSECTIONS.map((s) => {
  const p = wgs84ToLocal(s.lat, s.lng, WORLD_GEO_SCALE);
  return { id: s.id, name: s.name, x: p.x, z: p.z };
});

// ===== IndexedDB Tile Cache =====

function openTileDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CACHE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CACHE_STORE)) {
          db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedTile(key: string): Promise<OsmTileRecord | null> {
  const db = await openTileDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => {
        const rec = req.result as OsmTileRecord | undefined;
        if (!rec || rec.version !== TILE_SCHEMA_VERSION || Date.now() - rec.fetchedAt > TILE_TTL_MS) {
          resolve(null);
        } else {
          resolve({ ...rec, source: 'cached' });
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCachedTile(rec: OsmTileRecord): Promise<void> {
  const db = await openTileDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearTileDb(): Promise<void> {
  const db = await openTileDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ===== Live Overpass Response Parser =====

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

function parseOverpassJson(
  elements: OverpassElement[],
  sectorKey: string
): { roads: OsmRoadEdge[]; buildings: OsmBuildingFootprint[] } {
  const nodes = new Map<number, LocalPoint>();
  for (const el of elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodes.set(el.id, wgs84ToLocal(el.lat, el.lon, WORLD_GEO_SCALE));
    }
  }

  const roads: OsmRoadEdge[] = [];
  const buildings: OsmBuildingFootprint[] = [];

  for (const el of elements) {
    if (el.type !== 'way' || !Array.isArray(el.nodes) || !el.tags) continue;
    const pts: LocalPoint[] = [];
    for (const nid of el.nodes) {
      const pt = nodes.get(nid);
      if (pt) pts.push(pt);
    }
    if (pts.length < 2) continue;

    if (el.tags.highway) {
      const hw = normalizeHighway(el.tags.highway);
      if (!hw) continue;
      // Keep local roads lean and skip tiny alleys under 3m total length
      const bounds = computeBounds(pts);
      if (Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) < 4) continue;
      roads.push({
        id: `ov_${el.id}`,
        name: el.tags.name ?? el.tags['name:en'] ?? hw,
        highway: hw,
        width: getRoadWidthForClass(hw),
        lanes: getRoadLanesForClass(hw),
        oneway: el.tags.oneway === 'yes',
        points: pts,
        ...bounds,
        source: 'overpass',
      });
    } else if (el.tags.building && pts.length >= 4 && buildings.length < 260) {
      const b = computeBounds(pts);
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      if (w < 3 || d < 3 || w > 95 || d > 95) continue;
      const levels = Number(el.tags['building:levels'] ?? 0);
      const rawH = Number(el.tags.height ?? 0);
      const h = Number.isFinite(rawH) && rawH >= 3
        ? Math.min(90, rawH)
        : Number.isFinite(levels) && levels >= 1
          ? Math.min(90, levels * 3.5)
          : 9 + ((el.id * 7) % 14);
      const bType = (el.tags.building ?? '').toLowerCase();
      const styleHint: OsmBuildingFootprint['styleHint'] =
        bType === 'commercial' || bType === 'office' || bType === 'retail'
          ? 'commercial'
          : bType === 'industrial' || bType === 'warehouse'
            ? 'industrial'
            : 'residential';
      buildings.push({
        id: `ovb_${sectorKey}_${el.id}`,
        x: (b.minX + b.maxX) * 0.5,
        z: (b.minZ + b.maxZ) * 0.5,
        w,
        d,
        h,
        rotationY: 0,
        styleHint,
        source: 'overpass',
      });
    }
  }

  return { roads, buildings };
}

// ===== Spatial Road Graph & Live Streaming Store =====

export class OsmKarachiStore {
  public readonly baselineRoads: OsmRoadEdge[] = BASELINE_KARACHI_ROADS;
  private liveTiles = new Map<string, OsmTileRecord>();
  private importedDatasets: ImportedGeoDataset[] = [];
  private importedRoads: OsmRoadEdge[] = [];
  private importedBuildings: OsmBuildingFootprint[] = [];
  private cooldowns = new Map<string, number>();
  private activeAbort: AbortController | null = null;
  private fetchInFlight = false;
  private fetchState: OsmFetchState = 'baseline';
  private lastTileKey = '0,0';
  private lastError: string | null = null;
  private onTileUpdated: ((tileKey: string) => void) | null = null;

  constructor(onTileUpdated?: (tileKey: string) => void) {
    this.onTileUpdated = onTileUpdated ?? null;
  }

  public setOnTileUpdated(cb: (tileKey: string) => void): void {
    this.onTileUpdated = cb;
  }

  public addImportedDataset(ds: ImportedGeoDataset): void {
    this.importedDatasets.push(ds);
    for (const r of ds.roads) {
      if (r.points.length < 2) continue;
      const hw = normalizeHighway(r.highway) ?? 'secondary';
      this.importedRoads.push({
        id: `geo_${r.id}`,
        name: r.name ?? hw,
        highway: hw,
        width: r.width || getRoadWidthForClass(hw),
        lanes: getRoadLanesForClass(hw),
        oneway: false,
        points: r.points,
        ...computeBounds(r.points),
        source: 'geojson',
      });
    }
    for (const b of ds.buildings) {
      this.importedBuildings.push({
        id: `geob_${b.id}`,
        x: b.x,
        z: b.z,
        w: b.w,
        d: b.d,
        h: b.h,
        rotationY: 0,
        styleHint: 'commercial',
        source: 'geojson',
      });
    }
  }

  public hasLiveTile(key: string): boolean {
    return this.liveTiles.has(key);
  }

  public getTile(key: string): OsmTileRecord | undefined {
    return this.liveTiles.get(key);
  }

  public async ensureTileLoaded(
    sx: number,
    sz: number,
    sectorSize: number,
    force = false
  ): Promise<boolean> {
    const key = `${sx},${sz}`;
    this.lastTileKey = key;

    if (!force && this.liveTiles.has(key)) {
      this.fetchState = this.liveTiles.get(key)!.source === 'cached' ? 'cached' : 'live';
      return false;
    }

    // 1. Check IndexedDB cache first (fast, offline-safe, avoids Overpass quota)
    if (!force) {
      const cached = await readCachedTile(key);
      if (cached && cached.roads.length > 0) {
        this.liveTiles.set(key, cached);
        this.fetchState = 'cached';
        this.lastError = null;
        this.onTileUpdated?.(key);
        return true;
      }
    }

    // 2. Throttle live Overpass queries: max 1 in-flight + per-sector cooldown
    const lastAttempt = this.cooldowns.get(key) ?? 0;
    if (!force && Date.now() - lastAttempt < SECTOR_COOLDOWN_MS) return false;
    if (this.fetchInFlight) return false;

    this.cooldowns.set(key, Date.now());
    this.fetchInFlight = true;
    this.fetchState = 'fetching';
    this.lastError = null;

    const minX = sx * sectorSize - sectorSize * 0.55;
    const maxX = sx * sectorSize + sectorSize * 0.55;
    const minZ = sz * sectorSize - sectorSize * 0.55;
    const maxZ = sz * sectorSize + sectorSize * 0.55;

    // Remember: +Z is south (lower latitude), -Z is north (higher latitude)
    const sw = localToWgs84(minX, maxZ, WORLD_GEO_SCALE);
    const ne = localToWgs84(maxX, minZ, WORLD_GEO_SCALE);
    const bbox = `${sw.lat.toFixed(5)},${sw.lng.toFixed(5)},${ne.lat.toFixed(5)},${ne.lng.toFixed(5)}`;

    const query = `[out:json][timeout:18];(way["highway"~"motorway|trunk|primary|secondary|tertiary|residential"](${bbox});way["building"](${bbox}););(._;>;);out body qt;`;

    this.activeAbort?.abort();
    const ctrl = new AbortController();
    this.activeAbort = ctrl;
    const timeoutId = window.setTimeout(() => ctrl.abort(), 14_000);

    try {
      let json: { elements?: OverpassElement[] } | null = null;
      let hitRateLimit = false;

      for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: `data=${encodeURIComponent(query)}`,
            signal: ctrl.signal,
          });
          if (resp.status === 429) {
            hitRateLimit = true;
            continue;
          }
          if (!resp.ok) continue;
          json = (await resp.json()) as { elements?: OverpassElement[] };
          if (json && Array.isArray(json.elements)) break;
        } catch {
          // Try backup mirror
        }
      }

      if (!json || !Array.isArray(json.elements)) {
        this.fetchState = hitRateLimit ? 'rate_limited' : 'offline';
        this.lastError = hitRateLimit
          ? 'Overpass rate limit (429) — using arterial baseline'
          : 'Live Overpass unreachable — using baseline';
        return false;
      }

      const parsed = parseOverpassJson(json.elements, key);
      if (parsed.roads.length === 0 && parsed.buildings.length === 0) {
        this.fetchState = 'baseline';
        return false;
      }

      const rec: OsmTileRecord = {
        key,
        version: TILE_SCHEMA_VERSION,
        fetchedAt: Date.now(),
        roads: parsed.roads,
        buildings: parsed.buildings,
        source: 'overpass',
      };
      this.liveTiles.set(key, rec);
      void writeCachedTile(rec);
      this.fetchState = 'live';
      this.lastError = null;
      this.onTileUpdated?.(key);
      return true;
    } finally {
      window.clearTimeout(timeoutId);
      this.fetchInFlight = false;
    }
  }

  public async clearCache(): Promise<void> {
    this.liveTiles.clear();
    this.cooldowns.clear();
    this.fetchState = 'baseline';
    this.lastError = null;
    await clearTileDb();
  }

  public getRoadsInBounds(minX: number, maxX: number, minZ: number, maxZ: number): OsmRoadEdge[] {
    const out: OsmRoadEdge[] = [];
    const check = (r: OsmRoadEdge) => {
      if (r.maxX >= minX && r.minX <= maxX && r.maxZ >= minZ && r.minZ <= maxZ) {
        out.push(r);
      }
    };

    for (const r of this.baselineRoads) check(r);
    for (const tile of this.liveTiles.values()) {
      for (const r of tile.roads) check(r);
    }
    for (const r of this.importedRoads) check(r);
    return out;
  }

  public getBuildingsInBounds(minX: number, maxX: number, minZ: number, maxZ: number): OsmBuildingFootprint[] {
    const out: OsmBuildingFootprint[] = [];
    for (const tile of this.liveTiles.values()) {
      for (const b of tile.buildings) {
        if (b.x >= minX && b.x < maxX && b.z >= minZ && b.z < maxZ) out.push(b);
      }
    }
    for (const b of this.importedBuildings) {
      if (b.x >= minX && b.x < maxX && b.z >= minZ && b.z < maxZ) out.push(b);
    }
    return out;
  }

  public isNearAnyRoad(x: number, z: number, margin: number): boolean {
    const checkList = (list: OsmRoadEdge[]) => {
      for (const r of list) {
        const pad = r.width * 0.5 + margin;
        if (x < r.minX - pad || x > r.maxX + pad || z < r.minZ - pad || z > r.maxZ + pad) continue;
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i];
          const b = r.points[i + 1];
          const vx = b.x - a.x;
          const vz = b.z - a.z;
          const lenSq = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
          const px = a.x + vx * t;
          const pz = a.z + vz * t;
          if (Math.hypot(x - px, z - pz) < pad) return true;
        }
      }
      return false;
    };

    if (checkList(this.baselineRoads)) return true;
    for (const tile of this.liveTiles.values()) {
      if (checkList(tile.roads)) return true;
    }
    if (checkList(this.importedRoads)) return true;
    return false;
  }

  public findNearestRoadPoint(x: number, z: number): {
    x: number;
    z: number;
    heading: number;
    width: number;
    name: string;
    dist: number;
  } {
    let bestD = Infinity;
    let best = { x, z, heading: 0, width: 12, name: 'Karachi Road', dist: 0 };

    const scan = (list: OsmRoadEdge[]) => {
      for (const r of list) {
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i];
          const b = r.points[i + 1];
          const vx = b.x - a.x;
          const vz = b.z - a.z;
          const lenSq = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
          const px = a.x + vx * t;
          const pz = a.z + vz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d < bestD) {
            bestD = d;
            best = {
              x: px,
              z: pz,
              heading: Math.atan2(vx, vz),
              width: r.width,
              name: r.name,
              dist: d,
            };
          }
        }
      }
    };

    scan(this.baselineRoads);
    for (const tile of this.liveTiles.values()) {
      scan(tile.roads);
    }
    return best;
  }

  public getTrafficEdgesNear(x: number, z: number, radius = 420): OsmRoadEdge[] {
    const candidates = this.getRoadsInBounds(x - radius, x + radius, z - radius, z + radius);
    return candidates.filter((r) => r.points.length >= 2 && r.highway !== 'service');
  }

  public findConnectedEdge(
    current: OsmRoadEdge,
    endX: number,
    endZ: number,
    snapRadius = 26
  ): { road: OsmRoadEdge; ptIndex: number; dir: 1 | -1 } | null {
    const candidates = this.getTrafficEdgesNear(endX, endZ, snapRadius + 20);
    const matches: Array<{ road: OsmRoadEdge; ptIndex: number; dir: 1 | -1 }> = [];
    for (const r of candidates) {
      if (r.id === current.id || r.points.length < 2) continue;
      for (let i = 0; i < r.points.length; i++) {
        const p = r.points[i];
        const d = Math.hypot(p.x - endX, p.z - endZ);
        if (d <= snapRadius) {
          const canGoFwd = i + 1 < r.points.length;
          const canGoBack = i - 1 >= 0;
          if (canGoFwd) matches.push({ road: r, ptIndex: i + 1, dir: 1 });
          if (canGoBack) matches.push({ road: r, ptIndex: i - 1, dir: -1 });
          break;
        }
      }
    }
    if (matches.length === 0) return null;
    return matches[Math.floor(Math.random() * matches.length)];
  }

  public getStatus(): OsmStatusSnapshot {
    let liveRoads = 0;
    let liveBuildings = 0;
    for (const t of this.liveTiles.values()) {
      liveRoads += t.roads.length;
      liveBuildings += t.buildings.length;
    }
    return {
      state: this.fetchState,
      lastTileKey: this.lastTileKey,
      cachedTiles: this.liveTiles.size,
      liveRoads,
      liveBuildings,
      baselineRoads: this.baselineRoads.length,
      importedRoads: this.importedRoads.length,
      importedBuildings: this.importedBuildings.length,
      lastError: this.lastError,
    };
  }

  public dispose(): void {
    this.activeAbort?.abort();
  }
}
