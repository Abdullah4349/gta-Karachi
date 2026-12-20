import { DistrictDef, DistrictId, NpcContactDef, Vec2 } from './types';

// Playable world extent (ocean starts beyond z = 148)
export const WORLD_LIMIT = 185;
export const BEACH_START_Z = 128;
export const OCEAN_START_Z = 152;

// Exact road centerlines (single source of truth for rendering, traffic AI, and minimap)
export const ROAD_WIDTH = 16; // wide enough for 2-way traffic + overtaking
export const ROAD_HALF = ROAD_WIDTH / 2;

export const NS_ROADS = [-120, -56, 0, 64, 128]; // X positions of North-South avenues
export const EW_ROADS = [-120, -56, 0, 56, 112]; // Z positions of East-West streets

// Major intersections that get working 3-phase traffic signals
export const SIGNAL_INTERSECTIONS: Array<{ x: number; z: number }> = [
  { x: -56, z: -56 },
  { x: 0, z: -56 },
  { x: 64, z: -56 },
  { x: -56, z: 0 },
  { x: 0, z: 0 },
  { x: 64, z: 0 },
  { x: -56, z: 56 },
  { x: 0, z: 56 },
  { x: 64, z: 56 },
];

export const DISTRICTS: Record<DistrictId, DistrictDef> = {
  saddar: {
    id: 'saddar',
    name: 'Saddar · Empress Market',
    urdu: 'صدر ایمپریس مارکیٹ',
    bounds: { minX: -56, maxX: 64, minZ: -56, maxZ: 56 },
    spawn: { x: 0, z: 22, heading: 0 },
    description: 'Historic colonial heart of Karachi with bustling bazaars, chai hotels, and Empress Market.',
  },
  mazar: {
    id: 'mazar',
    name: 'Mazar-e-Quaid',
    urdu: 'مزار قائد',
    bounds: { minX: 64, maxX: 185, minZ: -185, maxZ: -56 },
    spawn: { x: 94, z: -66, heading: 0 },
    description: 'White marble mausoleum surrounded by grand terraces, reflective pools, and wide gardens.',
  },
  shahrah: {
    id: 'shahrah',
    name: 'Shahrah-e-Faisal',
    urdu: 'شاہراہ فیصل',
    bounds: { minX: 64, maxX: 185, minZ: -56, maxZ: 112 },
    spawn: { x: 64, z: 18, heading: 0 },
    description: 'Fast multi-lane commercial artery lined with modern towers and glowing billboards.',
  },
  burns_road: {
    id: 'burns_road',
    name: 'Burns Road',
    urdu: 'برنس روڈ',
    bounds: { minX: -120, maxX: -56, minZ: -56, maxZ: 56 },
    spawn: { x: -88, z: 0, heading: Math.PI / 2 },
    description: 'Karachi’s iconic food street glowing with kebab houses, paratha stalls, and Urdu signage.',
  },
  lyari: {
    id: 'lyari',
    name: 'Lyari',
    urdu: 'لیاری',
    bounds: { minX: -185, maxX: 64, minZ: -185, maxZ: -56 },
    spawn: { x: -56, z: -96, heading: 0 },
    description: 'Dense colorful residential blocks full of character and narrow shortcut avenues.',
  },
  port: {
    id: 'port',
    name: 'Karachi Port',
    urdu: 'کراچی بندرگاہ',
    bounds: { minX: -185, maxX: -56, minZ: 56, maxZ: 150 },
    spawn: { x: -120, z: 86, heading: 0 },
    description: 'Stacked container yards, dockside walls, and towering harbor cranes along the western coast.',
  },
  clifton: {
    id: 'clifton',
    name: 'Clifton & Sea View',
    urdu: 'کلفٹن سی ویو',
    bounds: { minX: -56, maxX: 185, minZ: 112, maxZ: 155 },
    spawn: { x: 24, z: 112, heading: Math.PI / 2 },
    description: 'Coastal promenade lined with swaying palms, sandy beach, and Arabian Sea horizon.',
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
  if (z >= 102 && x >= -62) return 'clifton';
  if (x < -56 && z >= 56) return 'port';
  if (x >= 60 && z < -48) return 'mazar';
  if (x >= 60 && z >= -48 && z < 102) return 'shahrah';
  if (x < -56 && z >= -56 && z < 56) return 'burns_road';
  if (z < -56 && x < 60) return 'lyari';
  return 'saddar';
}

export const NPC_CONTACTS: NpcContactDef[] = [
  {
    id: 'npc_chaiwala',
    name: 'Ustad Rasheed',
    role: 'Chaiwala · Saddar Corner',
    district: 'saddar',
    x: 11.5,
    z: 14,
    heading: -Math.PI * 0.65,
    shirtColor: '#f2ece1',
    lines: [
      'Assalam-o-Alaikum bhai! Take a hot chai and grab the Mehran parked near Empress Market.',
      'Delivery parcels are waiting along Burns Road — fast wheels earn big rupees!',
    ],
    missionId: 'story_chai_run',
  },
  {
    id: 'npc_mechanic',
    name: 'Bilal Mechanic',
    role: 'Auto Specialist · Burns Road',
    district: 'burns_road',
    x: -66,
    z: 12,
    heading: Math.PI * 0.4,
    shirtColor: '#255f85',
    lines: [
      'Need a Honda Civic or W-11 Mini Bus? Open your Garage once you earn enough PKR.',
      'Keep an eye on the traffic lights at Saddar crossing — or hit the horn and weave through!',
    ],
    missionId: 'delivery_burns_food',
  },
  {
    id: 'npc_courier',
    name: 'Tariq Bhai',
    role: 'Dispatcher · Shahrah-e-Faisal',
    district: 'shahrah',
    x: 74,
    z: -12,
    heading: -Math.PI * 0.5,
    shirtColor: '#c84b31',
    lines: [
      'Shahrah-e-Faisal is wide open right now! Good stretch to test a Corolla or Yamaha YBR.',
      'Try our expressway checkpoint challenge for a quick Rs. 5,000 bonus.',
    ],
    missionId: 'challenge_shahrah_sprint',
  },
  {
    id: 'npc_dock',
    name: 'Captain Javed',
    role: 'Harbor Master · Karachi Port',
    district: 'port',
    x: -108,
    z: 70,
    heading: Math.PI * 0.5,
    shirtColor: '#1b5e4b',
    lines: [
      'Fresh shipments just landed at Karachi Port. Run them cleanly up to Mazar-e-Quaid.',
    ],
    missionId: 'delivery_port_cargo',
  },
];

export const CASH_PICKUPS: Array<{ id: string; x: number; z: number; amount: number }> = [
  { id: 'pk_1', x: 32, z: -28, amount: 750 },
  { id: 'pk_2', x: -28, z: -28, amount: 750 },
  { id: 'pk_3', x: -88, z: -12, amount: 1000 },
  { id: 'pk_4', x: 96, z: -96, amount: 1500 },
  { id: 'pk_5', x: 128, z: 28, amount: 1250 },
  { id: 'pk_6', x: 0, z: 120, amount: 1000 },
  { id: 'pk_7', x: 88, z: 122, amount: 1200 },
  { id: 'pk_8', x: -92, z: 96, amount: 1500 },
  { id: 'pk_9', x: -120, z: -96, amount: 1000 },
  { id: 'pk_10', x: 32, z: 84, amount: 900 },
];

// Landmarks shown on radar/minimap
export const MAP_LANDMARKS: Array<{ x: number; z: number; label: string }> = [
  { x: 28, z: -28, label: 'EMPRESS MKT' },
  { x: 106, z: -106, label: 'MAZAR-E-QUAID' },
  { x: -88, z: 0, label: 'BURNS RD' },
  { x: -140, z: 92, label: 'PORT' },
  { x: 42, z: 132, label: 'SEA VIEW' },
  { x: 96, z: 14, label: 'SHAHRAH' },
];

export function isOnRoad(x: number, z: number, margin = 0): boolean {
  for (const rx of NS_ROADS) {
    if (Math.abs(x - rx) <= ROAD_HALF + margin) return true;
  }
  for (const rz of EW_ROADS) {
    if (Math.abs(z - rz) <= ROAD_HALF + margin) return true;
  }
  return false;
}

export function getTrafficLoopWaypoints(): Vec2[][] {
  // Rectangular loops staying on road centers for lively two-way Karachi traffic
  return [
    // Inner Saddar ring clockwise
    [
      { x: 0, z: -56 },
      { x: 64, z: -56 },
      { x: 64, z: 56 },
      { x: 0, z: 56 },
    ],
    // Inner Saddar counter-clockwise
    [
      { x: -56, z: 56 },
      { x: 0, z: 56 },
      { x: 0, z: -56 },
      { x: -56, z: -56 },
    ],
    // Wide Karachi grand loop (Burns Rd -> Lyari -> Mazar -> Shahrah -> Clifton)
    [
      { x: -56, z: 112 },
      { x: 128, z: 112 },
      { x: 128, z: -56 },
      { x: -120, z: -56 },
      { x: -120, z: 112 },
    ],
    // East expressway loop
    [
      { x: 64, z: -120 },
      { x: 128, z: -120 },
      { x: 128, z: 112 },
      { x: 64, z: 112 },
    ],
    // West Burns / Port loop
    [
      { x: -120, z: -120 },
      { x: -56, z: -120 },
      { x: -56, z: 112 },
      { x: -120, z: 112 },
    ],
  ];
}
