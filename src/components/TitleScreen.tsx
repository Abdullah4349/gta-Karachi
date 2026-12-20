import { Play } from 'lucide-react';

interface TitleScreenProps {
  onStart: () => void;
  hasProgress: boolean;
  money: number;
  completedMissions: number;
  totalMissions: number;
}

export function TitleScreen({ onStart, hasProgress, money, completedMissions, totalMissions }: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none">
      {/* Subtle scrim on left side only so live 3D Empress Market shines clearly */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'linear-gradient(105deg, rgba(11,15,20,0.82) 0%, rgba(11,15,20,0.48) 38%, rgba(11,15,20,0.08) 72%, rgba(11,15,20,0.38) 100%)',
        }}
      />

      {/* Top quiet brand metadata line */}
      <div className="relative z-10 flex items-center justify-between text-xs tracking-wide text-[#e8dcc7]/85">
        <span>Saddar · Empress Market · Mazar-e-Quaid · Sea View</span>
        <span className="font-mono tabular-nums text-[#f5b31a]">
          {hasProgress ? `Rs. ${money.toLocaleString()} · ${completedMissions}/${totalMissions} Missions` : 'Karachi Open World'}
        </span>
      </div>

      {/* Main focal lockup */}
      <div className="relative z-10 max-w-xl my-auto">
        <svg
          viewBox="0 0 560 156"
          className="w-[min(86vw,500px)] h-auto drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
          aria-label="GTA Karachi"
          role="img"
        >
          <defs>
            <linearGradient id="gkGold" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffe29a" />
              <stop offset="55%" stopColor="#f5a623" />
              <stop offset="100%" stopColor="#c86b14" />
            </linearGradient>
          </defs>
          {/* Decorative truck-art chevron accent bar */}
          <rect x="4" y="14" width="12" height="124" fill="#168a5b" />
          <rect x="20" y="14" width="4" height="124" fill="#f5b31a" />
          <text
            x="38"
            y="62"
            fill="#f7f2e8"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="800"
            fontSize="56"
            letterSpacing="6"
          >
            GTA
          </text>
          <text
            x="148"
            y="62"
            fill="#e2d6c1"
            fontFamily="'Plus Jakarta Sans', sans-serif"
            fontWeight="600"
            fontSize="26"
            letterSpacing="2"
          >
            جی ٹی اے کراچی
          </text>
          <text
            x="36"
            y="134"
            fill="url(#gkGold)"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="800"
            fontSize="88"
            letterSpacing="4"
          >
            KARACHI
          </text>
        </svg>

        <p className="mt-4 max-w-md text-sm md:text-[15px] leading-relaxed text-[#ece3d2]/90">
          Drive the Suzuki Mehran, Qingqi rickshaw, Honda CD 70, Corolla, Civic, and W-11 bus across Saddar, Burns Road, Shahrah-e-Faisal, and Clifton Sea View.
        </p>

        <div className="mt-7 flex items-center gap-4 pointer-events-auto">
          <button
            onClick={onStart}
            className="inline-flex items-center gap-2.5 bg-[#f5a623] hover:bg-[#ffba42] active:scale-[0.98] text-[#11151b] font-semibold px-7 py-3.5 text-sm md:text-base rounded-md transition-transform cursor-pointer whitespace-nowrap shadow-[0_8px_24px_rgba(245,166,35,0.28)]"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{hasProgress ? 'Continue in Saddar' : 'Start Game'}</span>
          </button>
        </div>
      </div>

      {/* Bottom single-line flat control hint */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#e5d9c3]/80">
        <span>WASD Move / Drive · Space Jump / Handbrake · F Enter Vehicle · H Horn · Drag Camera · Esc Pause</span>
        <span className="hidden sm:inline text-[#d4c5aa]/70">Touch controls ready on mobile landscape</span>
      </div>
    </div>
  );
}
