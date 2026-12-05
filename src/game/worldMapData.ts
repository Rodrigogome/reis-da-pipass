import { cloneCustomization, type RodFinishId } from './kiteCustomization';
import type {
  BotPlacementSpec,
  HouseSpec,
  PoleSpec,
  RoadSegmentSpec,
  TerrainModSpec,
  TreeSpec,
  WallSpec,
  WireLinkSpec,
  WorldMapDocument,
  WorldPropSpec,
  XepeiroPlacementSpec,
} from './types';

export const WORLD_MAP_LOCAL_CACHE_KEY = 'rei_da_pipa_3d_world_map_v3';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates cumulative terrain sculpt & mountain/hill stamps at (x, z).
 */
export function evaluateTerrainModsAt(
  x: number,
  z: number,
  baseHeight: number,
  mods: TerrainModSpec[],
): number {
  let h = baseHeight;
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i];
    const r = Math.max(1.5, m.radius);
    const dx = x - m.x;
    const dz = z - m.z;
    const distSq = dx * dx + dz * dz;
    if (distSq >= r * r) continue;

    const dist = Math.sqrt(distSq);
    const t = 1 - smoothstep(0, r, dist);

    if (m.kind === 'flatten') {
      const target = m.targetY ?? baseHeight;
      const strength = Math.max(0.05, Math.min(1, Math.abs(m.heightDelta) || 0.85));
      h = h + (target - h) * t * strength;
      continue;
    }

    if (m.kind === 'mountain') {
      const seed = m.seed ?? 17;
      const ridge =
        0.78 +
        0.22 *
          Math.sin(x * 0.085 + seed) *
          Math.cos(z * 0.085 - seed * 0.7) +
        0.12 * Math.sin((x + z) * 0.14 + seed * 1.3);
      const peakShape = Math.pow(t, m.falloff === 'ridge' ? 0.72 : 1.08);
      h += m.heightDelta * peakShape * Math.max(0.45, ridge);
    } else if (m.kind === 'hill') {
      const dome = Math.pow(t, 1.15);
      h += m.heightDelta * dome;
    } else if (m.kind === 'raise') {
      h += Math.abs(m.heightDelta) * t;
    } else if (m.kind === 'lower') {
      h -= Math.abs(m.heightDelta) * t;
    }
  }
  return h;
}

export function isPointInsideRoadSegment(
  x: number,
  z: number,
  seg: RoadSegmentSpec,
  pad = 0,
): boolean {
  const dx = x - seg.x;
  const dz = z - seg.z;
  const hw = seg.width * 0.5 + pad;
  const hl = seg.length * 0.5 + pad;
  if (Math.abs(seg.rotationY) < 0.001) {
    return Math.abs(dx) <= hw && Math.abs(dz) <= hl;
  }
  const cos = Math.cos(-seg.rotationY);
  const sin = Math.sin(-seg.rotationY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= hw && Math.abs(lz) <= hl;
}

export function cloneWorldMapDocument(doc: WorldMapDocument): WorldMapDocument {
  return {
    version: 1,
    savedAt: doc.savedAt,
    houses: doc.houses.map((h) => ({ ...h })),
    trees: doc.trees.map((t) => ({ ...t })),
    poles: doc.poles.map((p) => ({ ...p })),
    wireLinks: doc.wireLinks.map((w) => ({ ...w })),
    asphaltRoads: doc.asphaltRoads.map((r) => ({ ...r })),
    dirtRoads: doc.dirtRoads.map((r) => ({ ...r })),
    sidewalks: doc.sidewalks.map((s) => ({ ...s })),
    walls: doc.walls.map((w) => ({ ...w })),
    props: doc.props.map((p) => ({ ...p })),
    terrainMods: doc.terrainMods.map((m) => ({ ...m })),
    bots: (doc.bots ?? []).map((b) => ({
      ...b,
      customization: b.customization ? cloneCustomization(b.customization) : undefined,
    })),
    xepeiros: (doc.xepeiros ?? []).map((x) => ({ ...x })),
  };
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (!isFiniteNum(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function normalizeRotY(v: unknown, fallback = 0): number {
  if (!isFiniteNum(v)) return fallback;
  const tau = Math.PI * 2;
  const wrapped = ((v % tau) + tau) % tau;
  return wrapped > Math.PI ? wrapped - tau : wrapped;
}

function sanitizeStr(v: unknown, fallback: string, maxLen = 64): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

export function validateWorldMapDocument(raw: unknown): WorldMapDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return null;
  if (
    !Array.isArray(obj.houses) ||
    !Array.isArray(obj.trees) ||
    !Array.isArray(obj.poles) ||
    !Array.isArray(obj.wireLinks) ||
    !Array.isArray(obj.asphaltRoads) ||
    !Array.isArray(obj.dirtRoads) ||
    !Array.isArray(obj.sidewalks) ||
    !Array.isArray(obj.walls) ||
    !Array.isArray(obj.props) ||
    !Array.isArray(obj.terrainMods)
  ) {
    return null;
  }

  // Generous sanity caps to prevent payload abuse
  if (
    obj.houses.length > 4000 ||
    obj.trees.length > 4000 ||
    obj.poles.length > 2500 ||
    obj.wireLinks.length > 5000 ||
    obj.asphaltRoads.length > 1500 ||
    obj.dirtRoads.length > 1500 ||
    obj.sidewalks.length > 2000 ||
    obj.walls.length > 4000 ||
    obj.props.length > 3000 ||
    obj.terrainMods.length > 2000
  ) {
    return null;
  }

  const houses: HouseSpec[] = obj.houses.map((item, idx) => {
    const h = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const roof =
      h.roofStyle === 'laje' ||
      h.roofStyle === 'brasilit' ||
      h.roofStyle === 'platibanda'
        ? h.roofStyle
        : 'colonial';
    const stories: 1 | 2 | 3 = h.stories === 3 ? 3 : h.stories === 2 ? 2 : 1;
    const styleVariant =
      h.styleVariant === 'terrea' ||
      h.styleVariant === 'sobrado' ||
      h.styleVariant === 'sobrado_varanda' ||
      h.styleVariant === 'geminada' ||
      h.styleVariant === 'puxadinho' ||
      h.styleVariant === 'vila' ||
      h.styleVariant === 'casarao' ||
      h.styleVariant === 'comercio' ||
      h.styleVariant === 'mercadinho' ||
      h.styleVariant === 'bar' ||
      h.styleVariant === 'galpao' ||
      h.styleVariant === 'favela' ||
      h.styleVariant === 'favela_mista' ||
      h.styleVariant === 'favela_sobrado'
        ? h.styleVariant
        : undefined;
    const ladderSide =
      h.ladderSide === 'front' ||
      h.ladderSide === 'back' ||
      h.ladderSide === 'left' ||
      h.ladderSide === 'right'
        ? h.ladderSide
        : undefined;
    return {
      id: sanitizeStr(h.id, `house-${idx}`),
      x: clampNum(h.x, -700, 700, 0),
      z: clampNum(h.z, -700, 700, 0),
      baseY: clampNum(h.baseY, -50, 300, 0),
      width: clampNum(h.width, 2.5, 40, 8),
      depth: clampNum(h.depth, 2.5, 40, 8),
      height: clampNum(h.height, 2.2, 10, 3.5),
      rotationY: normalizeRotY(h.rotationY, 0),
      wallColor: sanitizeStr(h.wallColor, '#f2ece1', 16),
      trimColor: sanitizeStr(h.trimColor, '#f7f4ec', 16),
      accentColor: sanitizeStr(h.accentColor, '#1f4e79', 16),
      roofStyle: roof,
      stories,
      hasWaterTank: Boolean(h.hasWaterTank),
      hasAwning: Boolean(h.hasAwning),
      isShop: Boolean(h.isShop),
      hasBalcony: Boolean(h.hasBalcony),
      isBrickExposed: Boolean(h.isBrickExposed),
      isWalkableLaje: Boolean(h.isWalkableLaje),
      hasLadder: Boolean(h.hasLadder),
      ladderSide,
      styleVariant,
      hasGarage: Boolean(h.hasGarage),
      hasVeranda: Boolean(h.hasVeranda),
      hasClothesline: Boolean(h.hasClothesline),
      hasAntenna: Boolean(h.hasAntenna),
      region:
        h.region === 'favela' || h.region === 'valley' || h.region === 'bairro'
          ? h.region
          : undefined,
    };
  });

  const trees: TreeSpec[] = obj.trees.map((item, idx) => {
    const t = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const kind = t.kind === 'palm' || t.kind === 'ipe' ? t.kind : 'mango';
    return {
      id: sanitizeStr(t.id, `tree-${idx}`),
      x: clampNum(t.x, -700, 700, 0),
      z: clampNum(t.z, -700, 700, 0),
      kind,
      scale: clampNum(t.scale, 0.4, 3.0, 1.0),
      rotationY: normalizeRotY(t.rotationY, 0),
      baseY: isFiniteNum(t.baseY) ? clampNum(t.baseY, -50, 300, 0) : undefined,
    };
  });

  const poles: PoleSpec[] = obj.poles.map((item, idx) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: sanitizeStr(p.id, `pole-${idx}`),
      x: clampNum(p.x, -700, 700, 0),
      z: clampNum(p.z, -700, 700, 0),
      rotationY: normalizeRotY(p.rotationY, 0),
      hasTransformer: Boolean(p.hasTransformer),
      baseY: isFiniteNum(p.baseY) ? clampNum(p.baseY, -50, 300, 0) : undefined,
    };
  });

  const wireLinks: WireLinkSpec[] = obj.wireLinks.map((item, idx) => {
    const w = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: sanitizeStr(w.id, `wire-${idx}`),
      fromPoleId: sanitizeStr(w.fromPoleId, ''),
      toPoleId: sanitizeStr(w.toPoleId, ''),
    };
  });

  const sanitizeRoad = (
    item: unknown,
    idx: number,
    defaultKind: RoadSegmentSpec['kind'],
  ): RoadSegmentSpec => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const kind =
      r.kind === 'asphalt' ||
      r.kind === 'dirt' ||
      r.kind === 'sidewalk' ||
      r.kind === 'alley'
        ? r.kind
        : defaultKind;
    return {
      id: sanitizeStr(r.id, `${defaultKind}-${idx}`),
      name: typeof r.name === 'string' ? sanitizeStr(r.name, '', 48) : undefined,
      kind,
      x: clampNum(r.x, -700, 700, 0),
      z: clampNum(r.z, -700, 700, 0),
      width: clampNum(r.width, 1.0, 200, 7),
      length: clampNum(r.length, 1.0, 950, 20),
      rotationY: normalizeRotY(r.rotationY, 0),
      baseY: isFiniteNum(r.baseY) ? clampNum(r.baseY, -50, 300, 0) : undefined,
      followTerrain: Boolean(r.followTerrain),
    };
  };

  const asphaltRoads = obj.asphaltRoads.map((r, i) => sanitizeRoad(r, i, 'asphalt'));
  const dirtRoads = obj.dirtRoads.map((r, i) => sanitizeRoad(r, i, 'dirt'));
  const sidewalks = obj.sidewalks.map((r, i) => sanitizeRoad(r, i, 'sidewalk'));

  const walls: WallSpec[] = obj.walls.map((item, idx) => {
    const w = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const style =
      w.style === 'tijolo' || w.style === 'grade' || w.style === 'madeira'
        ? w.style
        : 'alvenaria';
    return {
      id: sanitizeStr(w.id, `wall-${idx}`),
      x: clampNum(w.x, -700, 700, 0),
      z: clampNum(w.z, -700, 700, 0),
      baseY: isFiniteNum(w.baseY) ? clampNum(w.baseY, -50, 300, 0) : undefined,
      length: clampNum(w.length, 1.0, 120, 8),
      height: clampNum(w.height, 0.5, 6, 1.9),
      thickness: clampNum(w.thickness, 0.12, 1.5, 0.28),
      rotationY: normalizeRotY(w.rotationY, 0),
      style,
      color: sanitizeStr(w.color, '#dfd6c5', 16),
      hasGate: Boolean(w.hasGate),
    };
  });

  const props: WorldPropSpec[] = obj.props.map((item, idx) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const kind =
      p.kind === 'bench' ||
      p.kind === 'soccer_goal' ||
      p.kind === 'soccer_field' ||
      p.kind === 'bus_stop' ||
      p.kind === 'trash_bin' ||
      p.kind === 'crate_stack' ||
      p.kind === 'rock' ||
      p.kind === 'water_tower'
        ? p.kind
        : 'bench';
    return {
      id: sanitizeStr(p.id, `prop-${idx}`),
      kind,
      x: clampNum(p.x, -700, 700, 0),
      z: clampNum(p.z, -700, 700, 0),
      baseY: isFiniteNum(p.baseY) ? clampNum(p.baseY, -50, 300, 0) : undefined,
      rotationY: normalizeRotY(p.rotationY, 0),
      scale: clampNum(p.scale, 0.3, 4.0, 1.0),
      color: typeof p.color === 'string' ? sanitizeStr(p.color, '#8b5a34', 16) : undefined,
      width: isFiniteNum(p.width) ? clampNum(p.width, 1, 100, 20) : undefined,
      length: isFiniteNum(p.length) ? clampNum(p.length, 1, 120, 30) : undefined,
    };
  });

  const terrainMods: TerrainModSpec[] = obj.terrainMods.map((item, idx) => {
    const m = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const kind =
      m.kind === 'mountain' ||
      m.kind === 'hill' ||
      m.kind === 'raise' ||
      m.kind === 'lower' ||
      m.kind === 'flatten'
        ? m.kind
        : 'hill';
    return {
      id: sanitizeStr(m.id, `tmod-${idx}`),
      kind,
      x: clampNum(m.x, -700, 700, 0),
      z: clampNum(m.z, -700, 700, 0),
      radius: clampNum(m.radius, 2, 240, 24),
      heightDelta: clampNum(m.heightDelta, -120, 220, 8),
      targetY: isFiniteNum(m.targetY) ? clampNum(m.targetY, -50, 300, 0) : undefined,
      falloff: m.falloff === 'ridge' ? 'ridge' : 'smooth',
      seed: isFiniteNum(m.seed) ? m.seed : 17,
    };
  });

  const rawBots = Array.isArray(obj.bots) ? obj.bots : [];
  const rawXepeiros = Array.isArray(obj.xepeiros) ? obj.xepeiros : [];
  if (rawBots.length > 500 || rawXepeiros.length > 500) {
    return null;
  }

  const bots: BotPlacementSpec[] = rawBots.map((item, idx) => {
    const b = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const modelId =
      b.modelId === 'raia' ||
      b.modelId === 'peixinho' ||
      b.modelId === 'flechinha' ||
      b.modelId === 'tradicional'
        ? b.modelId
        : 'tradicional';
    const validRodFinish: RodFinishId | undefined =
      b.fixedRodFinish === 'bambu_natural' ||
      b.fixedRodFinish === 'bambu_tostado' ||
      b.fixedRodFinish === 'fibra_preta' ||
      b.fixedRodFinish === 'fibra_branca' ||
      b.fixedRodFinish === 'fibra_colorida' ||
      b.fixedRodFinish === 'envernizada'
        ? b.fixedRodFinish
        : undefined;
    const rawCustom =
      b.customization && typeof b.customization === 'object'
        ? cloneCustomization(b.customization as Parameters<typeof cloneCustomization>[0])
        : undefined;
    return {
      id: sanitizeStr(b.id, `bot-${idx}`),
      name: sanitizeStr(b.name, `Pipeiro ${idx + 1}`, 32),
      presetKey: sanitizeStr(b.presetKey, 'juninho', 32),
      x: clampNum(b.x, -700, 700, 0),
      z: clampNum(b.z, -700, 700, 0),
      baseY: isFiniteNum(b.baseY) ? clampNum(b.baseY, -50, 300, 0) : undefined,
      rotationY: normalizeRotY(b.rotationY, 0),
      shirtHex: sanitizeStr(b.shirtHex, '#f59e0b', 16),
      shortsHex: sanitizeStr(b.shortsHex, '#1e293b', 16),
      capHex: sanitizeStr(b.capHex, '#dc2626', 16),
      skinHex: sanitizeStr(b.skinHex, '#c68b5e', 16),
      modelId,
      kiteName: sanitizeStr(b.kiteName, 'Pipa Clássica', 40),
      targetLineLength: isFiniteNum(b.targetLineLength)
        ? clampNum(b.targetLineLength, 20, 500, 110)
        : undefined,
      carretilhaVariantId:
        typeof b.carretilhaVariantId === 'string'
          ? sanitizeStr(b.carretilhaVariantId, 'madeira-ouro', 32)
          : undefined,
      randomModel: typeof b.randomModel === 'boolean' ? b.randomModel : undefined,
      randomCustomization:
        typeof b.randomCustomization === 'boolean' ? b.randomCustomization : undefined,
      randomRods: typeof b.randomRods === 'boolean' ? b.randomRods : undefined,
      randomPattern: typeof b.randomPattern === 'boolean' ? b.randomPattern : undefined,
      randomColors: typeof b.randomColors === 'boolean' ? b.randomColors : undefined,
      randomRabiola: typeof b.randomRabiola === 'boolean' ? b.randomRabiola : undefined,
      fixedPatternId:
        typeof b.fixedPatternId === 'string'
          ? sanitizeStr(b.fixedPatternId, 'corte_diamante', 40)
          : undefined,
      fixedPaletteId:
        typeof b.fixedPaletteId === 'string'
          ? sanitizeStr(b.fixedPaletteId, 'ouro_roxo', 40)
          : undefined,
      fixedRodFinish: validRodFinish,
      fixedRabiolaMeters: isFiniteNum(b.fixedRabiolaMeters)
        ? clampNum(b.fixedRabiolaMeters, 0, 28, 8)
        : undefined,
      customization: rawCustom,
    };
  });

  const xepeiros: XepeiroPlacementSpec[] = rawXepeiros.map((item, idx) => {
    const xep = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const role =
      xep.role === 'xepeiro' || xep.role === 'empinar' || xep.role === 'hibrido'
        ? xep.role
        : undefined;
    const modelId =
      xep.modelId === 'raia' ||
      xep.modelId === 'peixinho' ||
      xep.modelId === 'flechinha' ||
      xep.modelId === 'tradicional'
        ? xep.modelId
        : undefined;
    return {
      id: sanitizeStr(xep.id, `xepeiro-${idx}`),
      name: sanitizeStr(xep.name, `Xepeiro ${idx + 1}`, 32),
      presetKey: sanitizeStr(xep.presetKey, 'xepeiro_pe_1', 32),
      transport: xep.transport === 'bike' ? 'bike' : 'foot',
      role,
      x: clampNum(xep.x, -700, 700, 0),
      z: clampNum(xep.z, -700, 700, 0),
      baseY: isFiniteNum(xep.baseY) ? clampNum(xep.baseY, -50, 300, 0) : undefined,
      rotationY: normalizeRotY(xep.rotationY, 0),
      shirtHex: sanitizeStr(xep.shirtHex, '#ef4444', 16),
      shortsHex: sanitizeStr(xep.shortsHex, '#0f172a', 16),
      capHex: sanitizeStr(xep.capHex, '#f8fafc', 16),
      skinHex: sanitizeStr(xep.skinHex, '#c68b59', 16),
      bikeColor:
        typeof xep.bikeColor === 'string' ? sanitizeStr(xep.bikeColor, '#2563eb', 16) : undefined,
      bikeAccent:
        typeof xep.bikeAccent === 'string' ? sanitizeStr(xep.bikeAccent, '#facc15', 16) : undefined,
      modelId,
      targetLineLength: isFiniteNum(xep.targetLineLength)
        ? clampNum(xep.targetLineLength, 20, 500, 85)
        : undefined,
      carretilhaVariantId:
        typeof xep.carretilhaVariantId === 'string'
          ? sanitizeStr(xep.carretilhaVariantId, 'metal-azul', 32)
          : undefined,
    };
  });

  return {
    version: 1,
    savedAt: sanitizeStr(obj.savedAt, new Date().toISOString(), 40),
    houses,
    trees,
    poles,
    wireLinks,
    asphaltRoads,
    dirtRoads,
    sidewalks,
    walls,
    props,
    terrainMods,
    bots,
    xepeiros,
  };
}

export function saveWorldMapLocalCache(doc: WorldMapDocument): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WORLD_MAP_LOCAL_CACHE_KEY, JSON.stringify(doc));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorldMapLocalCache(): WorldMapDocument | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(WORLD_MAP_LOCAL_CACHE_KEY);
    if (!raw) return null;
    return validateWorldMapDocument(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function clearWorldMapLocalCache(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(WORLD_MAP_LOCAL_CACHE_KEY);
  } catch {
    // Ignore
  }
}
