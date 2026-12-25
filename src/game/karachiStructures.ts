/**
 * Greater Karachi Flyovers, Bridges, and Iconic Roundabouts (Chowrangis).
 *
 * All coordinates are anchored to WGS84 Greater Karachi locations and projected
 * via wgs84ToLocal(..., WORLD_GEO_SCALE) with Empress Market as (0, 0).
 */

import { WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';

export type RoundaboutMonumentType =
  | 'talwar3'
  | 'talwar2'
  | 'submarine'
  | 'charminar'
  | 'clock'
  | 'star5'
  | 'fountain'
  | 'pillar'
  | 'garden';

export interface KarachiFlyoverDef {
  id: string;
  name: string;
  urdu: string;
  lat: number;
  lng: number;
  roadId: string;
  x: number;
  z: number;
  /** World +Y heading (rad): forward = (sin(h), cos(h)), left = (cos(h), -sin(h)) */
  heading: number;
  /** Horizontal length of elevated flat bridge span (m) */
  deckLength: number;
  /** Horizontal run of each sloped approach/exit ramp (m) */
  rampLength: number;
  /** Total flyover deck width (m) */
  width: number;
  /** Top driving surface Y elevation of flat span (m) */
  deckY: number;
  /** Bridge deck structural slab thickness (m) */
  deckThickness: number;
  /** Spans water/creek/harbour instead of land intersection */
  isWaterBridge?: boolean;
}

export interface KarachiRoundaboutDef {
  id: string;
  name: string;
  urdu: string;
  lat: number;
  lng: number;
  x: number;
  z: number;
  /** Outer asphalt ring radius (m) */
  outerRadius: number;
  /** Inner central island curb radius (m) */
  innerRadius: number;
  monumentType: RoundaboutMonumentType;
}

function makeFlyover(spec: {
  id: string;
  name: string;
  urdu: string;
  lat: number;
  lng: number;
  roadId: string;
  defaultHeading?: number;
  deckLength: number;
  rampLength: number;
  width: number;
  deckY: number;
  isWaterBridge?: boolean;
}): KarachiFlyoverDef {
  const p = wgs84ToLocal(spec.lat, spec.lng, WORLD_GEO_SCALE);
  return {
    id: spec.id,
    name: spec.name,
    urdu: spec.urdu,
    lat: spec.lat,
    lng: spec.lng,
    roadId: spec.roadId,
    x: p.x,
    z: p.z,
    heading: spec.defaultHeading ?? Math.PI * 0.42,
    deckLength: spec.deckLength,
    rampLength: spec.rampLength,
    width: spec.width,
    deckY: spec.deckY,
    deckThickness: 0.65,
    isWaterBridge: spec.isWaterBridge,
  };
}

function makeRoundabout(spec: {
  id: string;
  name: string;
  urdu: string;
  lat: number;
  lng: number;
  outerRadius: number;
  innerRadius: number;
  monumentType: RoundaboutMonumentType;
}): KarachiRoundaboutDef {
  const p = wgs84ToLocal(spec.lat, spec.lng, WORLD_GEO_SCALE);
  return {
    id: spec.id,
    name: spec.name,
    urdu: spec.urdu,
    lat: spec.lat,
    lng: spec.lng,
    x: p.x,
    z: p.z,
    outerRadius: spec.outerRadius,
    innerRadius: spec.innerRadius,
    monumentType: spec.monumentType,
  };
}

/**
 * 21 real-world Karachi flyovers & major bridges aligned along the arterial network.
 * Headings are refined to match the exact smoothed road polyline tangent on initialization.
 */
export const KARACHI_FLYOVERS: KarachiFlyoverDef[] = [
  // Shahrah-e-Faisal Elevated Corridor
  makeFlyover({
    id: 'fly_ftc',
    name: 'FTC Flyover',
    urdu: 'ایف ٹی سی فلائی اوور',
    lat: 24.8568,
    lng: 67.0518,
    roadId: 'osm_shahrah_faisal',
    deckLength: 56,
    rampLength: 34,
    width: 11.5,
    deckY: 4.8,
  }),
  makeFlyover({
    id: 'fly_nursery',
    name: 'Nursery Flyover',
    urdu: 'نرسری فلائی اوور',
    lat: 24.8614,
    lng: 67.0630,
    roadId: 'osm_shahrah_faisal',
    deckLength: 58,
    rampLength: 34,
    width: 12.0,
    deckY: 4.9,
  }),
  makeFlyover({
    id: 'fly_baloch_colony',
    name: 'Baloch Colony Flyover',
    urdu: 'بلوچ کالونی فلائی اوور',
    lat: 24.8655,
    lng: 67.0752,
    roadId: 'osm_shahrah_faisal',
    deckLength: 62,
    rampLength: 36,
    width: 12.0,
    deckY: 5.0,
  }),
  makeFlyover({
    id: 'fly_karsaz',
    name: 'Karsaz Flyover',
    urdu: 'کارساز فلائی اوور',
    lat: 24.8712,
    lng: 67.0908,
    roadId: 'osm_shahrah_faisal',
    deckLength: 66,
    rampLength: 36,
    width: 12.5,
    deckY: 5.0,
  }),
  makeFlyover({
    id: 'fly_drigh_road',
    name: 'Drigh Road Flyover',
    urdu: 'ڈرگ روڈ فلائی اوور',
    lat: 24.8788,
    lng: 67.1105,
    roadId: 'osm_shahrah_faisal',
    deckLength: 70,
    rampLength: 38,
    width: 12.5,
    deckY: 5.1,
  }),
  makeFlyover({
    id: 'fly_natha_khan',
    name: 'Natha Khan Flyover',
    urdu: 'نتھا خان فلائی اوور',
    lat: 24.8842,
    lng: 67.1365,
    roadId: 'osm_shahrah_faisal',
    deckLength: 60,
    rampLength: 34,
    width: 12.0,
    deckY: 4.9,
  }),
  makeFlyover({
    id: 'fly_malir_halt',
    name: 'Malir Halt Flyover',
    urdu: 'ملیر ہالٹ فلائی اوور',
    lat: 24.8925,
    lng: 67.1965,
    roadId: 'osm_shahrah_faisal',
    deckLength: 64,
    rampLength: 36,
    width: 12.0,
    deckY: 5.0,
  }),

  // Clifton, Harbour, Creeks & Korangi Bridges
  makeFlyover({
    id: 'fly_clifton_bridge',
    name: 'Clifton Bridge',
    urdu: 'کلفٹن پل',
    lat: 24.8355,
    lng: 67.0325,
    roadId: 'osm_clifton_road',
    defaultHeading: 0,
    deckLength: 44,
    rampLength: 28,
    width: 11.5,
    deckY: 4.6,
  }),
  makeFlyover({
    id: 'fly_native_jetty',
    name: 'Native Jetty (Jinnah) Bridge',
    urdu: 'نیٹو جیٹی پل',
    lat: 24.8390,
    lng: 66.9945,
    roadId: 'osm_mai_kolachi',
    defaultHeading: Math.PI * 0.85,
    deckLength: 60,
    rampLength: 32,
    width: 12.0,
    deckY: 4.8,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'fly_mai_kolachi',
    name: 'Mai Kolachi Bridge',
    urdu: 'مائی کولاچی پل',
    lat: 24.8330,
    lng: 67.0225,
    roadId: 'osm_mai_kolachi_east',
    defaultHeading: Math.PI * 0.6,
    deckLength: 56,
    rampLength: 32,
    width: 11.5,
    deckY: 4.7,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'fly_gizri_bridge',
    name: 'Gizri Creek Bridge',
    urdu: 'گزری پل',
    lat: 24.8336,
    lng: 67.0785,
    roadId: 'osm_gizri_korangi_bridge',
    defaultHeading: Math.PI * 0.52,
    deckLength: 88,
    rampLength: 34,
    width: 12.0,
    deckY: 4.9,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'fly_qayyumabad',
    name: 'Qayyumabad Flyover',
    urdu: 'قیوم آباد فلائی اوور',
    lat: 24.8368,
    lng: 67.0840,
    roadId: 'osm_korangi_road',
    defaultHeading: Math.PI * 0.55,
    deckLength: 54,
    rampLength: 32,
    width: 12.0,
    deckY: 4.8,
  }),

  // Central & Northern Corridors (Shahrah-e-Pakistan, University Rd, North Nazimabad)
  makeFlyover({
    id: 'fly_teen_hatti',
    name: 'Teen Hatti Flyover',
    urdu: 'تین ہٹی فلائی اوور',
    lat: 24.8888,
    lng: 67.0462,
    roadId: 'osm_shahrah_pakistan',
    defaultHeading: Math.PI * 0.92,
    deckLength: 52,
    rampLength: 32,
    width: 11.5,
    deckY: 4.8,
  }),
  makeFlyover({
    id: 'fly_liaquatabad',
    name: 'Liaquatabad (Gharibabad) Flyover',
    urdu: 'لیاقت آباد فلائی اوور',
    lat: 24.9041,
    lng: 67.0491,
    roadId: 'osm_shahrah_pakistan',
    defaultHeading: Math.PI * 0.9,
    deckLength: 56,
    rampLength: 34,
    width: 11.5,
    deckY: 4.8,
  }),
  makeFlyover({
    id: 'fly_karimabad',
    name: 'Karimabad Flyover',
    urdu: 'کریم آباد فلائی اوور',
    lat: 24.9225,
    lng: 67.0585,
    roadId: 'osm_shahrah_pakistan',
    defaultHeading: Math.PI * 0.88,
    deckLength: 56,
    rampLength: 32,
    width: 11.5,
    deckY: 4.8,
  }),
  makeFlyover({
    id: 'fly_water_pump',
    name: 'Water Pump Flyover',
    urdu: 'واٹر پمپ فلائی اوور',
    lat: 24.9385,
    lng: 67.0680,
    roadId: 'osm_shahrah_pakistan',
    defaultHeading: Math.PI * 0.85,
    deckLength: 54,
    rampLength: 32,
    width: 11.5,
    deckY: 4.8,
  }),
  makeFlyover({
    id: 'fly_sohrab_goth',
    name: 'Sohrab Goth Flyover',
    urdu: 'سہراب گوٹھ فلائی اوور',
    lat: 24.9488,
    lng: 67.0775,
    roadId: 'osm_shahrah_pakistan',
    defaultHeading: Math.PI * 0.78,
    deckLength: 64,
    rampLength: 36,
    width: 12.0,
    deckY: 5.0,
  }),
  makeFlyover({
    id: 'fly_hassan_square',
    name: 'Hassan Square Flyover',
    urdu: 'حسن اسکوائر فلائی اوور',
    lat: 24.8962,
    lng: 67.0715,
    roadId: 'osm_university_rd',
    defaultHeading: Math.PI * 0.72,
    deckLength: 64,
    rampLength: 36,
    width: 12.0,
    deckY: 5.0,
  }),
  makeFlyover({
    id: 'fly_nipa',
    name: 'NIPA Chowrangi Flyover',
    urdu: 'نیپا چورنگی فلائی اوور',
    lat: 24.9182,
    lng: 67.0998,
    roadId: 'osm_university_rd',
    defaultHeading: Math.PI * 0.68,
    deckLength: 64,
    rampLength: 36,
    width: 12.0,
    deckY: 5.0,
  }),
  makeFlyover({
    id: 'fly_nazimabad',
    name: 'Nazimabad Flyover',
    urdu: 'ناظم آباد فلائی اوور',
    lat: 24.9112,
    lng: 67.0315,
    roadId: 'osm_lyari_exp',
    defaultHeading: Math.PI * 0.85,
    deckLength: 56,
    rampLength: 32,
    width: 12.0,
    deckY: 4.9,
  }),
  makeFlyover({
    id: 'fly_nagan_chowrangi',
    name: 'Nagan Chowrangi Flyover',
    urdu: 'ناگن چورنگی فلائی اوور',
    lat: 24.9643,
    lng: 67.0675,
    roadId: 'osm_sher_shah_suri',
    defaultHeading: Math.PI * 0.85,
    deckLength: 60,
    rampLength: 34,
    width: 12.0,
    deckY: 5.0,
  }),
];

/**
 * 6 dedicated coastal, creek & harbour bridges covering every remaining baseline road-over-water crossing.
 * Kept separate from KARACHI_FLYOVERS (the 21 named land/corridor flyovers) while unified via ALL_KARACHI_BRIDGES.
 */
export const KARACHI_WATER_BRIDGES: KarachiFlyoverDef[] = [
  makeFlyover({
    id: 'wbridge_clifton_lagoon',
    name: 'Clifton Lagoon Sea Bridge',
    urdu: 'کلفٹن لیگون سمندری پل',
    lat: 24.81225,
    lng: 67.00618,
    roadId: 'osm_seaview_drive',
    defaultHeading: 1.2002,
    deckLength: 320,
    rampLength: 28,
    width: 12.5,
    deckY: 4.9,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'wbridge_gizri_causeway',
    name: 'Gizri Marine Causeway Bridge',
    urdu: 'گزری میرین پل',
    lat: 24.77442,
    lng: 67.07939,
    roadId: 'osm_seaview_drive',
    defaultHeading: 1.3431,
    deckLength: 264,
    rampLength: 28,
    width: 12.5,
    deckY: 4.9,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'wbridge_dha_sunset_creek',
    name: 'DHA Sunset Creek Bridge',
    urdu: 'ڈی ایچ اے سن سیٹ پل',
    lat: 24.77754,
    lng: 67.07613,
    roadId: 'osm_sunset_blvd',
    defaultHeading: 0.5773,
    deckLength: 226,
    rampLength: 28,
    width: 11.8,
    deckY: 4.8,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'wbridge_boat_basin_corniche',
    name: 'Boat Basin Corniche Bridge',
    urdu: 'بوٹ بیسن کارنیش پل',
    lat: 24.82318,
    lng: 67.01647,
    roadId: 'osm_boat_basin_corniche',
    defaultHeading: -1.4473,
    deckLength: 106,
    rampLength: 24,
    width: 11.5,
    deckY: 4.6,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'wbridge_keamari_channel',
    name: 'Manora Channel Harbour Bridge',
    urdu: 'منوڑہ چینل ہاربر پل',
    lat: 24.80808,
    lng: 66.97576,
    roadId: 'osm_keamari_promenade',
    defaultHeading: -0.262,
    deckLength: 132,
    rampLength: 26,
    width: 12.0,
    deckY: 4.9,
    isWaterBridge: true,
  }),
  makeFlyover({
    id: 'wbridge_lyari_estuary',
    name: 'Lyari River Estuary Bridge',
    urdu: 'لیاری ندی پل',
    lat: 24.8524,
    lng: 66.98209,
    roadId: 'osm_mauripur_hawkesbay',
    defaultHeading: -1.7867,
    deckLength: 122,
    rampLength: 24,
    width: 11.8,
    deckY: 4.6,
    isWaterBridge: true,
  }),
];

/** Unified array of all 21 named flyovers + 6 road-over-water bridges (27 total elevated crossings). */
export const ALL_KARACHI_BRIDGES: KarachiFlyoverDef[] = [
  ...KARACHI_FLYOVERS,
  ...KARACHI_WATER_BRIDGES,
];

/**
 * 17 major Karachi roundabouts (Chowrangis) placed directly on real arterial junctions.
 */
export const KARACHI_ROUNDABOUTS: KarachiRoundaboutDef[] = [
  makeRoundabout({
    id: 'rb_teen_talwar',
    name: 'Teen Talwar Chowrangi',
    urdu: 'تین تلوار چورنگی',
    lat: 24.8286,
    lng: 67.0328,
    outerRadius: 19,
    innerRadius: 8.5,
    monumentType: 'talwar3',
  }),
  makeRoundabout({
    id: 'rb_do_talwar',
    name: 'Do Talwar Chowrangi',
    urdu: 'دو تلوار چورنگی',
    lat: 24.8195,
    lng: 67.0318,
    outerRadius: 16.5,
    innerRadius: 7.0,
    monumentType: 'talwar2',
  }),
  makeRoundabout({
    id: 'rb_submarine',
    name: 'Submarine Chowk',
    urdu: 'سب میرین چوک',
    lat: 24.8322,
    lng: 67.0558,
    outerRadius: 18,
    innerRadius: 8.0,
    monumentType: 'submarine',
  }),
  makeRoundabout({
    id: 'rb_defence_mor',
    name: 'Defence Mor',
    urdu: 'ڈیفنس موڑ',
    lat: 24.8415,
    lng: 67.0642,
    outerRadius: 16,
    innerRadius: 6.8,
    monumentType: 'pillar',
  }),
  makeRoundabout({
    id: 'rb_metropole',
    name: 'Metropole Chowrangi',
    urdu: 'میٹروپول چورنگی',
    lat: 24.8512,
    lng: 67.0316,
    outerRadius: 16.5,
    innerRadius: 7.0,
    monumentType: 'fountain',
  }),
  makeRoundabout({
    id: 'rb_pidc',
    name: 'PIDC Chowk',
    urdu: 'پی آئی ڈی سی چوک',
    lat: 24.8454,
    lng: 67.0264,
    outerRadius: 15.5,
    innerRadius: 6.5,
    monumentType: 'pillar',
  }),
  makeRoundabout({
    id: 'rb_tower',
    name: 'Merewether Tower Chowk',
    urdu: 'ٹاور چوک',
    lat: 24.8495,
    lng: 66.9965,
    outerRadius: 16.5,
    innerRadius: 7.0,
    monumentType: 'clock',
  }),
  makeRoundabout({
    id: 'rb_numaish',
    name: 'Numaish Chowrangi',
    urdu: 'نمائش چورنگی',
    lat: 24.8675,
    lng: 67.0345,
    outerRadius: 17.5,
    innerRadius: 7.5,
    monumentType: 'fountain',
  }),
  makeRoundabout({
    id: 'rb_guru_mandir',
    name: 'Guru Mandir Chowrangi',
    urdu: 'گرو مندر چورنگی',
    lat: 24.8794,
    lng: 67.0432,
    outerRadius: 17.5,
    innerRadius: 7.5,
    monumentType: 'fountain',
  }),
  makeRoundabout({
    id: 'rb_jail_chowrangi',
    name: 'Jail Chowrangi',
    urdu: 'جیل چورنگی',
    lat: 24.8855,
    lng: 67.0558,
    outerRadius: 16.5,
    innerRadius: 7.0,
    monumentType: 'garden',
  }),
  makeRoundabout({
    id: 'rb_char_minar',
    name: 'Char Minar Chowrangi',
    urdu: 'چار مینار چورنگی',
    lat: 24.8821,
    lng: 67.0680,
    outerRadius: 16.5,
    innerRadius: 7.0,
    monumentType: 'charminar',
  }),
  makeRoundabout({
    id: 'rb_kda_chowrangi',
    name: 'KDA Chowrangi',
    urdu: 'کے ڈی اے چورنگی',
    lat: 24.9313,
    lng: 67.0372,
    outerRadius: 17.0,
    innerRadius: 7.5,
    monumentType: 'fountain',
  }),
  makeRoundabout({
    id: 'rb_five_star',
    name: 'Five Star Chowrangi',
    urdu: 'فائیو اسٹار چورنگی',
    lat: 24.9427,
    lng: 67.0476,
    outerRadius: 18.0,
    innerRadius: 8.0,
    monumentType: 'star5',
  }),
  makeRoundabout({
    id: 'rb_sakhi_hassan',
    name: 'Sakhi Hassan Chowrangi',
    urdu: 'سخی حسن چورنگی',
    lat: 24.9536,
    lng: 67.0576,
    outerRadius: 17.0,
    innerRadius: 7.2,
    monumentType: 'garden',
  }),
  makeRoundabout({
    id: 'rb_jauhar_chowrangi',
    name: 'Jauhar Chowrangi',
    urdu: 'جوہر چورنگی',
    lat: 24.9065,
    lng: 67.1380,
    outerRadius: 17.5,
    innerRadius: 7.5,
    monumentType: 'pillar',
  }),
  makeRoundabout({
    id: 'rb_korangi_crossing',
    name: 'Korangi Crossing Chowrangi',
    urdu: 'کورنگی کراسنگ چورنگی',
    lat: 24.8318,
    lng: 67.1105,
    outerRadius: 17.0,
    innerRadius: 7.2,
    monumentType: 'garden',
  }),
  makeRoundabout({
    id: 'rb_boat_basin',
    name: 'Boat Basin Chowrangi',
    urdu: 'بوٹ بیسن چورنگی',
    lat: 24.8228,
    lng: 67.0132,
    outerRadius: 15.0,
    innerRadius: 6.2,
    monumentType: 'garden',
  }),
];

/**
 * Snaps each flyover's center point & heading tangent cleanly onto its host arterial road.
 */
export function snapFlyoversToRoadNetwork(
  roads: Array<{ id: string; points: Array<{ x: number; z: number }> }>
): void {
  const byId = new Map<string, Array<{ x: number; z: number }>>();
  for (const r of roads) byId.set(r.id, r.points);

  for (const f of KARACHI_FLYOVERS) {
    const pts = byId.get(f.roadId);
    if (!pts || pts.length < 2) continue;

    let bestD = Infinity;
    let bestX = f.x;
    let bestZ = f.z;
    let bestH = f.heading;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((f.x - a.x) * vx + (f.z - a.z) * vz) / lenSq));
      const px = a.x + vx * t;
      const pz = a.z + vz * t;
      const d = Math.hypot(f.x - px, f.z - pz);
      if (d < bestD) {
        bestD = d;
        bestX = px;
        bestZ = pz;
        bestH = Math.atan2(vx, vz);
      }
    }

    if (bestD < 120) {
      f.x = bestX;
      f.z = bestZ;
      f.heading = bestH;
    }
  }
}

/**
 * Returns local (u across width, v along travel direction) relative to flyover center.
 * Forward (+v) = (sin(h), cos(h)), Left (+u) = (cos(h), -sin(h)).
 */
export function worldToFlyoverLocal(f: KarachiFlyoverDef, wx: number, wz: number): { u: number; v: number } {
  const dx = wx - f.x;
  const dz = wz - f.z;
  const sinH = Math.sin(f.heading);
  const cosH = Math.cos(f.heading);
  return {
    u: dx * cosH - dz * sinH,
    v: dx * sinH + dz * cosH,
  };
}

/**
 * Samples walkable/drivable flyover top surface Y at (x, z), respecting underpass clearance!
 * When an entity is walking underneath the elevated center deck (currentY < deckY - 1.6),
 * returns 0 so they never snap upward through the bridge ceiling.
 */
export function sampleFlyoverSurfaceY(x: number, z: number, currentY = 0): {
  surfaceY: number;
  flyover: KarachiFlyoverDef | null;
  onElevatedDeck: boolean;
} {
  for (const f of ALL_KARACHI_BRIDGES) {
    const maxHalf = f.deckLength * 0.5 + f.rampLength + 1;
    if (Math.abs(x - f.x) > maxHalf + f.width || Math.abs(z - f.z) > maxHalf + f.width) {
      continue;
    }
    const { u, v } = worldToFlyoverLocal(f, x, z);
    if (Math.abs(u) > f.width * 0.5) continue;

    const halfDeck = f.deckLength * 0.5;
    const totalHalf = halfDeck + f.rampLength;
    if (Math.abs(v) > totalHalf) continue;

    let rawY = 0;
    if (Math.abs(v) <= halfDeck) {
      rawY = f.deckY;
    } else if (v < -halfDeck) {
      rawY = ((v + totalHalf) / f.rampLength) * f.deckY;
    } else {
      rawY = ((totalHalf - v) / f.rampLength) * f.deckY;
    }

    // Only step onto surface if within reasonable step-up tolerance (blocks snapping up through ceiling from underpass)
    if (rawY <= currentY + 1.25) {
      return {
        surfaceY: rawY,
        flyover: f,
        onElevatedDeck: rawY > 0.35,
      };
    }
  }
  return { surfaceY: 0, flyover: null, onElevatedDeck: false };
}

/**
 * Ground-level concrete pier column positions for a flyover.
 * Placed at the outer ends of the elevated span (±0.44 * deckLength) on the centerline median
 * so perpendicular underpass crossroads at (0, 0) stay 100% open and column-free.
 */
export function getFlyoverPierPositions(f: KarachiFlyoverDef): Array<{ x: number; z: number; radius: number }> {
  const sinH = Math.sin(f.heading);
  const cosH = Math.cos(f.heading);
  let offsets: number[];
  if (f.deckLength >= 100) {
    const end = f.deckLength * 0.44;
    const count = Math.max(4, Math.round(f.deckLength / 38) + 1);
    offsets = [];
    for (let i = 0; i < count; i++) {
      const v = -end + (i / (count - 1)) * (end * 2);
      if (Math.abs(v) < 18 && !f.isWaterBridge) continue;
      offsets.push(v);
    }
  } else {
    offsets = f.deckLength >= 78 ? [-f.deckLength * 0.44, -18, 18, f.deckLength * 0.44] : [-f.deckLength * 0.44, f.deckLength * 0.44];
  }
  return offsets.map((v) => ({
    x: f.x + sinH * v,
    z: f.z + cosH * v,
    radius: f.isWaterBridge ? 0.92 : 0.72,
  }));
}

/** True when (x, z) falls inside any roundabout roadway/island footprint (blocks buildings & props). */
export function isPointInRoundaboutArea(x: number, z: number, pad = 0): KarachiRoundaboutDef | null {
  for (const rb of KARACHI_ROUNDABOUTS) {
    if (Math.hypot(x - rb.x, z - rb.z) < rb.outerRadius + pad) {
      return rb;
    }
  }
  return null;
}

/** True when (x, z) falls inside any flyover deck/ramp footprint (blocks buildings & roadside poles). */
export function isPointInFlyoverFootprint(x: number, z: number, padAcross = 4.5, padAlong = 5.0): KarachiFlyoverDef | null {
  for (const f of ALL_KARACHI_BRIDGES) {
    const reach = f.deckLength * 0.5 + f.rampLength + padAlong + f.width;
    if (Math.abs(x - f.x) > reach || Math.abs(z - f.z) > reach) continue;
    const { u, v } = worldToFlyoverLocal(f, x, z);
    if (Math.abs(u) < f.width * 0.5 + padAcross && Math.abs(v) < f.deckLength * 0.5 + f.rampLength + padAlong) {
      return f;
    }
  }
  return null;
}

/** True when (x, z) is on top of an elevated bridge deck/ramp spanning water. */
export function isPointOnWaterBridgeDeck(x: number, z: number, currentY = 0): boolean {
  const surf = sampleFlyoverSurfaceY(x, z, currentY);
  return Boolean(surf.flyover && surf.onElevatedDeck && surf.surfaceY >= 0.35);
}
