import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { CharacterHandle } from './characterFactory';
import { AssetManifestEntry, AssetStatusSnapshot, VehicleId } from './types';
import { VEHICLE_SPECS } from './vehicleData';
import { VehicleModelHandle } from './vehicleFactory';

interface ManifestFile {
  version: string;
  project: string;
  notes: string;
  assets: AssetManifestEntry[];
}

export class AssetPipeline {
  private manager: THREE.LoadingManager;
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private ktx2Loader: KTX2Loader;
  private hdrLoader: HDRLoader;
  private texLoader: THREE.TextureLoader;
  private gltfCache = new Map<string, GLTF>();
  private hdrCache = new Map<string, THREE.Texture>();
  private texCache = new Map<string, THREE.Texture>();
  private maxAniso = 4;
  private manifestEntries: AssetManifestEntry[] = [];
  private loadedIds = new Set<string>();
  private failedIds = new Map<string, string>();
  private progress = 0;
  private onStatus?: (snap: AssetStatusSnapshot) => void;
  private disposed = false;

  constructor(renderer: THREE.WebGLRenderer, onStatus?: (snap: AssetStatusSnapshot) => void) {
    this.onStatus = onStatus;
    this.manager = new THREE.LoadingManager();
    this.manager.onProgress = (_url, loaded, total) => {
      if (total > 0) this.progress = Math.min(1, loaded / total);
      this.emitStatus();
    };
    this.manager.onLoad = () => {
      this.progress = 1;
      this.emitStatus();
    };

    this.dracoLoader = new DRACOLoader(this.manager);
    this.dracoLoader.setDecoderPath('/draco/');

    this.ktx2Loader = new KTX2Loader(this.manager);
    this.ktx2Loader.setTranscoderPath('/basis/');
    this.ktx2Loader.detectSupport(renderer);

    this.gltfLoader = new GLTFLoader(this.manager);
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);

    this.hdrLoader = new HDRLoader(this.manager);
    this.texLoader = new THREE.TextureLoader(this.manager);
    this.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4);
  }

  public async initManifest(): Promise<AssetManifestEntry[]> {
    try {
      const res = await fetch('/assets/manifest.json');
      if (!res.ok) {
        this.emitStatus();
        return [];
      }
      const data = (await res.json()) as ManifestFile;
      this.manifestEntries = Array.isArray(data.assets) ? data.assets : [];
    } catch {
      this.manifestEntries = [];
    }
    this.progress = 1;
    this.emitStatus();
    return this.manifestEntries;
  }

  public getStatus(): AssetStatusSnapshot {
    const entries = this.manifestEntries.map((entry) => {
      let runtimeStatus: AssetManifestEntry['status'] = entry.status;
      if (this.loadedIds.has(entry.id)) runtimeStatus = 'loaded';
      else if (this.failedIds.has(entry.id)) runtimeStatus = 'error';
      else if (!entry.available) runtimeStatus = 'missing';
      return {
        ...entry,
        status: runtimeStatus,
        errorMessage: this.failedIds.get(entry.id),
      };
    });
    const loadedCount = entries.filter((e) => e.status === 'loaded').length;
    const missingCount = entries.filter((e) => e.status === 'missing').length;
    return {
      progress: this.progress,
      ready: true,
      loadedCount,
      missingCount,
      totalCount: entries.length,
      entries,
    };
  }

  private emitStatus(): void {
    if (!this.disposed && this.onStatus) {
      this.onStatus(this.getStatus());
    }
  }

  private findEntry(id: string): AssetManifestEntry | undefined {
    return this.manifestEntries.find((e) => e.id === id);
  }

  public async loadGltfById(id: string): Promise<GLTF | null> {
    const entry = this.findEntry(id);
    if (!entry || !entry.available) return null;
    if (this.gltfCache.has(id)) return this.gltfCache.get(id)!;

    try {
      const gltf = await this.gltfLoader.loadAsync(entry.path);
      if (this.disposed) return null;
      this.gltfCache.set(id, gltf);
      this.loadedIds.add(id);
      this.emitStatus();
      return gltf;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load GLB';
      this.failedIds.set(id, msg);
      this.emitStatus();
      return null;
    }
  }

  public async loadHdrById(id: string): Promise<THREE.Texture | null> {
    const entry = this.findEntry(id);
    if (!entry || !entry.available) return null;
    if (this.hdrCache.has(id)) return this.hdrCache.get(id)!;

    try {
      const tex = await this.hdrLoader.loadAsync(entry.path);
      if (this.disposed) {
        tex.dispose();
        return null;
      }
      tex.mapping = THREE.EquirectangularReflectionMapping;
      this.hdrCache.set(id, tex);
      this.loadedIds.add(id);
      this.emitStatus();
      return tex;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load HDR';
      this.failedIds.set(id, msg);
      this.emitStatus();
      return null;
    }
  }

  public async loadTextureById(id: string): Promise<THREE.Texture | null> {
    const entry = this.findEntry(id);
    if (!entry || !entry.available) return null;
    if (this.texCache.has(id)) return this.texCache.get(id)!;

    try {
      const tex = await this.texLoader.loadAsync(entry.path);
      if (this.disposed) {
        tex.dispose();
        return null;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.maxAniso;
      tex.needsUpdate = true;
      this.texCache.set(id, tex);
      this.loadedIds.add(id);
      this.emitStatus();
      return tex;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load texture';
      this.failedIds.set(id, msg);
      this.emitStatus();
      return null;
    }
  }

  /**
   * Adapts a real loaded vehicle GLTF into the existing VehicleModelHandle contract
   * so physics, steering pivots, wheel spin, headlights, brake lights, indicators,
   * and paint swatches all work identically on imported models.
   */
  public instantiateVehicleFromGltf(vehicleId: VehicleId, gltf: GLTF, initialColor: string): VehicleModelHandle {
    const spec = VEHICLE_SPECS[vehicleId];
    const group = new THREE.Group();
    const bodyTilt = new THREE.Group();
    const model = gltf.scene.clone(true);

    // Normalize model scale so its footprint length matches spec.length and rests on Y=0
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxHoriz = Math.max(size.z, 0.001);
    const scaleFactor = spec.length / maxHoriz;
    model.scale.setScalar(scaleFactor);
    const scaledBox = new THREE.Box3().setFromObject(model);
    model.position.y -= scaledBox.min.y;
    bodyTilt.add(model);
    group.add(bodyTilt);

    const wheels: THREE.Object3D[] = [];
    const frontWheelPivots: THREE.Object3D[] = [];
    let paintMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialColor),
      metalness: 0.35,
      roughness: 0.28,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
    });
    const headlightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff8df,
      emissive: 0xffe49e,
      emissiveIntensity: 0.25,
    });
    const taillightMaterial = new THREE.MeshStandardMaterial({
      color: 0x8f1d1d,
      emissive: 0xef2323,
      emissiveIntensity: 0.25,
    });
    const indicatorLMat = new THREE.MeshStandardMaterial({ color: 0x805300, emissive: 0xffa500, emissiveIntensity: 0 });
    const indicatorRMat = new THREE.MeshStandardMaterial({ color: 0x805300, emissive: 0xffa500, emissiveIntensity: 0 });

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const n = mesh.name.toLowerCase();
        if (n.includes('body') || n.includes('paint')) {
          mesh.material = paintMaterial;
        } else if (n.includes('headlight')) {
          mesh.material = headlightMaterial;
        } else if (n.includes('taillight')) {
          mesh.material = taillightMaterial;
        } else if (n.includes('indicator_l')) {
          mesh.material = indicatorLMat;
        } else if (n.includes('indicator_r')) {
          mesh.material = indicatorRMat;
        }
      }
      const lower = obj.name.toLowerCase();
      if (lower.startsWith('wheel_')) wheels.push(obj);
      if (lower.startsWith('steer_')) frontWheelPivots.push(obj);
    });

    const basePaintColor = paintMaterial.color.clone();
    const damagedColorTmp = new THREE.Color();
    let damageAmount = 0;

    const handle: VehicleModelHandle = {
      group,
      bodyTilt,
      wheels,
      wheelBaseYs: wheels.map((w) => w.position.y),
      frontWheelPivots,
      paintMaterial,
      headlightMaterial,
      taillightMaterial,
      brakeActive: false,
      setHeadlights: (on: boolean) => {
        headlightMaterial.emissiveIntensity = on ? 2.6 : 0.22;
        if (!handle.brakeActive) taillightMaterial.emissiveIntensity = on ? 0.9 : 0.22;
      },
      setBraking: (on: boolean) => {
        handle.brakeActive = on;
        taillightMaterial.emissiveIntensity = on ? 2.9 : 0.45;
      },
      setTurning: (dir: -1 | 0 | 1, blinkOn: boolean) => {
        indicatorLMat.emissiveIntensity = dir === 1 && blinkOn ? 2.6 : 0;
        indicatorRMat.emissiveIntensity = dir === -1 && blinkOn ? 2.6 : 0;
      },
      setColor: (hex: string) => {
        basePaintColor.set(hex);
        damagedColorTmp.copy(basePaintColor).multiplyScalar(1 - damageAmount * 0.42);
        paintMaterial.color.copy(damagedColorTmp);
      },
      setDamage: (amount: number) => {
        const d = THREE.MathUtils.clamp(amount, 0, 1);
        damageAmount = d;
        damagedColorTmp.copy(basePaintColor).multiplyScalar(1 - d * 0.42);
        paintMaterial.color.copy(damagedColorTmp);
        paintMaterial.roughness = THREE.MathUtils.lerp(0.28, 0.9, d);
        paintMaterial.clearcoat = THREE.MathUtils.lerp(0.88, 0.08, d);
      },
    };
    return handle;
  }

  /**
   * Adapts a rigged humanoid GLTF with skeletal animation clips into CharacterHandle.
   */
  public instantiateCharacterFromGltf(gltf: GLTF, scale = 1.0): CharacterHandle {
    const group = new THREE.Group();
    const cloned = cloneSkinned(gltf.scene) as THREE.Group;
    const box = new THREE.Box3().setFromObject(cloned);
    const height = Math.max(box.getSize(new THREE.Vector3()).y, 0.001);
    const normScale = (1.76 * scale) / height;
    cloned.scale.setScalar(normScale);
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    cloned.position.y -= scaledBox.min.y;
    cloned.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    group.add(cloned);

    const mixer = new THREE.AnimationMixer(cloned);
    const clipMap = new Map<string, THREE.AnimationAction>();
    gltf.animations.forEach((clip) => {
      const key = clip.name.toLowerCase();
      clipMap.set(key, mixer.clipAction(clip));
    });

    const findAction = (names: string[]): THREE.AnimationAction | undefined => {
      for (const n of names) {
        for (const [k, act] of clipMap.entries()) {
          if (k.includes(n)) return act;
        }
      }
      return undefined;
    };

    const idleAct = findAction(['idle']) ?? clipMap.values().next().value;
    const walkAct = findAction(['walk']) ?? idleAct;
    const runAct = findAction(['run', 'sprint']) ?? walkAct;
    const jumpAct = findAction(['jump']) ?? runAct;
    let activeAct = idleAct;
    activeAct?.play();

    const dummy = new THREE.Group();
    return {
      group,
      body: cloned,
      leftArm: dummy,
      rightArm: dummy,
      leftLeg: dummy,
      rightLeg: dummy,
      setWeaponVisible: () => {},
      setPose: () => {},
      getMuzzleWorldPos: (out: THREE.Vector3) => out.set(group.position.x, group.position.y + 1.35, group.position.z),
      updateAnimation: (speed: number, dt: number, isGrounded: boolean) => {
        const nextAct = !isGrounded ? jumpAct : speed > 6.5 ? runAct : speed > 0.35 ? walkAct : idleAct;
        if (nextAct && nextAct !== activeAct) {
          activeAct?.fadeOut(0.18);
          nextAct.reset().fadeIn(0.18).play();
          activeAct = nextAct;
        }
        mixer.update(dt);
      },
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.gltfCache.forEach((gltf) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m?.dispose());
        }
      });
    });
    this.gltfCache.clear();
    this.hdrCache.forEach((tex) => tex.dispose());
    this.hdrCache.clear();
    this.texCache.forEach((tex) => tex.dispose());
    this.texCache.clear();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
