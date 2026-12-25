interface TitleScreenProps {
  onStart: () => void;
  hasProgress: boolean;
  money: number;
  completedMissions: number;
  totalMissions: number;
}

export function TitleScreen({ onStart, hasProgress, money }: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none">
      {/* Subtle directional dark edge scrim so the live 3D Karachi street fills the frame */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'linear-gradient(100deg, rgba(10,11,12,0.82) 0%, rgba(10,11,12,0.44) 40%, rgba(10,11,12,0.06) 76%, rgba(10,11,12,0.34) 100%)',
        }}
      />

      {/* Top quiet location strip */}
      <div className="relative z-10 flex items-center justify-between text-xs uppercase tracking-[0.18em] text-[#d8ccb8]/85 font-[var(--font-display)] hud-stroke-sm">
        <span>Saddar · Burns Road · Lyari · Clifton · Port</span>
        {hasProgress && (
          <span className="font-mono tabular-nums text-[#4fa85e]">Rs. {money.toLocaleString()}</span>
        )}
      </div>

      {/* Heavy worn original Karachi Streets wordmark directly over live 3D world */}
      <div className="relative z-10 max-w-xl my-auto">
        <div className="mb-1 text-base md:text-lg tracking-[0.22em] text-[#d99b2b] font-bold hud-stroke-sm">
          کراچی سٹریٹس
        </div>
        <h1
          className="font-black uppercase leading-[0.86] tracking-[0.04em] text-[#ebe3d4] hud-stroke"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(3.6rem, 11vw, 7.2rem)',
          }}
        >
          Karachi
          <br />
          <span className="text-[#d99b2b]">Streets</span>
        </h1>

        <p className="mt-4 max-w-md text-sm md:text-[15px] leading-snug text-[#ddd2bf]/90 hud-stroke-sm">
          Drive the Khyber 800, Qingqi rickshaw, Commuter 70, Indus Classic, Clifton RS, and W-11 coach through Saddar bazaars, Lyari lanes, Clifton Sea View, and the docks.
        </p>

        <div className="mt-7 pointer-events-auto">
          <button
            onClick={onStart}
            className="inline-flex items-center gap-3 px-8 py-3.5 text-lg font-black uppercase tracking-[0.16em] text-[#0c0e10] bg-[#d99b2b] hover:bg-[#e7ad3e] active:translate-y-[1px] border-2 border-[#08090a] shadow-[0_4px_0_#08090a,inset_0_1px_0_rgba(255,245,210,0.45)] cursor-pointer transition-colors"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <svg viewBox="0 0 16 16" className="w-4 h-4 fill-current" aria-hidden="true">
              <path d="M3 2l11 6-11 6z" />
            </svg>
            <span>{hasProgress ? 'Continue' : 'Start'}</span>
          </button>
        </div>
      </div>

      {/* Bottom single-line control hint */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.12em] text-[#cfc3ae]/80 hud-stroke-sm font-mono">
        <span>WASD Move / Drive · Space Jump / Drift · F Vehicle · LMB Fire · RMB Aim · M Map · Esc Pause</span>
      </div>
    </div>
  );
}
