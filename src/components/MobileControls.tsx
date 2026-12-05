import React, { useEffect, useRef, useState } from 'react';
import type { KiteFlightMode } from '../game/kitePhysics';

interface MobileControlsProps {
  kiteMode: KiteFlightMode;
  canCollect: boolean;
  nearShopCounter: boolean;
  nearBikeShopCounter?: boolean;
  hasOwnedBike?: boolean;
  isRidingBike?: boolean;
  isSpinning?: boolean;
  nearbyCutKiteName?: string | null;
  nearbyGrabbableLineKiteName?: string | null;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onJumpChange: (held: boolean) => void;
  onPullChange: (held: boolean) => void;
  onReelIn: () => void;
  onCollectOrLaunch: () => void;
  onGrabTrailingLine?: () => void;
  onOpenShop: () => void;
  onToggleBikeMount?: () => void;
  onOpenInventory?: () => void;
  onToggleSpin?: () => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  kiteMode,
  canCollect,
  nearShopCounter,
  nearBikeShopCounter = false,
  hasOwnedBike = false,
  isRidingBike = false,
  isSpinning = false,
  nearbyCutKiteName = null,
  nearbyGrabbableLineKiteName = null,
  onMove,
  onLook,
  onJumpChange,
  onPullChange,
  onReelIn,
  onCollectOrLaunch,
  onGrabTrailingLine,
  onOpenShop,
  onToggleBikeMount,
  onOpenInventory,
  onToggleSpin,
}) => {
  const stickRef = useRef<HTMLDivElement>(null);
  const stickTouchId = useRef<number | null>(null);

  const lookTouchId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const reelHoldIntervalRef = useRef<number | null>(null);

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const stopReelHold = () => {
    if (reelHoldIntervalRef.current !== null) {
      window.clearInterval(reelHoldIntervalRef.current);
      reelHoldIntervalRef.current = null;
    }
  };

  useEffect(() => stopReelHold, []);

  const MAX_MOVE_RADIUS = 26;

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_MOVE_RADIUS) {
      dx = (dx / dist) * MAX_MOVE_RADIUS;
      dy = (dy / dist) * MAX_MOVE_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });
    onMove(dx / MAX_MOVE_RADIUS, -dy / MAX_MOVE_RADIUS);
  };

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none">
      {/* Upper/Center Touch-Drag Camera Look Zone */}
      <div
        className="fixed top-16 right-0 bottom-52 left-1/3 pointer-events-auto touch-none"
        onTouchStart={(e) => {
          if (lookTouchId.current !== null) return;
          const t = e.changedTouches[0];
          lookTouchId.current = t.identifier;
          lastLookPos.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchMove={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === lookTouchId.current) {
              const dx = t.clientX - lastLookPos.current.x;
              const dy = t.clientY - lastLookPos.current.y;
              lastLookPos.current = { x: t.clientX, y: t.clientY };
              onLook(dx, dy);
              break;
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === lookTouchId.current) {
              lookTouchId.current = null;
            }
          }
        }}
        onTouchCancel={() => {
          lookTouchId.current = null;
        }}
      />

      {/* Bottom-Left Virtual Movement Analog Stick */}
      <div
        ref={stickRef}
        data-testid="mobile-joystick"
        className="fixed bottom-4 left-3 w-20 h-20 rounded-full bg-[#162230]/75 border-2 border-[#EAB308]/80 pointer-events-auto touch-none flex items-center justify-center shadow-lg"
        onTouchStart={(e) => {
          if (stickTouchId.current !== null) return;
          const t = e.changedTouches[0];
          stickTouchId.current = t.identifier;
          updateStick(t.clientX, t.clientY);
        }}
        onTouchMove={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === stickTouchId.current) {
              updateStick(t.clientX, t.clientY);
              break;
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === stickTouchId.current) {
              stickTouchId.current = null;
              setKnobOffset({ x: 0, y: 0 });
              onMove(0, 0);
            }
          }
        }}
        onTouchCancel={() => {
          stickTouchId.current = null;
          setKnobOffset({ x: 0, y: 0 });
          onMove(0, 0);
        }}
      >
        <div
          className="w-8 h-8 rounded-full bg-[#EAB308] border-2 border-[#131E29] shadow-md"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Bottom-Right Kite & Jump Action Cluster (Solto = Desbique, Segurar PUXAR = Puxão) */}
      <div className="fixed bottom-4 right-3 flex items-end gap-2 pointer-events-auto">
        <div className="flex flex-col gap-1.5">
          {nearbyGrabbableLineKiteName && onGrabTrailingLine && (
            <button
              type="button"
              data-testid="mobile-grab-line-btn"
              onClick={onGrabTrailingLine}
              className="w-full h-9 rounded-lg bg-[#38BDF8] active:bg-[#7DD3FC] border-2 border-[#131E29] text-[#082F49] font-black text-[11px] tracking-wide shadow-md touch-none"
            >
              INTERAGIR — T
            </button>
          )}
          {(nearShopCounter || nearBikeShopCounter) && (
            <button
              type="button"
              data-testid="mobile-shop-interact"
              onClick={onOpenShop}
              className="w-full h-9 rounded-lg bg-[#EAB308] active:bg-[#FACC15] border-2 border-[#131E29] text-[#131E29] font-black text-[11px] tracking-wide shadow-md touch-none"
            >
              {nearBikeShopCounter ? 'BICICLETARIA (G)' : 'LOJA (G)'}
            </button>
          )}
          {hasOwnedBike && onToggleBikeMount && (
            <button
              type="button"
              data-testid="mobile-bike-toggle-btn"
              onClick={onToggleBikeMount}
              className={`w-full h-8 rounded-lg border-2 border-[#131E29] font-black text-[10px] tracking-wide shadow-md touch-none ${
                isRidingBike
                  ? 'bg-[#EF4444] text-white'
                  : 'bg-[#38BDF8] text-[#082F49]'
              }`}
            >
              {isRidingBike ? 'DESCER BIKE (B)' : 'BICICLETA (B)'}
            </button>
          )}
          {onOpenInventory && (
            <button
              type="button"
              data-testid="mobile-inventory-btn"
              onClick={onOpenInventory}
              className="w-full h-8 rounded-lg bg-[#0B84FF] active:bg-[#38BDF8] border-2 border-[#131E29] text-white font-black text-[10px] tracking-wide shadow-md touch-none"
            >
              INVENTÁRIO (I)
            </button>
          )}
          <div className="flex gap-1.5">
            <button
              type="button"
              data-testid="mobile-collect-launch"
              onClick={onCollectOrLaunch}
              className={`w-16 h-9 rounded-lg border-2 border-[#131E29] font-black text-[10px] tracking-wide shadow-md touch-none ${
                nearbyCutKiteName
                  ? 'bg-[#4ADE80] text-[#052E16]'
                  : kiteMode === 'stowed'
                  ? 'bg-[#22C55E] text-[#052E16]'
                  : kiteMode === 'lost'
                  ? 'bg-[#7F1D1D] text-[#FECACA]'
                  : canCollect
                  ? 'bg-[#FACC15] text-[#131E29]'
                  : 'bg-[#1E2F42]/90 text-[#CBD5E1] border-[#64748B]'
              }`}
            >
              {nearbyCutKiteName
                ? 'PEGAR PIPA'
                : kiteMode === 'stowed'
                ? 'LANÇAR'
                : kiteMode === 'lost'
                ? 'PERDIDA'
                : 'PEGAR'}
            </button>

            <button
              type="button"
              aria-label="Pular"
              data-testid="mobile-jump"
              onTouchStart={(e) => {
                e.preventDefault();
                onJumpChange(true);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                onJumpChange(false);
              }}
              onTouchCancel={() => onJumpChange(false)}
              onClick={() => {
                onJumpChange(true);
                window.setTimeout(() => onJumpChange(false), 100);
              }}
              className="w-16 h-9 rounded-lg bg-[#162230]/90 active:bg-[#1E2F42] border-2 border-[#EAB308]/80 text-[#FACC15] font-black text-[10px] tracking-wide shadow-md touch-none"
            >
              PULAR
            </button>
          </div>

          <div className="flex gap-1.5">
            {onToggleSpin && kiteMode === 'flying' && (
              <button
                type="button"
                data-testid="mobile-spin-toggle"
                onClick={onToggleSpin}
                className={`w-16 h-10 rounded-xl border-2 border-[#131E29] font-black text-[10px] leading-tight shadow-md touch-none ${
                  isSpinning
                    ? 'bg-[#38BDF8] text-[#082F49]'
                    : 'bg-[#162230]/90 text-[#FDE68A] border-[#EAB308]/80'
                }`}
              >
                {isSpinning ? 'PARAR' : 'GIRAR'}
              </button>
            )}
            <button
              type="button"
              data-testid="mobile-reel-in"
              onTouchStart={(e) => {
                e.preventDefault();
                onReelIn();
                stopReelHold();
                reelHoldIntervalRef.current = window.setInterval(onReelIn, 90);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                stopReelHold();
              }}
              onTouchCancel={stopReelHold}
              onClick={() => {
                if (reelHoldIntervalRef.current === null) onReelIn();
              }}
              className="flex-1 h-10 px-2 rounded-xl bg-[#162230]/90 active:bg-[#1E2F42] border-2 border-[#38BDF8]/80 text-[#BAE6FD] font-black text-[10px] leading-tight shadow-md touch-none"
            >
              RECOLHER LINHA
            </button>
          </div>
        </div>

        <button
          type="button"
          data-testid="mobile-pull"
          onTouchStart={(e) => {
            e.preventDefault();
            onPullChange(true);
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            onPullChange(false);
          }}
          onTouchCancel={() => onPullChange(false)}
          onMouseDown={() => onPullChange(true)}
          onMouseUp={() => onPullChange(false)}
          onMouseLeave={() => onPullChange(false)}
          className="w-24 h-[82px] rounded-xl bg-[#22C55E] active:bg-[#4ADE80] border-2 border-[#131E29] text-[#052E16] font-black text-xs leading-tight tracking-wide shadow-md touch-none flex flex-col items-center justify-center"
        >
          <span>PUXAR</span>
          <span className="text-[9px] font-bold opacity-85">SOLTAR=DESBIQUE</span>
        </button>
      </div>
    </div>
  );
};
