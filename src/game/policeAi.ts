/**
 * GTA 6-Inspired Tactical Police AI & Wanted System for Karachi Streets.
 *
 * Pillars:
 *   1. Witness-driven reporting & realistic 15 radio dispatch window (no psychic omniscient cops)
 *   2. Real 2D/OBB building Line-of-Sight occlusion (hiding behind alleys/blocks genuinely breaks pursuit)
 *   3. Last Known Position (LKP) search perimeter & sector grid sweeps instead of tracking exact player GPS
 *   4. Vehicle description & "Hot Car" heat tracking — ditching/swapping vehicles sheds profile match
 *   5. Tiered non-rubber-band response: Warnings (1★) -> PIT & Flanking (2-3★) -> Heavy Roadblocks (4-5★)
 */

import { WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';
import { CityCollider, VehicleId } from './types';
import { VEHICLE_SPECS } from './vehicleData';

export interface PoliceTierConfig {
  stars: number;
  agencyLabel: string;
  maxCruisers: number;
  cruiserMaxSpeedMs: number;
  sightRange: number;
  footRange: number;
  searchRadius: number;
  dispatchDelaySec: number;
  allowPit: boolean;
  footTactics: 'warn' | 'sidearm' | 'tactical';
  evadeSeconds: number;
}

export interface PoliceStationNode {
  id: string;
  name: string;
  x: number;
  z: number;
}

export const KARACHI_POLICE_STATIONS: PoliceStationNode[] = [
  { id: 'thana_preedy', name: 'Preedy Police Station (Saddar)', ...wgs84ToLocal(24.8602, 67.0268, WORLD_GEO_SCALE) },
  { id: 'thana_clifton', name: 'Clifton Thana', ...wgs84ToLocal(24.8240, 67.0345, WORLD_GEO_SCALE) },
  { id: 'thana_tipu', name: 'Shahrah-e-Faisal Thana', ...wgs84ToLocal(24.8635, 67.0685, WORLD_GEO_SCALE) },
  { id: 'thana_gulshan', name: 'Aziz Bhatti / Gulshan Thana', ...wgs84ToLocal(24.9135, 67.0940, WORLD_GEO_SCALE) },
  { id: 'thana_nazimabad', name: 'North Nazimabad / Hyderi Thana', ...wgs84ToLocal(24.9345, 67.0430, WORLD_GEO_SCALE) },
  { id: 'thana_lyari', name: 'Baghdadi / Lyari Thana', ...wgs84ToLocal(24.8725, 67.0010, WORLD_GEO_SCALE) },
  { id: 'thana_korangi', name: 'Korangi Industrial Thana', ...wgs84ToLocal(24.8355, 67.1180, WORLD_GEO_SCALE) },
];

export function getNearestPoliceStation(x: number, z: number): { station: PoliceStationNode; distance: number } {
  let best = KARACHI_POLICE_STATIONS[0];
  let bestD = Infinity;
  for (const s of KARACHI_POLICE_STATIONS) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return { station: best, distance: bestD };
}

export function getPoliceTierConfig(stars: number): PoliceTierConfig {
  const s = Math.max(0, Math.min(5, Math.floor(stars)));
  switch (s) {
    case 1:
      return {
        stars: 1,
        agencyLabel: 'Sindh Police Beat Patrol',
        maxCruisers: 2,
        cruiserMaxSpeedMs: 24.5,
        sightRange: 76,
        footRange: 52,
        searchRadius: 62,
        dispatchDelaySec: 1.8,
        allowPit: false,
        footTactics: 'warn',
        evadeSeconds: 13,
      };
    case 2:
      return {
        stars: 2,
        agencyLabel: 'Madadgar 15 Mobile Units',
        maxCruisers: 3,
        cruiserMaxSpeedMs: 28.5,
        sightRange: 90,
        footRange: 64,
        searchRadius: 76,
        dispatchDelaySec: 1.2,
        allowPit: true,
        footTactics: 'sidearm',
        evadeSeconds: 17,
      };
    case 3:
      return {
        stars: 3,
        agencyLabel: 'Highway Interceptors & Eagle Squad',
        maxCruisers: 4,
        cruiserMaxSpeedMs: 33.0,
        sightRange: 104,
        footRange: 74,
        searchRadius: 92,
        dispatchDelaySec: 0.85,
        allowPit: true,
        footTactics: 'sidearm',
        evadeSeconds: 21,
      };
    case 4:
      return {
        stars: 4,
        agencyLabel: 'Tactical Unit & Arterial Roadblocks',
        maxCruisers: 5,
        cruiserMaxSpeedMs: 36.5,
        sightRange: 116,
        footRange: 84,
        searchRadius: 108,
        dispatchDelaySec: 0.6,
        allowPit: true,
        footTactics: 'tactical',
        evadeSeconds: 25,
      };
    case 5:
      return {
        stars: 5,
        agencyLabel: 'Citywide Lockdown & Special Response',
        maxCruisers: 6,
        cruiserMaxSpeedMs: 39.5,
        sightRange: 128,
        footRange: 94,
        searchRadius: 124,
        dispatchDelaySec: 0.4,
        allowPit: true,
        footTactics: 'tactical',
        evadeSeconds: 29,
      };
    default:
      return {
        stars: 0,
        agencyLabel: 'Clear',
        maxCruisers: 0,
        cruiserMaxSpeedMs: 0,
        sightRange: 0,
        footRange: 0,
        searchRadius: 0,
        dispatchDelaySec: 0,
        allowPit: false,
        footTactics: 'warn',
        evadeSeconds: 0,
      };
  }
}

export function describeVehicleColor(hex: string): string {
  const clean = hex.replace('#', '').toLowerCase();
  if (clean.length !== 6) return 'Dark';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (r > 210 && g > 210 && b > 200) return 'White';
  if (r < 65 && g < 65 && b < 72) return 'Black';
  if (Math.abs(r - g) < 22 && Math.abs(g - b) < 22) return r > 155 ? 'Silver' : 'Charcoal';
  if (r > 180 && g > 130 && b < 75) return 'Yellow';
  if (r > 135 && g < 90 && b < 90) return 'Red';
  if (b > r + 25 && b > g + 15) return 'Blue';
  if (g > r + 20 && g > b + 15) return 'Green';
  return 'Tan';
}

export function describeVehicleApb(type: VehicleId, hexColor: string): string {
  const spec = VEHICLE_SPECS[type];
  return `${describeVehicleColor(hexColor)} ${spec.name}`;
}

/**
 * Segment vs oriented/axis-aligned box slab test on XZ.
 */
function segmentIntersectsBox(
  ax: number,
  az: number,
  dx: number,
  dz: number,
  cx: number,
  cz: number,
  hw: number,
  hd: number,
  rotY: number
): boolean {
  let ox = ax - cx;
  let oz = az - cz;
  let dirX = dx;
  let dirZ = dz;
  if (rotY !== 0) {
    const cosR = Math.cos(-rotY);
    const sinR = Math.sin(-rotY);
    const nox = ox * cosR + oz * sinR;
    const noz = -ox * sinR + oz * cosR;
    const ndx = dirX * cosR + dirZ * sinR;
    const ndz = -dirX * sinR + dirZ * cosR;
    ox = nox;
    oz = noz;
    dirX = ndx;
    dirZ = ndz;
  }

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dirX) < 1e-6) {
    if (ox < -hw || ox > hw) return false;
  } else {
    const inv = 1 / dirX;
    let t1 = (-hw - ox) * inv;
    let t2 = (hw - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dirZ) < 1e-6) {
    if (oz < -hd || oz > hd) return false;
  } else {
    const inv = 1 / dirZ;
    let t1 = (-hd - oz) * inv;
    let t2 = (hd - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax && tMax >= 0 && tMin <= 1;
}

/**
 * True when an unobstructed line-of-sight exists between A(ax, az) and B(bx, bz)
 * against solid buildings/monuments taller than minHeight (default 2.1m).
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  colliders: CityCollider[],
  minHeight = 2.1
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const segLenSq = dx * dx + dz * dz;
  if (segLenSq < 1e-4) return true;

  const segMinX = Math.min(ax, bx);
  const segMaxX = Math.max(ax, bx);
  const segMinZ = Math.min(az, bz);
  const segMaxZ = Math.max(az, bz);

  for (const c of colliders) {
    if (!c.isSolid || c.tag === 'ocean') continue;
    if (typeof c.height === 'number' && c.height < minHeight) continue;
    // Skip tiny poles & traffic signals from blocking whole-street sightlines
    if (c.tag === 'traffic_signal' || c.tag === 'streetlight') continue;
    if (c.maxX < segMinX || c.minX > segMaxX || c.maxZ < segMinZ || c.minZ > segMaxZ) continue;

    if (typeof c.radius === 'number' && c.radius > 0 && typeof c.cx === 'number' && typeof c.cz === 'number') {
      const fx = ax - c.cx;
      const fz = az - c.cz;
      const t = Math.max(0, Math.min(1, -(fx * dx + fz * dz) / segLenSq));
      const px = ax + dx * t - c.cx;
      const pz = az + dz * t - c.cz;
      if (px * px + pz * pz < c.radius * c.radius) return false;
      continue;
    }

    if (
      typeof c.cx === 'number' &&
      typeof c.cz === 'number' &&
      typeof c.halfW === 'number' &&
      typeof c.halfD === 'number' &&
      c.rotationY
    ) {
      if (segmentIntersectsBox(ax, az, dx, dz, c.cx, c.cz, c.halfW, c.halfD, c.rotationY)) {
        return false;
      }
      continue;
    }

    const cx = (c.minX + c.maxX) * 0.5;
    const cz = (c.minZ + c.maxZ) * 0.5;
    const hw = (c.maxX - c.minX) * 0.5;
    const hd = (c.maxZ - c.minZ) * 0.5;
    if (hw > 0.45 && hd > 0.45 && segmentIntersectsBox(ax, az, dx, dz, cx, cz, hw, hd, 0)) {
      return false;
    }
  }

  return true;
}

export interface SpotCheckParams {
  observerX: number;
  observerZ: number;
  observerHeading: number;
  playerX: number;
  playerZ: number;
  baseRange: number;
  /** Narrower vision cone (e.g. searching cruisers) vs wide alert awareness */
  coneCosThreshold: number;
  /** True when player ditched the flagged getaway car and hasn't been re-identified */
  suspectUnknown: boolean;
  /** True if player recently fired a gun or drives >22 m/s, enlarging noise/suspicion radius */
  playerMakingCommotion: boolean;
  colliders: CityCollider[];
}

export function canObserverSpotPlayer(params: SpotCheckParams): boolean {
  const dx = params.playerX - params.observerX;
  const dz = params.playerZ - params.observerZ;
  const dist = Math.hypot(dx, dz);

  // Shedding hot vehicle / incognito sharply compresses police visual recognition radius
  const rangeMult = params.suspectUnknown ? (params.playerMakingCommotion ? 0.68 : 0.44) : 1.0;
  const effectiveRange = params.baseRange * rangeMult;
  if (dist > effectiveRange) return false;

  // Immediate close-quarters bump/proximity (audio + headlights) inside 13m (or 8m if concealed)
  const closeRadius = params.suspectUnknown ? 8.5 : 14.0;
  if (dist > closeRadius) {
    const fwdX = Math.sin(params.observerHeading);
    const fwdZ = Math.cos(params.observerHeading);
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
    const neededCos = params.suspectUnknown ? Math.max(params.coneCosThreshold, 0.58) : params.coneCosThreshold;
    if (dot < neededCos) return false;
  }

  return hasLineOfSight(params.observerX, params.observerZ, params.playerX, params.playerZ, params.colliders);
}

export interface PoliceRadioCall {
  id: string;
  speaker: string;
  urdu: string;
  english: string;
  tone: 'gold' | 'info' | 'warn';
}

export const KARACHI_POLICE_RADIO_CALLS: Record<string, PoliceRadioCall> = {
  dispatch_spotted: {
    id: 'dispatch_spotted',
    speaker: '15 Madadgar Control',
    urdu: 'تمام یونٹس متوجہ ہوں، مشتبہ ملزم کی نشاندہی ہو گئی!',
    english: 'All units, visual confirmed on suspect! Mobilize interceptors.',
    tone: 'warn',
  },
  pit_spin: {
    id: 'pit_spin',
    speaker: 'Eagle Squad Interceptor',
    urdu: 'پی آئی ٹی پینتھرا شروع کر رہے ہیں، سائیڈ پر دباؤ ڈالو!',
    english: 'Executing tactical PIT push on suspect rear quarter!',
    tone: 'gold',
  },
  box_front: {
    id: 'box_front',
    speaker: 'Highway Patrol Lead',
    urdu: 'آگے سے راستہ کاٹ رہے ہیں، گاڑی بکس کرو!',
    english: 'Overtaking to box suspect from the front! Intersecting lane.',
    tone: 'gold',
  },
  officers_dismount: {
    id: 'officers_dismount',
    speaker: 'Sindh Police Officer',
    urdu: 'سندھ پولیس! گاڑی سے باہر نکلو اور ہاتھ اوپر کرو!',
    english: 'Sindh Police! Step out of the vehicle with hands up!',
    tone: 'warn',
  },
  roadblock_active: {
    id: 'roadblock_active',
    speaker: 'Tactical Unit 4',
    urdu: 'شاہراہ پر روڈ بلاک اور ناکہ بندی قائم کر دی گئی ہے!',
    english: 'Roadblock and tire spikestrip deployed on the avenue!',
    tone: 'warn',
  },
  lost_visual: {
    id: 'lost_visual',
    speaker: '15 Radio Dispatch',
    urdu: 'مشتبہ شخص عمارتوں کے پیچھے چھپ گیا ہے، گھیراؤ جاری رکھیں۔',
    english: 'Suspect broke line of sight. Holding perimeter sweep.',
    tone: 'info',
  },
};

export function shouldOfficersDismount(
  distToPlayer: number,
  playerSpeed: number,
  inVehicle: boolean,
  copSpeed: number,
  copDisabled: boolean
): boolean {
  if (copDisabled) return true;
  if (!inVehicle && distToPlayer < 24) return true;
  if (inVehicle && distToPlayer < 19 && Math.abs(playerSpeed) < 4.2 && Math.abs(copSpeed) < 6.0) return true;
  return false;
}

export interface TacticalTargetResult {
  tx: number;
  tz: number;
  mode: 'intercept' | 'pit_left' | 'pit_right' | 'flank' | 'search' | 'box_lead';
  speedScale: number;
  shouldBrake?: boolean;
}

/**
 * Computes GTA 6 tactical cruiser destination:
 *   - Spotted: unit 0 attempts frontal box intercept; units 1 & 2 execute PIT rear-quarter spin maneuvers; others flank and pinch escape lanes
 *   - Searching (LoS broken): sweeps grid sectors around Last Known Position inside searchRadius
 */
export function computePolicePursuitTarget(params: {
  unitIndex: number;
  copX: number;
  copZ: number;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  playerSpeed: number;
  inVehicle: boolean;
  lastKnownX: number;
  lastKnownZ: number;
  searchRadius: number;
  spotted: boolean;
  allowPit: boolean;
  elapsed: number;
}): TacticalTargetResult {
  const {
    unitIndex,
    copX,
    copZ,
    playerX,
    playerZ,
    playerHeading,
    playerSpeed,
    inVehicle,
    lastKnownX,
    lastKnownZ,
    searchRadius,
    spotted,
    allowPit,
    elapsed,
  } = params;

  if (!spotted) {
    // Systematic grid sweep around Last Known Position (never locks onto player GPS while hidden)
    const sectorCount = 6;
    const baseAngle = ((unitIndex % sectorCount) / sectorCount) * Math.PI * 2;
    const sweepAngle = baseAngle + elapsed * (unitIndex % 2 === 0 ? 0.28 : -0.24);
    const sweepDist = Math.max(18, searchRadius * (0.38 + 0.36 * Math.sin(elapsed * 0.45 + unitIndex * 1.7)));
    return {
      tx: lastKnownX + Math.sin(sweepAngle) * sweepDist,
      tz: lastKnownZ + Math.cos(sweepAngle) * sweepDist,
      mode: 'search',
      speedScale: 0.62,
    };
  }

  const dist = Math.hypot(playerX - copX, playerZ - copZ);
  const fwdX = Math.sin(playerHeading);
  const fwdZ = Math.cos(playerHeading);
  const leftX = Math.cos(playerHeading);
  const leftZ = -Math.sin(playerHeading);

  // Frontal Boxing Interceptor (Unit 0): accelerates ahead, pulls in front, and brakes to box suspect
  if (unitIndex === 0 && inVehicle && Math.abs(playerSpeed) > 4.0 && dist < 38) {
    const isAhead = (copX - playerX) * fwdX + (copZ - playerZ) * fwdZ > 3.0;
    if (isAhead) {
      // Cruising in front: slow down to force suspect to halt or crash
      return {
        tx: playerX + fwdX * 9.0,
        tz: playerZ + fwdZ * 9.0,
        mode: 'box_lead',
        speedScale: 0.88,
        shouldBrake: true,
      };
    }
    // Pulling ahead to cut the player off
    return {
      tx: playerX + fwdX * 18.0,
      tz: playerZ + fwdZ * 18.0,
      mode: 'box_lead',
      speedScale: 1.08,
    };
  }

  // PIT Maneuver (2★+): units 1 & 2 close within 28m and target player's rear quarter panel to spin them out
  if (allowPit && inVehicle && Math.abs(playerSpeed) > 8.5 && dist < 28 && (unitIndex % 3 === 1 || unitIndex % 3 === 2)) {
    const side = unitIndex % 3 === 1 ? 1 : -1;
    return {
      tx: playerX - fwdX * 1.8 + leftX * (1.75 * side),
      tz: playerZ - fwdZ * 1.8 + leftZ * (1.75 * side),
      mode: side > 0 ? 'pit_left' : 'pit_right',
      speedScale: 1.05,
    };
  }

  // Flanking cutoff unit: blocks side streets / pinches player turn radius
  if (unitIndex >= 2 && dist > 18) {
    const flankSide = unitIndex % 2 === 0 ? 1 : -1;
    const lead = Math.min(26, Math.abs(playerSpeed) * 0.95 + 8);
    return {
      tx: playerX + fwdX * lead + leftX * (11 * flankSide),
      tz: playerZ + fwdZ * lead + leftZ * (11 * flankSide),
      mode: 'flank',
      speedScale: 1.0,
    };
  }

  // Primary pursuit / intercept lead prediction
  const leadTime = Math.min(0.95, dist / 42);
  return {
    tx: playerX + fwdX * playerSpeed * leadTime,
    tz: playerZ + fwdZ * playerSpeed * leadTime,
    mode: 'intercept',
    speedScale: 1.0,
  };
}
