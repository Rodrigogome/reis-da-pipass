import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { BikeShopModal } from './components/BikeShopModal';
import { HudOverlay } from './components/HudOverlay';
import { InventoryModal } from './components/InventoryModal';
import { MapEditorModal, type EditorToolState } from './components/MapEditorModal';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { ShopModal } from './components/ShopModal';
import { TitleScreen } from './components/TitleScreen';
import {
  createInitialInventoryState,
  type InventoryState,
} from './game/kiteInventory';
import {
  connectPolesWithWire,
  createBotFromPreset,
  createHouseFromPreset,
  createPoleFromPreset,
  createPropFromPreset,
  createRoadFromPreset,
  createTerrainModFromPreset,
  createTreeFromPreset,
  createWallFromPreset,
  createXepeiroFromPreset,
  deleteEntityFromMap,
  disconnectPolesWires,
  duplicateEntityInMap,
  EDITOR_CATALOG,
  pickEntityAtWorldPoint,
  UndoStack,
  type EditorSelection,
} from './game/mapEditor';
import { ThreeEngine } from './game/ThreeEngine';
import type { GamePhase, GameSettings, HudSnapshot, WorldMapDocument } from './game/types';
import {
  buildDefaultWorldMap,
  surfaceHeightAt,
  terrainHeightAt,
} from './game/worldLayout';
import {
  clearWorldMapLocalCache,
  cloneWorldMapDocument,
  saveWorldMapLocalCache,
  validateWorldMapDocument,
} from './game/worldMapData';

const INITIAL_HUD: HudSnapshot = {
  zone: 'Largo da Entrada · Comunidade',
  compassDeg: 355,
  compassLabel: 'N',
  altitude: 0,
  isGrounded: true,
  isSprinting: false,
  pointerLocked: false,
  kiteMode: 'stowed',
  lineLength: 15.5,
  tensionPct: 38,
  windSpeedKmh: 26,
  kiteAltitude: 0,
  canCollect: false,
  kiteHint: null,
  isPulling: false,
  isSpinning: false,
  desbiqueActive: false,
  bicoAngleDeg: 5,
  lineSlackM: 0,
  nearShopCounter: false,
  isZooming: false,
  zoomMultiplier: 1,
  rigPalmRollDeg: -6,
  rigCupped: 0,
  rigZoomDropY: 0,
  rigReelBlend: 0,
  equippedKiteName: null,
  equippedKiteModelId: null,
  equippedHasRabiola: false,
  equippedRabiolaMeters: 0,
  coins: 150,
  cruzoActive: false,
  cruzoProgressPct: 0,
  cruzoBotName: null,
  rabiolaSnagActive: false,
  rabiolaSnagMode: null,
  rabiolaSnagTargetName: null,
  rabiolaSnagProgressPct: 0,
  rabiolaSnagRemainingSec: 0,
  nearbyCutKiteName: null,
  nearbyGrabbableLineKiteName: null,
  isHoldingRecoveredLine: false,
  maxLineLength: 55,
  botsFlyingCount: 0,
  cutKitesCount: 0,
  nearBikeShopCounter: false,
  ownedBikesCount: 0,
  equippedBikeName: null,
  isRidingBike: false,
  bikeSpeedKmh: 0,
  activeBairroHunters: 0,
  activeFavelaHunters: 0,
  botMaxLineMin: 300,
  botMaxLineMax: 500,
};

function checkAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function detectTouchLayout(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || window.innerWidth < 900;
}

const INITIAL_EDITOR_TOOL: EditorToolState = {
  mode: 'build',
  category: 'casas',
  catalogId: EDITOR_CATALOG[0].id,
  entityKind: EDITOR_CATALOG[0].entityKind,
  presetKey: EDITOR_CATALOG[0].presetKey,
  rotationY: 0,
  brushRadius: 42,
  brushHeight: 22,
  brushFalloff: 'smooth',
  wireFromPoleId: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ThreeEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>(() =>
    checkAutostart() ? 'playing' : 'title',
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [inventory, setInventory] = useState<InventoryState>(() =>
    createInitialInventoryState(),
  );
  const [settings, setSettings] = useState<GameSettings>({
    sensitivity: 1.0,
    muted: false,
    showHelp: false,
  });
  const [isTouchLayout, setIsTouchLayout] = useState<boolean>(detectTouchLayout);

  // Admin & F10 Map Editor State (auth token held strictly in memory, never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [editorDoc, setEditorDoc] = useState<WorldMapDocument | null>(null);
  const [editorTool, setEditorTool] = useState<EditorToolState>(INITIAL_EDITOR_TOOL);
  const [editorSelection, setEditorSelection] = useState<EditorSelection | null>(null);
  const [editorStatusMsg, setEditorStatusMsg] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);
  const [undoCount, setUndoCount] = useState(0);

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const adminTokenRef = useRef<string | null>(adminToken);
  adminTokenRef.current = adminToken;
  const editorToolRef = useRef<EditorToolState>(editorTool);
  editorToolRef.current = editorTool;
  const editorSelectionRef = useRef<EditorSelection | null>(editorSelection);
  editorSelectionRef.current = editorSelection;
  const undoStackRef = useRef<UndoStack>(new UndoStack(45));
  const preEditorPhaseRef = useRef<GamePhase>('playing');
  const pendingSaveAfterAuthRef = useRef(false);

  // Keep body data-state synchronized with GamePhase
  useEffect(() => {
    document.body.dataset.state = phase;
    engineRef.current?.setPhase(phase);
  }, [phase]);

  // Keep engine settings synchronized
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  // Keep ThreeEngine 3D editor preview/gizmos synchronized
  useEffect(() => {
    engineRef.current?.setEditorCursorConfig({
      active: phase === 'editor',
      kind: editorTool.mode === 'select' ? 'select' : editorTool.entityKind,
      presetKey: editorTool.presetKey,
      rotationY: editorTool.rotationY,
      brushRadius: editorTool.brushRadius,
      brushHeight: editorTool.brushHeight,
      selected: editorSelection,
      wireFromPoleId: editorTool.wireFromPoleId,
    });
  }, [phase, editorTool, editorSelection]);

  // Track responsive touch layout on resize
  useEffect(() => {
    const onResize = () => setIsTouchLayout(detectTouchLayout());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const flashEditorStatus = useCallback((msg: string) => {
    setEditorStatusMsg(msg);
  }, []);

  const commitEditorDoc = useCallback(
    (
      nextDoc: WorldMapDocument,
      options?: { pushUndoFrom?: WorldMapDocument; rebuildTerrain?: boolean },
    ) => {
      if (options?.pushUndoFrom) {
        undoStackRef.current.push(options.pushUndoFrom);
        setUndoCount(undoStackRef.current.length);
      }
      const cloned = cloneWorldMapDocument(nextDoc);
      setEditorDoc(cloned);
      engineRef.current?.applyWorldMapDocument(
        cloned,
        options?.rebuildTerrain ?? true,
      );
    },
    [],
  );

  const handleUpdateDocument = useCallback(
    (updater: (draft: WorldMapDocument) => void, recordUndo = true) => {
      const current = engineRef.current?.getWorldMapDocument();
      if (!current) return;
      const before = recordUndo ? cloneWorldMapDocument(current) : undefined;
      updater(current);
      commitEditorDoc(current, {
        pushUndoFrom: before,
        rebuildTerrain: true,
      });
    },
    [commitEditorDoc],
  );

  const handleUndo = useCallback(() => {
    const prevDoc = undoStackRef.current.pop();
    if (!prevDoc) return;
    setUndoCount(undoStackRef.current.length);
    setEditorSelection(null);
    setEditorDoc(prevDoc);
    engineRef.current?.applyWorldMapDocument(prevDoc, true);
    flashEditorStatus('Alteração desfeita.');
  }, [flashEditorStatus]);

  const handleDeleteSelected = useCallback(() => {
    const sel = editorSelectionRef.current;
    if (!sel) return;
    const current = engineRef.current?.getWorldMapDocument();
    if (!current) return;
    const before = cloneWorldMapDocument(current);
    const removed = deleteEntityFromMap(current, sel);
    if (!removed) return;
    setEditorSelection(null);
    commitEditorDoc(current, {
      pushUndoFrom: before,
      rebuildTerrain: sel.kind === 'terrain',
    });
    flashEditorStatus('Objeto removido do mapa.');
  }, [commitEditorDoc, flashEditorStatus]);

  const handleDuplicateSelected = useCallback(() => {
    const sel = editorSelectionRef.current;
    if (!sel) return;
    const current = engineRef.current?.getWorldMapDocument();
    if (!current) return;
    const before = cloneWorldMapDocument(current);
    const nextSel = duplicateEntityInMap(current, sel);
    if (!nextSel) return;
    setEditorSelection(nextSel);
    commitEditorDoc(current, {
      pushUndoFrom: before,
      rebuildTerrain: sel.kind === 'terrain',
    });
    flashEditorStatus('Objeto duplicado.');
  }, [commitEditorDoc, flashEditorStatus]);

  const handleDisconnectPoleWires = useCallback(
    (poleId: string) => {
      const current = engineRef.current?.getWorldMapDocument();
      if (!current) return;
      const before = cloneWorldMapDocument(current);
      const count = disconnectPolesWires(current, poleId, null);
      if (count === 0) {
        flashEditorStatus('Nenhum fio conectado a este poste.');
        return;
      }
      commitEditorDoc(current, { pushUndoFrom: before, rebuildTerrain: false });
      flashEditorStatus(`${count} fio(s) removido(s) do poste.`);
    },
    [commitEditorDoc, flashEditorStatus],
  );

  const executeSaveMapWithToken = useCallback(
    async (token: string, mapSnapshot: WorldMapDocument) => {
      setEditorSaving(true);
      try {
        const resp = await fetch('/api/map', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ map: mapSnapshot }),
        });
        if (resp.status === 401) {
          setAdminToken(null);
          engineRef.current?.setAdminAuthorized(false);
          pendingSaveAfterAuthRef.current = true;
          setAdminAuthOpen(true);
          flashEditorStatus('Sessão expirada. Autentique-se novamente para concluir o salvamento.');
          return;
        }
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          savedAt?: string;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          flashEditorStatus(data.error ?? 'Erro ao salvar o mapa no servidor.');
          return;
        }
        const persistedDoc = cloneWorldMapDocument({
          ...mapSnapshot,
          savedAt: data.savedAt ?? new Date().toISOString(),
        });
        saveWorldMapLocalCache(persistedDoc);
        engineRef.current?.applyWorldMapDocument(persistedDoc, false);
        setEditorDoc(persistedDoc);
        flashEditorStatus('Mapa salvo permanentemente no servidor!');
      } catch {
        saveWorldMapLocalCache(mapSnapshot);
        flashEditorStatus('Servidor offline; salvo no cache local.');
      } finally {
        setEditorSaving(false);
      }
    },
    [flashEditorStatus],
  );

  const openEditorWithToken = useCallback(
    (token: string) => {
      setAdminToken(token);
      setAdminAuthOpen(false);
      engineRef.current?.setAdminAuthorized(true);
      const doc = engineRef.current?.getWorldMapDocument() ?? buildDefaultWorldMap();
      setEditorDoc(doc);
      setEditorSelection(null);
      setEditorStatusMsg('Editor F10 desbloqueado (Admin).');
      if (phaseRef.current !== 'editor') {
        preEditorPhaseRef.current =
          phaseRef.current === 'title' ? 'title' : 'playing';
      }
      setPhase('editor');
      if (pendingSaveAfterAuthRef.current) {
        pendingSaveAfterAuthRef.current = false;
        void executeSaveMapWithToken(token, cloneWorldMapDocument(doc));
      }
    },
    [executeSaveMapWithToken],
  );

  const handleToggleEditorRequested = useCallback(async () => {
    if (phaseRef.current === 'editor') {
      const resumePhase =
        preEditorPhaseRef.current === 'title' ? 'title' : 'playing';
      setPhase(resumePhase);
      return;
    }

    engineRef.current?.exitPointerLock();
    const existingToken = adminTokenRef.current;
    if (existingToken) {
      try {
        const resp = await fetch('/api/admin/status', {
          headers: { Authorization: `Bearer ${existingToken}` },
        });
        if (resp.ok) {
          const data = (await resp.json()) as { authenticated?: boolean };
          if (data.authenticated) {
            openEditorWithToken(existingToken);
            return;
          }
        }
      } catch {
        // Fall through to modal prompt
      }
      setAdminToken(null);
      engineRef.current?.setAdminAuthorized(false);
    }

    preEditorPhaseRef.current =
      phaseRef.current === 'title' ? 'title' : 'playing';
    if (phaseRef.current === 'playing') {
      setPhase('paused');
    }
    setAdminAuthOpen(true);
  }, [openEditorWithToken]);

  const handleEditorWorldClick = useCallback(
    (hit: { x: number; y: number; z: number; shiftKey: boolean }) => {
      if (phaseRef.current !== 'editor' || !adminTokenRef.current) return;
      const engine = engineRef.current;
      if (!engine) return;
      const current = engine.getWorldMapDocument();
      const tool = editorToolRef.current;
      const curSel = editorSelectionRef.current;
      const x = Math.round(hit.x * 100) / 100;
      const z = Math.round(hit.z * 100) / 100;
      const groundY = terrainHeightAt(x, z);
      const walkableY = Math.max(groundY, surfaceHeightAt(x, z));

      // Select / Move mode
      if (tool.mode === 'select') {
        if (hit.shiftKey && curSel) {
          const before = cloneWorldMapDocument(current);
          let moved = false;
          if (curSel.kind === 'house') {
            const h = current.houses.find((item) => item.id === curSel.id);
            if (h) {
              h.x = x;
              h.z = z;
              h.baseY = groundY;
              moved = true;
            }
          } else if (curSel.kind === 'tree') {
            const t = current.trees.find((item) => item.id === curSel.id);
            if (t) {
              t.x = x;
              t.z = z;
              t.baseY = groundY;
              moved = true;
            }
          } else if (curSel.kind === 'pole') {
            const p = current.poles.find((item) => item.id === curSel.id);
            if (p) {
              p.x = x;
              p.z = z;
              p.baseY = groundY;
              moved = true;
            }
          } else if (
            curSel.kind === 'asphalt' ||
            curSel.kind === 'dirt' ||
            curSel.kind === 'sidewalk'
          ) {
            const list =
              curSel.kind === 'asphalt'
                ? current.asphaltRoads
                : curSel.kind === 'dirt'
                  ? current.dirtRoads
                  : current.sidewalks;
            const r = list.find((item) => item.id === curSel.id);
            if (r) {
              r.x = x;
              r.z = z;
              r.baseY = groundY;
              moved = true;
            }
          } else if (curSel.kind === 'wall') {
            const w = current.walls.find((item) => item.id === curSel.id);
            if (w) {
              w.x = x;
              w.z = z;
              w.baseY = groundY;
              moved = true;
            }
          } else if (curSel.kind === 'prop') {
            const pr = current.props.find((item) => item.id === curSel.id);
            if (pr) {
              pr.x = x;
              pr.z = z;
              pr.baseY = walkableY;
              moved = true;
            }
          } else if (curSel.kind === 'bot') {
            const b = (current.bots ?? []).find((item) => item.id === curSel.id);
            if (b) {
              b.x = x;
              b.z = z;
              b.baseY = walkableY;
              moved = true;
            }
          } else if (curSel.kind === 'xepeiro') {
            const xp = (current.xepeiros ?? []).find((item) => item.id === curSel.id);
            if (xp) {
              xp.x = x;
              xp.z = z;
              xp.baseY = walkableY;
              moved = true;
            }
          } else if (curSel.kind === 'terrain') {
            const tm = current.terrainMods.find((item) => item.id === curSel.id);
            if (tm) {
              tm.x = x;
              tm.z = z;
              moved = true;
            }
          }
          if (moved) {
            commitEditorDoc(current, {
              pushUndoFrom: before,
              rebuildTerrain: curSel.kind === 'terrain',
            });
            flashEditorStatus(`Movido para (${x.toFixed(1)}, ${z.toFixed(1)}).`);
          }
          return;
        }

        const picked = pickEntityAtWorldPoint(current, x, z);
        setEditorSelection(picked);
        flashEditorStatus(
          picked
            ? `Selecionado: ${picked.kind} (${picked.id})`
            : 'Nenhum objeto encontrado neste ponto.',
        );
        return;
      }

      // Wire connect/disconnect mode
      if (tool.entityKind === 'wire') {
        let nearestPole: { id: string; dist: number } | null = null;
        for (const p of current.poles) {
          const d = Math.hypot(x - p.x, z - p.z);
          if (d <= 6.5 && (!nearestPole || d < nearestPole.dist)) {
            nearestPole = { id: p.id, dist: d };
          }
        }
        if (!nearestPole) {
          flashEditorStatus('Clique mais perto de um poste para ligar/remover fios.');
          return;
        }
        if (!tool.wireFromPoleId) {
          setEditorTool((prev) => ({ ...prev, wireFromPoleId: nearestPole!.id }));
          flashEditorStatus(
            `1º poste marcado (${nearestPole.id}). Agora clique no 2º poste.`,
          );
          return;
        }
        if (tool.wireFromPoleId === nearestPole.id) {
          setEditorTool((prev) => ({ ...prev, wireFromPoleId: null }));
          flashEditorStatus('Seleção de poste cancelada.');
          return;
        }

        const before = cloneWorldMapDocument(current);
        if (tool.presetKey === 'wire_disconnect') {
          const removed = disconnectPolesWires(
            current,
            tool.wireFromPoleId,
            nearestPole.id,
          );
          setEditorTool((prev) => ({ ...prev, wireFromPoleId: null }));
          if (removed > 0) {
            commitEditorDoc(current, { pushUndoFrom: before, rebuildTerrain: false });
            flashEditorStatus(`Removido(s) ${removed} fio(s) entre os postes.`);
          } else {
            flashEditorStatus('Não havia fio ligando esses dois postes.');
          }
        } else {
          const res = connectPolesWithWire(
            current,
            tool.wireFromPoleId,
            nearestPole.id,
          );
          setEditorTool((prev) => ({ ...prev, wireFromPoleId: null }));
          if (res.added) {
            commitEditorDoc(current, { pushUndoFrom: before, rebuildTerrain: false });
            flashEditorStatus('Fio elétrico conectado entre os postes!');
          } else {
            flashEditorStatus('Esses postes já estão conectados.');
          }
        }
        return;
      }

      // Place object / sculpt terrain
      const before = cloneWorldMapDocument(current);
      let newSel: EditorSelection | null = null;
      let rebuildTerrain = false;

      if (tool.entityKind === 'house') {
        const spec = createHouseFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.rotationY,
        );
        current.houses.push(spec);
        newSel = { kind: 'house', id: spec.id };
      } else if (tool.entityKind === 'tree') {
        const spec = createTreeFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.rotationY,
        );
        current.trees.push(spec);
        newSel = { kind: 'tree', id: spec.id };
      } else if (tool.entityKind === 'pole') {
        const spec = createPoleFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.rotationY,
        );
        current.poles.push(spec);
        newSel = { kind: 'pole', id: spec.id };
      } else if (
        tool.entityKind === 'asphalt' ||
        tool.entityKind === 'dirt' ||
        tool.entityKind === 'sidewalk'
      ) {
        const { bucket, spec } = createRoadFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.rotationY,
        );
        current[bucket].push(spec);
        newSel = { kind: tool.entityKind, id: spec.id };
      } else if (tool.entityKind === 'wall') {
        const spec = createWallFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.rotationY,
        );
        current.walls.push(spec);
        newSel = { kind: 'wall', id: spec.id };
      } else if (tool.entityKind === 'prop') {
        const spec = createPropFromPreset(
          tool.presetKey,
          x,
          z,
          walkableY,
          tool.rotationY,
        );
        current.props.push(spec);
        newSel = { kind: 'prop', id: spec.id };
      } else if (tool.entityKind === 'bot') {
        const spec = createBotFromPreset(
          tool.presetKey,
          x,
          z,
          walkableY,
          tool.rotationY,
        );
        current.bots = [...(current.bots ?? []), spec];
        newSel = { kind: 'bot', id: spec.id };
      } else if (tool.entityKind === 'xepeiro') {
        const spec = createXepeiroFromPreset(
          tool.presetKey,
          x,
          z,
          walkableY,
          tool.rotationY,
        );
        current.xepeiros = [...(current.xepeiros ?? []), spec];
        newSel = { kind: 'xepeiro', id: spec.id };
      } else if (tool.entityKind === 'terrain') {
        const mod = createTerrainModFromPreset(
          tool.presetKey,
          x,
          z,
          groundY,
          tool.brushRadius,
          tool.brushHeight,
        );
        current.terrainMods.push(mod);
        newSel = { kind: 'terrain', id: mod.id };
        rebuildTerrain = true;
      }

      if (newSel) {
        setEditorSelection(newSel);
        commitEditorDoc(current, { pushUndoFrom: before, rebuildTerrain });
        flashEditorStatus('Adicionado ao mapa! Lembre de salvar.');
      }
    },
    [commitEditorDoc, flashEditorStatus],
  );

  const handleEditorRotateDelta = useCallback(
    (deltaRad: number) => {
      if (phaseRef.current !== 'editor') return;
      const tool = editorToolRef.current;
      const sel = editorSelectionRef.current;
      if (tool.mode === 'select' && sel) {
        handleUpdateDocument((d) => {
          if (sel.kind === 'house') {
            const h = d.houses.find((item) => item.id === sel.id);
            if (h) h.rotationY += deltaRad;
          } else if (sel.kind === 'tree') {
            const t = d.trees.find((item) => item.id === sel.id);
            if (t) t.rotationY += deltaRad;
          } else if (sel.kind === 'pole') {
            const p = d.poles.find((item) => item.id === sel.id);
            if (p) p.rotationY += deltaRad;
          } else if (
            sel.kind === 'asphalt' ||
            sel.kind === 'dirt' ||
            sel.kind === 'sidewalk'
          ) {
            const list =
              sel.kind === 'asphalt'
                ? d.asphaltRoads
                : sel.kind === 'dirt'
                  ? d.dirtRoads
                  : d.sidewalks;
            const r = list.find((item) => item.id === sel.id);
            if (r) r.rotationY += deltaRad;
          } else if (sel.kind === 'wall') {
            const w = d.walls.find((item) => item.id === sel.id);
            if (w) w.rotationY += deltaRad;
          } else if (sel.kind === 'prop') {
            const pr = d.props.find((item) => item.id === sel.id);
            if (pr) pr.rotationY += deltaRad;
          } else if (sel.kind === 'bot') {
            const b = (d.bots ?? []).find((item) => item.id === sel.id);
            if (b) b.rotationY += deltaRad;
          } else if (sel.kind === 'xepeiro') {
            const xp = (d.xepeiros ?? []).find((item) => item.id === sel.id);
            if (xp) xp.rotationY += deltaRad;
          }
        }, false);
      } else {
        setEditorTool((prev) => ({
          ...prev,
          rotationY: prev.rotationY + deltaRad,
        }));
      }
    },
    [handleUpdateDocument],
  );

  // Global keyboard shortcuts while inside Editor F10 (Ctrl+Z Undo, Delete)
  useEffect(() => {
    if (phase !== 'editor') return;
    const onEditorKeys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (e.code === 'Delete' || e.code === 'Backspace') {
        if (editorSelectionRef.current) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onEditorKeys);
    return () => window.removeEventListener('keydown', onEditorKeys);
  }, [phase, handleUndo, handleDeleteSelected]);

  const handleSaveMap = useCallback(async () => {
    const current = engineRef.current?.getWorldMapDocument();
    if (!current) {
      flashEditorStatus('Mapa ainda está carregando.');
      return;
    }
    const token = adminTokenRef.current;
    if (!token) {
      pendingSaveAfterAuthRef.current = true;
      setAdminAuthOpen(true);
      flashEditorStatus('Autentique-se como administrador para salvar o mapa.');
      return;
    }
    await executeSaveMapWithToken(token, cloneWorldMapDocument(current));
  }, [executeSaveMapWithToken, flashEditorStatus]);

  const handleResetMap = useCallback(async () => {
    const token = adminTokenRef.current;
    if (!token) return;
    setEditorSaving(true);
    try {
      const resp = await fetch('/api/map/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        engineRef.current?.setAdminAuthorized(false);
        setAdminAuthOpen(true);
        setEditorSaving(false);
        return;
      }
      clearWorldMapLocalCache();
      undoStackRef.current.clear();
      setUndoCount(0);
      setEditorSelection(null);
      const fresh = buildDefaultWorldMap();
      commitEditorDoc(fresh, { rebuildTerrain: true });
      flashEditorStatus('Mapa restaurado para o padrão completo!');
    } catch {
      flashEditorStatus('Falha ao restaurar o mapa no servidor.');
    } finally {
      setEditorSaving(false);
    }
  }, [commitEditorDoc, flashEditorStatus]);

  const handleImportJson = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText);
        const validated = validateWorldMapDocument(parsed);
        if (!validated) {
          flashEditorStatus('Arquivo JSON de mapa inválido.');
          return;
        }
        const current = engineRef.current?.getWorldMapDocument();
        setEditorSelection(null);
        commitEditorDoc(validated, {
          pushUndoFrom: current,
          rebuildTerrain: true,
        });
        flashEditorStatus('Mapa importado! Clique em Salvar Mapa para gravar.');
      } catch {
        flashEditorStatus('Erro ao ler o arquivo JSON.');
      }
    },
    [commitEditorDoc, flashEditorStatus],
  );

  const handleLogoutAdmin = useCallback(async () => {
    const token = adminTokenRef.current;
    if (token) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Ignore network errors on logout
      });
    }
    setAdminToken(null);
    engineRef.current?.setAdminAuthorized(false);
    const resumePhase = preEditorPhaseRef.current === 'title' ? 'title' : 'playing';
    setPhase(resumePhase);
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handlePauseRequested = useCallback(() => {
    setPhase((prev) => (prev === 'playing' ? 'paused' : prev));
  }, []);

  const handleOpenShop = useCallback(() => {
    if (engineRef.current) {
      setInventory(engineRef.current.getInventoryState());
    }
    setPhase((prev) => (prev === 'playing' ? 'shop' : prev));
  }, []);

  const handleOpenBikeShop = useCallback(() => {
    if (engineRef.current) {
      setInventory(engineRef.current.getInventoryState());
    }
    setPhase((prev) => (prev === 'playing' ? 'bike_shop' : prev));
  }, []);

  const handleOpenInventory = useCallback(() => {
    if (engineRef.current) {
      setInventory(engineRef.current.getInventoryState());
    }
    setPhase((prev) => (prev === 'playing' ? 'inventory' : prev));
  }, []);

  // Mount Three.js engine once in isolated sibling ref container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new ThreeEngine(mountEl, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPauseRequested: () => handlePauseRequested(),
      onToggleMute: () => handleToggleMute(),
      onOpenShop: () => handleOpenShop(),
      onOpenBikeShop: () => handleOpenBikeShop(),
      onOpenInventory: () => handleOpenInventory(),
      onInventoryChanged: (nextInv) => setInventory(nextInv),
      onToggleEditorRequested: () => {
        void handleToggleEditorRequested();
      },
      onEditorWorldClick: (hit) => handleEditorWorldClick(hit),
      onEditorRotateDelta: (delta) => handleEditorRotateDelta(delta),
    });
    engineRef.current = engine;
    setInventory(engine.getInventoryState());
    engine.setPhase(phaseRef.current);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    handleEditorRotateDelta,
    handleEditorWorldClick,
    handleOpenBikeShop,
    handleOpenInventory,
    handleOpenShop,
    handlePauseRequested,
    handleToggleEditorRequested,
    handleToggleMute,
  ]);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.dataset.state = 'playing';
    setPhase('playing');
  }, []);

  const handleResume = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.dataset.state = 'playing';
    setPhase('playing');
  }, []);

  const handleResetPosition = useCallback(() => {
    engineRef.current?.resetPlayerPosition();
    document.body.dataset.state = 'playing';
    setPhase('playing');
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.resetPlayerPosition();
    document.body.dataset.state = 'title';
    setPhase('title');
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#162436]">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Game Shell Overlays */}
      {phase === 'title' && <TitleScreen onStart={handleStart} />}

      {phase === 'playing' && (
        <>
          <HudOverlay
            hud={hud}
            settings={settings}
            isTouchLayout={isTouchLayout}
            onToggleMute={handleToggleMute}
            onToggleHelp={() =>
              setSettings((prev) => ({ ...prev, showHelp: !prev.showHelp }))
            }
            onPause={handlePauseRequested}
            onOpenInventory={() => engineRef.current?.triggerTouchInventory()}
          />
          {isTouchLayout && (
            <MobileControls
              kiteMode={hud.kiteMode}
              canCollect={hud.canCollect}
              nearShopCounter={hud.nearShopCounter}
              nearBikeShopCounter={hud.nearBikeShopCounter}
              hasOwnedBike={hud.ownedBikesCount > 0}
              isRidingBike={hud.isRidingBike}
              isSpinning={hud.isSpinning}
              nearbyCutKiteName={hud.nearbyCutKiteName}
              nearbyGrabbableLineKiteName={hud.nearbyGrabbableLineKiteName}
              onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
              onLook={(dx, dy) => engineRef.current?.applyTouchLook(dx, dy)}
              onJumpChange={(held) => engineRef.current?.triggerTouchJump(held)}
              onPullChange={(held) => engineRef.current?.setTouchPull(held)}
              onReelIn={() => engineRef.current?.triggerTouchReelIn()}
              onCollectOrLaunch={() => engineRef.current?.triggerTouchCollectOrLaunch()}
              onGrabTrailingLine={() => engineRef.current?.triggerTouchGrabLine()}
              onOpenShop={() => engineRef.current?.triggerTouchShopInteract()}
              onToggleBikeMount={() => engineRef.current?.toggleBikeMount()}
              onOpenInventory={() => engineRef.current?.triggerTouchInventory()}
              onToggleSpin={() => engineRef.current?.triggerTouchSpinToggle()}
            />
          )}
        </>
      )}

      {phase === 'paused' && (
        <PauseModal
          settings={settings}
          onResume={handleResume}
          onResetPosition={handleResetPosition}
          onReturnTitle={handleReturnTitle}
          onChangeSensitivity={(sensitivity) =>
            setSettings((prev) => ({ ...prev, sensitivity }))
          }
          onToggleMute={handleToggleMute}
        />
      )}

      {phase === 'inventory' && (
        <InventoryModal
          inventory={inventory}
          onEquipKite={(instanceId) => engineRef.current?.equipKiteById(instanceId)}
          onUnequipKite={() => engineRef.current?.unequipCurrentKite()}
          onEquipGear={(gearId) => engineRef.current?.equipGearById(gearId)}
          onAddRabiolaMeter={(instanceId) =>
            engineRef.current?.addRabiolaMeterToItem(instanceId)
          }
          onClose={handleResume}
        />
      )}

      {phase === 'shop' && (
        <ShopModal
          inventory={inventory}
          onBuyKite={(modelId) => {
            if (!engineRef.current) {
              return {
                state: inventory,
                boughtItem: null,
                error: 'Jogo ainda inicializando.',
              };
            }
            return engineRef.current.buyKite(modelId);
          }}
          onSaveAndApply={(nextCfg, instanceId) =>
            engineRef.current?.applyKiteCustomization(nextCfg, instanceId)
          }
          onClose={handleResume}
        />
      )}

      {phase === 'bike_shop' && (
        <BikeShopModal
          inventory={inventory}
          onBuyBike={(bikeId) => {
            if (!engineRef.current) {
              return {
                state: inventory,
                boughtBikeId: null,
                error: 'Jogo ainda inicializando.',
              };
            }
            return engineRef.current.buyBike(bikeId);
          }}
          onEquipBike={(bikeId) => engineRef.current?.equipBikeById(bikeId)}
          onClose={handleResume}
        />
      )}

      {phase === 'editor' && adminToken && editorDoc && (
        <MapEditorModal
          doc={editorDoc}
          tool={editorTool}
          selected={editorSelection}
          undoCount={undoCount}
          statusMessage={editorStatusMsg}
          saving={editorSaving}
          onToolChange={(updater) => setEditorTool(updater)}
          onUpdateDocument={handleUpdateDocument}
          onSelectEntity={(sel) => setEditorSelection(sel)}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onDisconnectPoleWires={handleDisconnectPoleWires}
          onUndo={handleUndo}
          onSaveMap={() => {
            void handleSaveMap();
          }}
          onResetMap={() => {
            void handleResetMap();
          }}
          onImportJson={handleImportJson}
          onTeleport={(target) => engineRef.current?.teleportEditorTo(target)}
          onLogoutAdmin={() => {
            void handleLogoutAdmin();
          }}
          onCloseEditor={() => {
            const resumePhase =
              preEditorPhaseRef.current === 'title' ? 'title' : 'playing';
            setPhase(resumePhase);
          }}
        />
      )}

      {adminAuthOpen && (
        <AdminAuthModal
          onAuthenticated={(token) => openEditorWithToken(token)}
          onCancel={() => {
            pendingSaveAfterAuthRef.current = false;
            setAdminAuthOpen(false);
            if (phaseRef.current === 'paused') {
              setPhase(preEditorPhaseRef.current === 'title' ? 'title' : 'playing');
            }
          }}
        />
      )}
    </main>
  );
}
