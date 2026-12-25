import { sanitizeScalabilitySettings } from './graphicsConfig';
import { SaveData, TimePreset, VehicleId, WeatherMode } from './types';

export const SAVE_VERSION = 2;
const STORAGE_KEY = 'gta_karachi_save_v1';

const VALID_VEHICLES: ReadonlySet<string> = new Set<VehicleId>([
  'mehran',
  'alto',
  'corolla',
  'civic',
  'qingqi',
  'bus',
  'cd70',
  'yamaha',
  'boat',
]);

const VALID_TIME_PRESETS: ReadonlySet<string> = new Set<TimePreset>([
  'morning',
  'noon',
  'golden',
  'night',
]);

const VALID_WEATHER: ReadonlySet<string> = new Set<WeatherMode>(['clear', 'haze', 'rain']);

export const DEFAULT_SAVE: SaveData = {
  version: SAVE_VERSION,
  money: 3500,
  unlockedVehicles: ['mehran', 'qingqi', 'boat'],
  selectedVehicle: 'mehran',
  vehicleColors: {},
  completedMissions: [],
  bestTimes: {},
  pickupsCollected: [],
  muted: false,
  autoCycle: true,
  timePreset: 'golden',
  weather: 'clear',
  graphicsQuality: 'medium',
  mobileSteerMode: 'buttons',
  mouseSensitivity: 1.0,
  invertMouseY: false,
  stuntJumpsDone: [],
  speedTrapRecords: {},
  highestWantedSurvived: 0,
  faresCompleted: 0,
  radioStation: 'synthwave',
};

function freshDefaultSave(): SaveData {
  return {
    ...DEFAULT_SAVE,
    unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles],
    completedMissions: [],
    bestTimes: {},
    pickupsCollected: [],
    vehicleColors: {},
    stuntJumpsDone: [],
    speedTrapRecords: {},
  };
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0)));
}

function sanitizeNumberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeColorRecord(value: unknown): Partial<Record<VehicleId, string>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Partial<Record<VehicleId, string>> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (VALID_VEHICLES.has(k) && typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) {
      out[k as VehicleId] = v;
    }
  }
  return out;
}

/**
 * Pure, testable migration from legacy v1 (unversioned) or newer save payloads.
 * Preserves all valid player progress, never silently wipes existing fields.
 */
export function migrateSave(rawInput: unknown): SaveData {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return freshDefaultSave();
  }
  const parsed = rawInput as Record<string, unknown>;

  const rawVehicles = Array.isArray(parsed.unlockedVehicles)
    ? parsed.unlockedVehicles.filter((v): v is VehicleId => typeof v === 'string' && VALID_VEHICLES.has(v))
    : [];
  const unlockedVehicles = Array.from(new Set<VehicleId>(['mehran', 'qingqi', 'boat', ...rawVehicles]));

  const rawSelected = typeof parsed.selectedVehicle === 'string' ? parsed.selectedVehicle : '';
  const selectedVehicle: VehicleId = VALID_VEHICLES.has(rawSelected)
    ? (rawSelected as VehicleId)
    : unlockedVehicles[0];

  const rawTime = typeof parsed.timePreset === 'string' ? parsed.timePreset : '';
  const timePreset: TimePreset = VALID_TIME_PRESETS.has(rawTime)
    ? (rawTime as TimePreset)
    : DEFAULT_SAVE.timePreset;

  const rawWeather = typeof parsed.weather === 'string' ? parsed.weather : '';
  const weather: WeatherMode = VALID_WEATHER.has(rawWeather)
    ? (rawWeather as WeatherMode)
    : DEFAULT_SAVE.weather;

  const money =
    typeof parsed.money === 'number' && Number.isFinite(parsed.money) && parsed.money >= 0
      ? Math.floor(parsed.money)
      : DEFAULT_SAVE.money;

  const highestWantedSurvived =
    typeof parsed.highestWantedSurvived === 'number' && Number.isFinite(parsed.highestWantedSurvived)
      ? Math.max(0, Math.min(5, Math.floor(parsed.highestWantedSurvived)))
      : 0;

  const faresCompleted =
    typeof parsed.faresCompleted === 'number' && Number.isFinite(parsed.faresCompleted)
      ? Math.max(0, Math.floor(parsed.faresCompleted))
      : 0;

  return {
    version: SAVE_VERSION,
    money,
    unlockedVehicles,
    selectedVehicle,
    vehicleColors: sanitizeColorRecord(parsed.vehicleColors),
    completedMissions: sanitizeStringArray(parsed.completedMissions),
    bestTimes: sanitizeNumberRecord(parsed.bestTimes),
    pickupsCollected: sanitizeStringArray(parsed.pickupsCollected),
    muted: Boolean(parsed.muted),
    autoCycle: typeof parsed.autoCycle === 'boolean' ? parsed.autoCycle : true,
    timePreset,
    weather,
    graphicsQuality:
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high' ||
      parsed.graphicsQuality === 'ultra'
        ? parsed.graphicsQuality
        : DEFAULT_SAVE.graphicsQuality,
    graphicsSettings: sanitizeScalabilitySettings(
      parsed.graphicsSettings,
      parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high' ||
        parsed.graphicsQuality === 'ultra'
        ? parsed.graphicsQuality
        : DEFAULT_SAVE.graphicsQuality
    ),
    mobileSteerMode: parsed.mobileSteerMode === 'joystick' ? 'joystick' : 'buttons',
    mouseSensitivity:
      typeof parsed.mouseSensitivity === 'number' && Number.isFinite(parsed.mouseSensitivity)
        ? Math.max(0.4, Math.min(2.2, parsed.mouseSensitivity))
        : DEFAULT_SAVE.mouseSensitivity,
    invertMouseY: Boolean(parsed.invertMouseY),
    stuntJumpsDone: sanitizeStringArray(parsed.stuntJumpsDone),
    speedTrapRecords: sanitizeNumberRecord(parsed.speedTrapRecords),
    highestWantedSurvived,
    faresCompleted,
    radioStation:
      parsed.radioStation === 'off' ||
      parsed.radioStation === 'synthwave' ||
      parsed.radioStation === 'qawwali' ||
      parsed.radioStation === 'retro_fm' ||
      parsed.radioStation === 'lofi'
        ? parsed.radioStation
        : 'synthwave',
  };
}

export function loadSave(): SaveData {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return freshDefaultSave();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshDefaultSave();
    const parsed: unknown = JSON.parse(raw);
    return migrateSave(parsed);
  } catch {
    return freshDefaultSave();
  }
}

export function persistSave(data: SaveData): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: SaveData = { ...data, version: SAVE_VERSION };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private-browsing errors in sandboxed contexts
  }
}

export function clearSave(): SaveData {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  return freshDefaultSave();
}
