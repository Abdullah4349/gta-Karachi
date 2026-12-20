import { Camera, Car, CloudSun, Flag, Pause, Volume2, VolumeX, X } from 'lucide-react';
import { HudSnapshot } from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenGarage: () => void;
  onOpenMissions: () => void;
  onOpenWorld: () => void;
  onCycleCamera: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onInteract: () => void;
  onCancelMission: () => void;
  onAcceptDialogueMission: (missionId: string) => void;
  onDismissDialogue: () => void;
}

function formatClock(hourFloat: number): string {
  const totalMins = Math.floor(((hourFloat % 24) + 24) % 24 * 60);
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function GameHud({
  hud,
  onOpenGarage,
  onOpenMissions,
  onOpenWorld,
  onCycleCamera,
  onPause,
  onToggleMute,
  onInteract,
  onCancelMission,
  onAcceptDialogueMission,
  onDismissDialogue,
}: GameHudProps) {
  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* TOP PERIMETER */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Radar + District readout */}
        <div className="flex items-start gap-3">
          <Minimap
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            playerHeading={hud.playerHeading}
            entities={hud.minimapEntities}
            checkpointWorld={hud.checkpointWorld}
          />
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
        </div>
      </div>

      {/* CENTER-TOP TOAST */}
      {hud.toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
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

        {/* Bottom-Right: Digital Speedometer while driving */}
        {hud.inVehicle ? (
          <div
            className="hidden sm:flex flex-col items-end px-4 py-2.5 rounded-md border border-white/10 min-w-[136px]"
            style={{ backgroundColor: 'rgba(11,15,20,0.84)' }}
          >
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono tabular-nums text-3xl font-bold leading-none text-[#f7f2e8]">
                {hud.speedKmh}
              </span>
              <span className="text-[11px] font-mono text-[#f5b31a]">KM/H</span>
            </div>
            <div className="mt-1 text-xs text-[#d4cbb9] whitespace-nowrap">{hud.vehicleName}</div>
          </div>
        ) : (
          <div className="hidden sm:block text-[11px] text-[#e5d9c3]/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] whitespace-nowrap">
            {hud.pointerLocked
              ? 'Free-Look Active · ESC Unlock · Z Recenter · Scroll Zoom'
              : 'WASD Move · F Enter · L Free-Look · C Camera · Drag/Scroll View'}
          </div>
        )}
      </div>
    </div>
  );
}
