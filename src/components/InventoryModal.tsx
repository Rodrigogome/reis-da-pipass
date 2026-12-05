import React, { useEffect, useMemo, useState } from 'react';
import {
  getEffectiveRabiolaMeters,
  getEquippedKite,
  getInventoryTotalCount,
  getNextRabiolaMeters,
  KITE_CATALOG,
  kiteHasRabiola,
  type InventoryState,
  type InventoryTabId,
  type OwnedGearItem,
  type OwnedKiteItem,
} from '../game/kiteInventory';
import { KiteThumbnail } from './KiteThumbnail';

interface InventoryModalProps {
  inventory: InventoryState;
  onEquipKite: (instanceId: string) => void;
  onUnequipKite: () => void;
  onEquipGear: (gearId: string) => void;
  onAddRabiolaMeter: (instanceId: string) => void;
  onClose: () => void;
}

const TABS: Array<{ id: InventoryTabId; label: string }> = [
  { id: 'pipas', label: 'Pipas' },
  { id: 'raias', label: 'Raias' },
  { id: 'carretilhas', label: 'Carretilhas' },
  { id: 'linhas', label: 'Linhas' },
  { id: 'rabiolas', label: 'Rabiolas' },
];

function renderTabIcon(tab: InventoryTabId): React.ReactNode {
  switch (tab) {
    case 'pipas':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <polygon points="12,2 21,9 12,21 3,9" fill="#FFFFFF" />
          <line x1="12" y1="2" x2="12" y2="21" stroke="#0F172A" strokeWidth="1.2" />
          <line x1="3" y1="9" x2="21" y2="9" stroke="#0F172A" strokeWidth="1.2" />
          <path d="M12 21 C10 22.5, 8 22.8, 5 23.2" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'raias':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <polygon points="12,2 22,12 12,22 2,12" fill="#FFFFFF" />
          <polygon points="12,2 17,7 12,12 7,7" fill="#1F2937" />
          <polygon points="17,7 22,12 17,17 12,12" fill="#1F2937" opacity="0.25" />
          <polygon points="7,7 12,12 7,17 2,12" fill="#1F2937" opacity="0.25" />
          <polygon points="12,12 17,17 12,22 7,17" fill="#1F2937" />
          <line x1="12" y1="2" x2="12" y2="22" stroke="#111827" strokeWidth="1.1" />
          <path d="M4 11 Q12 5 20 11" stroke="#111827" strokeWidth="1.2" fill="none" />
        </svg>
      );
    case 'carretilhas':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <ellipse cx="12" cy="7" rx="7" ry="3.2" fill="#FFFFFF" />
          <path d="M5 7 V17 C5 18.8 8.1 20.2 12 20.2 C15.9 20.2 19 18.8 19 17 V7" fill="#CBD5E1" />
          <ellipse cx="12" cy="7" rx="3" ry="1.4" fill="#1E293B" />
          <circle cx="19" cy="14" r="2.1" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.2" />
        </svg>
      );
    case 'linhas':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <ellipse cx="12" cy="8" rx="8" ry="3.2" stroke="#FFFFFF" strokeWidth="2" />
          <ellipse cx="12" cy="12" rx="8" ry="3.2" stroke="#FFFFFF" strokeWidth="2" />
          <ellipse cx="12" cy="16" rx="8" ry="3.2" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'rabiolas':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 19 C8 15, 14 10, 21 5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <polygon points="7,16 10,13 11,17 6,18" fill="#FFFFFF" />
          <polygon points="12,12 15,9 16,13 11,14" fill="#FFFFFF" />
          <polygon points="17,8 20,5 21,9 16,10" fill="#FFFFFF" />
        </svg>
      );
  }
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  inventory,
  onEquipKite,
  onUnequipKite,
  onEquipGear,
  onAddRabiolaMeter,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<InventoryTabId>('pipas');
  const [selectedKiteId, setSelectedKiteId] = useState<string | null>(
    () => inventory.equippedKiteInstanceId ?? inventory.kites[0]?.instanceId ?? null,
  );
  const [selectedGearId, setSelectedGearId] = useState<string | null>(
    () => inventory.equippedCarretilhaId,
  );

  // Close on I or Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyI' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const pipasList = useMemo(
    () => inventory.kites.filter((k) => KITE_CATALOG[k.modelId].category === 'pipas'),
    [inventory.kites],
  );
  const raiasList = useMemo(
    () => inventory.kites.filter((k) => KITE_CATALOG[k.modelId].category === 'raias'),
    [inventory.kites],
  );
  const carretilhasList = useMemo(
    () => inventory.gear.filter((g) => g.category === 'carretilhas'),
    [inventory.gear],
  );
  const linhasList = useMemo(
    () => inventory.gear.filter((g) => g.category === 'linhas'),
    [inventory.gear],
  );

  // Keep selected item synced cleanly when changing tabs
  const handleSelectTab = (tab: InventoryTabId) => {
    setActiveTab(tab);
    if (tab === 'pipas') {
      const currentInTab = pipasList.some((k) => k.instanceId === selectedKiteId);
      if (!currentInTab) {
        setSelectedKiteId(pipasList[0]?.instanceId ?? null);
      }
    } else if (tab === 'raias') {
      const currentInTab = raiasList.some((k) => k.instanceId === selectedKiteId);
      if (!currentInTab) {
        setSelectedKiteId(raiasList[0]?.instanceId ?? null);
      }
    } else if (tab === 'carretilhas') {
      setSelectedGearId(inventory.equippedCarretilhaId || carretilhasList[0]?.id || null);
    } else if (tab === 'linhas') {
      setSelectedGearId(inventory.equippedLinhaId || linhasList[0]?.id || null);
    }
  };

  const equippedKite = getEquippedKite(inventory);
  const totalUsed = getInventoryTotalCount(inventory);

  const activeKiteList: OwnedKiteItem[] =
    activeTab === 'pipas' ? pipasList : activeTab === 'raias' ? raiasList : [];
  const activeGearList: OwnedGearItem[] =
    activeTab === 'carretilhas'
      ? carretilhasList
      : activeTab === 'linhas'
      ? linhasList
      : [];

  const selectedKite =
    activeKiteList.find((k) => k.instanceId === selectedKiteId) ?? activeKiteList[0] ?? null;
  const selectedGear =
    activeGearList.find((g) => g.id === selectedGearId) ?? activeGearList[0] ?? null;

  const slotCount = Math.max(
    18,
    Math.ceil(
      Math.max(activeKiteList.length, activeGearList.length, 1) / 6,
    ) * 6,
  );

  // Rabiola visualization state for currently equipped kite
  const rabiolaSupported = equippedKite ? kiteHasRabiola(equippedKite.modelId) : false;
  const currentRabiolaMeters = equippedKite ? getEffectiveRabiolaMeters(equippedKite) : 0;
  const nextRabiolaMeters = equippedKite ? getNextRabiolaMeters(equippedKite) : null;
  const rabiolaSegmentCount = Math.max(1, currentRabiolaMeters);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Inventário"
      data-testid="inventory-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090D14]/75 p-3 sm:p-5"
    >
      <div className="w-full max-w-[780px] rounded-2xl bg-[#161A22] border border-[#2C3340] shadow-[0_24px_64px_rgba(0,0,0,0.72)] text-white flex flex-col overflow-hidden">
        {/* Top Bar matching Reference Image 4 */}
        <header className="flex items-center justify-between px-5 pt-4 pb-3 bg-[#1A1F29] border-b border-[#262C38]">
          <div className="flex items-center gap-3">
            {/* White Backpack Icon */}
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M9 6V5a3 3 0 0 1 6 0v1"
                stroke="#FFFFFF"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <rect
                x="5"
                y="6"
                width="14"
                height="15"
                rx="4"
                stroke="#FFFFFF"
                strokeWidth="2.1"
                fill="none"
              />
              <rect
                x="8"
                y="12"
                width="8"
                height="6"
                rx="1.5"
                stroke="#FFFFFF"
                strokeWidth="1.8"
                fill="none"
              />
              <line x1="12" y1="12" x2="12" y2="14.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Inventário
            </h2>
          </div>

          <button
            type="button"
            aria-label="Fechar inventário"
            data-testid="inventory-close-btn"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] border border-[#F87171]/50 text-white flex items-center justify-center shadow cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </header>

        {/* 5 Category Tabs matching Reference Image 4 */}
        <div
          role="tablist"
          aria-label="Categorias do inventário"
          className="grid grid-cols-5 gap-2 px-5 pt-3.5 pb-2 bg-[#161A22]"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`inv-tab-${tab.id}`}
                onClick={() => handleSelectTab(tab.id)}
                className={`relative flex items-center justify-center gap-2 h-11 px-2 rounded-lg text-xs sm:text-sm font-bold border transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#0A84FF] to-[#0066E6] border-[#38BDF8]/60 text-white shadow-[0_4px_14px_rgba(10,132,255,0.35)]'
                    : 'bg-[#1D222D] hover:bg-[#252B38] border-[#2C3340] text-[#E2E8F0]'
                }`}
              >
                <span className="shrink-0">{renderTabIcon(tab.id)}</span>
                <span className="truncate">{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-[#38BDF8]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Main Content Panel */}
        <div className="px-5 py-3 space-y-3">
          {activeTab !== 'rabiolas' ? (
            <>
              {/* 6-Column Slot Grid matching Reference Image 4 */}
              <div className="rounded-xl bg-[#11141B] border border-[#232833] p-3">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 max-h-[280px] overflow-y-auto pr-1">
                  {Array.from({ length: slotCount }).map((_, idx) => {
                    if (activeTab === 'pipas' || activeTab === 'raias') {
                      const item = activeKiteList[idx];
                      if (!item) {
                        return (
                          <div
                            key={`empty-${idx}`}
                            aria-hidden="true"
                            className="aspect-square rounded-xl bg-[#181C24] border border-[#252B37]"
                          />
                        );
                      }
                      const isEquipped = inventory.equippedKiteInstanceId === item.instanceId;
                      const isSelected = selectedKite?.instanceId === item.instanceId;
                      return (
                        <button
                          key={item.instanceId}
                          type="button"
                          data-testid={`inv-item-${item.instanceId}`}
                          aria-label={`${item.name}${isEquipped ? ' (Equipada)' : ''}`}
                          onClick={() => setSelectedKiteId(item.instanceId)}
                          className={`relative aspect-square rounded-xl p-1.5 flex flex-col items-center justify-between border transition cursor-pointer overflow-hidden ${
                            isSelected
                              ? 'bg-[#1C2638] border-[#0A84FF] ring-2 ring-[#38BDF8]/60'
                              : 'bg-[#1A1F29] hover:bg-[#222835] border-[#2E3544]'
                          }`}
                        >
                          {isEquipped && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#22C55E] text-[#052E16] text-[9px] font-black uppercase leading-none z-10">
                              Equipada
                            </span>
                          )}
                          <KiteThumbnail
                            modelId={item.modelId}
                            customization={item.customization}
                            alt={item.name}
                            className="w-14 h-14 object-contain mt-1 pointer-events-none"
                          />
                          <span className="w-full text-[10px] font-bold text-[#E2E8F0] truncate text-center leading-tight">
                            {item.name}
                          </span>
                        </button>
                      );
                    }

                    // Carretilhas / Linhas
                    const gear = activeGearList[idx];
                    if (!gear) {
                      return (
                        <div
                          key={`empty-gear-${idx}`}
                          aria-hidden="true"
                          className="aspect-square rounded-xl bg-[#181C24] border border-[#252B37]"
                        />
                      );
                    }
                    const isEquipped =
                      gear.category === 'carretilhas'
                        ? inventory.equippedCarretilhaId === gear.id
                        : inventory.equippedLinhaId === gear.id;
                    const isSelected = selectedGear?.id === gear.id;
                    return (
                      <button
                        key={gear.id}
                        type="button"
                        data-testid={`inv-gear-${gear.id}`}
                        aria-label={`${gear.name}${isEquipped ? ' (Equipada)' : ''}`}
                        onClick={() => setSelectedGearId(gear.id)}
                        className={`relative aspect-square rounded-xl p-1.5 flex flex-col items-center justify-between border transition cursor-pointer overflow-hidden ${
                          isSelected
                            ? 'bg-[#1C2638] border-[#0A84FF] ring-2 ring-[#38BDF8]/60'
                            : 'bg-[#1A1F29] hover:bg-[#222835] border-[#2E3544]'
                        }`}
                      >
                        {isEquipped && (
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#22C55E] text-[#052E16] text-[9px] font-black uppercase leading-none">
                            Em uso
                          </span>
                        )}
                        <img
                          src={gear.imageUrl}
                          alt={gear.name}
                          className="w-12 h-12 object-contain mt-2 rounded pointer-events-none"
                        />
                        <span className="w-full text-[10px] font-bold text-[#E2E8F0] truncate text-center leading-tight">
                          {gear.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Item Action Bar */}
              {(activeTab === 'pipas' || activeTab === 'raias') && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1B202B] border border-[#2C3340]">
                  {selectedKite ? (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <KiteThumbnail
                          modelId={selectedKite.modelId}
                          customization={selectedKite.customization}
                          alt={selectedKite.name}
                          className="w-12 h-12 rounded-lg bg-[#11141B] p-1 object-contain border border-[#2C3340]"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-white truncate">
                            {selectedKite.name}
                          </div>
                          <div className="text-xs text-[#94A3B8]">
                            {kiteHasRabiola(selectedKite.modelId)
                              ? `Com rabiola · ${getEffectiveRabiolaMeters(selectedKite)}m`
                              : 'Sem rabiola · Modelo liso de combate'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {inventory.equippedKiteInstanceId === selectedKite.instanceId ? (
                          <button
                            type="button"
                            data-testid="inv-unequip-btn"
                            onClick={onUnequipKite}
                            className="px-4 py-2 rounded-lg bg-[#334155] hover:bg-[#475569] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                          >
                            Desequipar
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="inv-equip-btn"
                            onClick={() => onEquipKite(selectedKite.instanceId)}
                            className="px-5 py-2 rounded-lg bg-[#0A84FF] hover:bg-[#38BDF8] hover:text-[#082F49] text-white text-xs font-black uppercase tracking-wider shadow cursor-pointer"
                          >
                            Equipar
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-[#94A3B8]">
                      {activeTab === 'raias'
                        ? 'Você ainda não possui nenhuma Raia. Visite a Loja do Seu Zé para comprar a Raia Verde!'
                        : 'Nenhuma pipa encontrada nesta aba.'}
                    </div>
                  )}
                </div>
              )}

              {(activeTab === 'carretilhas' || activeTab === 'linhas') && selectedGear && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1B202B] border border-[#2C3340]">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={selectedGear.imageUrl}
                      alt={selectedGear.name}
                      className="w-12 h-12 rounded-lg bg-[#11141B] p-1 object-contain border border-[#2C3340]"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-white truncate">
                        {selectedGear.name}
                      </div>
                      <div className="text-xs text-[#94A3B8]">{selectedGear.subtitle}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEquipGear(selectedGear.id)}
                    className="px-4 py-2 rounded-lg bg-[#22C55E] text-[#052E16] text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    {(selectedGear.category === 'carretilhas'
                      ? inventory.equippedCarretilhaId === selectedGear.id
                      : inventory.equippedLinhaId === selectedGear.id)
                      ? 'Em Uso'
                      : 'Equipar'}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* 5. RABIOLAS TAB — Two-Part Visual +1m Rabiola Length System */
            <div
              data-testid="panel-rabiolas"
              className="rounded-xl bg-[#11141B] border border-[#232833] p-4 space-y-4 min-h-[300px] flex flex-col justify-between"
            >
              {!equippedKite ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-3">
                  <div className="text-sm font-bold text-[#E2E8F0]">
                    Nenhuma pipa equipada no momento.
                  </div>
                  <p className="text-xs text-[#94A3B8] max-w-md">
                    Equipe uma pipa na aba Pipas primeiro para visualizar e ajustar o tamanho da rabiola.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('pipas')}
                    className="px-4 py-2 rounded-lg bg-[#0A84FF] hover:bg-[#38BDF8] hover:text-[#082F49] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Ir para Pipas
                  </button>
                </div>
              ) : !rabiolaSupported ? (
                /* Rule: Raia has NO rabiola and NO rabiola options appear for it */
                <div
                  data-testid="raia-no-rabiola-notice"
                  className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-2"
                >
                  <KiteThumbnail
                    modelId={equippedKite.modelId}
                    customization={equippedKite.customization}
                    alt={equippedKite.name}
                    className="w-20 h-20 object-contain mb-1"
                  />
                  <div className="text-base font-extrabold text-white">
                    {equippedKite.name} não possui rabiola
                  </div>
                  <p className="text-xs text-[#94A3B8] max-w-md">
                    A Raia voa limpa sem rabiola e não aceita opções de rabiola.
                  </p>
                </div>
              ) : (
                /* Supported kites (Peixinho, Flechinha, Tradicional): Two-Part Interactive Rabiola */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <KiteThumbnail
                        modelId={equippedKite.modelId}
                        customization={equippedKite.customization}
                        alt={equippedKite.name}
                        className="w-12 h-12 rounded-lg bg-[#1A1F29] p-1 object-contain border border-[#2C3340]"
                      />
                      <div>
                        <div className="text-sm font-extrabold text-white">
                          Rabiola de {equippedKite.name}
                        </div>
                        <div className="text-xs text-[#94A3B8]">
                          Clique na parte transparente à direita para equipar +1 metro na rabiola
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 tabular-nums">
                      <div className="px-3 py-1.5 rounded-lg bg-[#1A1F29] border border-[#2C3340] text-center">
                        <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                          Tamanho atual
                        </div>
                        <div
                          data-testid="rabiola-current-length"
                          className="text-base font-black text-white"
                        >
                          {currentRabiolaMeters}m
                        </div>
                      </div>
                      <div className="px-3 py-1.5 rounded-lg bg-[#1A1F29] border border-[#0A84FF]/60 text-center">
                        <div className="text-[10px] uppercase tracking-wider text-[#7DD3FC]">
                          Após aumentar
                        </div>
                        <div
                          data-testid="rabiola-next-length"
                          className="text-base font-black text-[#38BDF8]"
                        >
                          {nextRabiolaMeters !== null ? `${nextRabiolaMeters}m` : 'Máx'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Visual Two-Part Representation of the Entire Rabiola */}
                  <div className="p-4 rounded-xl bg-[#181C24] border border-[#2C3340] space-y-2.5 overflow-x-auto">
                    <div className="flex items-center justify-between text-[11px] text-[#CBD5E1] font-semibold">
                      <span>Parte clara: rabiola equipada ({currentRabiolaMeters}m)</span>
                      {nextRabiolaMeters !== null && (
                        <span className="text-[#7DD3FC]">
                          Parte transparente: clique para +1m
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 min-h-[76px] py-2">
                      {/* Kite tail anchor dot */}
                      <div
                        className="shrink-0 w-3.5 h-3.5 rounded-full bg-[#38BDF8] border-2 border-white"
                        title="Ponto da pipa"
                      />

                      {/* Part 1 (Bright/Clear): Current equipped length */}
                      <div
                        data-testid="rabiola-bright-part"
                        className="flex items-center rounded-lg bg-[#1E293B] border border-[#E2E8F0]/60 px-2 py-2.5 gap-1.5 shadow-inner"
                      >
                        {Array.from({ length: rabiolaSegmentCount }).map((_, idx) => (
                          <div
                            key={`seg-bright-${idx}`}
                            className="flex items-center gap-1 shrink-0"
                          >
                            <div className="w-4 h-[2px] bg-white rounded-full" />
                            <svg
                              width="16"
                              height="22"
                              viewBox="0 0 16 22"
                              aria-hidden="true"
                              className="shrink-0"
                            >
                              <polygon
                                points="1,3 15,8 1,19 15,14"
                                fill="#0B0F17"
                                stroke="#E2E8F0"
                                strokeWidth="1.2"
                              />
                            </svg>
                          </div>
                        ))}
                        <span className="ml-1.5 text-xs font-black text-white tabular-nums whitespace-nowrap">
                          {currentRabiolaMeters}m
                        </span>
                      </div>

                      {/* Part 2 (Faded/Transparent Clickable): Next +1m upgrade */}
                      {nextRabiolaMeters !== null && (
                        <button
                          type="button"
                          data-testid="rabiola-add-meter-btn"
                          aria-label={`Aumentar rabiola em +1m (para ${nextRabiolaMeters}m)`}
                          onClick={() => onAddRabiolaMeter(equippedKite.instanceId)}
                          className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border-2 border-dashed border-[#38BDF8]/65 bg-[#0A84FF]/15 opacity-45 hover:opacity-85 hover:bg-[#0A84FF]/30 transition cursor-pointer shrink-0"
                        >
                          <div className="w-4 h-[2px] bg-white/75 rounded-full" />
                          <svg
                            width="16"
                            height="22"
                            viewBox="0 0 16 22"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <polygon
                              points="1,3 15,8 1,19 15,14"
                              fill="#0B0F17"
                              stroke="#93C5FD"
                              strokeWidth="1.2"
                            />
                          </svg>
                          <span className="text-xs font-black text-[#BAE6FD] whitespace-nowrap">
                            +1m
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Capacity Counter matching Reference Image 4 */}
        <footer className="flex items-center justify-between px-5 py-3 bg-[#13171F] border-t border-[#242A36] text-sm font-bold text-[#E2E8F0]">
          <div className="flex items-center gap-2.5 tabular-nums" data-testid="inventory-capacity">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path d="M12 22V12M12 12L20 6.5M12 12L4 6.5" stroke="#FFFFFF" strokeWidth="1.8" />
            </svg>
            <span>
              {totalUsed} / {inventory.maxSlots}
            </span>
          </div>
          <span className="text-xs font-semibold text-[#94A3B8]">
            Pressione [I] ou [ESC] para fechar
          </span>
        </footer>
      </div>
    </div>
  );
};
