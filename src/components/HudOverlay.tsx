import React from 'react';
import type { GameSettings, HudSnapshot } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  settings: GameSettings;
  isTouchLayout: boolean;
  onToggleMute: () => void;
  onToggleHelp: () => void;
  onPause: () => void;
  onOpenInventory: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  settings,
  isTouchLayout,
  onToggleMute,
  onToggleHelp,
  onPause,
  onOpenInventory,
}) => {
  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Center Minimal Reticle */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      >
        <svg width="14" height="14" viewBox="0 0 14 14">
          <circle cx="7" cy="7" r="3" fill="#FFFBEB" stroke="#131E29" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Top Perimeter Clusters */}
      <div className="flex items-start justify-between gap-2 p-3 sm:p-5">
        {/* Top-Left World-Matched Location & Compass Badge */}
        <div
          className="max-w-[calc(100vw-164px)] sm:max-w-xs px-2.5 sm:px-3.5 py-2 rounded-lg bg-[#162230]/90 border-2 border-[#EAB308]/80 shadow-[0_4px_14px_rgba(0,0,0,0.35)] text-[#FFFBEB]"
          data-testid="hud-location"
          data-near-shop={String(hud.nearShopCounter)}
          data-near-bike-shop={String(hud.nearBikeShopCounter)}
          data-riding-bike={String(hud.isRidingBike)}
          data-bike-speed={hud.bikeSpeedKmh}
          data-owned-bikes={hud.ownedBikesCount}
          data-bairro-hunters={hud.activeBairroHunters}
          data-favela-hunters={hud.activeFavelaHunters}
          data-bot-line-min={hud.botMaxLineMin}
          data-bot-line-max={hud.botMaxLineMax}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <span className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded bg-[#EAB308] text-[#131E29] font-black text-xs tabular-nums border border-[#131E29]">
              {hud.compassLabel}
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold tracking-wide leading-tight truncate">
                {hud.zone}
              </div>
              <div className="text-[11px] font-semibold text-[#FDE68A] tabular-nums leading-tight mt-0.5 truncate">
                Rumo {hud.compassDeg}° · Alt {hud.altitude}m
                {hud.isSprinting ? ' · Correndo' : ''}
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Compact Utility Icon Buttons */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-inventory-btn"
            aria-label="Abrir inventário (I)"
            title="Inventário (I)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenInventory();
            }}
            className="h-10 px-2.5 rounded-lg bg-[#162230]/90 hover:bg-[#1E2F42] border-2 border-[#38BDF8]/80 text-[#BAE6FD] flex items-center gap-1.5 shadow-[0_4px_10px_rgba(0,0,0,0.3)] cursor-pointer text-xs font-black"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path d="M9 6V5a3 3 0 0 1 6 0v1" />
              <rect x="5" y="6" width="14" height="15" rx="4" />
              <rect x="8" y="12" width="8" height="6" rx="1.5" />
            </svg>
            <span className="hidden sm:inline">[I]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={settings.muted ? 'Ativar som' : 'Silenciar som'}
            title={settings.muted ? 'Ativar som (M)' : 'Silenciar (M)'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 rounded-lg bg-[#162230]/90 hover:bg-[#1E2F42] border-2 border-[#E2E8F0]/40 text-[#FFFBEB] flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.3)] cursor-pointer"
          >
            {settings.muted ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Mostrar controles"
            title="Controles"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHelp();
            }}
            className="w-10 h-10 rounded-lg bg-[#162230]/90 hover:bg-[#1E2F42] border-2 border-[#E2E8F0]/40 text-[#FFFBEB] font-black text-sm flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.3)] cursor-pointer"
          >
            ?
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pausar jogo"
            title="Pausar (Esc / P)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-10 h-10 rounded-lg bg-[#162230]/90 hover:bg-[#1E2F42] border-2 border-[#EAB308]/80 text-[#FACC15] flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.3)] cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Collapsible Controls Card (only when user toggles '?') */}
      {settings.showHelp && (
        <div className="fixed top-16 sm:top-18 right-3 sm:right-5 w-72 p-3.5 rounded-lg bg-[#162230]/95 border-2 border-[#EAB308]/80 text-[#FFFBEB] text-xs shadow-[0_8px_20px_rgba(0,0,0,0.45)] pointer-events-auto">
          <div className="font-black text-[#FACC15] uppercase tracking-wider mb-2">
            Controles
          </div>
          <ul className="space-y-1 text-[#E2E8F0]">
            <li><strong className="text-white">WASD / Setas:</strong> Andar · <strong className="text-white">Shift:</strong> Correr</li>
            <li><strong className="text-white">Espaço:</strong> Pular · <strong className="text-white">Mouse:</strong> Olhar 360°</li>
            <li><strong className="text-white">Botão Esq. (Solto):</strong> Desbique</li>
            <li><strong className="text-white">Botão Esq. (Segurar):</strong> Puxão (trava mira)</li>
            <li><strong className="text-white">Botão Dir. (1 Clique):</strong> Girar / Parar Pipa</li>
            <li><strong className="text-white">Tecla Q / X:</strong> Aumentar / Diminuir Zoom (até 3x)</li>
            <li><strong className="text-white">Scroll ↓ / ↑:</strong> Enrolar / Dar Linha</li>
            <li><strong className="text-white">Tecla I:</strong> Abrir / Fechar Inventário</li>
            <li><strong className="text-white">R / E:</strong> Pegar Pipa / Lançar Pipa Equipada</li>
            <li><strong className="text-white">K:</strong> Soltar Pipa (recolher linha)</li>
            <li><strong className="text-white">G (na Loja / Bicicletaria):</strong> Comprar Pipa ou Bicicleta</li>
            <li><strong className="text-white">Tecla B:</strong> Subir / Descer da Bicicleta</li>
            <li><strong className="text-white">F10:</strong> Editor de Mapas (Admin)</li>
            <li><strong className="text-white">Esc / P:</strong> Pausar · <strong className="text-white">M:</strong> Som</li>
          </ul>
        </div>
      )}

      {/* World-Matched Kite Telemetry Readout */}
      <div
        data-testid="hud-kite"
        data-kite-mode={hud.kiteMode}
        data-equipped-kite={hud.equippedKiteModelId ?? 'none'}
        data-rabiola-meters={hud.equippedRabiolaMeters}
        data-kite-pulling={String(hud.isPulling)}
        data-kite-spinning={String(hud.isSpinning)}
        data-kite-desbique={String(hud.desbiqueActive)}
        data-kite-bico-deg={hud.bicoAngleDeg}
        data-kite-slack={hud.lineSlackM}
        data-kite-tension={hud.tensionPct}
        data-zooming={String(hud.isZooming)}
        data-zoom-mult={hud.zoomMultiplier ?? 1}
        data-rig-palm-deg={hud.rigPalmRollDeg}
        data-rig-cupped={hud.rigCupped}
        data-rig-zoom-drop={hud.rigZoomDropY}
        data-rig-reel-blend={hud.rigReelBlend}
        data-cruzo-active={String(hud.cruzoActive)}
        data-cruzo-progress={hud.cruzoProgressPct}
        data-rabiola-snag-active={String(hud.rabiolaSnagActive)}
        data-rabiola-snag-mode={hud.rabiolaSnagMode ?? ''}
        data-rabiola-snag-progress={hud.rabiolaSnagProgressPct}
        data-bots-flying={hud.botsFlyingCount}
        data-cut-kites={hud.cutKitesCount}
        data-nearby-cut-kite={hud.nearbyCutKiteName ?? ''}
        data-nearby-grabbable-line={hud.nearbyGrabbableLineKiteName ?? ''}
        data-holding-recovered-line={String(hud.isHoldingRecoveredLine)}
        data-max-line-length={hud.maxLineLength}
        className={
          isTouchLayout
            ? 'fixed bottom-[102px] left-3 px-2.5 py-1.5 rounded-lg bg-[#162230]/90 border-2 border-[#EAB308]/75 shadow-[0_4px_12px_rgba(0,0,0,0.32)] text-[#FFFBEB] w-60'
            : 'fixed top-[74px] left-3 px-3 py-2 rounded-lg bg-[#162230]/90 border-2 border-[#EAB308]/80 shadow-[0_6px_16px_rgba(0,0,0,0.38)] text-[#FFFBEB] w-[272px]'
        }
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg width="14" height="14" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
              <polygon
                points="12,2 21,9 12,22 3,9"
                fill={
                  !hud.equippedKiteName
                    ? '#475569'
                    : hud.kiteMode === 'flying'
                    ? '#FACC15'
                    : hud.kiteMode === 'lost'
                    ? '#EF4444'
                    : '#38BDF8'
                }
                stroke="#0F172A"
                strokeWidth="2"
              />
            </svg>
            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wide text-[#FACC15] truncate">
              {!hud.equippedKiteName
                ? 'Sem Pipa Equipada'
                : hud.kiteMode === 'lost'
                ? 'Pipa Perdida'
                : hud.equippedKiteName}
            </span>
          </div>
          <span className="text-[10px] sm:text-[11px] font-bold text-[#BAE6FD] tabular-nums whitespace-nowrap">
            Vento {hud.windSpeedKmh} km/h
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between text-xs tabular-nums">
          <span className="font-bold text-[#FFFBEB]">
            Linha{' '}
            <strong className="text-sm text-[#FDE68A]">
              {hud.lineLength.toFixed(1)}m
            </strong>
            {hud.isHoldingRecoveredLine && (
              <span className="text-[11px] font-semibold text-[#94A3B8]">
                {' '}
                / {hud.maxLineLength.toFixed(1)}m
              </span>
            )}
          </span>
          <span className="text-[11px] font-semibold text-[#CBD5E1]">
            {hud.equippedKiteName
              ? hud.equippedHasRabiola
                ? `Rabiola ${hud.equippedRabiolaMeters}m`
                : 'Sem rabiola'
              : `Alt ${hud.kiteMode === 'flying' ? `${hud.kiteAltitude}m` : '—'}`}
          </span>
        </div>

        {/* Line Tension Bar */}
        <div className="mt-1.5 flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
            Tensão
          </span>
          <div className="flex-1 h-2 rounded-full bg-[#0B131E] border border-[#334155] overflow-hidden">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${hud.tensionPct}%`,
                backgroundColor:
                  hud.tensionPct >= 75
                    ? '#EF4444'
                    : hud.tensionPct >= 45
                    ? '#FACC15'
                    : '#22C55E',
              }}
            />
          </div>
          <span className="w-8 text-right text-[11px] font-bold tabular-nums text-[#FDE68A]">
            {hud.tensionPct}%
          </span>
        </div>

        {/* Live Kite State + Context Action Cue */}
        {hud.kiteMode === 'flying' && hud.equippedKiteName && (
          <div className="mt-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider">
            <span
              className={
                hud.isPulling
                  ? 'text-[#4ADE80]'
                  : hud.isSpinning
                  ? 'text-[#38BDF8]'
                  : 'text-[#FDE68A]'
              }
            >
              {hud.isPulling
                ? 'PUXÃO · MIRA TRAVADA'
                : hud.isSpinning
                ? 'DESBIQUE · GIRANDO BICO'
                : 'DESBIQUE · PARADA (DIR. GIRA)'}
            </span>
          </div>
        )}

        {/* Cruzo Duel Progress */}
        {hud.cruzoActive && (
          <div
            data-testid="hud-cruzo"
            className="mt-1.5 rounded bg-[#0B131E]/90 border border-[#FB923C]/80 px-2 py-1"
          >
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#FDBA74]">
              <span>CRUZO vs {hud.cruzoBotName ?? 'Pipeiro'}</span>
              <span className="tabular-nums">{hud.cruzoProgressPct}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden">
              <div
                className="h-full bg-[#FB923C] transition-[width] duration-75"
                style={{ width: `${hud.cruzoProgressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Rabiola Snag / Aparo Progress */}
        {hud.rabiolaSnagActive && (
          <div
            data-testid="hud-rabiola-snag"
            className="mt-1.5 rounded bg-[#0B131E]/90 border border-[#38BDF8]/80 px-2 py-1"
          >
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#BAE6FD]">
              <span className="truncate">
                {hud.rabiolaSnagMode === 'cut_voada'
                  ? `PRESA NA LINHA · RECOLHA · ${hud.rabiolaSnagTargetName ?? 'PIPA'}`
                  : `RABIOLA PRESA · ${hud.rabiolaSnagTargetName ?? 'BOT'}`}
              </span>
              <span className="tabular-nums shrink-0 ml-1">
                {hud.rabiolaSnagMode === 'cut_voada'
                  ? `${hud.rabiolaSnagProgressPct}%`
                  : 'ENROSCADA'}
              </span>
            </div>
            {hud.rabiolaSnagMode === 'cut_voada' && (
              <div className="mt-1 h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden">
                <div
                  className="h-full bg-[#38BDF8] transition-[width] duration-75"
                  style={{ width: `${hud.rabiolaSnagProgressPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        {hud.ownedBikesCount > 0 && (
          <div
            data-testid="hud-bike-status"
            className="mt-1.5 flex items-center justify-between text-[11px] font-bold text-[#7DD3FC] tabular-nums border-t border-white/10 pt-1.5"
          >
            <span className="truncate">
              {hud.isRidingBike
                ? `${hud.equippedBikeName ?? 'Bike'} · ${hud.bikeSpeedKmh.toFixed(0)} km/h`
                : `${hud.equippedBikeName ?? 'Bike'} pronta`}
            </span>
            <span className="shrink-0 ml-2 text-[#FDE68A]">
              {hud.isRidingBike ? '[B] Descer' : '[B] Pedalar'}
            </span>
          </div>
        )}

        {(hud.kiteHint || hud.canCollect || hud.kiteMode !== 'flying' || !hud.equippedKiteName) && (
          <div className="mt-1 text-[11px] font-bold text-[#FDE68A] leading-tight">
            {hud.kiteHint
              ? hud.kiteHint
              : hud.isRidingBike
              ? 'W/S: Acelerar/Frear · A/D: Virar · [B] Descer'
              : !hud.equippedKiteName
              ? 'Aperte [I] para equipar uma pipa no inventário'
              : hud.kiteMode === 'lost'
              ? 'Recolhendo linha restante...'
              : hud.kiteMode === 'stowed'
              ? 'Pressione [E] para lançar a pipa'
              : 'Perto · Pressione [R] para guardar'}
          </div>
        )}
      </div>

      {/* Cut Kite Recovery Prompt */}
      {hud.nearbyCutKiteName && (
        <div
          data-testid="cut-kite-pickup-prompt"
          className={`fixed ${hud.nearShopCounter ? 'bottom-28' : 'bottom-16'} left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#162230]/95 border-2 border-[#4ADE80] text-[#FFFBEB] text-sm font-black tracking-wide shadow-[0_8px_20px_rgba(0,0,0,0.5)] whitespace-nowrap`}
        >
          Pressione <span className="px-1.5 py-0.5 mx-0.5 rounded bg-[#4ADE80] text-[#052E16]">E</span> para pegar {hud.nearbyCutKiteName}
        </div>
      )}

      {/* Trailing Cut-Line Interaction Prompt (INTERAGIR — T) */}
      {hud.nearbyGrabbableLineKiteName && (
        <div
          data-testid="line-grab-prompt"
          className={`fixed ${
            hud.nearShopCounter || hud.nearbyCutKiteName ? 'bottom-28' : 'bottom-16'
          } left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#162230]/95 border-2 border-[#38BDF8] text-[#FFFBEB] text-sm font-black tracking-wide shadow-[0_8px_20px_rgba(0,0,0,0.5)] whitespace-nowrap`}
        >
          INTERAGIR —{' '}
          <span className="px-1.5 py-0.5 mx-0.5 rounded bg-[#38BDF8] text-[#082F49]">T</span>
        </div>
      )}

      {/* Counter Interaction Prompt inside Loja de Pipas or Bicicletaria */}
      {(hud.nearShopCounter || hud.nearBikeShopCounter) && (
        <div
          data-testid={hud.nearBikeShopCounter ? 'bike-shop-interact-prompt' : 'shop-interact-prompt'}
          className="fixed bottom-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#162230]/95 border-2 border-[#FACC15] text-[#FFFBEB] text-sm font-black tracking-wide shadow-[0_8px_20px_rgba(0,0,0,0.5)] whitespace-nowrap"
        >
          Pressione <span className="px-1.5 py-0.5 mx-0.5 rounded bg-[#FACC15] text-[#131E29]">G</span>{' '}
          {hud.nearBikeShopCounter ? 'para abrir a Bicicletaria' : 'para interagir'}
        </div>
      )}

      {/* Subtle Desktop Control Prompt at Bottom */}
      {!isTouchLayout && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-md bg-[#162230]/80 text-[#FFFBEB] text-xs font-semibold tracking-wide shadow whitespace-nowrap">
          {hud.isRidingBike
            ? 'W/S: Pedalar/Frear · A/D: Virar · Shift: Sprint · B: Descer da Bike · Esc: Pausar'
            : hud.pointerLocked
            ? 'I: Inventário · B: Bike · Esq: Puxão/Desbique · Dir: Girar/Parar · Q/X: Zoom · Scroll: Linha · E/R: Lançar/Pegar'
            : 'I: Inventário · B: Bike · Esq: Puxão/Desbique · Dir: Girar/Parar · E/R: Lançar/Pegar · Esc: Pausar'}
        </div>
      )}
    </div>
  );
};
