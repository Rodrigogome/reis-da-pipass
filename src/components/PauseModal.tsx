import React from 'react';
import type { GameSettings } from '../game/types';

interface PauseModalProps {
  settings: GameSettings;
  onResume: () => void;
  onResetPosition: () => void;
  onReturnTitle: () => void;
  onChangeSensitivity: (val: number) => void;
  onToggleMute: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  settings,
  onResume,
  onResetPosition,
  onReturnTitle,
  onChangeSensitivity,
  onToggleMute,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0D1620]/65"
      role="dialog"
      aria-modal="true"
      aria-label="Jogo Pausado"
    >
      <div className="w-full max-w-sm rounded-xl bg-[#162230] border-2 border-[#EAB308] p-6 shadow-[0_20px_50px_rgba(0,0,0,0.65)] text-[#FFFBEB]">
        <div className="text-center mb-5">
          <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FACC15]">
            Rei da Pipa 3D
          </div>
          <h2 className="text-2xl font-black tracking-tight mt-0.5">JOGO PAUSADO</h2>
        </div>

        {/* Settings Controls */}
        <div className="space-y-4 mb-6 p-3.5 rounded-lg bg-[#0F1823] border border-[#334155]">
          <div>
            <div className="flex justify-between text-xs font-bold mb-1.5">
              <span>Sensibilidade da Câmera</span>
              <span className="tabular-nums text-[#FACC15]">
                {settings.sensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min="0.4"
              max="2.2"
              step="0.1"
              value={settings.sensitivity}
              onChange={(e) => onChangeSensitivity(parseFloat(e.target.value))}
              aria-label="Sensibilidade da câmera"
              className="w-full accent-[#EAB308] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Efeitos Sonoros</span>
            <button
              type="button"
              onClick={onToggleMute}
              className="px-3 py-1 rounded text-xs font-extrabold bg-[#1E2F42] hover:bg-[#2A4058] border border-[#475569] text-[#FFFBEB] cursor-pointer"
            >
              {settings.muted ? 'Desligado' : 'Ligado'}
            </button>
          </div>
        </div>

        {/* Primary Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="w-full py-3 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#131E29] font-black text-sm tracking-wide border-2 border-[#131E29] cursor-pointer"
          >
            CONTINUAR
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetPosition();
            }}
            className="w-full py-2.5 rounded-lg bg-[#1E2F42] hover:bg-[#293E56] text-[#FFFBEB] font-bold text-sm border border-[#475569] cursor-pointer"
          >
            Reiniciar Posição no Bairro
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnTitle();
            }}
            className="w-full py-2.5 rounded-lg bg-transparent hover:bg-[#1E2F42] text-[#CBD5E1] font-bold text-sm border border-[#334155] cursor-pointer"
          >
            Tela Inicial
          </button>
        </div>
      </div>
    </div>
  );
};
