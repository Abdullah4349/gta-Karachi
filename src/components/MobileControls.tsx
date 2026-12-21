import { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, Car, Crosshair, Hand, Megaphone, MessageSquare, RotateCw, Shield } from 'lucide-react';
import { MobileSteerMode, VirtualInputState, WeaponId } from '../game/types';

interface MobileControlsProps {
  inVehicle: boolean;
  steerMode: MobileSteerMode;
  onInput: (patch: Partial<VirtualInputState>) => void;
  onInteract: () => void;
  onRotateCamera: (dx: number, dy: number) => void;
  onCycleCamera: () => void;
  canEnter: boolean;
  canInteract?: boolean;
  weaponId?: WeaponId;
  isReloading?: boolean;
  onToggleWeapon?: () => void;
  onReload?: () => void;
}

export function MobileControls({
  inVehicle,
  steerMode,
  onInput,
  onInteract,
  onRotateCamera,
  onCycleCamera,
  canEnter,
  canInteract,
  weaponId = 'unarmed',
  isReloading = false,
  onToggleWeapon,
  onReload,
}: MobileControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const touchIdRef = useRef<number | null>(null);

  const lookIdRef = useRef<number | null>(null);
  const lastLookRef = useRef({ x: 0, y: 0 });

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchIdRef.current !== null) return;
    touchIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchIdRef.current !== e.pointerId) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (touchIdRef.current !== e.pointerId) return;
    touchIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onInput({ moveX: 0, moveY: 0 });
  };

  const updateJoy = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    onInput({ moveX: dx / maxR, moveY: -dy / maxR });
  };

  const handleLookStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== null) return;
    lookIdRef.current = e.pointerId;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lastLookRef.current.x;
    const dy = e.clientY - lastLookRef.current.y;
    lastLookRef.current = { x: e.clientX, y: e.clientY };
    onRotateCamera(dx * 1.15, dy * 1.05);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookIdRef.current !== e.pointerId) return;
    lookIdRef.current = null;
  };

  const useJoystick = !inVehicle || steerMode === 'joystick';
  const btnStyle = { backgroundColor: 'rgba(11,15,20,0.78)' };

  return (
    <>
      {/* Dedicated right-side multi-touch camera look zone */}
      <div
        onPointerDown={handleLookStart}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
        aria-label="Touch Look Camera Area"
        className="fixed top-16 bottom-28 right-0 w-1/2 z-[9] touch-none"
      />

      <div className="fixed inset-x-0 bottom-0 z-10 pointer-events-none flex items-end justify-between px-4 pb-5">
        {/* Left side: Virtual Joystick or Steering Pads */}
        {useJoystick ? (
          <div
            ref={padRef}
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            className="pointer-events-auto relative w-28 h-28 rounded-full border border-white/25 touch-none flex items-center justify-center"
            style={btnStyle}
          >
            <div
              className="w-12 h-12 rounded-full bg-[#f5b31a]/85 border border-white/40"
              style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
            />
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-3">
            <button
              onPointerDown={() => onInput({ steerLeft: true })}
              onPointerUp={() => onInput({ steerLeft: false })}
              onPointerCancel={() => onInput({ steerLeft: false })}
              aria-label="Steer Left"
              className="w-16 h-16 rounded-full border border-white/25 flex items-center justify-center text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
              style={btnStyle}
            >
              <ArrowLeft className="w-7 h-7" />
            </button>
            <button
              onPointerDown={() => onInput({ steerRight: true })}
              onPointerUp={() => onInput({ steerRight: false })}
              onPointerCancel={() => onInput({ steerRight: false })}
              aria-label="Steer Right"
              className="w-16 h-16 rounded-full border border-white/25 flex items-center justify-center text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
              style={btnStyle}
            >
              <ArrowRight className="w-7 h-7" />
            </button>
          </div>
        )}

        {/* Right side: Pedals / Drift / Jump / Enter-Exit / Camera / Horn */}
        <div className="pointer-events-auto flex items-end gap-2.5">
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={onCycleCamera}
              aria-label="Cycle Camera View"
              className="w-12 h-12 rounded-full border border-white/25 flex items-center justify-center text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
              style={btnStyle}
            >
              <Camera className="w-5 h-5" />
            </button>
            {inVehicle && (
              <button
                onPointerDown={() => onInput({ horn: true })}
                onPointerUp={() => onInput({ horn: false })}
                onPointerCancel={() => onInput({ horn: false })}
                aria-label="Horn"
                className="w-12 h-12 rounded-full border border-white/25 flex items-center justify-center text-[#f5b31a] active:scale-95 touch-none"
                style={btnStyle}
              >
                <Megaphone className="w-5 h-5" />
              </button>
            )}
          </div>

          {(inVehicle || canEnter || canInteract) && (
            <button
              onClick={onInteract}
              aria-label={inVehicle ? 'Exit Vehicle' : canEnter ? 'Enter Vehicle' : 'Interact'}
              className="w-14 h-14 rounded-full border border-[#f5b31a]/75 flex items-center justify-center text-[#f5b31a] active:scale-95 touch-none"
              style={{ backgroundColor: 'rgba(11,15,20,0.88)' }}
            >
              {inVehicle || canEnter ? <Car className="w-6 h-6" /> : <MessageSquare className="w-5 h-5" />}
            </button>
          )}

          {!inVehicle ? (
            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-2">
                {onToggleWeapon && (
                  <button
                    onClick={onToggleWeapon}
                    aria-label="Switch Weapon"
                    className="w-12 h-11 rounded-md border border-white/25 flex items-center justify-center text-[#f5b31a] active:scale-95 touch-none"
                    style={btnStyle}
                  >
                    {weaponId === 'pistol' ? <Crosshair className="w-5 h-5" /> : <Hand className="w-5 h-5" />}
                  </button>
                )}
                {weaponId === 'pistol' && onReload && (
                  <button
                    onClick={onReload}
                    aria-label="Reload"
                    className="w-12 h-11 rounded-md border border-white/25 flex items-center justify-center text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
                    style={btnStyle}
                  >
                    <RotateCw className={`w-4 h-4 ${isReloading ? 'animate-spin' : ''}`} />
                  </button>
                )}
                <button
                  onPointerDown={() => onInput({ aim: true })}
                  onPointerUp={() => onInput({ aim: false })}
                  onPointerCancel={() => onInput({ aim: false })}
                  aria-label={weaponId === 'pistol' ? 'Aim' : 'Block'}
                  className="w-12 h-11 rounded-md border border-[#38bdf8]/55 flex items-center justify-center text-[#bae6fd] active:bg-[#38bdf8] active:text-[#0b141a] touch-none"
                  style={btnStyle}
                >
                  {weaponId === 'pistol' ? <Crosshair className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
                </button>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  onPointerDown={() => onInput({ sprint: true })}
                  onPointerUp={() => onInput({ sprint: false })}
                  onPointerCancel={() => onInput({ sprint: false })}
                  className="px-3.5 h-11 rounded-md border border-white/25 text-xs font-semibold text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
                  style={btnStyle}
                >
                  Run
                </button>
                <button
                  onPointerDown={() => onInput({ jump: true })}
                  onPointerUp={() => onInput({ jump: false })}
                  onPointerCancel={() => onInput({ jump: false })}
                  className="px-3.5 h-11 rounded-md border border-white/25 text-xs font-semibold text-[#f7f2e8] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
                  style={btnStyle}
                >
                  Jump
                </button>
                <button
                  onPointerDown={() => onInput({ attack: true })}
                  onPointerUp={() => onInput({ attack: false })}
                  onPointerCancel={() => onInput({ attack: false })}
                  aria-label={weaponId === 'pistol' ? 'Shoot' : 'Attack'}
                  className="w-16 h-16 rounded-full border border-[#ef4444]/75 flex items-center justify-center text-xs font-bold text-[#fca5a5] active:bg-[#ef4444] active:text-white touch-none"
                  style={{ backgroundColor: 'rgba(11,15,20,0.88)' }}
                >
                  {weaponId === 'pistol' ? 'FIRE' : 'HIT'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-2">
                <button
                  onPointerDown={() => onInput({ handbrake: true })}
                  onPointerUp={() => onInput({ handbrake: false })}
                  onPointerCancel={() => onInput({ handbrake: false })}
                  aria-label="Handbrake Drift"
                  className="w-14 h-11 rounded-md border border-[#f5b31a]/50 flex items-center justify-center text-[11px] font-semibold text-[#fde68a] active:bg-[#f5b31a] active:text-[#11151b] touch-none"
                  style={btnStyle}
                >
                  Drift
                </button>
                <button
                  onPointerDown={() => onInput({ brake: true })}
                  onPointerUp={() => onInput({ brake: false })}
                  onPointerCancel={() => onInput({ brake: false })}
                  aria-label="Brake"
                  className="w-14 h-14 rounded-md border border-[#ef4444]/55 flex items-center justify-center text-[#fca5a5] active:bg-[#ef4444] active:text-white touch-none"
                  style={btnStyle}
                >
                  <ArrowDown className="w-6 h-6" />
                </button>
              </div>
              <button
                onPointerDown={() => onInput({ throttle: true })}
                onPointerUp={() => onInput({ throttle: false })}
                onPointerCancel={() => onInput({ throttle: false })}
                aria-label="Accelerate"
                className="w-16 h-20 rounded-md border border-[#22c55e]/60 flex items-center justify-center text-[#86efac] active:bg-[#22c55e] active:text-[#0b1410] touch-none"
                style={btnStyle}
              >
                <ArrowUp className="w-7 h-7" />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
