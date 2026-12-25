import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { getCoastlineZ, KARACHI_COASTAL_WATER_LOCAL } from './geoCoords';
import { getFlyoverPierPositions, isPointInFlyoverFootprint, KarachiFlyoverDef } from './karachiStructures';
import { CityCollider, VehicleId } from './types';
import {
  sampleTorqueCurve,
  VEHICLE_PHYSICS_PROFILES,
  VehiclePhysicsProfile,
} from './vehiclePhysicsConfig';

export const PHYSICS_DT = 1 / 60;

export interface VehicleTelemetry {
  vehicleId: VehicleId;
  speedKmh: number;
  forwardSpeedMs: number;
  gear: number; // -1 = R, 0 = N, 1..N = forward
  gearLabel: string;
  rpm: number;
  redlineRpm: number;
  absActive: boolean;
  tcActive: boolean;
  handbrakeActive: boolean;
  driftAngleDeg: number;
  rollDeg: number;
  pitchDeg: number;
  wheelCompressions: number[]; // 0..1 per wheel
  damage: number; // 0..1
  isFlipped: boolean;
  lastImpactImpulse: number;
}

export interface VehicleInput {
  throttle: boolean;
  brake: boolean;
  throttleAmount?: number; // 0..1 progressive input
  brakeAmount?: number; // 0..1 progressive input
  steer: number; // +1 left, -1 right
  handbrake: boolean;
  rainFactor: number; // 0 dry .. 1 heavy rain
  boost?: boolean;
  surfaceGripMult?: number; // 1.0 asphalt, ~0.78 offroad, ~0.64 sand
  surfaceDragMult?: number; // 1.0 asphalt, ~1.45 sand
}

export interface WorldRayHit {
  kind: 'world' | 'vehicle' | 'traffic' | 'police' | 'npc' | 'player' | 'prop';
  id: string;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
}

// Rapier collision group bitmasks (16-bit membership << 16 | 16-bit filter)
const GROUP_WORLD = 1 << 0;
const GROUP_VEHICLE = 1 << 1;
const GROUP_TRAFFIC = 1 << 2;
const GROUP_POLICE = 1 << 3;
const GROUP_PLAYER = 1 << 4;
const GROUP_NPC = 1 << 5;
const GROUP_PROP = 1 << 6;
const GROUP_ALL = 0xffff;

function packGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

/** Checks Rapier symmetric collision group compatibility. */
export function groupsCanCollide(packedA: number, packedB: number): boolean {
  const memA = (packedA >>> 16) & 0xffff;
  const fltA = packedA & 0xffff;
  const memB = (packedB >>> 16) & 0xffff;
  const fltB = packedB & 0xffff;
  return (memA & fltB) !== 0 && (memB & fltA) !== 0;
}

export interface DynamicPropBinding {
  id: string;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  prevPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
}

interface VehicleSimState {
  id: string;
  type: VehicleId;
  profile: VehiclePhysicsProfile;
  body: RAPIER.RigidBody;
  controller: RAPIER.DynamicRayCastVehicleController;
  prevPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currPos: THREE.Vector3;
  currQuat: THREE.Quaternion;
  steerAngle: number;
  gear: number; // -1, 1..N
  rpm: number;
  shiftCooldown: number;
  absActive: boolean;
  tcActive: boolean;
  handbrakeActive: boolean;
  driftAngleDeg: number;
  damage: number;
  flippedTimer: number;
  lastImpactImpulse: number;
  prevLinearVel: THREE.Vector3;
  wheelCompressions: number[];
  wheelRotations: number[];
}

const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

export class KarachiPhysicsWorld {
  public ready = false;
  public world: RAPIER.World | null = null;
  private accumulator = 0;
  private simTime = 0;
  private staticColliderBodies = new Map<string, RAPIER.RigidBody>();
  private trafficBodies = new Map<string, RAPIER.RigidBody>();
  private curbVehicleBodies = new Map<string, RAPIER.RigidBody>();
  private policeBodies = new Map<string, RAPIER.RigidBody>();
  private npcBodies = new Map<string, RAPIER.RigidBody>();
  private playerBody: RAPIER.RigidBody | null = null;
  private colliderTags = new Map<number, { kind: WorldRayHit['kind']; id: string }>();
  private vehicles = new Map<string, VehicleSimState>();
  private props: DynamicPropBinding[] = [];
  private activeVehicleId: string | null = null;
  private oceanWallBodies: RAPIER.RigidBody[] = [];

  public async init(initialColliders: CityCollider[]): Promise<boolean> {
    try {
      await RAPIER.init();
      const gravity = { x: 0.0, y: -9.81, z: 0.0 };
      this.world = new RAPIER.World(gravity);

      // Massive flat continuous ground plane supporting Greater Karachi expansion
      const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
      const groundCol = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(6000, 0.5, 6000)
          .setFriction(1.0)
          .setRestitution(0.05)
          .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
        groundBody
      );
      this.colliderTags.set(groundCol.handle, { kind: 'world', id: 'ground' });

      // Curved Arabian Sea coastline safety barrier segments (prevents falling off into deep water)
      this.buildCoastlineColliders();

      // Core Saddar/Empress/Burns/Shahrah/Mazar/Port/Clifton colliders
      this.syncStaticColliders('core', initialColliders);

      this.ready = true;
      return true;
    } catch {
      this.ready = false;
      return false;
    }
  }

  private buildCoastlineColliders(): void {
    if (!this.world) return;
    const stepX = 120;
    for (let x = -2800; x <= 2800; x += stepX) {
      const z0 = getCoastlineZ(x);
      const z1 = getCoastlineZ(x + stepX);
      const mx = x + stepX * 0.5;
      const mz = (z0 + z1) * 0.5 + 3;
      if (isPointInFlyoverFootprint(mx, mz, 3.5, 4.0)) continue;
      const len = Math.hypot(stepX, z1 - z0);
      const angle = Math.atan2(z1 - z0, stepX);
      const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(mx, 0.9, mz)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(len * 0.52, 1.5, 2.5)
          .setFriction(0.6)
          .setRestitution(0.15)
          .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
        body
      );
      this.colliderTags.set(col.handle, { kind: 'world', id: `ocean_${x}` });
      this.oceanWallBodies.push(body);
    }

    // Perimeter seawall barriers around all 6 inland creeks, boat basin, estuary & harbour
    // Top Y is 2.4m (center 0.9, halfH 1.5) so cars are stopped at shore while bridge decks (4.6m+) pass cleanly overhead.
    for (const basin of KARACHI_COASTAL_WATER_LOCAL) {
      const poly = basin.polygon;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
        const pieces = Math.max(1, Math.ceil(edgeLen / 22));
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
        for (let p = 0; p < pieces; p++) {
          const t0 = p / pieces;
          const t1 = (p + 1) / pieces;
          const ax = a.x + (b.x - a.x) * t0;
          const az = a.z + (b.z - a.z) * t0;
          const bx = a.x + (b.x - a.x) * t1;
          const bz = a.z + (b.z - a.z) * t1;
          const mx = (ax + bx) * 0.5;
          const mz = (az + bz) * 0.5;
          // Leave openings wherever a road bridge crosses this creek/harbour
          if (isPointInFlyoverFootprint(mx, mz, 3.5, 4.0)) continue;
          const pieceLen = Math.hypot(bx - ax, bz - az);
          if (pieceLen < 1.5) continue;
          const body = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.fixed()
              .setTranslation(mx, 0.9, mz)
              .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          );
          const col = this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(pieceLen * 0.52, 1.5, 1.2)
              .setFriction(0.6)
              .setRestitution(0.15)
              .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
            body
          );
          this.colliderTags.set(col.handle, { kind: 'world', id: `water_${basin.id}_${i}_${p}` });
          this.oceanWallBodies.push(body);
        }
      }
    }
  }

  private removeBodyAndTags(body: RAPIER.RigidBody): void {
    if (!this.world) return;
    const count = body.numColliders();
    for (let i = 0; i < count; i++) {
      this.colliderTags.delete(body.collider(i).handle);
    }
    this.world.removeRigidBody(body);
  }

  public syncStaticColliders(bucketKey: string, colliders: CityCollider[]): void {
    if (!this.world) return;
    this.removeStaticColliders(bucketKey);

    colliders.forEach((c, idx) => {
      if (!c.isSolid || c.tag === 'ocean') return;
      const h = Math.max(0.5, c.height);
      const cx = typeof c.cx === 'number' ? c.cx : (c.minX + c.maxX) * 0.5;
      const cz = typeof c.cz === 'number' ? c.cz : (c.minZ + c.maxZ) * 0.5;
      const key = `${bucketKey}:${idx}`;

      if (typeof c.radius === 'number' && c.radius > 0.15) {
        const body = this.world!.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, h * 0.5, cz));
        const col = this.world!.createCollider(
          RAPIER.ColliderDesc.cylinder(h * 0.5, c.radius)
            .setFriction(0.65)
            .setRestitution(0.1)
            .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
          body
        );
        this.colliderTags.set(col.handle, { kind: 'world', id: key });
        this.staticColliderBodies.set(key, body);
        return;
      }

      const hasObb =
        typeof c.cx === 'number' &&
        typeof c.cz === 'number' &&
        typeof c.halfW === 'number' &&
        typeof c.halfD === 'number';
      const hw = hasObb ? Math.max(0.15, c.halfW!) : Math.max(0.15, (c.maxX - c.minX) * 0.5);
      const hd = hasObb ? Math.max(0.15, c.halfD!) : Math.max(0.15, (c.maxZ - c.minZ) * 0.5);

      const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, h * 0.5, cz);
      if (hasObb && c.rotationY) {
        _tmpQuat.setFromAxisAngle(_yAxis, c.rotationY);
        desc.setRotation({ x: _tmpQuat.x, y: _tmpQuat.y, z: _tmpQuat.z, w: _tmpQuat.w });
      }

      const body = this.world!.createRigidBody(desc);
      const col = this.world!.createCollider(
        RAPIER.ColliderDesc.cuboid(hw, h * 0.5, hd)
          .setFriction(0.7)
          .setRestitution(0.1)
          .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
        body
      );
      this.colliderTags.set(col.handle, { kind: 'world', id: key });
      this.staticColliderBodies.set(key, body);
    });
  }

  public removeStaticColliders(bucketKey: string): void {
    if (!this.world) return;
    const prefix = `${bucketKey}:`;
    for (const [k, body] of this.staticColliderBodies.entries()) {
      if (k.startsWith(prefix)) {
        this.removeBodyAndTags(body);
        this.staticColliderBodies.delete(k);
      }
    }
  }

  public addStaticRamp(id: string, x: number, y: number, z: number, heading: number, pitchRad: number, width: number, length: number, thickness = 0.45): void {
    if (!this.world) return;
    const key = `ramp_${id}`;
    const prev = this.staticColliderBodies.get(key);
    if (prev) {
      this.removeBodyAndTags(prev);
      this.staticColliderBodies.delete(key);
    }
    const euler = new THREE.Euler(-pitchRad, heading, 0, 'YXZ');
    _tmpQuat.setFromEuler(euler);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(x, y, z)
        .setRotation({ x: _tmpQuat.x, y: _tmpQuat.y, z: _tmpQuat.z, w: _tmpQuat.w })
    );
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(width * 0.5, thickness * 0.5, length * 0.5)
        .setFriction(0.8)
        .setRestitution(0.05)
        .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
      body
    );
    this.colliderTags.set(col.handle, { kind: 'world', id: key });
    this.staticColliderBodies.set(key, body);
  }

  /**
   * Registers elevated bridge decks, smooth approach/exit ramps, side Jersey guardrails,
   * and outer support piers for all Karachi flyovers (underpass crossroad stays 100% open).
   */
  public registerFlyovers(flyovers: KarachiFlyoverDef[]): void {
    if (!this.world) return;
    this.removeStaticColliders('flyover');

    const createPart = (
      subKey: string,
      px: number,
      py: number,
      pz: number,
      euler: THREE.Euler,
      hx: number,
      hy: number,
      hz: number,
      friction = 0.85
    ) => {
      _tmpQuat.setFromEuler(euler);
      const body = this.world!.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(px, py, pz)
          .setRotation({ x: _tmpQuat.x, y: _tmpQuat.y, z: _tmpQuat.z, w: _tmpQuat.w })
      );
      const col = this.world!.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setFriction(friction)
          .setRestitution(0.04)
          .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
        body
      );
      const fullKey = `flyover:${subKey}`;
      this.colliderTags.set(col.handle, { kind: 'world', id: fullKey });
      this.staticColliderBodies.set(fullKey, body);
    };

    for (const f of flyovers) {
      const sinH = Math.sin(f.heading);
      const cosH = Math.cos(f.heading);
      const leftX = cosH;
      const leftZ = -sinH;
      const pitchRad = Math.atan2(f.deckY, f.rampLength);
      const slopeLen = Math.hypot(f.rampLength, f.deckY);
      const rampThick = f.deckThickness;
      const rampCenterY = f.deckY * 0.5 - (rampThick * 0.5) * Math.cos(pitchRad);
      const rampOffset = f.deckLength * 0.5 + f.rampLength * 0.5;
      const barrierOffset = f.width * 0.5 - 0.18;

      // 1. Center horizontal elevated deck slab (underside > 4.0m clearance)
      createPart(
        `${f.id}_deck`,
        f.x,
        f.deckY - f.deckThickness * 0.5,
        f.z,
        new THREE.Euler(0, f.heading, 0, 'YXZ'),
        f.width * 0.5,
        f.deckThickness * 0.5,
        f.deckLength * 0.5
      );

      // 2. Entry ramp (-v -> deck) & Exit ramp (+v -> ground)
      const entryX = f.x - sinH * rampOffset;
      const entryZ = f.z - cosH * rampOffset;
      createPart(
        `${f.id}_ramp_in`,
        entryX,
        rampCenterY,
        entryZ,
        new THREE.Euler(-pitchRad, f.heading, 0, 'YXZ'),
        f.width * 0.5,
        rampThick * 0.5,
        slopeLen * 0.5 + 0.35
      );

      const exitX = f.x + sinH * rampOffset;
      const exitZ = f.z + cosH * rampOffset;
      createPart(
        `${f.id}_ramp_out`,
        exitX,
        rampCenterY,
        exitZ,
        new THREE.Euler(-pitchRad, f.heading + Math.PI, 0, 'YXZ'),
        f.width * 0.5,
        rampThick * 0.5,
        slopeLen * 0.5 + 0.35
      );

      // 3. Left & right Jersey guardrails on elevated deck and ramps
      for (const s of [-1, 1] as const) {
        const tag = s > 0 ? 'L' : 'R';
        createPart(
          `${f.id}_bar_deck_${tag}`,
          f.x + leftX * barrierOffset * s,
          f.deckY + 0.44,
          f.z + leftZ * barrierOffset * s,
          new THREE.Euler(0, f.heading, 0, 'YXZ'),
          0.22,
          0.48,
          f.deckLength * 0.5,
          0.25
        );
        createPart(
          `${f.id}_bar_in_${tag}`,
          entryX + leftX * barrierOffset * s,
          f.deckY * 0.5 + 0.42 * Math.cos(pitchRad),
          entryZ + leftZ * barrierOffset * s,
          new THREE.Euler(-pitchRad, f.heading, 0, 'YXZ'),
          0.22,
          0.46,
          slopeLen * 0.5,
          0.25
        );
        createPart(
          `${f.id}_bar_out_${tag}`,
          exitX + leftX * barrierOffset * s,
          f.deckY * 0.5 + 0.42 * Math.cos(pitchRad),
          exitZ + leftZ * barrierOffset * s,
          new THREE.Euler(-pitchRad, f.heading + Math.PI, 0, 'YXZ'),
          0.22,
          0.46,
          slopeLen * 0.5,
          0.25
        );
      }

      // 4. Median concrete pier columns outside the crossroad underpass
      for (const [pIdx, pier] of getFlyoverPierPositions(f).entries()) {
        const pierH = f.deckY - f.deckThickness;
        const body = this.world!.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(pier.x, pierH * 0.5, pier.z)
        );
        const col = this.world!.createCollider(
          RAPIER.ColliderDesc.cylinder(pierH * 0.5, pier.radius)
            .setFriction(0.6)
            .setRestitution(0.1)
            .setCollisionGroups(packGroups(GROUP_WORLD, GROUP_ALL)),
          body
        );
        const pierKey = `flyover:${f.id}_pier_${pIdx}`;
        this.colliderTags.set(col.handle, { kind: 'world', id: pierKey });
        this.staticColliderBodies.set(pierKey, body);
      }
    }
  }

  public registerDynamicProp(id: string, mesh: THREE.Object3D, halfExtents: [number, number, number], massKg: number): void {
    if (!this.world) return;
    const pos = mesh.position;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinearDamping(0.35)
        .setAngularDamping(0.45)
    );
    const vol = Math.max(0.01, 8 * halfExtents[0] * halfExtents[1] * halfExtents[2]);
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
        .setDensity(massKg / vol)
        .setFriction(0.72)
        .setRestitution(0.2)
        .setCollisionGroups(packGroups(GROUP_PROP, GROUP_ALL)),
      body
    );
    this.colliderTags.set(col.handle, { kind: 'prop', id });
    this.props.push({
      id,
      body,
      mesh,
      prevPos: pos.clone(),
      prevQuat: mesh.quaternion.clone(),
    });
  }

  public relocateProp(id: string, x: number, y: number, z: number): void {
    const p = this.props.find((item) => item.id === id);
    if (!p) return;
    p.body.setTranslation({ x, y, z }, true);
    p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.prevPos.set(x, y, z);
    p.prevQuat.set(0, 0, 0, 1);
    p.mesh.position.set(x, y, z);
    p.mesh.quaternion.set(0, 0, 0, 1);
  }

  public pushPropsNear(x: number, y: number, z: number, vx: number, vz: number, radius: number): boolean {
    let hitAny = false;
    for (const p of this.props) {
      const t = p.body.translation();
      const dx = t.x - x;
      const dz = t.z - z;
      const dy = Math.abs(t.y - y);
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.01 && dy < 1.8) {
        const pushMag = Math.max(1.2, Math.hypot(vx, vz) * 0.75);
        p.body.applyImpulse(
          { x: (dx / dist) * pushMag * 1.4, y: 1.6, z: (dz / dist) * pushMag * 1.4 },
          true
        );
        p.body.wakeUp();
        hitAny = true;
      }
    }
    return hitAny;
  }

  private syncKinematicBoxMap(
    map: Map<string, RAPIER.RigidBody>,
    kind: WorldRayHit['kind'],
    group: number,
    list: Array<{ key: string; x: number; z: number; heading: number; halfW: number; halfL: number; halfH: number }>
  ): void {
    if (!this.world) return;
    const activeKeys = new Set<string>();
    for (const t of list) {
      activeKeys.add(t.key);
      _tmpQuat.setFromAxisAngle(_yAxis, t.heading);
      let body = map.get(t.key);
      if (!body) {
        body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(t.x, t.halfH, t.z)
            .setRotation({ x: _tmpQuat.x, y: _tmpQuat.y, z: _tmpQuat.z, w: _tmpQuat.w })
        );
        const col = this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(t.halfW, t.halfH, t.halfL)
            .setFriction(0.35)
            .setRestitution(0.02)
            .setCollisionGroups(packGroups(group, GROUP_ALL)),
          body
        );
        this.colliderTags.set(col.handle, { kind, id: t.key });
        map.set(t.key, body);
      } else {
        // Use direct setTranslation/setRotation instead of setNextKinematicTranslation
        // so proxies synced slower than 60Hz (or relocated) never inject infinite-mass
        // delta/dt velocity spikes that launch dynamic player vehicles across the map.
        body.setTranslation({ x: t.x, y: t.halfH, z: t.z }, true);
        body.setRotation({ x: _tmpQuat.x, y: _tmpQuat.y, z: _tmpQuat.z, w: _tmpQuat.w }, true);
      }
    }
    for (const [k, body] of map.entries()) {
      if (!activeKeys.has(k)) {
        this.removeBodyAndTags(body);
        map.delete(k);
      }
    }
  }

  /** Apply a controlled, capped horizontal bump impulse to a dynamic vehicle (no sky-launch). */
  public nudgeVehicle(id: string, dirX: number, dirZ: number, speedDelta: number): void {
    const v = this.vehicles.get(id);
    if (!v || !this.ready) return;
    const mag = Math.hypot(dirX, dirZ);
    if (mag < 0.001) return;
    const clampedDv = THREE.MathUtils.clamp(speedDelta, 0, 6.5);
    const lv = v.body.linvel();
    const maxH = v.profile.maxSpeedMs * 1.25;
    let nx = lv.x + (dirX / mag) * clampedDv;
    let nz = lv.z + (dirZ / mag) * clampedDv;
    const hSpd = Math.hypot(nx, nz);
    if (hSpd > maxH) {
      const s = maxH / hSpd;
      nx *= s;
      nz *= s;
    }
    v.body.setLinvel({ x: nx, y: Math.min(lv.y, 1.5), z: nz }, true);
    v.body.wakeUp();
  }

  /** Apply a controlled rotational yaw spin impulse to a dynamic vehicle (GTA-style PIT spinout). */
  public spinVehicle(id: string, yawRate: number): void {
    const v = this.vehicles.get(id);
    if (!v || !this.ready) return;
    const clamped = THREE.MathUtils.clamp(yawRate, -4.5, 4.5);
    const av = v.body.angvel();
    v.body.setAngvel({ x: av.x, y: THREE.MathUtils.clamp(av.y + clamped, -5.5, 5.5), z: av.z }, true);
    v.body.wakeUp();
  }

  public syncTrafficProxies(
    list: Array<{ key: string; x: number; z: number; heading: number; halfW: number; halfL: number; halfH: number }>
  ): void {
    this.syncKinematicBoxMap(this.trafficBodies, 'traffic', GROUP_TRAFFIC, list);
  }

  public syncCurbVehicleProxies(
    list: Array<{ key: string; x: number; z: number; heading: number; halfW: number; halfL: number; halfH: number }>
  ): void {
    this.syncKinematicBoxMap(this.curbVehicleBodies, 'vehicle', GROUP_TRAFFIC, list);
  }

  public syncPoliceProxies(
    list: Array<{ key: string; x: number; z: number; heading: number; halfW: number; halfL: number; halfH: number }>
  ): void {
    this.syncKinematicBoxMap(this.policeBodies, 'police', GROUP_POLICE, list);
  }

  public syncNpcProxies(
    list: Array<{ key: string; x: number; y: number; z: number; radius: number; halfHeight: number }>
  ): void {
    if (!this.world) return;
    const activeKeys = new Set<string>();
    for (const n of list) {
      activeKeys.add(n.key);
      let body = this.npcBodies.get(n.key);
      const centerY = n.y + n.halfHeight + n.radius;
      if (!body) {
        body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(n.x, centerY, n.z)
        );
        const col = this.world.createCollider(
          RAPIER.ColliderDesc.capsule(n.halfHeight, n.radius)
            .setFriction(0.35)
            .setRestitution(0.05)
            .setCollisionGroups(packGroups(GROUP_NPC, GROUP_VEHICLE | GROUP_TRAFFIC | GROUP_POLICE | GROUP_PROP | GROUP_NPC)),
          body
        );
        this.colliderTags.set(col.handle, { kind: 'npc', id: n.key });
        this.npcBodies.set(n.key, body);
      } else {
        // Direct setTranslation avoids massive artificial velocity spikes when NPCs recycle far away
        body.setTranslation({ x: n.x, y: centerY, z: n.z }, true);
      }
    }
    for (const [k, body] of this.npcBodies.entries()) {
      if (!activeKeys.has(k)) {
        this.removeBodyAndTags(body);
        this.npcBodies.delete(k);
      }
    }
  }

  public syncPlayerCapsule(active: boolean, x: number, y: number, z: number, radius = 0.34, halfHeight = 0.56): void {
    if (!this.world) return;
    if (!active) {
      if (this.playerBody) {
        this.removeBodyAndTags(this.playerBody);
        this.playerBody = null;
      }
      return;
    }
    const centerY = y + halfHeight + radius;
    if (!this.playerBody) {
      this.playerBody = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, centerY, z)
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.capsule(halfHeight, radius)
          .setFriction(0.4)
          .setRestitution(0.02)
          .setCollisionGroups(packGroups(GROUP_PLAYER, GROUP_WORLD | GROUP_VEHICLE | GROUP_TRAFFIC | GROUP_POLICE | GROUP_PROP)),
        this.playerBody
      );
      this.colliderTags.set(col.handle, { kind: 'player', id: 'player' });
    } else {
      // Direct setTranslation avoids velocity spikes when player exits a vehicle or teleports
      this.playerBody.setTranslation({ x, y: centerY, z }, true);
    }
  }

  public hasVehicle(id: string): boolean {
    return this.vehicles.has(id);
  }

  public castWorldRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    ignorePlayer = true,
    includeNpcs = true
  ): WorldRayHit | null {
    if (!this.world || !this.ready) return null;
    const len = dir.length();
    if (len < 1e-5) return null;
    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;

    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dx, y: dy, z: dz }
    );
    let filterMask = GROUP_WORLD | GROUP_VEHICLE | GROUP_TRAFFIC | GROUP_POLICE | GROUP_PROP;
    if (includeNpcs) filterMask |= GROUP_NPC;
    if (!ignorePlayer) filterMask |= GROUP_PLAYER;

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDist,
      true,
      undefined,
      packGroups(GROUP_ALL, filterMask)
    );
    if (!hit) return null;
    const tag = this.colliderTags.get(hit.collider.handle) ?? { kind: 'world' as const, id: '' };
    const dist = hit.timeOfImpact;
    return {
      kind: tag.kind,
      id: tag.id,
      point: new THREE.Vector3(origin.x + dx * dist, origin.y + dy * dist, origin.z + dz * dist),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      distance: dist,
    };
  }

  public ensureVehicle(id: string, type: VehicleId, x: number, z: number, heading: number): void {
    if (!this.world) return;
    if (type === 'boat') return; // Boats use custom buoyancy & wake physics on water
    if (this.vehicles.has(id)) return;

    const profile = VEHICLE_PHYSICS_PROFILES[type];
    const startQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    const spawnY = profile.chassisOffsetY + 0.25;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, spawnY, z)
      .setRotation({ x: startQuat.x, y: startQuat.y, z: startQuat.z, w: startQuat.w })
      .setLinearDamping(profile.linearDamping)
      .setAngularDamping(profile.angularDamping)
      .setCcdEnabled(true);

    const body = this.world.createRigidBody(bodyDesc);
    const he = profile.chassisHalfExtents;
    const vol = 8 * he.x * he.y * he.z;
    const colliderDesc = RAPIER.ColliderDesc.cuboid(he.x, he.y, he.z)
      .setDensity(profile.massKg / Math.max(0.1, vol))
      .setFriction(0.42)
      .setRestitution(0.08)
      .setCollisionGroups(packGroups(GROUP_VEHICLE, GROUP_ALL));
    const col = this.world.createCollider(colliderDesc, body);
    this.colliderTags.set(col.handle, { kind: 'vehicle', id });

    // Lower or raise CoM realistically via additional mass properties
    body.setAdditionalMassProperties(
      profile.massKg * 0.12,
      { x: 0, y: profile.centerOfMassY, z: type === 'mehran' || type === 'alto' || type === 'corolla' || type === 'civic' ? 0.18 : -0.1 },
      { x: profile.massKg * 0.85, y: profile.massKg * 1.15, z: profile.massKg * 0.35 },
      { x: 0, y: 0, z: 0, w: 1 },
      true
    );

    const controller = this.world.createVehicleController(body);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 2;

    profile.wheels.forEach((w, idx) => {
      controller.addWheel(
        { x: w.x, y: w.y - profile.chassisOffsetY + 0.16, z: w.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        w.restLength,
        w.radius
      );
      controller.setWheelSuspensionStiffness(idx, profile.suspensionStiffness);
      controller.setWheelSuspensionCompression(idx, profile.suspensionCompression);
      controller.setWheelSuspensionRelaxation(idx, profile.suspensionRelaxation);
      controller.setWheelMaxSuspensionTravel(idx, profile.maxSuspensionTravel);
      controller.setWheelFrictionSlip(idx, profile.frictionSlip);
      controller.setWheelSideFrictionStiffness(idx, profile.sideFrictionStiffness);
      controller.setWheelMaxSuspensionForce(idx, profile.massKg * 32);
    });

    const state: VehicleSimState = {
      id,
      type,
      profile,
      body,
      controller,
      prevPos: new THREE.Vector3(x, spawnY, z),
      prevQuat: startQuat.clone(),
      currPos: new THREE.Vector3(x, spawnY, z),
      currQuat: startQuat.clone(),
      steerAngle: 0,
      gear: 1,
      rpm: profile.idleRpm,
      shiftCooldown: 0,
      absActive: false,
      tcActive: false,
      handbrakeActive: false,
      driftAngleDeg: 0,
      damage: 0,
      flippedTimer: 0,
      lastImpactImpulse: 0,
      prevLinearVel: new THREE.Vector3(),
      wheelCompressions: profile.wheels.map(() => 0.35),
      wheelRotations: profile.wheels.map(() => 0),
    };
    this.vehicles.set(id, state);
  }

  public removeVehicle(id: string): void {
    const v = this.vehicles.get(id);
    if (!v || !this.world) return;
    this.world.removeVehicleController(v.controller);
    this.removeBodyAndTags(v.body);
    this.vehicles.delete(id);
    if (this.activeVehicleId === id) this.activeVehicleId = null;
  }

  public setActiveVehicle(id: string | null): void {
    this.activeVehicleId = id;
    if (id) {
      const v = this.vehicles.get(id);
      v?.body.wakeUp();
    }
  }

  public teleportVehicle(id: string, x: number, z: number, heading: number): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    const y = v.profile.chassisOffsetY + 0.35;
    v.body.setTranslation({ x, y, z }, true);
    v.body.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
    v.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    v.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    v.prevPos.set(x, y, z);
    v.currPos.set(x, y, z);
    v.prevQuat.copy(quat);
    v.currQuat.copy(quat);
    v.flippedTimer = 0;
  }

  public recoverVehicle(id: string): boolean {
    const v = this.vehicles.get(id);
    if (!v) return false;
    const pos = v.body.translation();
    const rot = v.body.rotation();
    _tmpQuat.set(rot.x, rot.y, rot.z, rot.w);
    _fwd.set(0, 0, 1).applyQuaternion(_tmpQuat);
    const yaw = Math.atan2(_fwd.x, _fwd.z);
    this.teleportVehicle(id, pos.x, pos.z, yaw);
    v.damage = Math.max(0, v.damage - 0.1);
    return true;
  }

  public repairVehicle(id: string): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    v.damage = 0;
    v.lastImpactImpulse = 0;
  }

  public step(rawDt: number, activeInput: VehicleInput | null): {
    alpha: number;
    impactImpulse: number;
    impactSpeedRatio: number;
  } {
    if (!this.world || !this.ready) {
      return { alpha: 1, impactImpulse: 0, impactSpeedRatio: 0 };
    }

    this.accumulator += Math.min(rawDt, 0.06);
    let steps = 0;
    let maxImpact = 0;
    let maxImpactRatio = 0;

    while (this.accumulator >= PHYSICS_DT && steps < 4) {
      this.accumulator -= PHYSICS_DT;
      this.simTime += PHYSICS_DT;
      steps++;

      // Save previous transforms for smooth interpolation
      for (const v of this.vehicles.values()) {
        v.prevPos.copy(v.currPos);
        v.prevQuat.copy(v.currQuat);
        const isActive = v.id === this.activeVehicleId && activeInput !== null;
        this.applyVehicleControls(v, isActive ? activeInput! : null, PHYSICS_DT);
        v.controller.updateVehicle(PHYSICS_DT);
      }

      for (const prop of this.props) {
        const t = prop.body.translation();
        const r = prop.body.rotation();
        prop.prevPos.set(t.x, t.y, t.z);
        prop.prevQuat.set(r.x, r.y, r.z, r.w);
      }

      this.world.step();

      // Harvest updated transforms, impact impulses & bike balancing
      for (const v of this.vehicles.values()) {
        const t = v.body.translation();
        const r = v.body.rotation();
        v.currPos.set(t.x, t.y, t.z);
        v.currQuat.set(r.x, r.y, r.z, r.w);

        const lv = v.body.linvel();
        let vx = lv.x;
        let vy = lv.y;
        let vz = lv.z;
        const maxH = v.profile.maxSpeedMs * 1.32;
        const hSpd = Math.hypot(vx, vz);
        if (hSpd > maxH) {
          const s = maxH / hSpd;
          vx *= s;
          vz *= s;
          v.body.setLinvel({ x: vx, y: THREE.MathUtils.clamp(vy, -18, 12.5), z: vz }, true);
          vy = THREE.MathUtils.clamp(vy, -18, 12.5);
        } else if (vy > 12.5 || vy < -24) {
          vy = THREE.MathUtils.clamp(vy, -24, 12.5);
          v.body.setLinvel({ x: vx, y: vy, z: vz }, true);
        }
        const av = v.body.angvel();
        const aMag = Math.hypot(av.x, av.y, av.z);
        if (aMag > 6.5) {
          const s = 6.5 / aMag;
          v.body.setAngvel({ x: av.x * s, y: av.y * s, z: av.z * s }, true);
        }

        _tmpVec.set(vx, vy, vz);
        const dv = _tmpVec.distanceTo(v.prevLinearVel);
        if (v.id === this.activeVehicleId && dv > 4.2) {
          const impulse = dv * (v.profile.massKg / 1000);
          v.lastImpactImpulse = impulse;
          const damageDelta = Math.min(0.22, (dv - 3.5) * 0.012);
          v.damage = Math.min(1, v.damage + damageDelta);
          if (impulse > maxImpact) {
            maxImpact = impulse;
            maxImpactRatio = Math.min(1, dv / 16);
          }
        }
        v.prevLinearVel.copy(_tmpVec);

        // Update wheel compression telemetry
        v.profile.wheels.forEach((w, idx) => {
          const suspLen = v.controller.wheelSuspensionLength(idx);
          const comp = suspLen !== null ? THREE.MathUtils.clamp(1 - suspLen / w.restLength, 0, 1) : 0;
          v.wheelCompressions[idx] = comp;
          const wRot = v.controller.wheelRotation(idx);
          if (wRot !== null) v.wheelRotations[idx] = wRot;
        });

        // Auto-detect upside down flip
        _up.set(0, 1, 0).applyQuaternion(v.currQuat);
        if (_up.y < 0.25 && _tmpVec.length() < 3.5) {
          v.flippedTimer += PHYSICS_DT;
          if (v.flippedTimer > 2.8) {
            this.recoverVehicle(v.id);
          }
        } else {
          v.flippedTimer = Math.max(0, v.flippedTimer - PHYSICS_DT * 2);
        }

        // Prevent driving below ground accidentally
        if (t.y < -1.0) {
          this.recoverVehicle(v.id);
        }
      }
    }

    const alpha = THREE.MathUtils.clamp(this.accumulator / PHYSICS_DT, 0, 1);

    // Interpolate knockable dynamic props
    for (const p of this.props) {
      const t = p.body.translation();
      const r = p.body.rotation();
      _tmpVec.set(t.x, t.y, t.z);
      _tmpQuat.set(r.x, r.y, r.z, r.w);
      p.mesh.position.lerpVectors(p.prevPos, _tmpVec, alpha);
      p.mesh.quaternion.slerpQuaternions(p.prevQuat, _tmpQuat, alpha);
    }

    return { alpha, impactImpulse: maxImpact, impactSpeedRatio: maxImpactRatio };
  }

  private applyVehicleControls(v: VehicleSimState, input: VehicleInput | null, dt: number): void {
    const p = v.profile;
    const ctrl = v.controller;

    const lv = v.body.linvel();
    const rot = v.body.rotation();
    _tmpQuat.set(rot.x, rot.y, rot.z, rot.w);
    _fwd.set(0, 0, 1).applyQuaternion(_tmpQuat);
    _right.set(1, 0, 0).applyQuaternion(_tmpQuat);
    _up.set(0, 1, 0).applyQuaternion(_tmpQuat);

    const forwardSpeed = lv.x * _fwd.x + lv.y * _fwd.y + lv.z * _fwd.z;
    const lateralSpeed = lv.x * _right.x + lv.y * _right.y + lv.z * _right.z;
    const absSpeed = Math.abs(forwardSpeed);

    // Rain + surface type (asphalt / sand / offroad) affect real tire grip & drag!
    const rainFactor = input?.rainFactor ?? 0;
    const surfaceGrip = input?.surfaceGripMult ?? 1.0;
    const surfaceDrag = input?.surfaceDragMult ?? 1.0;
    const gripScale = THREE.MathUtils.lerp(1.0, 0.72, rainFactor) * surfaceGrip;

    // Drift slip angle
    if (absSpeed > 1.8) {
      v.driftAngleDeg = THREE.MathUtils.radToDeg(Math.atan2(lateralSpeed, Math.max(0.5, absSpeed)));
    } else {
      v.driftAngleDeg = 0;
    }

    // Unoccupied vehicle: coast realistically if moving fast, hold parking brake once slow
    if (!input) {
      v.rpm = THREE.MathUtils.damp(v.rpm, p.idleRpm, 5, dt);
      v.absActive = false;
      v.tcActive = false;
      const shouldPark = absSpeed < 1.8;
      v.handbrakeActive = shouldPark;
      p.wheels.forEach((w, idx) => {
        ctrl.setWheelEngineForce(idx, 0);
        ctrl.setWheelBrake(idx, shouldPark ? p.handbrakeForce * 0.75 : p.engineBrakeStrength * 2.5);
        ctrl.setWheelFrictionSlip(idx, p.frictionSlip);
        if (w.isSteered) ctrl.setWheelSteering(idx, 0);
      });
      return;
    }

    const throttleAmt = THREE.MathUtils.clamp(input.throttleAmount ?? (input.throttle ? 1 : 0), 0, 1);
    const brakeAmt = THREE.MathUtils.clamp(input.brakeAmount ?? (input.brake ? 1 : 0), 0, 1);
    const throttleActive = input.throttle || throttleAmt > 0.05;
    const brakeActive = input.brake || brakeAmt > 0.05;

    v.handbrakeActive = input.handbrake;

    // Speed-sensitive steering geometry + Ackermann angle difference on inner vs outer wheel
    const speedSteerScale = THREE.MathUtils.clamp(1.0 - (absSpeed / Math.max(14, p.maxSpeedMs)) * 0.44, 0.5, 1.0);
    const targetSteer = input.steer * p.maxSteerAngleRad * speedSteerScale;
    const baseSteerResp =
      p.id === 'bus' ? 10.5 : p.bikeLeanMaxRad > 0 ? 19.5 : p.id === 'qingqi' ? 16.0 : 15.0;
    const returnBoost = Math.abs(input.steer) < 0.05 ? 1.65 : 1.0;
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, baseSteerResp * returnBoost, dt);

    p.wheels.forEach((w, idx) => {
      if (!w.isSteered) return;
      if (p.ackermannFactor > 0 && Math.abs(v.steerAngle) > 0.01 && p.wheels.length === 4) {
        // Inner wheel turns slightly sharper than outer wheel (Ackermann geometry)
        const isInner = (v.steerAngle > 0 && w.x < 0) || (v.steerAngle < 0 && w.x > 0);
        const factor = isInner ? 1 + p.ackermannFactor * Math.abs(v.steerAngle) : 1 - p.ackermannFactor * 0.4 * Math.abs(v.steerAngle);
        ctrl.setWheelSteering(idx, v.steerAngle * factor);
      } else {
        ctrl.setWheelSteering(idx, v.steerAngle);
      }
    });

    // Responsive automatic gearbox + RPM calculation from wheel speed & gear ratio
    v.shiftCooldown = Math.max(0, v.shiftCooldown - dt);
    const wheelRadius = p.wheels[0]?.radius ?? 0.3;
    const wheelRpm = (absSpeed / (2 * Math.PI * wheelRadius)) * 60;

    if (brakeActive && forwardSpeed < 1.1 && !throttleActive) {
      v.gear = -1;
    } else if (throttleActive && v.gear === -1 && forwardSpeed > -1.2) {
      v.gear = 1;
    } else if (v.gear < 1 && absSpeed < 0.8) {
      v.gear = 1;
    }

    const activeRatio = v.gear === -1 ? p.reverseRatio : p.gearRatios[Math.max(0, v.gear - 1)];
    const rawRpm = Math.max(p.idleRpm, wheelRpm * activeRatio * p.finalDrive);
    v.rpm = THREE.MathUtils.damp(
      v.rpm,
      Math.min(p.redlineRpm * 1.04, rawRpm + (throttleActive ? 520 * throttleAmt : 0)),
      12,
      dt
    );

    if (v.gear >= 1 && v.shiftCooldown <= 0) {
      if (rawRpm > p.redlineRpm * 0.89 && v.gear < p.gearRatios.length && throttleActive) {
        v.gear++;
        v.shiftCooldown = 0.26;
      } else if (rawRpm < p.redlineRpm * 0.36 && v.gear > 1) {
        v.gear--;
        v.shiftCooldown = 0.22;
      }
    }

    // Torque curve & Traction Control
    const rpmRatio = (v.rpm - p.idleRpm) / Math.max(1000, p.redlineRpm - p.idleRpm);
    const torqueMult = sampleTorqueCurve(rpmRatio);
    let driveForce = 0;
    let brakeForce = 0;
    v.absActive = false;
    v.tcActive = false;

    if (throttleActive && v.gear >= 1) {
      const boostActive = Boolean(input.boost);
      const topSpeed = p.maxSpeedMs * (boostActive ? 1.18 : 1.0);
      const speedCapFade = forwardSpeed > topSpeed * 0.92
        ? Math.max(0, 1 - (forwardSpeed - topSpeed * 0.92) / (topSpeed * 0.14))
        : 1;
      // Snappy low-speed launch bonus for GTA San Andreas arcade responsiveness
      const launchBonus = absSpeed < 8 ? 1.18 : 1.0;
      const gearBoost = THREE.MathUtils.clamp(activeRatio / 1.9, 0.58, 1.58);
      driveForce =
        p.enginePeakForce *
        torqueMult *
        gearBoost *
        launchBonus *
        speedCapFade *
        Math.max(0.25, throttleAmt) *
        (boostActive ? 1.32 : 1.0);

      // Subtle off-road / sand rolling resistance
      if (surfaceDrag > 1.02 && absSpeed > 1.5) {
        brakeForce = Math.max(brakeForce, (surfaceDrag - 1.0) * (p.massKg / 1000) * 6.5);
      }

      // Traction Control intervenes lightly only at stronger slip so corners feel playful
      if (p.hasTractionControl && !boostActive && Math.abs(v.driftAngleDeg) > 16 && absSpeed > 5) {
        driveForce *= 0.78;
        v.tcActive = true;
      }
    } else if (brakeActive) {
      if (forwardSpeed > 1.1) {
        // Braking forward cleanly before engaging reverse
        brakeForce = p.maxBrakeForce * 1.12 * Math.max(0.28, brakeAmt);
        if (p.hasAbs && absSpeed > 5.5) {
          const pulse = Math.sin(this.simTime * 75) > -0.35 ? 1.0 : 0.55;
          brakeForce *= pulse;
          v.absActive = true;
        }
      } else {
        // Natural quick reverse drive
        driveForce =
          -p.enginePeakForce *
          0.72 *
          Math.max(0.28, brakeAmt) *
          (Math.abs(forwardSpeed) > p.maxSpeedMs * 0.36 ? 0.1 : 1);
      }
    } else {
      // Gentle engine braking drag when off throttle (+ extra sand/offroad drag)
      if (absSpeed > 0.5) {
        brakeForce = p.engineBrakeStrength * (p.massKg / 1000) * 1.9 * surfaceDrag;
      }
    }

    // Apply forces per wheel including smooth handbrake rear-lock drift physics
    const drivenCount = p.wheels.filter((w) => w.isDriven).length || 1;
    const forcePerWheel = driveForce / drivenCount;

    p.wheels.forEach((w, idx) => {
      ctrl.setWheelEngineForce(idx, w.isDriven ? forcePerWheel : 0);

      let wBrake = brakeForce;
      let wSlip = p.frictionSlip * gripScale;

      if (input.handbrake) {
        if (!w.isFront) {
          wBrake = Math.max(wBrake, p.handbrakeForce * 0.92);
          wSlip *= 0.52; // Controllable rear drift without uncontrollable spinout
        } else {
          wSlip *= 0.96;
        }
      } else if (!throttleActive && absSpeed > 6 && !w.isFront && p.id === 'mehran') {
        wSlip *= 0.9;
      }

      ctrl.setWheelBrake(idx, wBrake);
      ctrl.setWheelFrictionSlip(idx, wSlip);
      ctrl.setWheelSideFrictionStiffness(idx, p.sideFrictionStiffness * (input.handbrake && !w.isFront ? 0.52 : gripScale));
    });

    // Dynamic anti-roll stabilization (stronger on Civic/Corolla, lighter on Qingqi so it leans authentically!)
    const rollErr = _right.y; // 0 when level, +/- when rolling
    if (p.bikeLeanMaxRad > 0) {
      // Motorcycles: active gyro upright stabilization + natural counter-steer corner lean!
      const speedLean = THREE.MathUtils.clamp(absSpeed / 14, 0, 1);
      const targetLean = -input.steer * p.bikeLeanMaxRad * speedLean;
      const desiredRoll = targetLean - rollErr;
      const angVel = v.body.angvel();
      v.body.applyTorqueImpulse(
        {
          x: _fwd.x * (desiredRoll * 18 - (angVel.x * _fwd.x + angVel.z * _fwd.z) * 3.8) * dt * (p.massKg / 150),
          y: 0,
          z: _fwd.z * (desiredRoll * 18 - (angVel.x * _fwd.x + angVel.z * _fwd.z) * 3.8) * dt * (p.massKg / 150),
        },
        true
      );
    } else if (_up.y > 0.35) {
      const antiRollStrength = p.id === 'qingqi' ? 2.2 : p.id === 'bus' ? 18 : p.id === 'mehran' ? 4.8 : 9.5;
      v.body.applyTorqueImpulse(
        {
          x: -_fwd.x * rollErr * antiRollStrength * (p.massKg / 900) * dt * 10,
          y: 0,
          z: -_fwd.z * rollErr * antiRollStrength * (p.massKg / 900) * dt * 10,
        },
        true
      );
    }

    // Subtle speed-sensitive aerodynamic downforce on fast cars
    if (absSpeed > 15 && p.id !== 'qingqi' && p.id !== 'bus') {
      v.body.applyImpulse({ x: 0, y: -absSpeed * absSpeed * 0.008 * dt * (p.massKg / 1000), z: 0 }, true);
    }
  }

  public getVehicleRenderTransform(
    id: string,
    alpha: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): boolean {
    const v = this.vehicles.get(id);
    if (!v) return false;
    outPos.lerpVectors(v.prevPos, v.currPos, alpha);
    outQuat.slerpQuaternions(v.prevQuat, v.currQuat, alpha);
    // Offset visual pivot down from chassis center to wheel ground plane
    outPos.y -= v.profile.chassisOffsetY;
    return true;
  }

  public getVehicleState(id: string): {
    steerAngle: number;
    wheelCompressions: number[];
    wheelRotations: number[];
    forwardSpeed: number;
    heading: number;
    telemetry: VehicleTelemetry;
  } | null {
    const v = this.vehicles.get(id);
    if (!v) return null;

    const lv = v.body.linvel();
    _fwd.set(0, 0, 1).applyQuaternion(v.currQuat);
    _right.set(1, 0, 0).applyQuaternion(v.currQuat);
    _up.set(0, 1, 0).applyQuaternion(v.currQuat);

    const forwardSpeed = lv.x * _fwd.x + lv.y * _fwd.y + lv.z * _fwd.z;
    const heading = Math.atan2(_fwd.x, _fwd.z);
    const speedKmh = Math.round(Math.abs(forwardSpeed) * 3.6);
    const rollDeg = Math.round(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(_right.y, -1, 1))));
    const pitchDeg = Math.round(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-_fwd.y, -1, 1))));
    const gearLabel = v.gear === -1 ? 'R' : absNearZero(forwardSpeed) && !v.handbrakeActive ? 'N' : String(v.gear);

    return {
      steerAngle: v.steerAngle,
      wheelCompressions: v.wheelCompressions,
      wheelRotations: v.wheelRotations,
      forwardSpeed,
      heading,
      telemetry: {
        vehicleId: v.type,
        speedKmh,
        forwardSpeedMs: forwardSpeed,
        gear: v.gear,
        gearLabel,
        rpm: Math.round(v.rpm),
        redlineRpm: v.profile.redlineRpm,
        absActive: v.absActive,
        tcActive: v.tcActive,
        handbrakeActive: v.handbrakeActive,
        driftAngleDeg: Math.round(v.driftAngleDeg),
        rollDeg,
        pitchDeg,
        wheelCompressions: [...v.wheelCompressions],
        damage: v.damage,
        isFlipped: _up.y < 0.25,
        lastImpactImpulse: Math.round(v.lastImpactImpulse * 10) / 10,
      },
    };
  }

  public getStats(): {
    ready: boolean;
    bodyCount: number;
    colliderCount: number;
    vehicleCount: number;
  } {
    if (!this.world || !this.ready) {
      return { ready: false, bodyCount: 0, colliderCount: 0, vehicleCount: 0 };
    }
    return {
      ready: true,
      bodyCount: this.world.bodies.len(),
      colliderCount: this.world.colliders.len(),
      vehicleCount: this.vehicles.size,
    };
  }

  public dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.staticColliderBodies.clear();
    this.trafficBodies.clear();
    this.curbVehicleBodies.clear();
    this.policeBodies.clear();
    this.npcBodies.clear();
    this.playerBody = null;
    this.colliderTags.clear();
    this.vehicles.clear();
    this.props = [];
    this.ready = false;
  }
}

function absNearZero(x: number): boolean {
  return Math.abs(x) < 0.25;
}
