export type StickId = 'spine' | 'upper' | 'lower';

export interface StickModification {
  lengthCm: number;
  thicknessMm: number;
  curvature: number; // -0.06..0.12 (meters normalized to 1m kite frame scale)
  offsetY: number;   // -0.08..0.08 vertical shift
  offsetX: number;   // -0.06..0.06 horizontal shift
}

export type RodFinishId =
  | 'bambu_natural'
  | 'bambu_tostado'
  | 'fibra_preta'
  | 'fibra_branca'
  | 'fibra_colorida'
  | 'envernizada';

export interface RodStyleConfig {
  finish: RodFinishId;
  spineColor?: string;
  upperColor?: string;
  lowerColor?: string;
}

export const ROD_FINISH_LABELS: Record<RodFinishId, string> = {
  bambu_natural: 'Bambu Natural',
  bambu_tostado: 'Bambu Tostado',
  fibra_preta: 'Fibra Preta',
  fibra_branca: 'Fibra Branca',
  fibra_colorida: 'Fibra Colorida',
  envernizada: 'Vareta Envernizada',
};

export interface KiteFrameConfig {
  presetId: string;
  bicoSizeCm: number; // 8..28 cm uncovered top bico height above upper horizontal stick
  spine: StickModification;
  upper: StickModification;
  lower: StickModification;
  rodStyle?: RodStyleConfig;
}

export type SilkShapeKind =
  | 'band'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'stripe_v'
  | 'half'
  | 'chevron'
  | 'cross'
  | 'checker'
  | 'sunburst'
  | 'frame_border';

export interface SilkShape {
  id: string;
  kind: SilkShapeKind;
  color: string;
  x: number; // -1..1 across silk width
  y: number; // -1..1 across silk height
  scale: number; // uniform multiplier 0.25..2.5
  width: number; // 0.1..2.0
  height: number; // 0.1..2.0
  rotationDeg: number; // -180..180
}

export type KiteModelId = 'tradicional' | 'peixinho' | 'raia' | 'flechinha';

export interface KiteCustomizationConfig {
  modelId?: KiteModelId;
  useClassicSilk: boolean;
  frame: KiteFrameConfig;
  silkBaseColor: string;
  shapes: SilkShape[];
}

export const FRAME_PRESETS: Array<{
  id: string;
  label: string;
  frame: KiteFrameConfig;
}> = [
  {
    id: 'tradicional',
    label: 'Tradicional 60×40',
    frame: {
      presetId: 'tradicional',
      bicoSizeCm: 16.8,
      spine: { lengthCm: 60, thicknessMm: 2.4, curvature: 0.0, offsetY: 0.0, offsetX: 0.0 },
      upper: { lengthCm: 40, thicknessMm: 1.8, curvature: 0.022, offsetY: 0.0, offsetX: 0.0 },
      lower: { lengthCm: 38, thicknessMm: 1.6, curvature: 0.02, offsetY: 0.0, offsetX: 0.0 },
    },
  },
  {
    id: 'carrapeta',
    label: 'Carrapeta',
    frame: {
      presetId: 'carrapeta',
      bicoSizeCm: 14.0,
      spine: { lengthCm: 57, thicknessMm: 2.3, curvature: 0.0, offsetY: 0.0, offsetX: 0.0 },
      upper: { lengthCm: 46, thicknessMm: 1.9, curvature: 0.032, offsetY: 0.012, offsetX: 0.0 },
      lower: { lengthCm: 43, thicknessMm: 1.7, curvature: 0.026, offsetY: -0.008, offsetX: 0.0 },
    },
  },
  {
    id: 'bico_ouro',
    label: 'Bico de Ouro',
    frame: {
      presetId: 'bico_ouro',
      bicoSizeCm: 22.0,
      spine: { lengthCm: 64, thicknessMm: 2.5, curvature: 0.0, offsetY: 0.0, offsetX: 0.0 },
      upper: { lengthCm: 42, thicknessMm: 1.9, curvature: 0.028, offsetY: -0.025, offsetX: 0.0 },
      lower: { lengthCm: 36, thicknessMm: 1.6, curvature: 0.022, offsetY: -0.018, offsetX: 0.0 },
    },
  },
  {
    id: 'murcha',
    label: 'Murcha / Reta',
    frame: {
      presetId: 'murcha',
      bicoSizeCm: 16.0,
      spine: { lengthCm: 58, thicknessMm: 2.2, curvature: 0.0, offsetY: 0.0, offsetX: 0.0 },
      upper: { lengthCm: 40, thicknessMm: 2.0, curvature: 0.004, offsetY: 0.0, offsetX: 0.0 },
      lower: { lengthCm: 34, thicknessMm: 1.7, curvature: 0.004, offsetY: -0.01, offsetX: 0.0 },
    },
  },
  {
    id: 'latao',
    label: 'Latão Envergado',
    frame: {
      presetId: 'latao',
      bicoSizeCm: 18.0,
      spine: { lengthCm: 70, thicknessMm: 2.8, curvature: 0.0, offsetY: 0.0, offsetX: 0.0 },
      upper: { lengthCm: 48, thicknessMm: 2.0, curvature: 0.055, offsetY: 0.006, offsetX: 0.0 },
      lower: { lengthCm: 44, thicknessMm: 1.8, curvature: 0.048, offsetY: -0.012, offsetX: 0.0 },
    },
  },
];

export function getModelId(cfg?: Partial<KiteCustomizationConfig> | null): KiteModelId {
  const id = cfg?.modelId;
  if (id === 'peixinho' || id === 'raia' || id === 'flechinha' || id === 'tradicional') {
    return id;
  }
  return 'tradicional';
}

export function isFrameEditableModel(modelId: KiteModelId): boolean {
  return modelId === 'tradicional';
}

export function cloneCustomization(cfg: KiteCustomizationConfig): KiteCustomizationConfig {
  return {
    modelId: getModelId(cfg),
    useClassicSilk: cfg.useClassicSilk,
    silkBaseColor: cfg.silkBaseColor,
    frame: {
      presetId: cfg.frame.presetId,
      bicoSizeCm: cfg.frame.bicoSizeCm,
      spine: { ...cfg.frame.spine },
      upper: { ...cfg.frame.upper },
      lower: { ...cfg.frame.lower },
      rodStyle: cfg.frame.rodStyle ? { ...cfg.frame.rodStyle } : undefined,
    },
    shapes: cfg.shapes.map((s) => ({ ...s })),
  };
}

export function createDefaultCustomization(): KiteCustomizationConfig {
  return {
    modelId: 'tradicional',
    useClassicSilk: true,
    frame: {
      ...FRAME_PRESETS[0].frame,
      spine: { ...FRAME_PRESETS[0].frame.spine },
      upper: { ...FRAME_PRESETS[0].frame.upper },
      lower: { ...FRAME_PRESETS[0].frame.lower },
    },
    silkBaseColor: '#f8fafc',
    shapes: [],
  };
}

export function createDefaultCustomizationForModel(modelId: KiteModelId): KiteCustomizationConfig {
  const base = createDefaultCustomization();
  base.modelId = modelId;
  if (modelId === 'peixinho') {
    base.silkBaseColor = '#669ec2';
    base.frame.presetId = 'peixinho';
  } else if (modelId === 'raia') {
    base.silkBaseColor = '#59c800';
    base.frame.presetId = 'raia';
  } else if (modelId === 'flechinha') {
    base.silkBaseColor = '#e64005';
    base.frame.presetId = 'flechinha';
  }
  return base;
}

const STORAGE_KEY = 'rei_da_pipa_custom_v1';

export function loadSavedCustomization(): KiteCustomizationConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultCustomization();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultCustomization();
    const parsed = JSON.parse(raw) as Partial<KiteCustomizationConfig>;
    const def = createDefaultCustomization();
    if (!parsed || !parsed.frame) return def;
    return {
      modelId: getModelId(parsed),
      useClassicSilk: parsed.useClassicSilk ?? true,
      silkBaseColor: typeof parsed.silkBaseColor === 'string' ? parsed.silkBaseColor : '#f8fafc',
      frame: {
        presetId: parsed.frame.presetId || def.frame.presetId,
        bicoSizeCm: Number(parsed.frame.bicoSizeCm ?? def.frame.bicoSizeCm),
        spine: { ...def.frame.spine, ...(parsed.frame.spine || {}) },
        upper: { ...def.frame.upper, ...(parsed.frame.upper || {}) },
        lower: { ...def.frame.lower, ...(parsed.frame.lower || {}) },
        rodStyle:
          parsed.frame.rodStyle && typeof parsed.frame.rodStyle.finish === 'string'
            ? { ...parsed.frame.rodStyle }
            : undefined,
      },
      shapes: Array.isArray(parsed.shapes)
        ? parsed.shapes.map((s, idx) => ({
            id: typeof s.id === 'string' ? s.id : `shape-${idx}`,
            kind: s.kind || 'band',
            color: typeof s.color === 'string' ? s.color : '#e11d48',
            x: Number(s.x ?? 0),
            y: Number(s.y ?? 0),
            scale: Number(s.scale ?? 1),
            width: Number(s.width ?? 0.6),
            height: Number(s.height ?? 0.3),
            rotationDeg: Number(s.rotationDeg ?? 0),
          }))
        : [],
    };
  } catch {
    return createDefaultCustomization();
  }
}

export function saveCustomizationToStorage(cfg: KiteCustomizationConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ComputedFrameLayout {
  spineLength: number;
  upperWidth: number;
  lowerWidth: number;
  yTop: number;
  yUpper: number;
  yLower: number;
  yBot: number;
  spineOffsetX: number;
  upperOffsetX: number;
  lowerOffsetX: number;
  spineCurvature: number;
  upperBow: number;
  lowerBow: number;
  spineRadius: number;
  upperRadius: number;
  lowerRadius: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Converts user-editable cm/mm frame parameters into exact normalized 3D kite coordinates
 * matching the default 60:40:38 Brazilian Pipa when default values are used.
 */
export function computeFrameLayout(frame: KiteFrameConfig): ComputedFrameLayout {
  const spineLen = clamp(frame.spine.lengthCm, 40, 88) / 100;
  const upperWidth = clamp(frame.upper.lengthCm, 22, 64) / 100;
  const lowerWidth = clamp(frame.lower.lengthCm, 20, 62) / 100;
  const bicoLen = clamp(frame.bicoSizeCm, 7, 30) / 100;

  const spineCenterY = clamp(frame.spine.offsetY, -0.08, 0.08);
  const yTop = spineLen * 0.5 + spineCenterY;
  const yBot = -spineLen * 0.5 + spineCenterY;

  // Upper horizontal stick sits bicoLen below topTip (default 0.30 - 0.168 = 0.132), shifted by upper.offsetY
  const rawUpperY = yTop - bicoLen + clamp(frame.upper.offsetY, -0.07, 0.07);
  const yUpper = clamp(rawUpperY, yBot + 0.16, yTop - 0.055);

  // Lower horizontal stick defaults to -0.024 relative to spine center, shifted by lower.offsetY
  const rawLowerY = spineCenterY - 0.024 + clamp(frame.lower.offsetY, -0.10, 0.10);
  const yLower = clamp(rawLowerY, yBot + 0.075, yUpper - 0.065);

  return {
    spineLength: spineLen,
    upperWidth,
    lowerWidth,
    yTop,
    yUpper,
    yLower,
    yBot,
    spineOffsetX: clamp(frame.spine.offsetX, -0.06, 0.06),
    upperOffsetX: clamp(frame.upper.offsetX, -0.07, 0.07),
    lowerOffsetX: clamp(frame.lower.offsetX, -0.07, 0.07),
    spineCurvature: clamp(frame.spine.curvature, -0.06, 0.08),
    upperBow: clamp(frame.upper.curvature, -0.05, 0.11),
    lowerBow: clamp(frame.lower.curvature, -0.05, 0.11),
    spineRadius: (clamp(frame.spine.thicknessMm, 1.0, 4.5) / 2.4) * 0.0054,
    upperRadius: (clamp(frame.upper.thicknessMm, 1.0, 4.5) / 1.8) * 0.0038,
    lowerRadius: (clamp(frame.lower.thicknessMm, 1.0, 4.5) / 1.6) * 0.0034,
  };
}

let shapeIdSeq = 1;

export function createSilkShape(kind: SilkShapeKind, color = '#ef4444'): SilkShape {
  const id = `shape-${Date.now()}-${shapeIdSeq++}`;
  const defaults: Record<SilkShapeKind, Partial<SilkShape>> = {
    band: { x: 0, y: 0.25, width: 1.9, height: 0.34, rotationDeg: 0 },
    stripe_v: { x: 0, y: 0, width: 0.34, height: 1.9, rotationDeg: 0 },
    circle: { x: 0, y: 0.05, width: 0.6, height: 0.6, rotationDeg: 0 },
    triangle: { x: 0, y: 0.1, width: 0.72, height: 0.72, rotationDeg: 0 },
    diamond: { x: 0, y: 0.0, width: 0.68, height: 0.85, rotationDeg: 0 },
    star: { x: 0, y: 0.15, width: 0.66, height: 0.66, rotationDeg: 0 },
    half: { x: -0.5, y: 0, width: 1.0, height: 2.0, rotationDeg: 0 },
    chevron: { x: 0, y: 0.1, width: 1.75, height: 0.56, rotationDeg: 0 },
    cross: { x: 0, y: 0.02, width: 1.85, height: 1.85, rotationDeg: 0 },
    checker: { x: 0, y: 0.05, width: 1.15, height: 1.15, rotationDeg: 0 },
    sunburst: { x: 0, y: 0.1, width: 1.5, height: 1.5, rotationDeg: 0 },
    frame_border: { x: 0, y: 0, width: 1.94, height: 1.94, rotationDeg: 0 },
  };
  const d = defaults[kind];
  return {
    id,
    kind,
    color,
    x: d.x ?? 0,
    y: d.y ?? 0,
    scale: 1.0,
    width: d.width ?? 0.6,
    height: d.height ?? 0.6,
    rotationDeg: d.rotationDeg ?? 0,
  };
}

export const SHAPE_LABELS: Record<SilkShapeKind, string> = {
  band: 'Faixa Horizontal',
  stripe_v: 'Faixa Vertical',
  circle: 'Círculo',
  triangle: 'Triângulo',
  diamond: 'Losango',
  star: 'Estrela',
  half: 'Metade / Bloco',
  chevron: 'Corte em V',
  cross: 'Cruz / Cruzeiro',
  checker: 'Xadrez',
  sunburst: 'Raios Solares',
  frame_border: 'Borda / Moldura',
};

export interface UndoRedoHistory<T> {
  past: T[];
  present: T;
  future: T[];
}

export function pushHistoryState<T>(
  hist: UndoRedoHistory<T>,
  nextPresent: T,
  maxDepth = 40,
): UndoRedoHistory<T> {
  const nextPast = [...hist.past, hist.present];
  if (nextPast.length > maxDepth) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: nextPresent,
    future: [],
  };
}

export function undoHistoryState<T>(hist: UndoRedoHistory<T>): UndoRedoHistory<T> {
  if (hist.past.length === 0) return hist;
  const previous = hist.past[hist.past.length - 1];
  return {
    past: hist.past.slice(0, -1),
    present: previous,
    future: [hist.present, ...hist.future],
  };
}

export function redoHistoryState<T>(hist: UndoRedoHistory<T>): UndoRedoHistory<T> {
  if (hist.future.length === 0) return hist;
  const next = hist.future[0];
  return {
    past: [...hist.past, hist.present],
    present: next,
    future: hist.future.slice(1),
  };
}
