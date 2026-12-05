import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cloneCustomization,
  createDefaultCustomizationForModel,
  createSilkShape,
  FRAME_PRESETS,
  isFrameEditableModel,
  pushHistoryState,
  redoHistoryState,
  SHAPE_LABELS,
  undoHistoryState,
  type KiteCustomizationConfig,
  type KiteModelId,
  type SilkShape,
  type SilkShapeKind,
  type StickId,
  type UndoRedoHistory,
} from '../game/kiteCustomization';
import {
  KITE_CATALOG,
  SHOP_CATALOG_ORDER,
  type BuyKiteResult,
  type InventoryState,
} from '../game/kiteInventory';
import { ColorPickerField } from './ColorPickerField';
import { KitePreview3D } from './KitePreview3D';

interface ShopModalProps {
  inventory: InventoryState;
  onBuyKite: (modelId: KiteModelId) => BuyKiteResult;
  onSaveAndApply: (config: KiteCustomizationConfig, instanceId: string) => void;
  onClose: () => void;
}

type ShopTab = 'loja' | 'modificar' | 'personalizar';

const STICK_META: Array<{ id: StickId; label: string; short: string }> = [
  { id: 'spine', label: '1. Vareta Central (Espinha)', short: 'Central' },
  { id: 'upper', label: '2. Vareta Superior', short: 'Superior' },
  { id: 'lower', label: '3. Vareta Inferior', short: 'Inferior' },
];

const QUICK_COLORS = [
  '#f8fafc',
  '#ef4444',
  '#facc15',
  '#22c55e',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#0f172a',
];

export const ShopModal: React.FC<ShopModalProps> = ({
  inventory,
  onBuyKite,
  onSaveAndApply,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ShopTab>('loja');
  const [previewCatalogModelId, setPreviewCatalogModelId] = useState<KiteModelId>('raia');
  const [shopNotice, setShopNotice] = useState<string | null>(null);

  const [editingInstanceId, setEditingInstanceId] = useState<string>(() => {
    return (
      inventory.equippedKiteInstanceId ??
      inventory.kites[0]?.instanceId ??
      'starter-peixinho-1'
    );
  });

  const editingItem = useMemo(
    () =>
      inventory.kites.find((k) => k.instanceId === editingInstanceId) ??
      inventory.kites[0] ??
      null,
    [inventory.kites, editingInstanceId],
  );

  const [selectedStick, setSelectedStick] = useState<StickId>('spine');
  const [showWhiteSilkInModify, setShowWhiteSilkInModify] = useState(false);

  const [history, setHistory] = useState<UndoRedoHistory<KiteCustomizationConfig>>(() => {
    const startCfg =
      editingItem?.customization ?? createDefaultCustomizationForModel('peixinho');
    return {
      past: [],
      present: cloneCustomization(startCfg),
      future: [],
    };
  });
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(
    () => history.present.shapes[history.present.shapes.length - 1]?.id ?? null,
  );
  const [savedFeedback, setSavedFeedback] = useState(false);

  const selectOwnedKiteToEdit = useCallback(
    (instanceId: string, jumpTab?: ShopTab) => {
      const found = inventory.kites.find((k) => k.instanceId === instanceId);
      if (!found) return;
      setEditingInstanceId(found.instanceId);
      setHistory({
        past: [],
        present: cloneCustomization(found.customization),
        future: [],
      });
      setSelectedShapeId(
        found.customization.shapes[found.customization.shapes.length - 1]?.id ?? null,
      );
      setSavedFeedback(false);
      if (jumpTab) {
        if (jumpTab === 'modificar' && !isFrameEditableModel(found.modelId)) {
          setActiveTab('personalizar');
        } else {
          setActiveTab(jumpTab);
        }
      }
    },
    [inventory.kites],
  );

  const config = history.present;
  const editingModelId: KiteModelId = editingItem?.modelId ?? 'peixinho';
  const canEditFrame = isFrameEditableModel(editingModelId);

  const commitChange = useCallback(
    (updater: (prev: KiteCustomizationConfig) => KiteCustomizationConfig) => {
      setSavedFeedback(false);
      setHistory((prev) => pushHistoryState(prev, updater(cloneCustomization(prev.present))));
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setSavedFeedback(false);
    setHistory((prev) => undoHistoryState(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setSavedFeedback(false);
    setHistory((prev) => redoHistoryState(prev));
  }, []);

  // Keyboard shortcuts inside shop modal: ESC to close, Ctrl+Z / Ctrl+Y for undo/redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleRedo, handleUndo, onClose]);

  const selectedShape = useMemo(
    () => config.shapes.find((s) => s.id === selectedShapeId) ?? null,
    [config.shapes, selectedShapeId],
  );

  const activeStickData = config.frame[selectedStick];

  const updateStickField = (
    field: 'lengthCm' | 'thicknessMm' | 'curvature' | 'offsetY' | 'offsetX',
    value: number,
  ) => {
    commitChange((next) => {
      next.frame[selectedStick] = {
        ...next.frame[selectedStick],
        [field]: value,
      };
      return next;
    });
  };

  const applyPreset = (presetId: string) => {
    const found = FRAME_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    commitChange((next) => {
      next.frame = {
        presetId: found.frame.presetId,
        bicoSizeCm: found.frame.bicoSizeCm,
        spine: { ...found.frame.spine },
        upper: { ...found.frame.upper },
        lower: { ...found.frame.lower },
      };
      return next;
    });
  };

  const handleEnterPersonalizar = () => {
    setActiveTab('personalizar');
  };

  const handleBuyCatalogItem = (modelId: KiteModelId) => {
    setPreviewCatalogModelId(modelId);
    const res = onBuyKite(modelId);
    if (res.error) {
      setShopNotice(res.error);
      return;
    }
    if (res.boughtItem) {
      setShopNotice(
        `${res.boughtItem.name} comprada e adicionada ao seu inventário!`,
      );
      setEditingInstanceId(res.boughtItem.instanceId);
      setHistory({
        past: [],
        present: cloneCustomization(res.boughtItem.customization),
        future: [],
      });
    }
  };

  const handleAddShape = (kind: SilkShapeKind) => {
    const defaultColors: Record<SilkShapeKind, string> = {
      band: '#ef4444',
      stripe_v: '#3b82f6',
      circle: '#facc15',
      triangle: '#22c55e',
      diamond: '#8b5cf6',
      star: '#f97316',
      half: '#1d4ed8',
      chevron: '#eab308',
      cross: '#ec4899',
      checker: '#111827',
      sunburst: '#fb923c',
      frame_border: '#f8fafc',
    };
    const shape = createSilkShape(kind, defaultColors[kind]);
    commitChange((next) => {
      next.useClassicSilk = false;
      next.shapes.push(shape);
      return next;
    });
    setSelectedShapeId(shape.id);
  };

  const updateSelectedShape = (patch: Partial<SilkShape>) => {
    if (!selectedShapeId) return;
    commitChange((next) => {
      next.useClassicSilk = false;
      next.shapes = next.shapes.map((s) => (s.id === selectedShapeId ? { ...s, ...patch } : s));
      return next;
    });
  };

  const handleDuplicateShape = () => {
    if (!selectedShape) return;
    const copy: SilkShape = {
      ...selectedShape,
      id: `shape-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      x: Math.max(-0.9, Math.min(0.9, selectedShape.x + 0.14)),
      y: Math.max(-0.9, Math.min(0.9, selectedShape.y - 0.14)),
    };
    commitChange((next) => {
      next.useClassicSilk = false;
      next.shapes.push(copy);
      return next;
    });
    setSelectedShapeId(copy.id);
  };

  const handleDeleteShape = () => {
    if (!selectedShapeId) return;
    commitChange((next) => {
      next.useClassicSilk = false;
      next.shapes = next.shapes.filter((s) => s.id !== selectedShapeId);
      return next;
    });
    setSelectedShapeId(null);
  };

  const handleMoveLayer = (dir: -1 | 1) => {
    if (!selectedShapeId) return;
    commitChange((next) => {
      const idx = next.shapes.findIndex((s) => s.id === selectedShapeId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= next.shapes.length) return next;
      const arr = [...next.shapes];
      const [item] = arr.splice(idx, 1);
      arr.splice(target, 0, item);
      next.shapes = arr;
      return next;
    });
  };

  const handleSave = () => {
    if (editingItem) {
      onSaveAndApply(config, editingItem.instanceId);
      setSavedFeedback(true);
    }
  };

  const previewConfig = useMemo(() => {
    if (activeTab === 'loja') {
      return createDefaultCustomizationForModel(previewCatalogModelId);
    }
    return config;
  }, [activeTab, previewCatalogModelId, config]);

  // Determine preview rendering mode:
  // - Tab Loja: full classic preview of catalog model
  // - Tab Modificar (tradicional only): armação unless white silk toggled
  // - Tab Personalizar: Silk visible (custom color & shapes)
  const previewFrameOnly =
    activeTab === 'modificar' && canEditFrame && !showWhiteSilkInModify;
  const previewWhiteSilk =
    activeTab === 'modificar' && canEditFrame && showWhiteSilkInModify;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loja e Oficina de Pipas do Seu Zé"
      data-testid="shop-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0B131E]/85 p-2 sm:p-4"
    >
      <div className="w-full max-w-6xl h-[92vh] max-h-[820px] rounded-2xl bg-[#131F2E] border-2 border-[#EAB308]/80 shadow-2xl text-[#FFFBEB] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#0F1926] border-b border-[#334155]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#EAB308] text-[#131E29] font-black text-base border border-[#131E29]">
              ✦
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-wide text-[#FACC15] uppercase">
                Loja de Pipas do Seu Zé · Oficina 3D
              </h2>
              <p className="text-[11px] text-[#CBD5E1] tabular-nums">
                Saldo: <strong className="text-[#4ADE80]">R$ {inventory.coins}</strong> · Inventário: {inventory.kites.length} pipas
              </p>
            </div>
          </div>

          {/* Main 3 Tabs */}
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'loja'}
              data-testid="tab-loja"
              onClick={() => setActiveTab('loja')}
              className={`px-3 py-2 rounded-lg text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                activeTab === 'loja'
                  ? 'bg-[#EAB308] text-[#131E29] border-[#FDE047]'
                  : 'bg-[#1E293B] text-[#E2E8F0] border-[#475569] hover:bg-[#273549]'
              }`}
            >
              1. Loja de Pipas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'personalizar'}
              data-testid="tab-personalizar"
              onClick={handleEnterPersonalizar}
              className={`px-3 py-2 rounded-lg text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                activeTab === 'personalizar'
                  ? 'bg-[#EAB308] text-[#131E29] border-[#FDE047]'
                  : 'bg-[#1E293B] text-[#E2E8F0] border-[#475569] hover:bg-[#273549]'
              }`}
            >
              2. Personalizar Pipa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'modificar'}
              data-testid="tab-modificar"
              onClick={() => setActiveTab('modificar')}
              className={`px-3 py-2 rounded-lg text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                activeTab === 'modificar'
                  ? 'bg-[#EAB308] text-[#131E29] border-[#FDE047]'
                  : 'bg-[#1E293B] text-[#E2E8F0] border-[#475569] hover:bg-[#273549]'
              }`}
            >
              3. Varetas {!canEditFrame ? '(Bloqueado)' : ''}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTab !== 'loja' && (
              <button
                type="button"
                data-testid="shop-save-btn"
                onClick={handleSave}
                className="px-4 py-2 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#052E16] font-black text-xs uppercase tracking-wider shadow cursor-pointer"
              >
                Salvar Modificações
              </button>
            )}
            <button
              type="button"
              data-testid="shop-close-btn"
              onClick={onClose}
              className="px-3 py-2 rounded-lg bg-[#1E293B] hover:bg-[#334155] border border-[#475569] text-xs font-bold text-[#E2E8F0] cursor-pointer"
            >
              Fechar (ESC)
            </button>
          </div>
        </header>

        {savedFeedback && (
          <div
            data-testid="shop-saved-banner"
            className="shrink-0 px-4 py-1.5 bg-[#14532D] border-b border-[#22C55E]/60 text-xs font-bold text-[#BBF7D0] flex items-center justify-between"
          >
            <span>Personalização salva no inventário! Equipe pelo menu [I] e aperte [E] para empinar.</span>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-0.5 rounded bg-[#22C55E] text-[#052E16] font-black text-[11px] cursor-pointer"
            >
              Voltar ao Bairro
            </button>
          </div>
        )}

        {/* Main Split Body: Left 3D Preview + Right Tools */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 sm:p-4 overflow-hidden">
          {/* Left Column: Real 3D Preview */}
          <div className="lg:col-span-5 flex flex-col min-h-[260px] h-full gap-2">
            <div className="flex-1 min-h-0">
              <KitePreview3D
                config={previewConfig}
                frameOnly={previewFrameOnly}
                whiteSilkPreview={previewWhiteSilk}
                highlightStick={
                  activeTab === 'modificar' && canEditFrame ? selectedStick : null
                }
              />
            </div>
            <p className="text-[11px] text-[#94A3B8] text-center">
              Arraste para girar 360° (frente e verso) · Clique em Frente / Verso para conferir as varetas atrás
            </p>
          </div>

          {/* Right Column: Tab Controls */}
          <div className="lg:col-span-7 min-h-0 overflow-y-auto pr-1 space-y-3">
            {/* Owned kite selector when customizing or modifying sticks */}
            {activeTab !== 'loja' && (
              <div className="p-2.5 rounded-xl bg-[#0F1926] border border-[#334155] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#CBD5E1]">
                  Pipa selecionada do inventário:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {inventory.kites.map((k) => (
                    <button
                      key={k.instanceId}
                      type="button"
                      data-testid={`shop-select-owned-${k.modelId}`}
                      onClick={() => selectOwnedKiteToEdit(k.instanceId)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                        editingItem?.instanceId === k.instanceId
                          ? 'bg-[#EAB308] text-[#131E29] border-[#FDE047]'
                          : 'bg-[#1A283A] text-[#E2E8F0] border-[#334155]'
                      }`}
                    >
                      {k.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'loja' ? (
              <div className="space-y-3" data-testid="panel-loja">
                {shopNotice && (
                  <div
                    data-testid="shop-buy-notice"
                    className="px-3 py-2 rounded-lg bg-[#14532D] border border-[#22C55E]/70 text-xs font-bold text-[#DCFCE7]"
                  >
                    {shopNotice}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SHOP_CATALOG_ORDER.map((modelId) => {
                    const spec = KITE_CATALOG[modelId];
                    const ownedCount = inventory.kites.filter(
                      (k) => k.modelId === modelId,
                    ).length;
                    const canAfford = inventory.coins >= spec.price;
                    const isPreviewing = previewCatalogModelId === modelId;
                    return (
                      <div
                        key={modelId}
                        data-testid={`shop-card-${modelId}`}
                        className={`rounded-xl p-3 bg-[#1A283A] border flex flex-col justify-between gap-2.5 ${
                          isPreviewing ? 'border-[#EAB308]' : 'border-[#334155]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            aria-label={`Visualizar ${spec.name} em 3D`}
                            onClick={() => setPreviewCatalogModelId(modelId)}
                            className="shrink-0 w-20 h-20 rounded-lg bg-[#0F1926] border border-[#334155] p-1.5 flex items-center justify-center cursor-pointer hover:border-[#EAB308]"
                          >
                            <img
                              src={spec.imageUrl}
                              alt={spec.name}
                              className="w-full h-full object-contain"
                            />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <h3 className="text-[13px] font-black text-white leading-tight">
                                {spec.name}
                              </h3>
                              <span className="shrink-0 px-2 py-0.5 rounded bg-[#0F1926] text-[#4ADE80] text-xs font-black tabular-nums">
                                R$ {spec.price}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  spec.hasRabiola
                                    ? 'bg-[#1E3A5F] text-[#BAE6FD]'
                                    : 'bg-[#3F1D2E] text-[#FBCFE8]'
                                }`}
                              >
                                {spec.hasRabiola
                                  ? `Com rabiola (${spec.baseRabiolaMeters}m)`
                                  : 'Sem rabiola'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#0F1926] text-[#CBD5E1] text-[10px] font-bold">
                                {spec.frameEditable ? 'Varetas Editáveis' : 'Varetas Fixas'}
                              </span>
                            </div>
                            <p className="mt-1.5 text-[11px] text-[#94A3B8] leading-snug">
                              {spec.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#29384D]">
                          <span className="text-[11px] font-bold text-[#CBD5E1] tabular-nums">
                            No inventário: {ownedCount}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewCatalogModelId(modelId)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F1926] hover:bg-[#1E293B] border border-[#475569] text-[11px] font-bold text-[#FDE68A] cursor-pointer"
                            >
                              Ver 3D
                            </button>
                            <button
                              type="button"
                              data-testid={`shop-buy-${modelId}`}
                              disabled={!canAfford}
                              onClick={() => handleBuyCatalogItem(modelId)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:bg-[#334155] disabled:text-[#94A3B8] text-[#052E16] text-xs font-black uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
                            >
                              Comprar
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : activeTab === 'modificar' && !canEditFrame ? (
              <div
                data-testid="panel-modificar-locked"
                className="p-6 rounded-xl bg-[#1A283A] border border-[#334155] text-center space-y-3"
              >
                <div className="text-base font-black text-[#FACC15]">
                  Estrutura de Varetas Fixa ({editingItem?.name})
                </div>
                <p className="text-xs text-[#CBD5E1] max-w-md mx-auto leading-relaxed">
                  Os modelos Raia, Peixinho e Flechinha não permitem alterar posição, tamanho ou quantidade das varetas. Você pode personalizar livremente a cor e os desenhos visuais na aba Personalizar Pipa!
                </p>
                <button
                  type="button"
                  onClick={handleEnterPersonalizar}
                  className="px-4 py-2 rounded-lg bg-[#EAB308] text-[#131E29] text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Ir para Personalizar Visual
                </button>
              </div>
            ) : activeTab === 'modificar' ? (
              <div className="space-y-3" data-testid="panel-modificar">
                {/* Base Presets + White Silk Preview Toggle */}
                <div className="p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                      Modelo Base da Armação
                    </span>
                    <button
                      type="button"
                      data-testid="toggle-white-silk-preview"
                      onClick={() => setShowWhiteSilkInModify((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        showWhiteSilkInModify
                          ? 'bg-[#F8FAFC] text-[#0F172A] border-white'
                          : 'bg-[#0F172A] text-[#E2E8F0] border-[#475569] hover:border-[#FACC15]'
                      }`}
                    >
                      {showWhiteSilkInModify
                        ? 'Mostrando Seda Branca · Ver Só Armação'
                        : 'Visualizar com Seda Branca'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {FRAME_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                          config.frame.presetId === preset.id
                            ? 'bg-[#EAB308] text-[#131E29] border-[#FDE047]'
                            : 'bg-[#0F172A] text-[#E2E8F0] border-[#334155] hover:border-[#64748B]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3-Stick Individual Selector */}
                <div className="p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-3">
                  <div className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                    Selecionar Vareta Individual (3 Varetas)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {STICK_META.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        data-testid={`select-stick-${st.id}`}
                        onClick={() => setSelectedStick(st.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-extrabold border text-left transition cursor-pointer ${
                          selectedStick === st.id
                            ? 'bg-[#EAB308]/20 text-[#FDE047] border-[#EAB308]'
                            : 'bg-[#0F172A] text-[#CBD5E1] border-[#334155] hover:border-[#64748B]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* Geometry Controls for Selected Stick */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* Comprimento */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#334155]">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Comprimento</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {activeStickData.lengthCm.toFixed(1)} cm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-stick-length"
                        min={selectedStick === 'spine' ? 42 : 22}
                        max={selectedStick === 'spine' ? 84 : 60}
                        step={0.5}
                        value={activeStickData.lengthCm}
                        onChange={(e) => updateStickField('lengthCm', Number(e.target.value))}
                        className="w-full accent-[#EAB308]"
                      />
                    </label>

                    {/* Espessura */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#334155]">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Espessura da Vareta</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {activeStickData.thicknessMm.toFixed(1)} mm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-stick-thickness"
                        min={1.0}
                        max={4.5}
                        step={0.1}
                        value={activeStickData.thicknessMm}
                        onChange={(e) => updateStickField('thicknessMm', Number(e.target.value))}
                        className="w-full accent-[#EAB308]"
                      />
                    </label>

                    {/* Curvatura / Envergadura */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#334155]">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Curvatura / Envergadura</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {(activeStickData.curvature * 100).toFixed(1)} cm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-stick-curvature"
                        min={-0.04}
                        max={0.09}
                        step={0.002}
                        value={activeStickData.curvature}
                        onChange={(e) => updateStickField('curvature', Number(e.target.value))}
                        className="w-full accent-[#EAB308]"
                      />
                    </label>

                    {/* Posição Vertical (Subir / Abaixar) */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#334155]">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Altura (Subir / Abaixar)</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {(activeStickData.offsetY * 100).toFixed(1)} cm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-stick-offset-y"
                        min={-0.07}
                        max={0.07}
                        step={0.002}
                        value={activeStickData.offsetY}
                        onChange={(e) => updateStickField('offsetY', Number(e.target.value))}
                        className="w-full accent-[#EAB308]"
                      />
                    </label>

                    {/* Posição Individual Horizontal */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#334155]">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Posição Lateral Individual</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {(activeStickData.offsetX * 100).toFixed(1)} cm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-stick-offset-x"
                        min={-0.055}
                        max={0.055}
                        step={0.002}
                        value={activeStickData.offsetX}
                        onChange={(e) => updateStickField('offsetX', Number(e.target.value))}
                        className="w-full accent-[#EAB308]"
                      />
                    </label>

                    {/* Tamanho do Bico da Pipa */}
                    <label className="block p-2.5 rounded-lg bg-[#0F1926] border border-[#EAB308]/40">
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span>Tamanho do Bico (Descoberto)</span>
                        <span className="text-[#FACC15] tabular-nums">
                          {config.frame.bicoSizeCm.toFixed(1)} cm
                        </span>
                      </div>
                      <input
                        type="range"
                        data-testid="slider-bico-size"
                        min={8.0}
                        max={28.0}
                        step={0.4}
                        value={config.frame.bicoSizeCm}
                        onChange={(e) =>
                          commitChange((next) => {
                            next.frame.bicoSizeCm = Number(e.target.value);
                            return next;
                          })
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3" data-testid="panel-personalizar">
                {/* Global Tools: Undo / Redo + Silk Color */}
                <div className="p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                      Seda & Ferramentas Gerais
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="btn-undo"
                        disabled={history.past.length === 0}
                        onClick={handleUndo}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-[#475569] text-xs font-bold text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        ↶ Desfazer
                      </button>
                      <button
                        type="button"
                        data-testid="btn-redo"
                        disabled={history.future.length === 0}
                        onClick={handleRedo}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] border border-[#475569] text-xs font-bold text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        ↷ Refazer
                      </button>
                    </div>
                  </div>

                  {/* Base Silk Color Picker */}
                  <div className="space-y-2.5">
                    <ColorPickerField
                      label="Cor da Seda"
                      testId="silk-base-color-picker"
                      value={config.silkBaseColor}
                      quickColors={QUICK_COLORS}
                      onChange={(col) =>
                        commitChange((next) => {
                          next.useClassicSilk = false;
                          next.silkBaseColor = col;
                          return next;
                        })
                      }
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          commitChange((next) => {
                            next.useClassicSilk = false;
                            next.silkBaseColor = '#f8fafc';
                            next.shapes = [];
                            return next;
                          })
                        }
                        className="px-2.5 py-1 rounded bg-[#0F172A] border border-[#475569] text-[11px] font-bold text-[#E2E8F0] hover:border-white cursor-pointer"
                      >
                        Seda Branca Limpa
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitChange((next) => {
                            next.useClassicSilk = true;
                            return next;
                          })
                        }
                        className="px-2.5 py-1 rounded bg-[#0F172A] border border-[#475569] text-[11px] font-bold text-[#FDE68A] hover:border-[#EAB308] cursor-pointer"
                      >
                        Padrão Clássico
                      </button>
                    </div>
                  </div>
                </div>

                {/* Add Geometric Shapes */}
                <div className="p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                    Adicionar Formas à Seda
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(SHAPE_LABELS) as SilkShapeKind[]).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        data-testid={`add-shape-${kind}`}
                        onClick={() => handleAddShape(kind)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] border border-[#475569] hover:border-[#EAB308] text-xs font-bold text-white cursor-pointer"
                      >
                        + {SHAPE_LABELS[kind]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Layers + Selected Shape Tools */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  {/* Added Shapes List */}
                  <div className="md:col-span-5 p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-2">
                    <div className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                      Formas na Pipa ({config.shapes.length})
                    </div>
                    {config.shapes.length === 0 ? (
                      <p className="text-xs text-[#94A3B8]">
                        Nenhuma forma adicionada ainda. Clique em um botão acima para adicionar faixas, círculos, estrelas ou recortes.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {config.shapes.map((sh, idx) => (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => setSelectedShapeId(sh.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                              sh.id === selectedShapeId
                                ? 'bg-[#EAB308]/20 border-[#EAB308] text-[#FDE047]'
                                : 'bg-[#0F172A] border-[#334155] text-[#E2E8F0]'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-white/40 shrink-0"
                                style={{ backgroundColor: sh.color }}
                              />
                              <span className="truncate">
                                #{idx + 1} {SHAPE_LABELS[sh.kind]}
                              </span>
                            </span>
                            <span className="text-[10px] text-[#94A3B8]">
                              {Math.round(sh.rotationDeg)}°
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Selected Shape Inspector */}
                  <div className="md:col-span-7 p-3 rounded-xl bg-[#1A283A] border border-[#334155] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                        Editar Forma Selecionada
                      </span>
                      {selectedShape && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveLayer(-1)}
                            title="Enviar para trás"
                            className="px-2 py-1 rounded bg-[#0F172A] border border-[#475569] text-[11px] font-bold cursor-pointer"
                          >
                            ↓ Trás
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveLayer(1)}
                            title="Trazer para frente"
                            className="px-2 py-1 rounded bg-[#0F172A] border border-[#475569] text-[11px] font-bold cursor-pointer"
                          >
                            ↑ Frente
                          </button>
                          <button
                            type="button"
                            data-testid="btn-duplicate-shape"
                            onClick={handleDuplicateShape}
                            className="px-2 py-1 rounded bg-[#1E3A5F] border border-[#38BDF8]/50 text-[11px] font-bold text-[#BAE6FD] cursor-pointer"
                          >
                            Duplicar
                          </button>
                          <button
                            type="button"
                            data-testid="btn-delete-shape"
                            onClick={handleDeleteShape}
                            className="px-2 py-1 rounded bg-[#7F1D1D] border border-[#EF4444]/60 text-[11px] font-bold text-[#FECACA] cursor-pointer"
                          >
                            Excluir
                          </button>
                        </div>
                      )}
                    </div>

                    {!selectedShape ? (
                      <p className="text-xs text-[#94A3B8]">
                        Adicione ou selecione uma forma na lista para mover, girar, redimensionar, duplicar ou mudar a cor.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        <ColorPickerField
                          key={selectedShape.id}
                          label="Cor da Forma"
                          testId="shape-color-picker"
                          value={selectedShape.color}
                          quickColors={QUICK_COLORS}
                          onChange={(col) => updateSelectedShape({ color: col })}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Mover Horizontal (X)</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {selectedShape.x.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-x"
                              min={-1.0}
                              max={1.0}
                              step={0.02}
                              value={selectedShape.x}
                              onChange={(e) => updateSelectedShape({ x: Number(e.target.value) })}
                              className="w-full accent-[#EAB308]"
                            />
                          </label>

                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Mover Vertical (Y)</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {selectedShape.y.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-y"
                              min={-1.0}
                              max={1.0}
                              step={0.02}
                              value={selectedShape.y}
                              onChange={(e) => updateSelectedShape({ y: Number(e.target.value) })}
                              className="w-full accent-[#EAB308]"
                            />
                          </label>

                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Girar</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {Math.round(selectedShape.rotationDeg)}°
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-rotation"
                              min={-180}
                              max={180}
                              step={1}
                              value={selectedShape.rotationDeg}
                              onChange={(e) =>
                                updateSelectedShape({ rotationDeg: Number(e.target.value) })
                              }
                              className="w-full accent-[#EAB308]"
                            />
                          </label>

                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Tamanho (Escala)</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {selectedShape.scale.toFixed(2)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-scale"
                              min={0.2}
                              max={2.4}
                              step={0.05}
                              value={selectedShape.scale}
                              onChange={(e) =>
                                updateSelectedShape({ scale: Number(e.target.value) })
                              }
                              className="w-full accent-[#EAB308]"
                            />
                          </label>

                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Largura</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {selectedShape.width.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-width"
                              min={0.08}
                              max={2.2}
                              step={0.02}
                              value={selectedShape.width}
                              onChange={(e) =>
                                updateSelectedShape({ width: Number(e.target.value) })
                              }
                              className="w-full accent-[#EAB308]"
                            />
                          </label>

                          <label className="block p-2 rounded-lg bg-[#0F1926] border border-[#334155]">
                            <div className="flex justify-between text-[11px] font-bold mb-1">
                              <span>Altura</span>
                              <span className="text-[#FACC15] tabular-nums">
                                {selectedShape.height.toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              data-testid="slider-shape-height"
                              min={0.08}
                              max={2.2}
                              step={0.02}
                              value={selectedShape.height}
                              onChange={(e) =>
                                updateSelectedShape({ height: Number(e.target.value) })
                              }
                              className="w-full accent-[#EAB308]"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
