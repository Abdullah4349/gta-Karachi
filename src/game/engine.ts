import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AssetPipeline } from './assetPipeline';
import { KarachiAudio } from './audio';
import { buildKarachiCity, BuiltCity } from './cityBuilder';
import {
  CASH_PICKUPS,
  DISTRICTS,
  getDistrictAt,
  getTrafficLoopWaypoints,
  MAP_LANDMARKS,
  NPC_CONTACTS,
  OCEAN_START_Z,
  WORLD_LIMIT,
} from './cityConfig';
import { CharacterHandle, createCharacter } from './characterFactory';
import { MISSIONS } from './missions';
import { createKarachiSky, SkySystem } from './skySystem';
import { clearSave, loadSave, persistSave } from './storage';
import { buildProceduralTextures, ProceduralTexturePack } from './textures';
import {
  AssetStatusSnapshot,
  CameraPreset,
  DistrictId,
  GameMode,
  GraphicsQuality,
  HudSnapshot,
  MinimapEntity,
  MissionDef,
  MobileSteerMode,
  NpcContactDef,
  SaveData,
  TimePreset,
  Vec2,
  VehicleId,
  VirtualInputState,
  WeatherMode,
} from './types';
import { VEHICLE_SPECS } from './vehicleData';
import { createVehicleModel, VehicleModelHandle } from './vehicleFactory';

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
}

interface TrafficCar {
  type: VehicleId;
  handle: VehicleModelHandle;
  waypoints: Vec2[];
  wpIndex: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  targetSpeed: number;
  wheelSpin: number;
  laneOffset: number;
}

interface Pedestrian {
  handle: CharacterHandle;
  x: number;
  z: number;
  heading: number;
  speed: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  targetX: number;
  targetZ: number;
}

interface NpcEntity {
  def: NpcContactDef;
  handle: CharacterHandle;
  marker: THREE.Mesh;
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
const _skyColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();

const TIME_PRESET_HOURS: Record<TimePreset, number> = {
  morning: 7.4,
  noon: 12.6,
  golden: 17.5,
  night: 21.6,
};

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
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
  private audio = new KarachiAudio();

  private save: SaveData;
  private mode: GameMode = 'title';
  private timeOfDay = TIME_PRESET_HOURS.golden;
  private autoCycle = true;
  private weather: WeatherMode = 'clear';
  private graphicsQuality: GraphicsQuality = 'medium';
  private cameraPreset: CameraPreset = 'chase';
  private mobileSteerMode: MobileSteerMode = 'buttons';
  private mouseSensitivity = 1.0;
  private invertMouseY = false;
  private pointerLocked = false;
  private _sunDir = new THREE.Vector3(0.4, 0.4, 0.4);

  // Player state
  private player: CharacterHandle;
  private px = 0;
  private py = 0;
  private pz = 22;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = Math.PI; // Facing Empress Market along Saddar road
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private activeVehicle: ParkedVehicle | null = null;
  private vehicles: ParkedVehicle[] = [];
  private traffic: TrafficCar[] = [];
  private peds: Pedestrian[] = [];
  private npcs: NpcEntity[] = [];
  private pickups: PickupEntity[] = [];
  private particles: Particle[] = [];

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
    this.mobileSteerMode = this.save.mobileSteerMode ?? 'buttons';
    this.mouseSensitivity = this.save.mouseSensitivity ?? 1.0;
    this.invertMouseY = Boolean(this.save.invertMouseY);
    this.timeOfDay = TIME_PRESET_HOURS[this.save.timePreset] ?? TIME_PRESET_HOURS.golden;
    this.audio.setMuted(this.save.muted);

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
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
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.4, 520);

    // 3-point warm/cool outdoor Karachi lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xffe1bd, 0x6c5b4a, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdca0, 2.2);
    this.sunLight.position.set(60, 80, 40);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 75;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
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

    // Build textures & Karachi world
    this.textures = buildProceduralTextures(this.renderer);
    this.city = buildKarachiCity(this.textures);
    this.scene.add(this.city.root);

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

    // Spawn iconic Karachi vehicles across Saddar & districts
    this.spawnInitialVehicles();
    this.spawnTraffic();
    this.spawnPedestrians();
    this.spawnNpcs();
    this.spawnPickups();
    this.initParticlePool();
    this.initRainSystem();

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
    const spots: Array<{ id: VehicleId; x: number; z: number; heading: number; color?: string; owned?: boolean }> = [
      // Right beside player at Saddar starting plaza!
      { id: 'mehran', x: -3.2, z: 14, heading: Math.PI, color: this.save.vehicleColors.mehran, owned: true },
      { id: 'qingqi', x: 4.0, z: 11, heading: Math.PI },
      // Empress Market & Saddar variety
      { id: 'cd70', x: -9.5, z: 22, heading: Math.PI * 0.5 },
      { id: 'bus', x: 3.8, z: -26, heading: Math.PI },
      { id: 'corolla', x: 59, z: 10, heading: 0 },
      { id: 'civic', x: 68, z: -20, heading: Math.PI },
      { id: 'alto', x: -60, z: -12, heading: 0 },
      { id: 'yamaha', x: 18, z: 116, heading: Math.PI / 2 },
    ];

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
  }

  private spawnTraffic(): void {
    const loops = getTrafficLoopWaypoints();
    const types: VehicleId[] = ['mehran', 'qingqi', 'corolla', 'alto', 'cd70', 'bus', 'civic', 'yamaha'];
    const trafficColors = ['#f4f2ec', '#cfd4da', '#224c8a', '#9e2a2b', '#1b6b52', '#e8a81c', '#2b3038'];

    for (let i = 0; i < 12; i++) {
      const loop = loops[i % loops.length];
      const wpIndex = i % loop.length;
      const next = loop[(wpIndex + 1) % loop.length];
      const cur = loop[wpIndex];
      const t = (i * 0.29) % 0.85;
      const x = THREE.MathUtils.lerp(cur.x, next.x, t);
      const z = THREE.MathUtils.lerp(cur.z, next.z, t);
      const heading = Math.atan2(next.x - cur.x, next.z - cur.z);
      const type = types[i % types.length];
      const laneOffset = 3.8;
      const nx = Math.cos(heading) * laneOffset;
      const nz = -Math.sin(heading) * laneOffset;
      const color = type === 'bus' ? '#e9eef2' : type === 'qingqi' ? '#f5b31a' : trafficColors[i % trafficColors.length];
      const handle = createVehicleModel(type, this.textures, color);
      handle.group.position.set(x + nx, 0, z + nz);
      handle.group.rotation.y = heading;
      this.scene.add(handle.group);
      this.traffic.push({
        type,
        handle,
        waypoints: loop,
        wpIndex: (wpIndex + 1) % loop.length,
        x: x + nx,
        z: z + nz,
        heading,
        speed: 7 + (i % 4) * 1.8,
        targetSpeed: type === 'bus' ? 9 : type === 'qingqi' ? 8 : 11 + (i % 3) * 2.5,
        wheelSpin: 0,
        laneOffset,
      });
    }
  }

  private spawnPedestrians(): void {
    const zones = [
      { minX: -14, maxX: -10, minZ: -44, maxZ: 44 },
      { minX: 10, maxX: 14, minZ: -12, maxZ: 46 },
      { minX: -98, maxX: -66, minZ: -12, maxZ: -9 },
      { minX: -98, maxX: -66, minZ: 9, maxZ: 12 },
      { minX: 0, maxX: 90, minZ: 121, maxZ: 125 },
      { minX: 74, maxX: 78, minZ: -38, maxZ: 42 },
    ];
    const shirts = ['#d9c7a7', '#2b5f8c', '#c24d3b', '#1b6b52', '#e8dfd1', '#7d4c68', '#c9932b'];
    const pants = ['#2b313a', '#4a4339', '#e6dfd2', '#1d3247'];

    for (let i = 0; i < 18; i++) {
      const zone = zones[i % zones.length];
      const x = THREE.MathUtils.lerp(zone.minX, zone.maxX, Math.random());
      const z = THREE.MathUtils.lerp(zone.minZ, zone.maxZ, Math.random());
      const handle = createCharacter({
        shirtColor: shirts[i % shirts.length],
        pantsColor: pants[i % pants.length],
        skinIndex: i,
        hasCap: i % 4 === 0,
        hasWaistcoat: i % 3 === 1,
        scale: 0.93 + Math.random() * 0.14,
        capColor: i % 2 === 0 ? '#1e4635' : '#2f2924',
        shadowTex: this.textures.contactShadow,
      });
      handle.group.position.set(x, 0.18, z);
      this.scene.add(handle.group);
      this.peds.push({
        handle,
        x,
        z,
        heading: Math.random() * Math.PI * 2,
        speed: 1.5 + Math.random() * 1.1,
        ...zone,
        targetX: THREE.MathUtils.lerp(zone.minX, zone.maxX, Math.random()),
        targetZ: THREE.MathUtils.lerp(zone.minZ, zone.maxZ, Math.random()),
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
      this.npcs.push({ def, handle, marker });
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
    for (let i = 0; i < 42; i++) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9 })
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
    }
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count = 8, speed = 5): void {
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
      if (spawned >= count) break;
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

  public startGame(): void {
    this.audio.unlock();
    this.mode = 'playing';
    this.activeDialogue = null;
    this.camYaw = 0;
    this.showToast('Welcome to Saddar', 'Press F near the Suzuki Mehran to drive', 'gold', 4);
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.mode === 'title') return;
    this.mode = paused ? 'paused' : 'playing';
    if (paused) {
      this.keys.clear();
      this.isDraggingCam = false;
      this.activeCamPointerId = null;
      this.exitPointerLock();
      this.audio.updateEngine(false, 0, false);
      this.audio.setHorn(false);
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    this.mode = 'title';
    this.activeDialogue = null;
    this.keys.clear();
    this.exitPointerLock();
    this.audio.updateEngine(false, 0, false);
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
    } else if (this.mode === 'playing') {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Ignore sandboxed iframe pointer-lock blocks gracefully
      }
    }
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private bakeOutdoorEnvironment(zenithHex: number, horizonHex: number, groundHex: number, sunHex: number): void {
    const envScene = new THREE.Scene();
    const skySphere = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ color: horizonHex, side: THREE.BackSide })
    );
    envScene.add(skySphere);

    const upperCap = new THREE.Mesh(
      new THREE.SphereGeometry(19.6, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({ color: zenithHex, side: THREE.BackSide })
    );
    envScene.add(upperCap);

    const groundBounce = new THREE.Mesh(
      new THREE.CircleGeometry(18, 16),
      new THREE.MeshBasicMaterial({ color: groundHex, side: THREE.DoubleSide })
    );
    groundBounce.rotation.x = Math.PI / 2;
    groundBounce.position.y = -3.5;
    envScene.add(groundBounce);

    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 10, 8),
      new THREE.MeshBasicMaterial({ color: sunHex })
    );
    sunDisc.position.set(10, 9, -8);
    envScene.add(sunDisc);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const prev = this.envRenderTarget;
    this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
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
    this.save.graphicsQuality = quality;
    persistSave(this.save);
    this.applyGraphicsQuality(quality, true);
    this.applyEnvironment();
    this.emitHud();
  }

  private applyGraphicsQuality(quality: GraphicsQuality, notify: boolean): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);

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

    const dprCap = quality === 'low' ? 1.0 : quality === 'medium' ? 1.5 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(w, h);

    const shadowsOn = quality !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sunLight.castShadow = shadowsOn;
    const shadowRes = quality === 'ultra' ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.x !== shadowRes) {
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    this.camera.far = quality === 'low' ? 320 : quality === 'medium' ? 480 : 560;
    this.camera.updateProjectionMatrix();

    if (quality === 'ultra') {
      if (!this.composer) {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.35, 0.92);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(new OutputPass());
      } else {
        this.composer.setSize(w, h);
        this.bloomPass?.resolution.set(w, h);
      }
    } else if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
    }

    if (notify) {
      const label = quality === 'low' ? 'Low (Battery Saver)' : quality === 'medium' ? 'Medium (Balanced)' : 'Ultra (Bloom + HD Shadows)';
      this.showToast(`Graphics: ${label}`, undefined, 'info', 2.2);
    }
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = ['chase', 'wide', 'close'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.cameraPreset = next;
    this.zoomOffset = 0;
    this.showToast(`Camera: ${next === 'chase' ? 'Standard Chase' : next === 'wide' ? 'Wide Cinematic' : 'Close Action'}`, undefined, 'info', 1.8);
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
      this.activeVehicle.handle.group.rotation.y = def.spawn.heading;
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
    this.showToast(def.name, def.urdu, 'gold', 2.8);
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

  private spawnSelectedVehicleNearPlayer(id: VehicleId, color: string): void {
    const targetX = this.px + Math.sin(this.pHeading + 0.9) * 4.5;
    const targetZ = this.pz + Math.cos(this.pHeading + 0.9) * 4.5;
    const safeX = THREE.MathUtils.clamp(targetX, -WORLD_LIMIT + 10, WORLD_LIMIT - 10);
    const safeZ = THREE.MathUtils.clamp(targetZ, -WORLD_LIMIT + 10, OCEAN_START_Z - 8);

    const existingOwned = this.vehicles.find((v) => v.isPlayerOwned);
    if (existingOwned) {
      if (this.activeVehicle === existingOwned) {
        this.activeVehicle = null;
        this.player.group.visible = true;
      }
      this.scene.remove(existingOwned.handle.group);
      this.vehicles = this.vehicles.filter((v) => v !== existingOwned);
    }
    const handle = createVehicleModel(id, this.textures, color);
    handle.group.position.set(safeX, 0, safeZ);
    handle.group.rotation.y = this.pHeading;
    this.scene.add(handle.group);
    this.vehicles.push({
      id: `owned_${id}`,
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

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (this.activeDialogue) {
      this.activeDialogue = null;
      this.emitHud();
      return;
    }
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }
    const nearVeh = this.findNearestVehicle(4.4);
    if (nearVeh) {
      this.enterVehicle(nearVeh);
      return;
    }
    const nearNpc = this.findNearestNpc(4.6);
    if (nearNpc) {
      this.activeDialogue = {
        name: nearNpc.def.name,
        role: nearNpc.def.role,
        text: nearNpc.def.lines[Math.floor(Math.random() * nearNpc.def.lines.length)],
        missionId: nearNpc.def.missionId,
      };
      this.emitHud();
    }
  }

  public setVirtualInput(patch: Partial<VirtualInputState>): void {
    this.audio.unlock();
    Object.assign(this.virtualInput, patch);
    if (patch.jump) {
      this.jumpBufferTimer = 0.14;
    }
  }

  public rotateCameraBy(dx: number, dy = 0): void {
    const yawStep = dx * 0.0048 * this.mouseSensitivity;
    const pitchSign = this.invertMouseY ? -1 : 1;
    const pitchStep = dy * 0.0036 * this.mouseSensitivity * pitchSign;
    this.camYaw -= yawStep;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + pitchStep, 0.08, 0.88);
    this.camYawVel = THREE.MathUtils.clamp(-yawStep * 24, -4.5, 4.5);
    this.camPitchVel = THREE.MathUtils.clamp(pitchStep * 24, -3.2, 3.2);
    this.camIdleTimer = 0;
  }

  public saveNow(): void {
    persistSave(this.save);
    this.showToast('Progress Saved', `Rs. ${this.save.money.toLocaleString()} · ${this.save.unlockedVehicles.length}/8 vehicles`, 'green', 2.4);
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
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD) {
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
      const d = Math.hypot(n.def.x - this.px, n.def.z - this.pz);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  private enterVehicle(v: ParkedVehicle): void {
    this.activeVehicle = v;
    this.player.group.visible = false;
    this.camYaw = 0;
    this.audio.playDoorToggle();
    const spec = VEHICLE_SPECS[v.type];
    this.showToast(spec.name, spec.urdu, 'info', 2.2);
    this.emitHud();
  }

  private exitVehicle(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    const spec = VEHICLE_SPECS[v.type];
    // Exit to left door side
    const sideOffset = spec.width / 2 + 1.0;
    const ex = v.x + Math.cos(v.heading) * sideOffset;
    const ez = v.z - Math.sin(v.heading) * sideOffset;
    this.px = THREE.MathUtils.clamp(ex, -WORLD_LIMIT + 4, WORLD_LIMIT - 4);
    this.pz = THREE.MathUtils.clamp(ez, -WORLD_LIMIT + 4, OCEAN_START_Z - 4);
    this.py = 0;
    this.pHeading = v.heading;
    this.player.group.position.set(this.px, this.py, this.pz);
    this.player.group.rotation.y = this.pHeading;
    this.player.group.visible = true;
    v.handle.setBraking(false);
    this.activeVehicle = null;
    this.audio.setHorn(false);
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

    // Base sky & horizon colors
    const nightSky = 0x0c1626;
    const daySky = this.weather === 'rain' ? 0x5c6e7f : this.weather === 'haze' ? 0xc2b098 : 0x6ea6d6;
    const goldSky = 0xd98a55;

    _skyColor.setHex(nightSky).lerp(new THREE.Color(daySky), dayFactor);
    _skyColor.lerp(new THREE.Color(goldSky), Math.min(1, goldenFactor) * (this.weather === 'rain' ? 0.2 : 0.72));

    _horizonColor.copy(_skyColor);
    if (this.weather === 'haze') _horizonColor.lerp(new THREE.Color(0xcab69b), 0.35);
    if (this.weather === 'rain') _horizonColor.lerp(new THREE.Color(0x3a4856), 0.35);

    this.scene.background = _horizonColor;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_horizonColor);
    const qualityFogBoost = this.graphicsQuality === 'low' ? 0.0016 : 0;
    fog.density =
      (this.weather === 'haze' ? 0.0076 : this.weather === 'rain' ? 0.0068 : nightFactor > 0.6 ? 0.0056 : 0.0032) +
      qualityFogBoost;

    // Sun position arc
    const ang = ((h - 6) / 12) * Math.PI;
    const sx = Math.cos(ang) * 110;
    const sy = Math.max(18, Math.sin(ang) * 110);
    this.sunLight.position.set(this.px + sx, sy, this.pz + 42);
    this.sunLight.target.position.set(this.px, 0, this.pz);
    this._sunDir.set(sx, Math.max(6, Math.sin(ang) * 110), 42).normalize();

    _sunColor.setHex(0x8fa9d6).lerp(new THREE.Color(0xfff1d4), dayFactor);
    _sunColor.lerp(new THREE.Color(0xffb26b), Math.min(1, goldenFactor) * 0.68);
    this.sunLight.color.copy(_sunColor);
    this.sunLight.intensity = (0.35 + dayFactor * 2.15) * (this.weather === 'rain' ? 0.55 : 1);

    this.hemiLight.color.setHex(nightFactor > 0.5 ? 0x2f4369 : 0xffe6c7);
    this.hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x1e1a18 : 0x70604c);
    this.hemiLight.intensity = 0.45 + dayFactor * 0.62;
    this.fillLight.intensity = 0.25 + nightFactor * 0.28 + dayFactor * 0.3;

    const rainFactor = this.weather === 'rain' ? 1 : 0;
    const hazeFactor = this.weather === 'haze' ? 1 : 0;
    this.sky.update(this.elapsed, this._sunDir, dayFactor, Math.min(1, goldenFactor), nightFactor, rainFactor, hazeFactor);

    // Wet road specular shift during rain across all road surfaces
    this.city.setRainWetness(rainFactor);
    this.city.setNightFactor(nightFactor);

    // Vehicle headlights
    const headlightsOn = nightFactor > 0.35 || this.weather === 'rain';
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

  private resolveCircleColliders(x: number, z: number, radius: number): { x: number; z: number; hit: boolean } {
    let nx = THREE.MathUtils.clamp(x, -WORLD_LIMIT + radius, WORLD_LIMIT - radius);
    let nz = THREE.MathUtils.clamp(z, -WORLD_LIMIT + radius, OCEAN_START_Z - radius);
    let hit = nx !== x || nz !== z;

    for (const c of this.city.colliders) {
      if (!c.isSolid) continue;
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
          // Inside box fallback: eject along shortest axis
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
    this.updateSignals(dt);
    this.updateTraffic(dt);
    this.updatePedestrians(dt);
    this.updatePickupsAndMarkers(dt);
    this.updateParticles(dt);
    this.updateRain(dt);

    // Day/night auto progression (~4 min full cycle)
    if (this.autoCycle && this.mode === 'playing') {
      this.timeOfDay = (this.timeOfDay + dt * 0.1) % 24;
      this.applyEnvironment();
    }

    if (this.mode === 'title') {
      // Atmospheric golden-hour orbit framing Empress Market & Saddar boulevard
      const angle = this.elapsed * 0.12 + 0.55;
      const cx = 14 + Math.cos(angle) * 44;
      const cz = -4 + Math.sin(angle) * 44;
      this.camera.position.set(cx, 17 + Math.sin(this.elapsed * 0.25) * 2.5, cz);
      this.camera.lookAt(18, 6.5, -18);
      this.sky.mesh.position.set(cx, 0, cz);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      this.audio.updateEngine(false, 0, false);
      return;
    }

    if (this.mode === 'paused') return;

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
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + this.camPitchVel * dt, 0.08, 0.88);
      this.camYawVel = THREE.MathUtils.damp(this.camYawVel, 0, 7.5, dt);
      this.camPitchVel = THREE.MathUtils.damp(this.camPitchVel, 0, 7.5, dt);
      this.camIdleTimer += dt;
    }
    // Smooth damped mouse wheel zoom
    this.zoomOffset = THREE.MathUtils.damp(this.zoomOffset, this.targetZoomOffset, 10, dt);

    if (this.activeVehicle) {
      this.stepDriving(dt, this.activeVehicle);
    } else {
      this.stepOnFoot(dt);
    }

    this.updateMissionProgress(dt);
    this.updateCamera(dt);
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

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualInput.sprint;
    const maxSpeed = sprinting ? 9.2 : 5.4;

    // Movement relative to camera yaw
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const moveWorldX = fwdX * iy + rightX * ix;
    const moveWorldZ = fwdZ * iy + rightZ * ix;

    const targetVx = moveWorldX * maxSpeed;
    const targetVz = moveWorldZ * maxSpeed;
    this.pvx = THREE.MathUtils.damp(this.pvx, targetVx, 12, dt);
    this.pvz = THREE.MathUtils.damp(this.pvz, targetVz, 12, dt);

    const speed = Math.hypot(this.pvx, this.pvz);
    if (speed > 0.35) {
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

    this.pvy -= 21 * dt;
    this.py += this.pvy * dt;
    if (this.py <= 0) {
      if (!this.grounded && this.pvy < -4) {
        this.player.body.scale.set(1.12, 0.86, 1.12);
      }
      this.py = 0;
      this.pvy = 0;
      this.grounded = true;
    }

    const res = this.resolveCircleColliders(this.px + this.pvx * dt, this.pz + this.pvz * dt, 0.52);
    this.px = res.x;
    this.pz = res.z;

    this.player.group.position.set(this.px, this.py, this.pz);
    this.player.group.rotation.y = this.pHeading;
    this.player.body.scale.x = THREE.MathUtils.damp(this.player.body.scale.x, 1, 14, dt);
    this.player.body.scale.y = THREE.MathUtils.damp(this.player.body.scale.y, 1, 14, dt);
    this.player.body.scale.z = THREE.MathUtils.damp(this.player.body.scale.z, 1, 14, dt);
    this.player.updateAnimation(speed, dt, this.grounded, this.elapsed);

    // Move sun shadow frustum smoothly around player
    this.sunLight.position.x = this.px + 55;
    this.sunLight.position.z = this.pz + 38;
    this.sunLight.target.position.set(this.px, 0, this.pz);
  }

  private stepDriving(dt: number, v: ParkedVehicle): void {
    const spec = VEHICLE_SPECS[v.type];

    const throttle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.throttle || this.virtualInput.moveY > 0.25;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.brake || this.virtualInput.moveY < -0.25;
    const handbrake = this.keys.has('Space') || this.virtualInput.handbrake;
    let steerInput = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.steerLeft) steerInput += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.steerRight) steerInput -= 1;
    if (Math.abs(this.virtualInput.moveX) > 0.15) steerInput = -this.virtualInput.moveX;

    const hornOn = this.keys.has('KeyH') || this.virtualInput.horn;
    this.audio.setHorn(hornOn, spec.engineType);

    // Acceleration, braking & reverse
    const rainGripFactor = this.weather === 'rain' ? 0.78 : 1;
    if (throttle) {
      v.speed += spec.acceleration * dt;
    } else if (brake) {
      if (v.speed > 0.6) v.speed -= spec.braking * dt;
      else v.speed -= spec.acceleration * 0.55 * dt;
    } else {
      const drag = Math.abs(v.speed) > 0.2 ? 3.2 : 8.0;
      v.speed = THREE.MathUtils.damp(v.speed, 0, drag * 0.35, dt);
    }

    if (handbrake) {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 5.2, dt);
    }

    v.speed = THREE.MathUtils.clamp(v.speed, -spec.maxSpeed * 0.35, spec.maxSpeed);

    // Smooth steering with speed scaling
    const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 7, 0.15, 1.0);
    const reverseSign = v.speed >= -0.2 ? 1 : -1;
    const turnBoost = handbrake ? 1.38 : 1.0;
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.48, 10, dt);

    if (Math.abs(v.speed) > 0.25) {
      v.heading += steerInput * spec.turnRate * speedFactor * turnBoost * rainGripFactor * reverseSign * dt;
    }

    const vx = Math.sin(v.heading) * v.speed;
    const vz = Math.cos(v.heading) * v.speed;

    const colRadius = Math.max(spec.width * 0.58, spec.length * 0.38);
    const res = this.resolveCircleColliders(v.x + vx * dt, v.z + vz * dt, colRadius);

    if (res.hit && Math.abs(v.speed) > 5.5) {
      const impactStrength = Math.abs(v.speed) / spec.maxSpeed;
      this.audio.playImpact(impactStrength);
      this.cameraShake = Math.min(0.65, impactStrength * 0.65);
      if (impactStrength > 0.45) this.hitstopTimer = 0.04;
      this.spawnBurst(res.x, 0.7, res.z, 0xffd166, 8, 6);
      v.speed *= -0.28;
    }
    v.x = res.x;
    v.z = res.z;

    // Collide against moving traffic cars
    for (const t of this.traffic) {
      const dist = Math.hypot(v.x - t.x, v.z - t.z);
      const minD = colRadius + 1.5;
      if (dist < minD && dist > 0.01) {
        const push = (minD - dist) * 0.55;
        const dx = (v.x - t.x) / dist;
        const dz = (v.z - t.z) / dist;
        v.x += dx * push;
        v.z += dz * push;
        t.x -= dx * push * 0.5;
        t.z -= dz * push * 0.5;
        if (Math.abs(v.speed) > 4) {
          this.audio.playImpact(Math.abs(v.speed) / 28);
          this.cameraShake = Math.min(0.5, Math.abs(v.speed) / 45);
          this.spawnBurst((v.x + t.x) / 2, 0.8, (v.z + t.z) / 2, 0xfbbf24, 6, 5);
          v.speed *= 0.45;
        }
      }
    }

    // Visual update + suspension pitch/roll
    v.handle.group.position.set(v.x, 0, v.z);
    v.handle.group.rotation.y = v.heading;
    const rollTarget = steerInput * (v.speed / spec.maxSpeed) * (spec.category === 'bike' ? -0.34 : 0.08);
    const pitchTarget = throttle ? -0.025 : brake ? 0.04 : 0;
    v.handle.bodyTilt.rotation.z = THREE.MathUtils.damp(v.handle.bodyTilt.rotation.z, rollTarget, 8, dt);
    v.handle.bodyTilt.rotation.x = THREE.MathUtils.damp(v.handle.bodyTilt.rotation.x, pitchTarget, 8, dt);

    v.wheelSpin += v.speed * dt * 2.5;
    v.handle.wheels.forEach((w) => (w.rotation.x = v.wheelSpin));
    v.handle.frontWheelPivots.forEach((p) => (p.rotation.y = v.steerAngle));
    v.handle.setBraking(brake || handbrake);
    const turnDir: -1 | 0 | 1 = steerInput > 0.25 ? 1 : steerInput < -0.25 ? -1 : 0;
    const blinkOn = Math.floor(this.elapsed * 2.8) % 2 === 0;
    v.handle.setTurning(turnDir, blinkOn);

    // Sync player position to vehicle
    this.px = v.x;
    this.pz = v.z;
    this.pHeading = v.heading;

    // Auto-recenter chase cam behind car only after idle drag timeout
    if (!this.isDraggingCam && this.camIdleTimer > 1.8 && Math.abs(v.speed) > 2.2) {
      this.camYaw = THREE.MathUtils.damp(this.camYaw, 0, 2.2, dt);
    }

    // Dynamic headlight beam at dusk/night
    const isDark = this.timeOfDay < 6.4 || this.timeOfDay > 18.2 || this.weather === 'rain';
    this.playerHeadlightSpot.intensity = isDark ? 3.8 : 0;
    if (isDark) {
      this.playerHeadlightSpot.position.set(v.x + Math.sin(v.heading) * 1.4, 1.35, v.z + Math.cos(v.heading) * 1.4);
      this.headlightTarget.position.set(v.x + Math.sin(v.heading) * 18, 0.2, v.z + Math.cos(v.heading) * 18);
    }

    this.audio.updateEngine(true, Math.abs(v.speed) / spec.maxSpeed, throttle, spec.engineType);

    // Keep shadow frustum centered on player car
    this.sunLight.position.x = v.x + 55;
    this.sunLight.position.z = v.z + 38;
    this.sunLight.target.position.set(v.x, 0, v.z);
  }

  private updateTraffic(dt: number): void {
    const nsStop = this.signalPhase === 2 || this.signalPhase === 3;
    const ewStop = this.signalPhase === 0 || this.signalPhase === 1;

    for (const t of this.traffic) {
      const target = t.waypoints[t.wpIndex];
      const dx = target.x - t.x;
      const dz = target.z - t.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 4.5) {
        t.wpIndex = (t.wpIndex + 1) % t.waypoints.length;
      }

      const desiredHeading = Math.atan2(dx, dz);
      let diff = desiredHeading - t.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      t.heading += diff * Math.min(1, dt * 4.5);

      // Check red traffic signal ahead
      let mustStop = false;
      const fwdX = Math.sin(t.heading);
      const fwdZ = Math.cos(t.heading);
      const movingNS = Math.abs(fwdZ) > Math.abs(fwdX);

      for (const sig of this.city.signals) {
        const sdx = sig.x - t.x;
        const sdz = sig.z - t.z;
        const sdist = Math.hypot(sdx, sdz);
        if (sdist > 8 && sdist < 17) {
          const dot = (sdx * fwdX + sdz * fwdZ) / sdist;
          if (dot > 0.88 && ((movingNS && nsStop) || (!movingNS && ewStop))) {
            mustStop = true;
            break;
          }
        }
      }

      // Yield for player vehicle/pedestrian directly in front
      const pdx = this.px - t.x;
      const pdz = this.pz - t.z;
      const pdist = Math.hypot(pdx, pdz);
      if (pdist < 9.5 && pdist > 0.1) {
        const dot = (pdx * fwdX + pdz * fwdZ) / pdist;
        if (dot > 0.82) mustStop = true;
      }

      const goalSpeed = mustStop ? 0 : t.targetSpeed;
      t.speed = THREE.MathUtils.damp(t.speed, goalSpeed, mustStop ? 5.5 : 2.2, dt);
      t.handle.setBraking(mustStop);

      t.x += fwdX * t.speed * dt;
      t.z += fwdZ * t.speed * dt;
      t.wheelSpin += t.speed * dt * 2.4;
      t.handle.wheels.forEach((w) => (w.rotation.x = t.wheelSpin));
      t.handle.group.position.set(t.x, 0, t.z);
      t.handle.group.rotation.y = t.heading;
    }
  }

  private updatePedestrians(dt: number): void {
    for (const p of this.peds) {
      const dx = p.targetX - p.x;
      const dz = p.targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      let curSpeed = p.speed;

      // Simple traffic-awareness: slow down and step aside from nearby player vehicle
      if (this.activeVehicle) {
        const vx = p.x - this.activeVehicle.x;
        const vz = p.z - this.activeVehicle.z;
        const vDist = Math.hypot(vx, vz);
        if (vDist < 4.2 && vDist > 0.05) {
          p.x += (vx / vDist) * 2.4 * dt;
          p.z += (vz / vDist) * 2.4 * dt;
          curSpeed = p.speed * 0.35;
        }
      }

      if (dist < 1.2) {
        p.targetX = THREE.MathUtils.lerp(p.minX, p.maxX, Math.random());
        p.targetZ = THREE.MathUtils.lerp(p.minZ, p.maxZ, Math.random());
      } else {
        const nx = dx / dist;
        const nz = dz / dist;
        p.x += nx * curSpeed * dt;
        p.z += nz * curSpeed * dt;
        p.heading = Math.atan2(nx, nz);
      }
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
    const baseYaw = driving ? this.activeVehicle!.heading + Math.PI + this.camYaw : this.camYaw;
    const presetMult = this.cameraPreset === 'wide' ? 1.38 : this.cameraPreset === 'close' ? 0.72 : 1.0;
    const baseDist = driving ? (this.activeVehicle!.type === 'bus' ? 14.5 : 10.2) : 7.6;
    const dist = THREE.MathUtils.clamp(baseDist * presetMult + this.zoomOffset, 4.2, 24.0);
    this.camDist = THREE.MathUtils.damp(this.camDist, dist, 6, dt);

    const pitchBoost = this.cameraPreset === 'wide' ? 0.08 : this.cameraPreset === 'close' ? -0.05 : 0;
    const activePitch = THREE.MathUtils.clamp(this.camPitch + pitchBoost, 0.08, 0.9);
    const elev = Math.sin(activePitch) * this.camDist;
    const horiz = Math.cos(activePitch) * this.camDist;
    const targetLook = _vec3B.set(this.px, this.py + (driving ? 1.5 : 1.7), this.pz);
    const targetPos = _vec3A.set(
      this.px + Math.sin(baseYaw) * horiz,
      this.py + 2.2 + elev,
      this.pz + Math.cos(baseYaw) * horiz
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

    this.camera.position.set(this.currentCamPos.x + sx, Math.max(1.2, this.currentCamPos.y + sy), this.currentCamPos.z);
    this.camera.lookAt(this.currentCamLook);

    // Dynamic FOV widening with speed
    const speedRatio = driving ? Math.abs(this.activeVehicle!.speed) / VEHICLE_SPECS[this.activeVehicle!.type].maxSpeed : 0;
    const targetFov = 58 + speedRatio * 14;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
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
    let contextAction: 'enter' | 'talk' | null = null;

    if (this.mode === 'playing' && !this.activeVehicle && !this.activeDialogue) {
      const nv = this.findNearestVehicle(4.4);
      if (nv) {
        contextPrompt = `Enter ${VEHICLE_SPECS[nv.type].name}`;
        contextAction = 'enter';
      } else {
        const nn = this.findNearestNpc(4.6);
        if (nn) {
          contextPrompt = `Talk to ${nn.def.name}`;
          contextAction = 'talk';
        }
      }
    }

    const minimapEntities: MinimapEntity[] = [];
    MAP_LANDMARKS.forEach((l) => minimapEntities.push({ x: l.x, z: l.z, kind: 'landmark', label: l.label }));
    this.vehicles.forEach((v) => {
      if (v !== this.activeVehicle) minimapEntities.push({ x: v.x, z: v.z, kind: 'vehicle', color: v.isPlayerOwned ? '#f5b31a' : '#cbd5e1' });
    });
    this.npcs.forEach((n) => minimapEntities.push({ x: n.def.x, z: n.def.z, kind: 'npc' }));
    this.pickups.forEach((p) => {
      if (!p.collected) minimapEntities.push({ x: p.x, z: p.z, kind: 'pickup' });
    });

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

    const speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;

    this.onHud({
      mode: this.mode,
      money: this.save.money,
      district: distId,
      districtName: distDef.name,
      districtUrdu: distDef.urdu,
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
      checkpointWorld,
      fpsHint: 'ok',
    });
  }

  // ===== EVENT LISTENERS =====

  private onKeyDown = (e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (this.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startGame();
      return;
    }
    if (e.code === 'Escape' && this.mode !== 'title') {
      this.setPaused(this.mode !== 'paused');
      return;
    }
    if (e.code === 'KeyF' || (e.code === 'Enter' && this.mode === 'playing')) {
      if (!this.keys.has(e.code)) this.triggerInteract();
    }
    if (e.code === 'KeyC' && this.mode === 'playing' && !this.keys.has(e.code)) {
      this.cycleCameraPreset();
    }
    if (e.code === 'KeyZ' && this.mode === 'playing' && !this.keys.has(e.code)) {
      this.recenterCamera();
    }
    if (e.code === 'KeyL' && this.mode === 'playing' && !this.keys.has(e.code)) {
      this.togglePointerLock();
    }
    if (e.code === 'Space' && !this.activeVehicle && this.mode === 'playing') {
      this.jumpBufferTimer = 0.14;
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.isDraggingCam = false;
    this.activeCamPointerId = null;
    this.exitPointerLock();
    this.audio.setHorn(false);
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloomPass?.resolution.set(w, h);
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    if (e.button === 1) {
      e.preventDefault();
      this.recenterCamera();
      return;
    }
    if (this.activeCamPointerId !== null) return;
    this.audio.unlock();
    this.activeCamPointerId = e.pointerId;
    this.isDraggingCam = true;
    this.camYawVel = 0;
    this.camPitchVel = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camIdleTimer = 0;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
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
    if (e.pointerId === this.activeCamPointerId) {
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
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.renderer.domElement.style.cursor = this.pointerLocked ? 'none' : 'grab';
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
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('dblclick', this.onDoubleClick);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  // ===== SOFTWARE-WEBGL SAFE LOOP =====

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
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
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    if (this.composer && !this.isSoftwareGl && this.graphicsQuality === 'ultra') {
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
    this.lastTime = performance.now();
    this.tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('dblclick', this.onDoubleClick);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.exitPointerLock();
    this.audio.dispose();
    this.assets.dispose();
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
