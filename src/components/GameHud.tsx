import { useRef } from 'react';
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
  onOpenRadioStudio?: () => void;
  onOpenMultiplayer?: () => void;
  onToggleFare?: () => void;
  onSelectWeapon?: (weapon: WeaponId) => void;
  onReload?: () => void;
  isTouchControls?: boolean;
}

function formatClock(hourFloat: number): string {
  const totalMins = Math.floor((((hourFloat % 24) + 24) % 24) * 60);
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function StarIcon({
  active,
  evading,
  suspectUnknown,
}: {
  active: boolean;
  evading: boolean;
  suspectUnknown: boolean;
}) {
  const hollow = active && (evading || suspectUnknown);
  const fill = active ? (hollow ? 'rgba(224, 170, 40, 0.22)' : '#e0aa28') : '#1c1d1e';
  const stroke = hollow ? '#f3d06b' : '#070809';
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-5 h-5 sm:w-6 sm:h-6 ${active && evading ? 'animate-pulse' : ''}`}
      aria-hidden="true"
    >
      <path
        d="M12 2.2l2.9 6.1 6.7.8-4.9 4.6 1.2 6.6L12 17l-5.9 3.3 1.2-6.6-4.9-4.6 6.7-.8z"
        fill={fill}
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

function WeaponIcon({ weaponId }: { weaponId: WeaponId }) {
  if (weaponId === 'pistol') {
    return (
      <svg viewBox="0 0 48 34" className="w-11 h-8" aria-hidden="true">
        <path
          d="M5 9h34v6h-5l-1 4h-8l-3 12H13l3-12H5V9zm28-3h4v3h-4V6z"
          fill="#dcd5c6"
          stroke="#08090a"
          strokeWidth="2.2"
          strokeLinejoin="miter"
        />
        <rect x="39" y="10.5" width="4" height="3" fill="#8f969c" stroke="#08090a" strokeWidth="1.4" />
      </svg>
    );
  }
  // Classic knuckle / fist icon for unarmed
  return (
    <svg viewBox="0 0 36 34" className="w-9 h-8" aria-hidden="true">
      <path
        d="M7 14V9a3 3 0 016 0v3h1V8a3 3 0 016 0v4h1V9a3 3 0 016 0v5h1v-3a2.5 2.5 0 015 0v11c0 6-4.5 9-11 9H15C9.5 31 7 27 7 22v-8z"
        fill="#dcd5c6"
        stroke="#08090a"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <line x1="7" y1="18" x2="29" y2="18" stroke="#08090a" strokeWidth="1.8" />
    </svg>
  );
}

export function GameHud({
  hud,
  onOpenMap,
  onOpenGarage,
  onOpenWorld,
  onCycleCamera,
  onPause,
  onToggleMute,
  onInteract,
  onCancelMission,
  onAcceptDialogueMission,
  onDismissDialogue,
  onCycleRadio,
  onOpenRadioStudio,
  onOpenMultiplayer,
  onToggleFare,
  onSelectWeapon,
  onReload,
  isTouchControls = false,
}: GameHudProps) {
  const healthPct = Math.max(0, Math.min(100, Math.round(hud.health)));
  const armorPct = Math.max(0, Math.min(100, Math.round(hud.armor)));
  const staminaPct = Math.max(0, Math.min(100, Math.round(hud.stamina)));
  const isDown = hud.lifeState !== 'alive';
  const menuBtnCls = isTouchControls
    ? 'hud-bevel min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#e6dfd0] active:bg-[#e0aa28] active:text-[#0b0e12] cursor-pointer whitespace-nowrap touch-manipulation'
    : 'hud-bevel px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#e6dfd0] hover:text-[#e0aa28] cursor-pointer whitespace-nowrap';

  // Prevent HUD buttons from stealing keyboard focus (Space/Enter) & make Android multi-touch taps instant
  const lastTouchActionMs = useRef(0);
  const hudBtnProps = (handler?: () => void) => ({
    type: 'button' as const,
    tabIndex: -1,
    onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'touch') {
        e.preventDefault();
        e.stopPropagation();
        lastTouchActionMs.current = performance.now();
        handler?.();
      }
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      if (performance.now() - lastTouchActionMs.current < 450) return;
      handler?.();
    },
  });

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5"
      style={{
        paddingTop: 'max(0.65rem, env(safe-area-inset-top))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
      }}
    >
      {/* TOP PERIMETER: Top-left radar (on touch) + menu keys, top-right vitals/cash/stars */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left: on touch screens, place compact radar here so bottom-left stays free for thumbstick */}
        <div className="flex items-start gap-2.5">
          {isTouchControls && (
            <div className="flex flex-col items-center gap-1 shrink-0">
              <button
                {...hudBtnProps(onOpenMap)}
                title="Open Full Karachi Map (M)"
                aria-label="Open Full Karachi Map"
                className="pointer-events-auto rounded-full cursor-pointer active:scale-95 transition-transform focus:outline-none touch-manipulation"
              >
                <Minimap
                  playerX={hud.playerX}
                  playerZ={hud.playerZ}
                  playerHeading={hud.playerHeading}
                  entities={hud.minimapEntities}
                  roads={hud.minimapRoads}
                  checkpointWorld={hud.checkpointWorld}
                  wantedSearch={hud.wantedSearch}
                  compact
                />
              </button>
              <div
                className="text-[11px] font-black uppercase tracking-[0.1em] text-[#e8e0cf] leading-none hud-stroke-sm max-w-[92px] truncate text-center"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {hud.districtName}
              </div>
            </div>
          )}

          {/* Minimal dark key triggers */}
          <div
            className={`flex flex-wrap items-center gap-1 pointer-events-auto transition-opacity ${
              isTouchControls ? 'max-w-[144px] sm:max-w-none opacity-95' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <button
              {...hudBtnProps(onOpenMap)}
              title="Map (M)"
              aria-label="Open Karachi Map"
              className={menuBtnCls}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              MAP
            </button>
            <button
              {...hudBtnProps(onOpenGarage)}
              title="Garage"
              aria-label="Open Garage"
              className={menuBtnCls}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              GAR
            </button>
            <button
              {...hudBtnProps(onOpenWorld)}
              title="Time & Weather"
              aria-label="World Settings"
              className={menuBtnCls}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SKY
            </button>
            <button
              {...hudBtnProps(onCycleCamera)}
              title={`Camera (${hud.cameraPreset}) · Press C`}
              aria-label="Cycle Camera View"
              className={menuBtnCls}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              CAM
            </button>
            {onOpenRadioStudio && (
              <button
                {...hudBtnProps(onOpenRadioStudio)}
                title="Karachi FM & Sound Studio (Lyria 4 Music + Voice Mixer)"
                aria-label="Open Radio & Sound Studio"
                className={`${menuBtnCls} !text-[#f5b31a]`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                FM
              </button>
            )}
            {onOpenMultiplayer && (
              <button
                {...hudBtnProps(onOpenMultiplayer)}
                title="Free Online Multiplayer Lobby & Chat"
                aria-label="Open Online Multiplayer"
                className={`${menuBtnCls} inline-flex items-center gap-1 ${(hud.mpOnlineCount ?? 0) > 0 ? '!text-[#22d3ee]' : ''}`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {(hud.mpOnlineCount ?? 0) > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />
                )}
                MP{(hud.mpOnlineCount ?? 0) > 0 ? ` ${hud.mpOnlineCount}` : ''}
              </button>
            )}
            <button
              {...hudBtnProps(onToggleMute)}
              title={hud.muted ? 'Unmute' : 'Mute'}
              aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
              className={`${menuBtnCls} ${hud.muted ? '!text-[#d94444]' : ''}`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.muted ? 'OFF' : 'SFX'}
            </button>
            <button
              {...hudBtnProps(onPause)}
              title="Pause (ESC)"
              aria-label="Pause Game"
              className={menuBtnCls}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              ||
            </button>
          </div>
        </div>

        {/* Top-Right: Classic 2004 clock, health/armor/stamina bars, cash, 5-point wanted stars */}
        <div className="flex flex-col items-end gap-1.5">
          <div
            className="text-lg sm:text-xl font-bold tracking-[0.08em] text-[#e6dfd0] tabular-nums leading-none hud-stroke"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {formatClock(hud.timeOfDay)}
          </div>

          {/* Chunky black-framed health / armor / stamina bars */}
          <div className="flex flex-col items-end gap-1 w-[136px] sm:w-[158px]">
            <div className="w-full h-3 hud-bar-well overflow-hidden" title={`Health ${healthPct}%`}>
              <div
                className="h-full transition-[width] duration-150"
                style={{
                  width: `${healthPct}%`,
                  background:
                    healthPct <= 25
                      ? 'linear-gradient(180deg, #e04646 0%, #8f1d1d 100%)'
                      : 'linear-gradient(180deg, #b82929 0%, #7a1818 100%)',
                }}
              />
            </div>
            {armorPct > 0 && (
              <div className="w-full h-2.5 hud-bar-well overflow-hidden" title={`Armor ${armorPct}%`}>
                <div
                  className="h-full transition-[width] duration-150"
                  style={{
                    width: `${armorPct}%`,
                    background: 'linear-gradient(180deg, #d8d4cc 0%, #8e8a82 100%)',
                  }}
                />
              </div>
            )}
            {staminaPct < 99 && (
              <div className="w-full h-2 hud-bar-well overflow-hidden" title={`Stamina ${staminaPct}%`}>
                <div
                  className="h-full transition-[width] duration-100"
                  style={{
                    width: `${staminaPct}%`,
                    background: 'linear-gradient(180deg, #d9a429 0%, #8f6714 100%)',
                  }}
                />
              </div>
            )}
          </div>

          {/* Classic bold outlined green cash counter */}
          <div
            className="text-xl sm:text-2xl font-black tracking-wide text-[#428c45] tabular-nums leading-none hud-stroke"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            Rs.{String(Math.max(0, Math.floor(hud.money))).padStart(6, '0')}
          </div>

          {/* Crisp 5-point Wanted Stars (hollow/flashing when evading or disguised — NO website progress bar) */}
          {hud.wantedStars > 0 && (
            <div className="flex flex-col items-end gap-0.5 pt-0.5">
              <div
                className="flex items-center gap-0.5"
                aria-label={`Wanted level ${hud.wantedStars} of 5`}
              >
                {[1, 2, 3, 4, 5].map((starIdx) => (
                  <StarIcon
                    key={starIdx}
                    active={starIdx <= hud.wantedStars}
                    evading={hud.wantedEvading}
                    suspectUnknown={Boolean(hud.wantedSearch?.suspectUnknown)}
                  />
                ))}
              </div>
              {hud.wantedSearch && (hud.wantedSearch.dispatching || hud.wantedSearch.suspectUnknown || hud.wantedEvading) && (
                <div
                  className={`text-[10px] font-black uppercase tracking-[0.12em] leading-none hud-stroke-sm ${
                    hud.wantedSearch.suspectUnknown
                      ? 'text-[#7cc4ff]'
                      : hud.wantedSearch.dispatching
                        ? 'text-[#e0aa28]'
                        : 'text-[#d8c57c]'
                  }`}
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {hud.wantedSearch.dispatching
                    ? '15 DISPATCHING'
                    : hud.wantedSearch.suspectUnknown
                      ? 'RIDE SWAPPED · EVADING'
                      : 'SEARCHING PERIMETER'}
                </div>
              )}
            </div>
          )}

          {/* Active Fare / Mission compact worn placard (only when active) */}
          {hud.activeMission && (
            <div className="pointer-events-auto hud-bevel max-w-[230px] px-3 py-2 text-left mt-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-[#e0aa28] truncate">
                  {hud.activeMission.title}
                </span>
                <button
                  {...hudBtnProps(onCancelMission)}
                  aria-label="Cancel Mission"
                  className="text-xs font-bold text-[#c8c0b4] hover:text-white cursor-pointer leading-none"
                >
                  ×
                </button>
              </div>
              <div className="mt-0.5 text-[11px] text-[#ebe3d4] truncate">
                {hud.activeMission.checkpointLabel}
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#cfc3ae]">
                <span>{hud.activeMission.distanceM}m</span>
                {hud.activeMission.timeRemaining !== null && (
                  <span className={hud.activeMission.timeRemaining <= 15 ? 'text-[#e04646]' : 'text-[#e0aa28]'}>
                    {hud.activeMission.timeRemaining}s
                  </span>
                )}
              </div>
            </div>
          )}

          {hud.activeFare && (
            <div className="pointer-events-auto hud-bevel max-w-[230px] px-3 py-2 text-left mt-1">
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-xs font-bold uppercase tracking-wide truncate ${
                    hud.activeFare.stage === 'pickup' ? 'text-[#6baed6]' : 'text-[#4ea854]'
                  }`}
                >
                  {hud.activeFare.stage === 'pickup' ? 'Pickup' : 'Dropoff'}
                </span>
                {onToggleFare && (
                  <button
                    {...hudBtnProps(onToggleFare)}
                    aria-label="Cancel Fare"
                    className="text-xs font-bold text-[#c8c0b4] hover:text-white cursor-pointer leading-none"
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-[#ebe3d4] truncate">{hud.activeFare.label}</div>
              <div className="mt-0.5 flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-[#cfc3ae]">
                <span>{hud.activeFare.distanceM}m</span>
                <span className="text-[#4ea854]">Rs.{hud.activeFare.reward}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CENTER-TOP ACTION BANNER & TOAST */}
      {(hud.actionBanner || hud.toast) && !isDown && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-2">
          {hud.actionBanner && (
            <div className="hud-bevel px-5 py-2 text-center">
              <div
                className={`text-lg font-black tracking-[0.14em] uppercase whitespace-nowrap ${
                  hud.actionBanner.tone === 'gold'
                    ? 'text-[#e0aa28]'
                    : hud.actionBanner.tone === 'green'
                    ? 'text-[#4ea854]'
                    : hud.actionBanner.tone === 'red'
                    ? 'text-[#d94444]'
                    : 'text-[#7db7d9]'
                }`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {hud.actionBanner.title}
              </div>
              <div className="text-[11px] uppercase tracking-wider text-[#e6dfd0] whitespace-nowrap">
                {hud.actionBanner.subtitle}
              </div>
            </div>
          )}
          {hud.toast && (
            <div className="hud-bevel px-4 py-1.5 text-center">
              <div className="text-xs font-bold uppercase tracking-wider text-[#ece4d4] whitespace-nowrap">
                {hud.toast.text}
              </div>
              {hud.toast.subtext && (
                <div className="text-[10px] text-[#cfc3ae] whitespace-nowrap">{hud.toast.subtext}</div>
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
                <span className="absolute w-1 h-1 bg-[#f0e6c2] shadow-[0_0_2px_#000]" />
                <span
                  className="absolute rounded-full border-2 border-[#e8e2d2]/75 transition-all duration-100"
                  style={{
                    width: hud.isAiming ? 18 : 26,
                    height: hud.isAiming ? 18 : 26,
                  }}
                />
              </>
            )}
            {hud.hitMarker > 0.02 && (
              <svg
                viewBox="0 0 24 24"
                className="absolute w-6 h-6 text-[#d93838]"
                style={{ opacity: Math.min(1, hud.hitMarker) }}
              >
                <path d="M5 5l4 4M19 5l-4 4M5 19l4-4M19 19l-4-4" stroke="currentColor" strokeWidth="2.8" />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM PERIMETER: Round Minimap BOTTOM-LEFT (desktop), Weapon/Speedo BOTTOM-RIGHT (desktop) */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Classic round minimap radar + District name (hidden on touch since radar is top-left) */}
        {!isTouchControls ? (
          <div className="flex flex-col items-start gap-1.5">
            <button
              {...hudBtnProps(onOpenMap)}
              title="Open Full Karachi Map (M)"
              aria-label="Open Full Karachi Map"
              className="pointer-events-auto rounded-full cursor-pointer transition-transform hover:scale-[1.03] focus:outline-none"
            >
              <Minimap
                playerX={hud.playerX}
                playerZ={hud.playerZ}
                playerHeading={hud.playerHeading}
                entities={hud.minimapEntities}
                roads={hud.minimapRoads}
                checkpointWorld={hud.checkpointWorld}
                wantedSearch={hud.wantedSearch}
              />
            </button>
            <div
              className="text-sm sm:text-base font-black uppercase tracking-[0.12em] text-[#e8e0cf] leading-none hud-stroke-sm"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.districtName}
            </div>
          </div>
        ) : (
          <div />
        )}

        {/* Bottom-Center: Contextual prompt or Dialogue (lifted above mobile thumb zones on touch) */}
        <div className={`flex flex-col items-center gap-2 ${isTouchControls ? 'mb-24 sm:mb-20' : 'mb-1'}`}>
          {hud.dialogue && (
            <div className="pointer-events-auto hud-bevel max-w-md px-4 py-3 text-left">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-sm font-bold uppercase tracking-wider text-[#e0aa28]">{hud.dialogue.name}</span>
                  <span className="text-xs text-[#c7beae]"> · {hud.dialogue.role}</span>
                </div>
                <button
                  {...hudBtnProps(onDismissDialogue)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-sm font-bold text-[#c7beae] hover:text-white cursor-pointer"
                  aria-label="Close Dialogue"
                >
                  ×
                </button>
              </div>
              <p className="mt-1.5 text-xs sm:text-sm text-[#ece4d4] leading-snug">{hud.dialogue.text}</p>
              {hud.dialogue.missionId && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    {...hudBtnProps(() => onAcceptDialogueMission(hud.dialogue!.missionId!))}
                    className="min-h-[40px] px-4 py-1.5 text-xs font-bold uppercase tracking-wider bg-[#d99b2b] text-[#0b0d0f] border border-[#08090a] cursor-pointer"
                  >
                    Accept
                  </button>
                </div>
              )}
            </div>
          )}

          {!hud.dialogue && hud.contextPrompt && (
            <button
              {...hudBtnProps(onInteract)}
              className={`pointer-events-auto hud-bevel px-4 text-xs sm:text-sm font-bold uppercase tracking-wider text-[#ece4d4] hover:text-[#e0aa28] cursor-pointer touch-manipulation ${
                isTouchControls ? 'min-h-[44px] py-2' : 'py-1.5'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {!isTouchControls && <span className="text-[#e0aa28] font-mono mr-2">[F]</span>}
              {hud.contextPrompt}
            </button>
          )}
        </div>

        {/* Bottom-Right: Weapon Silhouette + Ammo OR Speedometer (desktop only — touch shows inside MobileControls) */}
        {isTouchControls ? (
          <div />
        ) : hud.inVehicle ? (
          <div className="hidden sm:flex flex-col items-end hud-bevel px-3.5 py-2 min-w-[154px]">
            <div className="flex items-baseline gap-2 w-full justify-end">
              {hud.vehicleTelemetry && (
                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 bg-[#0a0b0c] border border-[#5a5448] text-[#e0aa28]">
                  G{hud.vehicleTelemetry.gearLabel}
                </span>
              )}
              <span
                className="font-mono tabular-nums text-3xl font-black leading-none text-[#ece4d4]"
              >
                {hud.speedKmh}
              </span>
              <span className="text-[10px] font-bold text-[#c7beae] tracking-wider">KMH</span>
            </div>
            {hud.vehicleTelemetry && (
              <div className="w-full mt-1.5 h-1.5 hud-bar-well overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.min(100, (hud.vehicleTelemetry.rpm / hud.vehicleTelemetry.redlineRpm) * 100)}%`,
                    backgroundColor:
                      hud.vehicleTelemetry.rpm / hud.vehicleTelemetry.redlineRpm > 0.85 ? '#c93434' : '#d99b2b',
                  }}
                />
              </div>
            )}
            <div
              className="mt-1 flex items-center justify-between w-full gap-3 text-[11px] uppercase tracking-wider text-[#cfc3ae]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <button
                {...hudBtnProps(onCycleRadio)}
                className="pointer-events-auto text-[#d99b2b] hover:text-[#ece4d4] cursor-pointer truncate"
                title="Cycle Radio (R)"
              >
                {hud.radioStationLabel}
              </button>
              <span className="text-[#ebe3d4] font-bold whitespace-nowrap">{hud.vehicleName}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-end gap-1 pointer-events-auto">
            <div className="flex items-center gap-2 hud-bevel px-3 py-1.5">
              <button
                {...hudBtnProps(() => onSelectWeapon?.(hud.weaponId === 'pistol' ? 'unarmed' : 'pistol'))}
                title="Switch Weapon (1/2)"
                aria-label="Switch Weapon"
                className="cursor-pointer hover:opacity-85 transition-opacity"
              >
                <WeaponIcon weaponId={hud.weaponId} />
              </button>
              <div className="pl-2 border-l border-[#3e3b35] text-right min-w-[54px]">
                {hud.weaponId === 'pistol' ? (
                  <button
                    {...hudBtnProps(() => onReload?.())}
                    title="Reload (R)"
                    className="font-mono tabular-nums text-sm font-bold text-[#ece4d4] hover:text-[#e0aa28] cursor-pointer leading-tight"
                  >
                    {hud.isReloading ? 'RLD' : `${hud.ammoInMag}/${hud.reserveAmmo}`}
                  </button>
                ) : (
                  <div
                    className="text-sm font-bold uppercase tracking-wider text-[#dcd4c4] leading-tight"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {hud.isBlocking ? 'BLK' : 'FIST'}
                  </div>
                )}
              </div>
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
              hud.lifeState === 'wasted' ? 'rgba(32, 8, 8, 0.78)' : 'rgba(10, 18, 30, 0.80)',
          }}
        >
          <div
            className={`text-6xl sm:text-8xl font-black tracking-[0.16em] uppercase hud-stroke ${
              hud.lifeState === 'wasted' ? 'text-[#c93434]' : 'text-[#5b8fd1]'
            }`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {hud.lifeState === 'wasted' ? 'Wasted' : 'Busted'}
          </div>
          {hud.lifeHospitalName && (
            <div className="mt-3 text-sm sm:text-base font-bold uppercase tracking-wider text-[#e8e0cf] hud-stroke-sm">
              {hud.lifeHospitalName}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
