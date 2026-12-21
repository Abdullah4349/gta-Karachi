import * as THREE from 'three';
import { CityCollider } from './types';

export interface OrientedVehicleBox {
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfL: number;
}

export interface CapsuleEntity {
  x: number;
  z: number;
  radius: number;
}

/**
 * Exact circle-vs-oriented-box (OBB) push-out in XZ ground plane.
 * Vehicle local forward is +Z rotated by `heading` (matching Three.js group.rotation.y).
 */
export function resolvePointAgainstVehicleOBB(
  px: number,
  pz: number,
  radius: number,
  v: OrientedVehicleBox
): { x: number; z: number; hit: boolean } {
  const dxW = px - v.x;
  const dzW = pz - v.z;
  const broadR = v.halfW + v.halfL + radius + 0.5;
  if (dxW * dxW + dzW * dzW > broadR * broadR) {
    return { x: px, z: pz, hit: false };
  }
  const cosH = Math.cos(-v.heading);
  const sinH = Math.sin(-v.heading);
  const lx = dxW * cosH - dzW * sinH;
  const lz = dxW * sinH + dzW * cosH;
  const cx = THREE.MathUtils.clamp(lx, -v.halfW, v.halfW);
  const cz = THREE.MathUtils.clamp(lz, -v.halfL, v.halfL);
  const ox = lx - cx;
  const oz = lz - cz;
  const distSq = ox * ox + oz * oz;
  if (distSq >= radius * radius) return { x: px, z: pz, hit: false };

  let nlx = lx;
  let nlz = lz;
  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    nlx += (ox / dist) * push;
    nlz += (oz / dist) * push;
  } else {
    const dl = Math.abs(lx + v.halfW);
    const dr = Math.abs(v.halfW - lx);
    const db = Math.abs(lz + v.halfL);
    const df = Math.abs(v.halfL - lz);
    const m = Math.min(dl, dr, db, df);
    if (m === dl) nlx = -v.halfW - radius;
    else if (m === dr) nlx = v.halfW + radius;
    else if (m === db) nlz = -v.halfL - radius;
    else nlz = v.halfL + radius;
  }
  const cosW = Math.cos(v.heading);
  const sinW = Math.sin(v.heading);
  return {
    x: v.x + nlx * cosW - nlz * sinW,
    z: v.z + nlx * sinW + nlz * cosW,
    hit: true,
  };
}

/**
 * Push a point outside a capsule entity (pedestrian, named NPC, or player).
 */
export function resolveCapsuleSeparation(
  x: number,
  z: number,
  radius: number,
  other: CapsuleEntity,
  pushRatio = 0.75
): { x: number; z: number; hit: boolean } {
  const dx = x - other.x;
  const dz = z - other.z;
  const minD = radius + other.radius;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minD * minD || dSq < 0.00001) return { x, z, hit: false };
  const d = Math.sqrt(dSq);
  const push = (minD - d) * pushRatio;
  return { x: x + (dx / d) * push, z: z + (dz / d) * push, hit: true };
}

/**
 * Lightweight 3-whisker obstacle avoidance probe for NPCs and police cruisers.
 * Returns a heading adjustment in radians if a solid building lies straight ahead.
 */
export function computeAvoidanceTurn(
  x: number,
  z: number,
  heading: number,
  probeDist: number,
  radius: number,
  colliders: CityCollider[]
): number {
  const blockedAt = (ang: number): boolean => {
    const px = x + Math.sin(ang) * probeDist;
    const pz = z + Math.cos(ang) * probeDist;
    for (const c of colliders) {
      if (!c.isSolid || c.tag === 'ocean') continue;
      if (px + radius < c.minX || px - radius > c.maxX || pz + radius < c.minZ || pz - radius > c.maxZ) continue;
      return true;
    }
    return false;
  };

  if (!blockedAt(heading)) return 0;
  const leftBlocked = blockedAt(heading + 0.65);
  const rightBlocked = blockedAt(heading - 0.65);
  if (!leftBlocked && rightBlocked) return 1.05;
  if (!rightBlocked && leftBlocked) return -1.05;
  if (!leftBlocked && !rightBlocked) return 0.95;
  return 1.6;
}
