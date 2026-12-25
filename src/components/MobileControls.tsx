import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Car,
  Crosshair,
  Flame,
  Gamepad2,
  Hand,
  Megaphone,
  MessageSquare,
  Radio,
  RotateCw,
  Shield,
} from 'lucide-react';
import { MobileSteerMode, VirtualInputState, WeaponId } from '../game/types';

interface MobileControlsProps {
  inVehicle: boolean;
  steerMode: MobileSteerMode;
  onInput: (patch: Partial<VirtualInputState>) => void;
  onInteract: () => void;
  onRotateCamera: (dx: number, dy: number) => void;
  onCycleCamera: () => void;
  onRecenterCamera?: () => void;
  onToggleSteerMode?: () => void;
  canEnter: boolean;
  canInteract?: boolean;
  weaponId?: WeaponId;
  ammoInMag?: number;
  reserveAmmo?: number;
  isReloading?: boolean;
  speedKmh?: number;
  gearLabel?: string;
  radioStationLabel?: string;
  onCycleRadio?: () => void;
  onToggleWeapon?: () => void;
  onReload?: () => void;
}

function pulseHaptic(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore browsers blocking vibration before gesture
  }
}

interface HoldControlButtonProps {
  onActiveChange: (active: boolean) => void;
  onDrag?: (dx: number, dy: number) => void;
  hapticMs?: number;
  ariaLabel: string;
  className: string;
  activeClassName: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

function HoldControlButton({
  onActiveChange,
  onDrag,
  hapticMs = 8,
  ariaLabel,
  className,
  activeClassName,
  style,
  children,
}: HoldControlButtonProps) {
  const pointerIdRef = useRef<number | null>(null);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const onActiveChangeRef = useRef(onActiveChange);
  const onDragRef = useRef(onDrag);
  onActiveChangeRef.current = onActiveChange;
  onDragRef.current = onDrag;

  const [pressed, setPressed] = useState(false);

  const release = useCallback(() => {
    if (pointerIdRef.current !== null) {
      pointerIdRef.current = null;
      setPressed(false);
      onActiveChangeRef.current(false);
    }
  }, []);

  // Only reset when the HoldControlButton itself actually unmounts (never on parent 75ms HUD re-renders!)
  useEffect(() => {
    const onWindowUp = (e: PointerEvent) => {
      if (pointerIdRef.current === e.pointerId) {
        release();
      }
    };
    const onWindowBlur = () => release();
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
      window.removeEventListener('blur', onWindowBlur);
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        onActiveChangeRef.current(false);
      }
    };
  }, [release]);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture
    }
    setPressed(true);
    if (hapticMs > 0) pulseHaptic(hapticMs);
    onActiveChangeRef.current(true);
  };

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId || !onDragRef.current) return;
    const dx = e.clientX - lastPosRef.current.x;
    const dy = e.clientY - lastPosRef.current.y;
    lastPosRef.current = { x: e.clientX, y: e.clientY };
    if (Math.abs(dx) < 110 && Math.abs(dy) < 110) {
      onDragRef.current(dx, dy);
    }
  };

  const handleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    release();
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      className={`${className} ${pressed ? activeClassName : ''} touch-none select-none transition-transform duration-75`}
      style={style}
    >
      {children}
    </button>
  );
}

interface TapControlButtonProps {
  onTap: () => void;
  hapticMs?: number;
  ariaLabel: string;
  title?: string;
  className: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Multi-touch-proof instant tap button for Android: fires immediately on pointerdown
 * so simultaneous steering/walking never swallows synthetic click events.
 */
function TapControlButton({
  onTap,
  hapticMs = 8,
  ariaLabel,
  title,
  className,
  style,
  children,
}: TapControlButtonProps) {
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const lastPointerFireRef = useRef(0);
  const [flash, setFlash] = useState(false);

  const fire = () => {
    if (hapticMs > 0) pulseHaptic(hapticMs);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 110);
    onTapRef.current();
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      title={title}
      aria-label={ariaLabel}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        lastPointerFireRef.current = performance.now();
        fire();
      }}
      onClick={(e) => {
        e.currentTarget.blur();
        if (performance.now() - lastPointerFireRef.current < 450) return;
        fire();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`${className} ${flash ? 'scale-95 brightness-125' : ''} touch-none select-none transition-transform duration-75`}
      style={style}
    >
      {children}
    </button>
  );
}

export function MobileControls({
  inVehicle,
  steerMode,
  onInput,
  onInteract,
  onRotateCamera,
  onCycleCamera,
  onRecenterCamera,
  onToggleSteerMode,
  canEnter,
  canInteract,
  weaponId = 'unarmed',
  ammoInMag = 0,
  reserveAmmo = 0,
  isReloading = false,
  speedKmh = 0,
  gearLabel = '1',
  radioStationLabel,
  onCycleRadio,
  onToggleWeapon,
  onReload,
}: MobileControlsProps) {
  const onInputRef = useRef(onInput);
  onInputRef.current = onInput;
  const onRotateCameraRef = useRef(onRotateCamera);
  onRotateCameraRef.current = onRotateCamera;
  const onRecenterCameraRef = useRef(onRecenterCamera);
  onRecenterCameraRef.current = onRecenterCamera;

  // Dynamic floating left thumbstick state
  const joyZoneRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const stickSprintRef = useRef(false);
  const runButtonSprintRef = useRef(false);

  const [joyBaseOffset, setJoyBaseOffset] = useState({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [stickSprinting, setStickSprinting] = useState(false);

  // Seamless left/right steering rocker state
  const steerPadRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const steerStateRef = useRef<'none' | 'left' | 'right'>('none');
  const [steerState, setSteerState] = useState<'none' | 'left' | 'right'>('none');

  // Camera look + double-tap recenter state
  const lookIdRef = useRef<number | null>(null);
  const lastLookRef = useRef({ x: 0, y: 0 });
  const lastLookTapRef = useRef({ time: 0, x: 0, y: 0 });

  const syncSprint = useCallback(() => {
    onInputRef.current({ sprint: stickSprintRef.current || runButtonSprintRef.current });
  }, []);

  const releaseJoy = useCallback(() => {
    if (joyPointerIdRef.current === null) return;
    joyPointerIdRef.current = null;
    joyOriginRef.current = null;
    setJoyActive(false);
    setJoyBaseOffset({ x: 0, y: 0 });
    setKnob({ x: 0, y: 0 });
    if (stickSprintRef.current) {
      stickSprintRef.current = false;
      setStickSprinting(false);
      syncSprint();
    }
    onInputRef.current({ moveX: 0, moveY: 0 });
  }, [syncSprint]);

  const releaseSteer = useCallback(() => {
    if (steerPointerIdRef.current === null && steerStateRef.current === 'none') return;
    steerPointerIdRef.current = null;
    steerStateRef.current = 'none';
    setSteerState('none');
    onInputRef.current({ steerLeft: false, steerRight: false });
  }, []);

  const releaseLook = useCallback(() => {
    lookIdRef.current = null;
  }, []);

  // Global window safety cleanup so system gestures / edge swipes NEVER leave any touch pointer stuck
  useEffect(() => {
    const onGlobalUp = (e: PointerEvent) => {
      if (joyPointerIdRef.current === e.pointerId) releaseJoy();
      if (steerPointerIdRef.current === e.pointerId) releaseSteer();
      if (lookIdRef.current === e.pointerId) releaseLook();
    };
    const onGlobalBlur = () => {
      releaseJoy();
      releaseSteer();
      releaseLook();
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    window.addEventListener('blur', onGlobalBlur);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      window.removeEventListener('blur', onGlobalBlur);
    };
  }, [releaseJoy, releaseSteer, releaseLook]);

  // Clear active touch pointers cleanly whenever switching between foot and vehicle
  useEffect(() => {
    joyPointerIdRef.current = null;
    joyOriginRef.current = null;
    stickSprintRef.current = false;
    runButtonSprintRef.current = false;
    steerPointerIdRef.current = null;
    steerStateRef.current = 'none';
    lookIdRef.current = null;
    setJoyActive(false);
    setJoyBaseOffset({ x: 0, y: 0 });
    setKnob({ x: 0, y: 0 });
    setStickSprinting(false);
    setSteerState('none');
    onInputRef.current({
      moveX: 0,
      moveY: 0,
      throttle: false,
      brake: false,
      steerLeft: false,
      steerRight: false,
      handbrake: false,
      sprint: false,
      jump: false,
      horn: false,
      boost: false,
      attack: false,
      aim: false,
    });
  }, [inVehicle, steerMode]);

  const updateJoy = (clientX: number, clientY: number) => {
    const origin = joyOriginRef.current;
    if (!origin) return;

    const maxR = 44;
    let dx = clientX - origin.x;
    let dy = clientY - origin.y;
    const dist = Math.hypot(dx, dy);

    if (inVehicle) {
      // Smooth horizontal steering stick with small deadzone
      const clampedX = Math.max(-maxR, Math.min(maxR, dx));
      setKnob({ x: clampedX, y: 0 });
      const normX = Math.abs(clampedX) / maxR;
      const deadX = 0.08;
      if (normX <= deadX) {
        onInputRef.current({ moveX: 0, moveY: 0 });
      } else {
        const mag = Math.pow((normX - deadX) / (1 - deadX), 1.05);
        onInputRef.current({ moveX: Math.sign(clampedX) * mag, moveY: 0 });
      }
      return;
    }

    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });

    const norm = Math.min(1, dist / maxR);
    const deadzone = 0.1;
    if (norm <= deadzone) {
      if (stickSprintRef.current) {
        stickSprintRef.current = false;
        setStickSprinting(false);
        syncSprint();
      }
      onInputRef.current({ moveX: 0, moveY: 0 });
      return;
    }

    const scaled = Math.pow((norm - deadzone) / (1 - deadzone), 1.1);
    const ux = dist > 0.001 ? dx / dist : 0;
    const uy = dist > 0.001 ? dy / dist : 0;
    const moveX = ux * scaled;
    const moveY = -uy * scaled;

    onInputRef.current({ moveX, moveY });

    // Auto-sprint when pushing thumbstick near the outer edge
    const wantAutoSprint = norm > 0.86 && -uy > -0.35;
    if (wantAutoSprint !== stickSprintRef.current) {
      stickSprintRef.current = wantAutoSprint;
      setStickSprinting(wantAutoSprint);
      syncSprint();
    }
  };

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (joyPointerIdRef.current !== null) return;
    const zone = joyZoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const restCx = rect.left + rect.width * 0.45;
    const restCy = rect.top + rect.height * 0.56;

    // Anchor dynamic stick where thumb lands, clamped comfortably inside the thumb zone
    const padMargin = 48;
    const anchorX = Math.max(rect.left + padMargin, Math.min(rect.right - padMargin, e.clientX));
    const anchorY = Math.max(rect.top + padMargin, Math.min(rect.bottom - padMargin, e.clientY));

    joyPointerIdRef.current = e.pointerId;
    joyOriginRef.current = { x: anchorX, y: anchorY };
    setJoyBaseOffset({ x: anchorX - restCx, y: anchorY - restCy });
    setJoyActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    releaseJoy();
  };

  // Seamless steering rocker so Android drivers can tap or slide smoothly between Left and Right
  const updateSteerFromX = (clientX: number) => {
    const pad = steerPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const mid = rect.left + rect.width * 0.5;
    const dead = 3;
    if (clientX < mid - dead) {
      if (steerStateRef.current !== 'left') pulseHaptic(6);
      steerStateRef.current = 'left';
      setSteerState('left');
      onInputRef.current({ steerLeft: true, steerRight: false });
    } else if (clientX > mid + dead) {
      if (steerStateRef.current !== 'right') pulseHaptic(6);
      steerStateRef.current = 'right';
      setSteerState('right');
      onInputRef.current({ steerLeft: false, steerRight: true });
    } else {
      steerStateRef.current = 'none';
      setSteerState('none');
      onInputRef.current({ steerLeft: false, steerRight: false });
    }
  };

  const handleSteerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (steerPointerIdRef.current !== null) return;
    steerPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    updateSteerFromX(e.clientX);
  };

  const handleSteerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    updateSteerFromX(e.clientX);
  };

  const handleSteerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (steerPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    releaseSteer();
  };

  const handleLookStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== null) return;
    lookIdRef.current = e.pointerId;
    lastLookRef.current = { x: e.clientX, y: e.clientY };

    const now = performance.now();
    const dt = now - lastLookTapRef.current.time;
    const dist = Math.hypot(e.clientX - lastLookTapRef.current.x, e.clientY - lastLookTapRef.current.y);
    if (dt < 280 && dist < 30 && onRecenterCameraRef.current) {
      pulseHaptic(8);
      onRecenterCameraRef.current();
      lastLookTapRef.current = { time: 0, x: 0, y: 0 };
    } else {
      lastLookTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastLookRef.current.x;
    const dy = e.clientY - lastLookRef.current.y;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    if (Math.abs(dx) < 120 && Math.abs(dy) < 120) {
      onRotateCameraRef.current(dx * 1.25, dy * 1.05);
    }
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== e.pointerId) return;
    lookIdRef.current = null;
  };

  const handleRunBtnChange = useCallback(
    (active: boolean) => {
      runButtonSprintRef.current = active;
      syncSprint();
    },
    [syncSprint]
  );

  const handleAimDrag = useCallback((dx: number, dy: number) => {
    onRotateCameraRef.current(dx * 1.2, dy * 1.0);
  }, []);

  const useJoystick = !inVehicle || steerMode === 'joystick';
  const surfaceBg = { backgroundColor: 'rgba(11, 15, 20, 0.78)' };
  const strongBg = { backgroundColor: 'rgba(11, 15, 20, 0.88)' };

  return (
    <>
      {/* Full-viewport open-area touch camera look zone (z-9, beneath z-10 HUD & thumb controls) */}
      <div
        onPointerDown={handleLookStart}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
        onLostPointerCapture={releaseLook}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Touch Look Camera Area"
        className="fixed inset-0 z-[9] touch-none select-none"
      />

      <div
        className="fixed inset-x-0 bottom-0 z-10 pointer-events-none flex items-end justify-between gap-1.5 min-[440px]:gap-2"
        style={{
          paddingLeft: 'max(0.6rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.6rem, env(safe-area-inset-right))',
          paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* LEFT THUMB ZONE: Floating/Dynamic Analog Stick OR Seamless Steer Rocker */}
        {useJoystick ? (
          <div
            ref={joyZoneRef}
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            onLostPointerCapture={releaseJoy}
            onContextMenu={(e) => e.preventDefault()}
            aria-label={inVehicle ? 'Steering Stick' : 'Movement Joystick'}
            className="pointer-events-auto relative w-36 h-36 min-[440px]:w-44 min-[440px]:h-44 touch-none select-none shrink-0"
          >
            <div
              className={`absolute left-[45%] top-[56%] -translate-x-1/2 -translate-y-1/2 w-24 h-24 min-[440px]:w-28 min-[440px]:h-28 rounded-full border-2 flex items-center justify-center transition-colors ${
                stickSprinting
                  ? 'border-[#f5b31a] shadow-[0_0_16px_rgba(245,179,26,0.35)]'
                  : joyActive
                    ? 'border-white/45'
                    : 'border-white/25'
              }`}
              style={{
                ...surfaceBg,
                transform: `translate(calc(-50% + ${joyBaseOffset.x}px), calc(-50% + ${joyBaseOffset.y}px))`,
              }}
            >
              {!inVehicle ? (
                <>
                  <span className="absolute top-1.5 text-[9px] font-bold tracking-wider text-white/35">
                    {stickSprinting ? 'RUN' : '·'}
                  </span>
                  <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-white/25" />
                  <span className="absolute left-2 w-1 h-1 rounded-full bg-white/25" />
                  <span className="absolute right-2 w-1 h-1 rounded-full bg-white/25" />
                </>
              ) : (
                <div className="absolute inset-x-3 h-0.5 bg-white/15 rounded-full" />
              )}

              <div
                className={`w-11 h-11 min-[440px]:w-12 min-[440px]:h-12 rounded-full border shadow-lg ${
                  stickSprinting
                    ? 'bg-[#f5b31a] border-white/80'
                    : joyActive
                      ? 'bg-[#f5b31a]/95 border-white/60'
                      : 'bg-[#f5b31a]/75 border-white/40'
                }`}
                style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
              />
            </div>
          </div>
        ) : (
          <div
            ref={steerPadRef}
            onPointerDown={handleSteerDown}
            onPointerMove={handleSteerMove}
            onPointerUp={handleSteerUp}
            onPointerCancel={handleSteerUp}
            onLostPointerCapture={releaseSteer}
            onContextMenu={(e) => e.preventDefault()}
            className="pointer-events-auto flex items-center gap-2 touch-none select-none pb-1 shrink-0"
          >
            <div
              role="button"
              aria-label="Steer Left"
              aria-pressed={steerState === 'left'}
              className={`w-[62px] h-[68px] min-[440px]:w-[72px] min-[440px]:h-[74px] rounded-xl border-2 flex items-center justify-center transition-colors ${
                steerState === 'left'
                  ? 'bg-[#f5b31a] border-[#fff4d4] text-[#11151b] scale-95'
                  : 'border-white/30 text-[#f7f2e8]'
              }`}
              style={steerState === 'left' ? undefined : surfaceBg}
            >
              <ArrowLeft className="w-7 h-7 min-[440px]:w-8 min-[440px]:h-8" />
            </div>
            <div
              role="button"
              aria-label="Steer Right"
              aria-pressed={steerState === 'right'}
              className={`w-[62px] h-[68px] min-[440px]:w-[72px] min-[440px]:h-[74px] rounded-xl border-2 flex items-center justify-center transition-colors ${
                steerState === 'right'
                  ? 'bg-[#f5b31a] border-[#fff4d4] text-[#11151b] scale-95'
                  : 'border-white/30 text-[#f7f2e8]'
              }`}
              style={steerState === 'right' ? undefined : surfaceBg}
            >
              <ArrowRight className="w-7 h-7 min-[440px]:w-8 min-[440px]:h-8" />
            </div>
          </div>
        )}

        {/* RIGHT THUMB ZONE: Action Cluster (On Foot) OR Pedals + Compact Telemetry (Driving) */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {inVehicle ? (
            <>
              {/* Compact mobile vehicle telemetry + utility strip */}
              <div className="flex items-center gap-1.5">
                <div
                  className="hud-bevel px-2 py-1 flex items-baseline gap-1.5"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  <span className="text-[11px] font-bold text-[#e0aa28]">G{gearLabel}</span>
                  <span className="text-base min-[440px]:text-lg font-black tabular-nums leading-none text-[#f4efe6]">{speedKmh}</span>
                  <span className="text-[9px] font-bold text-[#c7beae]">KMH</span>
                </div>

                {onCycleRadio && radioStationLabel && (
                  <TapControlButton
                    onTap={onCycleRadio}
                    hapticMs={6}
                    ariaLabel="Cycle Radio Station"
                    className="h-9 px-2 rounded-lg border border-white/25 flex items-center gap-1 text-[11px] font-bold text-[#f5b31a]"
                    style={surfaceBg}
                  >
                    <Radio className="w-3.5 h-3.5 shrink-0" />
                    <span className="max-w-[54px] min-[440px]:max-w-[70px] truncate">{radioStationLabel}</span>
                  </TapControlButton>
                )}

                {onToggleSteerMode && (
                  <TapControlButton
                    onTap={onToggleSteerMode}
                    hapticMs={8}
                    ariaLabel="Toggle Steering Mode"
                    title="Switch Steering Buttons / Stick"
                    className="h-9 px-2 rounded-lg border border-white/25 flex items-center gap-1 text-[11px] font-bold text-[#f7f2e8]"
                    style={surfaceBg}
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{steerMode === 'joystick' ? 'STK' : 'BTN'}</span>
                  </TapControlButton>
                )}

                <TapControlButton
                  onTap={onCycleCamera}
                  hapticMs={6}
                  ariaLabel="Cycle Camera View"
                  className="w-9 h-9 rounded-lg border border-white/25 flex items-center justify-center text-[#f7f2e8]"
                  style={surfaceBg}
                >
                  <Camera className="w-4 h-4" />
                </TapControlButton>
              </div>

              {/* Driving Utility + Pedals */}
              <div className="flex items-end gap-1.5 min-[440px]:gap-2">
                <div className="flex flex-col items-center gap-2">
                  <TapControlButton
                    onTap={onInteract}
                    hapticMs={12}
                    ariaLabel="Exit Vehicle"
                    className="w-11 h-11 min-[440px]:w-12 min-[440px]:h-12 rounded-full border-2 border-[#f5b31a]/80 flex items-center justify-center text-[#f5b31a]"
                    style={strongBg}
                  >
                    <Car className="w-5 h-5" />
                  </TapControlButton>
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ horn: active })}
                    hapticMs={6}
                    ariaLabel="Horn"
                    className="w-11 h-11 min-[440px]:w-12 min-[440px]:h-12 rounded-full border border-white/30 flex items-center justify-center text-[#f5b31a]"
                    activeClassName="bg-[#f5b31a] !text-[#11151b] scale-95"
                    style={surfaceBg}
                  >
                    <Megaphone className="w-5 h-5" />
                  </HoldControlButton>
                </div>

                <div className="flex flex-col gap-2">
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ handbrake: active })}
                    hapticMs={8}
                    ariaLabel="Handbrake Drift"
                    className="w-14 min-[440px]:w-16 h-10 min-[440px]:h-11 rounded-lg border-2 border-[#f5b31a]/60 flex items-center justify-center text-xs font-bold tracking-wide text-[#fde68a]"
                    activeClassName="!bg-[#f5b31a] !text-[#11151b] scale-95"
                    style={surfaceBg}
                  >
                    DRIFT
                  </HoldControlButton>
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ brake: active })}
                    hapticMs={8}
                    ariaLabel="Brake"
                    className="w-14 min-[440px]:w-16 h-14 min-[440px]:h-16 rounded-xl border-2 border-[#ef4444]/65 flex flex-col items-center justify-center text-[#fca5a5]"
                    activeClassName="!bg-[#ef4444] !text-white scale-95"
                    style={surfaceBg}
                  >
                    <ArrowDown className="w-6 h-6" />
                    <span className="text-[9px] font-bold tracking-wider">REV</span>
                  </HoldControlButton>
                </div>

                <div className="flex flex-col gap-2">
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ boost: active })}
                    hapticMs={12}
                    ariaLabel="Sport Boost"
                    className="w-[66px] min-[440px]:w-[74px] h-10 min-[440px]:h-11 rounded-lg border-2 border-[#38bdf8]/65 flex items-center justify-center gap-1 text-xs font-bold tracking-wide text-[#bae6fd]"
                    activeClassName="!bg-[#38bdf8] !text-[#0b141a] scale-95"
                    style={surfaceBg}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    NOS
                  </HoldControlButton>
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ throttle: active })}
                    hapticMs={6}
                    ariaLabel="Accelerate"
                    className="w-[66px] min-[440px]:w-[74px] h-[80px] min-[440px]:h-[88px] rounded-xl border-2 border-[#22c55e]/75 flex flex-col items-center justify-center text-[#86efac]"
                    activeClassName="!bg-[#22c55e] !text-[#08130d] scale-95"
                    style={strongBg}
                  >
                    <ArrowUp className="w-7 h-7" />
                    <span className="text-[10px] font-bold tracking-wider">GAS</span>
                  </HoldControlButton>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Top On-Foot Row: Weapon + Ammo + Reload + Camera */}
              <div className="flex items-center gap-2">
                {onToggleWeapon && (
                  <TapControlButton
                    onTap={onToggleWeapon}
                    hapticMs={8}
                    ariaLabel="Switch Weapon"
                    className="h-10 min-[440px]:h-11 px-2.5 min-[440px]:px-3 rounded-lg border border-white/30 flex items-center gap-1.5 text-xs font-bold text-[#f5b31a]"
                    style={strongBg}
                  >
                    {weaponId === 'pistol' ? <Crosshair className="w-4 h-4" /> : <Hand className="w-4 h-4" />}
                    <span className="font-mono tabular-nums text-[#f7f2e8]">
                      {weaponId === 'pistol' ? `${ammoInMag}/${reserveAmmo}` : 'FIST'}
                    </span>
                  </TapControlButton>
                )}
                {weaponId === 'pistol' && onReload && (
                  <TapControlButton
                    onTap={onReload}
                    hapticMs={8}
                    ariaLabel="Reload"
                    className="w-10 h-10 min-[440px]:w-11 min-[440px]:h-11 rounded-lg border border-white/30 flex items-center justify-center text-[#f7f2e8]"
                    style={surfaceBg}
                  >
                    <RotateCw className={`w-4 h-4 ${isReloading ? 'animate-spin' : ''}`} />
                  </TapControlButton>
                )}
                <TapControlButton
                  onTap={onCycleCamera}
                  hapticMs={6}
                  ariaLabel="Cycle Camera View"
                  className="w-10 h-10 min-[440px]:w-11 min-[440px]:h-11 rounded-lg border border-white/30 flex items-center justify-center text-[#f7f2e8]"
                  style={surfaceBg}
                >
                  <Camera className="w-4 h-4" />
                </TapControlButton>
              </div>

              {/* Main On-Foot Thumb Arc */}
              <div className="flex items-end gap-2">
                {(canEnter || canInteract) && (
                  <TapControlButton
                    onTap={onInteract}
                    hapticMs={12}
                    ariaLabel={canEnter ? 'Enter Vehicle' : 'Interact'}
                    className="w-12 h-12 min-[440px]:w-14 min-[440px]:h-14 rounded-full border-2 border-[#f5b31a] flex items-center justify-center text-[#f5b31a] shadow-[0_0_12px_rgba(245,179,26,0.3)]"
                    style={strongBg}
                  >
                    {canEnter ? <Car className="w-6 h-6" /> : <MessageSquare className="w-5 h-5" />}
                  </TapControlButton>
                )}

                <HoldControlButton
                  onActiveChange={(active) => onInputRef.current({ aim: active })}
                  onDrag={handleAimDrag}
                  hapticMs={6}
                  ariaLabel={weaponId === 'pistol' ? 'Aim' : 'Block'}
                  className="w-12 h-12 min-[440px]:w-14 min-[440px]:h-14 rounded-full border-2 border-[#38bdf8]/65 flex flex-col items-center justify-center text-[#bae6fd]"
                  activeClassName="!bg-[#38bdf8] !text-[#0b141a] scale-95"
                  style={surfaceBg}
                >
                  {weaponId === 'pistol' ? <Crosshair className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
                  <span className="text-[9px] font-bold tracking-wider mt-0.5">
                    {weaponId === 'pistol' ? 'AIM' : 'BLK'}
                  </span>
                </HoldControlButton>

                <div className="flex flex-col gap-2">
                  <HoldControlButton
                    onActiveChange={handleRunBtnChange}
                    hapticMs={6}
                    ariaLabel="Run"
                    className="w-12 min-[440px]:w-14 h-10 min-[440px]:h-11 rounded-lg border border-white/30 flex items-center justify-center text-xs font-bold text-[#f7f2e8]"
                    activeClassName="!bg-[#f5b31a] !text-[#11151b] scale-95"
                    style={surfaceBg}
                  >
                    RUN
                  </HoldControlButton>
                  <HoldControlButton
                    onActiveChange={(active) => onInputRef.current({ jump: active })}
                    hapticMs={8}
                    ariaLabel="Jump"
                    className="w-12 min-[440px]:w-14 h-11 min-[440px]:h-12 rounded-lg border border-white/30 flex items-center justify-center text-xs font-bold text-[#f7f2e8]"
                    activeClassName="!bg-[#f5b31a] !text-[#11151b] scale-95"
                    style={surfaceBg}
                  >
                    JUMP
                  </HoldControlButton>
                </div>

                {/* Primary Attack/Fire button also lets thumb drag to aim while firing */}
                <HoldControlButton
                  onActiveChange={(active) => onInputRef.current({ attack: active })}
                  onDrag={handleAimDrag}
                  hapticMs={12}
                  ariaLabel={weaponId === 'pistol' ? 'Shoot' : 'Attack'}
                  className="w-[68px] h-[68px] min-[440px]:w-[76px] min-[440px]:h-[76px] rounded-full border-2 border-[#ef4444]/85 flex flex-col items-center justify-center text-xs font-black tracking-wider text-[#fca5a5] shadow-lg"
                  activeClassName="!bg-[#ef4444] !text-white scale-95"
                  style={strongBg}
                >
                  {weaponId === 'pistol' ? (
                    <>
                      <Crosshair className="w-5 h-5 mb-0.5" />
                      <span>FIRE</span>
                    </>
                  ) : (
                    <span>HIT</span>
                  )}
                </HoldControlButton>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
