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
  | 'qingqi'
  | 'boat';

export type WeatherMode = 'clear' | 'haze' | 'rain';
export type TimePreset = 'morning' | 'noon' | 'golden' | 'night';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsScalabilitySettings {
  shadows: 'off' | 'low' | 'medium' | 'high';
  viewDistance: 'near' | 'medium' | 'far' | 'ultra';
  antiAliasing: boolean;
  postProcessing: boolean;
  effects: 'low' | 'medium' | 'high';
  resolutionScale: number;
  targetFps: 30 | 45 | 60 | 0;
}
export type CameraPreset = 'chase' | 'wide' | 'close' | 'hood';
export type MobileSteerMode = 'buttons' | 'joystick';
export type SurfaceType = 'asphalt' | 'sand' | 'offroad';
export type HeadlightMode = 'auto' | 'on' | 'off';
export type RadioStationId = 'off' | 'synthwave' | 'qawwali' | 'retro_fm' | 'lofi';
export type LifeState = 'alive' | 'wasted' | 'busted';
export type WeaponId = 'unarmed' | 'pistol';
export type NpcAiState =
  | 'idle'
  | 'walking'
  | 'talking'
  | 'observing'
  | 'waiting'
  | 'interacting'
  | 'scared'
  | 'reporting'
  | 'fleeing'
  | 'fighting'
  | 'defending'
  | 'stunned'
  | 'knockdown'
  | 'recovering';
export type NpcPersonality = 'calm' | 'timid' | 'tough' | 'vendor' | 'police';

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
  category: 'car' | 'bike' | 'bus' | 'rickshaw' | 'boat';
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
  engineType: 'car' | 'bike' | 'bus' | 'rickshaw' | 'boat';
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
  // Optional exact Oriented Bounding Box (OBB) for rotated buildings along diagonal OSM roads
  cx?: number;
  cz?: number;
  halfW?: number;
  halfD?: number;
  rotationY?: number;
  // Optional cylindrical radius for circular roundabout islands
  radius?: number;
}

export interface SaveData {
  version?: number;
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
  graphicsSettings?: GraphicsScalabilitySettings;
  mobileSteerMode: MobileSteerMode;
  mouseSensitivity: number;
  invertMouseY: boolean;
  stuntJumpsDone: string[];
  speedTrapRecords: Record<string, number>;
  highestWantedSurvived: number;
  faresCompleted: number;
  radioStation: RadioStationId;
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
  kind: 'vehicle' | 'mission' | 'pickup' | 'npc' | 'landmark' | 'police' | 'spray' | 'stunt' | 'fare' | 'speedtrap' | 'player';
  color?: string;
  label?: string;
  heading?: number;
  coneDist?: number;
  coneHalfFov?: number;
}

export interface MinimapRoad {
  highway: 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'residential' | 'service';
  width: number;
  points: Vec2[];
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
  graphicsSettings: GraphicsScalabilitySettings;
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
  contextAction: 'enter' | 'talk' | 'chai' | null;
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
  minimapRoads: MinimapRoad[];
  checkpointWorld: { x: number; z: number } | null;
  fpsHint: 'ok';
  fps: number;
  frameMs: number;
  memoryMb: number;
  lat: number;
  lng: number;
  neighborhoodName: string;
  neighborhoodUrdu: string;
  rushLabel: string;
  shopsOpenRatio: number;
  trafficCount: number;
  pedestrianCount: number;
  physicsReady: boolean;
  physicsBodies: number;
  physicsColliders: number;
  sectorKey: string;
  nearSectors: number;
  midSectors: number;
  farSectors: number;
  unloadedSectors: number;
  importedBuildings: number;
  importedRoads: number;
  osmState: 'baseline' | 'fetching' | 'live' | 'cached' | 'rate_limited' | 'offline';
  osmCachedTiles: number;
  osmLiveRoads: number;
  osmLiveBuildings: number;
  osmBaselineRoads: number;
  osmLastError: string | null;
  surfaceType: SurfaceType;
  headlightMode: HeadlightMode;
  boosting: boolean;
  health: number;
  armor: number;
  stamina: number;
  lifeState: LifeState;
  lifeHospitalName: string;
  wantedStars: number;
  wantedEvading: boolean;
  wantedCooldownPct: number;
  wantedSearch?: {
    x: number;
    z: number;
    radius: number;
    suspectUnknown: boolean;
    dispatching: boolean;
    apbLabel: string | null;
  } | null;
  radioStation: RadioStationId;
  radioStationLabel: string;
  canToggleFare: boolean;
  activeFare: {
    stage: 'pickup' | 'dropoff';
    label: string;
    distanceM: number;
    reward: number;
  } | null;
  stuntJumpsDone: number;
  stuntJumpsTotal: number;
  faresCompleted: number;
  actionBanner: {
    title: string;
    subtitle: string;
    tone: 'gold' | 'green' | 'red' | 'cyan';
  } | null;
  weaponId: WeaponId;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  isReloading: boolean;
  isAiming: boolean;
  isBlocking: boolean;
  hitMarker: number;
  targetHpPct: number | null;
  targetName: string | null;
  vehicleTelemetry: {
    gearLabel: string;
    rpm: number;
    redlineRpm: number;
    absActive: boolean;
    tcActive: boolean;
    handbrakeActive: boolean;
    driftAngleDeg: number;
    rollDeg: number;
    pitchDeg: number;
    wheelCompressions: number[];
    damage: number;
    isFlipped: boolean;
    lastImpactImpulse: number;
  } | null;
  mpOnlineCount?: number;
  contextLost?: boolean;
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
  boost?: boolean;
  attack?: boolean;
  aim?: boolean;
  throttleAmount?: number;
  brakeAmount?: number;
}
