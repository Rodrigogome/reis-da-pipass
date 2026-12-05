import React, { useRef, useState } from 'react';
import {
  EDITOR_CATALOG,
  EDITOR_CATEGORIES,
  type EditorCategoryId,
  type EditorEntityKind,
  type EditorSelection,
} from '../game/mapEditor';
import {
  BOT_SILK_PALETTES,
  BOT_SILK_PATTERNS,
  generateBotKiteBundle,
} from '../game/botKiteRandomizer';
import { ROD_FINISH_LABELS, type RodFinishId } from '../game/kiteCustomization';
import { kiteHasRabiola } from '../game/kiteInventory';
import type {
  BotPlacementSpec,
  HouseSpec,
  PoleSpec,
  RoadSegmentSpec,
  TerrainModSpec,
  TreeSpec,
  WallSpec,
  WorldMapDocument,
  WorldPropSpec,
  XepeiroPlacementSpec,
} from '../game/types';
import { terrainHeightAt } from '../game/worldLayout';

export interface EditorToolState {
  mode: 'select' | 'build';
  category: EditorCategoryId;
  catalogId: string;
  entityKind: EditorEntityKind | 'select';
  presetKey: string;
  rotationY: number;
  brushRadius: number;
  brushHeight: number;
  brushFalloff: 'smooth' | 'ridge' | 'flat';
  wireFromPoleId: string | null;
}

interface MapEditorModalProps {
  doc: WorldMapDocument;
  tool: EditorToolState;
  selected: EditorSelection | null;
  undoCount: number;
  statusMessage: string | null;
  saving: boolean;
  onToolChange: (updater: (prev: EditorToolState) => EditorToolState) => void;
  onUpdateDocument: (updater: (draft: WorldMapDocument) => void, recordUndo?: boolean) => void;
  onSelectEntity: (sel: EditorSelection | null) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onDisconnectPoleWires: (poleId: string) => void;
  onUndo: () => void;
  onSaveMap: () => void;
  onResetMap: () => void;
  onImportJson: (jsonText: string) => void;
  onTeleport: (target: 'bairro' | 'favela' | 'serra' | 'player') => void;
  onLogoutAdmin: () => void;
  onCloseEditor: () => void;
}

function degFromRad(rad: number): number {
  const deg = Math.round(((rad * 180) / Math.PI) % 360);
  return deg < 0 ? deg + 360 : deg;
}

function radFromDeg(deg: number): number {
  return (deg * Math.PI) / 180;
}

export const MapEditorModal: React.FC<MapEditorModalProps> = ({
  doc,
  tool,
  selected,
  undoCount,
  statusMessage,
  saving,
  onToolChange,
  onUpdateDocument,
  onSelectEntity,
  onDuplicateSelected,
  onDeleteSelected,
  onDisconnectPoleWires,
  onUndo,
  onSaveMap,
  onResetMap,
  onImportJson,
  onTeleport,
  onLogoutAdmin,
  onCloseEditor,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const itemsInCategory = EDITOR_CATALOG.filter(
    (item) => item.category === tool.category,
  );

  // Resolve selected object
  const selectedHouse: HouseSpec | undefined =
    selected?.kind === 'house'
      ? doc.houses.find((h) => h.id === selected.id)
      : undefined;
  const selectedTree: TreeSpec | undefined =
    selected?.kind === 'tree'
      ? doc.trees.find((t) => t.id === selected.id)
      : undefined;
  const selectedPole: PoleSpec | undefined =
    selected?.kind === 'pole'
      ? doc.poles.find((p) => p.id === selected.id)
      : undefined;
  const selectedRoad: RoadSegmentSpec | undefined =
    selected?.kind === 'asphalt'
      ? doc.asphaltRoads.find((r) => r.id === selected.id)
      : selected?.kind === 'dirt'
        ? doc.dirtRoads.find((r) => r.id === selected.id)
        : selected?.kind === 'sidewalk'
          ? doc.sidewalks.find((r) => r.id === selected.id)
          : undefined;
  const selectedWall: WallSpec | undefined =
    selected?.kind === 'wall'
      ? doc.walls.find((w) => w.id === selected.id)
      : undefined;
  const selectedProp: WorldPropSpec | undefined =
    selected?.kind === 'prop'
      ? doc.props.find((p) => p.id === selected.id)
      : undefined;
  const selectedTerrainMod: TerrainModSpec | undefined =
    selected?.kind === 'terrain'
      ? doc.terrainMods.find((m) => m.id === selected.id)
      : undefined;
  const selectedBot: BotPlacementSpec | undefined =
    selected?.kind === 'bot'
      ? (doc.bots ?? []).find((b) => b.id === selected.id)
      : undefined;
  const selectedXepeiro: XepeiroPlacementSpec | undefined =
    selected?.kind === 'xepeiro'
      ? (doc.xepeiros ?? []).find((x) => x.id === selected.id)
      : undefined;

  const hasSelectedObject = Boolean(
    selectedHouse ||
      selectedTree ||
      selectedPole ||
      selectedRoad ||
      selectedWall ||
      selectedProp ||
      selectedTerrainMod ||
      selectedBot ||
      selectedXepeiro,
  );

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rei-da-pipa-mapa-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updateSelectedEntity = <T extends object>(
    mutator: (draft: WorldMapDocument) => T | undefined,
    apply: (entity: T) => void,
  ) => {
    onUpdateDocument((draft) => {
      const entity = mutator(draft);
      if (entity) apply(entity);
    }, true);
  };

  const renderPositionControls = (
    x: number,
    y: number,
    z: number,
    rotY: number | null,
    onChangeCoords: (nx: number, ny: number, nz: number) => void,
    onChangeRot?: (nrot: number) => void,
    onSnapGround?: () => void,
  ) => (
    <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black uppercase tracking-wider text-[#FACC15]">
          Posição & Rotação
        </span>
        {onSnapGround && (
          <button
            type="button"
            onClick={onSnapGround}
            className="px-2 py-0.5 rounded bg-[#1E2F42] hover:bg-[#2A4159] border border-[#475569] text-[10px] font-bold text-[#BAE6FD] cursor-pointer"
          >
            Apoiar no Chão
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
        <div>
          <label className="block text-[#94A3B8] font-bold mb-0.5">X (m)</label>
          <input
            type="number"
            step="0.5"
            value={Math.round(x * 10) / 10}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onChangeCoords(v, y, z);
            }}
            className="w-full px-1.5 py-1 rounded bg-[#162230] border border-[#334155] text-white tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[#94A3B8] font-bold mb-0.5">Y (Alt)</label>
          <input
            type="number"
            step="0.25"
            value={Math.round(y * 100) / 100}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onChangeCoords(x, v, z);
            }}
            className="w-full px-1.5 py-1 rounded bg-[#162230] border border-[#334155] text-white tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[#94A3B8] font-bold mb-0.5">Z (m)</label>
          <input
            type="number"
            step="0.5"
            value={Math.round(z * 10) / 10}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onChangeCoords(x, y, v);
            }}
            className="w-full px-1.5 py-1 rounded bg-[#162230] border border-[#334155] text-white tabular-nums"
          />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 text-[10px] font-bold">
        <button
          type="button"
          onClick={() => onChangeCoords(x - 1, y, z)}
          className="py-1 rounded bg-[#1E2F42] hover:bg-[#2A4159] text-[#E2E8F0] cursor-pointer"
        >
          ← X-1
        </button>
        <button
          type="button"
          onClick={() => onChangeCoords(x + 1, y, z)}
          className="py-1 rounded bg-[#1E2F42] hover:bg-[#2A4159] text-[#E2E8F0] cursor-pointer"
        >
          X+1 →
        </button>
        <button
          type="button"
          onClick={() => onChangeCoords(x, y, z - 1)}
          className="py-1 rounded bg-[#1E2F42] hover:bg-[#2A4159] text-[#E2E8F0] cursor-pointer"
        >
          ↑ Z-1
        </button>
        <button
          type="button"
          onClick={() => onChangeCoords(x, y, z + 1)}
          className="py-1 rounded bg-[#1E2F42] hover:bg-[#2A4159] text-[#E2E8F0] cursor-pointer"
        >
          ↓ Z+1
        </button>
      </div>

      {rotY !== null && onChangeRot && (
        <div className="pt-1">
          <div className="flex items-center justify-between text-[11px] font-bold mb-1">
            <span className="text-[#94A3B8]">Girar</span>
            <span className="text-[#FDE68A] tabular-nums">{degFromRad(rotY)}°</span>
          </div>
          <input
            type="range"
            min="0"
            max="359"
            step="5"
            value={degFromRad(rotY)}
            onChange={(e) => onChangeRot(radFromDeg(parseFloat(e.target.value)))}
            className="w-full accent-[#EAB308] cursor-pointer"
          />
          <div className="grid grid-cols-4 gap-1 mt-1 text-[10px] font-bold">
            {[-45, -15, 15, 45].map((deltaDeg) => (
              <button
                key={deltaDeg}
                type="button"
                onClick={() => onChangeRot(rotY + radFromDeg(deltaDeg))}
                className="py-1 rounded bg-[#1E2F42] hover:bg-[#2A4159] text-[#E2E8F0] cursor-pointer"
              >
                {deltaDeg > 0 ? `+${deltaDeg}°` : `${deltaDeg}°`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      data-testid="map-editor-overlay"
      className="fixed inset-0 z-30 pointer-events-none select-none text-[#FFFBEB]"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* TOP TOOLBAR */}
      <div className="pointer-events-auto flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#131E29]/95 border-b-2 border-[#EAB308] shadow-[0_6px_20px_rgba(0,0,0,0.45)] overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-1 rounded bg-[#EAB308] text-[#131E29] text-[11px] font-black tracking-wider uppercase whitespace-nowrap">
            Editor F10 · Admin
          </span>
          <div className="flex items-center gap-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => onTeleport('bairro')}
              className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#334155] cursor-pointer whitespace-nowrap"
            >
              Entrada
            </button>
            <button
              type="button"
              onClick={() => onTeleport('favela')}
              className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#334155] cursor-pointer whitespace-nowrap"
            >
              Miolo
            </button>
            <button
              type="button"
              onClick={() => onTeleport('serra')}
              className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#334155] cursor-pointer whitespace-nowrap"
            >
              Pedra Grande
            </button>
            <button
              type="button"
              onClick={() => onTeleport('player')}
              className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#334155] cursor-pointer whitespace-nowrap"
            >
              Jogador
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={undoCount === 0}
            onClick={onUndo}
            className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] disabled:opacity-45 border border-[#475569] text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            Desfazer ({undoCount})
          </button>

          <button
            type="button"
            data-testid="editor-save-btn"
            disabled={saving}
            onClick={onSaveMap}
            className="px-2.5 py-1 rounded bg-[#22C55E] hover:bg-[#4ADE80] disabled:opacity-60 text-[#052E16] text-[11px] font-black border border-[#14532D] cursor-pointer whitespace-nowrap"
          >
            {saving ? 'Salvando...' : 'Salvar Mapa'}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#475569] text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            Exportar
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#475569] text-[11px] font-bold cursor-pointer whitespace-nowrap"
          >
            Importar
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-2 py-1 rounded bg-[#7F1D1D]/80 hover:bg-[#991B1B] border border-[#EF4444]/60 text-[11px] font-bold text-[#FECACA] cursor-pointer whitespace-nowrap"
            >
              Restaurar Padrão
            </button>
          ) : (
            <div className="flex items-center gap-1 bg-[#7F1D1D] px-2 py-0.5 rounded border border-[#EF4444]">
              <span className="text-[11px] font-bold text-[#FECACA]">Confirmar?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetMap();
                }}
                className="px-2 py-0.5 rounded bg-[#EF4444] text-white text-[11px] font-black cursor-pointer"
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 rounded bg-[#1E2F42] text-white text-[11px] font-bold cursor-pointer"
              >
                Não
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onLogoutAdmin}
            title="Encerrar sessão de administrador"
            className="px-2 py-1 rounded bg-transparent hover:bg-[#1E2F42] border border-[#475569] text-[11px] font-bold text-[#94A3B8] cursor-pointer whitespace-nowrap"
          >
            Sair Admin
          </button>

          <button
            type="button"
            data-testid="editor-close-btn"
            onClick={onCloseEditor}
            className="px-2.5 py-1 rounded bg-[#EAB308] hover:bg-[#FACC15] text-[#131E29] text-[11px] font-black border border-[#131E29] cursor-pointer whitespace-nowrap"
          >
            Voltar ao Jogo [F10]
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          data-testid="editor-status-msg"
          className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-lg bg-[#0F1823]/95 border border-[#38BDF8]/80 text-xs font-bold text-[#BAE6FD] shadow-[0_6px_18px_rgba(0,0,0,0.45)] whitespace-nowrap"
        >
          {statusMessage}
        </div>
      )}

      {/* LEFT SIDEBAR: TOOLS & CATEGORIES */}
      <div className="pointer-events-auto fixed left-3 top-[54px] bottom-3 w-[292px] flex flex-col rounded-xl bg-[#162230]/95 border-2 border-[#EAB308]/85 shadow-[0_12px_32px_rgba(0,0,0,0.55)] overflow-hidden">
        {/* Mode Switch */}
        <div className="p-2.5 border-b border-[#334155] grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="editor-mode-select"
            onClick={() =>
              onToolChange((prev) => ({
                ...prev,
                mode: 'select',
                entityKind: 'select',
                wireFromPoleId: null,
              }))
            }
            className={`py-2 rounded-lg text-xs font-black border cursor-pointer ${
              tool.mode === 'select'
                ? 'bg-[#EAB308] text-[#131E29] border-[#131E29]'
                : 'bg-[#0F1823] text-[#CBD5E1] border-[#334155] hover:bg-[#1E2F42]'
            }`}
          >
            Selecionar / Mover
          </button>
          <button
            type="button"
            data-testid="editor-mode-build"
            onClick={() => {
              const firstItem =
                itemsInCategory[0] ??
                EDITOR_CATALOG.find((c) => c.category === tool.category) ??
                EDITOR_CATALOG[0];
              onToolChange((prev) => ({
                ...prev,
                mode: 'build',
                catalogId: firstItem.id,
                entityKind: firstItem.entityKind,
                presetKey: firstItem.presetKey,
                wireFromPoleId: null,
              }));
            }}
            className={`py-2 rounded-lg text-xs font-black border cursor-pointer ${
              tool.mode === 'build'
                ? 'bg-[#38BDF8] text-[#082F49] border-[#0EA5E9]'
                : 'bg-[#0F1823] text-[#CBD5E1] border-[#334155] hover:bg-[#1E2F42]'
            }`}
          >
            Construir Objeto
          </button>
        </div>

        {/* 8 Categories */}
        <div className="p-2 border-b border-[#334155] grid grid-cols-2 gap-1">
          {EDITOR_CATEGORIES.map((cat) => {
            const active = tool.category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`editor-cat-${cat.id}`}
                onClick={() => {
                  const first = EDITOR_CATALOG.find((c) => c.category === cat.id);
                  onToolChange((prev) => ({
                    ...prev,
                    mode: 'build',
                    category: cat.id,
                    catalogId: first?.id ?? prev.catalogId,
                    entityKind: first?.entityKind ?? prev.entityKind,
                    presetKey: first?.presetKey ?? prev.presetKey,
                    wireFromPoleId: null,
                  }));
                }}
                className={`px-2 py-1.5 rounded text-[10.5px] leading-tight font-extrabold text-left border cursor-pointer ${
                  active && tool.mode === 'build'
                    ? 'bg-[#EAB308]/25 border-[#EAB308] text-[#FDE68A]'
                    : 'bg-[#0F1823] border-[#334155] text-[#CBD5E1] hover:bg-[#1E2F42]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Items list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {tool.mode === 'select' ? (
            <div className="p-2.5 rounded-lg bg-[#0F1823] border border-[#334155] text-xs space-y-2 text-[#CBD5E1]">
              <div className="font-black text-[#FACC15]">Modo Seleção & Edição</div>
              <p>
                Clique em qualquer casa, árvore, poste, rua, estrada de terra, muro,
                objeto ou elevação no mapa para selecionar.
              </p>
              <p>
                Com um item selecionado, segure{' '}
                <strong className="text-white">Shift + Clique Esq.</strong> no chão para
                movê-lo diretamente até lá!
              </p>
              <div className="pt-1 border-t border-[#334155] text-[11px] text-[#94A3B8] space-y-0.5 tabular-nums">
                <div>Casas no mapa: {doc.houses.length}</div>
                <div>Árvores: {doc.trees.length} · Postes: {doc.poles.length}</div>
                <div>Fios: {doc.wireLinks.length} · Muros: {doc.walls.length}</div>
                <div>
                  Ruas: {doc.asphaltRoads.length} · Terra: {doc.dirtRoads.length}
                </div>
                <div>Relevos editados: {doc.terrainMods.length}</div>
                <div>
                  Bots: {(doc.bots ?? []).length} · Xepeiros: {(doc.xepeiros ?? []).length}
                </div>
              </div>
            </div>
          ) : (
            itemsInCategory.map((item) => {
              const selectedItem = tool.catalogId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`editor-item-${item.id}`}
                  onClick={() =>
                    onToolChange((prev) => ({
                      ...prev,
                      mode: 'build',
                      catalogId: item.id,
                      entityKind: item.entityKind,
                      presetKey: item.presetKey,
                      wireFromPoleId: null,
                    }))
                  }
                  className={`w-full text-left p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    selectedItem
                      ? 'bg-[#1E3A5F] border-[#38BDF8] text-white'
                      : 'bg-[#0F1823] border-[#334155] text-[#CBD5E1] hover:bg-[#1E2F42]'
                  }`}
                >
                  <div className="text-xs font-black">{item.label}</div>
                  <div className="text-[11px] text-[#94A3B8] leading-snug mt-0.5">
                    {item.description}
                  </div>
                </button>
              );
            })
          )}

          {tool.mode === 'build' && tool.entityKind === 'wire' && (
            <div className="p-2.5 rounded-lg bg-[#0F1823] border border-[#38BDF8] text-xs text-[#BAE6FD]">
              {tool.wireFromPoleId ? (
                <div className="space-y-1.5">
                  <div>
                    1º poste marcado (<strong>{tool.wireFromPoleId}</strong>). Clique no
                    2º poste para{' '}
                    {tool.presetKey === 'wire_disconnect' ? 'remover os fios' : 'conectar o fio'}.
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onToolChange((prev) => ({ ...prev, wireFromPoleId: null }))
                    }
                    className="px-2 py-1 rounded bg-[#1E2F42] border border-[#475569] text-[11px] font-bold cursor-pointer"
                  >
                    Cancelar seleção do poste
                  </button>
                </div>
              ) : (
                <div>
                  Clique no 1º poste no mapa para{' '}
                  {tool.presetKey === 'wire_disconnect'
                    ? 'desconectar fios'
                    : 'iniciar um novo fio elétrico'}
                  .
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls Legend */}
        <div className="p-2 bg-[#0F1823] border-t border-[#334155] text-[10px] text-[#94A3B8] leading-relaxed">
          <div>
            <strong className="text-[#E2E8F0]">WASD + Espaço/C:</strong> Voar livre ·{' '}
            <strong className="text-[#E2E8F0]">Shift:</strong> Rápido
          </div>
          <div>
            <strong className="text-[#E2E8F0]">Botão Dir. (Arrastar):</strong> Girar câmera
          </div>
          <div>
            <strong className="text-[#E2E8F0]">Clique Esq:</strong> Colocar/Selecionar ·{' '}
            <strong className="text-[#E2E8F0]">Scroll:</strong> Girar peça
          </div>
        </div>
      </div>

      {/* RIGHT INSPECTOR PANEL (Selected Entity OR Terrain Sculpt Settings) */}
      {(hasSelectedObject || (tool.mode === 'build' && tool.entityKind === 'terrain')) && (
        <div className="pointer-events-auto fixed right-3 top-[54px] bottom-3 w-[288px] flex flex-col rounded-xl bg-[#162230]/95 border-2 border-[#EAB308]/85 shadow-[0_12px_32px_rgba(0,0,0,0.55)] overflow-hidden">
          <div className="px-3 py-2.5 border-b border-[#334155] flex items-center justify-between">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-[#FACC15]">
                Inspetor do Objeto
              </div>
              <div className="text-xs font-black text-white">
                {selectedHouse
                  ? `Casa (${selectedHouse.styleVariant})`
                  : selectedTree
                    ? `Árvore (${selectedTree.kind})`
                    : selectedPole
                      ? 'Poste de Energia'
                      : selectedRoad
                        ? selectedRoad.kind === 'dirt'
                          ? 'Estrada de Terra'
                          : selectedRoad.kind === 'alley'
                            ? 'Viela / Beco'
                            : selectedRoad.kind === 'sidewalk'
                              ? 'Calçada'
                              : 'Rua Asfaltada'
                        : selectedWall
                          ? `Muro (${selectedWall.style})`
                          : selectedProp
                            ? `Objeto (${selectedProp.kind})`
                            : selectedTerrainMod
                              ? `Terreno (${selectedTerrainMod.kind})`
                              : selectedBot
                                ? `Bot (${selectedBot.name})`
                                : selectedXepeiro
                                  ? `Xepeiro (${selectedXepeiro.name})`
                                  : 'Pincel de Terreno & Montanha'}
              </div>
            </div>
            {hasSelectedObject && (
              <button
                type="button"
                onClick={() => onSelectEntity(null)}
                className="px-2 py-1 rounded bg-[#1E2F42] hover:bg-[#293E56] text-[11px] font-bold text-[#CBD5E1] cursor-pointer"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
            {/* Build Mode Terrain Brush Controls */}
            {tool.mode === 'build' && tool.entityKind === 'terrain' && !hasSelectedObject && (
              <div className="space-y-3 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Raio da Área</span>
                    <span className="text-[#FACC15] tabular-nums">{tool.brushRadius} m</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="120"
                    step="2"
                    value={tool.brushRadius}
                    onChange={(e) =>
                      onToolChange((prev) => ({
                        ...prev,
                        brushRadius: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Altura / Força</span>
                    <span className="text-[#FACC15] tabular-nums">{tool.brushHeight} m</span>
                  </div>
                  <input
                    type="range"
                    min="2"
                    max="85"
                    step="1"
                    value={tool.brushHeight}
                    onChange={(e) =>
                      onToolChange((prev) => ({
                        ...prev,
                        brushHeight: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                </div>
                <p className="text-[11px] text-[#94A3B8]">
                  Clique no terreno para criar ou esculpir o relevo imediatamente no local
                  indicado pelo anel azul.
                </p>
              </div>
            )}

            {/* HOUSE INSPECTOR */}
            {selectedHouse && (
              <>
                {renderPositionControls(
                  selectedHouse.x,
                  selectedHouse.baseY,
                  selectedHouse.z,
                  selectedHouse.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.houses.find((h) => h.id === selectedHouse.id),
                      (h) => {
                        h.x = nx;
                        h.baseY = ny;
                        h.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => d.houses.find((h) => h.id === selectedHouse.id),
                      (h) => {
                        h.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => d.houses.find((h) => h.id === selectedHouse.id),
                      (h) => {
                        h.baseY = terrainHeightAt(h.x, h.z);
                      },
                    ),
                )}

                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#FACC15]">
                    Tamanho & Estilo
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Largura ({selectedHouse.width.toFixed(1)}m)
                      </label>
                      <input
                        type="range"
                        min="4"
                        max="24"
                        step="0.5"
                        value={selectedHouse.width}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.width = parseFloat(e.target.value);
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Profundidade ({selectedHouse.depth.toFixed(1)}m)
                      </label>
                      <input
                        type="range"
                        min="4"
                        max="24"
                        step="0.5"
                        value={selectedHouse.depth}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.depth = parseFloat(e.target.value);
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Pé-Direito ({selectedHouse.height.toFixed(1)}m)
                      </label>
                      <input
                        type="range"
                        min="2.5"
                        max="6.0"
                        step="0.1"
                        value={selectedHouse.height}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.height = parseFloat(e.target.value);
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Andares ({selectedHouse.stories})
                      </label>
                      <input
                        type="range"
                        min="1"
                        max="3"
                        step="1"
                        value={selectedHouse.stories}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              const parsed = parseInt(e.target.value, 10);
                              h.stories = (parsed >= 3 ? 3 : parsed <= 1 ? 1 : 2) as 1 | 2 | 3;
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Telhado
                      </label>
                      <select
                        value={selectedHouse.roofStyle}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.roofStyle = e.target.value as HouseSpec['roofStyle'];
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                      >
                        <option value="colonial">Telha Colonial</option>
                        <option value="laje">Laje</option>
                        <option value="brasilit">Brasilit</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Cor da Parede
                      </label>
                      <input
                        type="color"
                        value={selectedHouse.wallColor}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.wallColor = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedHouse.hasWaterTank}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.hasWaterTank = e.target.checked;
                            },
                          )
                        }
                      />
                      Caixa d’água
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedHouse.hasGarage)}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.hasGarage = e.target.checked;
                            },
                          )
                        }
                      />
                      Garagem
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedHouse.hasVeranda)}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.hasVeranda = e.target.checked;
                            },
                          )
                        }
                      />
                      Varanda
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedHouse.isBrickExposed)}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.houses.find((h) => h.id === selectedHouse.id),
                            (h) => {
                              h.isBrickExposed = e.target.checked;
                            },
                          )
                        }
                      />
                      Tijolo aparente
                    </label>
                  </div>
                </div>
              </>
            )}

            {/* TREE INSPECTOR */}
            {selectedTree && (
              <>
                {renderPositionControls(
                  selectedTree.x,
                  selectedTree.baseY ?? terrainHeightAt(selectedTree.x, selectedTree.z),
                  selectedTree.z,
                  selectedTree.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.trees.find((t) => t.id === selectedTree.id),
                      (t) => {
                        t.x = nx;
                        t.baseY = ny;
                        t.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => d.trees.find((t) => t.id === selectedTree.id),
                      (t) => {
                        t.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => d.trees.find((t) => t.id === selectedTree.id),
                      (t) => {
                        t.baseY = terrainHeightAt(t.x, t.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-1">
                      Espécie
                    </label>
                    <select
                      value={selectedTree.kind}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.trees.find((t) => t.id === selectedTree.id),
                          (t) => {
                            t.kind = e.target.value as TreeSpec['kind'];
                          },
                        )
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#162230] border border-[#334155] text-white"
                    >
                      <option value="mango">Mangueira</option>
                      <option value="ipe">Ipê Amarelo</option>
                      <option value="palm">Coqueiro</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold mb-1">
                      <span className="text-[#94A3B8]">Tamanho / Escala</span>
                      <span className="text-[#FACC15]">{selectedTree.scale.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="2.2"
                      step="0.05"
                      value={selectedTree.scale}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.trees.find((t) => t.id === selectedTree.id),
                          (t) => {
                            t.scale = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* POLE INSPECTOR */}
            {selectedPole && (
              <>
                {renderPositionControls(
                  selectedPole.x,
                  selectedPole.baseY ?? terrainHeightAt(selectedPole.x, selectedPole.z),
                  selectedPole.z,
                  selectedPole.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.poles.find((p) => p.id === selectedPole.id),
                      (p) => {
                        p.x = nx;
                        p.baseY = ny;
                        p.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => d.poles.find((p) => p.id === selectedPole.id),
                      (p) => {
                        p.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => d.poles.find((p) => p.id === selectedPole.id),
                      (p) => {
                        p.baseY = terrainHeightAt(p.x, p.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={selectedPole.hasTransformer}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.poles.find((p) => p.id === selectedPole.id),
                          (p) => {
                            p.hasTransformer = e.target.checked;
                          },
                        )
                      }
                    />
                    Incluir Transformador
                  </label>
                  <button
                    type="button"
                    onClick={() => onDisconnectPoleWires(selectedPole.id)}
                    className="w-full py-1.5 rounded bg-[#1E2F42] hover:bg-[#293E56] border border-[#475569] text-[11px] font-bold text-[#BAE6FD] cursor-pointer"
                  >
                    Remover Fios Ligados a Este Poste (
                    {
                      doc.wireLinks.filter(
                        (w) =>
                          w.fromPoleId === selectedPole.id || w.toPoleId === selectedPole.id,
                      ).length
                    }
                    )
                  </button>
                </div>
              </>
            )}

            {/* ROAD / DIRT ROAD / SIDEWALK INSPECTOR */}
            {selectedRoad && selected && (
              <>
                {renderPositionControls(
                  selectedRoad.x,
                  selectedRoad.baseY ?? terrainHeightAt(selectedRoad.x, selectedRoad.z),
                  selectedRoad.z,
                  selectedRoad.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => {
                        const list =
                          selected.kind === 'asphalt'
                            ? d.asphaltRoads
                            : selected.kind === 'dirt'
                              ? d.dirtRoads
                              : d.sidewalks;
                        return list.find((r) => r.id === selectedRoad.id);
                      },
                      (r) => {
                        r.x = nx;
                        r.baseY = ny;
                        r.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => {
                        const list =
                          selected.kind === 'asphalt'
                            ? d.asphaltRoads
                            : selected.kind === 'dirt'
                              ? d.dirtRoads
                              : d.sidewalks;
                        return list.find((r) => r.id === selectedRoad.id);
                      },
                      (r) => {
                        r.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => {
                        const list =
                          selected.kind === 'asphalt'
                            ? d.asphaltRoads
                            : selected.kind === 'dirt'
                              ? d.dirtRoads
                              : d.sidewalks;
                        return list.find((r) => r.id === selectedRoad.id);
                      },
                      (r) => {
                        r.baseY = terrainHeightAt(r.x, r.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-[#94A3B8]">Largura</span>
                      <span className="text-[#FACC15]">{selectedRoad.width.toFixed(1)}m</span>
                    </div>
                    <input
                      type="range"
                      min="2"
                      max="120"
                      step="0.5"
                      value={selectedRoad.width}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => {
                            const list =
                              selected.kind === 'asphalt'
                                ? d.asphaltRoads
                                : selected.kind === 'dirt'
                                  ? d.dirtRoads
                                  : d.sidewalks;
                            return list.find((r) => r.id === selectedRoad.id);
                          },
                          (r) => {
                            r.width = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-[#94A3B8]">Comprimento</span>
                      <span className="text-[#FACC15]">{selectedRoad.length.toFixed(1)}m</span>
                    </div>
                    <input
                      type="range"
                      min="3"
                      max="220"
                      step="1"
                      value={selectedRoad.length}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => {
                            const list =
                              selected.kind === 'asphalt'
                                ? d.asphaltRoads
                                : selected.kind === 'dirt'
                                  ? d.dirtRoads
                                  : d.sidewalks;
                            return list.find((r) => r.id === selectedRoad.id);
                          },
                          (r) => {
                            r.length = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedRoad.followTerrain)}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => {
                            const list =
                              selected.kind === 'asphalt'
                                ? d.asphaltRoads
                                : selected.kind === 'dirt'
                                  ? d.dirtRoads
                                  : d.sidewalks;
                            return list.find((r) => r.id === selectedRoad.id);
                          },
                          (r) => {
                            r.followTerrain = e.target.checked;
                          },
                        )
                      }
                    />
                    Acompanhar relevo do terreno
                  </label>
                </div>
              </>
            )}

            {/* WALL INSPECTOR */}
            {selectedWall && (
              <>
                {renderPositionControls(
                  selectedWall.x,
                  selectedWall.baseY ?? terrainHeightAt(selectedWall.x, selectedWall.z),
                  selectedWall.z,
                  selectedWall.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.walls.find((w) => w.id === selectedWall.id),
                      (w) => {
                        w.x = nx;
                        w.baseY = ny;
                        w.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => d.walls.find((w) => w.id === selectedWall.id),
                      (w) => {
                        w.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => d.walls.find((w) => w.id === selectedWall.id),
                      (w) => {
                        w.baseY = terrainHeightAt(w.x, w.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Comprimento ({selectedWall.length.toFixed(1)}m)
                      </label>
                      <input
                        type="range"
                        min="2"
                        max="60"
                        step="0.5"
                        value={selectedWall.length}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.walls.find((w) => w.id === selectedWall.id),
                            (w) => {
                              w.length = parseFloat(e.target.value);
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold">
                        Altura ({selectedWall.height.toFixed(1)}m)
                      </label>
                      <input
                        type="range"
                        min="0.8"
                        max="4.0"
                        step="0.1"
                        value={selectedWall.height}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.walls.find((w) => w.id === selectedWall.id),
                            (w) => {
                              w.height = parseFloat(e.target.value);
                            },
                          )
                        }
                        className="w-full accent-[#EAB308]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Estilo
                      </label>
                      <select
                        value={selectedWall.style}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.walls.find((w) => w.id === selectedWall.id),
                            (w) => {
                              w.style = e.target.value as WallSpec['style'];
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                      >
                        <option value="alvenaria">Alvenaria</option>
                        <option value="tijolo">Tijolo Baiano</option>
                        <option value="grade">Gradil / Grade</option>
                        <option value="madeira">Cerca Madeira</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Cor
                      </label>
                      <input
                        type="color"
                        value={selectedWall.color}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => d.walls.find((w) => w.id === selectedWall.id),
                            (w) => {
                              w.color = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedWall.hasGate)}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.walls.find((w) => w.id === selectedWall.id),
                          (w) => {
                            w.hasGate = e.target.checked;
                          },
                        )
                      }
                    />
                    Vão com Portão Aberto (passagem)
                  </label>
                </div>
              </>
            )}

            {/* PROP INSPECTOR */}
            {selectedProp && (
              <>
                {renderPositionControls(
                  selectedProp.x,
                  selectedProp.baseY ?? terrainHeightAt(selectedProp.x, selectedProp.z),
                  selectedProp.z,
                  selectedProp.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.props.find((p) => p.id === selectedProp.id),
                      (p) => {
                        p.x = nx;
                        p.baseY = ny;
                        p.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => d.props.find((p) => p.id === selectedProp.id),
                      (p) => {
                        p.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => d.props.find((p) => p.id === selectedProp.id),
                      (p) => {
                        p.baseY = terrainHeightAt(p.x, p.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-[#94A3B8]">Escala</span>
                      <span className="text-[#FACC15]">{selectedProp.scale.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="2.5"
                      step="0.05"
                      value={selectedProp.scale}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.props.find((p) => p.id === selectedProp.id),
                          (p) => {
                            p.scale = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* TERRAIN MOD INSPECTOR */}
            {selectedTerrainMod && (
              <>
                {renderPositionControls(
                  selectedTerrainMod.x,
                  selectedTerrainMod.targetY ?? terrainHeightAt(selectedTerrainMod.x, selectedTerrainMod.z),
                  selectedTerrainMod.z,
                  null,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => d.terrainMods.find((m) => m.id === selectedTerrainMod.id),
                      (m) => {
                        m.x = nx;
                        m.z = nz;
                        if (m.kind === 'flatten') {
                          m.targetY = ny;
                        }
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-1">
                      Tipo de Relevo
                    </label>
                    <select
                      value={selectedTerrainMod.kind}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.terrainMods.find((m) => m.id === selectedTerrainMod.id),
                          (m) => {
                            m.kind = e.target.value as TerrainModSpec['kind'];
                          },
                        )
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#162230] border border-[#334155] text-white"
                    >
                      <option value="mountain">Montanha</option>
                      <option value="hill">Morro</option>
                      <option value="raise">Elevar</option>
                      <option value="lower">Rebaixar</option>
                      <option value="flatten">Nivelar</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-[#94A3B8]">Raio</span>
                      <span className="text-[#FACC15]">
                        {selectedTerrainMod.radius.toFixed(0)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min="8"
                      max="160"
                      step="2"
                      value={selectedTerrainMod.radius}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.terrainMods.find((m) => m.id === selectedTerrainMod.id),
                          (m) => {
                            m.radius = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-[#94A3B8]">Altura / Intensidade</span>
                      <span className="text-[#FACC15]">
                        {selectedTerrainMod.heightDelta.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="95"
                      step="1"
                      value={selectedTerrainMod.heightDelta}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => d.terrainMods.find((m) => m.id === selectedTerrainMod.id),
                          (m) => {
                            m.heightDelta = parseFloat(e.target.value);
                          },
                        )
                      }
                      className="w-full accent-[#EAB308]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* BOT INSPECTOR */}
            {selectedBot && (
              <>
                {renderPositionControls(
                  selectedBot.x,
                  selectedBot.baseY ?? terrainHeightAt(selectedBot.x, selectedBot.z),
                  selectedBot.z,
                  selectedBot.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                      (b) => {
                        b.x = nx;
                        b.baseY = ny;
                        b.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                      (b) => {
                        b.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                      (b) => {
                        b.baseY = terrainHeightAt(b.x, b.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#FACC15]">
                    Dados do Bot
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                      Nome
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={selectedBot.name}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                          (b) => {
                            b.name = e.target.value;
                          },
                        )
                      }
                      className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                    />
                  </div>
                  <div>
                    <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#E2E8F0] cursor-pointer py-0.5">
                      <span>Pipa aleatória (modelo)</span>
                      <input
                        type="checkbox"
                        data-testid="bot-random-model-toggle"
                        checked={selectedBot.randomModel === true}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomModel = e.target.checked;
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4"
                      />
                    </label>
                    {!selectedBot.randomModel && (
                      <>
                        <label className="block text-[11px] text-[#94A3B8] font-bold mt-1 mb-0.5">
                          Modelo da Pipa
                        </label>
                        <select
                          value={selectedBot.modelId}
                          onChange={(e) =>
                            updateSelectedEntity(
                              (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                              (b) => {
                                b.modelId = e.target.value as BotPlacementSpec['modelId'];
                                if (!kiteHasRabiola(b.modelId)) {
                                  b.fixedRabiolaMeters = 0;
                                }
                              },
                            )
                          }
                          className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                        >
                          <option value="flechinha">Flechinha</option>
                          <option value="peixinho">Peixinho</option>
                          <option value="raia">Raia</option>
                          <option value="tradicional">Pipa Clássica</option>
                        </select>
                      </>
                    )}
                  </div>

                  {/* Personalização, Estampa, Cores, Varetas & Rabiola */}
                  <div className="pt-2 border-t border-[#1E293B] space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#38BDF8]">
                      Personalização da Pipa
                    </div>
                    <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <span>Personalização aleatória</span>
                      <input
                        type="checkbox"
                        checked={selectedBot.randomCustomization !== false}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomCustomization = e.target.checked;
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <span>Estampa aleatória</span>
                      <input
                        type="checkbox"
                        checked={
                          selectedBot.randomCustomization !== false &&
                          selectedBot.randomPattern !== false
                        }
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomPattern = e.target.checked;
                              if (e.target.checked && b.randomCustomization === false) {
                                b.randomCustomization = true;
                              }
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4"
                      />
                    </label>
                    {(selectedBot.randomCustomization === false ||
                      selectedBot.randomPattern === false) && (
                      <select
                        value={selectedBot.fixedPatternId ?? BOT_SILK_PATTERNS[0].id}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.fixedPatternId = e.target.value;
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white text-[11px]"
                      >
                        {BOT_SILK_PATTERNS.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            Estampa: {pt.label}
                          </option>
                        ))}
                      </select>
                    )}

                    <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <span>Cores aleatórias</span>
                      <input
                        type="checkbox"
                        checked={
                          selectedBot.randomCustomization !== false &&
                          selectedBot.randomColors !== false
                        }
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomColors = e.target.checked;
                              if (e.target.checked && b.randomCustomization === false) {
                                b.randomCustomization = true;
                              }
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4"
                      />
                    </label>
                    {(selectedBot.randomCustomization === false ||
                      selectedBot.randomColors === false) && (
                      <select
                        value={selectedBot.fixedPaletteId ?? BOT_SILK_PALETTES[0].id}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.fixedPaletteId = e.target.value;
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white text-[11px]"
                      >
                        {BOT_SILK_PALETTES.map((pal) => (
                          <option key={pal.id} value={pal.id}>
                            Cores: {pal.label}
                          </option>
                        ))}
                      </select>
                    )}

                    <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <span>Varetas aleatórias</span>
                      <input
                        type="checkbox"
                        checked={
                          selectedBot.randomCustomization !== false &&
                          selectedBot.randomRods !== false
                        }
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomRods = e.target.checked;
                              if (e.target.checked && b.randomCustomization === false) {
                                b.randomCustomization = true;
                              }
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4"
                      />
                    </label>
                    {(selectedBot.randomCustomization === false ||
                      selectedBot.randomRods === false) && (
                      <select
                        value={selectedBot.fixedRodFinish ?? 'bambu_natural'}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.fixedRodFinish = e.target.value as RodFinishId;
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white text-[11px]"
                      >
                        {(Object.keys(ROD_FINISH_LABELS) as RodFinishId[]).map((rf) => (
                          <option key={rf} value={rf}>
                            Vareta: {ROD_FINISH_LABELS[rf]}
                          </option>
                        ))}
                      </select>
                    )}

                    <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <span>
                        Rabiola aleatória
                        {!selectedBot.randomModel && !kiteHasRabiola(selectedBot.modelId)
                          ? ' (Raia sem rabiola)'
                          : ''}
                      </span>
                      <input
                        type="checkbox"
                        disabled={!selectedBot.randomModel && !kiteHasRabiola(selectedBot.modelId)}
                        checked={
                          selectedBot.randomRabiola !== false &&
                          (selectedBot.randomModel === true ||
                            kiteHasRabiola(selectedBot.modelId))
                        }
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.randomRabiola = e.target.checked;
                            },
                          )
                        }
                        className="accent-[#EAB308] w-4 h-4 disabled:opacity-40"
                      />
                    </label>
                    {selectedBot.randomRabiola === false &&
                      (selectedBot.randomModel === true || kiteHasRabiola(selectedBot.modelId)) && (
                        <div>
                          <div className="flex justify-between text-[10px] font-bold">
                            <span className="text-[#94A3B8]">Rabiola fixa</span>
                            <span className="text-[#FACC15]">
                              {selectedBot.fixedRabiolaMeters ?? 8}m
                            </span>
                          </div>
                          <input
                            type="range"
                            min="3"
                            max="22"
                            step="1"
                            value={selectedBot.fixedRabiolaMeters ?? 8}
                            onChange={(e) =>
                              updateSelectedEntity(
                                (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                                (b) => {
                                  b.fixedRabiolaMeters = parseInt(e.target.value, 10);
                                },
                              )
                            }
                            className="w-full accent-[#EAB308]"
                          />
                        </div>
                      )}

                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedEntity(
                          (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                          (b) => {
                            const bundle = generateBotKiteBundle({
                              spec: {
                                ...b,
                                randomCustomization: true,
                                randomPattern: true,
                                randomColors: true,
                                randomRods: true,
                                randomRabiola: true,
                              },
                            });
                            b.modelId = bundle.modelId;
                            b.fixedPatternId = bundle.patternId;
                            b.fixedPaletteId = bundle.paletteId;
                            b.fixedRodFinish = bundle.rodFinish;
                            b.fixedRabiolaMeters = bundle.rabiolaMeters;
                            b.customization = bundle.customization;
                          },
                        )
                      }
                      className="w-full py-1.5 rounded bg-[#1E293B] hover:bg-[#334155] border border-[#475569] text-[#FACC15] text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      Sortear Nova Combinação
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Camisa
                      </label>
                      <input
                        type="color"
                        value={selectedBot.shirtHex}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.shirtHex = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Boné
                      </label>
                      <input
                        type="color"
                        value={selectedBot.capHex}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.bots ?? []).find((b) => b.id === selectedBot.id),
                            (b) => {
                              b.capHex = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* XEPEIRO INSPECTOR */}
            {selectedXepeiro && (
              <>
                {renderPositionControls(
                  selectedXepeiro.x,
                  selectedXepeiro.baseY ?? terrainHeightAt(selectedXepeiro.x, selectedXepeiro.z),
                  selectedXepeiro.z,
                  selectedXepeiro.rotationY,
                  (nx, ny, nz) =>
                    updateSelectedEntity(
                      (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                      (x) => {
                        x.x = nx;
                        x.baseY = ny;
                        x.z = nz;
                      },
                    ),
                  (nrot) =>
                    updateSelectedEntity(
                      (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                      (x) => {
                        x.rotationY = nrot;
                      },
                    ),
                  () =>
                    updateSelectedEntity(
                      (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                      (x) => {
                        x.baseY = terrainHeightAt(x.x, x.z);
                      },
                    ),
                )}
                <div className="space-y-2 p-2.5 rounded-lg bg-[#0F1823] border border-[#334155]">
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#FACC15]">
                    Dados do Xepeiro
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                      Nome
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={selectedXepeiro.name}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                          (x) => {
                            x.name = e.target.value;
                          },
                        )
                      }
                      className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                      Locomoção
                    </label>
                    <select
                      value={selectedXepeiro.transport}
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                          (x) => {
                            x.transport = e.target.value === 'bike' ? 'bike' : 'foot';
                            if (x.transport === 'bike' && !x.bikeColor) {
                              x.bikeColor = '#2563eb';
                              x.bikeAccent = '#facc15';
                            }
                          },
                        )
                      }
                      className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                    >
                      <option value="foot">A Pé</option>
                      <option value="bike">De Bicicleta</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                      Comportamento
                    </label>
                    <select
                      value={
                        selectedXepeiro.role ??
                        (selectedXepeiro.transport === 'foot' ? 'hibrido' : 'xepeiro')
                      }
                      onChange={(e) =>
                        updateSelectedEntity(
                          (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                          (x) => {
                            const val = e.target.value;
                            x.role =
                              val === 'empinar' || val === 'hibrido' || val === 'xepeiro'
                                ? val
                                : 'hibrido';
                            if (x.role !== 'xepeiro' && !x.modelId) {
                              x.modelId = 'peixinho';
                            }
                          },
                        )
                      }
                      className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                    >
                      <option value="hibrido">Xepar e Empinar Pipa</option>
                      <option value="xepeiro">Apenas Xepar (Correr atrás de pipa)</option>
                      <option value="empinar">Empinar Pipa</option>
                    </select>
                  </div>
                  {(selectedXepeiro.role ??
                    (selectedXepeiro.transport === 'foot' ? 'hibrido' : 'xepeiro')) !==
                    'xepeiro' && (
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Modelo da Pipa
                      </label>
                      <select
                        value={selectedXepeiro.modelId ?? 'peixinho'}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                            (x) => {
                              x.modelId = e.target.value as BotPlacementSpec['modelId'];
                            },
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#162230] border border-[#334155] text-white"
                      >
                        <option value="peixinho">Peixinho</option>
                        <option value="flechinha">Flechinha</option>
                        <option value="raia">Raia</option>
                        <option value="tradicional">Pipa Clássica</option>
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Camisa
                      </label>
                      <input
                        type="color"
                        value={selectedXepeiro.shirtHex}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                            (x) => {
                              x.shirtHex = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Boné
                      </label>
                      <input
                        type="color"
                        value={selectedXepeiro.capHex}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                            (x) => {
                              x.capHex = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                  </div>
                  {selectedXepeiro.transport === 'bike' && (
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] font-bold mb-0.5">
                        Cor da Bicicleta
                      </label>
                      <input
                        type="color"
                        value={selectedXepeiro.bikeColor ?? '#2563eb'}
                        onChange={(e) =>
                          updateSelectedEntity(
                            (d) => (d.xepeiros ?? []).find((x) => x.id === selectedXepeiro.id),
                            (x) => {
                              x.bikeColor = e.target.value;
                            },
                          )
                        }
                        className="w-full h-7 rounded bg-[#162230] border border-[#334155] cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {hasSelectedObject && (
            <div className="p-2.5 border-t border-[#334155] grid grid-cols-2 gap-2 bg-[#0F1823]">
              <button
                type="button"
                data-testid="editor-duplicate-btn"
                onClick={onDuplicateSelected}
                className="py-2 rounded-lg bg-[#1E2F42] hover:bg-[#293E56] border border-[#38BDF8]/70 text-xs font-black text-[#BAE6FD] cursor-pointer"
              >
                Duplicar
              </button>
              <button
                type="button"
                data-testid="editor-delete-btn"
                onClick={onDeleteSelected}
                className="py-2 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] border border-[#EF4444] text-xs font-black text-[#FECACA] cursor-pointer"
              >
                Excluir
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
