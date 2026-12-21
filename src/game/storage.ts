import { SaveData } from './types';

const STORAGE_KEY = 'gta_karachi_save_v1';

export const DEFAULT_SAVE: SaveData = {
  money: 3500,
  unlockedVehicles: ['mehran', 'qingqi'],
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

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles], completedMissions: [], bestTimes: {}, pickupsCollected: [], vehicleColors: {}, stuntJumpsDone: [], speedTrapRecords: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      money: typeof parsed.money === 'number' && Number.isFinite(parsed.money) ? parsed.money : DEFAULT_SAVE.money,
      unlockedVehicles: Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
        ? Array.from(new Set(['mehran', 'qingqi', ...parsed.unlockedVehicles]))
        : [...DEFAULT_SAVE.unlockedVehicles],
      selectedVehicle: parsed.selectedVehicle ?? DEFAULT_SAVE.selectedVehicle,
      vehicleColors: parsed.vehicleColors && typeof parsed.vehicleColors === 'object' ? parsed.vehicleColors : {},
      completedMissions: Array.isArray(parsed.completedMissions) ? parsed.completedMissions : [],
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      pickupsCollected: Array.isArray(parsed.pickupsCollected) ? parsed.pickupsCollected : [],
      muted: Boolean(parsed.muted),
      autoCycle: typeof parsed.autoCycle === 'boolean' ? parsed.autoCycle : true,
      timePreset: parsed.timePreset ?? 'golden',
      weather: parsed.weather ?? 'clear',
      graphicsQuality:
        parsed.graphicsQuality === 'low' || parsed.graphicsQuality === 'medium' || parsed.graphicsQuality === 'ultra'
          ? parsed.graphicsQuality
          : DEFAULT_SAVE.graphicsQuality,
      mobileSteerMode: parsed.mobileSteerMode === 'joystick' ? 'joystick' : 'buttons',
      mouseSensitivity:
        typeof parsed.mouseSensitivity === 'number' && Number.isFinite(parsed.mouseSensitivity)
          ? Math.max(0.4, Math.min(2.2, parsed.mouseSensitivity))
          : DEFAULT_SAVE.mouseSensitivity,
      invertMouseY: Boolean(parsed.invertMouseY),
      stuntJumpsDone: Array.isArray(parsed.stuntJumpsDone) ? parsed.stuntJumpsDone : [],
      speedTrapRecords: parsed.speedTrapRecords && typeof parsed.speedTrapRecords === 'object' ? parsed.speedTrapRecords : {},
      highestWantedSurvived: typeof parsed.highestWantedSurvived === 'number' ? parsed.highestWantedSurvived : 0,
      faresCompleted: typeof parsed.faresCompleted === 'number' ? parsed.faresCompleted : 0,
      radioStation:
        parsed.radioStation === 'off' ||
        parsed.radioStation === 'synthwave' ||
        parsed.radioStation === 'qawwali' ||
        parsed.radioStation === 'retro_fm' ||
        parsed.radioStation === 'lofi'
          ? parsed.radioStation
          : 'synthwave',
    };
  } catch {
    return { ...DEFAULT_SAVE, unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles], completedMissions: [], bestTimes: {}, pickupsCollected: [], vehicleColors: {}, stuntJumpsDone: [], speedTrapRecords: {} };
  }
}

export function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in sandboxed contexts
  }
}

export function clearSave(): SaveData {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return { ...DEFAULT_SAVE, unlockedVehicles: [...DEFAULT_SAVE.unlockedVehicles], completedMissions: [], bestTimes: {}, pickupsCollected: [], vehicleColors: {}, stuntJumpsDone: [], speedTrapRecords: {} };
}
