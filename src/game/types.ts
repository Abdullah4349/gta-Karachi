export type GameMode = 'title' | 'playing' | 'paused';

export type DistrictId =
  | 'saddar'
  | 'mazar'
  | 'shahrah'
  | 'burns_road'
  | 'lyari'
  | 'clifton'
  | 'port';

export type VehicleId =
  | 'mehran'
  | 'alto'
  | 'corolla'
  | 'civic'
  | 'cd70'
  | 'yamaha'
  | 'bus'
  | 'qingqi';

export type WeatherMode = 'clear' | 'haze' | 'rain';
export type TimePreset = 'morning' | 'noon' | 'golden' | 'night';
export type GraphicsQuality = 'low' | 'medium' | 'ultra';
export type CameraPreset = 'chase' | 'wide' | 'close';
export type MobileSteerMode = 'buttons' | 'joystick';

export type MissionCategory = 'story' | 'delivery' | 'challenge';

export interface Vec2 {
  x: number;
  z: number;
}

export interface DistrictDef {
  id: DistrictId;
  name: string;
  urdu: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number; heading: number };
  description: string;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  urdu: string;
  category: 'car' | 'bike' | 'bus' | 'rickshaw';
  price: number;
  maxSpeed: number; // m/s (~25-36 = 90-130 km/h arcade feel)
  acceleration: number; // m/s^2
  braking: number; // m/s^2
  turnRate: number; // rad/s
  grip: number; // lateral traction
  length: number; // meters
  width: number; // meters
  height: number; // meters
  seatY: number;
  defaultColor: string;
  colors: string[];
  engineType: 'car' | 'bike' | 'bus' | 'rickshaw';
  description: string;
}

export interface MissionCheckpoint {
  x: number;
  z: number;
  label: string;
  radius?: number;
}

export interface MissionDef {
  id: string;
  title: string;
  category: MissionCategory;
  district: DistrictId;
  reward: number;
  timeLimit?: number; // seconds
  recommendedVehicle?: VehicleId;
  description: string;
  checkpoints: MissionCheckpoint[];
}

export interface NpcContactDef {
  id: string;
  name: string;
  role: string;
  district: DistrictId;
  x: number;
  z: number;
  heading: number;
  shirtColor: string;
  lines: string[];
  missionId?: string;
}

export interface CityCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  isSolid: boolean;
  tag?: string;
}

export interface SaveData {
  money: number;
  unlockedVehicles: VehicleId[];
  selectedVehicle: VehicleId;
  vehicleColors: Partial<Record<VehicleId, string>>;
  completedMissions: string[];
  bestTimes: Record<string, number>;
  pickupsCollected: string[];
  muted: boolean;
  autoCycle: boolean;
  timePreset: TimePreset;
  weather: WeatherMode;
  graphicsQuality: GraphicsQuality;
  mobileSteerMode: MobileSteerMode;
  mouseSensitivity: number;
  invertMouseY: boolean;
}

export interface AssetManifestEntry {
  id: string;
  category: 'vehicles' | 'characters' | 'buildings' | 'landmarks' | 'street-props' | 'vegetation' | 'textures' | 'hdr';
  label: string;
  priority: number;
  path: string;
  status: 'missing' | 'ready' | 'loaded' | 'error';
  available: boolean;
  targetTriangles: number;
  source: string;
  license: string;
  nodeContract: string[];
  errorMessage?: string;
}

export interface AssetStatusSnapshot {
  progress: number;
  ready: boolean;
  loadedCount: number;
  missingCount: number;
  totalCount: number;
  entries: AssetManifestEntry[];
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'vehicle' | 'mission' | 'pickup' | 'npc' | 'landmark';
  color?: string;
  label?: string;
}

export interface HudSnapshot {
  mode: GameMode;
  money: number;
  district: DistrictId;
  districtName: string;
  districtUrdu: string;
  speedKmh: number;
  inVehicle: boolean;
  vehicleId: VehicleId | null;
  vehicleName: string;
  vehicleColor: string;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  timeOfDay: number; // 0..24 hours
  timePreset: TimePreset;
  autoCycle: boolean;
  weather: WeatherMode;
  graphicsQuality: GraphicsQuality;
  cameraPreset: CameraPreset;
  mobileSteerMode: MobileSteerMode;
  mouseSensitivity: number;
  invertMouseY: boolean;
  pointerLocked: boolean;
  assetsLoaded: number;
  assetsMissing: number;
  assetsTotal: number;
  muted: boolean;
  contextPrompt: string | null;
  contextAction: 'enter' | 'talk' | null;
  activeMission: {
    id: string;
    title: string;
    category: MissionCategory;
    checkpointIndex: number;
    totalCheckpoints: number;
    checkpointLabel: string;
    distanceM: number;
    timeRemaining: number | null;
    reward: number;
  } | null;
  dialogue: {
    name: string;
    role: string;
    text: string;
    missionId?: string;
  } | null;
  toast: {
    text: string;
    subtext?: string;
    tone: 'gold' | 'green' | 'info' | 'warn';
  } | null;
  completedCount: number;
  totalMissions: number;
  minimapEntities: MinimapEntity[];
  checkpointWorld: { x: number; z: number } | null;
  fpsHint: 'ok';
}

export interface VirtualInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  handbrake: boolean;
  sprint: boolean;
  jump: boolean;
  horn: boolean;
}
