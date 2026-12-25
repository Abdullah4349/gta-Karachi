import * as THREE from 'three';
import { WeaponId } from './types';

export interface WeaponVfxHandles {
  light: THREE.PointLight;
  flashMesh: THREE.Mesh;
  tracer: THREE.Line;
}

export class WeaponSystem {
  public weaponId: WeaponId = 'unarmed';
  public ammoInMag = 12;
  public readonly magSize = 12;
  public reserveAmmo = 72;
  public isReloading = false;
  public reloadTimer = 0;
  public fireCooldown = 0;
  public muzzleFlashTimer = 0;
  public tracerTimer = 0;
  public shootPoseTimer = 0;
  public isAiming = false;
  public isBlocking = false;
  public comboStep = 0;
  public attackTimer = 0;
  public attackDuration = 0;
  public comboResetTimer = 0;
  public dodgeTimer = 0;
  public dodgeVx = 0;
  public dodgeVz = 0;
  public hitApplied = false;
  public hitMarker = 0;
  public targetHpPct: number | null = null;
  public targetName: string | null = null;
  public targetHudTimer = 0;

  private vfx: WeaponVfxHandles | null = null;

  public initVfx(scene: THREE.Scene): void {
    const light = new THREE.PointLight(0xffd07a, 0, 8, 2);
    scene.add(light);

    const flashMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe49e })
    );
    flashMesh.visible = false;
    scene.add(flashMesh);

    const tracerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    const tracer = new THREE.Line(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.92 })
    );
    tracer.visible = false;
    tracer.frustumCulled = false;
    scene.add(tracer);

    this.vfx = { light, flashMesh, tracer };
  }

  public triggerMuzzleVfx(muzzlePos: THREE.Vector3, endPoint: THREE.Vector3): void {
    if (!this.vfx) return;
    this.muzzleFlashTimer = 0.065;
    this.tracerTimer = 0.085;
    this.vfx.light.position.copy(muzzlePos);
    this.vfx.light.intensity = 6;
    this.vfx.flashMesh.position.copy(muzzlePos);
    this.vfx.flashMesh.visible = true;

    const attr = this.vfx.tracer.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setXYZ(0, muzzlePos.x, muzzlePos.y, muzzlePos.z);
    attr.setXYZ(1, endPoint.x, endPoint.y, endPoint.z);
    attr.needsUpdate = true;
    this.vfx.tracer.visible = true;
  }

  public startReload(): boolean {
    if (this.weaponId !== 'pistol' || this.isReloading) return false;
    if (this.ammoInMag >= this.magSize || this.reserveAmmo <= 0) return false;
    this.isReloading = true;
    this.reloadTimer = 1.05;
    return true;
  }

  public tickTimers(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.shootPoseTimer > 0) this.shootPoseTimer = Math.max(0, this.shootPoseTimer - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer -= dt;
    if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    if (this.hitMarker > 0) this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);

    if (this.targetHudTimer > 0) {
      this.targetHudTimer -= dt;
      if (this.targetHudTimer <= 0) {
        this.targetHpPct = null;
        this.targetName = null;
      }
    }
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0 && this.vfx) {
        this.vfx.light.intensity = 0;
        this.vfx.flashMesh.visible = false;
      }
    }
    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      if (this.tracerTimer <= 0 && this.vfx) {
        this.vfx.tracer.visible = false;
      }
    }
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const take = Math.min(this.magSize - this.ammoInMag, this.reserveAmmo);
        this.ammoInMag += take;
        this.reserveAmmo -= take;
        this.isReloading = false;
      }
    }
  }

  public resetForVehicle(): void {
    this.isAiming = false;
    this.isBlocking = false;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.attackTimer = 0;
    this.shootPoseTimer = 0;
    this.dodgeTimer = 0;
  }

  public registerTargetHit(name: string, hp: number, maxHp: number): void {
    this.hitMarker = 1.0;
    this.targetName = name;
    this.targetHpPct = Math.round((Math.max(0, hp) / Math.max(1, maxHp)) * 100);
    this.targetHudTimer = 3.0;
  }

  public dispose(): void {
    if (!this.vfx) return;
    this.vfx.light.parent?.remove(this.vfx.light);
    this.vfx.flashMesh.parent?.remove(this.vfx.flashMesh);
    this.vfx.flashMesh.geometry.dispose();
    (this.vfx.flashMesh.material as THREE.Material).dispose();
    this.vfx.tracer.parent?.remove(this.vfx.tracer);
    this.vfx.tracer.geometry.dispose();
    (this.vfx.tracer.material as THREE.Material).dispose();
    this.vfx = null;
  }
}
