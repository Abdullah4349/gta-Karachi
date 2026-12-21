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
    x: (lng - KARACHI_ORIGIN.lng) * METRES_PER_DEG_LNG * scale,
    z: -(lat - KARACHI_ORIGIN.lat) * METRES_PER_DEG_LAT * scale,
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
// (Manora / Keamari Harbour -> Clifton -> Sea View -> DHA Phase 8 -> Gizri/Korangi Creek)
export const ARABIAN_SEA_COASTLINE_WGS84: Array<[number, number]> = [
  [24.8260, 66.9350],
  [24.8170, 66.9680],
  [24.8145, 66.9860],
  [24.8215, 66.9990],
  [24.8085, 67.0155],
  [24.7975, 67.0285],
  [24.7905, 67.0385],
  [24.7775, 67.0580],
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
  source: string;
}

export interface ImportedRoad {
  id: string;
  name?: string;
  highway?: string;
  width: number;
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
          pts.push(wgs84ToLocal(Number(coord[1]), Number(coord[0]), WORLD_GEO_SCALE));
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
                  : 8;
        roads.push({
          id: String(props.id ?? `road_${idx}`),
          name: typeof props.name === 'string' ? props.name : undefined,
          highway: hw,
          width,
          points: pts,
        });
      }
    } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && Array.isArray(geom.coordinates[0])) {
      const ring = geom.coordinates[0] as Array<number[]>;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const coord of ring) {
        if (!Array.isArray(coord) || coord.length < 2) continue;
        const p = wgs84ToLocal(Number(coord[1]), Number(coord[0]), WORLD_GEO_SCALE);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z);
        maxZ = Math.max(maxZ, p.z);
      }
      if (Number.isFinite(minX) && maxX - minX > 1 && maxZ - minZ > 1) {
        const levels = Number(props['building:levels'] ?? props.levels ?? 0);
        const hRaw = Number(props.height ?? (levels > 0 ? levels * 3.4 : 11));
        buildings.push({
          id: String(props.id ?? `bldg_${idx}`),
          x: (minX + maxX) / 2,
          z: (minZ + maxZ) / 2,
          w: Math.min(85, Math.max(4, maxX - minX)),
          d: Math.min(85, Math.max(4, maxZ - minZ)),
          h: Math.min(125, Math.max(4, Number.isFinite(hRaw) ? hRaw : 11)),
          source: sourceLabel,
        });
      }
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
