import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { AssetPipeline } from './assetPipeline';
import { KarachiAudio, LyriaTrackMeta, RADIO_STATION_LABELS, RADIO_STATION_ORDER } from './audio';
import { KarachiMultiplayerClient, MpClientSnapshot } from './multiplayer';
import {
  CASH_PICKUPS,
  DISTRICTS,
  getDistrictAt,
  HOSPITAL_RESPAWNS,
  MAP_LANDMARKS,
  NPC_CONTACTS,
  SPEED_TRAPS,
  STUNT_JUMPS,
  THANA_RESPAWNS,
  WORLD_LIMIT,
} from './cityConfig';
import { OsmKarachiStore, OsmRoadEdge } from './osmRoadData';
import { applyLeftHandOffset, getAllowedDirs, getLeftHandLaneOffset } from './roadGraph';
import { buildOsmKarachiEnvironment, BuiltCity } from './osmWorldEnv';
import { CharacterHandle, createCharacter } from './characterFactory';
import { evaluateCityLife, DriverPersonality, getDriverSpeedMult } from './cityLife';
import {
  findNearestNeighborhood,
  getCoastlineZ,
  importKarachiGeoJson,
  isPointInCoastalWater,
  localToWgs84,
  WORLD_GEO_SCALE,
} from './geoCoords';
import {
  ALL_KARACHI_BRIDGES,
  sampleFlyoverSurfaceY,
  worldToFlyoverLocal,
} from './karachiStructures';
import { MISSIONS } from './missions';
import { KarachiPhysicsWorld, VehicleTelemetry } from './physicsWorld';
import {
  canObserverSpotPlayer,
  computePolicePursuitTarget,
  describeVehicleApb,
  getNearestPoliceStation,
  getPoliceTierConfig,
  hasLineOfSight,
  KARACHI_POLICE_RADIO_CALLS,
  shouldOfficersDismount,
} from './policeAi';
import { createKarachiSky, SkySystem } from './skySystem';
import { clearSave, loadSave, persistSave } from './storage';
import { buildProceduralTextures, ProceduralTexturePack } from './textures';
import { getPresetScalability, sanitizeScalabilitySettings } from './graphicsConfig';
import {
  AssetStatusSnapshot,
  CameraPreset,
  CityCollider,
  DistrictId,
  GameMode,
  GraphicsQuality,
  GraphicsScalabilitySettings,
  HeadlightMode,
  HudSnapshot,
  LifeState,
  MinimapEntity,
  MinimapRoad,
  MissionDef,
  MobileSteerMode,
  NpcAiState,
  NpcContactDef,
  NpcPersonality,
  RadioStationId,
  SaveData,
  SurfaceType,
  TimePreset,
  Vec2,
  VehicleId,
  VirtualInputState,
  WeaponId,
  WeatherMode,
} from './types';
import { pickAmbientStreetLine, pickPedestrianLine, voiceRoleForNpc } from './npcDialogue';
import { computeAvoidanceTurn, resolveCapsuleSeparation, resolvePointAgainstVehicleOBB } from './sandboxCollision';
import { VEHICLE_SPECS } from './vehicleData';
import { attachPoliceLightbar, createVehicleModel, PoliceLightbarHandle, PoliceUnitClass, VehicleModelHandle } from './vehicleFactory';
import { WeaponSystem } from './weaponSystem';
import { WorldStreamer } from './worldStreamer';

interface ParkedVehicle {
  id: string;
  type: VehicleId;
  x: number;
  z: number;
  heading: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  color: string;
  handle: VehicleModelHandle;
  isPlayerOwned?: boolean;
  isCurbSpawn?: boolean;
}

interface TrafficCar {
  id: string;
  type: VehicleId;
  handle: VehicleModelHandle;
  road: OsmRoadEdge;
  ptIndex: number;
  dir: 1 | -1;
  x: number;
  z: number;
  heading: number;
  speed: number;
  targetSpeed: number;
  wheelSpin: number;
  laneOffset: number;
  personality: DriverPersonality;
  stunTimer: number;
  color: string;
}

type PedState = NpcAiState;

interface Pedestrian {
  id: string;
  name: string;
  role: string;
  handle: CharacterHandle;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  heading: number;
  speed: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  targetX: number;
  targetZ: number;
  state: PedState;
  personality: NpcPersonality;
  mood: 'normal' | 'scared' | 'angry';
  hp: number;
  maxHp: number;
  stateTimer: number;
  hitTimer: number;
  attackCooldown: number;
  reportedCrime: boolean;
  pendingHeat?: number;
  fleeDirX: number;
  fleeDirZ: number;
  knockVx: number;
  knockVz: number;
  droppedCash: boolean;
}

interface PoliceOfficerUnit {
  handle: CharacterHandle;
  x: number;
  z: number;
  heading: number;
  hp: number;
  maxHp: number;
  dismountState: 'in_car' | 'dismounting' | 'tactical_cover' | 'firing' | 'remounting';
  role: 'driver' | 'passenger';
  attackCooldown: number;
  shoutTimer: number;
}

interface PoliceUnit {
  id: string;
  handle: VehicleModelHandle;
  lightbar: PoliceLightbarHandle;
  unitClass: PoliceUnitClass;
  vehicleType: VehicleId;
  x: number;
  z: number;
  heading: number;
  speed: number;
  wheelSpin: number;
  active: boolean;
  ramCooldown: number;
  hp: number;
  maxHp: number;
  disabledTimer: number;
  stuckTimer: number;
  lastX: number;
  lastZ: number;
  reverseTimer: number;
  isRoadblock?: boolean;
  navWaypoints: Array<{ x: number; z: number }>;
  navWaypointIndex: number;
  navTimer: number;
  officers: PoliceOfficerUnit[];
  tacticalRole: 'box_lead' | 'pit_left' | 'pit_right' | 'flank' | 'search' | 'intercept';
  radioCooldown: number;
}

interface StuntRampEntity {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number;
  reward: number;
  mesh: THREE.Group;
}

interface SpeedTrapEntity {
  id: string;
  name: string;
  x: number;
  z: number;
  targetKmh: number;
  reward: number;
  cooldown: number;
  flashMat: THREE.MeshBasicMaterial;
  mesh: THREE.Group;
}

interface ActiveFare {
  stage: 'pickup' | 'dropoff';
  x: number;
  z: number;
  label: string;
  reward: number;
  marker: THREE.Group;
}

interface NpcEntity {
  id: string;
  def: NpcContactDef;
  handle: CharacterHandle;
  marker: THREE.Mesh;
  x: number;
  z: number;
  heading: number;
  hp: number;
  maxHp: number;
  state: NpcAiState;
  mood: 'normal' | 'scared' | 'angry';
  stateTimer: number;
  hitTimer: number;
  attackCooldown: number;
  knockVx: number;
  knockVz: number;
}

interface PickupEntity {
  id: string;
  x: number;
  z: number;
  amount: number;
  mesh: THREE.Group;
  collected: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _skyColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _envTmp = new THREE.Color();

const TIME_PRESET_HOURS: Record<TimePreset, number> = {
  morning: 7.4,
  noon: 12.6,
  golden: 17.5,
  night: 21.6,
};

function isSoftwareGlContext(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createWebGLRenderer(): THREE.WebGLRenderer {
  const attempts: THREE.WebGLRendererParameters[] = [
    { antialias: true, powerPreference: 'high-performance' },
    { antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
    { antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false },
  ];
  let lastError: unknown;
  for (const opts of attempts) {
    try {
      return new THREE.WebGLRenderer(opts);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to create WebGL rendering context.');
}

export class GtaKarachiEngine {
  private container: HTMLElement;
  private onHud: (snap: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;
  private textures: ProceduralTexturePack;
  private city: BuiltCity;
  private sky: SkySystem;
  private assets: AssetPipeline;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private hasExternalHdr = false;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private audio = new KarachiAudio();
  private physics = new KarachiPhysicsWorld();
  private osmStore = new OsmKarachiStore();
  private streamer: WorldStreamer;
  private lastVehicleTelemetry: VehicleTelemetry | null = null;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private measuredFps = 60;
  private measuredFrameMs = 16.6;
  private dynamicPropMeshes: THREE.Mesh[] = [];
  private skidMarks: THREE.Mesh[] = [];
  private skidAsphaltMat: THREE.MeshBasicMaterial | null = null;
  private skidSandMat: THREE.MeshBasicMaterial | null = null;
  private skidIndex = 0;
  private skidTimer = 0;
  private smokeTimer = 0;
  private propRecycleTimer = 0;
  private lastGear = 1;
  private repairBays: Array<{ name: string; x: number; z: number; group: THREE.Group }> = [];
  private repairCooldown = 0;

  private save: SaveData;
  private mode: GameMode = 'title';
  private timeOfDay = TIME_PRESET_HOURS.golden;
  private autoCycle = true;
  private weather: WeatherMode = 'clear';
  private graphicsQuality: GraphicsQuality = 'medium';
  private graphicsSettings: GraphicsScalabilitySettings = getPresetScalability('medium');
  private cameraPreset: CameraPreset = 'chase';
  private headlightMode: HeadlightMode = 'auto';
  private surfaceType: SurfaceType = 'asphalt';
  private boosting = false;
  private mobileSteerMode: MobileSteerMode = 'buttons';
  private mouseSensitivity = 1.0;
  private invertMouseY = false;
  private pointerLocked = false;
  private _sunDir = new THREE.Vector3(0.4, 0.4, 0.4);

  // Player state
  private player: CharacterHandle;
  private px = 0;
  private py = 0;
  private pz = 10;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = Math.PI; // Facing Empress Market along Preedy St / Saddar
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private activeVehicle: ParkedVehicle | null = null;
  private vehicles: ParkedVehicle[] = [];
  private traffic: TrafficCar[] = [];
  private peds: Pedestrian[] = [];
  private npcs: NpcEntity[] = [];
  private police: PoliceUnit[] = [];
  private stuntRamps: StuntRampEntity[] = [];
  private speedTraps: SpeedTrapEntity[] = [];
  private activeFare: ActiveFare | null = null;
  private pickups: PickupEntity[] = [];
  private particles: Particle[] = [];

  // GTA Vitals, Wanted Heat & Radio state
  private health = 100;
  private armor = 50;
  private stamina = 100;
  private lifeState: LifeState = 'alive';
  private lifeTimer = 0;
  private lifeHospitalName = '';
  private wantedStars = 0;
  private wantedHeat = 0;
  private wantedEvadeTimer = 0;
  private wantedEvading = false;
  private bustAccum = 0;
  private maxPoliceAtStar = 4;
  private policeLastKnownX = 0;
  private policeLastKnownZ = 0;
  private policeSearchRadius = 62;
  private policeDispatchTimer = 0;
  private policeHotVehicleId: string | null = null;
  private policeHotVehicleLabel: string | null = null;
  private policeSuspectUnknown = false;
  private policeCommotionTimer = 0;
  private policeHadVisual = false;
  private radioStation: RadioStationId = 'synthwave';
  private actionBanner: HudSnapshot['actionBanner'] = null;
  private actionBannerTimer = 0;
  private airTimer = 0;
  private airStartX = 0;
  private airStartZ = 0;
  private activeStuntId: string | null = null;
  private hijackCounter = 0;
  private curbRecycleTimer = 0;
  private chaiCooldowns = new Map<string, number>();
  private bikeLean = 0;
  private carPitch = 0;
  private carRoll = 0;
  private prevCarSpeed = 0;
  private ambientTalkTimer = 14;
  private mp = new KarachiMultiplayerClient();
  private mpHornActive = false;
  private waterWarnCooldown = 0;
  private lastSafeLandX = 0;
  private lastSafeLandY = 0;
  private lastSafeLandZ = 0;
  private lastSafeLandHeading = 0;
  private remoteAvatars = new Map<
    string,
    {
      group: THREE.Group;
      char: CharacterHandle;
      carHandle: VehicleModelHandle | null;
      carType: string | null;
      carColor: string;
      nameSprite: THREE.Sprite;
      lastName: string;
      rx: number;
      ry: number;
      rz: number;
      rHeading: number;
    }
  >();
  private roadblockActive = false;
  private spikestrip: { x: number; z: number; heading: number; active: boolean; mesh: THREE.Group } | null = null;
  private pausedByHidden = false;
  private contextLost = false;
  private envUpdateTimer = 0;
  private minimapCacheKey = '';
  private cachedMinimapRoads: MinimapRoad[] = [];

  // Rain system
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;

  // Mission state
  private activeMission: MissionDef | null = null;
  private checkpointIdx = 0;
  private missionTimeLeft: number | null = null;
  private missionElapsed = 0;
  private beaconGroup: THREE.Group;

  // Dialogue & toast
  private activeDialogue: HudSnapshot['dialogue'] = null;
  private toast: HudSnapshot['toast'] = null;
  private toastTimer = 0;

  // Camera
  private camYaw = 0; // offset from player/vehicle forward
  private camPitch = 0.28;
  private camYawVel = 0;
  private camPitchVel = 0;
  private camDist = 8.5;
  private zoomOffset = 0;
  private targetZoomOffset = 0;
  private camIdleTimer = 0;
  private currentCamPos = new THREE.Vector3(0, 8, 36);
  private currentCamLook = new THREE.Vector3(0, 2, 18);
  private cameraShake = 0;
  private hitstopTimer = 0;
  private isDraggingCam = false;
  private activeCamPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Combat & Weapon system
  private weapons = new WeaponSystem();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private lastVirtualAttack = false;
  private pointerJustLocked = false;
  private pointerLockFailed = false;
  private proxySyncTimer = 0;

  // Input state
  private keys = new Set<string>();
  private virtualInput: VirtualInputState = {
    moveX: 0,
    moveY: 0,
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    handbrake: false,
    sprint: false,
    jump: false,
    horn: false,
    boost: false,
    attack: false,
    aim: false,
    throttleAmount: 0,
    brakeAmount: 0,
  };

  // Loop & timing
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private signalTimer = 0;
  private disposed = false;

  // Signal phase: 0=NS Green, 1=NS Amber, 2=EW Green, 3=EW Amber
  private signalPhase = 0;

  // Headlight glow spot that follows player's vehicle at night
  private playerHeadlightSpot: THREE.SpotLight;
  private headlightTarget: THREE.Object3D;

  constructor(container: HTMLElement, onHud: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHud = onHud;
    this.save = loadSave();
    this.autoCycle = this.save.autoCycle;
    this.weather = this.save.weather;
    this.graphicsQuality = this.save.graphicsQuality ?? 'medium';
    this.graphicsSettings = sanitizeScalabilitySettings(this.save.graphicsSettings, this.graphicsQuality);
    this.mobileSteerMode = this.save.mobileSteerMode ?? 'buttons';
    this.mouseSensitivity = this.save.mouseSensitivity ?? 1.0;
    this.invertMouseY = Boolean(this.save.invertMouseY);
    this.timeOfDay = TIME_PRESET_HOURS[this.save.timePreset] ?? TIME_PRESET_HOURS.golden;
    this.audio.setMuted(this.save.muted);

    this.renderer = createWebGLRenderer();
    this.isSoftwareGl = isSoftwareGlContext(this.renderer.getContext());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const initW = Math.max(1, container.clientWidth || window.innerWidth || 1);
    const initH = Math.max(1, container.clientHeight || window.innerHeight || 1);
    this.renderer.setSize(initW, initH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.outline = 'none';
    this.renderer.domElement.tabIndex = -1;
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc8b296);
    this.scene.fog = new THREE.FogExp2(0xc8b296, 0.0038);

    // Bake realistic outdoor Karachi sky + sandstone ground bounce into PMREM IBL
    this.bakeOutdoorEnvironment(0x3a6e9e, 0xd8b288, 0x705d47, 0xffe4b8);

    // Initialize GLTF / DRACO / KTX2 / HDR Asset Pipeline
    this.assets = new AssetPipeline(this.renderer, () => {
      if (!this.disposed) this.emitHud();
    });
    void this.loadAvailableExternalAssets();

    // Camera
    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.4, 520);

    // 3-point warm/cool outdoor Karachi lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xffe1bd, 0x6c5b4a, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdca0, 2.2);
    this.sunLight.position.set(60, 80, 40);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 240;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0x7fb4e8, 0.5);
    this.fillLight.position.set(-50, 35, -45);
    this.scene.add(this.fillLight);

    // Vehicle headlight beam for night driving
    this.playerHeadlightSpot = new THREE.SpotLight(0xfff0c8, 0, 52, Math.PI / 5.5, 0.5, 1.3);
    this.headlightTarget = new THREE.Object3D();
    this.scene.add(this.playerHeadlightSpot, this.headlightTarget);
    this.playerHeadlightSpot.target = this.headlightTarget;

    // Procedural atmospheric Karachi sky dome
    this.sky = createKarachiSky();
    this.scene.add(this.sky.mesh);

    // Build textures & real OpenStreetMap Karachi environment
    this.textures = buildProceduralTextures(this.renderer);
    this.city = buildOsmKarachiEnvironment(this.textures);
    this.scene.add(this.city.root);

    // Initialize World Partition 500x500m OSM sector streamer across Greater Karachi
    this.streamer = new WorldStreamer(
      this.textures,
      this.osmStore,
      (bucketKey, colliders) => this.physics.syncStaticColliders(bucketKey, colliders),
      (bucketKey) => this.physics.removeStaticColliders(bucketKey)
    );
    this.scene.add(this.streamer.root);
    this.streamer.update(this.px, this.pz, false);

    // Player character
    this.player = createCharacter({
      shirtColor: '#1b6b58',
      pantsColor: '#e8e2d5',
      skinIndex: 0,
      hasCap: false,
      shadowTex: this.textures.contactShadow,
    });
    this.player.group.position.set(this.px, this.py, this.pz);
    this.player.group.rotation.y = this.pHeading;
    this.scene.add(this.player.group);
    this.weapons.initVfx(this.scene);

    // Spawn iconic Karachi vehicles, dense traffic, curb-parked stealable pool, police, stunt ramps & speed traps
    this.radioStation = this.save.radioStation;
    this.audio.setRadioStation(this.radioStation);
    this.audio.setVoiceErrorCallback((msg) => {
      if (!this.disposed) this.showToast('Voice Audio', msg, 'warn', 3.4);
    });
    this.mp.onRemoteHorn((evt) => {
      const dist = Math.hypot(evt.x - this.px, evt.z - this.pz);
      if (dist < 140) {
        this.audio.playDistantHorn(evt.vehicleType === 'bus' ? 0.65 : evt.vehicleType === 'cd70' ? 1.35 : 1.0);
      }
    });
    this.spawnInitialVehicles();
    this.spawnCurbParkedPool();
    this.spawnTraffic();
    this.spawnPedestrians();
    this.spawnPolicePool();
    this.spawnNpcs();
    this.spawnPickups();
    this.spawnStuntRamps();
    this.spawnSpeedTraps();
    this.spawnKnockableProps();
    this.initParticlePool();
    this.initSkidMarkPool();
    this.initRepairBays();
    this.initRainSystem();

    // Initialize Rapier 3D fixed-timestep physics asynchronously (non-blocking)
    void this.initPhysicsWorld();

    // Glowing Mission Checkpoint Beacon
    this.beaconGroup = new THREE.Group();
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 28, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf5b31a,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    pillar.position.y = 14;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.24, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xf5a623, emissiveIntensity: 1.4 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.55;
    this.beaconGroup.add(pillar, ring);
    this.beaconGroup.visible = false;
    this.scene.add(this.beaconGroup);

    this.streamer.setLowQuality(this.graphicsQuality === 'low');
    this.applyGraphicsQuality(this.graphicsQuality, false);
    this.applyEnvironment();
    this.updateSignals(0);

    // Pre-compile shaders on real GPUs to prevent first-frame hitch
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();

    this.lastTime = performance.now();
    this.startLoop();
  }

  private spawnInitialVehicles(): void {
    // Snap iconic vehicles right beside real OpenStreetMap Karachi streets near spawn
    const rawSpots: Array<{ id: VehicleId; dx: number; dz: number; color?: string; owned?: boolean }> = [
      { id: 'mehran', dx: -4, dz: 2, color: this.save.vehicleColors.mehran, owned: true },
      { id: 'qingqi', dx: 6, dz: -2 },
      { id: 'cd70', dx: -14, dz: 10 },
      { id: 'bus', dx: 26, dz: -18 },
      { id: 'corolla', dx: -68, dz: 48 },
      { id: 'civic', dx: 110, dz: 85 },
      { id: 'alto', dx: -120, dz: -22 },
      { id: 'yamaha', dx: 40, dz: -90 },
    ];
    const spots = rawSpots.map((s) => {
      const snap = this.osmStore.findNearestRoadPoint(this.px + s.dx, this.pz + s.dz);
      // Park neatly on the left shoulder of the real road edge
      const side = 3.2;
      return {
        id: s.id,
        x: snap.x - Math.cos(snap.heading) * side,
        z: snap.z + Math.sin(snap.heading) * side,
        heading: snap.heading,
        color: s.color,
        owned: s.owned,
      };
    });

    spots.forEach((s, i) => {
      const spec = VEHICLE_SPECS[s.id];
      const color = s.color ?? spec.defaultColor;
      const handle = createVehicleModel(s.id, this.textures, color);
      handle.group.position.set(s.x, 0, s.z);
      handle.group.rotation.y = s.heading;
      this.scene.add(handle.group);
      this.vehicles.push({
        id: `parked_${i}_${s.id}`,
        type: s.id,
        x: s.x,
        z: s.z,
        heading: s.heading,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        color,
        handle,
        isPlayerOwned: s.owned,
      });
    });

    // Spawn 4 drivable Harbour Speedboats floating cleanly on water at iconic Karachi jetties
    const boatSpots: Array<{ id: string; x: number; z: number; heading: number; color: string }> = [
      { id: 'boat_basin', x: -215, z: 955, heading: Math.PI * 0.2, color: '#f1f5f9' },
      { id: 'boat_clifton', x: 200, z: getCoastlineZ(200) + 28, heading: Math.PI * 0.5, color: '#0284c7' },
      { id: 'boat_keamari', x: -1000, z: 750, heading: -Math.PI * 0.35, color: '#dc2626' },
      { id: 'boat_gizri', x: 1020, z: 1450, heading: Math.PI, color: '#0f766e' },
    ];
    boatSpots.forEach((b) => {
      const handle = createVehicleModel('boat', this.textures, b.color);
      handle.group.position.set(b.x, 0.08, b.z);
      handle.group.rotation.y = b.heading;
      this.scene.add(handle.group);
      this.vehicles.push({
        id: b.id,
        type: 'boat',
        x: b.x,
        z: b.z,
        heading: b.heading,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        color: b.color,
        handle,
      });
    });
  }

  private getDensityBudgets(q: GraphicsQuality) {
    if (q === 'low') return { traffic: 20, parked: 12, peds: 28, police: 2, worldScale: 0.55 };
    if (q === 'ultra') return { traffic: 50, parked: 34, peds: 86, police: 6, worldScale: 1.4 };
    return { traffic: 34, parked: 22, peds: 56, police: 4, worldScale: 1.0 };
  }

  private spawnCurbParkedPool(): void {
    const budget = this.getDensityBudgets(this.graphicsQuality).parked;
    const edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 440);
    if (edges.length === 0) return;
    const poolTypes: VehicleId[] = ['mehran', 'alto', 'corolla', 'civic', 'cd70', 'qingqi', 'yamaha'];
    const palette = ['#f3f1ea', '#c7ccd1', '#2c5b8c', '#9e2a2b', '#1b5e4b', '#e8a81c', '#2b3038', '#d97706'];
    for (let i = 0; i < budget; i++) {
      const road = edges[(i * 3) % edges.length];
      const seg = Math.floor(Math.random() * Math.max(1, road.points.length - 1));
      const a = road.points[seg];
      const b = road.points[Math.min(road.points.length - 1, seg + 1)];
      const h = Math.atan2(b.x - a.x, b.z - a.z);
      const frac = 0.2 + Math.random() * 0.6;
      const side = (road.width * 0.5 - 1.35) * (i % 2 === 0 ? 1 : -1);
      const px = THREE.MathUtils.lerp(a.x, b.x, frac) + Math.cos(h) * side;
      const pz = THREE.MathUtils.lerp(a.z, b.z, frac) - Math.sin(h) * side;
      if (Math.hypot(px - this.px, pz - this.pz) < 18) continue;
      if (isPointInCoastalWater(px, pz, 6)) continue;
      if (this.resolveCircleColliders(px, pz, 1.9).hit) continue;
      if (this.vehicles.some((v) => Math.hypot(v.x - px, v.z - pz) < 5.2)) continue;
      const type = poolTypes[i % poolTypes.length];
      const color = type === 'qingqi' ? '#f5b31a' : palette[i % palette.length];
      const handle = createVehicleModel(type, this.textures, color);
      handle.setDriverVisible?.(false);
      handle.group.position.set(px, 0, pz);
      handle.group.rotation.y = h + (i % 2 === 0 ? 0 : Math.PI);
      this.scene.add(handle.group);
      this.vehicles.push({
        id: `curb_${i}`,
        type,
        x: px,
        z: pz,
        heading: h + (i % 2 === 0 ? 0 : Math.PI),
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        color,
        handle,
        isCurbSpawn: true,
      });
    }
  }

  private ensureSpikestripMesh(): THREE.Group {
    if (this.spikestrip?.mesh) return this.spikestrip.mesh;
    const g = new THREE.Group();
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.06, 0.38), baseMat);
    strip.position.y = 0.03;
    g.add(strip);
    for (let k = -3.0; k <= 3.0; k += 0.35) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 5), spikeMat);
      sp.position.set(k, 0.1, ((k * 7) % 0.12) - 0.06);
      g.add(sp);
    }
    g.visible = false;
    this.scene.add(g);
    this.spikestrip = { x: 0, z: 0, heading: 0, active: false, mesh: g };
    return g;
  }

  private spawnPolicePool(): void {
    const budget = this.getDensityBudgets(this.graphicsQuality).police;
    this.maxPoliceAtStar = budget;
    this.ensureSpikestripMesh();

    for (let i = 0; i < 6; i++) {
      // 0, 1: Sindh Police Patrol Sedan (Corolla)
      // 2, 3: Eagle Squad Highway Interceptor (Civic Clifton RS)
      // 4, 5: Tactical Unit / SWAT Pursuit (Reinforced Corolla)
      const unitClass: PoliceUnitClass = i < 2 ? 'patrol' : i < 4 ? 'interceptor' : 'tactical';
      const vehType: VehicleId = i === 2 || i === 3 ? 'civic' : 'corolla';
      const paintColor = unitClass === 'patrol' ? '#f4f5f8' : unitClass === 'interceptor' ? '#d8e2ec' : '#1e293b';
      const handle = createVehicleModel(vehType, this.textures, paintColor);
      handle.setDriverVisible?.(true);
      const roofY = vehType === 'civic' ? 1.44 : 1.52;
      const sp = VEHICLE_SPECS[vehType];
      const lightbar = attachPoliceLightbar(handle, roofY, unitClass, sp.width, sp.length);
      handle.group.visible = false;
      this.scene.add(handle.group);

      // Spawn 2 tactical officers per cruiser (driver and passenger)
      const officers: PoliceOfficerUnit[] = [];
      for (const role of ['driver', 'passenger'] as const) {
        const offHandle = createCharacter({
          shirtColor: unitClass === 'tactical' ? '#111827' : '#1e293b',
          pantsColor: '#0f172a',
          skinIndex: i * 2 + (role === 'driver' ? 0 : 1),
          hasCap: true,
          isPolice: true,
          capColor: unitClass === 'tactical' ? '#111827' : '#0f172a',
          shadowTex: this.textures.contactShadow,
        });
        offHandle.group.visible = false;
        this.scene.add(offHandle.group);
        officers.push({
          handle: offHandle,
          x: 0,
          z: 0,
          heading: 0,
          hp: 120,
          maxHp: 120,
          dismountState: 'in_car',
          role,
          attackCooldown: 0,
          shoutTimer: 0,
        });
      }

      this.police.push({
        id: `cop_${i}`,
        handle,
        lightbar,
        unitClass,
        vehicleType: vehType,
        x: 0,
        z: 0,
        heading: 0,
        speed: 0,
        wheelSpin: 0,
        active: false,
        ramCooldown: 0,
        hp: unitClass === 'tactical' ? 180 : 130,
        maxHp: unitClass === 'tactical' ? 180 : 130,
        disabledTimer: 0,
        stuckTimer: 0,
        lastX: 0,
        lastZ: 0,
        reverseTimer: 0,
        navWaypoints: [],
        navWaypointIndex: 0,
        navTimer: 0,
        officers,
        tacticalRole: 'intercept',
        radioCooldown: 0,
      });
    }
  }

  private spawnStuntRamps(): void {
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xe5a514, roughness: 0.62, metalness: 0.25 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
    const rampLen = 9.0;
    const rampW = 4.6;
    const pitchRad = 0.29; // ~16.6 deg smooth GTA jump launch

    for (const def of STUNT_JUMPS) {
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.45, rampLen), rampMat);
      deck.position.set(0, 1.15, 0);
      deck.rotation.x = -pitchRad;
      deck.castShadow = true;
      deck.receiveShadow = true;
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.5, rampLen * 0.72), stripeMat);
      sideL.position.set(-rampW * 0.5 + 0.14, 0.75, 1.0);
      const sideR = sideL.clone();
      sideR.position.x = rampW * 0.5 - 0.14;
      g.add(deck, sideL, sideR);
      g.position.set(def.x, 0, def.z);
      g.rotation.y = def.heading;
      this.scene.add(g);
      this.stuntRamps.push({ ...def, mesh: g });
    }
  }

  private spawnSpeedTraps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
    for (const def of SPEED_TRAPS) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 5.2, 6), poleMat);
      pole.position.y = 2.6;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.16), poleMat);
      arm.position.set(-1.1, 4.9, 0);
      const cam = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.44, 0.55), boxMat);
      cam.position.set(-2.2, 4.85, 0);
      const flashMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), flashMat);
      lens.position.set(-2.2, 4.85, 0.29);
      g.add(pole, arm, cam, lens);
      const nearest = this.osmStore.findNearestRoadPoint(def.x, def.z);
      const rx = nearest.x + Math.cos(nearest.heading) * (nearest.width * 0.5 + 1.8);
      const rz = nearest.z - Math.sin(nearest.heading) * (nearest.width * 0.5 + 1.8);
      g.position.set(rx, 0, rz);
      g.rotation.y = nearest.heading;
      this.scene.add(g);
      this.city.colliders.push({
        minX: rx - 0.24,
        maxX: rx + 0.24,
        minZ: rz - 0.24,
        maxZ: rz + 0.24,
        cx: rx,
        cz: rz,
        halfW: 0.24,
        halfD: 0.24,
        rotationY: 0,
        height: 5.2,
        isSolid: true,
        tag: 'speed_trap',
      });
      this.speedTraps.push({ ...def, x: nearest.x, z: nearest.z, cooldown: 0, flashMat, mesh: g });
    }
  }

  private spawnTraffic(): void {
    const budget = this.getDensityBudgets(this.graphicsQuality).traffic;
    const edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 520);
    if (edges.length === 0) return;
    const types: VehicleId[] = ['mehran', 'qingqi', 'corolla', 'alto', 'cd70', 'bus', 'civic', 'yamaha'];
    const trafficColors = ['#f4f2ec', '#cfd4da', '#224c8a', '#9e2a2b', '#1b6b52', '#e8a81c', '#2b3038'];
    const personalities: DriverPersonality[] = ['cautious', 'normal', 'karachi_fast'];

    for (let i = 0; i < budget; i++) {
      const road = edges[i % edges.length];
      const segIdx = Math.min(road.points.length - 2, i % Math.max(1, road.points.length - 1));
      const allowedDirs = getAllowedDirs(road);
      const dir: 1 | -1 = allowedDirs.length === 1 ? allowedDirs[0] : (i % 2 === 0 ? 1 : -1);
      const a = road.points[segIdx];
      const b = road.points[segIdx + 1];
      const t = (i * 0.27) % 0.85;
      const cx = THREE.MathUtils.lerp(a.x, b.x, t);
      const cz = THREE.MathUtils.lerp(a.z, b.z, t);
      const baseHeading = dir === 1 ? Math.atan2(b.x - a.x, b.z - a.z) : Math.atan2(a.x - b.x, a.z - b.z);
      const type = types[i % types.length];
      const vClass = type === 'bus' ? 'bus' : type === 'qingqi' ? 'rickshaw' : (type === 'cd70' || type === 'yamaha') ? 'bike' : 'car';
      const laneOffset = getLeftHandLaneOffset(road.width, road.oneway, vClass);
      const lanePt = applyLeftHandOffset(cx, cz, baseHeading, laneOffset);
      const lx = lanePt.x;
      const lz = lanePt.z;
      const color = type === 'bus' ? '#e9eef2' : type === 'qingqi' ? '#f5b31a' : trafficColors[i % trafficColors.length];
      const handle = createVehicleModel(type, this.textures, color);
      handle.setDriverVisible?.(true);
      handle.group.position.set(lx, 0, lz);
      handle.group.rotation.y = baseHeading;
      this.scene.add(handle.group);
      const personality = personalities[i % personalities.length];
      const baseTarget = type === 'bus' ? 9.5 : type === 'qingqi' ? 8.5 : 12 + (i % 3) * 2.5;
      this.traffic.push({
        id: `ai_${i}`,
        type,
        handle,
        road,
        ptIndex: dir === 1 ? segIdx + 1 : segIdx,
        dir,
        x: lx,
        z: lz,
        heading: baseHeading,
        speed: 7 + (i % 4) * 1.6,
        targetSpeed: baseTarget * getDriverSpeedMult(personality),
        wheelSpin: 0,
        laneOffset,
        personality,
        stunTimer: 0,
        color,
      });
    }
  }

  private spawnKnockableProps(): void {
    const coneGeo = new THREE.ConeGeometry(0.28, 0.72, 8);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    const crateGeo = new THREE.BoxGeometry(0.68, 0.56, 0.68);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.88 });
    const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.88, 10);
    const drumMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.48, metalness: 0.45 });

    const spots: Array<{ kind: 'cone' | 'crate' | 'drum'; x: number; z: number }> = [
      { kind: 'cone', x: -7.8, z: 10 },
      { kind: 'cone', x: -7.8, z: 12 },
      { kind: 'cone', x: 7.8, z: 6 },
      { kind: 'crate', x: 9.2, z: 18 },
      { kind: 'crate', x: 9.2, z: 19.2 },
      { kind: 'drum', x: -8.6, z: -8 },
      { kind: 'drum', x: -8.6, z: -6.8 },
      { kind: 'cone', x: 7.5, z: -18 },
    ];
    spots.forEach((s) => {
      const geo = s.kind === 'cone' ? coneGeo : s.kind === 'crate' ? crateGeo : drumGeo;
      const mat = s.kind === 'cone' ? coneMat : s.kind === 'crate' ? crateMat : drumMat;
      const mesh = new THREE.Mesh(geo, mat);
      const y = s.kind === 'cone' ? 0.36 : s.kind === 'crate' ? 0.28 : 0.44;
      mesh.position.set(s.x, y, s.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.dynamicPropMeshes.push(mesh);
    });
  }

  private async initPhysicsWorld(): Promise<void> {
    const ok = await this.physics.init(this.city.colliders);
    if (!ok || this.disposed) return;

    // Register all parked/player vehicles with real Rapier rigid bodies + raycast wheels
    for (const v of this.vehicles) {
      this.physics.ensureVehicle(v.id, v.type, v.x, v.z, v.heading);
    }
    if (this.activeVehicle) {
      this.physics.setActiveVehicle(this.activeVehicle.id);
    }

    // Register knockable physical Saddar street props
    this.dynamicPropMeshes.forEach((m, idx) => {
      const g = m.geometry;
      g.computeBoundingBox();
      const sz = new THREE.Vector3();
      g.boundingBox?.getSize(sz);
      const mass = idx % 3 === 0 ? 6 : 14;
      this.physics.registerDynamicProp(`prop_${idx}`, m, [sz.x * 0.5, sz.y * 0.5, sz.z * 0.5], mass);
    });

    // Register physical angled Stunt Jump Ramps
    this.stuntRamps.forEach((r) => {
      this.physics.addStaticRamp(r.id, r.x, 1.15, r.z, r.heading, 0.29, 4.6, 9.0, 0.45);
    });

    // Register all 27 Greater Karachi Flyovers & Water Bridges (decks, ramps, barriers & piers)
    this.physics.registerFlyovers(ALL_KARACHI_BRIDGES);

    // Re-sync ALL currently streamed near sectors into Rapier (initial sectors built before WASM init)
    this.streamer.setDensityScale(this.getDensityBudgets(this.graphicsQuality).worldScale);
    this.streamer.resyncAllNearColliders();
    this.streamer.update(this.px, this.pz);
    this.emitHud();
  }

  public async importGeoJsonFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ds = importKarachiGeoJson(parsed, file.name);
      if (ds.buildings.length === 0 && ds.roads.length === 0) {
        this.showToast('GeoJSON Empty', 'No LineString roads or Polygon buildings found', 'warn', 3.2);
        return;
      }
      this.streamer.addImportedDataset(ds);
      this.streamer.update(this.px, this.pz);
      this.showToast(
        'Karachi GeoJSON Loaded',
        `${ds.buildings.length} footprints · ${ds.roads.length} road segments`,
        'green',
        3.5
      );
      this.emitHud();
    } catch {
      this.showToast('GeoJSON Error', 'Could not parse file as valid GeoJSON', 'warn', 3.2);
    }
  }

  public recoverCurrentVehicle(): void {
    if (!this.activeVehicle || !this.physics.ready) return;
    this.physics.recoverVehicle(this.activeVehicle.id);
    this.showToast('Vehicle Recovered', 'Back on all wheels', 'info', 1.8);
  }

  public async refreshLiveOsmHere(): Promise<void> {
    const csx = Math.round(this.px / 500);
    const csz = Math.round(this.pz / 500);
    this.showToast('Fetching OpenStreetMap', `Querying live Karachi tile [${csx},${csz}]`, 'info', 2.4);
    this.emitHud();
    const updated = await this.osmStore.ensureTileLoaded(csx, csz, 500, true);
    if (updated) {
      this.streamer.update(this.px, this.pz);
      this.showToast('Live OSM Loaded', `Real streets & buildings hydrated for [${csx},${csz}]`, 'green', 2.8);
    } else {
      const st = this.osmStore.getStatus();
      this.showToast('Using Arterial Baseline', st.lastError ?? 'No new features returned', 'info', 2.8);
    }
    this.emitHud();
  }

  public async clearOsmCache(): Promise<void> {
    await this.osmStore.clearCache();
    this.streamer.rebuildAllLoaded();
    this.streamer.update(this.px, this.pz);
    this.showToast('OSM Cache Cleared', 'Reverted to built-in Karachi arterial baseline', 'info', 2.4);
    this.emitHud();
  }

  private spawnPedestrians(): void {
    const budget = this.getDensityBudgets(this.graphicsQuality).peds;
    const edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 260);
    const zones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
    for (let i = 0; i < Math.min(12, edges.length); i++) {
      const e = edges[i];
      const a = e.points[0];
      const side = e.width * 0.5 + 1.5;
      const h = Math.atan2(e.points[1].x - a.x, e.points[1].z - a.z);
      const sx = a.x + Math.cos(h) * side * (i % 2 === 0 ? 1 : -1);
      const sz = a.z - Math.sin(h) * side * (i % 2 === 0 ? 1 : -1);
      zones.push({ minX: sx - 15, maxX: sx + 15, minZ: sz - 15, maxZ: sz + 15 });
    }
    if (zones.length === 0) {
      zones.push({ minX: -24, maxX: 24, minZ: -24, maxZ: 24 });
    }
    const shirts = ['#d9c7a7', '#2b5f8c', '#c24d3b', '#1b6b52', '#e8dfd1', '#7d4c68', '#c9932b', '#475569'];
    const pants = ['#2b313a', '#4a4339', '#e6dfd2', '#1d3247'];
    const shawls = ['#b91c1c', '#0f766e', '#a16207', '#7e22ce'];
    const names = ['Salman', 'Ayesha', 'Bilal', 'Nadia', 'Hamza', 'Sana', 'Kamran', 'Zoya', 'Tariq', 'Farah', 'Usman', 'Hina'];

    for (let i = 0; i < budget; i++) {
      const zone = zones[i % zones.length];
      let x = THREE.MathUtils.lerp(zone.minX, zone.maxX, Math.random());
      let z = THREE.MathUtils.lerp(zone.minZ, zone.maxZ, Math.random());
      const clear = this.resolveCircleColliders(x, z, 0.55);
      x = clear.x;
      z = clear.z;
      const isPolice = i % 16 === 15;
      const isVendor = !isPolice && i % 9 === 0;
      const isTough = !isPolice && !isVendor && i % 5 === 3;
      const isTimid = !isPolice && !isVendor && !isTough && i % 3 === 1;
      const personality: NpcPersonality = isPolice ? 'police' : isVendor ? 'vendor' : isTough ? 'tough' : isTimid ? 'timid' : 'calm';
      const isChat = !isPolice && !isVendor && i % 6 === 1;
      const isObserve = !isPolice && !isVendor && !isChat && i % 8 === 2;
      const handle = createCharacter({
        shirtColor: isPolice ? '#1e293b' : shirts[i % shirts.length],
        pantsColor: isPolice ? '#0f172a' : pants[i % pants.length],
        skinIndex: i,
        hasCap: isPolice || i % 4 === 0,
        hasWaistcoat: !isPolice && i % 5 === 1,
        hasDupatta: !isPolice && !isVendor && i % 5 === 2,
        hasBackpack: !isPolice && !isVendor && i % 7 === 3,
        hasApron: isVendor,
        isPolice,
        scale: 0.93 + Math.random() * 0.14,
        capColor: isPolice ? '#0f172a' : i % 5 === 2 ? shawls[i % shawls.length] : '#1e4635',
        shadowTex: this.textures.contactShadow,
      });
      handle.group.position.set(x, 0.18, z);
      this.scene.add(handle.group);
      const initState: PedState = isVendor ? 'waiting' : isChat ? 'talking' : isObserve ? 'observing' : 'walking';
      const maxHp = isPolice ? 120 : isTough ? 105 : 75;
      this.peds.push({
        id: `ped_${i}`,
        name: isPolice ? 'Karachi Police' : isVendor ? 'Street Vendor' : names[i % names.length],
        role: isPolice ? 'Constable' : isVendor ? 'Vendor' : isTough ? 'Local' : 'Citizen',
        handle,
        x,
        z,
        homeX: x,
        homeZ: z,
        heading: Math.random() * Math.PI * 2,
        speed: 1.5 + Math.random() * 1.1,
        ...zone,
        targetX: THREE.MathUtils.lerp(zone.minX, zone.maxX, Math.random()),
        targetZ: THREE.MathUtils.lerp(zone.minZ, zone.maxZ, Math.random()),
        state: initState,
        personality,
        mood: 'normal',
        hp: maxHp,
        maxHp,
        stateTimer: isChat || isObserve ? 3.5 + Math.random() * 5 : 0,
        hitTimer: 0,
        attackCooldown: 0,
        reportedCrime: false,
        fleeDirX: 0,
        fleeDirZ: 1,
        knockVx: 0,
        knockVz: 0,
        droppedCash: false,
      });
    }
  }

  private spawnNpcs(): void {
    NPC_CONTACTS.forEach((def, idx) => {
      const handle = createCharacter({
        shirtColor: def.shirtColor,
        pantsColor: '#242a32',
        skinIndex: idx + 1,
        hasCap: true,
        capColor: '#f5b31a',
        shadowTex: this.textures.contactShadow,
      });
      handle.group.position.set(def.x, 0.18, def.z);
      handle.group.rotation.y = def.heading;
      this.scene.add(handle.group);

      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.1 })
      );
      marker.position.set(def.x, 2.55, def.z);
      this.scene.add(marker);
      this.npcs.push({
        id: `npc_${def.id}`,
        def,
        handle,
        marker,
        x: def.x,
        z: def.z,
        heading: def.heading,
        hp: 110,
        maxHp: 110,
        state: 'idle',
        mood: 'normal',
        stateTimer: 0,
        hitTimer: 0,
        attackCooldown: 0,
        knockVx: 0,
        knockVz: 0,
      });
    });
  }

  private spawnPickups(): void {
    CASH_PICKUPS.forEach((p) => {
      const collected = this.save.pickupsCollected.includes(p.id);
      const group = new THREE.Group();
      const bill = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.55, 0.22),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7, roughness: 0.3 })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.08, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xf5b31a, emissive: 0xf5b31a, emissiveIntensity: 0.8 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.35;
      group.add(bill, ring);
      group.position.set(p.x, 1.1, p.z);
      group.visible = !collected;
      this.scene.add(group);
      this.pickups.push({ ...p, mesh: group, collected });
    });
  }

  private initParticlePool(): void {
    const geo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    for (let i = 0; i < 64; i++) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.85 })
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
    }
  }

  private initSkidMarkPool(): void {
    const geo = new THREE.PlaneGeometry(0.34, 1.05);
    geo.rotateX(-Math.PI / 2);
    this.skidAsphaltMat = new THREE.MeshBasicMaterial({
      color: 0x16181c,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidSandMat = new THREE.MeshBasicMaterial({
      color: 0x9c7f52,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(geo, this.skidAsphaltMat);
      m.visible = false;
      this.scene.add(m);
      this.skidMarks.push(m);
    }
  }

  private laySkidMark(x: number, z: number, heading: number, colorHex = 0x16181c): void {
    if (this.skidMarks.length === 0) return;
    const m = this.skidMarks[this.skidIndex];
    this.skidIndex = (this.skidIndex + 1) % this.skidMarks.length;
    m.visible = true;
    m.position.set(x, 0.065, z);
    m.rotation.set(0, heading, 0);
    const mat = colorHex !== 0x16181c ? this.skidSandMat : this.skidAsphaltMat;
    if (mat && m.material !== mat) {
      m.material = mat;
    }
  }

  private initRepairBays(): void {
    const baySpecs: Array<{ name: string; district: DistrictId; dx: number; dz: number }> = [
      { name: 'Saddar Service Bay', district: 'saddar', dx: -26, dz: 14 },
      { name: 'Shahrah Auto Care', district: 'shahrah', dx: 18, dz: 0 },
      { name: 'Sea View Pit Stop', district: 'clifton', dx: 12, dz: -10 },
    ];
    const padGeo = new THREE.RingGeometry(2.6, 3.6, 24);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerGeo = new THREE.CircleGeometry(2.55, 24);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    for (const bs of baySpecs) {
      const sp = DISTRICTS[bs.district].spawn;
      const snapped = this.osmStore.findNearestRoadPoint(sp.x + bs.dx, sp.z + bs.dz);
      const bx = snapped.x - Math.cos(snapped.heading) * 6.0;
      const bz = snapped.z + Math.sin(snapped.heading) * 6.0;
      const g = new THREE.Group();
      g.position.set(bx, 0.09, bz);
      g.add(new THREE.Mesh(padGeo, padMat), new THREE.Mesh(innerGeo, innerMat));
      this.scene.add(g);
      this.repairBays.push({ name: bs.name, x: bx, z: bz, group: g });
    }
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count = 8, speed = 5): void {
    const fxScale = this.graphicsSettings.effects === 'low' ? 0.45 : this.graphicsSettings.effects === 'medium' ? 0.75 : 1.0;
    const scaledCount = Math.max(1, Math.round(count * fxScale));
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(ang) * spd;
      p.vy = 1.5 + Math.random() * speed * 0.7;
      p.vz = Math.sin(ang) * spd;
      p.maxLife = 0.28 + Math.random() * 0.26;
      p.life = p.maxLife;
      spawned++;
      if (spawned >= scaledCount) break;
    }
  }

  private initRainSystem(): void {
    const count = 420;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 90;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 90;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.2;
      positions[i * 6 + 4] = ry - 1.4;
      positions[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xc2d8e8, transparent: true, opacity: 0.45 });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.rainPositions = positions;
    this.scene.add(this.rainLines);
  }

  // ===== PUBLIC API FOR REACT SHELL =====

  private focusCanvas(): void {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== this.renderer.domElement &&
      active.tagName !== 'INPUT' &&
      active.tagName !== 'TEXTAREA' &&
      active.tagName !== 'SELECT' &&
      !active.isContentEditable
    ) {
      active.blur();
    }
    try {
      this.renderer.domElement.focus({ preventScroll: true });
    } catch {
      // Ignore focus errors in restricted frames
    }
  }

  public startGame(): void {
    this.audio.unlock();
    this.mode = 'playing';
    this.activeDialogue = null;
    this.camYaw = 0;
    this.keys.clear();
    this.focusCanvas();
    this.showToast('Welcome to Saddar', 'Press F near the Suzuki Mehran to drive', 'gold', 4);
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.mode === 'title') return;
    this.mode = paused ? 'paused' : 'playing';
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.pointerJustLocked = false;
    if (paused) {
      this.resetVirtualInput();
      this.boosting = false;
      this.isDraggingCam = false;
      this.activeCamPointerId = null;
      this.exitPointerLock();
      this.audio.updateEngine(false, 0, false);
      this.audio.updateWindAndSurface(0, false);
      this.audio.setHorn(false);
    } else {
      this.lastTime = performance.now();
      this.focusCanvas();
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.activeDialogue = null;
    this.keys.clear();
    this.resetVirtualInput();
    this.boosting = false;
    this.exitPointerLock();
    this.audio.updateEngine(false, 0, false);
    this.audio.updateWindAndSurface(0, false);
    this.audio.setHorn(false);
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.save.muted = next;
    persistSave(this.save);
    this.emitHud();
  }

  public setTimePreset(preset: TimePreset): void {
    this.timeOfDay = TIME_PRESET_HOURS[preset];
    this.save.timePreset = preset;
    this.autoCycle = false;
    this.save.autoCycle = false;
    persistSave(this.save);
    this.applyEnvironment();
    if (!this.hasExternalHdr) {
      if (preset === 'night') this.bakeOutdoorEnvironment(0x0b1526, 0x1a263a, 0x1a1816, 0x7ea0cc);
      else if (preset === 'noon') this.bakeOutdoorEnvironment(0x2f74b5, 0xcad6e0, 0x9c8b73, 0xfff5e0);
      else if (preset === 'morning') this.bakeOutdoorEnvironment(0x467cb0, 0xd8c9b8, 0x87755f, 0xffebd0);
      else this.bakeOutdoorEnvironment(0x3a6e9e, 0xd8b288, 0x705d47, 0xffe4b8);
    }
    this.emitHud();
  }

  public getAssetStatus(): AssetStatusSnapshot {
    return this.assets.getStatus();
  }

  public setMouseSensitivity(val: number): void {
    this.mouseSensitivity = THREE.MathUtils.clamp(val, 0.4, 2.2);
    this.save.mouseSensitivity = this.mouseSensitivity;
    persistSave(this.save);
    this.emitHud();
  }

  public setInvertMouseY(invert: boolean): void {
    this.invertMouseY = invert;
    this.save.invertMouseY = invert;
    persistSave(this.save);
    this.emitHud();
  }

  public recenterCamera(): void {
    this.camYaw = 0;
    this.camPitch = 0.28;
    this.camYawVel = 0;
    this.camPitchVel = 0;
    this.targetZoomOffset = 0;
    this.camIdleTimer = 2.0;
  }

  public togglePointerLock(): void {
    if (this.pointerLocked) {
      this.exitPointerLock();
      this.showToast('Mouse Unlocked', 'Click canvas or press L to lock again', 'info', 2.0);
      this.emitHud();
    } else if (this.mode === 'playing') {
      this.pointerLockFailed = false;
      this.requestPointerLockSafe(true);
    }
  }

  private requestPointerLockSafe(notifyOnError = false): void {
    if (this.pointerLocked || this.mode !== 'playing') return;
    try {
      const fn = this.renderer.domElement.requestPointerLock;
      if (!fn) {
        this.pointerLockFailed = true;
        this.pointerJustLocked = false;
        if (notifyOnError) this.showToast('Drag to Look', 'Pointer lock unavailable in this browser', 'info', 2.4);
        return;
      }
      const res = fn.call(this.renderer.domElement) as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          this.pointerLockFailed = true;
          this.pointerJustLocked = false;
          if (notifyOnError) this.showToast('Drag to Look', 'Browser blocked mouse lock — drag mouse to orbit', 'info', 2.6);
        });
      }
    } catch {
      this.pointerLockFailed = true;
      this.pointerJustLocked = false;
      if (notifyOnError) this.showToast('Drag to Look', 'Browser blocked mouse lock — drag mouse to orbit', 'info', 2.6);
    }
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private bakeOutdoorEnvironment(zenithHex: number, horizonHex: number, groundHex: number, sunHex: number): void {
    const envScene = new THREE.Scene();

    // Smooth atmospheric vertical gradient dome for realistic car paint & windshield reflections
    const gradGeo = new THREE.SphereGeometry(20, 24, 16);
    const gradMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(zenithHex) },
        uHorizon: { value: new THREE.Color(horizonHex) },
        uGround: { value: new THREE.Color(groundHex) },
        uSun: { value: new THREE.Color(sunHex) },
        uSunDir: { value: new THREE.Vector3(0.55, 0.45, -0.7).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSun;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 sky = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
          vec3 gnd = mix(uHorizon * 0.72, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.6));
          vec3 col = d.y >= 0.0 ? sky : gnd;
          float sunDot = max(dot(d, uSunDir), 0.0);
          col += uSun * (pow(sunDot, 16.0) * 0.65 + pow(sunDot, 96.0) * 2.8);
          float hBand = exp(-abs(d.y) * 8.0) * 0.25;
          col += mix(uHorizon, uSun, 0.35) * hBand;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(gradGeo, gradMat));

    // Bright softbox reflection panels mimicking sunlit white buildings along a boulevard
    const bouncePanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 4.5),
      new THREE.MeshBasicMaterial({ color: horizonHex, side: THREE.DoubleSide })
    );
    bouncePanel.position.set(-12, 3.2, 6);
    bouncePanel.lookAt(0, 0, 0);
    envScene.add(bouncePanel);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const prev = this.envRenderTarget;
    this.envRenderTarget = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = this.envRenderTarget.texture;
    prev?.dispose();
    pmrem.dispose();

    envScene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  private async loadAvailableExternalAssets(): Promise<void> {
    await this.assets.initManifest();
    if (this.disposed) return;

    // 0. Load real local photographic albedo textures from public/assets/textures/
    const [asphalt, empressStone, colonialPlaster, metalShutter, sidewalk, concrete] = await Promise.all([
      this.assets.loadTextureById('tex_asphalt_pbr'),
      this.assets.loadTextureById('tex_empress_stone'),
      this.assets.loadTextureById('tex_colonial_plaster'),
      this.assets.loadTextureById('tex_metal_shutter'),
      this.assets.loadTextureById('tex_sidewalk_paver'),
      this.assets.loadTextureById('tex_concrete_weathered'),
    ]);
    if (!this.disposed) {
      this.streamer.applyAsphaltTexture(asphalt);
      this.streamer.applySidewalkTexture(sidewalk);
      this.city.applyPhotographicTextures({
        asphalt,
        empressStone,
        colonialPlaster,
        metalShutter,
        sidewalk,
        concrete,
      });
    }

    // 1. Optional outdoor HDR environment override
    const hdr = await this.assets.loadHdrById('hdr_golden');
    if (hdr && !this.disposed) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const prev = this.envRenderTarget;
      this.envRenderTarget = pmrem.fromEquirectangular(hdr);
      this.scene.environment = this.envRenderTarget.texture;
      this.hasExternalHdr = true;
      prev?.dispose();
      pmrem.dispose();
    }

    // 2. Optional Empress Market GLB replacement
    const empressGltf = await this.assets.loadGltfById('landmark_empress');
    if (empressGltf && !this.disposed) {
      this.city.replaceLandmarkWithGltf('empress', empressGltf.scene);
    }

    // 3. Optional Vehicle GLB replacements (swaps seamlessly while keeping VehicleModelHandle physics)
    const vehMap: Record<VehicleId, string> = {
      mehran: 'veh_mehran',
      qingqi: 'veh_qingqi',
      cd70: 'veh_cd70',
      bus: 'veh_bus',
      corolla: 'veh_corolla',
      civic: 'veh_civic',
      alto: 'veh_alto',
      yamaha: 'veh_yamaha',
      boat: 'veh_boat',
    };
    for (const [vid, assetId] of Object.entries(vehMap) as Array<[VehicleId, string]>) {
      const gltf = await this.assets.loadGltfById(assetId);
      if (!gltf || this.disposed) continue;
      this.vehicles
        .filter((v) => v.type === vid)
        .forEach((v) => {
          this.scene.remove(v.handle.group);
          v.handle = this.assets.instantiateVehicleFromGltf(vid, gltf, v.color);
          v.handle.group.position.set(v.x, 0, v.z);
          v.handle.group.rotation.y = v.heading;
          this.scene.add(v.handle.group);
        });
    }

    // 4. Optional Rigged Player Character GLB
    const playerGltf = await this.assets.loadGltfById('char_player');
    if (playerGltf && !this.disposed) {
      this.scene.remove(this.player.group);
      this.player = this.assets.instantiateCharacterFromGltf(playerGltf, 1.0);
      this.player.group.position.set(this.px, this.py, this.pz);
      this.player.group.rotation.y = this.pHeading;
      this.player.group.visible = this.activeVehicle === null;
      this.scene.add(this.player.group);
    }

    this.emitHud();
  }

  public setAutoCycle(enabled: boolean): void {
    this.autoCycle = enabled;
    this.save.autoCycle = enabled;
    persistSave(this.save);
    this.emitHud();
  }

  public setWeather(mode: WeatherMode): void {
    this.weather = mode;
    this.save.weather = mode;
    persistSave(this.save);
    this.applyEnvironment();
    this.showToast(`Weather: ${mode === 'clear' ? 'Clear Sky' : mode === 'haze' ? 'Coastal Haze' : 'Karachi Rain'}`, undefined, 'info', 2.4);
    this.emitHud();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.graphicsSettings = getPresetScalability(quality);
    this.save.graphicsQuality = quality;
    this.save.graphicsSettings = { ...this.graphicsSettings };
    persistSave(this.save);
    const budgets = this.getDensityBudgets(quality);
    this.maxPoliceAtStar = budgets.police;
    this.streamer.setLowQuality(quality === 'low' || this.graphicsSettings.viewDistance === 'near');
    this.streamer.setDensityScale(budgets.worldScale);
    this.applyGraphicsQuality(quality, true);
    this.applyEnvironment();
    this.emitHud();
  }

  public setGraphicsSetting<K extends keyof GraphicsScalabilitySettings>(
    key: K,
    value: GraphicsScalabilitySettings[K]
  ): void {
    this.graphicsSettings = {
      ...this.graphicsSettings,
      [key]: value,
    };
    this.save.graphicsSettings = { ...this.graphicsSettings };
    persistSave(this.save);
    this.streamer.setLowQuality(this.graphicsQuality === 'low' || this.graphicsSettings.viewDistance === 'near');
    this.applyGraphicsQuality(this.graphicsQuality, false);
    this.applyEnvironment();
    this.emitHud();
  }

  private applyGraphicsQuality(quality: GraphicsQuality, notify: boolean): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const gs = this.graphicsSettings;

    this.streamer.setLowQuality(quality === 'low' || gs.viewDistance === 'near');

    if (this.rainLines) {
      const rainVerts = gs.effects === 'low' ? 280 : gs.effects === 'medium' ? 560 : 840;
      this.rainLines.geometry.setDrawRange(0, rainVerts);
    }

    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.camera.far = 360;
      this.camera.updateProjectionMatrix();
      if (this.composer) {
        this.composer.dispose();
        this.composer = null;
        this.bloomPass = null;
      }
      if (notify) {
        this.showToast(`Graphics: ${quality.toUpperCase()}`, 'Software WebGL compatibility mode active', 'info', 2.2);
      }
      return;
    }

    const baseDpr = Math.min(window.devicePixelRatio || 1, 2.0);
    const dpr = Math.max(0.5, Math.min(2.0, baseDpr * gs.resolutionScale));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);

    const shadowsOn = gs.shadows !== 'off';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    const shadowRes =
      gs.shadows === 'high' ? (quality === 'ultra' ? 4096 : 2048) : gs.shadows === 'medium' ? 1024 : 512;
    const shadowExtent = gs.shadows === 'high' ? 124 : gs.shadows === 'medium' ? 86 : 54;
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    if (this.sunLight.shadow.mapSize.x !== shadowRes) {
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    this.camera.far =
      gs.viewDistance === 'near' ? 280 : gs.viewDistance === 'medium' ? 420 : gs.viewDistance === 'far' ? 560 : 700;
    this.camera.updateProjectionMatrix();

    const needsComposer = gs.postProcessing || gs.antiAliasing;
    if (needsComposer) {
      if (!this.composer) {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));

        const bloomStrength = quality === 'ultra' ? 0.14 : 0.08;
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), bloomStrength, 0.32, 1.05);
        this.composer.addPass(this.bloomPass);

        this.composer.addPass(new OutputPass());

        const CinematicGradeShader = {
          uniforms: {
            tDiffuse: { value: null },
            uContrast: { value: 1.07 },
            uSaturation: { value: 1.11 },
            uVignette: { value: 0.22 },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float uContrast;
            uniform float uSaturation;
            uniform float uVignette;
            varying vec2 vUv;
            void main() {
              vec4 tex = texture2D(tDiffuse, vUv);
              vec3 c = tex.rgb;
              c = clamp((c - 0.5) * uContrast + 0.5, 0.0, 1.0);
              float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
              c = clamp(mix(vec3(luma), c, uSaturation), 0.0, 1.0);
              vec3 shadowTint = vec3(0.96, 0.99, 1.03);
              vec3 highTint = vec3(1.03, 1.01, 0.97);
              c *= mix(shadowTint, highTint, smoothstep(0.18, 0.85, luma));
              vec2 d = vUv - 0.5;
              float vig = 1.0 - smoothstep(0.44, 0.94, length(d)) * uVignette;
              gl_FragColor = vec4(c * vig, tex.a);
            }
          `,
        };
        this.gradePass = new ShaderPass(CinematicGradeShader);
        this.composer.addPass(this.gradePass);

        this.fxaaPass = new ShaderPass(FXAAShader);
        this.fxaaPass.material.uniforms['resolution'].value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
        this.composer.addPass(this.fxaaPass);
      } else {
        this.composer.setSize(w, h);
        this.bloomPass?.resolution.set(w, h);
        if (this.fxaaPass) {
          this.fxaaPass.material.uniforms['resolution'].value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
        }
      }
      if (this.bloomPass) {
        this.bloomPass.enabled = gs.postProcessing;
        this.bloomPass.strength = quality === 'ultra' ? 0.14 : 0.08;
      }
      if (this.gradePass) this.gradePass.enabled = gs.postProcessing;
      if (this.fxaaPass) this.fxaaPass.enabled = gs.antiAliasing;
    } else if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
      this.fxaaPass = null;
    }

    if (notify) {
      const label =
        quality === 'low'
          ? 'Low (Battery Saver)'
          : quality === 'medium'
            ? 'Medium (Balanced)'
            : quality === 'high'
              ? 'High (Wide Shadows + FXAA + Grade)'
              : 'Ultra (4K Shadows + Bloom + Grade)';
      this.showToast(`Graphics: ${label}`, undefined, 'info', 2.2);
    }
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = ['chase', 'wide', 'close', 'hood'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.cameraPreset = next;
    this.zoomOffset = 0;
    const label =
      next === 'chase'
        ? 'Standard Chase'
        : next === 'wide'
          ? 'Wide Cinematic'
          : next === 'close'
            ? 'Close Action'
            : 'Hood / Bonnet View';
    this.showToast(`Camera: ${label}`, undefined, 'info', 1.8);
    this.emitHud();
  }

  public cycleHeadlightMode(): void {
    const order: HeadlightMode[] = ['auto', 'on', 'off'];
    this.headlightMode = order[(order.indexOf(this.headlightMode) + 1) % order.length];
    this.applyEnvironment();
    this.showToast(`Headlights: ${this.headlightMode.toUpperCase()}`, 'Press G to toggle', 'info', 1.8);
    this.emitHud();
  }

  public setMobileSteerMode(mode: MobileSteerMode): void {
    this.mobileSteerMode = mode;
    this.save.mobileSteerMode = mode;
    persistSave(this.save);
    this.emitHud();
  }

  public teleportToDistrict(id: DistrictId): void {
    const def = DISTRICTS[id];
    if (!def) return;
    if (this.activeVehicle) {
      this.activeVehicle.x = def.spawn.x;
      this.activeVehicle.z = def.spawn.z;
      this.activeVehicle.heading = def.spawn.heading;
      this.activeVehicle.speed = 0;
      this.activeVehicle.handle.group.position.set(def.spawn.x, 0, def.spawn.z);
      this.activeVehicle.handle.group.rotation.set(0, def.spawn.heading, 0);
      if (this.physics.ready) {
        this.physics.teleportVehicle(this.activeVehicle.id, def.spawn.x, def.spawn.z, def.spawn.heading);
      }
      this.px = def.spawn.x;
      this.pz = def.spawn.z;
      this.pHeading = def.spawn.heading;
    } else {
      this.px = def.spawn.x;
      this.py = 0;
      this.pz = def.spawn.z;
      this.pHeading = def.spawn.heading;
      this.player.group.position.set(this.px, 0, this.pz);
      this.player.group.rotation.y = this.pHeading;
    }
    this.streamer.update(this.px, this.pz);
    this.showToast(def.name, def.urdu, 'gold', 2.8);
    this.emitHud();
  }

  public getFullMapRoads(): MinimapRoad[] {
    return this.osmStore
      .getRoadsInBounds(-6000, 6000, -6000, 6000)
      .filter((r): r is OsmRoadEdge & { highway: MinimapRoad['highway'] } => r.highway !== 'footway')
      .map((r) => ({
        highway: r.highway,
        width: r.width,
        points: r.points,
      }));
  }

  public teleportToCoords(worldX: number, worldZ: number, label?: string): void {
    const snapped = this.osmStore.findNearestRoadPoint(worldX, worldZ);
    const sx = snapped.x;
    const sz = snapped.z;
    const sh = snapped.heading;
    if (this.activeVehicle) {
      this.activeVehicle.x = sx;
      this.activeVehicle.z = sz;
      this.activeVehicle.heading = sh;
      this.activeVehicle.speed = 0;
      this.activeVehicle.handle.group.position.set(sx, 0, sz);
      this.activeVehicle.handle.group.rotation.set(0, sh, 0);
      if (this.physics.ready) {
        this.physics.teleportVehicle(this.activeVehicle.id, sx, sz, sh);
      }
      this.px = sx;
      this.pz = sz;
      this.pHeading = sh;
    } else {
      this.px = sx;
      this.py = 0;
      this.pz = sz;
      this.pHeading = sh;
      this.player.group.position.set(sx, 0, sz);
      this.player.group.rotation.y = sh;
    }
    this.streamer.update(this.px, this.pz);
    const nearest = findNearestNeighborhood(sx, sz).neighborhood;
    this.showToast(label ?? nearest.name, `Snapped to ${snapped.name}`, 'gold', 2.6);
    this.emitHud();
  }

  public selectOrBuyVehicle(id: VehicleId, colorOverride?: string): boolean {
    this.audio.unlock();
    const spec = VEHICLE_SPECS[id];
    const unlocked = this.save.unlockedVehicles.includes(id);
    if (!unlocked) {
      if (this.save.money < spec.price) {
        this.showToast('Not enough PKR', `Need Rs. ${spec.price.toLocaleString()} for ${spec.name}`, 'warn', 2.6);
        this.emitHud();
        return false;
      }
      this.save.money -= spec.price;
      this.save.unlockedVehicles.push(id);
      this.audio.playPickup();
    }
    const chosenColor = colorOverride ?? this.save.vehicleColors[id] ?? spec.defaultColor;
    this.save.selectedVehicle = id;
    this.save.vehicleColors[id] = chosenColor;
    persistSave(this.save);
    this.spawnSelectedVehicleNearPlayer(id, chosenColor);
    this.showToast(`${spec.name} Delivered`, unlocked ? 'Parked beside you in Saddar' : `Unlocked for Rs. ${spec.price.toLocaleString()}`, 'green', 3);
    this.emitHud();
    return true;
  }

  public paintVehicle(id: VehicleId, color: string): void {
    this.save.vehicleColors[id] = color;
    persistSave(this.save);
    if (this.activeVehicle && this.activeVehicle.type === id) {
      this.activeVehicle.color = color;
      this.activeVehicle.handle.setColor(color);
    } else {
      const owned = this.vehicles.find((v) => v.isPlayerOwned && v.type === id);
      if (owned) {
        owned.color = color;
        owned.handle.setColor(color);
      }
    }
    this.emitHud();
  }

  private findNearestWaterPoint(x: number, z: number): { x: number; z: number } {
    if (isPointInCoastalWater(x, z, -3)) return { x, z };
    // Fast radial search out to nearest creek/harbour/sea
    for (let r = 20; r <= 1200; r += 25) {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const cx = THREE.MathUtils.clamp(x + Math.cos(ang) * r, -2400, 2400);
        const cz = THREE.MathUtils.clamp(z + Math.sin(ang) * r, -2400, 2400);
        if (isPointInCoastalWater(cx, cz, -4)) return { x: cx, z: cz };
      }
    }
    return { x: -215, z: 955 }; // Boat Basin Marina fallback
  }

  private spawnSelectedVehicleNearPlayer(id: VehicleId, color: string): void {
    let safeX: number;
    let safeZ: number;
    let spawnY = 0;
    if (id === 'boat') {
      const wp = this.findNearestWaterPoint(this.px, this.pz);
      safeX = wp.x;
      safeZ = wp.z;
      spawnY = 0.08;
      this.showToast('Boat Docked in Water', 'Speedboat placed at the nearest Karachi jetty/creek', 'info', 3.0);
    } else {
      const targetX = this.px + Math.sin(this.pHeading + 0.9) * 4.5;
      const targetZ = this.pz + Math.cos(this.pHeading + 0.9) * 4.5;
      safeX = THREE.MathUtils.clamp(targetX, -WORLD_LIMIT + 10, WORLD_LIMIT - 10);
      safeZ = THREE.MathUtils.clamp(targetZ, -WORLD_LIMIT + 10, getCoastlineZ(targetX) - 8);
    }

    const existingOwned = this.vehicles.find((v) => v.isPlayerOwned);
    if (existingOwned) {
      if (this.activeVehicle === existingOwned) {
        this.activeVehicle = null;
        this.physics.setActiveVehicle(null);
        this.player.group.visible = true;
      }
      this.physics.removeVehicle(existingOwned.id);
      this.scene.remove(existingOwned.handle.group);
      this.vehicles = this.vehicles.filter((v) => v !== existingOwned);
    }
    const vid = `owned_${id}`;
    const handle = createVehicleModel(id, this.textures, color);
    handle.group.position.set(safeX, spawnY, safeZ);
    handle.group.rotation.y = this.pHeading;
    this.scene.add(handle.group);
    this.vehicles.push({
      id: vid,
      type: id,
      x: safeX,
      z: safeZ,
      heading: this.pHeading,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      color,
      handle,
      isPlayerOwned: true,
    });
    if (this.physics.ready && id !== 'boat') {
      this.physics.ensureVehicle(vid, id, safeX, safeZ, this.pHeading);
    }
  }

  public startMission(missionId: string): void {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission) return;
    this.activeMission = mission;
    this.checkpointIdx = 0;
    this.missionElapsed = 0;
    this.missionTimeLeft = mission.timeLimit ?? null;
    this.activeDialogue = null;
    this.updateMissionBeacon();
    this.showToast(`Mission Started: ${mission.title}`, `Follow the golden beacon · Reward Rs. ${mission.reward.toLocaleString()}`, 'gold', 3.5);
    this.emitHud();
  }

  public cancelMission(): void {
    this.activeMission = null;
    this.missionTimeLeft = null;
    this.beaconGroup.visible = false;
    this.showToast('Mission Cancelled', undefined, 'info', 2);
    this.emitHud();
  }

  public dismissDialogue(): void {
    this.activeDialogue = null;
    this.emitHud();
  }

  private findNearestTraffic(maxDist: number): TrafficCar | null {
    let best: TrafficCar | null = null;
    let bestD = maxDist;
    for (const t of this.traffic) {
      const d = Math.hypot(t.x - this.px, t.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  private hijackTrafficCar(t: TrafficCar): void {
    const idx = this.traffic.indexOf(t);
    if (idx !== -1) this.traffic.splice(idx, 1);

    const newId = `hijack_${++this.hijackCounter}_${t.type}`;
    const pv: ParkedVehicle = {
      id: newId,
      type: t.type,
      x: t.x,
      z: t.z,
      heading: t.heading,
      speed: 0,
      steerAngle: 0,
      wheelSpin: t.wheelSpin,
      color: t.color,
      handle: t.handle,
    };
    this.vehicles.push(pv);
    if (this.physics.ready) {
      this.physics.ensureVehicle(pv.id, pv.type, pv.x, pv.z, pv.heading);
    }

    // Eject panicked driver nearby who tries to call 15 unless stopped
    if (this.peds.length > 0) {
      const p = this.peds[0];
      p.x = t.x + Math.cos(t.heading) * 2.1;
      p.z = t.z - Math.sin(t.heading) * 2.1;
      p.state = 'reporting';
      p.mood = 'scared';
      p.stateTimer = 2.4;
      p.pendingHeat = 24;
      p.fleeDirX = Math.cos(t.heading);
      p.fleeDirZ = -Math.sin(t.heading);
      p.handle.group.visible = true;
    }

    this.enterVehicle(pv);
    this.policeHotVehicleId = pv.id;
    this.policeHotVehicleLabel = describeVehicleApb(pv.type, pv.color);
    this.alertWitnesses(t.x, t.z, 44, false, 24);
    this.showToast('Car Hijacked', 'Eyewitnesses dialing 15 — flee or silence caller', 'info', 2.4);
  }

  public cycleRadioStation(): void {
    const idx = RADIO_STATION_ORDER.indexOf(this.radioStation);
    this.radioStation = RADIO_STATION_ORDER[(idx + 1) % RADIO_STATION_ORDER.length];
    this.save.radioStation = this.radioStation;
    persistSave(this.save);
    this.audio.setRadioStation(this.radioStation);
    const hasLyria = Boolean(this.audio.getLyriaTrack(this.radioStation));
    this.showActionBanner(
      RADIO_STATION_LABELS[this.radioStation],
      this.radioStation === 'off'
        ? 'Press R to tune Karachi FM'
        : hasLyria
          ? 'Playing Lyria 4 Track · Press R to switch'
          : 'Live FM Groove · Open Radio Studio for Lyria 4 songs',
      'gold',
      2.2
    );
    this.emitHud();
  }

  public setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.save.radioStation = station;
    persistSave(this.save);
    this.audio.setRadioStation(station);
    this.emitHud();
  }

  public registerLyriaTrack(meta: LyriaTrackMeta, autoPlay = true): void {
    this.audio.unlock();
    this.audio.registerLyriaTrack(meta, autoPlay);
    if (autoPlay && this.radioStation !== meta.station) {
      this.setRadioStation(meta.station);
    }
    this.showToast('Lyria 4 Track Ready', `${RADIO_STATION_LABELS[meta.station]} updated`, 'green', 2.6);
  }

  public getLyriaTrack(station: RadioStationId): LyriaTrackMeta | null {
    return this.audio.getLyriaTrack(station);
  }

  public setAudioVolumes(music: number, sfx: number, voice: number): void {
    this.audio.setVolumes(music, sfx, voice);
  }

  public getAudioVolumes(): { music: number; sfx: number; voice: number } {
    return this.audio.getVolumes();
  }

  public previewNpcVoice(text: string, role: 'calm' | 'vendor' | 'police' | 'dispatch' = 'vendor'): void {
    void this.audio.speakNpcLine(text, role, role === 'dispatch');
  }

  public getMpSnapshot(): MpClientSnapshot {
    return this.mp.getSnapshot();
  }

  public subscribeMp(cb: (snap: MpClientSnapshot) => void): () => void {
    return this.mp.subscribe(cb);
  }

  public connectMp(name: string, room: string): void {
    this.mp.connect(name, room, {
      x: this.px,
      y: this.py,
      z: this.pz,
      heading: this.pHeading,
      speed: this.activeVehicle ? this.activeVehicle.speed : Math.hypot(this.pvx, this.pvz),
      inVehicle: Boolean(this.activeVehicle),
      vehicleType: this.activeVehicle?.type ?? null,
      vehicleColor: this.activeVehicle?.color ?? '#f5a623',
      district: DISTRICTS[getDistrictAt(this.px, this.pz)].name,
      pose: this.activeVehicle ? 'drive' : 'idle',
      wantedStars: this.wantedStars,
    });
  }

  public disconnectMp(): void {
    this.mp.disconnect();
    this.clearRemoteAvatars();
  }

  public sendMpChat(text: string): void {
    this.mp.sendChat(text);
  }

  private createNameSprite(label: string, color: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(10, 14, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(12, 12, 232, 40, 10);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 18), 128, 33);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.2, 0.8, 1);
    sprite.position.set(0, 2.55, 0);
    return sprite;
  }

  private clearRemoteAvatars(): void {
    for (const av of this.remoteAvatars.values()) {
      this.scene.remove(av.group);
      const sm = av.nameSprite.material as THREE.SpriteMaterial;
      sm.map?.dispose();
      sm.dispose();
    }
    this.remoteAvatars.clear();
  }

  private updateRemotePlayers(dt: number): void {
    if (this.mp.isConnected()) {
      const moving = this.activeVehicle ? Math.abs(this.activeVehicle.speed) > 0.3 : Math.hypot(this.pvx, this.pvz) > 0.3;
      this.mp.sendMove({
        x: this.px,
        y: this.py,
        z: this.pz,
        heading: this.pHeading,
        speed: this.activeVehicle ? this.activeVehicle.speed : Math.hypot(this.pvx, this.pvz),
        inVehicle: Boolean(this.activeVehicle),
        vehicleType: this.activeVehicle?.type ?? null,
        vehicleColor: this.activeVehicle?.color ?? '#f5a623',
        district: DISTRICTS[getDistrictAt(this.px, this.pz)].name,
        pose: this.activeVehicle ? 'drive' : moving ? 'run' : 'idle',
        wantedStars: this.wantedStars,
      });
    }

    const remotes = this.mp.getRemotePlayers();
    const seen = new Set<string>();

    for (const rp of remotes) {
      seen.add(rp.id);
      let av = this.remoteAvatars.get(rp.id);
      if (!av) {
        const group = new THREE.Group();
        const char = createCharacter({
          shirtColor: rp.accent,
          pantsColor: '#1f2937',
          skinIndex: 1,
          hasCap: true,
          shadowTex: this.textures.contactShadow,
        });
        group.add(char.group);
        const nameSprite = this.createNameSprite(rp.name, rp.accent);
        group.add(nameSprite);
        group.position.set(rp.x, rp.y, rp.z);
        group.rotation.y = rp.heading;
        this.scene.add(group);
        av = {
          group,
          char,
          carHandle: null,
          carType: null,
          carColor: rp.vehicleColor,
          nameSprite,
          lastName: rp.name,
          rx: rp.x,
          ry: rp.y,
          rz: rp.z,
          rHeading: rp.heading,
        };
        this.remoteAvatars.set(rp.id, av);
      }

      // Refresh nameplate if player changed name
      if (av.lastName !== rp.name) {
        const oldMat = av.nameSprite.material as THREE.SpriteMaterial;
        oldMat.map?.dispose();
        oldMat.dispose();
        av.group.remove(av.nameSprite);
        av.nameSprite = this.createNameSprite(rp.name, rp.accent);
        av.group.add(av.nameSprite);
        av.lastName = rp.name;
      }

      // Swap character <-> vehicle model when remote player enters/exits a car
      if (rp.inVehicle && rp.vehicleType) {
        av.char.group.visible = false;
        av.nameSprite.position.y = rp.vehicleType === 'bus' ? 4.1 : 2.65;
        if (av.carType !== rp.vehicleType || av.carColor !== rp.vehicleColor) {
          if (av.carHandle) {
            av.group.remove(av.carHandle.group);
            av.carHandle = null;
          }
          const vid = rp.vehicleType as VehicleId;
          const handle = createVehicleModel(vid, this.textures, rp.vehicleColor);
          handle.setDriverVisible?.(true);
          av.group.add(handle.group);
          av.carHandle = handle;
          av.carType = rp.vehicleType;
          av.carColor = rp.vehicleColor;
        }
        if (av.carHandle) {
          for (const w of av.carHandle.wheels) {
            w.rotation.x += rp.speed * dt * 2.2;
          }
        }
      } else {
        if (av.carHandle) {
          av.group.remove(av.carHandle.group);
          av.carHandle = null;
          av.carType = null;
        }
        av.char.group.visible = true;
        av.nameSprite.position.y = 2.45;
        av.char.setPose('none', 0);
        const moving = Math.abs(rp.speed) > 0.35 || rp.pose === 'run';
        const swing = moving ? Math.sin(this.elapsed * 9.5) * 0.65 : 0;
        av.char.leftLeg.rotation.x = swing;
        av.char.rightLeg.rotation.x = -swing;
        av.char.leftArm.rotation.x = -swing * 0.7;
        av.char.rightArm.rotation.x = swing * 0.7;
      }

      // Smooth damped interpolation
      av.rx = THREE.MathUtils.damp(av.rx, rp.x, 10, dt);
      av.ry = THREE.MathUtils.damp(av.ry, rp.y, 10, dt);
      av.rz = THREE.MathUtils.damp(av.rz, rp.z, 10, dt);
      let dH = rp.heading - av.rHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      av.rHeading += dH * (1 - Math.exp(-10 * dt));

      av.group.position.set(av.rx, av.ry, av.rz);
      av.group.rotation.y = av.rHeading;
    }

    for (const [id, av] of this.remoteAvatars.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(av.group);
        const sm = av.nameSprite.material as THREE.SpriteMaterial;
        sm.map?.dispose();
        sm.dispose();
        this.remoteAvatars.delete(id);
      }
    }
  }

  public toggleFareMode(): void {
    if (!this.activeVehicle) return;
    const eligible = ['qingqi', 'mehran', 'alto', 'corolla'].includes(this.activeVehicle.type);
    if (!eligible) {
      this.showToast('Fare Mode Unavailable', 'Switch to a Qingqi, Mehran, Alto, or Corolla', 'warn', 2.4);
      return;
    }
    if (this.activeFare) {
      this.scene.remove(this.activeFare.marker);
      this.activeFare = null;
      this.showToast('Fare Cancelled', 'Ready for next passenger anytime', 'info', 2.0);
      this.emitHud();
      return;
    }
    const edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 220);
    if (edges.length === 0) return;
    const r = edges[Math.floor(Math.random() * edges.length)];
    const a = r.points[0];
    const marker = this.createFareMarker(0x38bdf8);
    marker.position.set(a.x, 0, a.z);
    this.scene.add(marker);
    this.activeFare = {
      stage: 'pickup',
      x: a.x,
      z: a.z,
      label: r.name || 'Waiting Passenger',
      reward: 450 + Math.floor(Math.random() * 650),
      marker,
    };
    this.audio.playFareChime();
    this.showActionBanner('Fare Accepted', `Pick up passenger near ${this.activeFare.label}`, 'cyan', 2.8);
    this.emitHud();
  }

  private createFareMarker(colorHex: number): THREE.Group {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 16, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.y = 8;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.8, 24),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    g.add(beam, ring);
    return g;
  }

  private showActionBanner(title: string, subtitle: string, tone: 'gold' | 'green' | 'red' | 'cyan', duration = 2.6): void {
    this.actionBanner = { title, subtitle, tone };
    this.actionBannerTimer = duration;
  }

  private addWantedHeat(
    amount: number,
    directPoliceSight = false,
    reportX = this.px,
    reportZ = this.pz
  ): void {
    if (this.lifeState !== 'alive') return;
    this.wantedHeat = Math.min(100, this.wantedHeat + amount);
    this.policeLastKnownX = reportX;
    this.policeLastKnownZ = reportZ;

    if (this.activeVehicle && (directPoliceSight || this.wantedStars > 0)) {
      this.policeHotVehicleId = this.activeVehicle.id;
      this.policeHotVehicleLabel = describeVehicleApb(this.activeVehicle.type, this.activeVehicle.color);
      this.policeSuspectUnknown = false;
    } else if (directPoliceSight) {
      this.policeSuspectUnknown = false;
    }

    const nextStars = Math.min(5, Math.floor(this.wantedHeat / 20));
    const tier = getPoliceTierConfig(nextStars);
    if (nextStars > this.wantedStars) {
      const wasZero = this.wantedStars === 0;
      this.wantedStars = nextStars;
      this.wantedEvading = false;
      this.wantedEvadeTimer = tier.evadeSeconds;
      this.policeSearchRadius = tier.searchRadius;
      if (wasZero) {
        this.policeDispatchTimer = directPoliceSight ? 0.3 : tier.dispatchDelaySec;
      }
      const { station } = getNearestPoliceStation(reportX, reportZ);
      const apbPart = this.policeHotVehicleLabel ? ` · APB: ${this.policeHotVehicleLabel}` : '';
      this.showActionBanner(
        `${nextStars}★ Wanted`,
        `${tier.agencyLabel} · ${station.name}${apbPart}`,
        'red',
        2.9
      );
      if (this.policeDispatchTimer <= 0) {
        this.activatePoliceUnits();
      }
    } else if (this.wantedStars > 0) {
      this.wantedEvading = false;
      this.policeSearchRadius = tier.searchRadius;
      this.wantedEvadeTimer = Math.max(this.wantedEvadeTimer, tier.evadeSeconds * 0.85);
    }
  }

  private clearWantedStars(survived = false): void {
    if (survived && this.wantedStars > this.save.highestWantedSurvived) {
      this.save.highestWantedSurvived = this.wantedStars;
      persistSave(this.save);
    }
    this.wantedStars = 0;
    this.wantedHeat = 0;
    this.wantedEvading = false;
    this.wantedEvadeTimer = 0;
    this.bustAccum = 0;
    this.policeDispatchTimer = 0;
    this.policeHotVehicleId = null;
    this.policeHotVehicleLabel = null;
    this.policeSuspectUnknown = false;
    this.policeCommotionTimer = 0;
    this.policeHadVisual = false;
    this.roadblockActive = false;
    this.police.forEach((c) => {
      c.active = false;
      c.isRoadblock = false;
      c.speed = 0;
      c.hp = c.maxHp;
      c.disabledTimer = 0;
      c.stuckTimer = 0;
      c.reverseTimer = 0;
      c.navWaypoints = [];
      c.navWaypointIndex = 0;
      c.handle.group.visible = false;
      c.lightbar.update(false, 0);
      c.officers.forEach((off) => {
        off.dismountState = 'in_car';
        off.hp = off.maxHp;
        off.handle.group.visible = false;
      });
    });
    if (this.spikestrip) {
      this.spikestrip.active = false;
      this.spikestrip.mesh.visible = false;
    }
    if (this.physics.ready) {
      this.physics.syncPoliceProxies([]);
    }
    this.audio.updateSiren(false, 0, 0.016);
  }

  private findSafePoliceSpawn(minDist: number, maxDist: number, ignoreId?: string): { x: number; z: number } | null {
    const isClear = (sx: number, sz: number): boolean => {
      if (isPointInCoastalWater(sx, sz, 8)) return false;
      const dPlayer = Math.hypot(sx - this.px, sz - this.pz);
      if (dPlayer < minDist || dPlayer > maxDist) return false;
      if (this.resolveCircleColliders(sx, sz, 2.0).hit) return false;
      for (const other of this.police) {
        if (!other.active || other.id === ignoreId) continue;
        if (Math.hypot(sx - other.x, sz - other.z) < 16) return false;
      }
      return true;
    };

    const { station } = getNearestPoliceStation(this.policeLastKnownX || this.px, this.policeLastKnownZ || this.pz);
    const edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, maxDist + 75);
    const candidates: Array<{ x: number; z: number; score: number }> = [];
    for (let i = 0; i < edges.length; i++) {
      const pts = edges[i].points;
      if (pts.length === 0) continue;
      const step = Math.max(1, Math.floor(pts.length / 3));
      for (let j = 0; j < pts.length; j += step) {
        const pt = pts[j];
        if (isClear(pt.x, pt.z)) {
          // Prefer arterial roads coming from the direction of the nearest Police Station
          const stationDist = Math.hypot(pt.x - station.x, pt.z - station.z);
          candidates.push({ x: pt.x, z: pt.z, score: stationDist + Math.random() * 45 });
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.score - b.score);
      const topPick = candidates[Math.floor(Math.random() * Math.min(4, candidates.length))];
      return { x: topPick.x, z: topPick.z };
    }

    // Ring fallback: inland + building-free + spaced
    const baseAngle = Math.atan2(station.z - this.pz, station.x - this.px);
    const dists = [
      THREE.MathUtils.clamp((minDist + maxDist) * 0.5, 65, 145),
      minDist + 12,
      maxDist - 12,
    ];
    for (const r of dists) {
      for (let k = 0; k < 16; k++) {
        const a = baseAngle + (k / 16) * Math.PI * 2;
        const sx = this.px + Math.cos(a) * r;
        const sz = this.pz + Math.sin(a) * r;
        if (isClear(sx, sz)) return { x: sx, z: sz };
      }
    }
    return null;
  }

  private activatePoliceUnits(): void {
    const tier = getPoliceTierConfig(this.wantedStars);
    const needed = Math.min(this.maxPoliceAtStar, Math.max(1, tier.maxCruisers));
    let activeCount = this.police.filter((c) => c.active && c.disabledTimer <= 0).length;
    if (activeCount >= needed) return;
    for (const cop of this.police) {
      if (cop.active || cop.isRoadblock) continue;
      if (activeCount >= needed) break;
      const spawn = this.findSafePoliceSpawn(68, 155, cop.id);
      if (!spawn) continue;
      cop.x = spawn.x;
      cop.z = spawn.z;
      cop.lastX = spawn.x;
      cop.lastZ = spawn.z;
      cop.heading = Math.atan2(this.policeLastKnownX - spawn.x, this.policeLastKnownZ - spawn.z);
      cop.speed = 13;
      cop.hp = cop.maxHp;
      cop.disabledTimer = 0;
      cop.stuckTimer = 0;
      cop.reverseTimer = 0;
      cop.navWaypoints = [];
      cop.navWaypointIndex = 0;
      cop.navTimer = 0;
      cop.radioCooldown = 0;
      cop.officers.forEach((off) => {
        off.dismountState = 'in_car';
        off.hp = off.maxHp;
        off.handle.group.visible = false;
        off.attackCooldown = 0;
      });
      cop.active = true;
      cop.handle.group.visible = true;
      cop.handle.group.position.set(spawn.x, 0, spawn.z);
      cop.handle.group.rotation.y = cop.heading;
      activeCount++;
    }
  }

  private applyPlayerDamage(amount: number): void {
    if (this.lifeState !== 'alive' || amount <= 0) return;
    let rem = amount;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, rem * 0.7);
      this.armor -= absorb;
      rem -= absorb;
    }
    this.health = Math.max(0, this.health - rem);
    if (this.health <= 0) {
      this.triggerWastedOrBusted('wasted');
    }
  }

  private triggerWastedOrBusted(kind: 'wasted' | 'busted'): void {
    if (this.lifeState !== 'alive') return;
    this.lifeState = kind;
    this.lifeTimer = 3.0;
    const pool = kind === 'wasted' ? HOSPITAL_RESPAWNS : THANA_RESPAWNS;
    let best = pool[0];
    let bestD = Infinity;
    for (const p of pool) {
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    this.lifeHospitalName = best.name;
    this.audio.playWastedOrBusted();
    this.audio.updateEngine(false, 0, false);
    this.audio.setHorn(false);
    this.audio.updateSiren(false, 0, 0.016);
    this.boosting = false;
    this.emitHud();
  }

  private finishRespawn(): void {
    const isWasted = this.lifeState === 'wasted';
    const pool = isWasted ? HOSPITAL_RESPAWNS : THANA_RESPAWNS;
    const target = pool.find((p) => p.name === this.lifeHospitalName) ?? pool[0];
    const fee = Math.min(500, Math.round(this.save.money * 0.1));
    this.save.money = Math.max(0, this.save.money - fee);
    persistSave(this.save);
    if (this.activeVehicle) this.exitVehicle();
    this.px = target.x;
    this.pz = target.z;
    this.py = 0;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pHeading = target.heading;
    this.player.group.position.set(this.px, 0, this.pz);
    this.health = 100;
    this.armor = isWasted ? 25 : 40;
    this.stamina = 100;
    this.lifeState = 'alive';
    this.weapons.resetForVehicle();
    this.player.setWeaponVisible(this.weapons.weaponId === 'pistol');
    this.clearWantedStars(false);
    this.showActionBanner(
      isWasted ? 'Discharged' : 'Released',
      `${target.name}${fee > 0 ? ` · -Rs. ${fee}` : ''}`,
      'cyan',
      3.0
    );
    this.emitHud();
  }

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.lifeState !== 'alive') return;
    if (this.activeDialogue) {
      this.activeDialogue = null;
      this.emitHud();
      return;
    }
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }
    const nearVeh = this.findNearestVehicle(4.6);
    const nearTraffic = this.findNearestTraffic(5.2);
    const nearNpc = this.findNearestNpc(4.6);
    const nearPed = this.findNearestPedestrianInteract(4.2);
    const nearChai = this.streamer.getChaiSpotsNear(this.px, this.pz, 2.2)[0] ?? null;

    type Candidate = { dist: number; kind: 'veh' | 'traffic' | 'npc' | 'ped' | 'chai' };
    const candidates: Candidate[] = [];
    if (nearVeh) candidates.push({ dist: Math.hypot(nearVeh.x - this.px, nearVeh.z - this.pz), kind: 'veh' });
    if (nearTraffic) candidates.push({ dist: Math.hypot(nearTraffic.x - this.px, nearTraffic.z - this.pz), kind: 'traffic' });
    if (nearNpc) candidates.push({ dist: Math.hypot(nearNpc.x - this.px, nearNpc.z - this.pz), kind: 'npc' });
    if (nearPed) candidates.push({ dist: Math.hypot(nearPed.x - this.px, nearPed.z - this.pz), kind: 'ped' });
    if (nearChai) candidates.push({ dist: Math.hypot(nearChai.x - this.px, nearChai.z - this.pz), kind: 'chai' });
    if (candidates.length === 0) return;

    candidates.sort((a, b) => a.dist - b.dist);
    const winner = candidates[0].kind;

    if (winner === 'chai' && nearChai) {
      const readyAt = this.chaiCooldowns.get(nearChai.id) ?? 0;
      if (this.elapsed < readyAt) {
        const waitS = Math.ceil(readyAt - this.elapsed);
        this.showToast('Chai brewing', `Try again in ${waitS}s`, 'info', 1.8);
        return;
      }
      if (this.save.money < 40) {
        this.showToast('Not enough cash', 'Chai costs Rs. 40', 'warn', 2.0);
        return;
      }
      if (this.health >= 100) {
        this.showToast('Full health', 'Already feeling sharp', 'info', 1.6);
        return;
      }
      this.save.money -= 40;
      persistSave(this.save);
      this.health = Math.min(100, this.health + 25);
      this.chaiCooldowns.set(nearChai.id, this.elapsed + 20);
      this.audio.playPickup?.();
      this.showToast('Chai Rs. 40', '+25 HP restored', 'green', 2.0);
      this.emitHud();
      return;
    }
    if (winner === 'veh' && nearVeh) {
      if (this.physics.ready && nearVeh.isCurbSpawn) {
        this.physics.ensureVehicle(nearVeh.id, nearVeh.type, nearVeh.x, nearVeh.z, nearVeh.heading);
      }
      this.enterVehicle(nearVeh);
      return;
    }
    if (winner === 'traffic' && nearTraffic) {
      this.hijackTrafficCar(nearTraffic);
      return;
    }
    if (winner === 'npc' && nearNpc) {
      nearNpc.heading = Math.atan2(this.px - nearNpc.x, this.pz - nearNpc.z);
      nearNpc.handle.group.rotation.y = nearNpc.heading;
      if (nearNpc.state !== 'knockdown' && nearNpc.state !== 'fighting') {
        nearNpc.state = 'talking';
        nearNpc.stateTimer = 4.5;
      }
      const line =
        nearNpc.mood === 'normal'
          ? nearNpc.def.lines[Math.floor(Math.random() * nearNpc.def.lines.length)]
          : pickPedestrianLine('calm', nearNpc.mood);
      this.activeDialogue = {
        name: nearNpc.def.name,
        role: nearNpc.def.role,
        text: line,
        missionId: nearNpc.mood === 'normal' ? nearNpc.def.missionId : undefined,
      };
      const npcRole = nearNpc.mood === 'angry' ? 'angry' : nearNpc.mood === 'scared' ? 'scared' : 'calm';
      void this.audio.speakNpcLine(line, npcRole, false);
      this.emitHud();
      return;
    }
    if (winner === 'ped' && nearPed) {
      nearPed.heading = Math.atan2(this.px - nearPed.x, this.pz - nearPed.z);
      nearPed.handle.group.rotation.y = nearPed.heading;
      if (nearPed.state !== 'fleeing' && nearPed.state !== 'fighting') {
        nearPed.state = 'talking';
        nearPed.stateTimer = 4.2;
      }
      const line = pickPedestrianLine(nearPed.personality, nearPed.mood);
      this.activeDialogue = {
        name: nearPed.name,
        role: nearPed.role,
        text: line,
      };
      void this.audio.speakNpcLine(line, voiceRoleForNpc(nearPed.personality, nearPed.mood), false);
      this.emitHud();
    }
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (this.weapons.weaponId === weaponId) return;
    this.weapons.weaponId = weaponId;
    this.weapons.isReloading = false;
    this.weapons.reloadTimer = 0;
    this.weapons.attackTimer = 0;
    this.weapons.isBlocking = false;
    this.weapons.isAiming = false;
    this.player.setWeaponVisible(weaponId === 'pistol' && !this.activeVehicle);
    this.audio.unlock();
    this.showToast(
      weaponId === 'pistol' ? 'Pistol Equipped' : 'Unarmed',
      weaponId === 'pistol' ? `${this.weapons.ammoInMag}/${this.weapons.reserveAmmo} · RMB Aim · R Reload` : 'LMB Combo · RMB Block · X Dodge',
      'info',
      1.8
    );
    this.emitHud();
  }

  public toggleWeapon(): void {
    this.selectWeapon(this.weapons.weaponId === 'pistol' ? 'unarmed' : 'pistol');
  }

  public startReload(): void {
    if (this.activeVehicle) return;
    if (this.weapons.startReload()) {
      this.audio.playReload();
      this.emitHud();
    }
  }

  public triggerPrimaryAttack(): void {
    if (this.mode !== 'playing' || this.lifeState !== 'alive' || this.activeVehicle || this.activeDialogue) return;
    this.audio.unlock();
    if (this.weapons.weaponId === 'pistol') {
      this.performShoot();
    } else {
      this.performMeleeAttack();
    }
  }

  public triggerDodge(): void {
    if (this.mode !== 'playing' || this.lifeState !== 'alive' || this.activeVehicle) return;
    if (this.weapons.dodgeTimer > 0 || this.stamina < 16) return;
    this.stamina = Math.max(0, this.stamina - 16);
    this.weapons.dodgeTimer = 0.28;
    const speed = 11.5;
    let dx = 0;
    let dz = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz -= 1;
    if (dx === 0 && dz === 0) {
      this.weapons.dodgeVx = -Math.sin(this.pHeading) * speed;
      this.weapons.dodgeVz = -Math.cos(this.pHeading) * speed;
    } else {
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);
      const wx = fwdX * dz + rightX * dx;
      const wz = fwdZ * dz + rightZ * dx;
      const len = Math.max(0.01, Math.hypot(wx, wz));
      this.weapons.dodgeVx = (wx / len) * speed;
      this.weapons.dodgeVz = (wz / len) * speed;
    }
    this.audio.playWhoosh();
  }

  private performMeleeAttack(): void {
    if (this.weapons.attackTimer > 0 || this.weapons.dodgeTimer > 0) return;
    this.weapons.comboStep = this.weapons.comboResetTimer > 0 ? (this.weapons.comboStep % 3) + 1 : 1;
    this.weapons.attackDuration = this.weapons.comboStep === 3 ? 0.42 : 0.3;
    this.weapons.attackTimer = this.weapons.attackDuration;
    this.weapons.comboResetTimer = 0.75;
    this.weapons.hitApplied = false;
    this.audio.playWhoosh();

    // Directional snap toward nearest nearby target within short melee arc
    const snap = this.findNearestCombatTarget(3.1);
    if (snap) {
      this.pHeading = Math.atan2(snap.x - this.px, snap.z - this.pz);
    } else {
      this.pHeading = this.camYaw + Math.PI;
    }
  }

  private resolveMeleeHit(): void {
    const isKick = this.weapons.comboStep === 3;
    const damage = isKick ? 34 : this.weapons.comboStep === 2 ? 22 : 18;
    const reach = isKick ? 2.85 : 2.35;
    const fwdX = Math.sin(this.pHeading);
    const fwdZ = Math.cos(this.pHeading);

    // Check buildings blocking swing
    const origin = _vec3A.set(this.px, this.py + 1.15, this.pz);
    const dir = _vec3B.set(fwdX, 0, fwdZ);
    const wallHit = this.physics.ready ? this.physics.castWorldRay(origin, dir, reach, true, false) : null;
    const maxReach = wallHit ? Math.min(reach, wallHit.distance + 0.1) : reach;

    let hitAny = false;
    for (const p of this.peds) {
      if (p.state === 'knockdown' || p.hp <= 0) continue;
      const dx = p.x - this.px;
      const dz = p.z - this.pz;
      const d = Math.hypot(dx, dz);
      if (d > maxReach || d < 0.05) continue;
      const dot = (dx * fwdX + dz * fwdZ) / d;
      if (dot < 0.3) continue;
      this.damagePedestrian(p, damage, fwdX, fwdZ, isKick ? 8.5 : 4.2, isKick);
      hitAny = true;
      break;
    }
    if (!hitAny) {
      for (const n of this.npcs) {
        if (n.state === 'knockdown' || n.hp <= 0) continue;
        const dx = n.x - this.px;
        const dz = n.z - this.pz;
        const d = Math.hypot(dx, dz);
        if (d > maxReach || d < 0.05) continue;
        const dot = (dx * fwdX + dz * fwdZ) / d;
        if (dot < 0.3) continue;
        this.damageNpc(n, damage, fwdX, fwdZ, isKick ? 7.5 : 3.8, isKick);
        hitAny = true;
        break;
      }
    }
    if (!hitAny) {
      for (const cop of this.police) {
        if (!cop.active) continue;
        for (const off of cop.officers) {
          if (off.dismountState === 'in_car' || off.hp <= 0) continue;
          const dx = off.x - this.px;
          const dz = off.z - this.pz;
          const d = Math.hypot(dx, dz);
          if (d > maxReach || d < 0.05) continue;
          const dot = (dx * fwdX + dz * fwdZ) / d;
          if (dot < 0.3) continue;
          off.hp = Math.max(0, off.hp - (isKick ? 42 : 28));
          this.weapons.registerTargetHit('Sindh Police Officer', off.hp, off.maxHp);
          this.spawnBurst(off.x, 1.1, off.z, 0xf5b31a, 5, 3.6);
          if (off.hp <= 0) {
            off.dismountState = 'tactical_cover';
            off.handle.setPose('knockdown', 1);
            this.save.money += 85;
            persistSave(this.save);
            this.showToast('+Rs. 85', 'Officer downed · Cash dropped', 'green', 1.8);
          } else {
            off.handle.setPose('hit', 1);
          }
          this.addWantedHeat(24, true, off.x, off.z);
          hitAny = true;
          break;
        }
        if (hitAny) break;
      }
    }
    if (hitAny) {
      this.audio.playPunch(isKick);
      this.audio.playHitConfirm();
      this.cameraShake = Math.max(this.cameraShake, isKick ? 0.24 : 0.12);
      this.alertWitnesses(this.px, this.pz, 30, false, 16);
    }
  }

  private intersectRayCylinder(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    cx: number,
    cz: number,
    baseY: number,
    topY: number,
    radius: number,
    maxDist: number
  ): number | null {
    const a = dx * dx + dz * dz;
    if (a < 1e-6) return null;
    const fx = ox - cx;
    const fz = oz - cz;
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t0 = (-b - sqrtD) / (2 * a);
    const t1 = (-b + sqrtD) / (2 * a);
    const t = t0 >= 0 ? t0 : t1 >= 0 ? t1 : -1;
    if (t < 0 || t > maxDist) return null;
    const hy = oy + dy * t;
    if (hy < baseY || hy > topY) return null;
    return t;
  }

  private performShoot(): void {
    if (this.weapons.fireCooldown > 0 || this.weapons.isReloading) return;
    if (this.weapons.ammoInMag <= 0) {
      this.audio.playDryFire();
      this.startReload();
      return;
    }
    this.weapons.ammoInMag--;
    this.weapons.fireCooldown = 0.22;
    this.weapons.shootPoseTimer = 0.24;
    this.audio.playGunshot();
    this.cameraShake = Math.max(this.cameraShake, 0.14);

    // Build crosshair ray straight through screen center, starting PAST the player's plane
    // so bullets can never hit objects behind the player's back or the player's own head.
    const aimDir = new THREE.Vector3();
    this.camera.getWorldDirection(aimDir);
    aimDir.normalize();
    const camPos = this.camera.position.clone();
    const toPlayerX = this.px - camPos.x;
    const toPlayerY = this.py + 1.35 - camPos.y;
    const toPlayerZ = this.pz - camPos.z;
    const pastPlayer = Math.max(0, toPlayerX * aimDir.x + toPlayerY * aimDir.y + toPlayerZ * aimDir.z + 0.35);
    const rayOrigin = camPos.clone().addScaledVector(aimDir, pastPlayer);
    const maxRange = 95;

    // 1. Authoritative Rapier world hit (buildings, ground, parked cars, traffic, police, props)
    const worldHit = this.physics.ready ? this.physics.castWorldRay(rayOrigin, aimDir, maxRange, true, false) : null;
    let bestDist = worldHit ? worldHit.distance : maxRange;
    let endPoint = worldHit ? worldHit.point.clone() : rayOrigin.clone().addScaledVector(aimDir, maxRange);

    // 2. Analytic ray-vs-cylinder against all live pedestrians & named NPCs closer than worldHit
    let hitPed: Pedestrian | null = null;
    let hitNpc: NpcEntity | null = null;
    for (const p of this.peds) {
      if (!p.handle.group.visible || p.state === 'knockdown' || p.hp <= 0) continue;
      const t = this.intersectRayCylinder(
        rayOrigin.x,
        rayOrigin.y,
        rayOrigin.z,
        aimDir.x,
        aimDir.y,
        aimDir.z,
        p.x,
        p.z,
        0.1,
        2.05,
        0.48,
        bestDist
      );
      if (t !== null) {
        bestDist = t;
        hitPed = p;
        hitNpc = null;
        endPoint.copy(rayOrigin).addScaledVector(aimDir, t);
      }
    }
    for (const n of this.npcs) {
      if (n.state === 'knockdown' || n.hp <= 0) continue;
      const t = this.intersectRayCylinder(
        rayOrigin.x,
        rayOrigin.y,
        rayOrigin.z,
        aimDir.x,
        aimDir.y,
        aimDir.z,
        n.x,
        n.z,
        0.1,
        2.05,
        0.5,
        bestDist
      );
      if (t !== null) {
        bestDist = t;
        hitNpc = n;
        hitPed = null;
        endPoint.copy(rayOrigin).addScaledVector(aimDir, t);
      }
    }

    let hitOfficer: PoliceOfficerUnit | null = null;
    for (const cop of this.police) {
      if (!cop.active) continue;
      for (const off of cop.officers) {
        if (off.dismountState === 'in_car' || off.hp <= 0) continue;
        const t = this.intersectRayCylinder(
          rayOrigin.x,
          rayOrigin.y,
          rayOrigin.z,
          aimDir.x,
          aimDir.y,
          aimDir.z,
          off.x,
          off.z,
          0.1,
          2.05,
          0.48,
          bestDist
        );
        if (t !== null) {
          bestDist = t;
          hitOfficer = off;
          hitPed = null;
          hitNpc = null;
          endPoint.copy(rayOrigin).addScaledVector(aimDir, t);
        }
      }
    }

    // Orient character and raise arm IMMEDIATELY before sampling barrel tip for muzzle VFX
    const horizYaw = Math.atan2(endPoint.x - this.px, endPoint.z - this.pz);
    this.pHeading = Math.hypot(endPoint.x - this.px, endPoint.z - this.pz) > 0.25 ? horizYaw : Math.atan2(aimDir.x, aimDir.z);
    this.player.group.rotation.y = this.pHeading;
    this.player.rightArm.rotation.x = -Math.PI * 0.5 - 0.14;
    this.player.leftArm.rotation.x = -1.32;
    this.player.setPose('shoot', 1);

    const muzzle = new THREE.Vector3();
    this.player.getMuzzleWorldPos(muzzle);

    // Block shooting through a wall standing directly between the muzzle and crosshair point
    if (this.physics.ready) {
      const mToEnd = endPoint.clone().sub(muzzle);
      const mDist = mToEnd.length();
      if (mDist > 0.3) {
        const mDir = mToEnd.divideScalar(mDist);
        const mHit = this.physics.castWorldRay(muzzle, mDir, mDist - 0.15, true, false);
        if (mHit && mHit.distance < mDist - 0.25) {
          endPoint.copy(mHit.point);
          hitPed = null;
          hitNpc = null;
          hitOfficer = null;
        }
      }
    }

    this.weapons.triggerMuzzleVfx(muzzle, endPoint);
    this.policeCommotionTimer = 3.5;
    this.alertWitnesses(this.px, this.pz, 58, true, 18);

    if (hitPed) {
      this.damagePedestrian(hitPed, 42, aimDir.x, aimDir.z, 6.5, true);
      this.audio.playHitConfirm();
      this.spawnBurst(endPoint.x, endPoint.y, endPoint.z, 0xef4444, 7, 4.5);
      this.emitHud();
      return;
    }
    if (hitNpc) {
      this.damageNpc(hitNpc, 42, aimDir.x, aimDir.z, 6.0, true);
      this.audio.playHitConfirm();
      this.spawnBurst(endPoint.x, endPoint.y, endPoint.z, 0xef4444, 7, 4.5);
      this.emitHud();
      return;
    }
    if (hitOfficer) {
      hitOfficer.hp = Math.max(0, hitOfficer.hp - 44);
      this.weapons.registerTargetHit('Sindh Police Officer', hitOfficer.hp, hitOfficer.maxHp);
      this.audio.playHitConfirm();
      this.spawnBurst(endPoint.x, endPoint.y, endPoint.z, 0xef4444, 7, 4.5);
      if (hitOfficer.hp <= 0) {
        hitOfficer.dismountState = 'tactical_cover';
        hitOfficer.handle.setPose('knockdown', 1);
        this.save.money += 95;
        persistSave(this.save);
        this.showToast('+Rs. 95', 'Officer downed · Cash dropped', 'green', 1.8);
      } else {
        hitOfficer.handle.setPose('hit', 1);
      }
      this.addWantedHeat(28, true, hitOfficer.x, hitOfficer.z);
      this.emitHud();
      return;
    }
    if (worldHit) {
      if (worldHit.kind === 'traffic' && worldHit.id) {
        const car = this.traffic.find((c) => c.id === worldHit.id);
        if (car) {
          car.stunTimer = 2.6;
          this.alertWitnesses(car.x, car.z, 44, true, 16);
        }
      } else if (worldHit.kind === 'police') {
        let cop = worldHit.id ? this.police.find((c) => c.id === worldHit.id && c.active) : undefined;
        if (!cop) {
          let bestD = 5.5;
          for (const c of this.police) {
            if (!c.active) continue;
            const d = Math.hypot(c.x - endPoint.x, c.z - endPoint.z);
            if (d < bestD) {
              bestD = d;
              cop = c;
            }
          }
        }
        if (cop) {
          const wasAlive = cop.hp > 0;
          cop.hp = Math.max(0, cop.hp - 34);
          this.weapons.registerTargetHit('Police Cruiser', cop.hp, cop.maxHp);
          this.audio.playHitConfirm();
          this.addWantedHeat(24, true);
          if (wasAlive && cop.hp <= 0) {
            cop.disabledTimer = 10;
            cop.speed = 0;
            cop.lightbar.update(false, 0);
            this.spawnBurst(cop.x, 1.3, cop.z, 0xf97316, 16, 6.5);
            this.spawnBurst(cop.x, 1.5, cop.z, 0x334155, 14, 5.2);
            this.showToast('Cruiser Disabled', 'Unit knocked out of chase', 'gold', 2.0);
          }
        } else {
          this.addWantedHeat(22, true);
        }
      } else if (worldHit.kind === 'prop') {
        this.physics.pushPropsNear(endPoint.x, endPoint.y, endPoint.z, aimDir.x * 16, aimDir.z * 16, 1.4);
      }
      this.spawnBurst(endPoint.x, endPoint.y, endPoint.z, 0xffd166, 6, 4.2);
    }
    this.emitHud();
  }

  private findNearestCombatTarget(maxDist: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestD = maxDist;
    for (const p of this.peds) {
      if (p.state === 'knockdown' || p.hp <= 0) continue;
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    for (const n of this.npcs) {
      if (n.state === 'knockdown' || n.hp <= 0) continue;
      const d = Math.hypot(n.x - this.px, n.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    for (const cop of this.police) {
      if (!cop.active) continue;
      for (const off of cop.officers) {
        if (off.dismountState === 'in_car' || off.hp <= 0) continue;
        const d = Math.hypot(off.x - this.px, off.z - this.pz);
        if (d < bestD) {
          bestD = d;
          best = { x: off.x, z: off.z };
        }
      }
    }
    return best;
  }

  private findNearestPedestrianInteract(maxDist: number): Pedestrian | null {
    let best: Pedestrian | null = null;
    let bestD = maxDist;
    for (const p of this.peds) {
      if (!p.handle.group.visible || p.state === 'knockdown' || p.hp <= 0) continue;
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  private damagePedestrian(p: Pedestrian, dmg: number, dirX: number, dirZ: number, push: number, heavy: boolean): void {
    p.hp = Math.max(0, p.hp - dmg);
    p.knockVx = dirX * push;
    p.knockVz = dirZ * push;
    this.weapons.registerTargetHit(p.name, p.hp, p.maxHp);
    this.spawnBurst(p.x, 1.1, p.z, 0xf5b31a, 5, 3.6);

    if (p.hp <= 0 || heavy) {
      p.state = 'knockdown';
      p.stateTimer = p.hp <= 0 ? 5.5 : 2.2;
      p.pendingHeat = 0; // Silenced witness cannot finish 15 call
      p.mood = p.personality === 'tough' || p.personality === 'police' ? 'angry' : 'scared';
      if (p.hp <= 0 && !p.droppedCash) {
        p.droppedCash = true;
        const drop = 40 + Math.floor(Math.random() * 110);
        this.save.money += drop;
        persistSave(this.save);
        this.showToast(`+Rs. ${drop}`, 'Dropped cash picked up', 'green', 1.6);
      }
      if (p.personality === 'police') this.addWantedHeat(28, true, p.x, p.z);
      else this.alertWitnesses(p.x, p.z, 34, false, 18);
      return;
    }

    p.hitTimer = 0.25;
    p.pendingHeat = 0;
    if (p.personality === 'tough' || p.personality === 'police') {
      p.state = 'fighting';
      p.mood = 'angry';
      p.stateTimer = 14;
      if (p.personality === 'police') this.addWantedHeat(26, true, p.x, p.z);
    } else {
      p.state = 'stunned';
      p.mood = 'scared';
      p.stateTimer = 0.45;
      p.fleeDirX = dirX;
      p.fleeDirZ = dirZ;
    }
  }

  private damageNpc(n: NpcEntity, dmg: number, dirX: number, dirZ: number, push: number, heavy: boolean): void {
    n.hp = Math.max(0, n.hp - dmg);
    n.knockVx = dirX * push;
    n.knockVz = dirZ * push;
    this.weapons.registerTargetHit(n.def.name, n.hp, n.maxHp);
    this.spawnBurst(n.x, 1.1, n.z, 0xf5b31a, 5, 3.6);
    n.mood = 'angry';
    if (n.hp <= 0 || heavy) {
      n.state = 'knockdown';
      n.stateTimer = n.hp <= 0 ? 5.0 : 2.1;
      this.alertWitnesses(n.x, n.z, 36, false, 20);
    } else {
      n.state = 'defending';
      n.stateTimer = 4.0;
      n.hitTimer = 0.25;
      this.alertWitnesses(n.x, n.z, 30, false, 14);
    }
  }

  private alertWitnesses(x: number, z: number, radius: number, gunshot: boolean, crimeHeat = 16): void {
    const nearCols = this.streamer.getExtraCollidersNear(x, z, radius + 12);
    const cols = nearCols.length > 0 ? this.city.colliders.concat(nearCols) : this.city.colliders;
    let reportersTriggered = 0;

    for (const p of this.peds) {
      if (!p.handle.group.visible || p.state === 'knockdown' || p.state === 'stunned' || p.hp <= 0) continue;
      const dx = p.x - x;
      const dz = p.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius || d < 0.1) continue;

      const seesIncident = hasLineOfSight(p.x, p.z, x, z, cols);
      if (p.personality === 'police') {
        if (seesIncident || (gunshot && d < 42)) {
          p.state = 'fighting';
          p.mood = 'angry';
          p.stateTimer = 16;
          this.addWantedHeat(Math.max(20, crimeHeat), true, x, z);
        }
        continue;
      }

      if (!seesIncident && !(gunshot && d < radius * 0.55)) continue;

      if (!p.reportedCrime && seesIncident && reportersTriggered < 2 && (gunshot || crimeHeat >= 15)) {
        p.state = 'reporting';
        p.mood = 'scared';
        p.stateTimer = 2.4;
        p.pendingHeat = Math.max(p.pendingHeat ?? 0, crimeHeat);
        p.fleeDirX = dx / d;
        p.fleeDirZ = dz / d;
        reportersTriggered++;
      } else if (gunshot || p.personality === 'timid' || p.personality === 'calm') {
        p.state = 'fleeing';
        p.mood = 'scared';
        p.stateTimer = 6.5;
        p.fleeDirX = dx / d;
        p.fleeDirZ = dz / d;
      }
    }

    if (reportersTriggered > 0 && this.wantedStars === 0) {
      this.showToast('Witness Dialing 15', 'Stop caller or escape area before dispatch', 'warn', 2.0);
    }
  }

  private updateCombat(dt: number): void {
    this.weapons.tickTimers(dt);
    const virtualAttack = Boolean(this.virtualInput.attack);
    const attackEdge = virtualAttack && !this.lastVirtualAttack;
    this.lastVirtualAttack = virtualAttack;

    if (this.activeVehicle || this.activeDialogue || this.mode !== 'playing' || this.lifeState !== 'alive') {
      this.weapons.isAiming = false;
      this.weapons.isBlocking = false;
      return;
    }

    const rmbHeld = this.mouseRightDown || Boolean(this.virtualInput.aim);
    this.weapons.isAiming = this.weapons.weaponId === 'pistol' && rmbHeld;
    this.weapons.isBlocking = this.weapons.weaponId === 'unarmed' && rmbHeld;

    if (attackEdge) this.triggerPrimaryAttack();
    if (this.weapons.weaponId === 'pistol' && (this.mouseLeftDown || virtualAttack) && !this.pointerJustLocked) {
      this.performShoot();
    }

    if (this.weapons.attackTimer > 0) {
      this.weapons.attackTimer -= dt;
      const progress = 1 - Math.max(0, this.weapons.attackTimer) / Math.max(0.05, this.weapons.attackDuration);
      if (!this.weapons.hitApplied && progress >= 0.42) {
        this.weapons.hitApplied = true;
        this.resolveMeleeHit();
      }
      const pose = this.weapons.comboStep === 3 ? 'kick' : this.weapons.comboStep === 2 ? 'punch2' : 'punch1';
      this.player.setPose(pose, progress);
    } else if (this.weapons.isReloading) {
      this.player.setPose('reload', 0.5);
    } else if (this.weapons.weaponId === 'pistol' && this.weapons.shootPoseTimer > 0) {
      this.player.setPose('shoot', 1);
      const aimDir = new THREE.Vector3();
      this.camera.getWorldDirection(aimDir);
      this.pHeading = Math.atan2(aimDir.x, aimDir.z);
    } else if (this.weapons.isAiming) {
      this.player.setPose('aim', 1);
      const aimDir = new THREE.Vector3();
      this.camera.getWorldDirection(aimDir);
      this.pHeading = Math.atan2(aimDir.x, aimDir.z);
    } else if (this.weapons.weaponId === 'pistol') {
      this.player.setPose('ready', 1);
    } else if (this.weapons.isBlocking) {
      this.player.setPose('block', 1);
    } else {
      this.player.setPose('none', 0);
    }
  }

  private updateNamedNpcs(dt: number): void {
    for (const n of this.npcs) {
      if (n.hitTimer > 0) n.hitTimer -= dt;
      if (n.attackCooldown > 0) n.attackCooldown -= dt;

      if (n.state === 'knockdown') {
        n.stateTimer -= dt;
        n.x += n.knockVx * dt;
        n.z += n.knockVz * dt;
        n.knockVx *= Math.max(0, 1 - dt * 5);
        n.knockVz *= Math.max(0, 1 - dt * 5);
        const col = this.resolveCircleColliders(n.x, n.z, 0.48);
        n.x = col.x;
        n.z = col.z;
        n.handle.setPose('knockdown', 1);
        if (n.stateTimer <= 0) {
          n.state = 'recovering';
          n.stateTimer = 0.7;
          n.hp = n.maxHp;
        }
      } else if (n.state === 'recovering') {
        n.stateTimer -= dt;
        n.handle.setPose('recover', 1 - Math.max(0, n.stateTimer) / 0.7);
        if (n.stateTimer <= 0) n.state = 'idle';
      } else if (n.state === 'talking' || n.state === 'defending') {
        n.stateTimer -= dt;
        n.heading = Math.atan2(this.px - n.x, this.pz - n.z);
        n.handle.setPose(n.state === 'defending' ? 'block' : 'talk', 0.5);
        if (n.stateTimer <= 0) {
          n.state = 'idle';
          n.mood = 'normal';
        }
      } else {
        const dist = Math.hypot(this.px - n.x, this.pz - n.z);
        if (dist < 6) {
          n.heading = Math.atan2(this.px - n.x, this.pz - n.z);
        }
        n.handle.setPose('none', 0);
      }

      n.handle.group.position.set(n.x, 0.18, n.z);
      n.handle.group.rotation.y = n.heading;
      n.marker.position.set(n.x, 2.55 + Math.sin(this.elapsed * 3) * 0.16, n.z);
      n.handle.updateAnimation(0, dt, true, this.elapsed);
    }
  }

  private resolveEntityCollisions(
    x: number,
    z: number,
    radius: number,
    ignorePedId?: string,
    ignoreNpcId?: string
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;
    // Parked + curb vehicles (exact oriented bounding box)
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      if (Math.abs(v.x - rx) > 10 || Math.abs(v.z - rz) > 10) continue;
      const sp = VEHICLE_SPECS[v.type];
      const hit = resolvePointAgainstVehicleOBB(rx, rz, radius, {
        x: v.x,
        z: v.z,
        heading: v.heading,
        halfW: sp.width * 0.49,
        halfL: sp.length * 0.49,
      });
      rx = hit.x;
      rz = hit.z;
    }
    // Moving traffic vehicles
    for (const t of this.traffic) {
      if (Math.abs(t.x - rx) > 10 || Math.abs(t.z - rz) > 10) continue;
      const sp = VEHICLE_SPECS[t.type];
      const hit = resolvePointAgainstVehicleOBB(rx, rz, radius, {
        x: t.x,
        z: t.z,
        heading: t.heading,
        halfW: sp.width * 0.49,
        halfL: sp.length * 0.49,
      });
      rx = hit.x;
      rz = hit.z;
    }
    // Active police cruisers
    for (const c of this.police) {
      if (!c.active || Math.abs(c.x - rx) > 10 || Math.abs(c.z - rz) > 10) continue;
      const hit = resolvePointAgainstVehicleOBB(rx, rz, radius, {
        x: c.x,
        z: c.z,
        heading: c.heading,
        halfW: 1.05,
        halfL: 2.35,
      });
      rx = hit.x;
      rz = hit.z;
    }
    // Pedestrians
    for (const p of this.peds) {
      if (!p.handle.group.visible || p.id === ignorePedId || p.state === 'knockdown') continue;
      const hit = resolveCapsuleSeparation(rx, rz, radius, { x: p.x, z: p.z, radius: 0.36 }, 0.7);
      rx = hit.x;
      rz = hit.z;
    }
    // Named NPCs
    for (const n of this.npcs) {
      if (n.id === ignoreNpcId || n.state === 'knockdown') continue;
      const hit = resolveCapsuleSeparation(rx, rz, radius, { x: n.x, z: n.z, radius: 0.38 }, 0.85);
      rx = hit.x;
      rz = hit.z;
    }
    return { x: rx, z: rz };
  }

  private syncPhysicsProxies(): void {
    if (!this.physics.ready) return;
    // Player capsule proxy (used for raycasts & world queries when on foot)
    this.physics.syncPlayerCapsule(this.activeVehicle === null, this.px, this.py, this.pz);

    // Nearest curb/parked vehicles that aren't already full dynamic Rapier vehicles
    const curbList: Array<{ key: string; x: number; z: number; heading: number; halfW: number; halfL: number; halfH: number }> = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || this.physics.hasVehicle(v.id)) continue;
      if (Math.hypot(v.x - this.px, v.z - this.pz) > 85) continue;
      const sp = VEHICLE_SPECS[v.type];
      curbList.push({
        key: v.id,
        x: v.x,
        z: v.z,
        heading: v.heading,
        halfW: sp.width * 0.48,
        halfL: sp.length * 0.48,
        halfH: sp.height * 0.48,
      });
      if (curbList.length >= 22) break;
    }
    this.physics.syncCurbVehicleProxies(curbList);

    // Active police cruisers
    const copList = this.police
      .filter((c) => c.active && Math.hypot(c.x - this.px, c.z - this.pz) < 110)
      .map((c) => ({
        key: c.id,
        x: c.x,
        z: c.z,
        heading: c.heading,
        halfW: 1.0,
        halfL: 2.3,
        halfH: 0.8,
      }));
    this.physics.syncPoliceProxies(copList);

    // Nearest pedestrians + named NPCs as Rapier capsule colliders
    const npcList: Array<{ key: string; x: number; y: number; z: number; radius: number; halfHeight: number }> = [];
    for (const n of this.npcs) {
      if (Math.hypot(n.x - this.px, n.z - this.pz) > 95) continue;
      npcList.push({ key: n.id, x: n.x, y: 0.18, z: n.z, radius: 0.36, halfHeight: 0.56 });
    }
    const nearPeds = this.peds
      .filter((p) => p.handle.group.visible && p.state !== 'knockdown')
      .map((p) => ({ p, d: Math.hypot(p.x - this.px, p.z - this.pz) }))
      .filter((it) => it.d < 80)
      .sort((a, b) => a.d - b.d)
      .slice(0, 26);
    for (const { p } of nearPeds) {
      npcList.push({ key: p.id, x: p.x, y: 0.18, z: p.z, radius: 0.34, halfHeight: 0.55 });
    }
    this.physics.syncNpcProxies(npcList);
  }

  public setVirtualInput(patch: Partial<VirtualInputState>): void {
    this.audio.unlock();
    Object.assign(this.virtualInput, patch);
    if (patch.jump) {
      this.jumpBufferTimer = 0.14;
    }
  }

  public resetVirtualInput(): void {
    this.virtualInput.moveX = 0;
    this.virtualInput.moveY = 0;
    this.virtualInput.throttle = false;
    this.virtualInput.brake = false;
    this.virtualInput.steerLeft = false;
    this.virtualInput.steerRight = false;
    this.virtualInput.handbrake = false;
    this.virtualInput.sprint = false;
    this.virtualInput.jump = false;
    this.virtualInput.horn = false;
    this.virtualInput.boost = false;
    this.virtualInput.attack = false;
    this.virtualInput.aim = false;
    this.virtualInput.throttleAmount = 0;
    this.virtualInput.brakeAmount = 0;
    this.lastVirtualAttack = false;
  }

  public rotateCameraBy(dx: number, dy = 0): void {
    const yawStep = dx * 0.0048 * this.mouseSensitivity;
    const pitchSign = this.invertMouseY ? -1 : 1;
    const pitchStep = dy * 0.0036 * this.mouseSensitivity * pitchSign;
    const minPitch = !this.activeVehicle && (this.weapons.weaponId === 'pistol' || this.weapons.isAiming) ? -0.38 : 0.04;
    this.camYaw -= yawStep;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + pitchStep, minPitch, 0.88);
    this.camYawVel = THREE.MathUtils.clamp(-yawStep * 24, -4.5, 4.5);
    this.camPitchVel = THREE.MathUtils.clamp(pitchStep * 24, -3.2, 3.2);
    this.camIdleTimer = 0;
  }

  public saveNow(): void {
    persistSave(this.save);
    this.showToast('Progress Saved', `Rs. ${this.save.money.toLocaleString()} · ${this.save.unlockedVehicles.length}/9 vehicles`, 'green', 2.4);
    this.emitHud();
  }

  public resetProgress(): void {
    this.save = clearSave();
    this.activeMission = null;
    this.beaconGroup.visible = false;
    this.pickups.forEach((p) => {
      p.collected = false;
      p.mesh.visible = true;
    });
    this.showToast('Progress Reset', 'Back in Saddar with Rs. 3,500', 'info', 2.6);
    this.emitHud();
  }

  public getSaveData(): SaveData {
    return this.save;
  }

  // ===== VEHICLE ENTRY / EXIT =====

  private findNearestVehicle(maxDist: number): ParkedVehicle | null {
    let best: ParkedVehicle | null = null;
    let bestD = Infinity;
    for (const v of this.vehicles) {
      const limit = v.type === 'boat' ? Math.max(maxDist, 34) : maxDist;
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < limit && d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestNpc(maxDist: number): NpcEntity | null {
    let best: NpcEntity | null = null;
    let bestD = maxDist;
    for (const n of this.npcs) {
      if (n.state === 'knockdown' || n.hp <= 0) continue;
      const d = Math.hypot(n.x - this.px, n.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  private enterVehicle(v: ParkedVehicle): void {
    this.activeVehicle = v;
    this.resetVirtualInput();
    this.weapons.resetForVehicle();
    this.player.setWeaponVisible(false);
    this.physics.setActiveVehicle(v.type === 'boat' ? null : v.id);
    this.physics.syncPlayerCapsule(false, this.px, this.py, this.pz);
    this.player.group.visible = false;
    v.handle.setDriverVisible?.(true);
    this.camYaw = 0;
    this.lastGear = 1;
    this.carPitch = 0;
    this.carRoll = 0;
    this.prevCarSpeed = v.speed;
    if (v.type !== 'boat') {
      this.lastSafeLandX = v.x;
      this.lastSafeLandY = Math.max(0, v.handle.group.position.y);
      this.lastSafeLandZ = v.z;
      this.lastSafeLandHeading = v.heading;
    }
    this.audio.playDoorToggle();
    const spec = VEHICLE_SPECS[v.type];
    const hint =
      v.type === 'boat'
        ? `${spec.urdu} · Sail the Arabian Sea & creeks · [E] Exit onto shore · [C] Cam`
        : `${spec.urdu} · Hold SHIFT for Sport Boost · [G] Lights · [C] Cam`;
    this.showToast(spec.name, hint, 'info', 2.8);
    this.emitHud();
  }

  private exitVehicle(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    const spec = VEHICLE_SPECS[v.type];
    // Safe multi-candidate exit probe so player never clips inside a wall or steps straight into water!
    const sideOffset = spec.width / 2 + 1.15;
    const rearOffset = spec.length / 2 + 1.25;
    const candidates: Array<[number, number]> = [
      [v.x + Math.cos(v.heading) * sideOffset, v.z - Math.sin(v.heading) * sideOffset], // left door
      [v.x - Math.cos(v.heading) * sideOffset, v.z + Math.sin(v.heading) * sideOffset], // right door
      [v.x - Math.sin(v.heading) * rearOffset, v.z - Math.cos(v.heading) * rearOffset], // rear bumper
      [v.x + Math.sin(v.heading) * rearOffset, v.z + Math.cos(v.heading) * rearOffset], // front bumper
    ];
    let ex = v.x;
    let ez = v.z;
    for (const [cx, cz] of candidates) {
      const check = this.resolveCircleColliders(cx, cz, 0.55);
      if (!check.hit) {
        ex = cx;
        ez = cz;
        break;
      }
    }
    // If exiting a boat over water, step cleanly onto the nearest dry land point so the player isn't trapped in water
    if (v.type === 'boat' && isPointInCoastalWater(ex, ez, 0)) {
      let foundShore = false;
      for (let r = 3; r <= 48 && !foundShore; r += 3) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const sx = v.x + Math.cos(ang) * r;
          const sz = v.z + Math.sin(ang) * r;
          if (!isPointInCoastalWater(sx, sz, 1.5)) {
            ex = sx;
            ez = sz;
            foundShore = true;
            break;
          }
        }
      }
      if (!foundShore) {
        ex = v.x;
        ez = Math.min(v.z, getCoastlineZ(v.x) - 4);
      }
    }
    this.px = ex;
    this.pz = v.type === 'boat' ? ez : Math.min(ez, getCoastlineZ(ex) - 4);
    const exitSurf = sampleFlyoverSurfaceY(this.px, this.pz, Math.max(0, v.handle.group.position.y));
    this.py = exitSurf.surfaceY;
    this.pvy = 0;
    this.grounded = true;
    this.pvx = 0;
    this.pvz = 0;
    this.pHeading = v.heading;
    this.player.group.position.set(this.px, this.py, this.pz);
    this.player.group.rotation.y = this.pHeading;
    this.player.group.visible = true;
    this.player.setWeaponVisible(this.weapons.weaponId === 'pistol');
    v.handle.setDriverVisible?.(false);
    v.handle.setBraking(false);
    v.handle.setReversing?.(false);
    v.handle.bodyTilt.rotation.set(0, 0, 0);
    this.bikeLean = 0;
    this.carPitch = 0;
    this.carRoll = 0;
    this.prevCarSpeed = 0;
    this.activeVehicle = null;
    this.resetVirtualInput();
    this.lastVehicleTelemetry = null;
    this.boosting = false;
    this.physics.setActiveVehicle(null);
    this.physics.syncPlayerCapsule(true, this.px, this.py, this.pz);
    this.audio.setHorn(false);
    this.audio.updateTireScreech(0);
    this.audio.updateWindAndSurface(0, false);
    this.audio.playDoorToggle();
    this.emitHud();
  }

  // ===== ENVIRONMENT & DAY/NIGHT =====

  private applyEnvironment(): void {
    const h = this.timeOfDay;
    // Compute daylight curve (0 = deep night, 1 = bright noon)
    const sunElev = Math.sin(((h - 6) / 12) * Math.PI);
    const dayFactor = THREE.MathUtils.clamp((sunElev + 0.15) / 0.85, 0, 1);
    const goldenFactor = Math.exp(-Math.pow((h - 17.6) / 1.5, 2)) + Math.exp(-Math.pow((h - 6.6) / 1.3, 2));
    const nightFactor = 1 - THREE.MathUtils.clamp((sunElev + 0.22) / 0.55, 0, 1);

    // Base sky & horizon colors (zero per-frame allocations)
    const nightSky = 0x0b1626;
    const daySky = this.weather === 'rain' ? 0x526170 : this.weather === 'haze' ? 0xc2b298 : 0xd2c4ae;
    const goldSky = 0xd89658;

    _skyColor.setHex(nightSky).lerp(_envTmp.setHex(daySky), dayFactor);
    _skyColor.lerp(_envTmp.setHex(goldSky), Math.min(1, goldenFactor) * (this.weather === 'rain' ? 0.22 : 0.76));

    _horizonColor.copy(_skyColor);
    if (this.weather === 'haze') _horizonColor.lerp(_envTmp.setHex(0xc2b298), 0.38);
    if (this.weather === 'rain') _horizonColor.lerp(_envTmp.setHex(0x3a4856), 0.36);

    this.scene.background = _horizonColor;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_horizonColor);
    const qualityFogBoost =
      this.graphicsSettings.viewDistance === 'near' ? 0.0018 : this.graphicsSettings.viewDistance === 'medium' ? 0.0005 : 0;
    fog.density =
      (this.weather === 'haze' ? 0.0072 : this.weather === 'rain' ? 0.0064 : nightFactor > 0.6 ? 0.0052 : 0.0034) +
      qualityFogBoost;

    // Dynamic exposure: hot Karachi noon ~1.05, warm sunset ~0.94, deep night ~0.72
    this.renderer.toneMappingExposure = THREE.MathUtils.clamp(
      0.72 + dayFactor * 0.33 - Math.min(1, goldenFactor) * 0.08,
      0.68,
      1.06
    );

    // Sun position arc
    const ang = ((h - 6) / 12) * Math.PI;
    const sx = Math.cos(ang) * 110;
    const sy = Math.max(18, Math.sin(ang) * 110);
    this.sunLight.position.set(this.px + sx, sy, this.pz + 42);
    this.sunLight.target.position.set(this.px, 0, this.pz);
    this._sunDir.set(sx, Math.max(6, Math.sin(ang) * 110), 42).normalize();

    _sunColor.setHex(0x7c97c2).lerp(_envTmp.setHex(0xfff0d2), dayFactor);
    _sunColor.lerp(_envTmp.setHex(0xffa858), Math.min(1, goldenFactor) * 0.72);
    this.sunLight.color.copy(_sunColor);
    this.sunLight.intensity = (0.32 + dayFactor * 2.35) * (this.weather === 'rain' ? 0.52 : 1);

    this.hemiLight.color.setHex(nightFactor > 0.5 ? 0x26395a : 0xffe4c2);
    this.hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x1a1714 : 0x6b5c4a);
    this.hemiLight.intensity = 0.40 + dayFactor * 0.56;
    this.fillLight.intensity = 0.20 + nightFactor * 0.24 + dayFactor * 0.24;

    const rainFactor = this.weather === 'rain' ? 1 : 0;
    const hazeFactor = this.weather === 'haze' ? 1 : 0;
    this.sky.update(this.elapsed, this._sunDir, dayFactor, Math.min(1, goldenFactor), nightFactor, rainFactor, hazeFactor);

    // Wet road specular shift during rain across all road surfaces
    this.city.setRainWetness(rainFactor);
    this.streamer.setRainWetness(rainFactor);
    this.city.setNightFactor(nightFactor);
    this.streamer.setNightFactor(nightFactor);

    // Vehicle headlights (honors manual G override!)
    const autoOn = nightFactor > 0.35 || this.weather === 'rain';
    const headlightsOn = this.headlightMode === 'on' ? true : this.headlightMode === 'off' ? false : autoOn;
    this.vehicles.forEach((v) => v.handle.setHeadlights(headlightsOn));
    this.traffic.forEach((t) => t.handle.setHeadlights(headlightsOn));

    // Rain visibility
    if (this.rainLines) this.rainLines.visible = this.weather === 'rain';
    this.audio.updateWeather(this.weather === 'rain', nightFactor > 0.55);
  }

  private updateSignals(dt: number): void {
    this.signalTimer += dt;
    // 16s full cycle: 6.5s NS green, 1.5s NS amber, 6.5s EW green, 1.5s EW amber
    const cycle = this.signalTimer % 16;
    if (cycle < 6.5) this.signalPhase = 0;
    else if (cycle < 8.0) this.signalPhase = 1;
    else if (cycle < 14.5) this.signalPhase = 2;
    else this.signalPhase = 3;

    for (const s of this.city.signals) {
      const isNS = s.axis === 'ns';
      const green = (isNS && this.signalPhase === 0) || (!isNS && this.signalPhase === 2);
      const amber = (isNS && this.signalPhase === 1) || (!isNS && this.signalPhase === 3);
      const red = !green && !amber;
      s.greenMat.emissiveIntensity = green ? 2.6 : 0;
      s.amberMat.emissiveIntensity = amber ? 2.6 : 0;
      s.redMat.emissiveIntensity = red ? 2.6 : 0;
    }
  }

  // ===== COLLISION RESOLUTION =====

  private isBlockedByWater(x: number, z: number, y: number, isBoat = false): boolean {
    if (isBoat) {
      return !isPointInCoastalWater(x, z, -1.5);
    }
    if (!isPointInCoastalWater(x, z, 0)) return false;
    // Allow land vehicles and players on foot to cross water safely on top of an elevated bridge deck!
    const surf = sampleFlyoverSurfaceY(x, z, y);
    if (surf.onElevatedDeck && (y >= 0.35 || surf.surfaceY >= 0.35)) {
      return false;
    }
    return true;
  }

  private notifyWaterBlocked(): void {
    if (this.waterWarnCooldown > 0) return;
    this.waterWarnCooldown = 2.6;
    this.showToast('Water Barrier', 'Only boats can go through water — use a bridge!', 'warn', 2.4);
  }

  private resolveCircleColliders(x: number, z: number, radius: number, entityY = 0): { x: number; z: number; hit: boolean } {
    // Allow free exploration across streamed Greater Karachi sectors while respecting the curved Arabian Sea coastline
    const maxLandZ = getCoastlineZ(x) - radius;
    const flyAtTarget = sampleFlyoverSurfaceY(x, z, entityY);
    const onBridge = flyAtTarget.onElevatedDeck && (entityY >= 0.35 || flyAtTarget.surfaceY >= 0.35);
    let nx = THREE.MathUtils.clamp(x, -2600, 2600);
    let nz = onBridge ? THREE.MathUtils.clamp(z, -2600, 2600) : THREE.MathUtils.clamp(z, -2600, maxLandZ);
    let hit = nx !== x || nz !== z;

    const checkList = (list: Array<{
      minX: number; maxX: number; minZ: number; maxZ: number;
      cx?: number; cz?: number; halfW?: number; halfD?: number; rotationY?: number;
      radius?: number; height?: number;
      isSolid: boolean; tag?: string;
    }>) => {
      for (const c of list) {
        if (!c.isSolid || c.tag === 'ocean') continue;
        // Skip ground-level piers/curbs when entity is elevated safely above them on a flyover deck
        if (entityY > 0.5 && typeof c.height === 'number' && entityY > c.height + 0.15) continue;
        // Fast AABB broadphase reject
        if (nx + radius < c.minX || nx - radius > c.maxX || nz + radius < c.minZ || nz - radius > c.maxZ) {
          continue;
        }
        // Smooth circular cylinder resolution for roundabout central islands & flyover piers
        if (typeof c.radius === 'number' && c.radius > 0 && typeof c.cx === 'number' && typeof c.cz === 'number') {
          const dx = nx - c.cx;
          const dz = nz - c.cz;
          const minDist = c.radius + radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            hit = true;
            if (distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              nx = c.cx + (dx / dist) * minDist;
              nz = c.cz + (dz / dist) * minDist;
            } else {
              nx = c.cx + minDist;
            }
          }
          continue;
        }
        // True Oriented Bounding Box (OBB) resolution for rotated OSM streetfront buildings!
        if (
          typeof c.cx === 'number' &&
          typeof c.cz === 'number' &&
          typeof c.halfW === 'number' &&
          typeof c.halfD === 'number' &&
          c.rotationY
        ) {
          const cosR = Math.cos(-c.rotationY);
          const sinR = Math.sin(-c.rotationY);
          const rx = nx - c.cx;
          const rz = nz - c.cz;
          const lx = rx * cosR + rz * sinR;
          const lz = -rx * sinR + rz * cosR;
          const clampedX = THREE.MathUtils.clamp(lx, -c.halfW, c.halfW);
          const clampedZ = THREE.MathUtils.clamp(lz, -c.halfD, c.halfD);
          const dx = lx - clampedX;
          const dz = lz - clampedZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < radius * radius) {
            hit = true;
            let nlx = lx;
            let nlz = lz;
            if (distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              nlx += (dx / dist) * push;
              nlz += (dz / dist) * push;
            } else {
              const dl = Math.abs(lx + c.halfW);
              const dr = Math.abs(c.halfW - lx);
              const dt = Math.abs(lz + c.halfD);
              const db = Math.abs(c.halfD - lz);
              const m = Math.min(dl, dr, dt, db);
              if (m === dl) nlx = -c.halfW - radius;
              else if (m === dr) nlx = c.halfW + radius;
              else if (m === dt) nlz = -c.halfD - radius;
              else nlz = c.halfD + radius;
            }
            const cosW = Math.cos(c.rotationY);
            const sinW = Math.sin(c.rotationY);
            nx = c.cx + nlx * cosW + nlz * sinW;
            nz = c.cz - nlx * sinW + nlz * cosW;
          }
          continue;
        }

        const closestX = THREE.MathUtils.clamp(nx, c.minX, c.maxX);
        const closestZ = THREE.MathUtils.clamp(nz, c.minZ, c.maxZ);
        const dx = nx - closestX;
        const dz = nz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          hit = true;
          if (distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            nx += (dx / dist) * push;
            nz += (dz / dist) * push;
          } else {
            const dl = Math.abs(nx - c.minX);
            const dr = Math.abs(c.maxX - nx);
            const dt = Math.abs(nz - c.minZ);
            const db = Math.abs(c.maxZ - nz);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) nx = c.minX - radius;
            else if (m === dr) nx = c.maxX + radius;
            else if (m === dt) nz = c.minZ - radius;
            else nz = c.maxZ + radius;
          }
        }
      }
    };

    checkList(this.city.colliders);
    checkList(this.streamer.getExtraCollidersNear(nx, nz, radius + 12));
    return { x: nx, z: nz, hit };
  }

  // ===== SIMULATION STEP =====

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = null;
    }

    // Gentle living animations even on Title screen
    this.city.updateOcean(this.elapsed);
    this.sky.mesh.position.set(this.px, 0, this.pz);
    this.streamer.update(this.px, this.pz, this.mode === 'playing');
    this.audio.updateOceanAmbience(getCoastlineZ(this.px) - this.pz);
    this.updateSignals(dt);
    this.updateTraffic(dt);
    this.updatePedestrians(dt);
    this.updatePickupsAndMarkers(dt);
    this.updateParticles(dt);
    this.updateRain(dt);

    // Day/night auto progression (~4 min full cycle), throttled to ~4 Hz to avoid redundant GPU uploads
    if (this.autoCycle && this.mode === 'playing') {
      this.timeOfDay = (this.timeOfDay + dt * 0.1) % 24;
      this.envUpdateTimer += dt;
      if (this.envUpdateTimer >= 0.25) {
        this.envUpdateTimer = 0;
        this.applyEnvironment();
      }
    }

    if (this.mode === 'title') {
      // Street-level golden-hour glide (~2.2m high) looking along Preedy Street shopfronts toward Empress Market
      const drift = Math.sin(this.elapsed * 0.14) * 9.0;
      // Preedy St heading vector from (0,0) -> (119.2, 28.8): (0.972, 0.235), normal (-0.235, 0.972)
      const baseT = 74 + drift;
      const cx = baseT * 0.972 - 2.6 * -0.235;
      const cz = baseT * 0.235 - 2.6 * 0.972;
      const cy = 2.2 + Math.sin(this.elapsed * 0.35) * 0.08;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(18 * 0.972 + 1.6 * -0.235, 3.1, 18 * 0.235 + 1.6 * 0.972);
      this.sky.mesh.position.set(cx, 0, cz);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      this.audio.updateEngine(false, 0, false);
      return;
    }

    if (this.mode === 'paused') {
      this.audio.updateSiren(false, 0, dt);
      return;
    }

    if (this.actionBannerTimer > 0) {
      this.actionBannerTimer -= dt;
      if (this.actionBannerTimer <= 0) this.actionBanner = null;
    }

    if (this.lifeState !== 'alive') {
      this.lifeTimer -= dt;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 3.5, dt);
      this.camera.updateProjectionMatrix();
      if (this.lifeTimer <= 0) this.finishRespawn();
      return;
    }

    // Hitstop pause for punchy heavy crashes
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    // Camera keyboard orbit (Q/E)
    if (this.keys.has('KeyQ')) {
      this.camYaw += dt * 1.9;
      this.camIdleTimer = 0;
    }
    if (this.keys.has('KeyE')) {
      this.camYaw -= dt * 1.9;
      this.camIdleTimer = 0;
    }
    if (!this.isDraggingCam && !this.pointerLocked) {
      // Smooth drag-orbit momentum/inertia decay
      this.camYaw += this.camYawVel * dt;
      const minPitch = !this.activeVehicle && (this.weapons.weaponId === 'pistol' || this.weapons.isAiming) ? -0.38 : 0.04;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + this.camPitchVel * dt, minPitch, 0.88);
      this.camYawVel = THREE.MathUtils.damp(this.camYawVel, 0, 7.5, dt);
      this.camPitchVel = THREE.MathUtils.damp(this.camPitchVel, 0, 7.5, dt);
      this.camIdleTimer += dt;
    }
    // Smooth damped mouse wheel zoom
    this.zoomOffset = THREE.MathUtils.damp(this.zoomOffset, this.targetZoomOffset, 10, dt);

    if (this.repairCooldown > 0) this.repairCooldown -= dt;
    this.updateDynamicPropRecycling(dt);
    this.updateCurbRecycling(dt);
    this.proxySyncTimer += dt;
    if (this.proxySyncTimer >= 0.08) {
      this.proxySyncTimer = 0;
      this.syncPhysicsProxies();
    }
    this.updateCombat(dt);
    this.updateNamedNpcs(dt);
    this.updatePolice(dt);
    this.updateStuntAndSpeedTraps(dt);
    this.updateActiveFare(dt);
    this.audio.tickRadio(dt, this.activeVehicle !== null && this.mode === 'playing');
    this.audio.tickAmbienceEvents(dt, this.activeVehicle !== null);
    if (!this.activeVehicle && !this.activeDialogue && this.wantedStars === 0 && !this.audio.isSpeaking()) {
      this.ambientTalkTimer -= dt;
      if (this.ambientTalkTimer <= 0) {
        const nearby = this.peds.find((p) => {
          const d = Math.hypot(p.x - this.px, p.z - this.pz);
          return d < 12 && p.state !== 'knockdown';
        });
        if (nearby) {
          const line = pickAmbientStreetLine(nearby.personality);
          void this.audio.speakNpcLine(line, voiceRoleForNpc(nearby.personality, nearby.mood), false);
          this.showToast(nearby.name, line, 'info', 2.8);
          this.ambientTalkTimer = 24 + Math.random() * 14;
        } else {
          this.ambientTalkTimer = 6;
        }
      }
    }
    this.updateRemotePlayers(dt);

    if (this.waterWarnCooldown > 0) this.waterWarnCooldown -= dt;
    // Gently bob all parked harbour speedboats on Arabian Sea waves
    for (const pv of this.vehicles) {
      if (pv.type === 'boat' && pv !== this.activeVehicle) {
        const wave = Math.sin(this.elapsed * 2.1 + pv.x * 0.05) * 0.11;
        pv.handle.group.position.set(pv.x, 0.08 + wave, pv.z);
        pv.handle.bodyTilt.rotation.x = Math.sin(this.elapsed * 1.4 + pv.z * 0.03) * 0.025;
        pv.handle.bodyTilt.rotation.z = Math.cos(this.elapsed * 1.6 + pv.x * 0.04) * 0.035;
      }
    }

    if (this.activeVehicle) {
      this.stamina = Math.min(100, this.stamina + dt * 16);
      this.stepDriving(dt, this.activeVehicle);
    } else {
      // Continuously step Rapier physics even when on foot so abandoned cars coast & props tumble!
      if (this.physics.ready) {
        const passRes = this.physics.step(dt, null);
        for (const pv of this.vehicles) {
          if (pv.type === 'boat') continue;
          if (this.physics.getVehicleRenderTransform(pv.id, passRes.alpha, _vec3A, _quatA)) {
            pv.handle.group.position.copy(_vec3A);
            pv.handle.group.quaternion.copy(_quatA);
            pv.x = _vec3A.x;
            pv.z = _vec3A.z;
          }
        }
      }
      this.stepOnFoot(dt);
    }

    this.updateMissionProgress(dt);
    this.updateCamera(dt);
  }

  private updateCurbRecycling(dt: number): void {
    this.curbRecycleTimer += dt;
    if (this.curbRecycleTimer < 3.5) return;
    this.curbRecycleTimer = 0;
    let edges: OsmRoadEdge[] | null = null;
    for (const v of this.vehicles) {
      if (!v.isCurbSpawn || v === this.activeVehicle) continue;
      if (Math.hypot(v.x - this.px, v.z - this.pz) > 290) {
        if (!edges) edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 230);
        if (edges.length === 0) return;
        const r = edges[Math.floor(Math.random() * edges.length)];
        const seg = Math.floor(Math.random() * Math.max(1, r.points.length - 1));
        const a = r.points[seg];
        const b = r.points[Math.min(r.points.length - 1, seg + 1)];
        const h = Math.atan2(b.x - a.x, b.z - a.z);
        const side = (r.width * 0.5 - 1.35) * (Math.random() > 0.5 ? 1 : -1);
        const nx = THREE.MathUtils.lerp(a.x, b.x, 0.25 + Math.random() * 0.5) + Math.cos(h) * side;
        const nz = THREE.MathUtils.lerp(a.z, b.z, 0.25 + Math.random() * 0.5) - Math.sin(h) * side;
        if (isPointInCoastalWater(nx, nz, 6)) continue;
        v.x = nx;
        v.z = nz;
        v.heading = h;
        v.handle.group.position.set(nx, 0, nz);
        v.handle.group.rotation.set(0, h, 0);
      }
    }
  }

  private choosePoliceSteerHeading(
    x: number,
    z: number,
    targetHeading: number,
    colliders: CityCollider[]
  ): number {
    const offsets = [0, 0.45, -0.45, 0.95, -0.95, 1.45, -1.45];
    const probeClear = (ang: number, dist: number): boolean => {
      const px = x + Math.sin(ang) * dist;
      const pz = z + Math.cos(ang) * dist;
      if (pz >= getCoastlineZ(px) - 5.5) return false;
      const r = 1.65;
      for (const c of colliders) {
        if (!c.isSolid || c.tag === 'ocean') continue;
        if (px + r < c.minX || px - r > c.maxX || pz + r < c.minZ || pz - r > c.maxZ) continue;
        return false;
      }
      return true;
    };

    for (const off of offsets) {
      const ang = targetHeading + off;
      if (probeClear(ang, 5.5) && probeClear(ang, 11.5)) {
        return ang;
      }
    }
    for (const off of offsets) {
      const ang = targetHeading + off;
      if (probeClear(ang, 5.5)) {
        return ang;
      }
    }
    return targetHeading + 1.5;
  }

  private releaseRoadblock(): void {
    for (const cop of this.police) {
      if (!cop.isRoadblock) continue;
      cop.isRoadblock = false;
      cop.active = false;
      cop.speed = 0;
      cop.handle.group.visible = false;
      cop.lightbar.update(false, 0);
      cop.officers.forEach((off) => {
        off.dismountState = 'in_car';
        off.handle.group.visible = false;
      });
    }
    if (this.spikestrip) {
      this.spikestrip.active = false;
      this.spikestrip.mesh.visible = false;
    }
    this.roadblockActive = false;
  }

  private trySpawnRoadblock(): void {
    if (this.roadblockActive || this.wantedStars < 4) return;
    // Pick two available units from the existing police pool
    const pool = this.police.filter((c) => !c.isRoadblock && (!c.active || c.disabledTimer > 0));
    const pair = pool.length >= 2 ? pool.slice(0, 2) : this.police.filter((c) => !c.isRoadblock).slice(-2);
    if (pair.length < 2) return;

    const fwdX = Math.sin(this.pHeading);
    const fwdZ = Math.cos(this.pHeading);
    const roads = this.osmStore.getRoadsInBounds(this.px - 110, this.px + 110, this.pz - 110, this.pz + 110);
    let best: { x: number; z: number; tx: number; tz: number; score: number } | null = null;

    for (const r of roads) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        const segDx = b.x - a.x;
        const segDz = b.z - a.z;
        const segLen = Math.hypot(segDx, segDz);
        if (segLen < 8) continue;
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const vx = mx - this.px;
        const vz = mz - this.pz;
        const d = Math.hypot(vx, vz);
        if (d < 70 || d > 92) continue;
        const dotFwd = (vx / d) * fwdX + (vz / d) * fwdZ;
        if (dotFwd < 0.4) continue;
        // Verify neither parked position lands inside a building
        const tx = segDx / segLen;
        const tz = segDz / segLen;
        const nx = -tz;
        const nz = tx;
        const c1x = mx - nx * 2.7;
        const c1z = mz - nz * 2.7;
        const c2x = mx + nx * 2.7;
        const c2z = mz + nz * 2.7;
        if (this.resolveCircleColliders(c1x, c1z, 1.5).hit) continue;
        if (this.resolveCircleColliders(c2x, c2z, 1.5).hit) continue;
        if (!best || dotFwd > best.score) {
          best = { x: mx, z: mz, tx, tz, score: dotFwd };
        }
      }
    }

    if (!best) return;
    const nx = -best.tz;
    const nz = best.tx;
    // Place two police cruisers nose-to-nose across the roadway perpendicular to road tangent
    const placements = [
      { x: best.x - nx * 2.7, z: best.z - nz * 2.7, heading: Math.atan2(nx, nz) },
      { x: best.x + nx * 2.7, z: best.z + nz * 2.7, heading: Math.atan2(-nx, -nz) },
    ];

    // Deploy physical tire spikestrip across the roadway
    const stripMesh = this.ensureSpikestripMesh();
    const stripDist = 8.5;
    const stripX = best.x - fwdX * stripDist;
    const stripZ = best.z - fwdZ * stripDist;
    stripMesh.position.set(stripX, 0.02, stripZ);
    stripMesh.rotation.y = Math.atan2(best.tx, best.tz) + Math.PI / 2;
    stripMesh.visible = true;
    this.spikestrip = { x: stripX, z: stripZ, heading: stripMesh.rotation.y, active: true, mesh: stripMesh };

    pair.forEach((cop, idx) => {
      const p = placements[idx];
      cop.x = p.x;
      cop.z = p.z;
      cop.lastX = p.x;
      cop.lastZ = p.z;
      cop.heading = p.heading;
      cop.speed = 0;
      cop.hp = cop.maxHp;
      cop.disabledTimer = 0;
      cop.stuckTimer = 0;
      cop.reverseTimer = 0;
      cop.ramCooldown = 2.0;
      cop.isRoadblock = true;
      cop.active = true;
      cop.handle.group.visible = true;
      cop.handle.group.position.set(p.x, 0, p.z);
      cop.handle.group.rotation.y = p.heading;
      cop.lightbar.update(true, this.elapsed);

      // Station armed tactical officers by the roadblock cruisers!
      cop.officers.forEach((off, offIdx) => {
        const offSide = offIdx === 0 ? 1 : -1;
        off.x = p.x + nx * (1.6 * offSide);
        off.z = p.z + nz * (1.6 * offSide);
        off.heading = Math.atan2(this.px - off.x, this.pz - off.z);
        off.dismountState = 'tactical_cover';
        off.handle.setPose('shoot', 1);
        off.handle.group.position.set(off.x, 0.18, off.z);
        off.handle.group.rotation.y = off.heading;
        off.handle.group.visible = true;
      });
    });
    this.roadblockActive = true;
    this.audio.playPoliceRadioChirp();
    const call = KARACHI_POLICE_RADIO_CALLS.roadblock_active;
    this.showToast(call.speaker, call.english, call.tone, 2.5);
    void this.audio.speakNpcLine(call.english, 'dispatch', true);
  }

  private updatePolice(dt: number): void {
    if (this.policeCommotionTimer > 0) {
      this.policeCommotionTimer = Math.max(0, this.policeCommotionTimer - dt);
    }
    if (this.wantedStars <= 0) {
      if (this.roadblockActive) this.releaseRoadblock();
      this.audio.updateSiren(false, 0, dt);
      return;
    }

    const tier = getPoliceTierConfig(this.wantedStars);
    this.policeSearchRadius = tier.searchRadius;

    // Realistic 15 radio dispatch mobilization delay before new cruisers arrive
    if (this.policeDispatchTimer > 0) {
      this.policeDispatchTimer = Math.max(0, this.policeDispatchTimer - dt);
    }
    if (this.policeDispatchTimer <= 0) {
      this.activatePoliceUnits();
    }
    if (this.wantedStars >= 4 && !this.roadblockActive && this.policeDispatchTimer <= 0) {
      this.trySpawnRoadblock();
    }

    const inVehicle = this.activeVehicle !== null;
    const playerCarSpd = inVehicle ? Math.abs(this.activeVehicle!.speed) : 0;
    const playerMakingCommotion = this.policeCommotionTimer > 0 || (inVehicle && playerCarSpd > 22);

    // Query nearby building colliders around player for true LoS blocking (hiding behind blocks breaks sight!)
    const playerExtraCols = this.streamer.getExtraCollidersNear(this.px, this.pz, 120);
    const losCols = playerExtraCols.length > 0 ? this.city.colliders.concat(playerExtraCols) : this.city.colliders;

    let closestDist = Infinity;
    let inSight = false;
    let activeUnitIdx = 0;

    // Foot cops in view also count as spotters (respecting building LoS!)
    for (const ped of this.peds) {
      if (ped.personality !== 'police' || ped.hp <= 0 || ped.state === 'knockdown') continue;
      if (
        canObserverSpotPlayer({
          observerX: ped.x,
          observerZ: ped.z,
          observerHeading: ped.heading,
          playerX: this.px,
          playerZ: this.pz,
          baseRange: tier.footRange,
          coneCosThreshold: -0.25,
          suspectUnknown: this.policeSuspectUnknown,
          playerMakingCommotion,
          colliders: losCols,
        })
      ) {
        inSight = true;
        this.policeLastKnownX = this.px;
        this.policeLastKnownZ = this.pz;
        this.policeSuspectUnknown = false;
        break;
      }
    }

    for (const cop of this.police) {
      if (!cop.active) continue;

      // Parked nose-to-nose roadblock unit (stationary, strobe on, armed tactical officers)
      if (cop.isRoadblock) {
        const rDist = Math.hypot(this.px - cop.x, this.pz - cop.z);
        closestDist = Math.min(closestDist, rDist);
        if (rDist < 78 && hasLineOfSight(cop.x, cop.z, this.px, this.pz, losCols)) {
          inSight = true;
          this.policeLastKnownX = this.px;
          this.policeLastKnownZ = this.pz;
          this.policeSuspectUnknown = false;
        }
        cop.speed = 0;
        cop.handle.group.position.set(cop.x, 0, cop.z);
        cop.handle.group.rotation.y = cop.heading;
        cop.lightbar.update(true, this.elapsed);

        // Roadblock officers engage suspect if within tactical range
        for (const off of cop.officers) {
          if (off.hp <= 0) continue;
          const offDist = Math.hypot(this.px - off.x, this.pz - off.z);
          off.heading = Math.atan2(this.px - off.x, this.pz - off.z);
          off.handle.group.rotation.y = off.heading;
          off.handle.group.position.set(off.x, 0.18, off.z);
          if (off.attackCooldown > 0) off.attackCooldown -= dt;
          if (offDist < 32 && off.attackCooldown <= 0 && hasLineOfSight(off.x, off.z, this.px, this.pz, losCols)) {
            off.attackCooldown = 1.35 + Math.random() * 0.75;
            off.handle.setPose('shoot', 0.9);
            this.audio.playGunshot();
            const muzzleX = off.x + Math.sin(off.heading) * 0.6;
            const muzzleY = 1.25;
            const muzzleZ = off.z + Math.cos(off.heading) * 0.6;
            this.spawnBurst(muzzleX, muzzleY, muzzleZ, 0xffd166, 3, 2.5);
            this.weapons.triggerMuzzleVfx(
              new THREE.Vector3(muzzleX, muzzleY, muzzleZ),
              new THREE.Vector3(this.px, 1.1, this.pz)
            );
            if (Math.random() < (inVehicle ? 0.38 : 0.55)) {
              this.applyPlayerDamage(inVehicle ? 4 : 7);
            }
          }
        }
        continue;
      }

      // Disabled / smoking cruiser waiting to clear
      if (cop.disabledTimer > 0) {
        cop.disabledTimer -= dt;
        cop.speed = THREE.MathUtils.damp(cop.speed, 0, 5.0, dt);
        cop.lightbar.update(false, 0);
        if (Math.random() < dt * 7) {
          this.spawnBurst(cop.x, 1.15, cop.z, Math.random() < 0.25 ? 0xf97316 : 0x334155, 2, 2.2);
        }
        // Officers dismount from disabled cruiser and fight from cover
        for (const off of cop.officers) {
          if (off.hp <= 0) continue;
          if (off.dismountState === 'in_car') {
            off.dismountState = 'tactical_cover';
            const side = off.role === 'driver' ? -1.6 : 1.6;
            off.x = cop.x + Math.cos(cop.heading) * side;
            off.z = cop.z - Math.sin(cop.heading) * side;
            off.handle.group.position.set(off.x, 0.18, off.z);
            off.handle.group.visible = true;
          }
          const offDist = Math.hypot(this.px - off.x, this.pz - off.z);
          off.heading = Math.atan2(this.px - off.x, this.pz - off.z);
          off.handle.group.rotation.y = off.heading;
          if (off.attackCooldown > 0) off.attackCooldown -= dt;
          if (offDist < 30 && off.attackCooldown <= 0 && hasLineOfSight(off.x, off.z, this.px, this.pz, losCols)) {
            off.attackCooldown = 1.4 + Math.random() * 0.7;
            off.handle.setPose('shoot', 0.9);
            this.audio.playGunshot();
            const muzzleX = off.x + Math.sin(off.heading) * 0.6;
            const muzzleY = 1.25;
            const muzzleZ = off.z + Math.cos(off.heading) * 0.6;
            this.spawnBurst(muzzleX, muzzleY, muzzleZ, 0xffd166, 3, 2.5);
            this.weapons.triggerMuzzleVfx(
              new THREE.Vector3(muzzleX, muzzleY, muzzleZ),
              new THREE.Vector3(this.px, 1.1, this.pz)
            );
            if (Math.random() < (inVehicle ? 0.38 : 0.55)) {
              this.applyPlayerDamage(inVehicle ? 4 : 7);
            }
          }
        }
        if (cop.disabledTimer <= 0) {
          cop.active = false;
          cop.hp = cop.maxHp;
          cop.speed = 0;
          cop.handle.group.visible = false;
          cop.officers.forEach((off) => {
            off.dismountState = 'in_car';
            off.handle.group.visible = false;
          });
        }
        continue;
      }

      const unitIdx = activeUnitIdx++;
      const dx = this.px - cop.x;
      const dz = this.pz - cop.z;
      const dist = Math.hypot(dx, dz);
      closestDist = Math.min(closestDist, dist);

      // True building-occluded Line-of-Sight check + search cone
      const copExtraCols = this.streamer.getExtraCollidersNear(cop.x, cop.z, 35);
      const copCols = copExtraCols.length > 0 ? losCols.concat(copExtraCols) : losCols;
      const copSeesPlayer = canObserverSpotPlayer({
        observerX: cop.x,
        observerZ: cop.z,
        observerHeading: cop.heading,
        playerX: this.px,
        playerZ: this.pz,
        baseRange: inVehicle ? tier.sightRange : tier.footRange * 1.15,
        coneCosThreshold: this.wantedEvading ? 0.42 : -0.15,
        suspectUnknown: this.policeSuspectUnknown,
        playerMakingCommotion,
        colliders: copCols,
      });

      if (copSeesPlayer) {
        inSight = true;
        this.policeLastKnownX = this.px;
        this.policeLastKnownZ = this.pz;
        this.policeSuspectUnknown = false;
        if (this.activeVehicle) {
          this.policeHotVehicleId = this.activeVehicle.id;
          this.policeHotVehicleLabel = describeVehicleApb(this.activeVehicle.type, this.activeVehicle.color);
        }
      }

      // Relocate units that drifted too far from the active Search Perimeter onto arterial roads
      const distToLkp = Math.hypot(cop.x - this.policeLastKnownX, cop.z - this.policeLastKnownZ);
      const maxLagDist = Math.max(165, this.policeSearchRadius + 85);
      if (dist > maxLagDist && distToLkp > maxLagDist) {
        const respawn = this.findSafePoliceSpawn(72, 145, cop.id);
        if (respawn) {
          cop.x = respawn.x;
          cop.z = respawn.z;
          cop.lastX = respawn.x;
          cop.lastZ = respawn.z;
          cop.heading = Math.atan2(this.policeLastKnownX - cop.x, this.policeLastKnownZ - cop.z);
          cop.stuckTimer = 0;
          cop.reverseTimer = 0;
          cop.speed = 14;
          cop.navWaypoints = [];
          cop.navWaypointIndex = 0;
        }
      }

      // Tactical Pursuit (PIT / Intercept / Flank) when spotted OR Grid Search Sweep around LKP when hidden
      const tacticalTarget = computePolicePursuitTarget({
        unitIndex: unitIdx,
        copX: cop.x,
        copZ: cop.z,
        playerX: this.px,
        playerZ: this.pz,
        playerHeading: this.pHeading,
        playerSpeed: inVehicle ? this.activeVehicle!.speed : Math.hypot(this.pvx, this.pvz),
        inVehicle,
        lastKnownX: this.policeLastKnownX,
        lastKnownZ: this.policeLastKnownZ,
        searchRadius: this.policeSearchRadius,
        spotted: inSight || copSeesPlayer,
        allowPit: tier.allowPit,
        elapsed: this.elapsed,
      });

      cop.tacticalRole = tacticalTarget.mode;
      if (cop.navTimer > 0) cop.navTimer -= dt;
      if (cop.radioCooldown > 0) cop.radioCooldown -= dt;

      // RoadGraph Navigation for distant cruisers: route along street grid rather than cutting across buildings
      let pursuitTx = tacticalTarget.tx;
      let pursuitTz = tacticalTarget.tz;

      if ((dist > 38 || !inSight) && this.osmStore) {
        if (cop.navWaypoints.length === 0 || cop.navWaypointIndex >= cop.navWaypoints.length || cop.navTimer <= 0) {
          cop.navTimer = 2.0;
          const roadPt = this.osmStore.findNearestRoadPoint(cop.x, cop.z);
          const tgtRoadPt = this.osmStore.findNearestRoadPoint(tacticalTarget.tx, tacticalTarget.tz);
          cop.navWaypoints = [
            { x: roadPt.x, z: roadPt.z },
            { x: (roadPt.x + tgtRoadPt.x) * 0.5, z: (roadPt.z + tgtRoadPt.z) * 0.5 },
            { x: tgtRoadPt.x, z: tgtRoadPt.z },
          ];
          cop.navWaypointIndex = 0;
        }

        const currWp = cop.navWaypoints[cop.navWaypointIndex];
        if (currWp) {
          const wpDist = Math.hypot(cop.x - currWp.x, cop.z - currWp.z);
          if (wpDist < 7.5 && cop.navWaypointIndex < cop.navWaypoints.length - 1) {
            cop.navWaypointIndex++;
          }
          pursuitTx = currWp.x;
          pursuitTz = currWp.z;
        }
      } else {
        cop.navWaypoints = [];
        cop.navWaypointIndex = 0;
      }

      const targetHeading = Math.atan2(pursuitTx - cop.x, pursuitTz - cop.z);
      const steerHeading =
        cop.reverseTimer > 0
          ? cop.heading + 0.9
          : this.choosePoliceSteerHeading(cop.x, cop.z, targetHeading, copCols);

      let diff = steerHeading - cop.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      cop.heading += diff * Math.min(1, dt * (cop.reverseTimer > 0 ? 3.2 : 4.8));

      // Frontal Box Lead check: unit 0 overtakes and acts as rolling roadblock
      const fwdDx = cop.x - this.px;
      const fwdDz = cop.z - this.pz;
      const fwdDot = fwdDx * Math.sin(this.pHeading) + fwdDz * Math.cos(this.pHeading);
      const isBoxLeading = tacticalTarget.mode === 'box_lead' && fwdDot > 3.0 && dist < 14;

      if (isBoxLeading && cop.radioCooldown <= 0) {
        cop.radioCooldown = 8.5;
        this.audio.playPoliceRadioChirp();
        const call = KARACHI_POLICE_RADIO_CALLS.box_front;
        this.showToast(call.speaker, call.english, call.tone, 2.2);
        void this.audio.speakNpcLine(call.english, 'dispatch', true);
      }

      // Realistic speed scaling by tier & role so fast cars and smart driving can escape
      const maxCopSpd = tier.cruiserMaxSpeedMs * tacticalTarget.speedScale;
      const stopDist = inVehicle ? 4.4 : 5.4;
      const isSearching = tacticalTarget.mode === 'search';
      const shouldStop = !isSearching && dist < stopDist && (!inVehicle || playerCarSpd < 3.0);
      let desiredSpd =
        cop.reverseTimer > 0
          ? -7.5
          : shouldStop
            ? 0
            : isSearching
              ? maxCopSpd
              : Math.min(maxCopSpd, dist * 0.95 + (inVehicle ? 11.5 : 6.0));

      if (isBoxLeading && inVehicle) {
        desiredSpd = Math.max(2.0, playerCarSpd * 0.7);
      }
      cop.speed = THREE.MathUtils.damp(cop.speed, desiredSpd, inVehicle && dist > 22 ? 4.6 : 3.2, dt);

      if (cop.reverseTimer > 0) {
        cop.reverseTimer -= dt;
      }

      const nx = cop.x + Math.sin(cop.heading) * cop.speed * dt;
      const nz = cop.z + Math.cos(cop.heading) * cop.speed * dt;
      const col = this.resolveCircleColliders(nx, nz, 1.35);
      let rx = col.x;
      let rz = col.z;

      if (col.hit && cop.reverseTimer <= 0) {
        cop.speed *= 0.35;
      }

      // Separate from other active police cruisers so units don't stack
      for (const other of this.police) {
        if (!other.active || other === cop) continue;
        const sep = resolveCapsuleSeparation(rx, rz, 2.1, { x: other.x, z: other.z, radius: 2.1 }, 0.5);
        if (sep.hit) {
          rx = sep.x;
          rz = sep.z;
          cop.speed *= 0.72;
        }
      }

      // Deflect off parked vehicles and moving traffic
      for (const v of this.vehicles) {
        if (v === this.activeVehicle) continue;
        const sp = VEHICLE_SPECS[v.type];
        const hitV = resolvePointAgainstVehicleOBB(rx, rz, 1.45, {
          x: v.x,
          z: v.z,
          heading: v.heading,
          halfW: sp.width * 0.48,
          halfL: sp.length * 0.48,
        });
        if (hitV.hit) {
          rx = hitV.x;
          rz = hitV.z;
          cop.speed *= 0.6;
        }
      }
      for (const t of this.traffic) {
        const hitT = resolvePointAgainstVehicleOBB(rx, rz, 1.45, {
          x: t.x,
          z: t.z,
          heading: t.heading,
          halfW: 1.0,
          halfL: 2.25,
        });
        if (hitT.hit) {
          rx = hitT.x;
          rz = hitT.z;
          cop.speed *= 0.65;
        }
      }

      // Deflect off the player's vehicle OBB so cruisers never clip inside the chassis
      if (this.activeVehicle) {
        const av = this.activeVehicle;
        const asp = VEHICLE_SPECS[av.type];
        const hitP = resolvePointAgainstVehicleOBB(rx, rz, 1.55, {
          x: av.x,
          z: av.z,
          heading: av.heading,
          halfW: asp.width * 0.52,
          halfL: asp.length * 0.52,
        });
        if (hitP.hit) {
          rx = hitP.x;
          rz = hitP.z;
          cop.speed *= 0.55;
        }
      }

      const finalCol = this.resolveCircleColliders(rx, rz, 1.35);
      cop.x = finalCol.x;
      cop.z = finalCol.z;

      // Detect stuck cruisers and back out cleanly
      if (dist > stopDist + 2.5 && cop.reverseTimer <= 0) {
        cop.stuckTimer += dt;
        if (cop.stuckTimer >= 1.1) {
          const moved = Math.hypot(cop.x - cop.lastX, cop.z - cop.lastZ);
          cop.lastX = cop.x;
          cop.lastZ = cop.z;
          cop.stuckTimer = 0;
          if (moved < 0.75) {
            cop.reverseTimer = 0.9;
          }
        }
      } else if (cop.reverseTimer <= 0) {
        cop.stuckTimer = 0;
        cop.lastX = cop.x;
        cop.lastZ = cop.z;
      }

      cop.wheelSpin += cop.speed * dt * 2.4;
      cop.handle.wheels.forEach((w) => (w.rotation.x = cop.wheelSpin));
      cop.handle.group.position.set(cop.x, 0, cop.z);
      cop.handle.group.rotation.y = cop.heading;
      cop.lightbar.update(true, this.elapsed);

      // Contact & PIT Spinout resolution
      if (cop.ramCooldown > 0) cop.ramCooldown -= dt;
      const isPitMode = tacticalTarget.mode === 'pit_left' || tacticalTarget.mode === 'pit_right';
      const contactDist = this.activeVehicle ? 4.8 : 3.2;

      if (dist < contactDist && cop.ramCooldown <= 0 && cop.speed > 4.0) {
        cop.ramCooldown = 1.8;
        this.audio.playImpact(0.75);

        if (this.activeVehicle && isPitMode && playerCarSpd > 4.5) {
          // Tactical PIT spinout against suspect vehicle
          this.audio.playTireScreech();
          if (cop.radioCooldown <= 0) {
            cop.radioCooldown = 7.0;
            this.audio.playPoliceRadioChirp();
            const call = KARACHI_POLICE_RADIO_CALLS.pit_spin;
            this.showToast(call.speaker, call.english, call.tone, 2.2);
            void this.audio.speakNpcLine(call.english, 'dispatch', true);
          }
          const isLeft = tacticalTarget.mode === 'pit_left';
          const spinDir = isLeft ? 1 : -1;
          const latX = Math.cos(this.pHeading) * spinDir;
          const latZ = -Math.sin(this.pHeading) * spinDir;

          if (this.physics.ready) {
            this.physics.nudgeVehicle(this.activeVehicle.id, latX, latZ, 4.5);
            this.physics.spinVehicle(this.activeVehicle.id, spinDir * 3.2);
          }
          this.activeVehicle.heading += spinDir * 0.35;
          this.activeVehicle.speed *= 0.62;

          this.cameraShake = Math.max(this.cameraShake, 0.42);
          this.applyPlayerDamage(8);
          this.spawnBurst(this.px, 0.6, this.pz, 0xffa500, 8, 4);
          this.spawnBurst(this.px, 0.3, this.pz, 0xd1d5db, 6, 2.5);
        } else {
          // Standard contact bump
          this.applyPlayerDamage(this.activeVehicle ? 6 : 14);
          if (this.activeVehicle && this.physics.ready && dist > 0.05) {
            this.physics.nudgeVehicle(this.activeVehicle.id, dx / dist, dz / dist, Math.min(5.8, cop.speed * 0.24));
          }
          this.cameraShake = Math.max(this.cameraShake, 0.25);
          this.spawnBurst(this.px, 0.9, this.pz, 0x3b82f6, 6, 4);
        }
      }

      // Tactical Dismounted Officers & Engagement loop
      const mustDismount = shouldOfficersDismount(
        dist,
        playerCarSpd,
        inVehicle,
        cop.speed,
        cop.disabledTimer > 0
      );

      for (const off of cop.officers) {
        if (off.hp <= 0) {
          off.handle.setPose('knockdown', 1);
          off.handle.group.position.set(off.x, 0.05, off.z);
          continue;
        }

        if (mustDismount) {
          if (off.dismountState === 'in_car') {
            off.dismountState = 'tactical_cover';
            const side = off.role === 'driver' ? -1.6 : 1.6;
            off.x = cop.x + Math.cos(cop.heading) * side;
            off.z = cop.z - Math.sin(cop.heading) * side;
            off.heading = Math.atan2(this.px - off.x, this.pz - off.z);
            off.handle.group.position.set(off.x, 0.18, off.z);
            off.handle.group.rotation.y = off.heading;
            off.handle.group.visible = true;
            off.handle.setPose('shoot', 1);
            this.audio.playDoorToggle();

            if (cop.radioCooldown <= 0) {
              cop.radioCooldown = 7.5;
              this.audio.playPoliceRadioChirp();
              const call = KARACHI_POLICE_RADIO_CALLS.officers_dismount;
              this.showToast(call.speaker, call.english, call.tone, 2.3);
              void this.audio.speakNpcLine(call.english, 'dispatch', true);
            }
          }

          const offDist = Math.hypot(this.px - off.x, this.pz - off.z);
          off.heading = Math.atan2(this.px - off.x, this.pz - off.z);
          off.handle.group.rotation.y = off.heading;

          // Remount if player drove far away and cruiser is active
          if (offDist > 32 && cop.disabledTimer <= 0 && !cop.isRoadblock) {
            off.dismountState = 'in_car';
            off.handle.group.visible = false;
          } else {
            // Tactical advance towards suspect between 12m and 28m
            if (offDist > 12) {
              const offSpd = 3.2;
              const moveH = off.heading;
              const nOx = off.x + Math.sin(moveH) * offSpd * dt;
              const nOz = off.z + Math.cos(moveH) * offSpd * dt;
              const colOff = this.resolveCircleColliders(nOx, nOz, 0.4);
              off.x = colOff.x;
              off.z = colOff.z;
              off.handle.updateAnimation(offSpd, dt, true, this.elapsed);
            } else {
              off.handle.setPose('shoot', 1);
              off.handle.updateAnimation(0, dt, true, this.elapsed);
            }
            off.handle.group.position.set(off.x, 0.18, off.z);

            // Tactical weapons firing
            if (off.attackCooldown > 0) off.attackCooldown -= dt;
            if (offDist < 30 && off.attackCooldown <= 0 && (inSight || offDist < 16)) {
              off.attackCooldown = 1.25 + Math.random() * 0.75;
              off.handle.setPose('shoot', 0.9);
              this.audio.playGunshot();
              const muzzleX = off.x + Math.sin(off.heading) * 0.6;
              const muzzleY = 1.25;
              const muzzleZ = off.z + Math.cos(off.heading) * 0.6;
              this.spawnBurst(muzzleX, muzzleY, muzzleZ, 0xffd166, 3, 2.5);
              this.weapons.triggerMuzzleVfx(
                new THREE.Vector3(muzzleX, muzzleY, muzzleZ),
                new THREE.Vector3(this.px + (Math.random() - 0.5) * 0.5, 1.1, this.pz + (Math.random() - 0.5) * 0.5)
              );

              const hitRoll = Math.random() < (inVehicle ? 0.38 : 0.55);
              if (hitRoll) {
                this.applyPlayerDamage(inVehicle ? 4 : 7);
              }
            }
          }
        } else if (off.dismountState !== 'in_car') {
          const offDist = Math.hypot(this.px - off.x, this.pz - off.z);
          if (offDist > 25 && cop.disabledTimer <= 0 && !cop.isRoadblock) {
            off.dismountState = 'in_car';
            off.handle.group.visible = false;
          }
        }
      }
    }

    // GTA 6 Hot-Vehicle Ditch / Vehicle-Swap mechanic while out of police sight!
    if (!inSight && this.policeHotVehicleId) {
      if (this.activeVehicle && this.activeVehicle.id !== this.policeHotVehicleId) {
        if (!this.policeSuspectUnknown) {
          this.policeSuspectUnknown = true;
          this.showActionBanner(
            'Vehicle Swapped',
            'Police searching for previous APB — dodge radar cones',
            'cyan',
            2.6
          );
        }
      } else if (!this.activeVehicle) {
        const hotVeh = this.vehicles.find((v) => v.id === this.policeHotVehicleId);
        if (!hotVeh || Math.hypot(this.px - hotVeh.x, this.pz - hotVeh.z) > 22) {
          if (!this.policeSuspectUnknown) {
            this.policeSuspectUnknown = true;
            this.showToast('Suspect Profile Broken', 'Ditched flagged vehicle — stay out of patrol cones', 'info', 2.4);
          }
        }
      } else if (this.policeSuspectUnknown && this.activeVehicle.id === this.policeHotVehicleId) {
        // Getting back into the reported getaway car inside the zone alerts patrols if nearby
        this.policeSuspectUnknown = false;
      }
    }

    if (this.physics.ready) {
      const copList = this.police
        .filter((c) => c.active && Math.hypot(c.x - this.px, c.z - this.pz) < 120)
        .map((c) => ({
          key: c.id,
          x: c.x,
          z: c.z,
          heading: c.heading,
          halfW: 1.0,
          halfL: 2.3,
          halfH: 0.8,
        }));
      this.physics.syncPoliceProxies(copList);
    }

    const closeness = THREE.MathUtils.clamp(1 - closestDist / 120, 0, 1);
    this.audio.updateSiren(true, closeness, dt);

    // Busting when pinned slowly at lower heat without fighting back
    const playerSpd = this.activeVehicle ? Math.abs(this.activeVehicle.speed) : Math.hypot(this.pvx, this.pvz);
    const activelyFighting = this.weapons.shootPoseTimer > 0 || this.weapons.attackTimer > 0;
    const bustThreshold = this.wantedStars <= 2 ? 2.1 : 2.9;
    if (closestDist < 5.2 && playerSpd < 1.6 && !activelyFighting && (inSight || closestDist < 3.8)) {
      this.bustAccum += dt;
      if (this.bustAccum >= bustThreshold) {
        this.triggerWastedOrBusted('busted');
        return;
      }
    } else {
      this.bustAccum = Math.max(0, this.bustAccum - dt * 1.4);
    }

    // Dispatch Radio Announcements on Visual Acquired / Lost
    if (inSight && !this.policeHadVisual) {
      this.policeHadVisual = true;
      this.audio.playPoliceRadioChirp();
      const call = KARACHI_POLICE_RADIO_CALLS.dispatch_spotted;
      this.showToast(call.speaker, call.english, call.tone, 2.4);
      void this.audio.speakNpcLine(call.english, 'dispatch', true);
    } else if (!inSight && this.policeHadVisual) {
      this.policeHadVisual = false;
      this.audio.playPoliceRadioChirp();
      const call = KARACHI_POLICE_RADIO_CALLS.lost_visual;
      this.showToast(call.speaker, call.english, call.tone, 2.4);
      void this.audio.speakNpcLine(call.english, 'dispatch', true);
    }

    // Physical tire spikestrip collision at roadblocks
    if (this.spikestrip?.active && this.activeVehicle) {
      const spikeDist = Math.hypot(this.activeVehicle.x - this.spikestrip.x, this.activeVehicle.z - this.spikestrip.z);
      if (spikeDist < 4.2) {
        this.spikestrip.active = false;
        this.spikestrip.mesh.visible = false;
        this.audio.playTireScreech();
        this.audio.playImpact(0.9);
        this.cameraShake = Math.max(this.cameraShake, 0.55);
        this.spawnBurst(this.activeVehicle.x, 0.4, this.activeVehicle.z, 0xff5533, 10, 5);
        this.spawnBurst(this.activeVehicle.x, 0.2, this.activeVehicle.z, 0x888888, 8, 3);
        this.activeVehicle.speed *= 0.25;
        this.applyPlayerDamage(12);
        this.showActionBanner('TIRES SPIKED!', 'Spikestrip shredded tires — vehicle speed crippled', 'red', 3.0);
      }
    }

    if (inSight) {
      this.wantedEvading = false;
      this.wantedEvadeTimer = tier.evadeSeconds;
    } else {
      this.wantedEvading = true;
      const distOutLkp = Math.hypot(this.px - this.policeLastKnownX, this.pz - this.policeLastKnownZ);
      const evadeRate =
        (this.policeSuspectUnknown ? 1.75 : 1.0) * (distOutLkp > this.policeSearchRadius * 1.15 ? 1.35 : 1.0);
      this.wantedEvadeTimer -= dt * evadeRate;
      if (this.roadblockActive && this.wantedStars < 4) {
        this.releaseRoadblock();
      }
      if (this.wantedEvadeTimer <= 0) {
        this.showActionBanner('Escaped!', `Evaded ${this.wantedStars}★ police perimeter`, 'green', 2.8);
        this.clearWantedStars(true);
      }
    }
  }

  private updateStuntAndSpeedTraps(dt: number): void {
    // Speed traps
    for (const trap of this.speedTraps) {
      if (trap.cooldown > 0) {
        trap.cooldown -= dt;
        trap.flashMat.color.setHex(trap.cooldown > 2.6 ? 0xffffff : 0x38bdf8);
      }
      if (!this.activeVehicle || trap.cooldown > 0) continue;
      const d = Math.hypot(this.px - trap.x, this.pz - trap.z);
      if (d < 11.5) {
        const kmh = Math.round(Math.abs(this.activeVehicle.speed) * 3.6);
        if (kmh >= trap.targetKmh) {
          trap.cooldown = 3.2;
          const prev = this.save.speedTrapRecords[trap.id] ?? 0;
          const isPb = kmh > prev;
          if (isPb) this.save.speedTrapRecords[trap.id] = kmh;
          const payout = isPb ? trap.reward : Math.round(trap.reward * 0.4);
          this.save.money += payout;
          persistSave(this.save);
          this.audio.playRadarFlash();
          this.showActionBanner(
            `${kmh} KM/H Speed Trap`,
            `${trap.name} · +Rs. ${payout}${isPb ? ' (PB)' : ''}`,
            'cyan',
            2.8
          );
          if (kmh > 135) {
            this.policeHotVehicleId = this.activeVehicle.id;
            this.policeHotVehicleLabel = describeVehicleApb(this.activeVehicle.type, this.activeVehicle.color);
            this.addWantedHeat(20, true, trap.x, trap.z);
          }
        }
      }
    }

    // Stunt jumps airtime & landing reward
    if (!this.activeVehicle) {
      this.airTimer = 0;
      this.activeStuntId = null;
      return;
    }
    const vy = this.activeVehicle.handle.group.position.y;
    if (vy > 0.85) {
      if (this.airTimer === 0) {
        this.airStartX = this.px;
        this.airStartZ = this.pz;
        for (const r of this.stuntRamps) {
          if (Math.hypot(this.px - r.x, this.pz - r.z) < 12) {
            this.activeStuntId = r.id;
            break;
          }
        }
      }
      this.airTimer += dt;
    } else if (this.airTimer > 0.55) {
      const dist = Math.round(Math.hypot(this.px - this.airStartX, this.pz - this.airStartZ));
      if (this.activeStuntId && dist >= 10) {
        const ramp = this.stuntRamps.find((r) => r.id === this.activeStuntId);
        if (ramp) {
          const first = !this.save.stuntJumpsDone.includes(ramp.id);
          if (first) this.save.stuntJumpsDone.push(ramp.id);
          const bonus = first ? ramp.reward : 450;
          this.save.money += bonus;
          persistSave(this.save);
          this.audio.playStuntLand();
          this.spawnBurst(this.px, 0.8, this.pz, 0xf5b31a, 14, 6);
          this.showActionBanner(
            first ? 'Stunt Jump Completed' : 'Stunt Airtime Bonus',
            `${ramp.name} · ${dist}m · +Rs. ${bonus}`,
            'gold',
            3.2
          );
        }
      }
      this.airTimer = 0;
      this.activeStuntId = null;
    } else {
      this.airTimer = 0;
    }
  }

  private updateActiveFare(dt: number): void {
    if (!this.activeFare) return;
    this.activeFare.marker.rotation.y += dt * 1.6;
    const d = Math.hypot(this.px - this.activeFare.x, this.pz - this.activeFare.z);
    const spd = this.activeVehicle ? Math.abs(this.activeVehicle.speed) : 99;
    if (d < 9.0 && spd < 8.5) {
      if (this.activeFare.stage === 'pickup') {
        const lm = MAP_LANDMARKS[Math.floor(Math.random() * MAP_LANDMARKS.length)];
        this.activeFare.stage = 'dropoff';
        this.activeFare.x = lm.x;
        this.activeFare.z = lm.z;
        this.activeFare.label = lm.label;
        this.activeFare.marker.position.set(lm.x, 0, lm.z);
        this.audio.playFareChime();
        this.showActionBanner('Passenger Onboard', `Drive to ${lm.label} for Rs. ${this.activeFare.reward}`, 'green', 2.8);
      } else {
        const payout = this.activeFare.reward;
        this.save.money += payout;
        this.save.faresCompleted += 1;
        persistSave(this.save);
        this.scene.remove(this.activeFare.marker);
        this.activeFare = null;
        this.audio.playMissionComplete();
        this.showActionBanner('Fare Complete', `+Rs. ${payout} · Total fares: ${this.save.faresCompleted}`, 'green', 3.0);
      }
    }
  }

  private detectSurfaceAt(x: number, z: number, y = 0): SurfaceType {
    if (y > 0.35 || sampleFlyoverSurfaceY(x, z, y).onElevatedDeck) return 'asphalt';
    const distToCoast = getCoastlineZ(x) - z;
    if (distToCoast < 42) return 'sand';
    if (this.osmStore.isNearAnyRoad(x, z, 2.5)) return 'asphalt';
    return 'offroad';
  }

  private updateDynamicPropRecycling(dt: number): void {
    this.propRecycleTimer += dt;
    if (!this.physics.ready || this.propRecycleTimer < 1.8) return;
    this.propRecycleTimer = 0;

    let edges: OsmRoadEdge[] | null = null;
    for (let i = 0; i < this.dynamicPropMeshes.length; i++) {
      const m = this.dynamicPropMeshes[i];
      if (Math.hypot(m.position.x - this.px, m.position.z - this.pz) > 165) {
        if (!edges) edges = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 140);
        if (edges.length === 0) return;
        const r = edges[i % edges.length];
        const seg = Math.floor(Math.random() * Math.max(1, r.points.length - 1));
        const a = r.points[seg];
        const b = r.points[Math.min(r.points.length - 1, seg + 1)];
        const h = Math.atan2(b.x - a.x, b.z - a.z);
        const side = (r.width * 0.5 + 1.2) * (i % 2 === 0 ? 1 : -1);
        const f = 0.2 + Math.random() * 0.6;
        const rx = THREE.MathUtils.lerp(a.x, b.x, f) + Math.cos(h) * side;
        const rz = THREE.MathUtils.lerp(a.z, b.z, f) - Math.sin(h) * side;
        this.physics.relocateProp(`prop_${i}`, rx, 0.45, rz);
      }
    }
  }

  private stepOnFoot(dt: number): void {
    this.audio.updateEngine(false, 0, false);
    this.audio.setHorn(false);
    this.playerHeadlightSpot.intensity = 0;

    let ix = this.virtualInput.moveX;
    let iy = this.virtualInput.moveY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;

    const mag = Math.hypot(ix, iy);
    if (mag > 1) {
      ix /= mag;
      iy /= mag;
    }

    const wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualInput.sprint;
    const isMoving = Math.hypot(ix, iy) > 0.1;
    const sprinting = wantsSprint && isMoving && this.stamina > 2;
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * (isMoving ? 10 : 18));
    }
    const maxSpeed = sprinting ? 9.4 : 5.4;

    // Movement relative to camera yaw
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const moveWorldX = fwdX * iy + rightX * ix;
    const moveWorldZ = fwdZ * iy + rightZ * ix;

    let targetVx = moveWorldX * maxSpeed;
    let targetVz = moveWorldZ * maxSpeed;
    if (this.weapons.dodgeTimer > 0) {
      targetVx = this.weapons.dodgeVx;
      targetVz = this.weapons.dodgeVz;
    } else if (this.weapons.isAiming || this.weapons.isBlocking) {
      targetVx *= 0.55;
      targetVz *= 0.55;
    }
    this.pvx = THREE.MathUtils.damp(this.pvx, targetVx, this.weapons.dodgeTimer > 0 ? 18 : 12, dt);
    this.pvz = THREE.MathUtils.damp(this.pvz, targetVz, this.weapons.dodgeTimer > 0 ? 18 : 12, dt);

    const speed = Math.hypot(this.pvx, this.pvz);
    if (speed > 0.35 && !this.weapons.isAiming && this.weapons.attackTimer <= 0) {
      const targetHeading = Math.atan2(this.pvx, this.pvz);
      let diff = targetHeading - this.pHeading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.pHeading += diff * Math.min(1, dt * 12);
      if (this.grounded) this.audio.playFootstep(sprinting);
    }

    // Coyote time & jump buffer
    if (this.grounded) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.pvy = 7.4;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.player.body.scale.set(0.88, 1.14, 0.88);
    }

    const res = this.resolveCircleColliders(this.px + this.pvx * dt, this.pz + this.pvz * dt, 0.52, this.py);
    const entRes = this.resolveEntityCollisions(res.x, res.z, 0.42);
    const finalRes = this.resolveCircleColliders(entRes.x, entRes.z, 0.52, this.py);
    let nextX = finalRes.x;
    let nextZ = finalRes.z;

    const flySurf = sampleFlyoverSurfaceY(nextX, nextZ, this.py);
    if (flySurf.flyover && flySurf.onElevatedDeck && Math.abs(this.py - flySurf.surfaceY) < 0.88) {
      const f = flySurf.flyover;
      const { u, v } = worldToFlyoverLocal(f, nextX, nextZ);
      const maxU = f.width * 0.5 - 0.62;
      if (Math.abs(u) > maxU) {
        const clampedU = THREE.MathUtils.clamp(u, -maxU, maxU);
        const sinH = Math.sin(f.heading);
        const cosH = Math.cos(f.heading);
        nextX = f.x + sinH * v + cosH * clampedU;
        nextZ = f.z + cosH * v - sinH * clampedU;
      }
    }

    // Strictly block on-foot player from entering ocean or inland creeks unless standing on a bridge deck
    if (this.isBlockedByWater(nextX, nextZ, this.py, false)) {
      nextX = this.px;
      nextZ = this.pz;
      this.pvx = 0;
      this.pvz = 0;
      this.notifyWaterBlocked();
    }

    this.px = nextX;
    this.pz = nextZ;

    this.pvy -= 21 * dt;
    this.py += this.pvy * dt;
    const groundY = flySurf.surfaceY;
    if (this.py <= groundY) {
      if (!this.grounded && this.pvy < -14) {
        this.applyPlayerDamage(Math.abs(this.pvy) * 1.4);
        this.audio.playImpact(0.5);
      }
      if (!this.grounded && this.pvy < -4) {
        this.player.body.scale.set(1.12, 0.86, 1.12);
      }
      this.py = groundY;
      this.pvy = 0;
      this.grounded = true;
    } else if (this.py > groundY + 0.14) {
      this.grounded = false;
    }

    this.surfaceType = this.detectSurfaceAt(this.px, this.pz, this.py);

    // Kick physical cones / crates / barrels when sprinting or walking into them!
    if (this.physics.ready && speed > 0.6) {
      this.physics.pushPropsNear(this.px, this.py + 0.5, this.pz, this.pvx, this.pvz, 0.95);
    }

    this.player.group.position.set(this.px, this.py, this.pz);
    this.player.group.rotation.y = this.pHeading;
    this.player.body.scale.x = THREE.MathUtils.damp(this.player.body.scale.x, 1, 14, dt);
    this.player.body.scale.y = THREE.MathUtils.damp(this.player.body.scale.y, 1, 14, dt);
    this.player.body.scale.z = THREE.MathUtils.damp(this.player.body.scale.z, 1, 14, dt);
    this.player.updateAnimation(speed, dt, this.grounded, this.elapsed);

    // Move sun shadow frustum smoothly around player
    this.sunLight.position.x = this.px + 55;
    this.sunLight.position.z = this.pz + 38;
    this.sunLight.target.position.set(this.px, this.py, this.pz);
  }

  private stepDriving(dt: number, v: ParkedVehicle): void {
    const spec = VEHICLE_SPECS[v.type];

    const throttleAmount =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.throttle
        ? 1
        : Math.max(0, this.virtualInput.throttleAmount ?? (this.virtualInput.moveY > 0.12 ? this.virtualInput.moveY : 0));
    const brakeAmount =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.brake
        ? 1
        : Math.max(0, this.virtualInput.brakeAmount ?? (this.virtualInput.moveY < -0.12 ? -this.virtualInput.moveY : 0));
    const throttle = throttleAmount > 0.08;
    const brake = brakeAmount > 0.08;
    const handbrake = this.keys.has('Space') || this.virtualInput.handbrake;
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.virtualInput.boost);
    this.boosting = boost && throttle;
    let steerInput = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.steerLeft) steerInput += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.steerRight) steerInput -= 1;
    if (Math.abs(this.virtualInput.moveX) > 0.12) steerInput = -this.virtualInput.moveX;

    const hornOn = this.keys.has('KeyH') || this.virtualInput.horn;
    this.audio.setHorn(hornOn, spec.engineType);
    if (hornOn && !this.mpHornActive) {
      this.mp.sendHorn();
    }
    this.mpHornActive = hornOn;
    const rainFactor = this.weather === 'rain' ? 1 : 0;

    // Surface detection alters real Rapier tire grip, rolling drag, audio & wheel VFX!
    let vehBaseY = Math.max(0, v.handle.group.position.y);
    this.surfaceType = this.detectSurfaceAt(v.x, v.z, vehBaseY);
    const surfaceGripMult = this.surfaceType === 'sand' ? 0.66 : this.surfaceType === 'offroad' ? 0.82 : 1.0;
    const surfaceDragMult = this.surfaceType === 'sand' ? 1.48 : this.surfaceType === 'offroad' ? 1.16 : 1.0;

    // ===== DEDICATED WATERCRAFT PHYSICS (only boats may travel across ocean & creeks) =====
    if (v.type === 'boat') {
      const accel = spec.acceleration * (this.boosting ? 1.28 : 1);
      if (throttle) v.speed += accel * throttleAmount * dt;
      else if (brake) v.speed -= v.speed > 0.6 ? spec.braking * brakeAmount * dt : accel * 0.45 * brakeAmount * dt;
      else v.speed = THREE.MathUtils.damp(v.speed, 0, 0.95, dt);
      if (handbrake) v.speed = THREE.MathUtils.damp(v.speed, 0, 2.8, dt);
      v.speed = THREE.MathUtils.clamp(v.speed, -spec.maxSpeed * 0.35, spec.maxSpeed * (this.boosting ? 1.18 : 1));

      const turnFactor = THREE.MathUtils.clamp(0.32 + Math.abs(v.speed) / 8, 0.32, 1.0);
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.55, 6, dt);
      v.heading += steerInput * spec.turnRate * turnFactor * (v.speed >= -0.2 ? 1 : -1) * dt;

      let nextX = v.x + Math.sin(v.heading) * v.speed * dt;
      let nextZ = v.z + Math.cos(v.heading) * v.speed * dt;
      nextX = THREE.MathUtils.clamp(nextX, -2550, 2550);
      nextZ = THREE.MathUtils.clamp(nextZ, -2550, 2550);

      // Boats must stay inside water (stop gently at dry beach / harbour seawalls)
      if (!isPointInCoastalWater(nextX, nextZ, -1.5)) {
        if (isPointInCoastalWater(nextX, v.z, -1.5)) {
          nextZ = v.z;
          v.speed *= 0.65;
        } else if (isPointInCoastalWater(v.x, nextZ, -1.5)) {
          nextX = v.x;
          v.speed *= 0.65;
        } else {
          nextX = v.x;
          nextZ = v.z;
          if (Math.abs(v.speed) > 4.5) {
            this.audio.playImpact(0.28);
            this.cameraShake = 0.22;
          }
          v.speed *= -0.2;
        }
      }

      v.x = nextX;
      v.z = nextZ;
      const waveY = 0.08 + Math.sin(this.elapsed * 2.3 + v.x * 0.05) * 0.14;
      const speedRatio = Math.abs(v.speed) / spec.maxSpeed;
      const bowPitch = THREE.MathUtils.clamp(-speedRatio * 0.095 + Math.sin(this.elapsed * 2.1) * 0.02, -0.13, 0.06);
      const bankRoll = THREE.MathUtils.clamp(steerInput * speedRatio * 0.18 + Math.cos(this.elapsed * 1.7) * 0.02, -0.22, 0.22);
      v.handle.group.position.set(v.x, waveY, v.z);
      v.handle.group.rotation.set(0, v.heading, 0);
      v.handle.bodyTilt.rotation.x = THREE.MathUtils.damp(v.handle.bodyTilt.rotation.x, bowPitch, 6.0, dt);
      v.handle.bodyTilt.rotation.z = THREE.MathUtils.damp(v.handle.bodyTilt.rotation.z, bankRoll, 6.0, dt);
      // Spin outboard propeller & emit white foam wake particles behind stern
      v.wheelSpin += (v.speed * 1.8 + (throttle ? 4.5 : 0)) * dt * 4.5;
      v.handle.wheels.forEach((w) => (w.rotation.z = v.wheelSpin));
      if (Math.abs(v.speed) > 2.2 && Math.random() < 0.7) {
        const sternX = v.x - Math.sin(v.heading) * 3.15;
        const sternZ = v.z - Math.cos(v.heading) * 3.15;
        this.spawnBurst(sternX, 0.14, sternZ, 0xe0f2fe, 1, 2.2 + speedRatio * 2.8);
      }

      this.audio.updateEngine(true, speedRatio, throttle, 'boat');
      this.px = v.x;
      this.py = waveY;
      this.pz = v.z;
      this.pHeading = v.heading;
      this.surfaceType = 'sand';
      this.sunLight.position.x = v.x + 55;
      this.sunLight.position.z = v.z + 38;
      this.sunLight.target.position.set(v.x, waveY, v.z);
      return;
    }

    // ===== RAPIER 3D FIXED 60Hz RAYCAST-WHEEL PHYSICS =====
    if (this.physics.ready) {
      const stepRes = this.physics.step(dt, {
        throttle,
        brake,
        throttleAmount,
        brakeAmount,
        steer: steerInput,
        handbrake,
        rainFactor,
        boost: this.boosting,
        surfaceGripMult,
        surfaceDragMult,
      });

      if (this.physics.getVehicleRenderTransform(v.id, stepRes.alpha, _vec3A, _quatA)) {
        // Strictly block land vehicles from entering ocean or inland creeks unless crossing on a bridge deck!
        if (this.isBlockedByWater(_vec3A.x, _vec3A.z, Math.max(0, _vec3A.y), false)) {
          this.physics.teleportVehicle(v.id, this.lastSafeLandX, this.lastSafeLandZ, this.lastSafeLandHeading);
          v.x = this.lastSafeLandX;
          v.z = this.lastSafeLandZ;
          vehBaseY = this.lastSafeLandY;
          v.speed *= 0.15;
          v.handle.group.position.set(v.x, vehBaseY, v.z);
          this.notifyWaterBlocked();
        } else {
          v.handle.group.position.copy(_vec3A);
          v.handle.group.quaternion.copy(_quatA);
          v.x = _vec3A.x;
          v.z = _vec3A.z;
          vehBaseY = Math.max(0, _vec3A.y);
          this.lastSafeLandX = v.x;
          this.lastSafeLandY = vehBaseY;
          this.lastSafeLandZ = v.z;
          this.lastSafeLandHeading = v.heading;
        }
      }

      if (stepRes.impactSpeedRatio > 0.18) {
        this.audio.playImpact(stepRes.impactSpeedRatio);
        this.cameraShake = Math.min(0.75, stepRes.impactSpeedRatio * 0.72);
        if (stepRes.impactSpeedRatio > 0.55) this.hitstopTimer = 0.032;
        this.spawnBurst(v.x, vehBaseY + 0.75, v.z, 0xffd166, 10, 6.5);
      }

      const st = this.physics.getVehicleState(v.id);
      if (st) {
        v.heading = st.heading;
        v.speed = st.forwardSpeed;
        v.steerAngle = st.steerAngle;
        this.lastVehicleTelemetry = st.telemetry;

        // Exhaust pop on upshift or sport boost engagement!
        if (st.telemetry.gear > this.lastGear && st.telemetry.gear >= 2) {
          this.audio.playShiftPop(this.boosting);
        }
        this.lastGear = st.telemetry.gear;

        // Apply real wheel spin, vertical suspension compression travel & steering pivots!
        v.handle.wheels.forEach((w, idx) => {
          w.rotation.x = st.wheelRotations[idx] ?? 0;
          const baseY = v.handle.wheelBaseYs[idx];
          const comp = st.wheelCompressions[idx] ?? 0.35;
          if (typeof baseY === 'number') {
            // If wheel is mounted inside a front steer pivot, offset the pivot vertically; otherwise offset the wheel
            const target = w.parent && v.handle.frontWheelPivots.includes(w.parent) ? w.parent : w;
            target.position.y = baseY + (comp - 0.35) * 0.24;
          }
        });
        v.handle.frontWheelPivots.forEach((p) => {
          p.rotation.y = st.steerAngle;
        });
        const isBike = v.type === 'cd70' || v.type === 'yamaha';
        if (isBike) {
          const speedLeanFactor = THREE.MathUtils.clamp(Math.abs(st.forwardSpeed) / 6, 0, 1);
          const targetLean = THREE.MathUtils.clamp(-steerInput, -1, 1) * THREE.MathUtils.degToRad(18) * speedLeanFactor;
          this.bikeLean = THREE.MathUtils.damp(this.bikeLean, targetLean, 7.5, dt);
          this.carPitch = 0;
          this.carRoll = 0;
          v.handle.bodyTilt.rotation.set(0, 0, this.bikeLean);
        } else {
          this.bikeLean = 0;
          const longAccel = (st.forwardSpeed - this.prevCarSpeed) / Math.max(0.016, dt);
          const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0042, -0.055, 0.045);
          const speedRollFactor = THREE.MathUtils.clamp(Math.abs(st.forwardSpeed) / 14, 0, 1);
          const targetRoll = THREE.MathUtils.clamp(steerInput * speedRollFactor * 0.052, -0.06, 0.06);
          this.carPitch = THREE.MathUtils.damp(this.carPitch, targetPitch, 6.5, dt);
          this.carRoll = THREE.MathUtils.damp(this.carRoll, targetRoll, 7.0, dt);
          v.handle.bodyTilt.rotation.set(this.carPitch, 0, this.carRoll);
        }
        this.prevCarSpeed = st.forwardSpeed;
        v.handle.setDamage(st.telemetry.damage);

        const slipNorm = Math.max(0, (Math.abs(st.telemetry.driftAngleDeg) - 8) / 28);
        const absSpd = Math.abs(st.forwardSpeed);
        const isDrifting = absSpd > 4.2 && (slipNorm > 0.14 || handbrake);

        // Audio: screech on asphalt, sand/gravel hiss off-road, wind rush at speed
        this.audio.updateTireScreech(
          this.surfaceType === 'asphalt' && isDrifting
            ? Math.max(slipNorm, handbrake ? 0.72 : 0) * (rainFactor > 0 ? 0.55 : 1)
            : 0
        );
        this.audio.updateWindAndSurface(st.forwardSpeed, this.surfaceType !== 'asphalt');
        this.audio.updateEngineRpm(
          true,
          (st.telemetry.rpm - 700) / Math.max(1000, st.telemetry.redlineRpm - 700),
          throttle,
          spec.engineType
        );

        // Persistent tire skid marks + drift smoke / Sea View golden sand plumes!
        this.skidTimer += dt;
        if (isDrifting && this.skidTimer >= 0.045) {
          this.skidTimer = 0;
          const backZ = -spec.length * 0.31;
          const sideX = spec.width * 0.42;
          const sinH = Math.sin(v.heading);
          const cosH = Math.cos(v.heading);
          const rlx = v.x + sinH * backZ - cosH * sideX;
          const rlz = v.z + cosH * backZ + sinH * sideX;
          const rrx = v.x + sinH * backZ + cosH * sideX;
          const rrz = v.z + cosH * backZ - sinH * sideX;
          if (this.surfaceType === 'asphalt') {
            this.laySkidMark(rlx, rlz, v.heading);
            if (spec.category !== 'bike') this.laySkidMark(rrx, rrz, v.heading);
            this.spawnBurst(rlx, vehBaseY + 0.25, rlz, 0xd8dce0, 1, 2.2);
          } else {
            const dustCol = this.surfaceType === 'sand' ? 0xd9be8a : 0x9c8b72;
            this.spawnBurst(rlx, vehBaseY + 0.3, rlz, dustCol, 2, 2.8);
            if (spec.category !== 'bike') this.spawnBurst(rrx, vehBaseY + 0.3, rrz, dustCol, 2, 2.8);
          }
        }

        // Hood smoke when chassis damage is heavy!
        this.smokeTimer += dt;
        if (st.telemetry.damage > 0.42 && this.smokeTimer >= 0.16) {
          this.smokeTimer = 0;
          const hx = v.x + Math.sin(v.heading) * (spec.length * 0.34);
          const hz = v.z + Math.cos(v.heading) * (spec.length * 0.34);
          const smokeCol = st.telemetry.damage > 0.78 ? 0x383838 : 0x9ca3af;
          this.spawnBurst(hx, vehBaseY + 1.05, hz, smokeCol, 1, 1.8);
        }

        // Pay 'n' Spray — repairs chassis (Rs. 200 + Rs. 800 * damage), repaints vehicle, and clears Wanted Stars!
        if ((st.telemetry.damage > 0.05 || this.wantedStars > 0) && this.repairCooldown <= 0) {
          for (const bay of this.repairBays) {
            if (Math.hypot(v.x - bay.x, v.z - bay.z) < 5.2 && absSpd < 14) {
              const hadStars = this.wantedStars > 0;
              const fee = Math.round(200 + 800 * st.telemetry.damage);
              if (this.save.money < fee) {
                this.repairCooldown = 2.0;
                this.showToast('Not enough cash', `Need Rs. ${fee} to repair`, 'warn', 2.4);
                break;
              }
              this.save.money -= fee;
              persistSave(this.save);
              this.physics.repairVehicle(v.id);
              v.handle.setDamage(0);
              const palette = VEHICLE_SPECS[v.type].colors;
              const nextCol = palette[(palette.indexOf(v.color) + 1) % palette.length];
              v.color = nextCol;
              v.handle.setColor(nextCol);
              this.clearWantedStars(true);
              this.repairCooldown = 4.5;
              this.audio.playSprayPaint();
              this.spawnBurst(v.x, 1.0, v.z, 0x22c55e, 18, 6.2);
              this.showActionBanner(
                hadStars ? 'Pay n Spray — Heat Cleared' : 'Vehicle Repainted & Repaired',
                `${bay.name} · -Rs. ${fee}`,
                'green',
                2.8
              );
              break;
            }
          }
        }

        v.handle.setReversing?.(st.telemetry.gear === -1);
      }

      // Sync other parked vehicles' resting transforms
      for (const pv of this.vehicles) {
        if (pv === v) continue;
        if (this.physics.getVehicleRenderTransform(pv.id, stepRes.alpha, _vec3A, _quatA)) {
          pv.handle.group.position.copy(_vec3A);
          pv.handle.group.quaternion.copy(_quatA);
          pv.x = _vec3A.x;
          pv.z = _vec3A.z;
        }
      }

      v.handle.setBraking(brake || handbrake);
      const turnDir: -1 | 0 | 1 = steerInput > 0.25 ? 1 : steerInput < -0.25 ? -1 : 0;
      v.handle.setTurning(turnDir, Math.floor(this.elapsed * 2.8) % 2 === 0);

      // Jolt struck AI traffic cars when player rams them (real rebound now handled by Rapier kinematic proxies!)
      const colRadius = Math.max(spec.width * 0.58, spec.length * 0.38);
      for (const t of this.traffic) {
        const dist = Math.hypot(v.x - t.x, v.z - t.z);
        const minD = colRadius + 1.55;
        if (dist < minD && dist > 0.01) {
          const dx = (t.x - v.x) / dist;
          const dz = (t.z - v.z) / dist;
          t.x += dx * (minD - dist) * 0.45;
          t.z += dz * (minD - dist) * 0.45;
          t.stunTimer = 1.6;
          t.speed *= 0.25;
          if (Math.abs(v.speed) > 4.2) {
            this.audio.playImpact(Math.min(1, Math.abs(v.speed) / 28));
            this.cameraShake = Math.min(0.5, Math.abs(v.speed) / 42);
            this.spawnBurst((v.x + t.x) / 2, 0.8, (v.z + t.z) / 2, 0xfbbf24, 6, 5.2);
          }
        }
      }
    } else {
      // Graceful arcade fallback only if WASM failed
      const rainGripFactor = this.weather === 'rain' ? 0.78 : 1;
      if (throttle) v.speed += spec.acceleration * (boost ? 1.25 : 1) * dt;
      else if (brake) v.speed -= v.speed > 0.6 ? spec.braking * dt : spec.acceleration * 0.55 * dt;
      else v.speed = THREE.MathUtils.damp(v.speed, 0, Math.abs(v.speed) > 0.2 ? 1.1 : 2.8, dt);
      if (handbrake) v.speed = THREE.MathUtils.damp(v.speed, 0, 5.2, dt);
      v.speed = THREE.MathUtils.clamp(v.speed, -spec.maxSpeed * 0.35, spec.maxSpeed * (boost ? 1.15 : 1));

      const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 7, 0.15, 1.0);
      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.48, 10, dt);
      if (Math.abs(v.speed) > 0.25) {
        v.heading += steerInput * spec.turnRate * speedFactor * (handbrake ? 1.38 : 1) * rainGripFactor * (v.speed >= -0.2 ? 1 : -1) * dt;
      }
      const res = this.resolveCircleColliders(
        v.x + Math.sin(v.heading) * v.speed * dt,
        v.z + Math.cos(v.heading) * v.speed * dt,
        Math.max(spec.width * 0.58, spec.length * 0.38),
        vehBaseY
      );
      if (res.hit && Math.abs(v.speed) > 5.5) {
        this.audio.playImpact(Math.abs(v.speed) / spec.maxSpeed);
        v.speed *= -0.28;
      }
      if (this.isBlockedByWater(res.x, res.z, vehBaseY, false)) {
        v.x = this.lastSafeLandX;
        v.z = this.lastSafeLandZ;
        v.speed *= -0.25;
        this.notifyWaterBlocked();
      } else {
        v.x = res.x;
        v.z = res.z;
        this.lastSafeLandX = v.x;
        this.lastSafeLandY = vehBaseY;
        this.lastSafeLandZ = v.z;
        this.lastSafeLandHeading = v.heading;
      }
      vehBaseY = sampleFlyoverSurfaceY(v.x, v.z, vehBaseY).surfaceY;
      v.handle.group.position.set(v.x, vehBaseY, v.z);
      v.handle.group.rotation.set(0, v.heading, 0);
      if (v.type === 'cd70' || v.type === 'yamaha') {
        const speedLeanFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 6, 0, 1);
        const targetLean = THREE.MathUtils.clamp(-steerInput, -1, 1) * THREE.MathUtils.degToRad(18) * speedLeanFactor;
        this.bikeLean = THREE.MathUtils.damp(this.bikeLean, targetLean, 7.5, dt);
        this.carPitch = 0;
        this.carRoll = 0;
        v.handle.bodyTilt.rotation.set(0, 0, this.bikeLean);
      } else {
        this.bikeLean = 0;
        const longAccel = (v.speed - this.prevCarSpeed) / Math.max(0.016, dt);
        const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0042, -0.055, 0.045);
        const speedRollFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 14, 0, 1);
        const targetRoll = THREE.MathUtils.clamp(steerInput * speedRollFactor * 0.052, -0.06, 0.06);
        this.carPitch = THREE.MathUtils.damp(this.carPitch, targetPitch, 6.5, dt);
        this.carRoll = THREE.MathUtils.damp(this.carRoll, targetRoll, 7.0, dt);
        v.handle.bodyTilt.rotation.set(this.carPitch, 0, this.carRoll);
      }
      this.prevCarSpeed = v.speed;
      v.wheelSpin += v.speed * dt * 2.5;
      v.handle.wheels.forEach((w) => (w.rotation.x = v.wheelSpin));
      v.handle.frontWheelPivots.forEach((p) => (p.rotation.y = v.steerAngle));
      this.audio.updateEngine(true, Math.abs(v.speed) / spec.maxSpeed, throttle, spec.engineType);
    }

    // Sync player position & elevation to vehicle (so camera, sun & lights climb flyovers smoothly)
    this.px = v.x;
    this.py = vehBaseY;
    this.pz = v.z;
    this.pHeading = v.heading;

    if (!this.isDraggingCam && !this.pointerLocked && this.camIdleTimer > 1.8 && Math.abs(v.speed) > 2.2) {
      this.camYaw = THREE.MathUtils.damp(this.camYaw, 0, 2.2, dt);
    }

    const autoDark = this.timeOfDay < 6.4 || this.timeOfDay > 18.2 || this.weather === 'rain';
    const spotOn = this.headlightMode === 'on' ? true : this.headlightMode === 'off' ? false : autoDark;
    this.playerHeadlightSpot.intensity = spotOn ? 4.4 : 0;
    if (spotOn) {
      this.playerHeadlightSpot.position.set(v.x + Math.sin(v.heading) * 1.6, vehBaseY + 1.35, v.z + Math.cos(v.heading) * 1.6);
      this.headlightTarget.position.set(v.x + Math.sin(v.heading) * 20, vehBaseY + 0.15, v.z + Math.cos(v.heading) * 20);
    }

    this.sunLight.position.x = v.x + 55;
    this.sunLight.position.z = v.z + 38;
    this.sunLight.target.position.set(v.x, vehBaseY, v.z);
  }

  private updateTraffic(dt: number): void {
    const nsStop = this.signalPhase === 2 || this.signalPhase === 3;
    const ewStop = this.signalPhase === 0 || this.signalPhase === 1;
    let nearbyEdgesCache: OsmRoadEdge[] | null = null;

    for (const t of this.traffic) {
      // Recycle cars that drift outside the active player bubble onto nearby real OSM roads
      if (Math.hypot(t.x - this.px, t.z - this.pz) > 390) {
        if (!nearbyEdgesCache) nearbyEdgesCache = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 320);
        if (nearbyEdgesCache.length > 0) {
          const picked = nearbyEdgesCache[Math.floor(Math.random() * nearbyEdgesCache.length)];
          const seg = Math.floor(Math.random() * (picked.points.length - 1));
          const a = picked.points[seg];
          const b = picked.points[seg + 1];
          const allowedDirs = getAllowedDirs(picked);
          t.road = picked;
          t.dir = allowedDirs.length === 1 ? allowedDirs[0] : (Math.random() > 0.5 ? 1 : -1);
          t.ptIndex = t.dir === 1 ? seg + 1 : seg;
          t.heading = t.dir === 1 ? Math.atan2(b.x - a.x, b.z - a.z) : Math.atan2(a.x - b.x, a.z - b.z);
          const vClass = t.type === 'bus' ? 'bus' : t.type === 'qingqi' ? 'rickshaw' : (t.type === 'cd70' || t.type === 'yamaha') ? 'bike' : 'car';
          t.laneOffset = getLeftHandLaneOffset(picked.width, picked.oneway, vClass);
          const frac = 0.15 + Math.random() * 0.7;
          const rx = THREE.MathUtils.lerp(a.x, b.x, frac);
          const rz = THREE.MathUtils.lerp(a.z, b.z, frac);
          const lanePt = applyLeftHandOffset(rx, rz, t.heading, t.laneOffset);
          t.x = lanePt.x;
          t.z = lanePt.z;
        }
      }

      const rawTarget = t.road.points[Math.max(0, Math.min(t.road.points.length - 1, t.ptIndex))];
      const prevIdx = Math.max(0, Math.min(t.road.points.length - 1, t.ptIndex - t.dir));
      const prevPt = t.road.points[prevIdx];
      const segHeading = Math.atan2(rawTarget.x - prevPt.x, rawTarget.z - prevPt.z);
      const targetPt = applyLeftHandOffset(rawTarget.x, rawTarget.z, segHeading, t.laneOffset);
      const tx = targetPt.x;
      const tz = targetPt.z;

      const dx = tx - t.x;
      const dz = tz - t.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 6.0) {
        const nextIdx = t.ptIndex + t.dir;
        if (nextIdx >= 0 && nextIdx < t.road.points.length) {
          t.ptIndex = nextIdx;
        } else {
          // Layer-aware, one-way respecting road-graph intersection turning
          const turned = this.osmStore.findConnectedEdge(t.road, rawTarget.x, rawTarget.z, 28, t.heading);
          if (turned) {
            t.road = turned.road;
            t.ptIndex = turned.ptIndex;
            t.dir = turned.dir;
            const vClass = t.type === 'bus' ? 'bus' : t.type === 'qingqi' ? 'rickshaw' : (t.type === 'cd70' || t.type === 'yamaha') ? 'bike' : 'car';
            t.laneOffset = getLeftHandLaneOffset(turned.road.width, turned.road.oneway, vClass);
          } else {
            const allowedDirs = getAllowedDirs(t.road);
            const reverseDir: 1 | -1 = t.dir === 1 ? -1 : 1;
            if (allowedDirs.includes(reverseDir)) {
              t.dir = reverseDir;
              t.ptIndex = Math.max(0, Math.min(t.road.points.length - 1, t.ptIndex + t.dir));
            } else {
              // Dead-end one-way: recycle seamlessly onto a nearby road next frame
              t.x = this.px + 500;
            }
          }
        }
      }

      const desiredHeading = Math.atan2(dx, dz);
      let diff = desiredHeading - t.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      t.heading += diff * Math.min(1, dt * 4.5);

      let mustStop = false;
      const fwdX = Math.sin(t.heading);
      const fwdZ = Math.cos(t.heading);
      const movingNS = Math.abs(fwdZ) > Math.abs(fwdX);

      for (const sig of this.city.signals) {
        const sdx = sig.x - t.x;
        const sdz = sig.z - t.z;
        const sdist = Math.hypot(sdx, sdz);
        if (sdist > 8 && sdist < 18) {
          const dot = (sdx * fwdX + sdz * fwdZ) / sdist;
          if (dot > 0.86 && ((movingNS && nsStop) || (!movingNS && ewStop))) {
            mustStop = true;
            break;
          }
        }
      }

      const pdx = this.px - t.x;
      const pdz = this.pz - t.z;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist < 9.5 && pdist > 0.1) {
        const dot = (pdx * fwdX + pdz * fwdZ) / pdist;
        if (dot > 0.82) mustStop = true;
      }

      // Brake cleanly for pedestrians crossing ahead
      if (!mustStop) {
        for (const p of this.peds) {
          if (!p.handle.group.visible || p.state === 'knockdown') continue;
          const odx = p.x - t.x;
          const odz = p.z - t.z;
          const odist = Math.hypot(odx, odz);
          if (odist > 0.1 && odist < 8.5) {
            const dot = (odx * fwdX + odz * fwdZ) / odist;
            if (dot > 0.9) {
              mustStop = true;
              break;
            }
          }
        }
      }

      // Traffic-to-traffic spacing so AI cars brake cleanly behind each other instead of stacking!
      if (!mustStop) {
        for (const other of this.traffic) {
          if (other === t) continue;
          const odx = other.x - t.x;
          const odz = other.z - t.z;
          const odist = Math.hypot(odx, odz);
          if (odist > 0.1 && odist < 10.5) {
            const dot = (odx * fwdX + odz * fwdZ) / odist;
            if (dot > 0.9) {
              mustStop = true;
              break;
            }
          }
        }
      }

      if (t.stunTimer > 0) {
        t.stunTimer -= dt;
        mustStop = true;
      }

      const goalSpeed = mustStop ? 0 : t.targetSpeed;
      t.speed = THREE.MathUtils.damp(t.speed, goalSpeed, mustStop ? 5.5 : 2.2, dt);
      t.handle.setBraking(mustStop);

      t.x += fwdX * t.speed * dt;
      t.z += fwdZ * t.speed * dt;
      t.wheelSpin += t.speed * dt * 2.4;
      t.handle.wheels.forEach((w) => (w.rotation.x = t.wheelSpin));
      let ty = 0;
      for (const f of ALL_KARACHI_BRIDGES) {
        if (
          f.roadId === t.road.id &&
          Math.abs(t.x - f.x) < f.deckLength + f.rampLength &&
          Math.abs(t.z - f.z) < f.deckLength + f.rampLength
        ) {
          ty = sampleFlyoverSurfaceY(t.x, t.z, f.deckY).surfaceY;
          break;
        }
      }
      t.handle.group.position.set(t.x, ty, t.z);
      t.handle.group.rotation.y = t.heading;
    }

    // Sync nearest 20 traffic vehicles as real Rapier kinematic collision proxies!
    if (this.physics.ready) {
      const nearest = this.traffic
        .map((t) => ({ t, d: Math.hypot(t.x - this.px, t.z - this.pz) }))
        .filter((item) => item.d < 105)
        .sort((a, b) => a.d - b.d)
        .slice(0, 20)
        .map(({ t }) => {
          const sp = VEHICLE_SPECS[t.type];
          return {
            key: t.id,
            x: t.x,
            z: t.z,
            heading: t.heading,
            halfW: sp.width * 0.48,
            halfL: sp.length * 0.48,
            halfH: sp.height * 0.48,
          };
        });
      this.physics.syncTrafficProxies(nearest);
    }
  }

  private updatePedestrians(dt: number): void {
    let nearbyEdgesCache: OsmRoadEdge[] | null = null;
    const hornBlaring = this.activeVehicle !== null && (this.keys.has('KeyH') || this.virtualInput.horn);
    const activeBudget = this.getDensityBudgets(this.graphicsQuality).peds;

    const pedCullDist =
      this.graphicsSettings.viewDistance === 'near'
        ? 90
        : this.graphicsSettings.viewDistance === 'medium'
          ? 135
          : this.graphicsSettings.viewDistance === 'far'
            ? 175
            : 210;

    for (let pi = 0; pi < this.peds.length; pi++) {
      const p = this.peds[pi];
      if (pi >= activeBudget) {
        p.handle.group.visible = false;
        continue;
      }
      const pDist = Math.hypot(p.x - this.px, p.z - this.pz);
      p.handle.group.visible = pDist <= pedCullDist;
      if (pDist > pedCullDist + 15) continue;

      // Dynamically relocate pedestrians who fall >190m behind onto nearby real OSM sidewalks
      if (Math.hypot(p.x - this.px, p.z - this.pz) > 190) {
        if (!nearbyEdgesCache) nearbyEdgesCache = this.osmStore.getTrafficEdgesNear(this.px, this.pz, 170);
        if (nearbyEdgesCache.length > 0) {
          const road = nearbyEdgesCache[Math.floor(Math.random() * nearbyEdgesCache.length)];
          const seg = Math.floor(Math.random() * Math.max(1, road.points.length - 1));
          const a = road.points[seg];
          const b = road.points[Math.min(road.points.length - 1, seg + 1)];
          const h = Math.atan2(b.x - a.x, b.z - a.z);
          const side = (road.width * 0.5 + 1.6) * (Math.random() > 0.5 ? 1 : -1);
          const frac = Math.random();
          const cx = THREE.MathUtils.lerp(a.x, b.x, frac) + Math.cos(h) * side;
          const cz = THREE.MathUtils.lerp(a.z, b.z, frac) - Math.sin(h) * side;
          p.minX = cx - 15;
          p.maxX = cx + 15;
          p.minZ = cz - 15;
          p.maxZ = cz + 15;
          p.x = cx;
          p.z = cz;
          p.state = 'walking';
          p.mood = 'normal';
          p.hp = p.maxHp;
          p.reportedCrime = false;
          p.droppedCash = false;
          p.handle.setPose('none', 0);
          p.handle.body.rotation.x = 0;
          p.targetX = THREE.MathUtils.lerp(p.minX, p.maxX, Math.random());
          p.targetZ = THREE.MathUtils.lerp(p.minZ, p.maxZ, Math.random());
        } else {
          const ang = Math.random() * Math.PI * 2;
          const rad = 55 + Math.random() * 85;
          p.x = this.px + Math.cos(ang) * rad;
          p.z = this.pz + Math.sin(ang) * rad;
          p.minX = p.x - 14;
          p.maxX = p.x + 14;
          p.minZ = p.z - 14;
          p.maxZ = p.z + 14;
          p.targetX = p.x;
          p.targetZ = p.z;
        }
      }

      if (p.hitTimer > 0) p.hitTimer -= dt;
      if (p.attackCooldown > 0) p.attackCooldown -= dt;

      if (p.state === 'knockdown') {
        p.stateTimer -= dt;
        const ncx = this.resolveCircleColliders(p.x + p.knockVx * dt, p.z + p.knockVz * dt, 0.42);
        p.x = ncx.x;
        p.z = ncx.z;
        p.knockVx *= Math.max(0, 1 - dt * 4.8);
        p.knockVz *= Math.max(0, 1 - dt * 4.8);
        p.handle.setPose('knockdown', 1);
        p.handle.group.position.set(p.x, 0.22, p.z);
        if (p.stateTimer <= 0) {
          p.state = 'recovering';
          p.stateTimer = 0.65;
          if (p.hp <= 0) p.hp = p.maxHp;
        }
        continue;
      }

      if (p.state === 'recovering') {
        p.stateTimer -= dt;
        p.handle.setPose('recover', 1 - Math.max(0, p.stateTimer) / 0.65);
        p.handle.group.position.set(p.x, 0.18, p.z);
        if (p.stateTimer <= 0) {
          p.state = p.personality === 'tough' || p.personality === 'police' ? 'fighting' : 'fleeing';
          p.stateTimer = p.state === 'fighting' ? 10 : 5.2;
          p.fleeDirX = Math.sin(Math.atan2(p.x - this.px, p.z - this.pz));
          p.fleeDirZ = Math.cos(Math.atan2(p.x - this.px, p.z - this.pz));
          p.handle.setPose('none', 0);
        }
        continue;
      }

      if (p.state === 'stunned') {
        p.stateTimer -= dt;
        const stCol = this.resolveCircleColliders(p.x + p.knockVx * dt, p.z + p.knockVz * dt, 0.4);
        p.x = stCol.x;
        p.z = stCol.z;
        p.knockVx *= Math.max(0, 1 - dt * 6);
        p.knockVz *= Math.max(0, 1 - dt * 6);
        p.handle.setPose('hit', 1);
        p.handle.group.position.set(p.x, 0.18, p.z);
        if (p.stateTimer <= 0) {
          p.state = p.mood === 'angry' ? 'fighting' : 'fleeing';
          p.stateTimer = 5.5;
          p.handle.setPose('none', 0);
        }
        continue;
      }

      // Vehicle collision knockback, cash drop & Wanted Heat + Horn/Speed panic!
      if (this.activeVehicle) {
        const vx = p.x - this.activeVehicle.x;
        const vz = p.z - this.activeVehicle.z;
        const vDist = Math.hypot(vx, vz);
        const vSpd = Math.abs(this.activeVehicle.speed);
        if (vDist < 2.3 && vSpd > 3.2 && vDist > 0.05) {
          p.state = 'knockdown';
          p.stateTimer = 2.6;
          p.hp = Math.max(0, p.hp - Math.min(90, vSpd * 8));
          p.knockVx = (vx / vDist) * Math.min(12, vSpd * 0.85);
          p.knockVz = (vz / vDist) * Math.min(12, vSpd * 0.85);
          this.audio.playImpact(0.45);
          this.spawnBurst(p.x, 0.9, p.z, 0xf5b31a, 6, 4);
          if (!p.droppedCash) {
            p.droppedCash = true;
            const drop = 50 + Math.floor(Math.random() * 130);
            this.save.money += drop;
            persistSave(this.save);
            this.showToast(`+Rs. ${drop}`, 'Dropped cash picked up', 'green', 1.6);
          }
          this.alertWitnesses(p.x, p.z, 36, false, 22);
          continue;
        }
        const activeCop = p.personality === 'police' && this.wantedStars > 0;
        if (!activeCop && ((hornBlaring && vDist < 16) || (vSpd > 9 && vDist < 7.5))) {
          p.state = 'fleeing';
          p.mood = 'scared';
          p.stateTimer = 4.2;
          p.fleeDirX = vx / Math.max(0.1, vDist);
          p.fleeDirZ = vz / Math.max(0.1, vDist);
        }
      }

      const distToPlayer = Math.hypot(this.px - p.x, this.pz - p.z);
      const nearCols = distToPlayer < 85 ? this.city.colliders : [];

      // Eyewitness 15 phone-call reporting window — can be interrupted if knocked out/stunned before completion
      if (p.state === 'reporting') {
        p.stateTimer -= dt;
        p.heading = Math.atan2(this.px - p.x, this.pz - p.z);
        p.handle.setPose('talk', 1);
        p.handle.group.position.set(p.x, 0.18, p.z);
        p.handle.group.rotation.y = p.heading;
        p.handle.updateAnimation(0, dt, true, this.elapsed);
        if (p.stateTimer <= 0) {
          p.reportedCrime = true;
          const heat = p.pendingHeat ?? 18;
          p.pendingHeat = 0;
          if (heat > 0) {
            this.addWantedHeat(heat, false, p.x, p.z);
          }
          p.state = 'fleeing';
          p.mood = 'scared';
          p.stateTimer = 6.5;
        }
        continue;
      }

      // Foot police patrol toward Last Known Position when searching & engage only with LoS!
      if (p.personality === 'police' && p.hp > 0) {
        if (this.wantedStars > 0 && distToPlayer < 52 && this.lifeState === 'alive') {
          p.state = 'fighting';
          p.mood = 'angry';
          p.stateTimer = Math.max(p.stateTimer, 6);
        } else if (this.wantedStars === 0 && p.state === 'fighting' && p.mood === 'angry') {
          p.state = 'walking';
          p.mood = 'normal';
          p.stateTimer = 0;
          p.handle.setPose('none', 0);
        }
      }

      if (p.state === 'fighting') {
        p.stateTimer -= dt;
        const canSeeTarget =
          p.personality !== 'police' ||
          hasLineOfSight(p.x, p.z, this.px, this.pz, nearCols);
        const destX = canSeeTarget ? this.px : this.policeLastKnownX;
        const destZ = canSeeTarget ? this.pz : this.policeLastKnownZ;
        const dxp = destX - p.x;
        const dzp = destZ - p.z;
        const dp = Math.max(0.01, Math.hypot(dxp, dzp));
        if (p.stateTimer <= 0 || distToPlayer > 56 || this.lifeState !== 'alive') {
          p.state = 'walking';
          p.mood = 'normal';
          p.handle.setPose('none', 0);
          continue;
        }
        p.heading = Math.atan2(dxp, dzp);
        const copTier = getPoliceTierConfig(this.wantedStars);
        const armedCop = p.personality === 'police' && copTier.footTactics !== 'warn' && canSeeTarget;
        const stopRange = armedCop ? 9.5 : this.activeVehicle ? 3.1 : 1.7;
        const canChaseInCar = p.personality === 'police' && this.wantedStars > 0;
        if (dp > stopRange && (!this.activeVehicle || canChaseInCar)) {
          const chaseSpd = p.personality === 'police' ? (this.activeVehicle ? 5.6 : 4.8) : 4.2;
          const avoid = computeAvoidanceTurn(p.x, p.z, p.heading, 2.2, 0.45, nearCols);
          const strafe = armedCop && dp < 16 ? Math.sin(this.elapsed * 2.1 + p.homeX) * 0.45 : 0;
          const moveH = p.heading + avoid * 0.7 + strafe;
          const col = this.resolveCircleColliders(p.x + Math.sin(moveH) * chaseSpd * dt, p.z + Math.cos(moveH) * chaseSpd * dt, 0.4);
          const ent = this.resolveEntityCollisions(col.x, col.z, 0.36, p.id);
          p.x = ent.x;
          p.z = ent.z;
          p.handle.setPose('none', 0);
          p.handle.updateAnimation(chaseSpd, dt, true, this.elapsed);
        } else if (armedCop && p.attackCooldown <= 0) {
          // 2★+ officers fire tactical sidearm shots from medium range with muzzle flash
          p.attackCooldown = copTier.footTactics === 'tactical' ? 1.05 : 1.45;
          p.handle.setPose('shoot', 0.85);
          this.audio.playGunshot?.();
          this.spawnBurst(p.x + Math.sin(p.heading) * 0.55, 1.35, p.z + Math.cos(p.heading) * 0.55, 0xffd166, 3, 2.5);
          const hitRoll = Math.random() < (this.activeVehicle ? 0.45 : 0.62);
          if (hitRoll) {
            this.applyPlayerDamage(this.activeVehicle ? 4 : 7);
          }
        } else if (p.attackCooldown <= 0 && (!this.activeVehicle || (canChaseInCar && Math.abs(this.activeVehicle.speed) < 4.5))) {
          p.attackCooldown = 1.15;
          p.handle.setPose('punch1', 0.65);
          const blocked = !this.activeVehicle && this.weapons.isBlocking;
          const dmg = this.activeVehicle ? 6 : blocked ? 3 : p.personality === 'police' ? 9 : 8;
          this.applyPlayerDamage(dmg);
          this.audio.playPunch(false);
          if (blocked) this.showToast('Blocked!', 'Damage reduced', 'info', 0.8);
        } else {
          p.handle.setPose(armedCop ? 'shoot' : 'block', 1);
          p.handle.updateAnimation(0, dt, true, this.elapsed);
        }
        p.handle.group.position.set(p.x, 0.18, p.z);
        p.handle.group.rotation.y = p.heading;
        continue;
      }

      if (p.state === 'fleeing' || p.state === 'scared') {
        p.stateTimer -= dt;
        const fleeSpd = p.state === 'fleeing' ? 5.3 : 2.6;
        const rawH = Math.atan2(p.fleeDirX, p.fleeDirZ);
        const avoid = computeAvoidanceTurn(p.x, p.z, rawH, 2.4, 0.45, nearCols);
        const moveH = rawH + avoid * 0.8;
        const col = this.resolveCircleColliders(p.x + Math.sin(moveH) * fleeSpd * dt, p.z + Math.cos(moveH) * fleeSpd * dt, 0.4);
        const ent = this.resolveEntityCollisions(col.x, col.z, 0.35, p.id);
        p.x = ent.x;
        p.z = ent.z;
        p.heading = moveH;
        p.handle.setPose('none', 0);
        p.handle.group.position.set(p.x, 0.18, p.z);
        p.handle.group.rotation.y = p.heading;
        p.handle.updateAnimation(fleeSpd, dt, true, this.elapsed);
        if (p.stateTimer <= 0) {
          p.state = 'walking';
          p.mood = 'normal';
          p.targetX = THREE.MathUtils.lerp(p.minX, p.maxX, Math.random());
          p.targetZ = THREE.MathUtils.lerp(p.minZ, p.maxZ, Math.random());
        }
        continue;
      }

      if (p.state === 'waiting' || p.state === 'talking' || p.state === 'observing' || p.state === 'idle' || p.state === 'defending' || p.state === 'interacting') {
        if (p.state !== 'waiting') {
          p.stateTimer -= dt;
          if (p.stateTimer <= 0) p.state = 'walking';
        }
        if (distToPlayer < 4.5 && (p.state === 'talking' || p.state === 'observing')) {
          p.heading = Math.atan2(this.px - p.x, this.pz - p.z);
        }
        p.handle.setPose(p.state === 'talking' ? 'talk' : p.state === 'defending' ? 'block' : 'none', 0.5);
        p.handle.group.position.set(p.x, 0.18, p.z);
        p.handle.group.rotation.y = p.heading;
        p.handle.updateAnimation(0, dt, true, this.elapsed);
        continue;
      }

      const dx = p.targetX - p.x;
      const dz = p.targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      const curSpeed = p.speed;

      if (dist < 1.2) {
        if (Math.random() < 0.22) {
          p.state = Math.random() < 0.5 ? 'observing' : 'waiting';
          p.stateTimer = 2.0 + Math.random() * 3.0;
        }
        p.targetX = THREE.MathUtils.lerp(p.minX, p.maxX, Math.random());
        p.targetZ = THREE.MathUtils.lerp(p.minZ, p.maxZ, Math.random());
      } else {
        const rawH = Math.atan2(dx, dz);
        const avoid = computeAvoidanceTurn(p.x, p.z, rawH, 2.0, 0.42, nearCols);
        const moveH = rawH + avoid * 0.75;
        const col = this.resolveCircleColliders(p.x + Math.sin(moveH) * curSpeed * dt, p.z + Math.cos(moveH) * curSpeed * dt, 0.38);
        const ent = distToPlayer < 65 ? this.resolveEntityCollisions(col.x, col.z, 0.34, p.id) : col;
        p.x = ent.x;
        p.z = ent.z;
        p.heading = moveH;
      }
      p.handle.setPose('none', 0);
      p.handle.group.position.set(p.x, 0.18, p.z);
      p.handle.group.rotation.y = p.heading;
      p.handle.updateAnimation(curSpeed, dt, true, this.elapsed);
    }
  }

  private updatePickupsAndMarkers(dt: number): void {
    for (const n of this.npcs) {
      n.marker.rotation.y += dt * 1.8;
      n.marker.position.y = 2.55 + Math.sin(this.elapsed * 3) * 0.16;
    }
    for (const p of this.pickups) {
      if (p.collected) continue;
      p.mesh.rotation.y += dt * 1.9;
      p.mesh.position.y = 1.15 + Math.sin(this.elapsed * 2.8 + p.x) * 0.18;
      if (this.mode === 'playing' && Math.hypot(this.px - p.x, this.pz - p.z) < 2.8) {
        p.collected = true;
        p.mesh.visible = false;
        this.save.money += p.amount;
        this.save.pickupsCollected.push(p.id);
        persistSave(this.save);
        this.audio.playPickup();
        this.spawnBurst(p.x, 1.2, p.z, 0x22c55e, 10, 5);
        this.showToast(`+Rs. ${p.amount.toLocaleString()}`, 'Street bonus collected', 'green', 2.4);
      }
    }
    if (this.beaconGroup.visible) {
      this.beaconGroup.rotation.y += dt * 1.4;
      const ring = this.beaconGroup.children[1];
      if (ring) {
        ring.position.y = 0.65 + Math.sin(this.elapsed * 3.4) * 0.25;
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const s = Math.max(0.1, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }
  }

  private updateRain(dt: number): void {
    if (!this.rainLines || !this.rainPositions || !this.rainLines.visible) return;
    this.rainLines.position.set(this.px, 0, this.pz);
    const pos = this.rainPositions;
    const count = pos.length / 6;
    for (let i = 0; i < count; i++) {
      let y = pos[i * 6 + 1] - 32 * dt;
      if (y < 0) y = 26;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 4] = y - 1.5;
    }
    (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateMissionBeacon(): void {
    if (!this.activeMission) {
      this.beaconGroup.visible = false;
      return;
    }
    const cp = this.activeMission.checkpoints[this.checkpointIdx];
    if (!cp) {
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconGroup.position.set(cp.x, 0.06, cp.z);
    this.beaconGroup.visible = true;
  }

  private updateMissionProgress(dt: number): void {
    if (!this.activeMission) return;
    this.missionElapsed += dt;
    if (this.missionTimeLeft !== null) {
      this.missionTimeLeft -= dt;
      if (this.missionTimeLeft <= 0) {
        const title = this.activeMission.title;
        this.activeMission = null;
        this.missionTimeLeft = null;
        this.beaconGroup.visible = false;
        this.showToast('Time Up!', `${title} failed — try again from Missions`, 'warn', 3.5);
        return;
      }
    }
    const cp = this.activeMission.checkpoints[this.checkpointIdx];
    if (!cp) return;
    const rad = cp.radius ?? 7.5;
    if (Math.hypot(this.px - cp.x, this.pz - cp.z) <= rad) {
      this.audio.playPickup();
      this.spawnBurst(cp.x, 1.5, cp.z, 0xf5b31a, 14, 7);
      this.checkpointIdx++;
      if (this.checkpointIdx >= this.activeMission.checkpoints.length) {
        // Completed!
        const m = this.activeMission;
        this.save.money += m.reward;
        if (!this.save.completedMissions.includes(m.id)) {
          this.save.completedMissions.push(m.id);
        }
        const prevBest = this.save.bestTimes[m.id];
        if (!prevBest || this.missionElapsed < prevBest) {
          this.save.bestTimes[m.id] = Math.round(this.missionElapsed * 10) / 10;
        }
        persistSave(this.save);
        this.audio.playMissionComplete();
        this.showToast(`Mission Complete: ${m.title}`, `+Rs. ${m.reward.toLocaleString()} earned`, 'gold', 4.5);
        this.activeMission = null;
        this.missionTimeLeft = null;
        this.beaconGroup.visible = false;
      } else {
        const nextCp = this.activeMission.checkpoints[this.checkpointIdx];
        this.showToast(`Checkpoint Reached`, `Next: ${nextCp.label}`, 'info', 2.0);
        this.updateMissionBeacon();
      }
    }
  }

  private updateCamera(dt: number): void {
    const driving = this.activeVehicle !== null;
    const isHood = driving && this.cameraPreset === 'hood';

    if (isHood) {
      const v = this.activeVehicle!;
      const sp = VEHICLE_SPECS[v.type];
      const vehBaseY = Math.max(0, v.handle.group.position.y);
      const hoodY = vehBaseY + (v.type === 'bus' ? 2.2 : sp.height * 0.92);
      const fwdX = Math.sin(v.heading);
      const fwdZ = Math.cos(v.heading);
      const hOffset = v.type === 'bus' ? 2.2 : sp.length * 0.14;
      this.camera.position.set(
        v.x + fwdX * hOffset,
        hoodY + (Math.random() - 0.5) * this.cameraShake * 0.4,
        v.z + fwdZ * hOffset
      );
      const lookYaw = v.heading + this.camYaw;
      this.camera.lookAt(
        v.x + Math.sin(lookYaw) * 28,
        hoodY - 0.25 + (this.camPitch - 0.28) * -12,
        v.z + Math.cos(lookYaw) * 28
      );
      const speedRatio = Math.abs(v.speed) / sp.maxSpeed;
      const targetFov = 68 + speedRatio * 14 + (this.boosting ? 5 : 0);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const reversing = driving && this.activeVehicle!.speed < -2.2 && !this.isDraggingCam && !this.pointerLocked;
    const baseYaw = driving
      ? this.activeVehicle!.heading + (reversing ? 0 : Math.PI) + this.camYaw
      : this.camYaw;
    const aiming = !driving && this.weapons.isAiming;
    const armed = !driving && this.weapons.weaponId === 'pistol';
    const presetMult = this.cameraPreset === 'wide' ? 1.28 : this.cameraPreset === 'close' ? 0.82 : 1.0;
    // Low 2004 San Andreas chase cam:
    //   On foot: 3.4 m behind, 1.55 m up, looking at chest, FOV 68
    //   In car:  6.2 m behind (bus 9.4 m), 2.1 m up, looking at trunk/roof line, FOV 74
    const baseDist = driving ? (this.activeVehicle!.type === 'bus' ? 9.4 : 6.2) : aiming ? 2.4 : armed ? 3.1 : 3.4;
    const dist = THREE.MathUtils.clamp(baseDist * (aiming || armed ? 1 : presetMult) + (aiming ? 0 : this.zoomOffset * (armed ? 0.35 : 0.6)), 2.0, 18.0);
    this.camDist = THREE.MathUtils.damp(this.camDist, dist, 9, dt);

    const pitchBoost = this.cameraPreset === 'wide' ? 0.05 : this.cameraPreset === 'close' ? -0.04 : 0;
    const minPitch = armed || aiming ? -0.38 : -0.04;
    const activePitch = THREE.MathUtils.clamp(this.camPitch + (aiming ? 0 : pitchBoost), minPitch, 0.72);
    const elev = Math.sin(activePitch) * this.camDist * 0.55;
    const horiz = Math.cos(activePitch) * this.camDist;
    const sideOff = aiming ? 0.74 : armed ? 0.46 : 0;
    const sideX = Math.cos(baseYaw) * sideOff;
    const sideZ = -Math.sin(baseYaw) * sideOff;
    const targetLook = _vec3B.set(this.px + sideX, this.py + (driving ? 1.35 : aiming ? 1.48 : 1.35), this.pz + sideZ);
    const targetPos = _vec3A.set(
      this.px + Math.sin(baseYaw) * horiz + sideX,
      Math.max(this.py + 0.85, this.py + (driving ? 2.1 : aiming ? 1.52 : 1.55) + elev),
      this.pz + Math.cos(baseYaw) * horiz + sideZ
    );

    // Lightweight building collision avoidance so camera stays outside walls
    for (let s = 0.25; s <= 1.0; s += 0.15) {
      const sx = THREE.MathUtils.lerp(targetLook.x, targetPos.x, s);
      const sy = THREE.MathUtils.lerp(targetLook.y, targetPos.y, s);
      const sz = THREE.MathUtils.lerp(targetLook.z, targetPos.z, s);
      let blocked = false;
      for (const c of this.city.colliders) {
        if (!c.isSolid || c.height < sy) continue;
        if (sx >= c.minX - 0.6 && sx <= c.maxX + 0.6 && sz >= c.minZ - 0.6 && sz <= c.maxZ + 0.6) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const c of this.streamer.getExtraCollidersNear(sx, sz, 4)) {
          if (!c.isSolid || c.height < sy) continue;
          if (sx >= c.minX - 0.6 && sx <= c.maxX + 0.6 && sz >= c.minZ - 0.6 && sz <= c.maxZ + 0.6) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        const pull = Math.max(0.24, s - 0.14);
        targetPos.set(
          THREE.MathUtils.lerp(targetLook.x, targetPos.x, pull),
          THREE.MathUtils.lerp(targetLook.y, targetPos.y, pull) + 0.4,
          THREE.MathUtils.lerp(targetLook.z, targetPos.z, pull)
        );
        break;
      }
    }

    const dampK = driving ? 7.5 : 9.0;
    this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, targetPos.x, dampK, dt);
    this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, targetPos.y, dampK, dt);
    this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, targetPos.z, dampK, dt);

    this.currentCamLook.x = THREE.MathUtils.damp(this.currentCamLook.x, targetLook.x, 12, dt);
    this.currentCamLook.y = THREE.MathUtils.damp(this.currentCamLook.y, targetLook.y, 12, dt);
    this.currentCamLook.z = THREE.MathUtils.damp(this.currentCamLook.z, targetLook.z, 12, dt);

    // Apply decaying camera shake
    let sx = 0;
    let sy = 0;
    if (this.cameraShake > 0.005) {
      sx = (Math.random() - 0.5) * this.cameraShake;
      sy = (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.1);
    }

    this.camera.position.set(this.currentCamPos.x + sx, Math.max(0.85, this.currentCamPos.y + sy), this.currentCamPos.z);
    this.camera.lookAt(this.currentCamLook);

    // Dynamic FOV: 68 on foot, 74 in car (+ mild speed punch), 50 aiming
    const speedRatio = driving ? Math.abs(this.activeVehicle!.speed) / VEHICLE_SPECS[this.activeVehicle!.type].maxSpeed : 0;
    const targetFov = aiming ? 50 : driving ? 74 + speedRatio * 9 + (this.boosting ? 3.5 : 0) : 68;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, aiming ? 9.5 : 6.0, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private showToast(text: string, subtext: string | undefined, tone: 'gold' | 'green' | 'info' | 'warn', seconds = 2.8): void {
    this.toast = { text, subtext, tone };
    this.toastTimer = seconds;
  }

  // ===== HUD SNAPSHOT =====

  private emitHud(): void {
    const distId = getDistrictAt(this.px, this.pz);
    const distDef = DISTRICTS[distId];
    let contextPrompt: string | null = null;
    let contextAction: 'enter' | 'talk' | 'chai' | null = null;

    if (this.mode === 'playing' && !this.activeVehicle && !this.activeDialogue && this.lifeState === 'alive') {
      const nv = this.findNearestVehicle(4.6);
      const nt = this.findNearestTraffic(5.2);
      const nn = this.findNearestNpc(4.6);
      const np = this.findNearestPedestrianInteract(4.2);
      const nc = this.streamer.getChaiSpotsNear(this.px, this.pz, 2.2)[0] ?? null;
      const opts: Array<{ d: number; prompt: string; action: 'enter' | 'talk' | 'chai' }> = [];
      if (nv) opts.push({ d: Math.hypot(nv.x - this.px, nv.z - this.pz), prompt: `Enter ${VEHICLE_SPECS[nv.type].name}`, action: 'enter' });
      if (nt) opts.push({ d: Math.hypot(nt.x - this.px, nt.z - this.pz), prompt: `Hijack ${VEHICLE_SPECS[nt.type].name}`, action: 'enter' });
      if (nn) opts.push({ d: Math.hypot(nn.x - this.px, nn.z - this.pz), prompt: `Talk to ${nn.def.name}`, action: 'talk' });
      if (np) opts.push({ d: Math.hypot(np.x - this.px, np.z - this.pz), prompt: `Talk to ${np.name}`, action: 'talk' });
      if (nc) opts.push({ d: Math.hypot(nc.x - this.px, nc.z - this.pz), prompt: 'Chai Rs. 40', action: 'chai' });
      if (opts.length > 0) {
        opts.sort((a, b) => a.d - b.d);
        contextPrompt = opts[0].prompt;
        contextAction = opts[0].action;
      }
    }

    const minimapEntities: MinimapEntity[] = [];
    MAP_LANDMARKS.forEach((l) => minimapEntities.push({ x: l.x, z: l.z, kind: 'landmark', label: l.label }));
    this.repairBays.forEach((b) => minimapEntities.push({ x: b.x, z: b.z, kind: 'spray', color: '#22c55e' }));
    this.stuntRamps.forEach((r) => minimapEntities.push({ x: r.x, z: r.z, kind: 'stunt', color: '#f5b31a' }));
    this.speedTraps.forEach((s) => minimapEntities.push({ x: s.x, z: s.z, kind: 'speedtrap', color: '#38bdf8' }));
    this.police.forEach((c) => {
      if (c.active) {
        minimapEntities.push({
          x: c.x,
          z: c.z,
          kind: 'police',
          color: '#ef4444',
          heading: c.heading,
          coneDist: this.policeSuspectUnknown ? 28 : 48,
          coneHalfFov: 0.56,
        });
      }
    });
    if (this.activeFare) {
      minimapEntities.push({ x: this.activeFare.x, z: this.activeFare.z, kind: 'fare', color: this.activeFare.stage === 'pickup' ? '#38bdf8' : '#22c55e' });
    }
    this.vehicles.forEach((v) => {
      if (v !== this.activeVehicle) {
        minimapEntities.push({
          x: v.x,
          z: v.z,
          kind: 'vehicle',
          color: v.type === 'boat' ? '#06b6d4' : v.isPlayerOwned ? '#f5b31a' : '#cbd5e1',
          label: v.type === 'boat' ? 'Boat' : undefined,
        });
      }
    });
    this.npcs.forEach((n) => minimapEntities.push({ x: n.x, z: n.z, kind: 'npc' }));
    this.pickups.forEach((p) => {
      if (!p.collected) minimapEntities.push({ x: p.x, z: p.z, kind: 'pickup' });
    });
    const remotePlayers = this.mp.getRemotePlayers();
    for (const rp of remotePlayers) {
      minimapEntities.push({ x: rp.x, z: rp.z, kind: 'player', color: rp.accent, label: rp.name });
    }

    let activeMissionSnap: HudSnapshot['activeMission'] = null;
    let checkpointWorld: { x: number; z: number } | null = null;
    if (this.activeMission) {
      const cp = this.activeMission.checkpoints[this.checkpointIdx];
      if (cp) {
        checkpointWorld = { x: cp.x, z: cp.z };
        activeMissionSnap = {
          id: this.activeMission.id,
          title: this.activeMission.title,
          category: this.activeMission.category,
          checkpointIndex: this.checkpointIdx,
          totalCheckpoints: this.activeMission.checkpoints.length,
          checkpointLabel: cp.label,
          distanceM: Math.round(Math.hypot(cp.x - this.px, cp.z - this.pz)),
          timeRemaining: this.missionTimeLeft !== null ? Math.max(0, Math.ceil(this.missionTimeLeft)) : null,
          reward: this.activeMission.reward,
        };
        minimapEntities.push({ x: cp.x, z: cp.z, kind: 'mission' });
      }
    }

    const osmStatus = this.osmStore.getStatus();
    const roadCacheKey = `${Math.round(this.px / 14)},${Math.round(this.pz / 14)},${osmStatus.cachedTiles},${osmStatus.importedRoads}`;
    if (roadCacheKey !== this.minimapCacheKey) {
      this.minimapCacheKey = roadCacheKey;
      this.cachedMinimapRoads = this.osmStore
        .getRoadsInBounds(this.px - 420, this.px + 420, this.pz - 420, this.pz + 420)
        .filter((r): r is OsmRoadEdge & { highway: MinimapRoad['highway'] } => r.highway !== 'footway')
        .slice(0, 120)
        .map((r) => ({
          highway: r.highway,
          width: r.width,
          points: r.points,
        }));
    }
    const minimapRoads = this.cachedMinimapRoads;

    const speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;
    const wgs = localToWgs84(this.px, this.pz, WORLD_GEO_SCALE);
    const nearestNb = findNearestNeighborhood(this.px, this.pz);
    const life = evaluateCityLife(this.timeOfDay, this.weather === 'rain');
    const physStats = this.physics.getStats();
    const secStats = this.streamer.getStats();
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const memoryMb = perfMem ? perfMem / (1024 * 1024) : secStats.estimatedMb;

    this.onHud({
      mode: this.mode,
      money: this.save.money,
      district: distId,
      districtName: nearestNb.distanceM < 220 ? nearestNb.neighborhood.name : distDef.name,
      districtUrdu: nearestNb.distanceM < 220 ? nearestNb.neighborhood.urdu : distDef.urdu,
      speedKmh,
      inVehicle: this.activeVehicle !== null,
      vehicleId: this.activeVehicle?.type ?? null,
      vehicleName: this.activeVehicle ? VEHICLE_SPECS[this.activeVehicle.type].name : '',
      vehicleColor: this.activeVehicle?.color ?? '',
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.activeVehicle ? this.activeVehicle.heading : this.pHeading,
      timeOfDay: this.timeOfDay,
      timePreset: this.save.timePreset,
      autoCycle: this.autoCycle,
      weather: this.weather,
      graphicsQuality: this.graphicsQuality,
      graphicsSettings: this.graphicsSettings,
      cameraPreset: this.cameraPreset,
      mobileSteerMode: this.mobileSteerMode,
      mouseSensitivity: this.mouseSensitivity,
      invertMouseY: this.invertMouseY,
      pointerLocked: this.pointerLocked,
      assetsLoaded: this.assets.getStatus().loadedCount,
      assetsMissing: this.assets.getStatus().missingCount,
      assetsTotal: this.assets.getStatus().totalCount,
      muted: this.audio.isMuted(),
      contextPrompt,
      contextAction,
      activeMission: activeMissionSnap,
      dialogue: this.activeDialogue,
      toast: this.toast,
      completedCount: this.save.completedMissions.length,
      totalMissions: MISSIONS.length,
      minimapEntities,
      mpOnlineCount: this.mp.isConnected() ? this.mp.getSnapshot().players.length : 0,
      minimapRoads,
      checkpointWorld,
      fpsHint: 'ok',
      fps: this.measuredFps,
      frameMs: this.measuredFrameMs,
      memoryMb,
      lat: wgs.lat,
      lng: wgs.lng,
      neighborhoodName: nearestNb.neighborhood.name,
      neighborhoodUrdu: nearestNb.neighborhood.urdu,
      rushLabel: life.rushLabel,
      shopsOpenRatio: life.shopsOpenRatio,
      trafficCount: this.traffic.length,
      pedestrianCount: this.peds.length,
      physicsReady: physStats.ready,
      physicsBodies: physStats.bodyCount,
      physicsColliders: physStats.colliderCount,
      sectorKey: secStats.currentSectorKey,
      nearSectors: secStats.nearCount,
      midSectors: secStats.midCount,
      farSectors: secStats.farCount,
      unloadedSectors: secStats.unloadedTotal,
      importedBuildings: secStats.importedBuildings,
      importedRoads: secStats.importedRoads,
      osmState: osmStatus.state,
      osmCachedTiles: osmStatus.cachedTiles,
      osmLiveRoads: osmStatus.liveRoads,
      osmLiveBuildings: osmStatus.liveBuildings,
      osmBaselineRoads: osmStatus.baselineRoads,
      osmLastError: osmStatus.lastError,
      surfaceType: this.surfaceType,
      headlightMode: this.headlightMode,
      boosting: this.boosting,
      health: Math.round(this.health),
      armor: Math.round(this.armor),
      stamina: Math.round(this.stamina),
      lifeState: this.lifeState,
      lifeHospitalName: this.lifeHospitalName,
      wantedStars: this.wantedStars,
      wantedEvading: this.wantedEvading,
      wantedCooldownPct:
        this.wantedStars > 0
          ? Math.max(0, Math.min(100, (this.wantedEvadeTimer / Math.max(1, getPoliceTierConfig(this.wantedStars).evadeSeconds)) * 100))
          : 0,
      wantedSearch:
        this.wantedStars > 0
          ? {
              x: this.policeLastKnownX,
              z: this.policeLastKnownZ,
              radius: this.policeSearchRadius,
              suspectUnknown: this.policeSuspectUnknown,
              dispatching: this.policeDispatchTimer > 0,
              apbLabel: this.policeHotVehicleLabel,
            }
          : null,
      radioStation: this.radioStation,
      radioStationLabel: RADIO_STATION_LABELS[this.radioStation],
      canToggleFare:
        this.activeVehicle !== null && ['qingqi', 'mehran', 'alto', 'corolla'].includes(this.activeVehicle.type),
      activeFare: this.activeFare
        ? {
            stage: this.activeFare.stage,
            label: this.activeFare.label,
            distanceM: Math.round(Math.hypot(this.activeFare.x - this.px, this.activeFare.z - this.pz)),
            reward: this.activeFare.reward,
          }
        : null,
      stuntJumpsDone: this.save.stuntJumpsDone.length,
      stuntJumpsTotal: STUNT_JUMPS.length,
      faresCompleted: this.save.faresCompleted,
      actionBanner: this.actionBanner,
      weaponId: this.weapons.weaponId,
      ammoInMag: this.weapons.ammoInMag,
      magSize: this.weapons.magSize,
      reserveAmmo: this.weapons.reserveAmmo,
      isReloading: this.weapons.isReloading,
      isAiming: this.weapons.isAiming,
      isBlocking: this.weapons.isBlocking,
      hitMarker: this.weapons.hitMarker,
      targetHpPct: this.weapons.targetHpPct,
      targetName: this.weapons.targetName,
      contextLost: this.contextLost,
      vehicleTelemetry: this.lastVehicleTelemetry
        ? {
            gearLabel: this.lastVehicleTelemetry.gearLabel,
            rpm: this.lastVehicleTelemetry.rpm,
            redlineRpm: this.lastVehicleTelemetry.redlineRpm,
            absActive: this.lastVehicleTelemetry.absActive,
            tcActive: this.lastVehicleTelemetry.tcActive,
            handbrakeActive: this.lastVehicleTelemetry.handbrakeActive,
            driftAngleDeg: this.lastVehicleTelemetry.driftAngleDeg,
            rollDeg: this.lastVehicleTelemetry.rollDeg,
            pitchDeg: this.lastVehicleTelemetry.pitchDeg,
            wheelCompressions: this.lastVehicleTelemetry.wheelCompressions,
            damage: this.lastVehicleTelemetry.damage,
            isFlipped: this.lastVehicleTelemetry.isFlipped,
            lastImpactImpulse: this.lastVehicleTelemetry.lastImpactImpulse,
          }
        : null,
    });
  }

  // ===== EVENT LISTENERS =====

  private normalizeKeyCode(e: KeyboardEvent): string {
    if (e.code && e.code !== 'Unidentified') return e.code;
    const k = e.key;
    if (k === ' ') return 'Space';
    if (k === 'Escape' || k === 'Esc') return 'Escape';
    if (k === 'Enter') return 'Enter';
    if (k === 'Tab') return 'Tab';
    if (k === 'Shift') return 'ShiftLeft';
    if (k === 'Control') return 'ControlLeft';
    if (k.startsWith('Arrow')) return k;
    if (k.length === 1) {
      const upper = k.toUpperCase();
      if (upper >= 'A' && upper <= 'Z') return `Key${upper}`;
      if (upper >= '0' && upper <= '9') return `Digit${upper}`;
    }
    return e.code || k;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = this.normalizeKeyCode(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) || (code === 'Tab' && this.mode === 'playing')) {
      e.preventDefault();
    }
    if (this.mode === 'title' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startGame();
      return;
    }
    if (code === 'Escape' && this.mode !== 'title') {
      // Non-destructive ESC priority: unlock mouse first without pausing gameplay!
      if (this.pointerLocked || document.pointerLockElement === this.renderer.domElement) {
        this.exitPointerLock();
        this.showToast('Mouse Unlocked', 'Press ESC again to pause · Press L to lock', 'info', 2.2);
        this.emitHud();
        return;
      }
      this.setPaused(this.mode !== 'paused');
      return;
    }
    if (this.mode !== 'playing') return;

    const alreadyHeld = this.keys.has(code);
    this.keys.add(code);

    if ((code === 'KeyF' || code === 'Enter') && !alreadyHeld) {
      e.preventDefault();
      this.triggerInteract();
    }
    if (code === 'KeyC' && !alreadyHeld) {
      this.cycleCameraPreset();
    }
    if (code === 'KeyZ' && !alreadyHeld) {
      this.recenterCamera();
    }
    if (code === 'KeyL' && !alreadyHeld) {
      this.togglePointerLock();
    }
    if (code === 'KeyG' && !alreadyHeld) {
      this.cycleHeadlightMode();
    }
    if (code === 'KeyR' && !alreadyHeld) {
      if (this.activeVehicle) this.cycleRadioStation();
      else this.startReload();
    }
    if (code === 'Digit1' && !alreadyHeld) {
      this.selectWeapon('unarmed');
    }
    if (code === 'Digit2' && !alreadyHeld) {
      this.selectWeapon('pistol');
    }
    if ((code === 'KeyX' || code === 'ControlLeft') && !this.activeVehicle && !alreadyHeld) {
      this.triggerDodge();
    }
    if (code === 'KeyV' && this.activeVehicle && !alreadyHeld) {
      this.recoverCurrentVehicle();
    }
    if (code === 'Tab' && this.activeVehicle && !alreadyHeld) {
      this.toggleFareMode();
    }
    if (code === 'Space' && !this.activeVehicle) {
      this.jumpBufferTimer = 0.14;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const code = this.normalizeKeyCode(e);
    this.keys.delete(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.keys.delete('ShiftLeft');
      this.keys.delete('ShiftRight');
    }
  };

  private onBlur = () => {
    this.keys.clear();
    this.resetVirtualInput();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.pointerJustLocked = false;
    this.weapons.isAiming = false;
    this.weapons.isBlocking = false;
    this.boosting = false;
    this.isDraggingCam = false;
    this.activeCamPointerId = null;
    this.exitPointerLock();
    this.audio.updateWindAndSurface(0, false);
    this.audio.setHorn(false);
  };

  private onResize = () => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      const dpr = this.renderer.getPixelRatio();
      this.composer.setSize(w, h);
      this.bloomPass?.resolution.set(w, h);
      this.fxaaPass?.material.uniforms['resolution'].value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    this.focusCanvas();
    if (e.button === 1) {
      e.preventDefault();
      this.recenterCamera();
      return;
    }
    this.audio.unlock();
    if (e.pointerType === 'mouse' && e.button === 2 && this.mode === 'playing') {
      this.mouseRightDown = true;
      if (this.pointerLocked) return;
      if (this.activeCamPointerId === null) {
        this.activeCamPointerId = e.pointerId;
        this.isDraggingCam = true;
        this.camYawVel = 0;
        this.camPitchVel = 0;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.camIdleTimer = 0;
      }
      return;
    }
    // Left-click attacks/shoots immediately on foot; press [L] for FPS mouse lock or drag to look cleanly
    if (e.pointerType === 'mouse' && e.button === 0 && this.mode === 'playing') {
      this.pointerJustLocked = false;
      this.mouseLeftDown = true;
      if (!this.activeVehicle) {
        this.triggerPrimaryAttack();
      }
    }
    if (this.activeCamPointerId !== null) return;
    this.activeCamPointerId = e.pointerId;
    this.isDraggingCam = true;
    this.camYawVel = 0;
    this.camPitchVel = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camIdleTimer = 0;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  // Fallback mouse handlers for chorded button presses (e.g. clicking LMB while holding RMB),
  // which per the Pointer Events spec fire mousedown/mouseup + pointermove instead of pointerdown/pointerup.
  private onMouseDown = (e: MouseEvent) => {
    if (e.target !== this.renderer.domElement || this.mode !== 'playing') return;
    this.audio.unlock();
    const prevLeft = this.mouseLeftDown;
    this.mouseLeftDown = (e.buttons & 1) !== 0 || e.button === 0;
    this.mouseRightDown = (e.buttons & 2) !== 0 || e.button === 2;
    if (e.button === 0 && !prevLeft && !this.activeVehicle) {
      this.pointerJustLocked = false;
      this.triggerPrimaryAttack();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    this.mouseLeftDown = (e.buttons & 1) !== 0;
    this.mouseRightDown = (e.buttons & 2) !== 0;
    if (!this.mouseLeftDown) {
      this.pointerJustLocked = false;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    if (e.pointerType === 'mouse') {
      const prevLeft = this.mouseLeftDown;
      this.mouseLeftDown = (e.buttons & 1) !== 0;
      this.mouseRightDown = (e.buttons & 2) !== 0;
      if (!prevLeft && this.mouseLeftDown && !this.activeVehicle) {
        this.pointerJustLocked = false;
        this.triggerPrimaryAttack();
      }
    }
    if (this.pointerLocked) {
      this.rotateCameraBy(e.movementX, e.movementY);
      return;
    }
    if (!this.isDraggingCam || e.pointerId !== this.activeCamPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.rotateCameraBy(dx, dy);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.mouseLeftDown = (e.buttons & 1) !== 0;
      this.mouseRightDown = (e.buttons & 2) !== 0;
      if (!this.mouseLeftDown) {
        this.pointerJustLocked = false;
      }
    }
    if (e.pointerId === this.activeCamPointerId && !(e.pointerType === 'mouse' && (this.mouseLeftDown || this.mouseRightDown))) {
      this.activeCamPointerId = null;
      this.isDraggingCam = false;
      this.renderer.domElement.style.cursor = this.pointerLocked ? 'none' : 'grab';
    }
  };

  private onDoubleClick = (e: MouseEvent) => {
    if (e.target === this.renderer.domElement && this.mode === 'playing') {
      this.recenterCamera();
    }
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    const changed = locked !== this.pointerLocked;
    this.pointerLocked = locked;
    if (locked) {
      this.pointerLockFailed = false;
    } else {
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.pointerJustLocked = false;
    }
    this.renderer.domElement.style.cursor = locked ? 'none' : 'grab';
    if (changed && locked && this.mode === 'playing') {
      this.showToast('Mouse Lock Active', 'Move mouse to look · Press ESC or L to unlock', 'info', 2.2);
    }
    this.emitHud();
  };

  private onPointerLockError = () => {
    this.pointerLocked = false;
    this.pointerLockFailed = true;
    this.pointerJustLocked = false;
    this.renderer.domElement.style.cursor = 'grab';
    this.emitHud();
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing') return;
    e.preventDefault();
    this.targetZoomOffset = THREE.MathUtils.clamp(this.targetZoomOffset + e.deltaY * 0.009, -3.2, 11.5);
    this.camIdleTimer = 0;
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.audio.setSuspended(true);
    this.emitHud();
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.audio.setSuspended(document.hidden);
    this.applyEnvironment();
    this.lastTime = performance.now();
    this.emitHud();
  };

  private onVisibilityChange = () => {
    this.pausedByHidden = document.hidden;
    if (document.hidden) {
      this.keys.clear();
      this.resetVirtualInput();
    }
    this.audio.setSuspended(document.hidden || this.contextLost);
    if (!document.hidden) {
      this.lastTime = performance.now();
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown, { capture: true });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.addEventListener('dblclick', this.onDoubleClick);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  // ===== SOFTWARE-WEBGL SAFE LOOP =====

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext | null;
    if (!gl || gl.isContextLost?.()) {
      this.frameId = window.setTimeout(cb, 200);
      return;
    }
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync && !gl.isContextLost?.()) gl.deleteSync(sync);
        return;
      }
      if (gl.isContextLost?.()) {
        this.frameId = window.setTimeout(cb, 200);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    if (this.pausedByHidden || this.contextLost || document.hidden) {
      this.lastTime = performance.now();
      if (this.isSoftwareGl) {
        this.frameId = window.setTimeout(this.tick, 200);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
      return;
    }
    const now = performance.now();
    const targetFps = this.graphicsSettings.targetFps;
    if (!this.isSoftwareGl && targetFps > 0 && now - this.lastTime < 1000 / targetFps - 1.5) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsSamples++;
    this.fpsAccum += Math.max(0.001, rawDt);
    if (this.fpsAccum >= 0.4) {
      this.measuredFps = Math.min(240, Math.round(this.fpsSamples / this.fpsAccum));
      this.measuredFrameMs = (this.fpsAccum / this.fpsSamples) * 1000;
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    this.stepSimulation(dt);
    if (this.composer && !this.isSoftwareGl && (this.graphicsSettings.postProcessing || this.graphicsSettings.antiAliasing)) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.075) {
      this.hudTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private startLoop(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.lastTime = performance.now();
    this.tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('dblclick', this.onDoubleClick);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.exitPointerLock();
    if (this.skidMarks.length > 0) {
      this.skidMarks[0].geometry.dispose();
    }
    this.skidAsphaltMat?.dispose();
    this.skidSandMat?.dispose();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposeObjectTree = (root: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mat = obj.material;
          if (Array.isArray(mat)) {
            for (const m of mat) {
              if (m && !disposedMats.has(m)) {
                disposedMats.add(m);
                m.dispose();
              }
            }
          } else if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      });
    };
    for (const bay of this.repairBays) disposeObjectTree(bay.group);
    for (const r of this.stuntRamps) disposeObjectTree(r.mesh);
    for (const s of this.speedTraps) disposeObjectTree(s.mesh);
    for (const p of this.pickups) disposeObjectTree(p.mesh);
    for (const pt of this.particles) disposeObjectTree(pt.mesh);
    disposeObjectTree(this.beaconGroup);
    disposeObjectTree(this.rainLines);
    this.clearRemoteAvatars();
    this.mp.dispose();
    this.weapons.dispose();
    this.audio.dispose();
    this.assets.dispose();
    this.physics.dispose();
    this.streamer.dispose();
    this.osmStore.dispose();
    this.envRenderTarget?.dispose();
    this.sky.dispose();
    this.composer?.dispose();
    this.city.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
