import React, { useEffect } from 'react';

interface TitleScreenProps {
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onStart }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10 pointer-events-none">
      {/* Upper-Left Calm Sky Negative Space Lockup */}
      <div className="max-w-lg pt-2 sm:pt-4 pointer-events-auto">
        {/* Bespoke Inline SVG Title Emblem */}
        <svg
          viewBox="0 0 640 156"
          className="w-80 sm:w-[520px] h-auto drop-shadow-[0_6px_18px_rgba(12,24,38,0.55)]"
          aria-label="Rei da Pipa 3D"
          role="img"
        >
          {/* Warm Sun Disc & Diamond Kite Crest */}
          <circle cx="56" cy="76" r="40" fill="#F59E0B" stroke="#182230" strokeWidth="4" />
          <polygon
            points="56,22 86,62 56,128 26,62"
            fill="#EF4444"
            stroke="#182230"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <polygon points="56,22 86,62 56,62" fill="#FACC15" />
          <polygon points="56,22 26,62 56,62" fill="#22C55E" />
          <line x1="56" y1="22" x2="56" y2="128" stroke="#182230" strokeWidth="3" />
          <path d="M26,62 Q56,50 86,62" fill="none" stroke="#182230" strokeWidth="3" />

          {/* Title Typography */}
          <text
            x="114"
            y="68"
            fill="#FFFBEB"
            stroke="#152232"
            strokeWidth="7"
            paintOrder="stroke fill"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontWeight="900"
            fontSize="44"
            letterSpacing="1"
          >
            REI DA PIPA
          </text>
          <text
            x="116"
            y="108"
            fill="#FACC15"
            stroke="#152232"
            strokeWidth="6"
            paintOrder="stroke fill"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontWeight="900"
            fontSize="24"
            letterSpacing="2"
          >
            3D · MORRO DA PEDRA GRANDE
          </text>
          <text
            x="116"
            y="136"
            fill="#E2E8F0"
            stroke="#152232"
            strokeWidth="4"
            paintOrder="stroke fill"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontWeight="700"
            fontSize="14"
            letterSpacing="1.5"
          >
            COMUNIDADE · FÍSICA DE VOO E RABIOLA
          </text>
        </svg>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="px-7 py-3.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] active:translate-y-0.5 text-[#131E29] font-black text-base tracking-wide shadow-[0_6px_0_#92400E,0_12px_24px_rgba(0,0,0,0.4)] border-2 border-[#131E29] transition-transform cursor-pointer"
          >
            EMPINAR PIPA
          </button>
        </div>
      </div>

      {/* Single Flat Borderless Control Hint Line */}
      <div className="w-full text-center pb-1">
        <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#FFFBEB] [text-shadow:0_2px_6px_rgba(10,18,28,0.95)]">
          WASD Mover · Esq: Desbique/Puxão · Dir: Girar/Parar · Scroll ↓ Linha · R/E Pegar/Lançar
        </p>
      </div>
    </div>
  );
};
