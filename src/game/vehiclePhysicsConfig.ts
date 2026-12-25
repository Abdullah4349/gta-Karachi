import { VehicleId } from './types';

export type DriveType = 'fwd' | 'rwd' | 'awd';

export interface WheelMount {
  id: 'FL' | 'FR' | 'RL' | 'RR' | 'F' | 'R';
  x: number; // local X (+right / -left relative to chassis)
  y: number; // local Y connection point
  z: number; // local Z (+forward)
  isFront: boolean;
  isDriven: boolean;
  isSteered: boolean;
  radius: number;
  restLength: number;
}

export interface VehiclePhysicsProfile {
  id: VehicleId;
  massKg: number;
  chassisHalfExtents: { x: number; y: number; z: number };
  chassisOffsetY: number;
  centerOfMassY: number; // lower = more stable; higher = more body roll/rollover (e.g. Qingqi & Bus)
  driveType: DriveType;
  diffLock: number; // 0 = open diff, 1 = tight LSD
  enginePeakTorqueNm: number;
  enginePeakForce: number; // calibrated force scale for Rapier raycast vehicle
  redlineRpm: number;
  idleRpm: number;
  gearRatios: number[]; // forward gears
  finalDrive: number;
  reverseRatio: number;
  engineBrakeStrength: number;
  maxBrakeForce: number;
  handbrakeForce: number;
  hasAbs: boolean;
  hasTractionControl: boolean;
  maxSteerAngleRad: number;
  ackermannFactor: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionTravel: number;
  frictionSlip: number;
  sideFrictionStiffness: number;
  rollInfluence: number;
  maxSpeedMs: number;
  angularDamping: number;
  linearDamping: number;
  wheelBase: number;
  trackWidth: number;
  bikeLeanMaxRad: number; // >0 for motorcycles
  wheels: WheelMount[];
}

function make4Wheels(
  trackHalf: number,
  frontZ: number,
  rearZ: number,
  y: number,
  radius: number,
  restLength: number,
  drive: DriveType
): WheelMount[] {
  return [
    { id: 'FL', x: -trackHalf, y, z: frontZ, isFront: true, isDriven: drive !== 'rwd', isSteered: true, radius, restLength },
    { id: 'FR', x: trackHalf, y, z: frontZ, isFront: true, isDriven: drive !== 'rwd', isSteered: true, radius, restLength },
    { id: 'RL', x: -trackHalf, y, z: rearZ, isFront: false, isDriven: drive !== 'fwd', isSteered: false, radius, restLength },
    { id: 'RR', x: trackHalf, y, z: rearZ, isFront: false, isDriven: drive !== 'fwd', isSteered: false, radius, restLength },
  ];
}

export const VEHICLE_PHYSICS_PROFILES: Record<VehicleId, VehiclePhysicsProfile> = {
  // Phase 1 Hero Upgrade: Suzuki Mehran — light 680 kg FWD hatchback, soft bouncy budget suspension, lively lift-off yaw
  mehran: {
    id: 'mehran',
    massKg: 680,
    chassisHalfExtents: { x: 0.72, y: 0.44, z: 1.62 },
    chassisOffsetY: 0.62,
    centerOfMassY: -0.22,
    driveType: 'fwd',
    diffLock: 0.22,
    enginePeakTorqueNm: 76,
    enginePeakForce: 4550,
    redlineRpm: 6200,
    idleRpm: 880,
    gearRatios: [3.65, 2.04, 1.35, 0.94],
    finalDrive: 4.5,
    reverseRatio: 3.4,
    engineBrakeStrength: 0.48,
    maxBrakeForce: 54,
    handbrakeForce: 68,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.62,
    ackermannFactor: 0.34,
    suspensionStiffness: 34,
    suspensionCompression: 4.4,
    suspensionRelaxation: 3.6,
    maxSuspensionTravel: 0.34,
    frictionSlip: 2.35,
    sideFrictionStiffness: 1.55,
    rollInfluence: 0.1,
    maxSpeedMs: 28,
    angularDamping: 0.48,
    linearDamping: 0.055,
    wheelBase: 2.2,
    trackWidth: 1.4,
    bikeLeanMaxRad: 0,
    wheels: make4Wheels(0.71, 1.12, -1.08, 0.46, 0.27, 0.32, 'fwd'),
  },

  // Suzuki Alto — nimble modern compact 650 kg kei hatchback with ABS & crisper steering
  alto: {
    id: 'alto',
    massKg: 655,
    chassisHalfExtents: { x: 0.74, y: 0.46, z: 1.65 },
    chassisOffsetY: 0.64,
    centerOfMassY: -0.25,
    driveType: 'fwd',
    diffLock: 0.25,
    enginePeakTorqueNm: 72,
    enginePeakForce: 4850,
    redlineRpm: 6500,
    idleRpm: 850,
    gearRatios: [3.72, 2.08, 1.38, 0.96, 0.76],
    finalDrive: 4.35,
    reverseRatio: 3.5,
    engineBrakeStrength: 0.5,
    maxBrakeForce: 58,
    handbrakeForce: 72,
    hasAbs: true,
    hasTractionControl: false,
    maxSteerAngleRad: 0.64,
    ackermannFactor: 0.36,
    suspensionStiffness: 38,
    suspensionCompression: 4.8,
    suspensionRelaxation: 3.9,
    maxSuspensionTravel: 0.32,
    frictionSlip: 2.5,
    sideFrictionStiffness: 1.65,
    rollInfluence: 0.09,
    maxSpeedMs: 31,
    angularDamping: 0.5,
    linearDamping: 0.05,
    wheelBase: 2.24,
    trackWidth: 1.42,
    bikeLeanMaxRad: 0,
    wheels: make4Wheels(0.72, 1.14, -1.1, 0.48, 0.29, 0.32, 'fwd'),
  },

  // Toyota Corolla — balanced 1280 kg family sedan, planted highway stability, predictable ABS+TC
  corolla: {
    id: 'corolla',
    massKg: 1280,
    chassisHalfExtents: { x: 0.86, y: 0.48, z: 2.18 },
    chassisOffsetY: 0.66,
    centerOfMassY: -0.28,
    driveType: 'fwd',
    diffLock: 0.32,
    enginePeakTorqueNm: 192,
    enginePeakForce: 9600,
    redlineRpm: 6600,
    idleRpm: 780,
    gearRatios: [3.68, 2.14, 1.44, 1.05, 0.82, 0.68],
    finalDrive: 4.18,
    reverseRatio: 3.35,
    engineBrakeStrength: 0.56,
    maxBrakeForce: 102,
    handbrakeForce: 126,
    hasAbs: true,
    hasTractionControl: true,
    maxSteerAngleRad: 0.54,
    ackermannFactor: 0.32,
    suspensionStiffness: 46,
    suspensionCompression: 5.8,
    suspensionRelaxation: 4.4,
    maxSuspensionTravel: 0.32,
    frictionSlip: 2.7,
    sideFrictionStiffness: 1.8,
    rollInfluence: 0.07,
    maxSpeedMs: 38,
    angularDamping: 0.54,
    linearDamping: 0.05,
    wheelBase: 2.82,
    trackWidth: 1.68,
    bikeLeanMaxRad: 0,
    wheels: make4Wheels(0.84, 1.41, -1.41, 0.52, 0.33, 0.33, 'fwd'),
  },

  // Honda Civic — sporty low-slung 1310 kg sedan, sharp turn-in, strong torque, high grip & driftable on handbrake
  civic: {
    id: 'civic',
    massKg: 1310,
    chassisHalfExtents: { x: 0.89, y: 0.44, z: 2.22 },
    chassisOffsetY: 0.62,
    centerOfMassY: -0.34,
    driveType: 'fwd',
    diffLock: 0.5,
    enginePeakTorqueNm: 245,
    enginePeakForce: 12200,
    redlineRpm: 7000,
    idleRpm: 800,
    gearRatios: [3.76, 2.22, 1.52, 1.14, 0.9, 0.72],
    finalDrive: 4.3,
    reverseRatio: 3.45,
    engineBrakeStrength: 0.62,
    maxBrakeForce: 122,
    handbrakeForce: 145,
    hasAbs: true,
    hasTractionControl: true,
    maxSteerAngleRad: 0.58,
    ackermannFactor: 0.38,
    suspensionStiffness: 54,
    suspensionCompression: 6.6,
    suspensionRelaxation: 5.0,
    maxSuspensionTravel: 0.27,
    frictionSlip: 2.95,
    sideFrictionStiffness: 2.0,
    rollInfluence: 0.05,
    maxSpeedMs: 44,
    angularDamping: 0.52,
    linearDamping: 0.045,
    wheelBase: 2.88,
    trackWidth: 1.72,
    bikeLeanMaxRad: 0,
    wheels: make4Wheels(0.86, 1.44, -1.44, 0.5, 0.33, 0.3, 'fwd'),
  },

  // Qingqi 3-Wheel Rickshaw — narrow front wheel, higher CoM, real stability limit on sharp high-speed turns
  qingqi: {
    id: 'qingqi',
    massKg: 420,
    chassisHalfExtents: { x: 0.62, y: 0.52, z: 1.28 },
    chassisOffsetY: 0.68,
    centerOfMassY: -0.14,
    driveType: 'rwd',
    diffLock: 0.28,
    enginePeakTorqueNm: 34,
    enginePeakForce: 3250,
    redlineRpm: 6800,
    idleRpm: 1100,
    gearRatios: [3.35, 1.95, 1.28, 0.94],
    finalDrive: 4.75,
    reverseRatio: 3.25,
    engineBrakeStrength: 0.44,
    maxBrakeForce: 38,
    handbrakeForce: 48,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.72,
    ackermannFactor: 0.1,
    suspensionStiffness: 29,
    suspensionCompression: 3.6,
    suspensionRelaxation: 2.8,
    maxSuspensionTravel: 0.3,
    frictionSlip: 2.05,
    sideFrictionStiffness: 1.38,
    rollInfluence: 0.2,
    maxSpeedMs: 21,
    angularDamping: 0.44,
    linearDamping: 0.065,
    wheelBase: 1.9,
    trackWidth: 1.28,
    bikeLeanMaxRad: 0,
    wheels: [
      { id: 'F', x: 0, y: 0.42, z: 1.0, isFront: true, isDriven: false, isSteered: true, radius: 0.24, restLength: 0.3 },
      { id: 'RL', x: -0.64, y: 0.42, z: -0.9, isFront: false, isDriven: true, isSteered: false, radius: 0.24, restLength: 0.3 },
      { id: 'RR', x: 0.64, y: 0.42, z: -0.9, isFront: false, isDriven: true, isSteered: false, radius: 0.24, restLength: 0.3 },
    ],
  },

  // W-11 Pakistani Mini Bus — heavy 5600 kg mass, slow heavy steering, long braking distance, big momentum
  bus: {
    id: 'bus',
    massKg: 5600,
    chassisHalfExtents: { x: 1.15, y: 1.08, z: 3.65 },
    chassisOffsetY: 1.38,
    centerOfMassY: -0.28,
    driveType: 'rwd',
    diffLock: 0.42,
    enginePeakTorqueNm: 610,
    enginePeakForce: 29500,
    redlineRpm: 3600,
    idleRpm: 620,
    gearRatios: [5.2, 3.05, 1.9, 1.26, 0.88],
    finalDrive: 4.55,
    reverseRatio: 4.5,
    engineBrakeStrength: 0.78,
    maxBrakeForce: 245,
    handbrakeForce: 310,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.5,
    ackermannFactor: 0.3,
    suspensionStiffness: 36,
    suspensionCompression: 5.8,
    suspensionRelaxation: 4.6,
    maxSuspensionTravel: 0.42,
    frictionSlip: 1.92,
    sideFrictionStiffness: 1.35,
    rollInfluence: 0.13,
    maxSpeedMs: 26,
    angularDamping: 0.62,
    linearDamping: 0.055,
    wheelBase: 4.7,
    trackWidth: 2.2,
    bikeLeanMaxRad: 0,
    wheels: make4Wheels(1.1, 2.42, -2.28, 0.78, 0.48, 0.42, 'rwd'),
  },

  // Honda CD 70 Motorcycle — featherweight 155 kg w/ rider, fast nimble weave & counter-steer lean
  cd70: {
    id: 'cd70',
    massKg: 155,
    chassisHalfExtents: { x: 0.34, y: 0.44, z: 0.92 },
    chassisOffsetY: 0.56,
    centerOfMassY: -0.4,
    driveType: 'rwd',
    diffLock: 0.0,
    enginePeakTorqueNm: 14,
    enginePeakForce: 1750,
    redlineRpm: 8800,
    idleRpm: 1250,
    gearRatios: [3.2, 1.9, 1.26, 0.95],
    finalDrive: 4.5,
    reverseRatio: 2.0,
    engineBrakeStrength: 0.52,
    maxBrakeForce: 22,
    handbrakeForce: 26,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.55,
    ackermannFactor: 0,
    suspensionStiffness: 40,
    suspensionCompression: 5.0,
    suspensionRelaxation: 3.8,
    maxSuspensionTravel: 0.28,
    frictionSlip: 2.8,
    sideFrictionStiffness: 1.9,
    rollInfluence: 0.015,
    maxSpeedMs: 30,
    angularDamping: 0.72,
    linearDamping: 0.06,
    wheelBase: 1.42,
    trackWidth: 0.25,
    bikeLeanMaxRad: 0.46,
    wheels: [
      { id: 'F', x: 0, y: 0.46, z: 0.72, isFront: true, isDriven: false, isSteered: true, radius: 0.31, restLength: 0.28 },
      { id: 'R', x: 0, y: 0.46, z: -0.7, isFront: false, isDriven: true, isSteered: false, radius: 0.31, restLength: 0.28 },
    ],
  },

  // Yamaha YBR 125 — sportier 185 kg street bike with crisp lean, strong midrange torque
  yamaha: {
    id: 'yamaha',
    massKg: 185,
    chassisHalfExtents: { x: 0.36, y: 0.46, z: 0.96 },
    chassisOffsetY: 0.58,
    centerOfMassY: -0.42,
    driveType: 'rwd',
    diffLock: 0.0,
    enginePeakTorqueNm: 22,
    enginePeakForce: 2350,
    redlineRpm: 9200,
    idleRpm: 1200,
    gearRatios: [3.3, 2.08, 1.45, 1.12, 0.89],
    finalDrive: 4.35,
    reverseRatio: 2.0,
    engineBrakeStrength: 0.56,
    maxBrakeForce: 28,
    handbrakeForce: 32,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.53,
    ackermannFactor: 0,
    suspensionStiffness: 46,
    suspensionCompression: 5.6,
    suspensionRelaxation: 4.2,
    maxSuspensionTravel: 0.27,
    frictionSlip: 3.05,
    sideFrictionStiffness: 2.05,
    rollInfluence: 0.015,
    maxSpeedMs: 36,
    angularDamping: 0.74,
    linearDamping: 0.055,
    wheelBase: 1.44,
    trackWidth: 0.25,
    bikeLeanMaxRad: 0.52,
    wheels: [
      { id: 'F', x: 0, y: 0.48, z: 0.72, isFront: true, isDriven: false, isSteered: true, radius: 0.33, restLength: 0.28 },
      { id: 'R', x: 0, y: 0.48, z: -0.7, isFront: false, isDriven: true, isSteered: false, radius: 0.33, restLength: 0.28 },
    ],
  },

  // Harbour Speedboat — driven by custom buoyancy & wake physics in engine.ts
  boat: {
    id: 'boat',
    massKg: 980,
    chassisHalfExtents: { x: 1.12, y: 0.52, z: 2.85 },
    chassisOffsetY: 0.48,
    centerOfMassY: -0.35,
    driveType: 'rwd',
    diffLock: 0,
    enginePeakTorqueNm: 320,
    enginePeakForce: 0,
    redlineRpm: 5800,
    idleRpm: 720,
    gearRatios: [1.85],
    finalDrive: 1.0,
    reverseRatio: 1.6,
    engineBrakeStrength: 0.75,
    maxBrakeForce: 40,
    handbrakeForce: 40,
    hasAbs: false,
    hasTractionControl: false,
    maxSteerAngleRad: 0.55,
    ackermannFactor: 0,
    suspensionStiffness: 0,
    suspensionCompression: 0,
    suspensionRelaxation: 0,
    maxSuspensionTravel: 0,
    frictionSlip: 1.0,
    sideFrictionStiffness: 1.0,
    rollInfluence: 0,
    maxSpeedMs: 30,
    angularDamping: 1.2,
    linearDamping: 0.45,
    wheelBase: 3.6,
    trackWidth: 1.9,
    bikeLeanMaxRad: 0,
    wheels: [],
  },
};

/**
 * Realistic bell-shaped engine torque curve (0.45 .. 1.0 .. 0.62)
 */
export function sampleTorqueCurve(rpmRatio: number): number {
  const r = Math.max(0, Math.min(1.1, rpmRatio));
  // Peaks around 0.65 redline, falls smoothly past peak
  const peak = 0.64;
  if (r <= peak) {
    const t = r / peak;
    return 0.48 + 0.52 * (1 - Math.pow(1 - t, 2));
  }
  const t = Math.min(1, (r - peak) / (1.1 - peak));
  return 1.0 - 0.38 * t * t;
}
