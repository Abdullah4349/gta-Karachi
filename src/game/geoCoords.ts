/**
 * Real Greater Karachi geographic coordinate system, coastline spline & GeoJSON importer.
 *
 * Local origin (0, 0) corresponds to Empress Market, Saddar, Karachi
 * (WGS84: 24.8615° N, 67.0289° E).
 *
 * Coordinate convention matching Three.js right-handed world space:
 *   +X = East  (increasing longitude)
 *   -Z = North (increasing latitude)
 *   +Z = South (decreasing latitude, toward Clifton / Arabian Sea)
 */

export const KARACHI_ORIGIN = {
  lat: 24.8615,
  lng: 67.0289,
  label: 'Empress Market, Saddar, Karachi',
} as const;

const METRES_PER_DEG_LAT = 110766;
const METRES_PER_DEG_LNG = Math.cos((KARACHI_ORIGIN.lat * Math.PI) / 180) * 111320;

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface LocalPoint {
  x: number;
  z: number;
}

// World scale 0.20 makes Greater Karachi comfortably drivable (~7 km across)
// while keeping real intersections and street proportions authentic.
export const WORLD_GEO_SCALE = 0.20;

// Soft playable open-world envelope (metres from Empress Market origin)
export const OPEN_WORLD_EXTENT = 3200;

export function wgs84ToLocal(lat: number, lng: number, scale = WORLD_GEO_SCALE): LocalPoint {
  return {
    x: (lng - KARACHI_ORIGIN.lng) * METRES_PER_DEG_LNG * scale || 0,
    z: -(lat - KARACHI_ORIGIN.lat) * METRES_PER_DEG_LAT * scale || 0,
  };
}

export function localToWgs84(x: number, z: number, scale = WORLD_GEO_SCALE): GeoCoord {
  return {
    lat: KARACHI_ORIGIN.lat - z / (METRES_PER_DEG_LAT * scale),
    lng: KARACHI_ORIGIN.lng + x / (METRES_PER_DEG_LNG * scale),
  };
}

export type KarachiZoneGroup = 'historic' | 'central' | 'northern' | 'eastern_southern';

export interface KarachiNeighborhood {
  id: string;
  name: string;
  urdu: string;
  group: KarachiZoneGroup;
  lat: number;
  lng: number;
  x: number;
  z: number;
  buildingDensity: number;
  avgHeight: number;
  maxHeight: number;
  style: 'colonial' | 'dense_residential' | 'commercial' | 'industrial' | 'coastal' | 'civic';
}

const RAW_NEIGHBORHOODS: Array<{
  id: string;
  name: string;
  urdu: string;
  group: KarachiZoneGroup;
  lat: number;
  lng: number;
  buildingDensity: number;
  avgHeight: number;
  maxHeight: number;
  style: KarachiNeighborhood['style'];
}> = [
  // Historic Karachi
  { id: 'saddar', name: 'Saddar', urdu: 'صدر', group: 'historic', lat: 24.8607, lng: 67.0280, buildingDensity: 0.9, avgHeight: 14, maxHeight: 26, style: 'colonial' },
  { id: 'empress_market', name: 'Empress Market', urdu: 'ایمپریس مارکیٹ', group: 'historic', lat: 24.8615, lng: 67.0289, buildingDensity: 0.85, avgHeight: 13, maxHeight: 22, style: 'colonial' },
  { id: 'burns_road', name: 'Burns Road', urdu: 'برنس روڈ', group: 'historic', lat: 24.8576, lng: 67.0185, buildingDensity: 0.94, avgHeight: 12, maxHeight: 22, style: 'colonial' },
  { id: 'ma_jinnah', name: 'MA Jinnah Road', urdu: 'ایم اے جناح روڈ', group: 'historic', lat: 24.8622, lng: 67.0155, buildingDensity: 0.88, avgHeight: 16, maxHeight: 32, style: 'commercial' },
  { id: 'ii_chundrigar', name: 'I.I. Chundrigar Rd', urdu: 'آئی آئی چندریگر روڈ', group: 'historic', lat: 24.8495, lng: 67.0075, buildingDensity: 0.86, avgHeight: 28, maxHeight: 62, style: 'commercial' },
  { id: 'kharadar', name: 'Kharadar', urdu: 'کھارادر', group: 'historic', lat: 24.8535, lng: 67.0012, buildingDensity: 0.95, avgHeight: 11, maxHeight: 18, style: 'colonial' },
  { id: 'mithadar', name: 'Mithadar', urdu: 'میٹھادر', group: 'historic', lat: 24.8562, lng: 67.0044, buildingDensity: 0.95, avgHeight: 11, maxHeight: 18, style: 'colonial' },
  { id: 'lyari', name: 'Lyari', urdu: 'لیاری', group: 'historic', lat: 24.8726, lng: 66.9956, buildingDensity: 0.92, avgHeight: 12, maxHeight: 20, style: 'dense_residential' },
  { id: 'karachi_port', name: 'Karachi Port', urdu: 'کراچی بندرگاہ', group: 'historic', lat: 24.8380, lng: 66.9890, buildingDensity: 0.42, avgHeight: 9, maxHeight: 16, style: 'industrial' },
  { id: 'keamari', name: 'Keamari', urdu: 'کیماڑی', group: 'historic', lat: 24.8190, lng: 66.9785, buildingDensity: 0.56, avgHeight: 10, maxHeight: 18, style: 'industrial' },

  // Central Karachi
  { id: 'mazar_e_quaid', name: 'Mazar-e-Quaid', urdu: 'مزار قائد', group: 'central', lat: 24.8754, lng: 67.0409, buildingDensity: 0.3, avgHeight: 10, maxHeight: 20, style: 'civic' },
  { id: 'bahadurabad', name: 'Bahadurabad', urdu: 'بہادرآباد', group: 'central', lat: 24.8821, lng: 67.0680, buildingDensity: 0.85, avgHeight: 15, maxHeight: 30, style: 'commercial' },
  { id: 'pechs', name: 'PECHS', urdu: 'پی ای سی ایچ ایس', group: 'central', lat: 24.8712, lng: 67.0585, buildingDensity: 0.78, avgHeight: 15, maxHeight: 32, style: 'commercial' },
  { id: 'tariq_road', name: 'Tariq Road', urdu: 'طارق روڈ', group: 'central', lat: 24.8705, lng: 67.0595, buildingDensity: 0.9, avgHeight: 16, maxHeight: 34, style: 'commercial' },
  { id: 'shahrah_faisal', name: 'Shahrah-e-Faisal', urdu: 'شاہراہ فیصل', group: 'central', lat: 24.8645, lng: 67.0720, buildingDensity: 0.72, avgHeight: 26, maxHeight: 56, style: 'commercial' },
  { id: 'gulshan', name: 'Gulshan-e-Iqbal', urdu: 'گلشن اقبال', group: 'central', lat: 24.9207, lng: 67.0982, buildingDensity: 0.82, avgHeight: 14, maxHeight: 28, style: 'dense_residential' },
  { id: 'jauhar', name: 'Gulistan-e-Jauhar', urdu: 'گلستان جوہر', group: 'central', lat: 24.9182, lng: 67.1310, buildingDensity: 0.76, avgHeight: 15, maxHeight: 30, style: 'dense_residential' },

  // Northern Karachi
  { id: 'nazimabad', name: 'Nazimabad', urdu: 'ناظم آباد', group: 'northern', lat: 24.9112, lng: 67.0315, buildingDensity: 0.88, avgHeight: 12, maxHeight: 22, style: 'dense_residential' },
  { id: 'north_nazimabad', name: 'North Nazimabad', urdu: 'نارتھ ناظم آباد', group: 'northern', lat: 24.9388, lng: 67.0435, buildingDensity: 0.84, avgHeight: 13, maxHeight: 26, style: 'dense_residential' },
  { id: 'liaquatabad', name: 'Liaquatabad', urdu: 'لیاقت آباد', group: 'northern', lat: 24.9041, lng: 67.0491, buildingDensity: 0.9, avgHeight: 11, maxHeight: 20, style: 'dense_residential' },
  { id: 'north_karachi', name: 'North Karachi', urdu: 'نارتھ کراچی', group: 'northern', lat: 24.9785, lng: 67.0650, buildingDensity: 0.7, avgHeight: 11, maxHeight: 20, style: 'dense_residential' },
  { id: 'surjani', name: 'Surjani Town', urdu: 'سرجانی ٹاؤن', group: 'northern', lat: 25.0210, lng: 67.0615, buildingDensity: 0.55, avgHeight: 9, maxHeight: 15, style: 'dense_residential' },

  // Eastern & Southern Karachi
  { id: 'malir', name: 'Malir', urdu: 'ملیر', group: 'eastern_southern', lat: 24.8925, lng: 67.1965, buildingDensity: 0.58, avgHeight: 10, maxHeight: 18, style: 'dense_residential' },
  { id: 'landhi', name: 'Landhi', urdu: 'لانڈھی', group: 'eastern_southern', lat: 24.8435, lng: 67.1930, buildingDensity: 0.52, avgHeight: 10, maxHeight: 18, style: 'industrial' },
  { id: 'korangi', name: 'Korangi', urdu: 'کورنگی', group: 'eastern_southern', lat: 24.8322, lng: 67.1295, buildingDensity: 0.6, avgHeight: 11, maxHeight: 20, style: 'industrial' },
  { id: 'dha', name: 'DHA', urdu: 'ڈی ایچ اے', group: 'eastern_southern', lat: 24.8058, lng: 67.0612, buildingDensity: 0.62, avgHeight: 14, maxHeight: 36, style: 'coastal' },
  { id: 'clifton', name: 'Clifton', urdu: 'کلفٹن', group: 'eastern_southern', lat: 24.8138, lng: 67.0299, buildingDensity: 0.68, avgHeight: 20, maxHeight: 50, style: 'coastal' },
  { id: 'sea_view', name: 'Sea View', urdu: 'سی ویو', group: 'eastern_southern', lat: 24.7945, lng: 67.0372, buildingDensity: 0.34, avgHeight: 12, maxHeight: 26, style: 'coastal' },
  { id: 'manora', name: 'Manora Island', urdu: 'منوڑہ جزیرہ', group: 'eastern_southern', lat: 24.7980, lng: 66.9735, buildingDensity: 0.3, avgHeight: 9, maxHeight: 16, style: 'coastal' },
  { id: 'port_qasim', name: 'Port Qasim', urdu: 'پورٹ قاسم', group: 'eastern_southern', lat: 24.7810, lng: 67.2740, buildingDensity: 0.36, avgHeight: 11, maxHeight: 22, style: 'industrial' },
];

export const KARACHI_NEIGHBORHOODS: KarachiNeighborhood[] = RAW_NEIGHBORHOODS.map((n) => {
  const local = wgs84ToLocal(n.lat, n.lng, WORLD_GEO_SCALE);
  return { ...n, x: local.x, z: local.z };
});

// Real Arabian Sea shoreline WGS84 polyline ordered west -> east
// (Sandspit / Manora -> Keamari Harbour Mouth -> Clifton Block 2 -> Sea View -> DHA Phase 6/8 -> Korangi Creek)
export const ARABIAN_SEA_COASTLINE_WGS84: Array<[number, number]> = [
  [24.8260, 66.9350],
  [24.8170, 66.9680],
  [24.8105, 66.9760],
  [24.8155, 66.9870],
  [24.8210, 66.9990],
  [24.8135, 67.0085],
  [24.8065, 67.0175],
  [24.7975, 67.0285],
  [24.7905, 67.0385],
  [24.7830, 67.0490],
  [24.7765, 67.0595],
  [24.7695, 67.0790],
  [24.7680, 67.1080],
  [24.7740, 67.1520],
  [24.7620, 67.2250],
  [24.7560, 67.3050],
];

export const ARABIAN_SEA_COASTLINE_LOCAL: LocalPoint[] = ARABIAN_SEA_COASTLINE_WGS84
  .map(([lat, lng]) => wgs84ToLocal(lat, lng, WORLD_GEO_SCALE))
  .sort((a, b) => a.x - b.x);

// Interpolated real coastline Z(x): south (z > coastZ) is the Arabian Sea
export function getCoastlineZ(x: number): number {
  const pts = ARABIAN_SEA_COASTLINE_LOCAL;
  if (x <= pts[0].x) return pts[0].z;
  const last = pts[pts.length - 1];
  if (x >= last.x) return last.z;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (x >= a.x && x <= b.x) {
      const t = (x - a.x) / Math.max(0.001, b.x - a.x);
      return a.z + (b.z - a.z) * t;
    }
  }
  return last.z;
}

export interface CoastalWaterBody {
  id: string;
  name: string;
  depth: number;
  polygon: LocalPoint[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// Researched real Karachi harbor, lagoon, creek & estuary water polygons (WGS84)
const RAW_COASTAL_WATER_BODIES: Array<{
  id: string;
  name: string;
  depth: number;
  coords: Array<[number, number]>;
}> = [
  {
    id: 'water_karachi_harbour',
    name: 'Karachi Harbour & Manora Channel',
    depth: 1.8,
    coords: [
      [24.8435, 66.9760],
      [24.8415, 66.9895],
      [24.8325, 66.9845],
      [24.8225, 66.9772],
      [24.8125, 66.9742],
      [24.8050, 66.9705],
      [24.8065, 66.9600],
      [24.8205, 66.9595],
      [24.8345, 66.9655],
    ],
  },
  {
    id: 'water_chinna_creek',
    name: 'Chinna Creek Lagoon',
    depth: 1.2,
    coords: [
      [24.8332, 66.9965],
      [24.8312, 67.0110],
      [24.8285, 67.0205],
      [24.8225, 67.0185],
      [24.8235, 67.0070],
      [24.8215, 66.9985],
      [24.8275, 66.9945],
    ],
  },
  {
    id: 'water_boat_basin',
    name: 'Boat Basin Marina',
    depth: 1.1,
    coords: [
      [24.8218, 67.0138],
      [24.8222, 67.0226],
      [24.8158, 67.0228],
      [24.8142, 67.0142],
    ],
  },
  {
    id: 'water_lyari_estuary',
    name: 'Lyari River Estuary',
    depth: 0.9,
    coords: [
      [24.8635, 66.9858],
      [24.8535, 66.9852],
      [24.8442, 66.9835],
      [24.8442, 66.9778],
      [24.8545, 66.9795],
      [24.8635, 66.9802],
    ],
  },
  {
    id: 'water_gizri_creek',
    name: 'Gizri Creek & DHA Marina Basin',
    depth: 1.5,
    coords: [
      [24.8260, 67.0715],
      [24.8240, 67.0920],
      [24.8050, 67.0965],
      [24.7810, 67.0885],
      [24.7690, 67.0840],
      [24.7695, 67.0735],
      [24.7860, 67.0730],
      [24.8045, 67.0695],
      [24.8185, 67.0685],
    ],
  },
  {
    id: 'water_korangi_creek',
    name: 'Korangi & Ibrahim Hyderi Creek',
    depth: 1.6,
    coords: [
      [24.8160, 67.1140],
      [24.8120, 67.1560],
      [24.7920, 67.1680],
      [24.7710, 67.1520],
      [24.7675, 67.1120],
      [24.7880, 67.1085],
      [24.8045, 67.1105],
    ],
  },
];

export const KARACHI_COASTAL_WATER_LOCAL: CoastalWaterBody[] = RAW_COASTAL_WATER_BODIES.map((wb) => {
  const polygon = wb.coords.map(([lat, lng]) => wgs84ToLocal(lat, lng, WORLD_GEO_SCALE));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of polygon) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    id: wb.id,
    name: wb.name,
    depth: wb.depth,
    polygon,
    minX,
    maxX,
    minZ,
    maxZ,
  };
});

export function pointInPolygon(x: number, z: number, poly: LocalPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z;
    const xj = poly[j].x, zj = poly[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function isPointInCoastalWater(x: number, z: number, margin = 0): boolean {
  if (z >= getCoastlineZ(x) - margin) return true;
  for (const wb of KARACHI_COASTAL_WATER_LOCAL) {
    if (x < wb.minX - margin || x > wb.maxX + margin || z < wb.minZ - margin || z > wb.maxZ + margin) {
      continue;
    }
    if (pointInPolygon(x, z, wb.polygon)) return true;
    if (
      margin > 0 &&
      (pointInPolygon(x + margin, z, wb.polygon) ||
        pointInPolygon(x - margin, z, wb.polygon) ||
        pointInPolygon(x, z + margin, wb.polygon) ||
        pointInPolygon(x, z - margin, wb.polygon))
    ) {
      return true;
    }
  }
  return false;
}

export function getWaterDepthAt(x: number, z: number): number {
  const oceanDist = z - getCoastlineZ(x);
  let depth = oceanDist > 0 ? Math.min(2.2, 0.25 + oceanDist * 0.045) : 0;
  for (const wb of KARACHI_COASTAL_WATER_LOCAL) {
    if (x < wb.minX || x > wb.maxX || z < wb.minZ || z > wb.maxZ) continue;
    if (pointInPolygon(x, z, wb.polygon)) {
      depth = Math.max(depth, wb.depth);
    }
  }
  return depth;
}

export function findNearestNeighborhood(x: number, z: number): {
  neighborhood: KarachiNeighborhood;
  distanceM: number;
} {
  let best = KARACHI_NEIGHBORHOODS[0];
  let bestD = Infinity;
  for (const n of KARACHI_NEIGHBORHOODS) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return { neighborhood: best, distanceM: Math.round(bestD) };
}

// ===== GeoJSON / OpenStreetMap / Overture Maps Import Pipeline =====

export interface ImportedBuilding {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotationY?: number;
  polygon?: LocalPoint[];
  buildingType?: string;
  source: string;
}

export interface ImportedRoad {
  id: string;
  name?: string;
  highway?: string;
  width: number;
  lanes?: number;
  oneway?: boolean;
  onewayDir?: 1 | -1 | 0;
  surface?: string;
  bridge?: boolean;
  tunnel?: boolean;
  layer?: number;
  points: LocalPoint[];
}

export interface ImportedPoi {
  id: string;
  name: string;
  kind: string;
  x: number;
  z: number;
}

export interface ImportedGeoDataset {
  sourceLabel: string;
  license: string;
  buildings: ImportedBuilding[];
  roads: ImportedRoad[];
  pois: ImportedPoi[];
}

function computePolygonObb(ring: LocalPoint[]): { x: number; z: number; w: number; d: number; rotationY: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let longest = 0;
  let angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    if (i < ring.length - 1) {
      const dx = ring[i + 1].x - p.x;
      const dz = ring[i + 1].z - p.z;
      const len = Math.hypot(dx, dz);
      if (len > longest) {
        longest = len;
        angle = Math.atan2(dx, dz);
      }
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of ring) {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return {
    x: cx,
    z: cz,
    w: Math.min(110, Math.max(3, maxU - minU)),
    d: Math.min(110, Math.max(3, maxV - minV)),
    rotationY: angle,
  };
}

export function importKarachiGeoJson(
  rawJson: unknown,
  sourceLabel = 'OpenStreetMap / Overture GeoJSON',
  license = 'ODbL / CDLA-Permissive-2.0'
): ImportedGeoDataset {
  const buildings: ImportedBuilding[] = [];
  const roads: ImportedRoad[] = [];
  const pois: ImportedPoi[] = [];

  if (!rawJson || typeof rawJson !== 'object') {
    return { sourceLabel, license, buildings, roads, pois };
  }

  const fc = rawJson as { type?: string; features?: Array<Record<string, unknown>> };
  const features = Array.isArray(fc.features) ? fc.features : [];

  features.forEach((feat, idx) => {
    const geom = feat?.geometry as { type?: string; coordinates?: unknown } | undefined;
    const props = (feat?.properties ?? {}) as Record<string, unknown>;
    if (!geom || !geom.type || !geom.coordinates) return;

    if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      const pts: LocalPoint[] = [];
      for (const coord of geom.coordinates) {
        if (Array.isArray(coord) && coord.length >= 2) {
          const lat = Number(coord[1]);
          const lng = Number(coord[0]);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            pts.push(wgs84ToLocal(lat, lng, WORLD_GEO_SCALE));
          }
        }
      }
      if (pts.length >= 2) {
        const hw = String(props.highway ?? 'residential');
        const width =
          hw === 'motorway' || hw === 'trunk'
            ? 20
            : hw === 'primary'
              ? 16
              : hw === 'secondary'
                ? 13
                : hw === 'tertiary'
                  ? 10.5
                  : hw === 'service'
                    ? 6.5
                    : hw === 'footway' || hw === 'path'
                      ? 3.0
                      : 8.5;
        const onewayRaw = String(props.oneway ?? '').toLowerCase();
        const onewayDir: 1 | -1 | 0 =
          onewayRaw === '-1' || onewayRaw === 'reverse'
            ? -1
            : onewayRaw === 'yes' || onewayRaw === 'true' || onewayRaw === '1'
              ? 1
              : 0;
        const lanesRaw = Number(props.lanes);
        const layerRaw = Number(props.layer);
        roads.push({
          id: String(props.id ?? `road_${idx}`),
          name: typeof props.name === 'string' ? props.name : undefined,
          highway: hw,
          width,
          lanes: Number.isFinite(lanesRaw) && lanesRaw >= 1 ? Math.round(lanesRaw) : undefined,
          oneway: onewayDir !== 0,
          onewayDir,
          surface: typeof props.surface === 'string' ? props.surface : undefined,
          bridge: Boolean(props.bridge && props.bridge !== 'no'),
          tunnel: Boolean(props.tunnel && props.tunnel !== 'no'),
          layer: Number.isFinite(layerRaw) ? Math.round(layerRaw) : undefined,
          points: pts,
        });
      }
    } else if (
      (geom.type === 'Polygon' || geom.type === 'MultiPolygon') &&
      Array.isArray(geom.coordinates)
    ) {
      const rings: Array<Array<number[]>> =
        geom.type === 'Polygon'
          ? [geom.coordinates[0] as Array<number[]>]
          : (geom.coordinates as Array<Array<Array<number[]>>>).map((poly) => poly[0]).filter(Boolean);

      rings.forEach((rawRing, rIdx) => {
        if (!Array.isArray(rawRing) || rawRing.length < 3) return;
        const localRing: LocalPoint[] = [];
        for (const coord of rawRing) {
          if (!Array.isArray(coord) || coord.length < 2) continue;
          const lat = Number(coord[1]);
          const lng = Number(coord[0]);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            localRing.push(wgs84ToLocal(lat, lng, WORLD_GEO_SCALE));
          }
        }
        if (localRing.length < 3) return;
        const obb = computePolygonObb(localRing);
        if (obb.w > 1 && obb.d > 1) {
          const levels = Number(props['building:levels'] ?? props.levels ?? 0);
          const hRaw = Number(props.height ?? (levels > 0 ? levels * 3.5 : 11));
          const ring = [...localRing];
          const first = ring[0];
          const last = ring[ring.length - 1];
          if (ring.length >= 4 && first.x === last.x && first.z === last.z) ring.pop();
          buildings.push({
            id: String(props.id ?? `bldg_${idx}`) + (rIdx > 0 ? `_${rIdx}` : ''),
            x: obb.x,
            z: obb.z,
            w: obb.w,
            d: obb.d,
            h: Math.min(125, Math.max(4, Number.isFinite(hRaw) ? hRaw : 11)),
            rotationY: obb.rotationY,
            polygon: ring.length >= 3 ? ring : undefined,
            buildingType: typeof props.building === 'string' && props.building !== 'yes' ? props.building : undefined,
            source: sourceLabel,
          });
        }
      });
    } else if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const p = wgs84ToLocal(Number(geom.coordinates[1]), Number(geom.coordinates[0]), WORLD_GEO_SCALE);
      pois.push({
        id: String(props.id ?? `poi_${idx}`),
        name: typeof props.name === 'string' ? props.name : 'Karachi POI',
        kind: String(props.amenity ?? props.shop ?? props.tourism ?? 'poi'),
        x: p.x,
        z: p.z,
      });
    }
  });

  return { sourceLabel, license, buildings, roads, pois };
}

// ===== Compliance & Attribution Registry =====

export const GEOSPATIAL_ATTRIBUTION = {
  roadNetwork: 'OpenStreetMap contributors (ODbL) · Live Overpass + Greater Karachi Arterial Baseline',
  buildingFootprints: 'OpenStreetMap & Overture Maps (CDLA-Permissive-2.0) compatible footprints',
  google3dTiles: {
    karachiCovered: false,
    enabled: false,
    statusMessage: 'Disabled: Karachi is not covered by Google Photorealistic 3D Tiles.',
    envKeyName: 'VITE_GOOGLE_MAPS_API_KEY',
    docsUrl: 'https://developers.google.com/maps/coverage',
  },
} as const;
