/**
 * Unified OpenStreetMap Road Graph, Building Footprints, IndexedDB Tile Cache,
 * and throttled live Overpass API sector fetcher for Greater Karachi.
 *
 * All coordinates are projected to local metric space anchored at
 * Empress Market (24.8615° N, 67.0289° E) via geoCoords.ts.
 */

import {
  findNearestNeighborhood,
  getCoastlineZ,
  ImportedGeoDataset,
  isPointInCoastalWater,
  LocalPoint,
  localToWgs84,
  WORLD_GEO_SCALE,
  wgs84ToLocal,
} from './geoCoords';
import {
  KARACHI_FLYOVERS,
  KARACHI_ROUNDABOUTS,
  snapFlyoversToRoadNetwork,
} from './karachiStructures';
import { RoadGraph } from './roadGraph';

export { KARACHI_FLYOVERS, KARACHI_ROUNDABOUTS };

export type OsmHighwayClass =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'residential'
  | 'service'
  | 'footway';

export interface OsmRoadEdge {
  id: string;
  name: string;
  highway: OsmHighwayClass;
  width: number; // total carriageway width (m)
  lanes: number;
  oneway: boolean;
  onewayDir?: 1 | -1 | 0;
  surface?: string;
  bridge?: boolean;
  tunnel?: boolean;
  layer?: number;
  junction?: string;
  points: LocalPoint[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  source: 'baseline' | 'overpass' | 'geojson' | 'synthetic';
}

export interface OsmBuildingFootprint {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotationY: number;
  polygon?: LocalPoint[];
  buildingType?: string;
  styleHint: 'colonial' | 'commercial' | 'residential' | 'industrial' | 'coastal';
  source: 'overpass' | 'geojson';
}

export interface OsmPolygonFeature {
  id: string;
  name?: string;
  polygon: LocalPoint[];
}

export interface OsmPoiFeature {
  id: string;
  name: string;
  kind: string;
  x: number;
  z: number;
}

export interface OsmTileRecord {
  key: string; // `${sx},${sz}` matching the 500-Unity-unit sector grid (~2.5km ground cells at scale 0.20)
  version: number;
  fetchedAt: number;
  roads: OsmRoadEdge[];
  buildings: OsmBuildingFootprint[];
  parks?: OsmPolygonFeature[];
  water?: OsmPolygonFeature[];
  pois?: OsmPoiFeature[];
  source: 'overpass' | 'cached' | 'bundled';
}

export interface BundledOsmManifest {
  version: number;
  source: string;
  license: string;
  extractedAt: string;
  osmBaseTimestamp?: string;
  sectorSize: number;
  totals: { roads: number; buildings: number; parks: number; water: number; pois: number; sectors: number };
  sectors: Array<{ key: string; sx: number; sz: number; path: string; roads: number; buildings: number; parks: number; water: number; pois: number }>;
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
    case 'footway':
      return 3.0;
  }
}

export function getRoadLanesForClass(hw: OsmHighwayClass): number {
  if (hw === 'motorway' || hw === 'trunk') return 4;
  if (hw === 'footway') return 1;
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
  if (s === 'footway' || s === 'pedestrian' || s === 'path') return 'footway';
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

function smoothRoadPoints(points: LocalPoint[], cornerOffset = 7.5): LocalPoint[] {
  if (points.length < 3) return points;
  const out: LocalPoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);
    if (l1 < 2 || l2 < 2) {
      out.push(curr);
      continue;
    }
    const dot = (dx1 * dx2 + dz1 * dz2) / (l1 * l2);
    // Only bevel noticeable turns (> ~18 deg)
    if (dot > 0.95) {
      out.push(curr);
      continue;
    }
    const d1 = Math.min(cornerOffset, l1 * 0.32);
    const d2 = Math.min(cornerOffset, l2 * 0.32);
    const pIn = { x: curr.x - (dx1 / l1) * d1, z: curr.z - (dz1 / l1) * d1 };
    const pOut = { x: curr.x + (dx2 / l2) * d2, z: curr.z + (dz2 / l2) * d2 };
    const pMid = {
      x: 0.25 * pIn.x + 0.5 * curr.x + 0.25 * pOut.x,
      z: 0.25 * pIn.z + 0.5 * curr.z + 0.25 * pOut.z,
    };
    out.push(pIn, pMid, pOut);
  }
  out.push(points[points.length - 1]);
  return out;
}

function makeBaselineRoad(
  id: string,
  name: string,
  highway: OsmHighwayClass,
  latLngs: Array<[number, number]>,
  widthOverride?: number,
  oneway = false,
  bridge = false
): OsmRoadEdge {
  const rawPoints = latLngs.map(([lat, lng]) => wgs84ToLocal(lat, lng, WORLD_GEO_SCALE));
  const points = smoothRoadPoints(rawPoints, 8.0);
  const width = widthOverride ?? getRoadWidthForClass(highway);
  return {
    id,
    name,
    highway,
    width,
    lanes: getRoadLanesForClass(highway),
    oneway,
    ...(bridge ? { bridge: true } : {}),
    points,
    ...computeBounds(points),
    source: 'baseline',
  };
}

function makeLocalMasterRoad(
  id: string,
  name: string,
  highway: OsmHighwayClass,
  points: LocalPoint[],
  widthOverride?: number
): OsmRoadEdge {
  const width = widthOverride ?? getRoadWidthForClass(highway);
  return {
    id,
    name,
    highway,
    width,
    lanes: getRoadLanesForClass(highway),
    oneway: false,
    points,
    ...computeBounds(points),
    source: 'synthetic',
  };
}

// ===== Engineered Master Karachi Arterial Network (WGS84 Anchored) =====
// Replaces legacy fragmented streets with smooth, continuously connected, landmark-accurate corridors.
const MASTER_ARTERIAL_ROADS: OsmRoadEdge[] = [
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

  // Coastal & DHA Waterfront Arterials (Keamari, Boat Basin, Clifton, Sea View & DHA Phases 4-8)
  makeBaselineRoad('osm_abdullah_shah_ghazi', 'Abdullah Shah Ghazi Road', 'secondary', [
    [24.8286, 67.0328], // Teen Talwar
    [24.8195, 67.0285], // Clifton Block 2/5
    [24.8112, 67.0265], // Shrine terrace
    [24.8058, 67.0242], // Bagh Ibn-e-Qasim west
    [24.7995, 67.0285], // Sea View corner
  ], 13.5),

  makeBaselineRoad('osm_boat_basin_corniche', 'Boat Basin Corniche Loop', 'secondary', [
    [24.8286, 67.0328], // Teen Talwar
    [24.8240, 67.0238], // Boat Basin North
    [24.8228, 67.0132], // Boat Basin West Jetty
    [24.8148, 67.0122], // Clifton Block 2 Coast
    [24.8086, 67.0165], // Sea View Avenue link
  ], 12.5),

  makeBaselineRoad('osm_keamari_promenade', 'Keamari Harbour & Manora Drive', 'secondary', [
    [24.8195, 66.9795], // Keamari Terminal
    [24.8140, 66.9775], // Keamari Jetty
    [24.8055, 66.9750], // Harbour Channel East
  ], 11.5),

  makeBaselineRoad('osm_khayaban_e_ittehad', 'Khayaban-e-Ittehad (DHA)', 'primary', [
    [24.8322, 67.0558], // Submarine Chowk
    [24.8165, 67.0435], // DHA Phase 2/6
    [24.7995, 67.0472], // Phase 6 Commercial
    [24.7832, 67.0545], // Sea View / Ittehad Shore
  ], 16),

  makeBaselineRoad('osm_khayaban_e_shamsheer', 'Khayaban-e-Shamsheer (DHA)', 'secondary', [
    [24.8058, 67.0612], // Sunset Blvd / Phase 5
    [24.7955, 67.0510], // Phase 5 Stadium
    [24.7905, 67.0385], // Sea View Clocktower
  ], 13.5),

  makeBaselineRoad('osm_khayaban_e_jami', 'Khayaban-e-Jami & Gizri Creek Rd', 'primary', [
    [24.8294, 67.0445], // Gizri Bridge West
    [24.8165, 67.0555], // Phase 4 Commercial
    [24.8045, 67.0655], // Creek Marina overlook
    [24.7865, 67.0692], // DHA Phase 8 Waterfront
  ], 14),

  // Outer Ring Expressways & Cross-City Connectors covering North, East, West & Harbor
  makeBaselineRoad('osm_northern_ring', 'North Karachi – Gulshan Ring Expressway', 'trunk', [
    [24.9785, 67.0650], // North Karachi
    [24.9585, 67.0920], // Sohrab Goth North
    [24.9360, 67.1220], // Scheme 33
    [24.9182, 67.1310], // Gulistan-e-Jauhar
    [24.8925, 67.1965], // Malir Link
  ], 19),

  makeBaselineRoad('osm_malir_landhi_link', 'Malir – Landhi – Korangi Avenue', 'primary', [
    [24.8925, 67.1965], // Malir
    [24.8680, 67.1945], // Model / Airport East
    [24.8435, 67.1930], // Landhi
    [24.8322, 67.1295], // Korangi Industrial
  ], 15.5),

  makeBaselineRoad('osm_mauripur_hawkesbay', 'Mauripur – Hawkesbay Coastal Highway', 'primary', [
    [24.8495, 66.9965], // Tower
    [24.8535, 66.9765], // Sher Shah South
    [24.8460, 66.9420], // Mauripur
    [24.8350, 66.9050], // Sandspit West approach
  ], 15.5),

  makeBaselineRoad('osm_gizri_korangi_bridge', 'Gizri – Korangi Creek Crossing', 'primary', [
    [24.8294, 67.0445], // Gizri Bridge
    [24.8345, 67.0660], // Defence Crossing
    [24.8318, 67.1105], // Korangi Creek Link
  ], 15, false, true),

  // Cross-corridors passing under Baloch Colony, Nagan Chowrangi, Water Pump & connecting Chowrangis
  makeBaselineRoad('osm_shaheed_millat', 'Shaheed-e-Millat Road', 'primary', [
    [24.8475, 67.0810], // Express / Mehmoodabad
    [24.8655, 67.0752], // Under Baloch Colony Flyover
    [24.8758, 67.0652], // Tariq Rd / Khalid bin Waleed crossing
    [24.8855, 67.0558], // Jail Chowrangi
  ], 14.5),

  makeBaselineRoad('osm_sher_shah_suri', 'Sher Shah Suri Road (North Nazimabad)', 'primary', [
    [24.9112, 67.0315], // Nazimabad
    [24.9313, 67.0372], // KDA Chowrangi
    [24.9427, 67.0476], // Five Star Chowrangi
    [24.9536, 67.0576], // Sakhi Hassan Chowrangi
    [24.9643, 67.0675], // Nagan Chowrangi Flyover
    [24.9785, 67.0650], // North Karachi Power House
  ], 16),

  makeBaselineRoad('osm_noor_jahan', 'Shahrah-e-Noor Jahan', 'secondary', [
    [24.9388, 67.0435], // North Nazimabad Block H
    [24.9427, 67.0476], // Five Star Chowrangi
    [24.9385, 67.0680], // Under Water Pump Flyover
    [24.9345, 67.0878], // Lucky One / Rashid Minhas
  ], 13.5),

  makeBaselineRoad('osm_jauhar_link', 'Jauhar Chowrangi – Airport Corridor', 'primary', [
    [24.9182, 67.1310], // Gulistan-e-Jauhar Block 15
    [24.9065, 67.1380], // Jauhar Chowrangi
    [24.8842, 67.1365], // Natha Khan Flyover
  ], 14),

  makeBaselineRoad('osm_charminar_cross', 'Allama Iqbal / Bahadurabad Cross Rd', 'secondary', [
    [24.8855, 67.0558], // Jail Chowrangi
    [24.8821, 67.0680], // Char Minar Chowrangi
    [24.8780, 67.0790], // Bahadurabad East
    [24.8712, 67.0908], // Karsaz / National Stadium link
  ], 13),

  makeBaselineRoad('osm_nagan_suri_cross', 'Sohrab Goth – Nagan Chowrangi Link', 'primary', [
    [24.9690, 67.0480], // Buffer Zone West
    [24.9643, 67.0675], // Under Nagan Chowrangi Flyover
    [24.9585, 67.0920], // Northern Ring
  ], 14),
];

// Snap every flyover center and heading tangent cleanly onto its host arterial polyline
snapFlyoversToRoadNetwork(MASTER_ARTERIAL_ROADS);

const LANDMARK_PLAZA_EXCLUSIONS: Array<{ x: number; z: number; r: number }> = [
  { ...wgs84ToLocal(24.8619, 67.0294, WORLD_GEO_SCALE), r: 22 }, // Empress Market building footprint
  { ...wgs84ToLocal(24.8754, 67.0409, WORLD_GEO_SCALE), r: 34 }, // Mazar-e-Quaid terrace
  ...KARACHI_ROUNDABOUTS.map((rb) => ({ x: rb.x, z: rb.z, r: rb.outerRadius + 4 })),
];

function buildCitywideMasterGridRoads(arterials: OsmRoadEdge[]): OsmRoadEdge[] {
  const out: OsmRoadEdge[] = [];
  const minBound = -2520;
  const maxBound = 2520;
  const step = 110; // Clean 110m engineered blocks across entire playable Karachi map
  const sampleStep = 22;

  const isNearParallelArterial = (px: number, pz: number, dirX: number, dirZ: number): boolean => {
    for (const art of arterials) {
      const thresh = art.width * 0.5 + 16;
      if (px < art.minX - thresh || px > art.maxX + thresh || pz < art.minZ - thresh || pz > art.maxZ + thresh) {
        continue;
      }
      for (let i = 0; i < art.points.length - 1; i++) {
        const a = art.points[i];
        const b = art.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq));
        const d = Math.hypot(px - (a.x + vx * t), pz - (a.z + vz * t));
        if (d < thresh) {
          const segLen = Math.sqrt(lenSq);
          const dot = Math.abs((vx / segLen) * dirX + (vz / segLen) * dirZ);
          // Skip only if nearly parallel along the same corridor; allow clean cross-intersections!
          if (dot > 0.84) return true;
        }
      }
    }
    return false;
  };

  const isBlockedGridPoint = (px: number, pz: number, dirX: number, dirZ: number): boolean => {
    if (isPointInCoastalWater(px, pz, 11)) return true;
    for (const pl of LANDMARK_PLAZA_EXCLUSIONS) {
      if (Math.hypot(px - pl.x, pz - pl.z) < pl.r) return true;
    }
    if (isNearParallelArterial(px, pz, dirX, dirZ)) return true;
    return false;
  };

  const buildAxis = (isHorizontal: boolean) => {
    let lineIdx = 0;
    for (let fixed = minBound; fixed <= maxBound; fixed += step) {
      lineIdx++;
      const dirX = isHorizontal ? 1 : 0;
      const dirZ = isHorizontal ? 0 : 1;
      const isAvenue = lineIdx % 4 === 0;
      const isCollector = !isAvenue && lineIdx % 2 === 0;
      const hw: OsmHighwayClass = isAvenue ? 'secondary' : isCollector ? 'tertiary' : 'residential';
      const width = isAvenue ? 13.0 : isCollector ? 10.5 : 8.5;

      let runStart: LocalPoint | null = null;
      let lastValid: LocalPoint | null = null;
      let runIdx = 0;

      const flush = () => {
        if (runStart && lastValid) {
          const totalLen = Math.hypot(lastValid.x - runStart.x, lastValid.z - runStart.z);
          if (totalLen >= step * 0.5) {
            // Split long corridors into ~440m connected segments snapping cleanly at exact grid nodes
            const segChunk = step * 4;
            let cursor = isHorizontal ? runStart.x : runStart.z;
            const endCoord = isHorizontal ? lastValid.x : lastValid.z;
            while (cursor < endCoord - 10) {
              const nextEnd = Math.min(endCoord, cursor + segChunk);
              const pA = isHorizontal ? { x: cursor, z: fixed } : { x: fixed, z: cursor };
              const pB = isHorizontal ? { x: nextEnd, z: fixed } : { x: fixed, z: nextEnd };
              const prefix = isAvenue ? 'Boulevard' : isCollector ? 'Avenue' : 'Street';
              const axisLabel = isHorizontal ? `East-West ${prefix} ${lineIdx}` : `North-South ${prefix} ${lineIdx}`;
              out.push(
                makeLocalMasterRoad(
                  `master_${isHorizontal ? 'h' : 'v'}_${lineIdx}_${runIdx++}`,
                  axisLabel,
                  hw,
                  [pA, pB],
                  width
                )
              );
              cursor = nextEnd;
            }
          }
        }
        runStart = null;
        lastValid = null;
      };

      for (let t = minBound; t <= maxBound; t += sampleStep) {
        const px = isHorizontal ? t : fixed;
        const pz = isHorizontal ? fixed : t;
        if (isBlockedGridPoint(px, pz, dirX, dirZ)) {
          flush();
          continue;
        }
        const pt = { x: px, z: pz };
        if (!runStart) runStart = pt;
        lastValid = pt;
      }
      flush();
    }
  };

  buildAxis(true);
  buildAxis(false);
  return out;
}

export const BASELINE_KARACHI_ROADS: OsmRoadEdge[] = [
  ...MASTER_ARTERIAL_ROADS,
  ...buildCitywideMasterGridRoads(MASTER_ARTERIAL_ROADS),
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
      const onewayRaw = String(el.tags.oneway ?? '').toLowerCase();
      const junction = el.tags.junction ? el.tags.junction.toLowerCase() : undefined;
      const onewayDir: 1 | -1 | 0 =
        onewayRaw === '-1' || onewayRaw === 'reverse'
          ? -1
          : onewayRaw === 'yes' || onewayRaw === 'true' || onewayRaw === '1' || junction === 'roundabout'
            ? 1
            : 0;
      const layerNum = Number(el.tags.layer);
      roads.push({
        id: `ov_${el.id}`,
        name: el.tags.name ?? el.tags['name:en'] ?? hw,
        highway: hw,
        width: getRoadWidthForClass(hw),
        lanes: getRoadLanesForClass(hw),
        oneway: onewayDir !== 0,
        onewayDir,
        ...(el.tags.surface ? { surface: el.tags.surface } : {}),
        ...(el.tags.bridge && el.tags.bridge !== 'no' ? { bridge: true } : {}),
        ...(el.tags.tunnel && el.tags.tunnel !== 'no' ? { tunnel: true } : {}),
        ...(Number.isFinite(layerNum) && layerNum !== 0 ? { layer: Math.round(layerNum) } : {}),
        ...(junction ? { junction } : {}),
        points: pts,
        ...bounds,
        source: 'overpass',
      });
    } else if (el.tags.building && pts.length >= 4 && buildings.length < 360) {
      const b = computeBounds(pts);
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      if (w < 3 || d < 3 || w > 110 || d > 110) continue;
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
      const ring = pts.length > 14 ? pts.filter((_, i) => i % Math.ceil(pts.length / 12) === 0) : [...pts];
      if (ring.length >= 4 && ring[0].x === ring[ring.length - 1].x && ring[0].z === ring[ring.length - 1].z) {
        ring.pop();
      }
      buildings.push({
        id: `ovb_${sectorKey}_${el.id}`,
        x: (b.minX + b.maxX) * 0.5,
        z: (b.minZ + b.maxZ) * 0.5,
        w,
        d,
        h,
        rotationY: 0,
        polygon: ring.length >= 3 ? ring : undefined,
        buildingType: bType !== 'yes' ? bType : undefined,
        styleHint,
        source: 'overpass',
      });
    }
  }

  return { roads, buildings };
}

// ===== Spatial Road Graph & Offline-First Streaming Store =====

export class OsmKarachiStore {
  public readonly baselineRoads: OsmRoadEdge[] = BASELINE_KARACHI_ROADS;
  private readonly roadGraph = new RoadGraph<OsmRoadEdge>(100, 18);
  private liveTiles = new Map<string, OsmTileRecord>();
  private bundledManifest: BundledOsmManifest | null = null;
  private bundledManifestSet = new Set<string>();
  private bundledFetchPromise: Promise<void> | null = null;
  private bundledInFlight = new Set<string>();
  private bundledAbort: AbortController | null = null;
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
  private synthesizedSectors = new Set<string>();

  constructor(onTileUpdated?: (tileKey: string) => void) {
    this.onTileUpdated = onTileUpdated ?? null;
    this.bundledAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.roadGraph.addEdges(this.baselineRoads);
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      void this.initBundledSectors();
    }
  }

  public setOnTileUpdated(cb: (tileKey: string) => void): void {
    this.onTileUpdated = cb;
  }

  private bundledQueue: Array<() => Promise<void>> = [];
  private bundledActiveCount = 0;

  private enqueueBundledFetch<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = async () => {
        this.bundledActiveCount++;
        try {
          resolve(await task());
        } catch (err) {
          reject(err);
        } finally {
          this.bundledActiveCount--;
          const next = this.bundledQueue.shift();
          if (next) void next();
        }
      };
      if (this.bundledActiveCount < 2) {
        void run();
      } else {
        this.bundledQueue.push(run);
      }
    });
  }

  private async initBundledSectors(): Promise<void> {
    if (this.bundledFetchPromise) return this.bundledFetchPromise;
    this.bundledFetchPromise = (async () => {
      try {
        const resp = await fetch('/assets/osm/manifest.json');
        if (!resp.ok) return;
        const manifest = (await resp.json()) as BundledOsmManifest;
        if (!manifest || !Array.isArray(manifest.sectors)) return;
        this.bundledManifest = manifest;
        this.bundledManifestSet = new Set(manifest.sectors.map((s) => s.key));
        // Preload Empress Market core [0,0] first, letting worldStreamer stream neighbors gently
        await this.loadBundledSector(0, 0);
      } catch {
        // Silently remain on embedded arterial baseline when offline/test env
      }
    })();
    return this.bundledFetchPromise;
  }

  public async loadBundledSector(sx: number, sz: number): Promise<boolean> {
    const key = `${sx},${sz}`;
    if (this.liveTiles.has(key) || this.bundledInFlight.has(key)) return false;
    if (this.bundledManifest && !this.bundledManifestSet.has(key)) return false;

    this.bundledInFlight.add(key);
    return this.enqueueBundledFetch(async () => {
      try {
        if (this.liveTiles.has(key)) return false;
        if (this.bundledManifest && !this.bundledManifestSet.has(key)) return false;
        const fileKey = `${sx}_${sz}`;
        const resp = await fetch(`/assets/osm/sectors/${fileKey}.json`, {
          signal: this.bundledAbort?.signal,
        });
        if (!resp.ok) return false;
        const data = (await resp.json()) as {
          roads?: OsmRoadEdge[];
          buildings?: OsmBuildingFootprint[];
          parks?: OsmPolygonFeature[];
          water?: OsmPolygonFeature[];
          pois?: OsmPoiFeature[];
        };
        if (!data || (!Array.isArray(data.roads) && !Array.isArray(data.buildings))) return false;
        const rec: OsmTileRecord = {
          key,
          version: TILE_SCHEMA_VERSION,
          fetchedAt: Date.now(),
          // Old fragmented OSM road stubs are retired in favor of the clean engineered master network;
          // retain real building footprints, parks, water bodies, and POIs.
          roads: [],
          buildings: Array.isArray(data.buildings) ? data.buildings : [],
          parks: Array.isArray(data.parks) ? data.parks : [],
          water: Array.isArray(data.water) ? data.water : [],
          pois: Array.isArray(data.pois) ? data.pois : [],
          source: 'bundled',
        };
        this.liveTiles.set(key, rec);
        this.fetchState = 'cached';
        this.lastError = null;
        this.onTileUpdated?.(key);
        return true;
      } catch {
        return false;
      } finally {
        this.bundledInFlight.delete(key);
      }
    });
  }

  public addImportedDataset(ds: ImportedGeoDataset): void {
    this.importedDatasets.push(ds);
    const addedRoads: OsmRoadEdge[] = [];
    for (const r of ds.roads) {
      if (r.points.length < 2) continue;
      const hw = normalizeHighway(r.highway) ?? 'secondary';
      const edge: OsmRoadEdge = {
        id: `geo_${r.id}`,
        name: r.name ?? hw,
        highway: hw,
        width: r.width || getRoadWidthForClass(hw),
        lanes: r.lanes ?? getRoadLanesForClass(hw),
        oneway: Boolean(r.oneway),
        onewayDir: r.onewayDir ?? (r.oneway ? 1 : 0),
        surface: r.surface,
        bridge: r.bridge,
        tunnel: r.tunnel,
        layer: r.layer,
        points: r.points,
        ...computeBounds(r.points),
        source: 'geojson',
      };
      this.importedRoads.push(edge);
      addedRoads.push(edge);
    }
    this.roadGraph.addEdges(addedRoads);
    for (const b of ds.buildings) {
      this.importedBuildings.push({
        id: `geob_${b.id}`,
        x: b.x,
        z: b.z,
        w: b.w,
        d: b.d,
        h: b.h,
        rotationY: b.rotationY ?? 0,
        polygon: b.polygon,
        buildingType: b.buildingType,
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
      this.fetchState = this.liveTiles.get(key)!.source === 'overpass' ? 'live' : 'cached';
      return false;
    }

    // 1. Offline-first: load bundled real Karachi OSM sector JSON if available
    if (!force && (await this.loadBundledSector(sx, sz))) {
      return true;
    }

    // 2. Check IndexedDB cache (buildings/parks only; master road network replaces old fragmented OSM stubs)
    if (!force) {
      const cached = await readCachedTile(key);
      if (cached && cached.buildings.length > 0) {
        const cleanedCached: OsmTileRecord = { ...cached, roads: [] };
        this.liveTiles.set(key, cleanedCached);
        this.fetchState = 'cached';
        this.lastError = null;
        this.onTileUpdated?.(key);
        return true;
      }
    }

    // 3. Throttle optional live Overpass queries: max 1 in-flight + per-sector cooldown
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

    const sw = localToWgs84(minX, maxZ, WORLD_GEO_SCALE);
    const ne = localToWgs84(maxX, minZ, WORLD_GEO_SCALE);
    const bbox = `${sw.lat.toFixed(5)},${sw.lng.toFixed(5)},${ne.lat.toFixed(5)},${ne.lng.toFixed(5)}`;

    const query = `[out:json][timeout:18];(way["building"](${bbox}););(._;>;);out body qt;`;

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
          ? 'Overpass rate limit (429) — using bundled/baseline OSM'
          : 'Live Overpass unreachable — using bundled/baseline OSM';
        return false;
      }

      const parsed = parseOverpassJson(json.elements, key);
      if (parsed.buildings.length === 0) {
        this.fetchState = 'baseline';
        return false;
      }

      const rec: OsmTileRecord = {
        key,
        version: TILE_SCHEMA_VERSION,
        fetchedAt: Date.now(),
        roads: [],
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
    this.synthesizedSectors.clear();
    this.cooldowns.clear();
    this.roadGraph.clear();
    this.roadGraph.addEdges(this.baselineRoads);
    this.roadGraph.addEdges(this.importedRoads);
    this.fetchState = 'baseline';
    this.lastError = null;
    await clearTileDb();
  }

  /**
   * Deterministically synthesizes a coastal-aware connected local street grid inside sparse
   * sectors or open pockets not already served by real OSM streets, so traffic, minimap, and
   * urban building blocks stay cohesive citywide.
   */
  public synthesizeSectorLocalGrid(sx: number, sz: number, sectorSize = 500): OsmRoadEdge[] {
    const key = `${sx},${sz}`;
    if (this.synthesizedSectors.has(key)) return [];
    this.synthesizedSectors.add(key);

    const cx = sx * sectorSize;
    const cz = sz * sectorSize;
    if (cz - sectorSize * 0.5 > getCoastlineZ(cx) + 40) return [];

    const minX = cx - sectorSize * 0.5;
    const maxX = cx + sectorSize * 0.5;
    const minZ = cz - sectorSize * 0.5;
    const maxZ = cz + sectorSize * 0.5;

    const { neighborhood: nb } = findNearestNeighborhood(cx, cz);
    const spacing =
      nb.style === 'colonial' || nb.style === 'dense_residential'
        ? 82
        : nb.style === 'industrial' || nb.style === 'civic'
          ? 112
          : 92;

    const added: OsmRoadEdge[] = [];
    const sampleStep = 16;

    const emitRunsForAxis = (fixedValues: number[], isHorizontal: boolean) => {
      fixedValues.forEach((fixedCoord, lineIdx) => {
        let run: LocalPoint[] = [];
        const flushRun = (runIdx: number) => {
          if (run.length >= 3) {
            const first = { ...run[0] };
            const last = { ...run[run.length - 1] };
            const dx = last.x - first.x;
            const dz = last.z - first.z;
            const totalLen = Math.hypot(dx, dz);
            if (totalLen >= 48) {
              // Extend ends up to 20m so local cross-streets meet nearby arterials & intersect cleanly
              const ux = dx / totalLen;
              const uz = dz / totalLen;
              const extStartX = first.x - ux * 20;
              const extStartZ = first.z - uz * 20;
              if (!isPointInCoastalWater(extStartX, extStartZ, 6)) {
                first.x = extStartX;
                first.z = extStartZ;
              }
              const extEndX = last.x + ux * 20;
              const extEndZ = last.z + uz * 20;
              if (!isPointInCoastalWater(extEndX, extEndZ, 6)) {
                last.x = extEndX;
                last.z = extEndZ;
              }

              const isCollector = lineIdx % 2 === 0;
              const hw: OsmHighwayClass = isCollector ? 'tertiary' : 'residential';
              const width = isCollector ? 10.5 : 8.5;
              const edge: OsmRoadEdge = {
                id: `synth_${sx}_${sz}_${isHorizontal ? 'h' : 'v'}_${lineIdx}_${runIdx}`,
                name: `${nb.name} ${isHorizontal ? 'Street' : 'Lane'} ${lineIdx + 1}`,
                highway: hw,
                width,
                lanes: 2,
                oneway: false,
                points: [first, last],
                ...computeBounds([first, last]),
                source: 'synthetic',
              };
              added.push(edge);
            }
          }
          run = [];
        };

        let runCount = 0;
        const startVar = (isHorizontal ? minX : minZ) + 16;
        const endVar = (isHorizontal ? maxX : maxZ) - 16;
        for (let t = startVar; t <= endVar; t += sampleStep) {
          const px = isHorizontal ? t : fixedCoord;
          const pz = isHorizontal ? fixedCoord : t;
          if (isPointInCoastalWater(px, pz, 12)) {
            flushRun(runCount++);
            continue;
          }
          if (LANDMARK_PLAZA_EXCLUSIONS.some((pl) => Math.hypot(px - pl.x, pz - pl.z) < pl.r)) {
            flushRun(runCount++);
            continue;
          }
          // Skip areas already densely covered by real OSM / arterial streets
          if (this.roadGraph.isNearRoad(px, pz, 26, true)) {
            flushRun(runCount++);
            continue;
          }
          run.push({ x: px, z: pz });
        }
        flushRun(runCount);
      });
    };

    const hLines: number[] = [];
    const vLines: number[] = [];
    for (let z = minZ + spacing * 0.5; z < maxZ - 20; z += spacing) hLines.push(Math.round(z));
    for (let x = minX + spacing * 0.5; x < maxX - 20; x += spacing) vLines.push(Math.round(x));

    emitRunsForAxis(hLines, true);
    emitRunsForAxis(vLines, false);

    if (added.length > 0) {
      this.roadGraph.addEdges(added);
    }
    return added;
  }

  public getRoadsInBounds(minX: number, maxX: number, minZ: number, maxZ: number): OsmRoadEdge[] {
    return this.roadGraph.queryInBounds(minX, maxX, minZ, maxZ);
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

  public getParksInBounds(minX: number, maxX: number, minZ: number, maxZ: number): OsmPolygonFeature[] {
    const out: OsmPolygonFeature[] = [];
    const seen = new Set<string>();
    for (const tile of this.liveTiles.values()) {
      if (!tile.parks) continue;
      for (const pk of tile.parks) {
        if (pk.polygon.length < 3 || seen.has(pk.id)) continue;
        const p0 = pk.polygon[0];
        if (p0.x >= minX && p0.x < maxX && p0.z >= minZ && p0.z < maxZ) {
          seen.add(pk.id);
          out.push(pk);
        }
      }
    }
    return out;
  }

  public getWaterInBounds(minX: number, maxX: number, minZ: number, maxZ: number): OsmPolygonFeature[] {
    const out: OsmPolygonFeature[] = [];
    const seen = new Set<string>();
    for (const tile of this.liveTiles.values()) {
      if (!tile.water) continue;
      for (const wt of tile.water) {
        if (wt.polygon.length < 3 || seen.has(wt.id)) continue;
        const p0 = wt.polygon[0];
        if (p0.x >= minX && p0.x < maxX && p0.z >= minZ && p0.z < maxZ) {
          seen.add(wt.id);
          out.push(wt);
        }
      }
    }
    return out;
  }

  public isNearAnyRoad(x: number, z: number, margin: number, ignoreFootways = true): boolean {
    return this.roadGraph.isNearRoad(x, z, margin, ignoreFootways);
  }

  public isOrientedBoxClearOfRoads(
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotationY: number,
    clearance = 1.5
  ): boolean {
    return this.roadGraph.isOrientedBoxClearOfRoads(cx, cz, w, d, rotationY, clearance);
  }

  public fitOrientedBoxClearOfRoads(
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotationY: number,
    clearance = 0.45,
    minSize = 4.2
  ): { x: number; z: number; w: number; d: number } | null {
    return this.roadGraph.fitOrientedBoxClearOfRoads(cx, cz, w, d, rotationY, clearance, minSize);
  }

  public findNearestRoadPoint(x: number, z: number): {
    x: number;
    z: number;
    heading: number;
    width: number;
    name: string;
    dist: number;
  } {
    const res = this.roadGraph.findNearestPoint(x, z);
    return {
      x: res.x,
      z: res.z,
      heading: res.heading,
      width: res.width,
      name: res.name,
      dist: res.dist,
    };
  }

  public getTrafficEdgesNear(x: number, z: number, radius = 420): OsmRoadEdge[] {
    const candidates = this.roadGraph.queryInBounds(x - radius, x + radius, z - radius, z + radius);
    return candidates.filter(
      (r) => r.points.length >= 2 && r.highway !== 'service' && r.highway !== 'footway'
    );
  }

  public findConnectedEdge(
    current: OsmRoadEdge,
    endX: number,
    endZ: number,
    snapRadius = 26,
    incomingHeading?: number
  ): { road: OsmRoadEdge; ptIndex: number; dir: 1 | -1 } | null {
    const res = this.roadGraph.findConnectedEdge(current, endX, endZ, snapRadius, incomingHeading);
    if (!res) return null;
    return { road: res.road, ptIndex: res.ptIndex, dir: res.dir };
  }

  public findRoadPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    maxHops = 10,
    laneOffset = 1.4
  ): Array<{ x: number; z: number }> {
    return this.roadGraph.findRoadPath(startX, startZ, goalX, goalZ, maxHops, laneOffset);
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
    this.bundledAbort?.abort();
  }
}
