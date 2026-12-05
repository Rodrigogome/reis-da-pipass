import React, { useEffect, useState } from 'react';
import { getBikeShopList, type BikeId, type BikeModelSpec } from '../game/bikeCatalog';
import type { BuyBikeResult, InventoryState } from '../game/kiteInventory';

interface BikeShopModalProps {
  inventory: InventoryState;
  onBuyBike: (bikeId: BikeId) => BuyBikeResult;
  onEquipBike: (bikeId: BikeId) => void;
  onClose: () => void;
}

function BikeIllustration({ spec }: { spec: BikeModelSpec }) {
  return (
    <svg width="112" height="68" viewBox="0 0 112 68" fill="none" aria-hidden="true">
      {/* Rear & Front Wheels */}
      <circle cx="24" cy="46" r="16" stroke="#1E293B" strokeWidth="5.5" />
      <circle cx="24" cy="46" r="13.5" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="24" cy="46" r="2.5" fill="#94A3B8" />
      <circle cx="88" cy="46" r="16" stroke="#1E293B" strokeWidth="5.5" />
      <circle cx="88" cy="46" r="13.5" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="88" cy="46" r="2.5" fill="#94A3B8" />

      {/* Tubular Frame */}
      <path
        d="M24 46 L48 46 L72 22 L41 24 Z"
        stroke={spec.frameColor}
        strokeWidth="4.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <line x1="48" y1="46" x2="39" y2="17" stroke={spec.frameColor} strokeWidth="4" strokeLinecap="round" />
      <line x1="72" y1="22" x2="88" y2="46" stroke={spec.frameColor} strokeWidth="3.8" strokeLinecap="round" />

      {/* Stem & Handlebar */}
      <line x1="72" y1="22" x2="70" y2="11" stroke={spec.stemColor} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M64 11 H79" stroke={spec.gripColor} strokeWidth="4" strokeLinecap="round" />
      <rect x="65" y="15" width="10" height="4" rx="2" fill={spec.accentColor} />

      {/* Saddle & Crank */}
      <path d="M32 16 H45" stroke="#0F172A" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="48" cy="46" r="5" fill="#94A3B8" stroke="#0F172A" strokeWidth="1.5" />
    </svg>
  );
}

function RatingBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-16 text-[#94A3B8] font-semibold">{label}</span>
      <div className="flex-1 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={`h-1.5 flex-1 rounded-full ${
              n <= value ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export const BikeShopModal: React.FC<BikeShopModalProps> = ({
  inventory,
  onBuyBike,
  onEquipBike,
  onClose,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const bikes = getBikeShopList();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const handleAction = (bike: BikeModelSpec) => {
    const owned = inventory.ownedBikes.includes(bike.id);
    if (owned) {
      onEquipBike(bike.id);
      setFeedback(`${bike.name} equipada! Pressione [B] na rua para pedalar.`);
      return;
    }
    const res = onBuyBike(bike.id);
    if (res.error) {
      setFeedback(res.error);
    } else {
      setFeedback(`${bike.name} comprada e equipada! Pressione [B] para subir.`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bicicletaria do Bairro"
      data-testid="bike-shop-modal"
      className="fixed inset-0 z-35 flex items-center justify-center bg-[#0F172A]/80 p-3 sm:p-5"
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#131F2E] border-2 border-[#38BDF8] shadow-[0_24px_64px_rgba(0,0,0,0.65)] text-[#FFFBEB] p-5 sm:p-6 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#38BDF8]">
              Bairro · Balcão do Seu Beto
            </p>
            <h2 className="text-2xl font-black tracking-tight text-white">
              Bicicletaria do Bairro
            </h2>
            <p className="text-xs sm:text-sm text-[#CBD5E1] mt-1">
              Compre sua bicicleta e use <strong className="text-[#FACC15]">[B]</strong> para montar em primeira pessoa pelo bairro e pela favela.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              data-testid="bike-shop-coins"
              className="px-3.5 py-2 rounded-lg bg-[#0F1926] border border-[#EAB308]/50 text-right tabular-nums"
            >
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                Suas Moedas
              </div>
              <div className="text-base font-black text-[#FACC15]">R$ {inventory.coins}</div>
            </div>
            <button
              type="button"
              data-testid="bike-shop-close-btn"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#1E2F42] hover:bg-[#293F57] text-[#FDE68A] font-bold text-sm cursor-pointer"
            >
              Voltar [ESC]
            </button>
          </div>
        </header>

        {feedback && (
          <div
            data-testid="bike-shop-feedback"
            className="px-3.5 py-2.5 rounded-lg bg-[#0F1926] border border-[#38BDF8]/60 text-xs sm:text-sm font-bold text-[#BAE6FD]"
          >
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {bikes.map((bike) => {
            const owned = inventory.ownedBikes.includes(bike.id);
            const equipped = inventory.equippedBikeId === bike.id;
            const canAfford = inventory.coins >= bike.priceCoins;
            const maxKmh = Math.round(bike.maxSpeedMps * 3.6);

            return (
              <div
                key={bike.id}
                data-testid={`bike-card-${bike.id}`}
                className={`rounded-xl p-4 border-2 flex flex-col justify-between gap-3 transition ${
                  equipped
                    ? 'bg-[#0E1E30] border-[#22C55E]'
                    : 'bg-[#0F1926] border-[#27384D]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="shrink-0 rounded-lg bg-[#18273A] border border-[#2C3F56] p-2">
                    <BikeIllustration spec={bike} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-black text-white truncate">{bike.name}</h3>
                      {equipped ? (
                        <span className="shrink-0 px-2 py-0.5 rounded bg-[#22C55E] text-[#052E16] text-[10px] font-black uppercase">
                          Equipada
                        </span>
                      ) : owned ? (
                        <span className="shrink-0 px-2 py-0.5 rounded bg-[#38BDF8]/20 text-[#7DD3FC] border border-[#38BDF8]/40 text-[10px] font-black uppercase">
                          Na garagem
                        </span>
                      ) : (
                        <span className="shrink-0 text-sm font-black text-[#FACC15] tabular-nums">
                          R$ {bike.priceCoins}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#94A3B8] mt-1 leading-snug">{bike.subtitle}</p>
                    <div className="text-[11px] font-bold text-[#BAE6FD] mt-1.5 tabular-nums">
                      Máx {maxKmh} km/h
                    </div>
                  </div>
                </div>

                <div className="space-y-1 pt-1 border-t border-white/5">
                  <RatingBar label="Velocidade" value={bike.speedRating} />
                  <RatingBar label="Subida" value={bike.climbRating} />
                  <RatingBar label="Agilidade" value={bike.agilityRating} />
                </div>

                <button
                  type="button"
                  data-testid={`bike-action-${bike.id}`}
                  disabled={equipped || (!owned && !canAfford)}
                  onClick={() => handleAction(bike)}
                  className={`w-full py-2.5 rounded-lg text-xs font-black uppercase tracking-wider transition ${
                    equipped
                      ? 'bg-[#166534] text-[#DCFCE7] cursor-default'
                      : owned
                      ? 'bg-[#0A84FF] hover:bg-[#38BDF8] hover:text-[#082F49] text-white cursor-pointer'
                      : canAfford
                      ? 'bg-[#EAB308] hover:bg-[#FACC15] text-[#131E29] cursor-pointer'
                      : 'bg-[#1E293B] text-[#64748B] cursor-not-allowed'
                  }`}
                >
                  {equipped
                    ? 'Bicicleta em Uso ([B] para Montar)'
                    : owned
                    ? 'Equipar Bicicleta'
                    : canAfford
                    ? `Comprar · R$ ${bike.priceCoins}`
                    : `Moedas insuficientes (R$ ${bike.priceCoins})`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
