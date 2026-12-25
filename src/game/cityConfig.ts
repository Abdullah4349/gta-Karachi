/**
 * Real-world OpenStreetMap Karachi district anchors, NPC contacts, cash pickups,
 * and landmark labels projected directly from WGS84 coordinates.
 *
 * Legacy rectangular grid constants (NS_ROADS / EW_ROADS) have been retired.
 */

import { OPEN_WORLD_EXTENT, WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';
import { DistrictDef, DistrictId, NpcContactDef } from './types';

export const WORLD_LIMIT = OPEN_WORLD_EXTENT;
export const OCEAN_START_Z = wgs84ToLocal(24.7942, 67.0372, WORLD_GEO_SCALE).z;

function pt(lat: number, lng: number) {
  return wgs84ToLocal(lat, lng, WORLD_GEO_SCALE);
}

const SADDAR_P = pt(24.8615, 67.0289);
const MAZAR_P = pt(24.8726, 67.0398);
const SHAHRAH_P = pt(24.8614, 67.0630);
const BURNS_P = pt(24.8578, 67.0185);
const LYARI_P = pt(24.8726, 66.9956);
const PORT_P = pt(24.8390, 66.9945);
const CLIFTON_P = pt(24.7942, 67.0372);

export const DISTRICTS: Record<DistrictId, DistrictDef> = {
  saddar: {
    id: 'saddar',
    name: 'Saddar · Empress Market',
    urdu: 'صدر ایمپریس مارکیٹ',
    bounds: { minX: SADDAR_P.x - 160, maxX: SADDAR_P.x + 160, minZ: SADDAR_P.z - 160, maxZ: SADDAR_P.z + 160 },
    spawn: { x: SADDAR_P.x, z: SADDAR_P.z + 8, heading: 0 },
    description: 'Historic colonial heart of Karachi at the intersection of Preedy Street and M.A. Jinnah Road.',
  },
  mazar: {
    id: 'mazar',
    name: 'Mazar-e-Quaid',
    urdu: 'مزار قائد',
    bounds: { minX: MAZAR_P.x - 180, maxX: MAZAR_P.x + 180, minZ: MAZAR_P.z - 180, maxZ: MAZAR_P.z + 180 },
    spawn: { x: MAZAR_P.x - 10, z: MAZAR_P.z + 14, heading: 0.4 },
    description: 'White marble mausoleum facing Numaish Chowrangi along M.A. Jinnah Road.',
  },
  shahrah: {
    id: 'shahrah',
    name: 'Shahrah-e-Faisal',
    urdu: 'شاہراہ فیصل',
    bounds: { minX: SHAHRAH_P.x - 420, maxX: SHAHRAH_P.x + 800, minZ: SHAHRAH_P.z - 220, maxZ: SHAHRAH_P.z + 220 },
    spawn: { x: SHAHRAH_P.x + 4, z: SHAHRAH_P.z + 9.5, heading: Math.PI * 0.42 },
    description: 'Karachi’s premier expressway linking Metropole, Nursery, Karsaz, and Drigh Road.',
  },
  burns_road: {
    id: 'burns_road',
    name: 'Burns Road',
    urdu: 'برنس روڈ',
    bounds: { minX: BURNS_P.x - 160, maxX: BURNS_P.x + 140, minZ: BURNS_P.z - 140, maxZ: BURNS_P.z + 140 },
    spawn: { x: BURNS_P.x, z: BURNS_P.z, heading: -Math.PI * 0.3 },
    description: 'Karachi’s iconic food street running past Fresco Chowk toward Arts Council.',
  },
  lyari: {
    id: 'lyari',
    name: 'Lyari',
    urdu: 'لیاری',
    bounds: { minX: LYARI_P.x - 320, maxX: LYARI_P.x + 260, minZ: LYARI_P.z - 320, maxZ: LYARI_P.z + 220 },
    spawn: { x: LYARI_P.x, z: LYARI_P.z, heading: 0 },
    description: 'Historic dense neighborhoods along the Lyari Expressway corridor.',
  },
  port: {
    id: 'port',
    name: 'Karachi Port',
    urdu: 'کراچی بندرگاہ',
    bounds: { minX: PORT_P.x - 420, maxX: PORT_P.x + 260, minZ: PORT_P.z - 240, maxZ: PORT_P.z + 420 },
    spawn: { x: PORT_P.x, z: PORT_P.z, heading: Math.PI * 0.9 },
    description: 'Native Jetty, Mai Kolachi Bypass, and Keamari harbor gateway.',
  },
  clifton: {
    id: 'clifton',
    name: 'Clifton & Sea View',
    urdu: 'کلفٹن سی ویو',
    bounds: { minX: CLIFTON_P.x - 480, maxX: CLIFTON_P.x + 900, minZ: CLIFTON_P.z - 420, maxZ: CLIFTON_P.z + 220 },
    spawn: { x: CLIFTON_P.x, z: CLIFTON_P.z - 6, heading: Math.PI * 0.45 },
    description: 'Coastal Abdul Sattar Edhi Avenue stretching along the curved Arabian Sea shoreline.',
  },
};

export const DISTRICT_ORDER: DistrictId[] = [
  'saddar',
  'burns_road',
  'mazar',
  'shahrah',
  'lyari',
  'port',
  'clifton',
];

export function getDistrictAt(x: number, z: number): DistrictId {
  let best: DistrictId = 'saddar';
  let bestD = Infinity;
  for (const id of DISTRICT_ORDER) {
    const sp = DISTRICTS[id].spawn;
    const d = Math.hypot(sp.x - x, sp.z - z);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

const NPC_CHAI = pt(24.8613, 67.0285);
const NPC_MECH = pt(24.8576, 67.0188);
const NPC_COURIER = pt(24.8616, 67.0628);
const NPC_DOCK = pt(24.8392, 66.9949);

export const NPC_CONTACTS: NpcContactDef[] = [
  {
    id: 'npc_chaiwala',
    name: 'Ustad Rasheed',
    role: 'Chaiwala · Empress Market',
    district: 'saddar',
    x: NPC_CHAI.x,
    z: NPC_CHAI.z,
    heading: -Math.PI * 0.5,
    shirtColor: '#f2ece1',
    lines: [
      'Assalam-o-Alaikum bhai! Real Karachi streets are wide open now — grab the Mehran and head down Preedy Street.',
      'Burns Road food deliveries pay fast rupees if you know the turns.',
    ],
    missionId: 'story_chai_run',
  },
  {
    id: 'npc_mechanic',
    name: 'Bilal Mechanic',
    role: 'Auto Specialist · Burns Road',
    district: 'burns_road',
    x: NPC_MECH.x,
    z: NPC_MECH.z,
    heading: Math.PI * 0.4,
    shirtColor: '#255f85',
    lines: [
      'Need a Honda Civic or W-11 Mini Bus? Check the Garage once you save enough PKR.',
      'Teen Talwar down Clifton Road is a smooth cruise right now.',
    ],
    missionId: 'delivery_burns_food',
  },
  {
    id: 'npc_courier',
    name: 'Tariq Bhai',
    role: 'Dispatcher · Shahrah-e-Faisal',
    district: 'shahrah',
    x: NPC_COURIER.x,
    z: NPC_COURIER.z,
    heading: -Math.PI * 0.5,
    shirtColor: '#c84b31',
    lines: [
      'Shahrah-e-Faisal stretches straight out toward Karsaz and Drigh Road!',
      'Try our expressway sprint challenge for a Rs. 5,500 bonus.',
    ],
    missionId: 'challenge_shahrah_sprint',
  },
  {
    id: 'npc_dock',
    name: 'Captain Javed',
    role: 'Harbor Master · Karachi Port',
    district: 'port',
    x: NPC_DOCK.x,
    z: NPC_DOCK.z,
    heading: Math.PI * 0.5,
    shirtColor: '#1b5e4b',
    lines: [
      'Cargo just cleared Native Jetty. Take it across Mai Kolachi toward Clifton and Shahrah-e-Faisal.',
    ],
    missionId: 'delivery_port_cargo',
  },
];

const PICKUP_COORDS: Array<[string, number, number, number]> = [
  ['pk_1', 24.8632, 67.0294, 750], // Empress North
  ['pk_2', 24.8548, 67.0274, 750], // Zaibunnisa / Zainab
  ['pk_3', 24.8554, 67.0196, 1000], // Burns Road
  ['pk_4', 24.8726, 67.0398, 1500], // Mazar-e-Quaid Gate
  ['pk_5', 24.8655, 67.0752, 1250], // Baloch Colony Shahrah
  ['pk_6', 24.8286, 67.0334, 1200], // Teen Talwar Ring
  ['pk_7', 24.7942, 67.0372, 1500], // Sea View
  ['pk_8', 24.8300, 66.9862, 1500], // Keamari Docks
  ['pk_9', 24.8726, 66.9956, 1000], // Lyari
  ['pk_10', 24.8495, 66.9971, 900], // Tower Ring
];

export const CASH_PICKUPS: Array<{ id: string; x: number; z: number; amount: number }> = PICKUP_COORDS.map(
  ([id, lat, lng, amount]) => {
    const p = pt(lat, lng);
    return { id, x: p.x, z: p.z, amount };
  }
);

const LANDMARK_COORDS: Array<[string, number, number]> = [
  ['EMPRESS MKT', 24.8615, 67.0289],
  ['MAZAR-E-QUAID', 24.8754, 67.0409],
  ['BURNS RD', 24.8578, 67.0185],
  ['METROPOLE', 24.8512, 67.0316],
  ['TEEN TALWAR', 24.8286, 67.0328],
  ['SEA VIEW', 24.7942, 67.0372],
  ['TOWER', 24.8495, 66.9965],
  ['PORT / KEAMARI', 24.8300, 66.9862],
  ['NURSERY', 24.8614, 67.0630],
  ['KARSAZ', 24.8712, 67.0908],
  ['GURU MANDIR', 24.8794, 67.0432],
  ['LYARI', 24.8726, 66.9956],
];

export const MAP_LANDMARKS: Array<{ x: number; z: number; label: string }> = LANDMARK_COORDS.map(
  ([label, lat, lng]) => {
    const p = pt(lat, lng);
    return { label, x: p.x, z: p.z };
  }
);

export interface StuntJumpDef {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number;
  reward: number;
}

export interface SpeedTrapDef {
  id: string;
  name: string;
  x: number;
  z: number;
  targetKmh: number;
  reward: number;
}

export interface RespawnPointDef {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number;
}

const RAW_STUNT_JUMPS: Array<[string, string, number, number, number, number]> = [
  ['stunt_seaview', 'Sea View Launch', 24.7945, 67.0355, Math.PI * 0.45, 1800],
  ['stunt_shahrah', 'Nursery Overpass Ramp', 24.8634, 67.0692, Math.PI * 0.44, 2200],
  ['stunt_karsaz', 'Karsaz Boulevard Jump', 24.8682, 67.0825, Math.PI * 0.42, 2400],
  ['stunt_port', 'Native Jetty Crane Leap', 24.8355, 66.9915, Math.PI * 0.92, 2000],
  ['stunt_mazar', 'Mazar Terrace Jump', 24.8712, 67.0372, 0.25, 1900],
  ['stunt_burns', 'Fresco Street Boost', 24.8568, 67.0205, -Math.PI * 0.35, 1750],
];

export const STUNT_JUMPS: StuntJumpDef[] = RAW_STUNT_JUMPS.map(([id, name, lat, lng, heading, reward]) => {
  const p = pt(lat, lng);
  return { id, name, x: p.x, z: p.z, heading, reward };
});

const RAW_SPEED_TRAPS: Array<[string, string, number, number, number, number]> = [
  ['trap_shahrah_1', 'Shahrah Nursery Cam', 24.8618, 67.0612, 95, 900],
  ['trap_shahrah_2', 'Baloch Colony Radar', 24.8655, 67.0752, 110, 1200],
  ['trap_seaview', 'Edhi Ave Beach Cam', 24.7950, 67.0410, 90, 950],
  ['trap_clifton', 'Teen Talwar Radar', 24.8286, 67.0332, 85, 850],
  ['trap_majinnah', 'M.A. Jinnah Speed Cam', 24.8618, 67.0180, 75, 750],
  ['trap_port', 'Mai Kolachi Express Cam', 24.8365, 67.0010, 95, 1000],
];

export const SPEED_TRAPS: SpeedTrapDef[] = RAW_SPEED_TRAPS.map(([id, name, lat, lng, targetKmh, reward]) => {
  const p = pt(lat, lng);
  return { id, name, x: p.x, z: p.z, targetKmh, reward };
});

export const HOSPITAL_RESPAWNS: RespawnPointDef[] = [
  { id: 'hosp_jpmc', name: 'Jinnah Postgraduate Hospital', ...pt(24.8522, 67.0442), heading: 0 },
  { id: 'hosp_civil', name: 'Civil Hospital Saddar', ...pt(24.8592, 67.0102), heading: 0.4 },
  { id: 'hosp_southcity', name: 'Clifton South City Hospital', ...pt(24.8192, 67.0298), heading: -Math.PI * 0.5 },
];

export const THANA_RESPAWNS: RespawnPointDef[] = [
  { id: 'thana_preedy', name: 'Preedy Police Station', ...pt(24.8602, 67.0268), heading: 0 },
  { id: 'thana_clifton', name: 'Clifton Thana', ...pt(24.8240, 67.0345), heading: 0 },
  { id: 'thana_tipu', name: 'Shahrah-e-Faisal Thana', ...pt(24.8635, 67.0685), heading: Math.PI * 0.5 },
];

