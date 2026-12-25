import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Lock, MapPin, Package, RotateCcw, Save, X } from 'lucide-react';
import { DISTRICT_ORDER, DISTRICTS } from '../game/cityConfig';
import { getPresetScalability } from '../game/graphicsConfig';
import { MISSIONS } from '../game/missions';
import {
  AssetStatusSnapshot,
  DistrictId,
  GraphicsQuality,
  GraphicsScalabilitySettings,
  MissionCategory,
  MobileSteerMode,
  SaveData,
  TimePreset,
  VehicleId,
  WeatherMode,
} from '../game/types';
import { VEHICLE_ORDER, VEHICLE_SPECS } from '../game/vehicleData';

const MODAL_BG = { backgroundColor: 'rgba(13, 18, 24, 0.96)' };

interface GarageModalProps {
  save: SaveData;
  onSelectOrBuy: (id: VehicleId, color?: string) => boolean;
  onPaint: (id: VehicleId, color: string) => void;
  onClose: () => void;
}

export function GarageModal({ save, onSelectOrBuy, onPaint, onClose }: GarageModalProps) {
  const [selectedId, setSelectedId] = useState<VehicleId>(save.selectedVehicle);
  const spec = VEHICLE_SPECS[selectedId];
  const unlocked = save.unlockedVehicles.includes(selectedId);
  const chosenColor = save.vehicleColors[selectedId] ?? spec.defaultColor;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">Karachi Garage</h2>
            <p className="text-xs text-[#cbbda4]">
              Balance: <span className="font-mono tabular-nums text-[#22c55e] font-bold">Rs. {save.money.toLocaleString()}</span> · {save.unlockedVehicles.length}/8 unlocked
            </p>
          </div>
          <button onClick={onClose} aria-label="Close Garage" className="p-2 text-[#cbbda4] hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto gk-scroll">
          {/* Vehicle list */}
          <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-white/10 p-3 flex flex-col gap-1.5">
            {VEHICLE_ORDER.map((vid) => {
              const v = VEHICLE_SPECS[vid];
              const isOwned = save.unlockedVehicles.includes(vid);
              const isSel = vid === selectedId;
              return (
                <button
                  key={vid}
                  onClick={() => setSelectedId(vid)}
                  className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer flex items-center justify-between ${
                    isSel
                      ? 'bg-[#f5a623]/15 border-[#f5a623]/60 text-[#fff8eb]'
                      : 'bg-white/[0.02] border-transparent text-[#d9cfb8] hover:bg-white/[0.06]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{v.name}</div>
                    <div className="text-[11px] text-[#afa38d]">{v.urdu} · {v.category}</div>
                  </div>
                  <div className="text-xs font-mono tabular-nums">
                    {isOwned ? (
                      <span className="text-[#22c55e] inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Owned</span>
                    ) : (
                      <span className="text-[#f5b31a] inline-flex items-center gap-1"><Lock className="w-3 h-3" /> {v.price.toLocaleString()}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail panel */}
          <div className="md:col-span-7 p-5 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-3xl font-bold text-[#f7f2e8]">{spec.name}</h3>
                <span className="text-sm text-[#f5b31a]">{spec.urdu}</span>
              </div>
              <p className="mt-2 text-sm text-[#d4cbb9] leading-relaxed">{spec.description}</p>

              {/* Spec bars */}
              <div className="mt-5 space-y-3 text-xs">
                {[
                  { label: 'Top Speed', val: Math.round((spec.maxSpeed / 38) * 100), text: `${Math.round(spec.maxSpeed * 3.6)} km/h` },
                  { label: 'Acceleration', val: Math.round((spec.acceleration / 25) * 100), text: `${spec.acceleration}` },
                  { label: 'Handling', val: Math.round((spec.turnRate / 3.3) * 100), text: `${spec.turnRate.toFixed(1)}` },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="flex justify-between text-[#cbbda4] mb-1">
                      <span>{bar.label}</span>
                      <span className="font-mono tabular-nums text-[#f7f2e8]">{bar.text}</span>
                    </div>
                    <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#f5a623]" style={{ width: `${Math.min(100, bar.val)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Paint swatches */}
              <div className="mt-5">
                <div className="text-xs text-[#cbbda4] mb-2">Paint Finish</div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {spec.colors.map((c) => (
                    <button
                      key={c}
                      onClick={() => onPaint(selectedId, c)}
                      aria-label={`Paint ${c}`}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                        chosenColor.toLowerCase() === c.toLowerCase() ? 'border-[#f5b31a] scale-110' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
              <button
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#d4cbb9] hover:text-white cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  const ok = onSelectOrBuy(selectedId, chosenColor);
                  if (ok) onClose();
                }}
                disabled={!unlocked && save.money < spec.price}
                className="px-5 py-2.5 rounded-md text-sm font-semibold bg-[#f5a623] hover:bg-[#ffba42] disabled:bg-white/15 disabled:text-white/40 text-[#11151b] cursor-pointer disabled:cursor-not-allowed"
              >
                {unlocked ? 'Spawn Vehicle Nearby' : `Buy · Rs. ${spec.price.toLocaleString()}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface MissionsModalProps {
  save: SaveData;
  activeMissionId: string | null;
  onStartMission: (id: string) => void;
  onCancelMission: () => void;
  onClose: () => void;
}

export function MissionsModal({ save, activeMissionId, onStartMission, onCancelMission, onClose }: MissionsModalProps) {
  const [filter, setFilter] = useState<'all' | MissionCategory>('all');
  const filtered = filter === 'all' ? MISSIONS : MISSIONS.filter((m) => m.category === filter);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">Karachi Missions</h2>
            <p className="text-xs text-[#cbbda4]">
              Completed: <span className="font-mono tabular-nums text-[#f5b31a]">{save.completedMissions.length}/{MISSIONS.length}</span>
            </p>
          </div>
          <button onClick={onClose} aria-label="Close Missions" className="p-2 text-[#cbbda4] hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-white/10 flex items-center gap-1.5">
          {(['all', 'story', 'delivery', 'challenge'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors ${
                filter === cat ? 'bg-[#f5a623] text-[#11151b]' : 'text-[#d4cbb9] hover:bg-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto gk-scroll">
          {filtered.map((m) => {
            const done = save.completedMissions.includes(m.id);
            const isActive = activeMissionId === m.id;
            const best = save.bestTimes[m.id];
            return (
              <div
                key={m.id}
                className={`p-4 rounded-md border flex flex-col justify-between gap-3 ${
                  isActive ? 'border-[#f5b31a] bg-[#f5a623]/10' : 'border-white/10 bg-white/[0.025]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#f7f2e8]">{m.title}</h3>
                    <span className="font-mono tabular-nums text-xs font-bold text-[#22c55e] whitespace-nowrap">
                      Rs. {m.reward.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#f5b31a]/90 capitalize">
                    {m.category} · {DISTRICTS[m.district].name}
                    {m.timeLimit ? ` · ${m.timeLimit}s limit` : ''}
                  </div>
                  <p className="mt-2 text-xs text-[#d4cbb9] leading-relaxed">{m.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <span className="text-[11px] font-mono tabular-nums text-[#afa38d]">
                    {done ? `Completed${best ? ` · Best ${best}s` : ''}` : `${m.checkpoints.length} checkpoints`}
                  </span>
                  {isActive ? (
                    <button
                      onClick={() => {
                        onCancelMission();
                        onClose();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded border border-[#ef4444]/60 text-[#fca5a5] hover:bg-[#ef4444]/20 cursor-pointer"
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        onStartMission(m.id);
                        onClose();
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded bg-[#f5a623] hover:bg-[#ffba42] text-[#11151b] cursor-pointer"
                    >
                      {done ? 'Replay' : 'Start'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ScalabilityControls({
  settings: rawSettings,
  onChange,
}: {
  settings?: GraphicsScalabilitySettings;
  onChange: <K extends keyof GraphicsScalabilitySettings>(
    key: K,
    value: GraphicsScalabilitySettings[K]
  ) => void;
}) {
  const settings = rawSettings ?? getPresetScalability('medium');
  const [open, setOpen] = useState(false);

  const btnCls = (active: boolean) =>
    `py-1.5 px-2 rounded text-[11px] font-semibold border cursor-pointer ${
      active
        ? 'bg-[#f5a623] text-[#11151b] border-[#f5a623]'
        : 'bg-white/[0.04] text-[#f2ece1] border-white/10 hover:bg-white/10'
    }`;

  return (
    <div className="mt-2 rounded-md border border-white/10 bg-white/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-[#cbbda4] hover:text-[#f7f2e8] cursor-pointer"
      >
        <span>Scalability Settings (Shadows, View, FPS, AA)</span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 flex flex-col gap-2.5 border-t border-white/10">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#afa38d] mb-1">Shadows</div>
            <div className="grid grid-cols-4 gap-1">
              {(['off', 'low', 'medium', 'high'] as const).map((v) => (
                <button key={v} onClick={() => onChange('shadows', v)} className={btnCls(settings.shadows === v)}>
                  {v === 'medium' ? 'Med' : v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#afa38d] mb-1">View Distance & LOD</div>
            <div className="grid grid-cols-4 gap-1">
              {(['near', 'medium', 'far', 'ultra'] as const).map((v) => (
                <button key={v} onClick={() => onChange('viewDistance', v)} className={btnCls(settings.viewDistance === v)}>
                  {v === 'medium' ? 'Med' : v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#afa38d] mb-1">Effects & Particles</div>
            <div className="grid grid-cols-3 gap-1">
              {(['low', 'medium', 'high'] as const).map((v) => (
                <button key={v} onClick={() => onChange('effects', v)} className={btnCls(settings.effects === v)}>
                  {v === 'medium' ? 'Med' : v.charAt(0).toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#afa38d] mb-1">Resolution Scale</div>
            <div className="grid grid-cols-4 gap-1">
              {[0.65, 0.85, 1.0, 1.25].map((scale) => (
                <button
                  key={scale}
                  onClick={() => onChange('resolutionScale', scale)}
                  className={btnCls(Math.abs(settings.resolutionScale - scale) < 0.02)}
                >
                  {Math.round(scale * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#afa38d] mb-1">Target FPS Cap</div>
            <div className="grid grid-cols-4 gap-1">
              {([30, 45, 60, 0] as const).map((fps) => (
                <button key={fps} onClick={() => onChange('targetFps', fps)} className={btnCls(settings.targetFps === fps)}>
                  {fps === 0 ? 'Max' : `${fps}`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              onClick={() => onChange('antiAliasing', !settings.antiAliasing)}
              className={btnCls(settings.antiAliasing)}
            >
              Anti-Aliasing: {settings.antiAliasing ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => onChange('postProcessing', !settings.postProcessing)}
              className={btnCls(settings.postProcessing)}
            >
              Post-FX / Bloom: {settings.postProcessing ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface WorldModalProps {
  timePreset: TimePreset;
  autoCycle: boolean;
  weather: WeatherMode;
  graphicsQuality: GraphicsQuality;
  graphicsSettings: GraphicsScalabilitySettings;
  onSetTime: (preset: TimePreset) => void;
  onToggleAutoCycle: (enabled: boolean) => void;
  onSetWeather: (mode: WeatherMode) => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onSetGraphicsSetting: <K extends keyof GraphicsScalabilitySettings>(
    key: K,
    value: GraphicsScalabilitySettings[K]
  ) => void;
  onTeleport: (district: DistrictId) => void;
  onClose: () => void;
}

export function WorldModal({
  timePreset,
  autoCycle,
  weather,
  graphicsQuality,
  graphicsSettings,
  onSetTime,
  onToggleAutoCycle,
  onSetWeather,
  onSetGraphicsQuality,
  onSetGraphicsSetting,
  onTeleport,
  onClose,
}: WorldModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div
        className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">City & Fast Travel</h2>
          <button onClick={onClose} aria-label="Close World Settings" className="p-2 text-[#cbbda4] hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto gk-scroll">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#cbbda4]">Time of Day</span>
              <button
                onClick={() => onToggleAutoCycle(!autoCycle)}
                className="text-xs text-[#f5b31a] hover:underline cursor-pointer"
              >
                Auto cycle: {autoCycle ? 'On' : 'Off'}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(['morning', 'noon', 'golden', 'night'] as TimePreset[]).map((p) => (
                <button
                  key={p}
                  onClick={() => onSetTime(p)}
                  className={`py-2 px-3 rounded-md text-xs font-semibold capitalize border cursor-pointer ${
                    !autoCycle && timePreset === p
                      ? 'bg-[#f5a623] text-[#11151b] border-[#f5a623]'
                      : 'bg-white/[0.04] text-[#f2ece1] border-white/10 hover:bg-white/10'
                  }`}
                >
                  {p === 'golden' ? 'Sunset' : p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#cbbda4] mb-2">Karachi Weather</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'clear', label: 'Clear Sky' },
                  { id: 'haze', label: 'Coastal Haze' },
                  { id: 'rain', label: 'Monsoon Rain' },
                ] as Array<{ id: WeatherMode; label: string }>
              ).map((w) => (
                <button
                  key={w.id}
                  onClick={() => onSetWeather(w.id)}
                  className={`py-2 px-3 rounded-md text-xs font-semibold border cursor-pointer ${
                    weather === w.id
                      ? 'bg-[#168a5b] text-white border-[#168a5b]'
                      : 'bg-white/[0.04] text-[#f2ece1] border-white/10 hover:bg-white/10'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#cbbda4]">Graphics Quality</span>
              <span className="text-[11px] text-[#afa38d]">Medium recommended for 6GB Android</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'low', label: 'Low' },
                  { id: 'medium', label: 'Med' },
                  { id: 'high', label: 'High' },
                  { id: 'ultra', label: 'Ultra' },
                ] as Array<{ id: GraphicsQuality; label: string }>
              ).map((q) => (
                <button
                  key={q.id}
                  onClick={() => onSetGraphicsQuality(q.id)}
                  className={`py-2 px-3 rounded-md text-xs font-semibold border cursor-pointer ${
                    graphicsQuality === q.id
                      ? 'bg-[#f5a623] text-[#11151b] border-[#f5a623]'
                      : 'bg-white/[0.04] text-[#f2ece1] border-white/10 hover:bg-white/10'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <ScalabilityControls settings={graphicsSettings} onChange={onSetGraphicsSetting} />
          </div>

          <div>
            <div className="text-xs font-semibold text-[#cbbda4] mb-2">Fast Travel to District</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DISTRICT_ORDER.map((id) => {
                const d = DISTRICTS[id];
                return (
                  <button
                    key={id}
                    onClick={() => {
                      onTeleport(id);
                      onClose();
                    }}
                    className="p-3 rounded-md border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-[#f5b31a]/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#f7f2e8]">{d.name}</div>
                      <div className="text-[11px] text-[#f5b31a]">{d.urdu}</div>
                    </div>
                    <MapPin className="w-4 h-4 text-[#cbbda4] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PauseModalProps {
  showMobileControls: boolean;
  onToggleMobileControls: () => void;
  graphicsQuality: GraphicsQuality;
  graphicsSettings: GraphicsScalabilitySettings;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onSetGraphicsSetting: <K extends keyof GraphicsScalabilitySettings>(
    key: K,
    value: GraphicsScalabilitySettings[K]
  ) => void;
  mobileSteerMode: MobileSteerMode;
  onToggleSteerMode: () => void;
  mouseSensitivity: number;
  onSetMouseSensitivity: (val: number) => void;
  invertMouseY: boolean;
  onToggleInvertMouseY: () => void;
  assetsLoaded: number;
  assetsTotal: number;
  onOpenAssets: () => void;
  onOpenRadioStudio?: () => void;
  onOpenMultiplayer?: () => void;
  onResume: () => void;
  onSave: () => void;
  onReset: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  showMobileControls,
  onToggleMobileControls,
  graphicsQuality,
  graphicsSettings,
  onSetGraphicsQuality,
  onSetGraphicsSetting,
  mobileSteerMode,
  onToggleSteerMode,
  mouseSensitivity,
  onSetMouseSensitivity,
  invertMouseY,
  onToggleInvertMouseY,
  assetsLoaded,
  assetsTotal,
  onOpenAssets,
  onOpenRadioStudio,
  onOpenMultiplayer,
  onResume,
  onSave,
  onReset,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto gk-scroll rounded-lg border border-white/15 p-6 shadow-2xl"
        style={MODAL_BG}
      >
        <h2 className="font-display text-3xl font-bold tracking-wide text-[#f7f2e8]">Paused</h2>
        <p className="mt-1 text-xs text-[#cbbda4]">
          WASD Move/Drive · F Enter · Space Jump/Drift · C Camera · L Free-Look · Z / Dbl-Click Recenter · Scroll Zoom
        </p>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            onClick={onResume}
            className="w-full py-2.5 rounded-md bg-[#f5a623] hover:bg-[#ffba42] text-[#11151b] font-semibold text-sm cursor-pointer"
          >
            Resume Game
          </button>

          <div className="pt-1">
            <div className="text-[11px] font-semibold text-[#cbbda4] mb-1.5">Graphics Quality</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  onClick={() => onSetGraphicsQuality(q)}
                  className={`py-2 rounded-md text-xs font-semibold capitalize border cursor-pointer ${
                    graphicsQuality === q
                      ? 'bg-[#f5a623] text-[#11151b] border-[#f5a623]'
                      : 'bg-white/[0.04] text-[#f2ece1] border-white/15 hover:bg-white/10'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
            <ScalabilityControls settings={graphicsSettings} onChange={onSetGraphicsSetting} />
          </div>

          <div className="pt-1">
            <div className="flex items-center justify-between text-[11px] text-[#cbbda4] mb-1">
              <span className="font-semibold">Mouse Sensitivity</span>
              <span className="font-mono tabular-nums text-[#f7f2e8]">{mouseSensitivity.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.1}
              value={mouseSensitivity}
              onChange={(e) => onSetMouseSensitivity(parseFloat(e.target.value))}
              className="w-full accent-[#f5a623] cursor-pointer"
            />
          </div>

          <button
            onClick={onToggleInvertMouseY}
            className="w-full py-2 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/10 text-[#f7f2e8] text-xs cursor-pointer"
          >
            Invert Mouse Y: {invertMouseY ? 'On' : 'Off'}
          </button>

          <button
            onClick={onToggleMobileControls}
            className="w-full py-2 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/10 text-[#f7f2e8] text-xs cursor-pointer"
          >
            Touch Controls: {showMobileControls ? 'On' : 'Auto / Off'}
          </button>
          <button
            onClick={onToggleSteerMode}
            className="w-full py-2 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/10 text-[#f7f2e8] text-xs cursor-pointer"
          >
            Mobile Steering: {mobileSteerMode === 'joystick' ? 'Virtual Joystick' : 'Left / Right Buttons'}
          </button>
          {onOpenMultiplayer && (
            <button
              onClick={onOpenMultiplayer}
              className="w-full py-2 rounded-md border border-[#22d3ee]/45 bg-[#22d3ee]/12 hover:bg-[#22d3ee]/22 text-[#a5f3fc] text-xs font-semibold cursor-pointer"
            >
              Free Online Multiplayer &amp; Chat
            </button>
          )}
          {onOpenRadioStudio && (
            <button
              onClick={onOpenRadioStudio}
              className="w-full py-2 rounded-md border border-[#f5a623]/45 bg-[#f5a623]/12 hover:bg-[#f5a623]/22 text-[#fde68a] text-xs font-semibold cursor-pointer"
            >
              Karachi FM &amp; Sound Studio (Lyria 4 Music)
            </button>
          )}
          <button
            onClick={onOpenAssets}
            className="w-full py-2 rounded-md border border-[#f5b31a]/35 bg-[#f5b31a]/10 hover:bg-[#f5b31a]/20 text-[#fde68a] text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            3D Asset Pipeline ({assetsLoaded}/{assetsTotal} GLB Loaded)
          </button>
          <button
            onClick={onSave}
            className="w-full py-2.5 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/10 text-[#f7f2e8] text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4 text-[#22c55e]" />
            Save Progress
          </button>
          <button
            onClick={onReturnTitle}
            className="w-full py-2.5 rounded-md border border-white/15 bg-white/[0.04] hover:bg-white/10 text-[#d4cbb9] text-sm cursor-pointer"
          >
            Return to Title Screen
          </button>
          <button
            onClick={onReset}
            className="w-full py-2 rounded-md text-[#fca5a5] hover:bg-[#ef4444]/15 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer mt-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Saved Progress
          </button>
        </div>
      </div>
    </div>
  );
}

interface AssetsManifestModalProps {
  status: AssetStatusSnapshot;
  onClose: () => void;
}

export function AssetsManifestModal({ status, onClose }: AssetsManifestModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">3D Asset Pipeline Manifest</h2>
            <p className="text-xs text-[#cbbda4]">
              {status.loadedCount} external GLB/HDR loaded · {status.missingCount} missing (using built-in high-detail procedural fallbacks)
            </p>
          </div>
          <button onClick={onClose} aria-label="Close Asset Manifest" className="p-2 text-[#cbbda4] hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 text-xs text-[#d4cbb9] border-b border-white/10 leading-relaxed">
          Drop CC0/CC-BY files into <span className="font-mono text-[#f5b31a]">public/assets/...</span> and set{' '}
          <span className="font-mono text-[#f5b31a]">&quot;available&quot;: true</span> in{' '}
          <span className="font-mono text-[#f5b31a]">public/assets/manifest.json</span>. The pipeline supports GLTF, DRACO, KTX2, and equirectangular HDR environment maps automatically.
        </div>

        <div className="p-4 space-y-2 overflow-y-auto gk-scroll">
          {status.entries.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-md border border-white/10 bg-white/[0.03] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#f7f2e8]">{entry.label}</span>
                  <span className="text-[11px] text-[#afa38d] capitalize">({entry.category})</span>
                </div>
                <div className="text-[11px] font-mono text-[#cbbda4] truncate">{entry.path}</div>
                <div className="text-[11px] text-[#9e9482]">
                  {entry.targetTriangles > 0 ? `Budget ~${entry.targetTriangles.toLocaleString()} tris · ` : ''}
                  Nodes: {entry.nodeContract.slice(0, 5).join(', ')}
                  {entry.nodeContract.length > 5 ? '…' : ''}
                </div>
              </div>
              <div
                className={`text-xs font-mono font-semibold whitespace-nowrap ${
                  entry.status === 'loaded'
                    ? 'text-[#22c55e]'
                    : entry.status === 'error'
                    ? 'text-[#ef4444]'
                    : 'text-[#f5b31a]'
                }`}
              >
                {entry.status === 'loaded' ? 'LOADED' : entry.status === 'error' ? 'ERROR' : 'MISSING GLB'}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
