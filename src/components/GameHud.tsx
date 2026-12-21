import { Activity, Camera, Car, CloudSun, Crosshair, Flag, Hand, Map as MapIcon, Mouse, Pause, Radio, RotateCw, Star, Volume2, VolumeX, X } from 'lucide-react';
import { HudSnapshot, WeaponId } from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  onOpenGarage: () => void;
  onOpenMissions: () => void;
  onOpenWorld: () => void;
  onCycleCamera: () => void;
  onToggleMouseLock: () => void;
  onToggleTelemetry: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onInteract: () => void;
  onCancelMission: () => void;
  onAcceptDialogueMission: (missionId: string) => void;
  onDismissDialogue: () => void;
  onCycleRadio?: () => void;
  onToggleFare?: () => void;
  onSelectWeapon?: (weapon: WeaponId) => void;
  onReload?: () => void;
}

function formatClock(hourFloat: number): string {
  const totalMins = Math.floor(((hourFloat % 24) + 24) % 24 * 60);
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function GameHud({
  hud,
  onOpenMap,
  onOpenGarage,
  onOpenMissions,
  onOpenWorld,
  onCycleCamera,
  onToggleMouseLock,
  onToggleTelemetry,
  onPause,
  onToggleMute,
  onInteract,
  onCancelMission,
  onAcceptDialogueMission,
  onDismissDialogue,
  onCycleRadio,
  onToggleFare,
  onSelectWeapon,
  onReload,
}: GameHudProps) {
  const healthPct = Math.max(0, Math.min(100, Math.round(hud.health)));
  const armorPct = Math.max(0, Math.min(100, Math.round(hud.armor)));
  const staminaPct = Math.max(0, Math.min(100, Math.round(hud.stamina)));
  const isDown = hud.lifeState !== 'alive';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* TOP PERIMETER */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Radar + District readout */}
        <div className="flex items-start gap-3">
          <button
            onClick={onOpenMap}
            title="Open Full Karachi Map (M)"
            aria-label="Open Full Karachi Map"
            className="pointer-events-auto rounded-full cursor-pointer transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#f5b31a]"
          >
            <Minimap
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerHeading={hud.playerHeading}
              entities={hud.minimapEntities}
              roads={hud.minimapRoads}
              checkpointWorld={hud.checkpointWorld}
            />
          </button>
          <div className="pt-1 hidden sm:block">
            <div className="text-[15px] font-semibold tracking-tight text-[#f7f2e8] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {hud.districtName}
            </div>
            <div className="text-xs text-[#f5b31a] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {hud.districtUrdu} · <span className="font-mono tabular-nums text-[#e6dccb]">{formatClock(hud.timeOfDay)}</span>
            </div>
          </div>
        </div>

        {/* Top-Right: Money, Active Mission, Compact Action Toolbar */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2 pointer-events-auto">
            <div
              className="px-3.5 py-2 rounded-md border border-white/10 text-right"
              style={{ backgroundColor: 'rgba(11,15,20,0.84)' }}
            >
              <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#22c55e]">
                Rs. {hud.money.toLocaleString()}
              </span>
            </div>

            <div
              className="flex items-center p-1 rounded-md border border-white/10 gap-0.5"
              style={{ backgroundColor: 'rgba(11,15,20,0.84)' }}
            >
              <button
                onClick={onOpenMap}
                title="Open Karachi Map · Press M"
                aria-label="Open Karachi Map"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <MapIcon className="w-4 h-4" />
              </button>
              <button
                onClick={onOpenGarage}
                title="Garage"
                aria-label="Open Garage"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <Car className="w-4 h-4" />
              </button>
              <button
                onClick={onOpenMissions}
                title="Missions"
                aria-label="Open Missions"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <Flag className="w-4 h-4" />
              </button>
              <button
                onClick={onOpenWorld}
                title="Time, Weather & Fast Travel"
                aria-label="World Settings"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <CloudSun className="w-4 h-4" />
              </button>
              <button
                onClick={onCycleCamera}
                title={`Camera View (${hud.cameraPreset}) · Press C`}
                aria-label="Cycle Camera View"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                onClick={onToggleMouseLock}
                title={hud.pointerLocked ? 'Unlock Mouse (ESC / L)' : 'Lock Mouse Free-Look (L)'}
                aria-label={hud.pointerLocked ? 'Unlock Mouse' : 'Lock Mouse'}
                className={`p-2 rounded transition-colors cursor-pointer ${
                  hud.pointerLocked
                    ? 'bg-[#f5a623]/25 text-[#f5b31a]'
                    : 'text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a]'
                }`}
              >
                <Mouse className="w-4 h-4" />
              </button>
              <button
                onClick={onToggleTelemetry}
                title="Physics & World Telemetry · Press P"
                aria-label="Toggle Developer Telemetry"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <Activity className="w-4 h-4" />
              </button>
              <button
                onClick={onToggleMute}
                title={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                onClick={onPause}
                title="Pause"
                aria-label="Pause Game"
                className="p-2 rounded text-[#f4efe6] hover:bg-white/10 hover:text-[#f5b31a] transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Wanted Stars (1–5★) */}
          {hud.wantedStars > 0 && (
            <div className="flex flex-col items-end gap-1" aria-label={`Wanted level ${hud.wantedStars} of 5`}>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((starIdx) => {
                  const active = starIdx <= hud.wantedStars;
                  return (
                    <Star
                      key={starIdx}
                      className={`w-4 h-4 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${
                        active
                          ? hud.wantedEvading
                            ? 'fill-[#fde68a]/60 text-[#fde68a]/70'
                            : 'fill-[#f5b31a] text-[#fef08a]'
                          : 'fill-[#0b0f14]/60 text-white/25'
                      }`}
                    />
                  );
                })}
              </div>
              {hud.wantedEvading && (
                <div className="w-[104px] h-1 rounded-sm bg-black/60 overflow-hidden" title="Evading Police">
                  <div
                    className="h-full bg-[#38bdf8]"
                    style={{ width: `${Math.max(4, Math.min(100, hud.wantedCooldownPct * 100))}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Vitals: Health, Armor & Stamina hairline bars */}
          <div className="flex flex-col items-end gap-1 w-[148px]">
            <div className="w-full h-1.5 rounded-sm bg-black/65 border border-white/10 overflow-hidden" title={`Health ${healthPct}%`}>
              <div
                className="h-full transition-[width] duration-150"
                style={{
                  width: `${healthPct}%`,
                  backgroundColor: healthPct <= 25 ? '#dc2626' : '#ef4444',
                }}
              />
            </div>
            {armorPct > 0 && (
              <div className="w-full h-1 rounded-sm bg-black/65 border border-white/10 overflow-hidden" title={`Armor ${armorPct}%`}>
                <div
                  className="h-full transition-[width] duration-150 bg-[#38bdf8]"
                  style={{ width: `${armorPct}%` }}
                />
              </div>
            )}
            {staminaPct < 99 && (
              <div className="w-full h-1 rounded-sm bg-black/65 overflow-hidden" title={`Stamina ${staminaPct}%`}>
                <div
                  className="h-full transition-[width] duration-100 bg-[#f5b31a]"
                  style={{ width: `${staminaPct}%` }}
                />
              </div>
            )}
          </div>

          {/* Active Mission Compact Card */}
          {hud.activeMission && (
            <div
              className="pointer-events-auto max-w-[260px] px-3.5 py-2.5 rounded-md border border-[#f5b31a]/45 text-left"
              style={{ backgroundColor: 'rgba(11,15,20,0.88)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold text-[#f5b31a] truncate">
                  {hud.activeMission.title}
                </div>
                <button
                  onClick={onCancelMission}
                  aria-label="Cancel Mission"
                  className="text-[#c8c0b4] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1 text-xs text-[#f4efe6] truncate">
                {hud.activeMission.checkpointLabel}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#cbd5e1]">
                <span>
                  {hud.activeMission.checkpointIndex + 1}/{hud.activeMission.totalCheckpoints} · {hud.activeMission.distanceM}m
                </span>
                {hud.activeMission.timeRemaining !== null && (
                  <span className={hud.activeMission.timeRemaining <= 15 ? 'text-[#f87171]' : 'text-[#fde68a]'}>
                    {hud.activeMission.timeRemaining}s
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Active Qingqi/Taxi Street Fare Card */}
          {hud.activeFare && (
            <div
              className="pointer-events-auto max-w-[260px] px-3.5 py-2.5 rounded-md border text-left"
              style={{
                backgroundColor: 'rgba(11,15,20,0.88)',
                borderColor: hud.activeFare.stage === 'pickup' ? 'rgba(56,189,248,0.5)' : 'rgba(34,197,94,0.5)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`text-xs font-semibold truncate ${
                    hud.activeFare.stage === 'pickup' ? 'text-[#38bdf8]' : 'text-[#22c55e]'
                  }`}
                >
                  {hud.activeFare.stage === 'pickup' ? 'Pickup Passenger' : 'Dropoff Passenger'}
                </div>
                {onToggleFare && (
                  <button
                    onClick={onToggleFare}
                    aria-label="Cancel Fare"
                    className="text-[#c8c0b4] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-1 text-xs text-[#f4efe6] truncate">{hud.activeFare.label}</div>
              <div className="mt-1 flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-[#cbd5e1]">
                <span>{hud.activeFare.distanceM}m</span>
                <span className="text-[#22c55e]">Rs. {hud.activeFare.reward}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CENTER-TOP ACTION BANNER, TARGET HP & TOAST */}
      {(hud.actionBanner || hud.toast || (hud.targetName && hud.targetHpPct !== null && !isDown)) && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-2">
          {hud.targetName && hud.targetHpPct !== null && !isDown && (
            <div
              className="px-3.5 py-1.5 rounded-md border border-white/15 min-w-[168px]"
              style={{ backgroundColor: 'rgba(11,15,20,0.88)' }}
            >
              <div className="flex items-center justify-between gap-3 text-[11px] font-semibold text-[#f7f2e8]">
                <span className="truncate">{hud.targetName}</span>
                <span className="font-mono tabular-nums text-[#fca5a5]">{hud.targetHpPct}%</span>
              </div>
              <div className="mt-1 w-full h-1.5 rounded-sm bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#ef4444] transition-[width] duration-100"
                  style={{ width: `${Math.max(0, Math.min(100, hud.targetHpPct))}%` }}
                />
              </div>
            </div>
          )}
          {hud.actionBanner && !isDown && (
            <div
              className="px-5 py-2 rounded-md border text-center shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
              style={{
                backgroundColor: 'rgba(11,15,20,0.92)',
                borderColor:
                  hud.actionBanner.tone === 'gold'
                    ? 'rgba(245,179,26,0.7)'
                    : hud.actionBanner.tone === 'green'
                    ? 'rgba(34,197,94,0.7)'
                    : hud.actionBanner.tone === 'red'
                    ? 'rgba(239,68,68,0.75)'
                    : 'rgba(56,189,248,0.65)',
              }}
            >
              <div
                className={`text-sm font-bold tracking-wide uppercase whitespace-nowrap ${
                  hud.actionBanner.tone === 'gold'
                    ? 'text-[#f5b31a]'
                    : hud.actionBanner.tone === 'green'
                    ? 'text-[#22c55e]'
                    : hud.actionBanner.tone === 'red'
                    ? 'text-[#f87171]'
                    : 'text-[#38bdf8]'
                }`}
              >
                {hud.actionBanner.title}
              </div>
              <div className="text-xs text-[#f2ece1] whitespace-nowrap">{hud.actionBanner.subtitle}</div>
            </div>
          )}
          {hud.toast && !isDown && (
            <div
              className="px-4 py-2 rounded-md border text-center shadow-[0_8px_20px_rgba(0,0,0,0.4)]"
              style={{
                backgroundColor: 'rgba(11,15,20,0.9)',
                borderColor:
                  hud.toast.tone === 'gold'
                    ? 'rgba(245,179,26,0.6)'
                    : hud.toast.tone === 'green'
                    ? 'rgba(34,197,94,0.6)'
                    : hud.toast.tone === 'warn'
                    ? 'rgba(239,68,68,0.6)'
                    : 'rgba(255,255,255,0.18)',
              }}
            >
              <div className="text-sm font-semibold text-[#f7f2e8] whitespace-nowrap">{hud.toast.text}</div>
              {hud.toast.subtext && (
                <div className="text-[11px] text-[#d9cfb8] whitespace-nowrap">{hud.toast.subtext}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CENTER AIMING RETICLE & HITMARKER (on foot) */}
      {!hud.inVehicle && !isDown && !hud.dialogue && (hud.weaponId === 'pistol' || hud.isAiming || hud.hitMarker > 0.02) && (
        <div className="fixed inset-0 z-10 pointer-events-none flex items-center justify-center">
          <div className="relative flex items-center justify-center w-10 h-10">
            {(hud.weaponId === 'pistol' || hud.isAiming) && (
              <>
                <span
                  className="absolute w-1 h-1 rounded-full bg-[#fef08a] shadow-[0_0_4px_rgba(0,0,0,0.95)]"
                />
                <span
                  className="absolute rounded-full border border-white/65 transition-all duration-100"
                  style={{
                    width: hud.isAiming ? 18 : 28,
                    height: hud.isAiming ? 18 : 28,
                  }}
                />
              </>
            )}
            {hud.hitMarker > 0.02 && (
              <svg
                viewBox="0 0 24 24"
                className="absolute w-6 h-6 text-[#ef4444]"
                style={{ opacity: Math.min(1, hud.hitMarker) }}
              >
                <path d="M5 5l4 4M19 5l-4 4M5 19l4-4M19 19l-4-4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM PERIMETER */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: quiet mobile district name */}
        <div className="sm:hidden pb-1 text-left">
          <div className="text-xs font-semibold text-[#f7f2e8] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {hud.districtName}
          </div>
        </div>
        <div className="hidden sm:block" />

        {/* Bottom-Center: Contextual prompt or NPC Dialogue */}
        <div className="flex flex-col items-center gap-2 mb-1">
          {hud.dialogue && (
            <div
              className="pointer-events-auto max-w-md px-4 py-3 rounded-md border border-[#f5b31a]/45 text-left"
              style={{ backgroundColor: 'rgba(11,15,20,0.93)' }}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-sm font-semibold text-[#f5b31a]">{hud.dialogue.name}</span>
                  <span className="text-xs text-[#c7beae]"> · {hud.dialogue.role}</span>
                </div>
                <button
                  onClick={onDismissDialogue}
                  className="text-[#c7beae] hover:text-white cursor-pointer"
                  aria-label="Close Dialogue"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-[#f2ece1] leading-relaxed">{hud.dialogue.text}</p>
              {hud.dialogue.missionId && (
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    onClick={() => onAcceptDialogueMission(hud.dialogue!.missionId!)}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-[#f5a623] text-[#11151b] rounded hover:bg-[#ffba42] cursor-pointer"
                  >
                    Accept Mission
                  </button>
                </div>
              )}
            </div>
          )}

          {!hud.dialogue && hud.contextPrompt && (
            <button
              onClick={onInteract}
              className="pointer-events-auto px-4 py-2 rounded-md border border-[#f5b31a]/60 text-xs sm:text-sm font-semibold text-[#f7f2e8] hover:border-[#f5b31a] cursor-pointer"
              style={{ backgroundColor: 'rgba(11,15,20,0.88)' }}
            >
              <span className="text-[#f5b31a] font-mono mr-2">[F]</span>
              {hud.contextPrompt}
            </button>
          )}
        </div>

        {/* Bottom-Right: Digital Speedometer with Gear / RPM / Assists while driving */}
        {hud.inVehicle ? (
          <div
            className="hidden sm:flex flex-col items-end px-4 py-2.5 rounded-md border border-white/10 min-w-[176px]"
            style={{ backgroundColor: 'rgba(11,15,20,0.84)' }}
          >
            <div className="flex items-baseline gap-2 w-full justify-end">
              {hud.boosting && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ef4444]/25 text-[#fca5a5] tracking-wider">
                  BOOST
                </span>
              )}
              {hud.vehicleTelemetry && (
                <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-[#f5a623]/20 text-[#f5b31a]">
                  G{hud.vehicleTelemetry.gearLabel}
                </span>
              )}
              <span className="font-mono tabular-nums text-3xl font-bold leading-none text-[#f7f2e8]">
                {hud.speedKmh}
              </span>
              <span className="text-[11px] font-mono text-[#f5b31a]">KM/H</span>
            </div>
            {hud.vehicleTelemetry && (
              <div className="w-full mt-1.5 h-1 rounded bg-white/10 overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.min(100, (hud.vehicleTelemetry.rpm / hud.vehicleTelemetry.redlineRpm) * 100)}%`,
                    backgroundColor:
                      hud.vehicleTelemetry.rpm / hud.vehicleTelemetry.redlineRpm > 0.85 ? '#ef4444' : '#f5b31a',
                  }}
                />
              </div>
            )}
            {hud.vehicleTelemetry && hud.vehicleTelemetry.damage > 0.08 && (
              <div className="w-full mt-1 h-1 rounded bg-white/10 overflow-hidden" title="Chassis Condition">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.max(8, (1 - hud.vehicleTelemetry.damage) * 100)}%`,
                    backgroundColor: hud.vehicleTelemetry.damage > 0.55 ? '#ef4444' : '#f59e0b',
                  }}
                />
              </div>
            )}
            <div className="mt-1 flex items-center justify-between w-full gap-2 text-[11px]">
              <span className="font-mono text-[9px] tracking-wider flex items-center gap-1.5">
                {hud.vehicleTelemetry && (
                  <>
                    <span className={hud.vehicleTelemetry.absActive ? 'text-[#f5b31a]' : 'text-[#555]'}>ABS</span>
                    <span className={hud.vehicleTelemetry.tcActive ? 'text-[#38bdf8]' : 'text-[#555]'}>TC</span>
                  </>
                )}
                {hud.surfaceType !== 'asphalt' && (
                  <span className="text-[#f5c77e] uppercase">{hud.surfaceType}</span>
                )}
                {hud.headlightMode !== 'auto' && (
                  <span className={hud.headlightMode === 'on' ? 'text-[#fde68a]' : 'text-[#777]'}>
                    HL:{hud.headlightMode.toUpperCase()}
                  </span>
                )}
              </span>
              <span className="text-[#d4cbb9] whitespace-nowrap">{hud.vehicleName}</span>
            </div>
            <div className="mt-1.5 pt-1.5 border-t border-white/10 w-full flex items-center justify-between gap-3 text-[10px]">
              <button
                onClick={onCycleRadio}
                className="pointer-events-auto flex items-center gap-1 text-[#d4cbb9] hover:text-[#f5b31a] transition-colors cursor-pointer truncate"
                title="Cycle Radio Station (R)"
              >
                <Radio className="w-3 h-3 shrink-0 text-[#f5b31a]" />
                <span className="truncate">{hud.radioStationLabel}</span>
              </button>
              {hud.canToggleFare && (
                <button
                  onClick={onToggleFare}
                  className={`pointer-events-auto font-mono font-semibold whitespace-nowrap cursor-pointer ${
                    hud.activeFare ? 'text-[#f87171]' : 'text-[#22c55e] hover:text-[#4ade80]'
                  }`}
                  title="Toggle Qingqi/Taxi Street Fare (TAB)"
                >
                  {hud.activeFare ? 'TAB End Fare' : 'TAB Fare'}
                </button>
              )}
            </div>
            <div className="mt-1 text-[9px] text-[#cbbda4]/75 whitespace-nowrap">
              C Cam · G Lights · R Radio · V Flip · SHIFT Boost · M Map
            </div>
          </div>
        ) : (
          <div className="hidden sm:flex flex-col items-end gap-1.5">
            <div
              className="pointer-events-auto flex items-center gap-2 px-3 py-2 rounded-md border border-white/10"
              style={{ backgroundColor: 'rgba(11,15,20,0.84)' }}
            >
              <button
                onClick={() => onSelectWeapon?.('unarmed')}
                className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  hud.weaponId === 'unarmed'
                    ? 'bg-[#f5a623]/25 text-[#f5b31a] border border-[#f5b31a]/50'
                    : 'text-[#cbd5e1] hover:bg-white/10'
                }`}
                title="Unarmed Melee (1)"
              >
                <Hand className="w-3.5 h-3.5" />
                <span>1</span>
              </button>
              <button
                onClick={() => onSelectWeapon?.('pistol')}
                className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  hud.weaponId === 'pistol'
                    ? 'bg-[#f5a623]/25 text-[#f5b31a] border border-[#f5b31a]/50'
                    : 'text-[#cbd5e1] hover:bg-white/10'
                }`}
                title="Pistol (2)"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>2</span>
              </button>
              <div className="pl-1.5 border-l border-white/10 text-right min-w-[78px]">
                {hud.weaponId === 'pistol' ? (
                  <div className="flex items-center justify-end gap-1.5">
                    <span className="font-mono tabular-nums text-sm font-bold text-[#f7f2e8]">
                      {hud.isReloading ? 'RELOAD' : `${hud.ammoInMag}/${hud.reserveAmmo}`}
                    </span>
                    {!hud.isReloading && onReload && (
                      <button
                        onClick={onReload}
                        title="Reload (R)"
                        className="text-[#f5b31a] hover:text-white cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-[#f7f2e8]">
                    {hud.isBlocking ? 'BLOCKING' : 'MELEE'}
                  </span>
                )}
                {hud.isAiming && (
                  <div className="text-[9px] font-mono text-[#f5b31a] leading-none">AIMING</div>
                )}
              </div>
            </div>
            <div className="text-[10px] text-[#e5d9c3]/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] whitespace-nowrap">
              {hud.pointerLocked
                ? 'LMB Hit/Shoot · RMB Block/Aim · 1/2 Weapon · R Reload · F Interact · X Dodge · ESC Unlock'
                : 'WASD Move · LMB Hit/Shoot · RMB Block/Aim · 1/2 Weapon · R Reload · F Interact · X Dodge · M Map'}
            </div>
          </div>
        )}
      </div>

      {/* WASTED / BUSTED OVERLAY */}
      {isDown && (
        <div
          className="fixed inset-0 z-30 pointer-events-none flex flex-col items-center justify-center px-6 text-center"
          style={{
            backgroundColor:
              hud.lifeState === 'wasted' ? 'rgba(38, 10, 12, 0.72)' : 'rgba(10, 20, 36, 0.74)',
          }}
        >
          <div
            className={`text-5xl sm:text-7xl font-black tracking-[0.22em] uppercase drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)] ${
              hud.lifeState === 'wasted' ? 'text-[#ef4444]' : 'text-[#60a5fa]'
            }`}
          >
            {hud.lifeState === 'wasted' ? 'Wasted' : 'Busted'}
          </div>
          {hud.lifeHospitalName && (
            <div className="mt-3 text-sm sm:text-base font-medium text-[#f2ece1] tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {hud.lifeState === 'wasted' ? 'Transported to ' : 'Processed at '}
              <span className="text-[#f5b31a]">{hud.lifeHospitalName}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
