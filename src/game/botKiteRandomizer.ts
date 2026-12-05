import {
  cloneCustomization,
  createDefaultCustomizationForModel,
  FRAME_PRESETS,
  ROD_FINISH_LABELS,
  type KiteCustomizationConfig,
  type KiteFrameConfig,
  type KiteModelId,
  type RodFinishId,
  type SilkShape,
} from './kiteCustomization';
import { KITE_CATALOG, kiteHasRabiola } from './kiteInventory';
import type { BotPlacementSpec } from './types';

export interface BotSilkPalette {
  id: string;
  label: string;
  base: string;
  primary: string;
  secondary: string;
  highlight: string;
  rodAccent: string;
}

export const BOT_SILK_PALETTES: readonly BotSilkPalette[] = [
  { id: 'ouro_roxo', label: 'Ouro & Roxo', base: '#7e22ce', primary: '#facc15', secondary: '#dc2626', highlight: '#ffffff', rodAccent: '#eab308' },
  { id: 'rubro_negro', label: 'Rubro-Negro', base: '#dc2626', primary: '#111827', secondary: '#f8fafc', highlight: '#f59e0b', rodAccent: '#dc2626' },
  { id: 'celeste_ouro', label: 'Azul & Ouro', base: '#0284c7', primary: '#facc15', secondary: '#ffffff', highlight: '#0f172a', rodAccent: '#38bdf8' },
  { id: 'limao_preto', label: 'Limão & Preto', base: '#65a30d', primary: '#0f172a', secondary: '#fde047', highlight: '#ffffff', rodAccent: '#84cc16' },
  { id: 'rosa_turquesa', label: 'Rosa & Turquesa', base: '#ec4899', primary: '#06b6d4', secondary: '#fde047', highlight: '#1e293b', rodAccent: '#f472b6' },
  { id: 'fogo_marinho', label: 'Fogo & Marinho', base: '#f97316', primary: '#1e3a8a', secondary: '#ffffff', highlight: '#facc15', rodAccent: '#fb923c' },
  { id: 'roxo_menta', label: 'Roxo & Menta', base: '#7c3aed', primary: '#10b981', secondary: '#f8fafc', highlight: '#f43f5e', rodAccent: '#a78bfa' },
  { id: 'royal_branco', label: 'Azul Royal', base: '#f8fafc', primary: '#2563eb', secondary: '#ef4444', highlight: '#0f172a', rodAccent: '#3b82f6' },
  { id: 'brasil_ouro', label: 'Verde & Amarelo', base: '#16a34a', primary: '#facc15', secondary: '#1d4ed8', highlight: '#ffffff', rodAccent: '#22c55e' },
  { id: 'vinho_creme', label: 'Vinho & Creme', base: '#881337', primary: '#fef3c7', secondary: '#f59e0b', highlight: '#1c1917', rodAccent: '#fbbf24' },
  { id: 'ciano_coral', label: 'Ciano & Coral', base: '#0891b2', primary: '#fb7185', secondary: '#ffffff', highlight: '#0f172a', rodAccent: '#22d3ee' },
  { id: 'preto_ouro', label: 'Preto & Dourado', base: '#111827', primary: '#eab308', secondary: '#ef4444', highlight: '#f8fafc', rodAccent: '#facc15' },
  { id: 'canario_azul', label: 'Canário & Azul', base: '#eab308', primary: '#1d4ed8', secondary: '#ffffff', highlight: '#dc2626', rodAccent: '#2563eb' },
  { id: 'bandeira_laranja', label: 'Verde & Laranja', base: '#15803d', primary: '#ea580c', secondary: '#fef08a', highlight: '#1e293b', rodAccent: '#f97316' },
  { id: 'lilas_grafite', label: 'Lilás & Grafite', base: '#a855f7', primary: '#1e293b', secondary: '#ffffff', highlight: '#facc15', rodAccent: '#c084fc' },
  { id: 'cereja_sky', label: 'Cereja & Celeste', base: '#e11d48', primary: '#0f172a', secondary: '#38bdf8', highlight: '#ffffff', rodAccent: '#fb7185' },
];

export interface BotSilkPatternDef {
  id: string;
  label: string;
  buildShapes: (palette: BotSilkPalette, seed: number) => SilkShape[];
}

function mkShape(
  id: string,
  kind: SilkShape['kind'],
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
  rotationDeg = 0,
  scale = 1,
): SilkShape {
  return { id, kind, color, x, y, width, height, rotationDeg, scale };
}

export const BOT_SILK_PATTERNS: readonly BotSilkPatternDef[] = [
  {
    id: 'corte_diamante',
    label: 'Corte Diamante',
    buildShapes: (p) => [
      mkShape('cd-band', 'band', p.primary, 0, 0.28, 2.0, 0.42, 0),
      mkShape('cd-stripe', 'stripe_v', p.secondary, 0, 0, 0.24, 2.0, 0),
      mkShape('cd-diamond', 'diamond', p.highlight, 0, 0.04, 0.78, 0.96, 0),
      mkShape('cd-core', 'diamond', p.primary, 0, 0.04, 0.36, 0.46, 0),
    ],
  },
  {
    id: 'faixas_diagonais',
    label: 'Faixas Diagonais',
    buildShapes: (p, seed) => {
      const ang = seed % 2 === 0 ? 34 : -34;
      return [
        mkShape('fd-1', 'band', p.primary, 0, 0.42, 2.3, 0.32, ang),
        mkShape('fd-2', 'band', p.secondary, 0, 0.0, 2.3, 0.26, ang),
        mkShape('fd-3', 'band', p.highlight, 0, -0.42, 2.3, 0.22, ang),
        mkShape('fd-dot', 'circle', p.primary, 0, 0.06, 0.42, 0.42, 0),
      ];
    },
  },
  {
    id: 'bico_bicolor',
    label: 'Corte em V Bicolor',
    buildShapes: (p) => [
      mkShape('bb-half', 'half', p.primary, -0.5, 0, 1.0, 2.0, 0),
      mkShape('bb-chev-a', 'chevron', p.secondary, 0, 0.34, 1.95, 0.54, 0),
      mkShape('bb-chev-b', 'chevron', p.highlight, 0, -0.14, 1.7, 0.46, 0),
      mkShape('bb-circle', 'circle', p.base, 0, 0.14, 0.34, 0.34, 0),
    ],
  },
  {
    id: 'cruzeiro',
    label: 'Cruz / Cruzeiro',
    buildShapes: (p) => [
      mkShape('cz-border', 'frame_border', p.secondary, 0, 0, 1.92, 1.92, 0),
      mkShape('cz-cross', 'cross', p.primary, 0, 0.05, 1.9, 1.9, 0),
      mkShape('cz-star', 'star', p.highlight, 0, 0.05, 0.48, 0.48, 0),
    ],
  },
  {
    id: 'xadrez_morro',
    label: 'Xadrez do Morro',
    buildShapes: (p) => [
      mkShape('xm-top', 'band', p.secondary, 0, 0.48, 2.0, 0.96, 0),
      mkShape('xm-check', 'checker', p.primary, 0, 0.24, 1.32, 1.08, 0),
      mkShape('xm-chev', 'chevron', p.highlight, 0, -0.34, 1.75, 0.46, 0),
    ],
  },
  {
    id: 'sol_nascente',
    label: 'Raios Solares',
    buildShapes: (p) => [
      mkShape('sn-rays', 'sunburst', p.primary, 0, 0.12, 2.1, 2.1, 12),
      mkShape('sn-ring', 'circle', p.secondary, 0, 0.12, 0.58, 0.58, 0),
      mkShape('sn-core', 'circle', p.highlight, 0, 0.12, 0.28, 0.28, 0),
    ],
  },
  {
    id: 'estrela_real',
    label: 'Estrela Central',
    buildShapes: (p) => [
      mkShape('er-border', 'frame_border', p.primary, 0, 0, 1.94, 1.94, 0),
      mkShape('er-band', 'band', p.secondary, 0, 0.24, 1.96, 0.28, 0),
      mkShape('er-circle', 'circle', p.primary, 0, 0.08, 0.72, 0.72, 0),
      mkShape('er-star', 'star', p.highlight, 0, 0.08, 0.62, 0.62, 0),
    ],
  },
  {
    id: 'asa_delta',
    label: 'Asa Delta',
    buildShapes: (p) => [
      mkShape('ad-top', 'triangle', p.primary, 0, 0.34, 1.75, 1.15, 180),
      mkShape('ad-mid', 'chevron', p.secondary, 0, 0.0, 1.85, 0.48, 0),
      mkShape('ad-bot', 'triangle', p.highlight, 0, -0.45, 0.85, 0.78, 0),
    ],
  },
  {
    id: 'bandeira_tri',
    label: 'Bandeira Tricolor',
    buildShapes: (p) => [
      mkShape('bt-top', 'band', p.primary, 0, 0.56, 2.0, 0.56, 0),
      mkShape('bt-bot', 'band', p.secondary, 0, -0.48, 2.0, 0.62, 0),
      mkShape('bt-circle', 'circle', p.highlight, 0, 0.06, 0.54, 0.54, 0),
      mkShape('bt-star', 'star', p.primary, 0, 0.06, 0.32, 0.32, 0),
    ],
  },
  {
    id: 'mosaico_tri',
    label: 'Triângulo Cortado',
    buildShapes: (p) => [
      mkShape('mt-half-l', 'half', p.primary, -0.5, 0.0, 1.0, 2.0, 0),
      mkShape('mt-tri', 'triangle', p.secondary, 0, 0.14, 1.18, 1.12, 0),
      mkShape('mt-tri-in', 'triangle', p.highlight, 0, 0.1, 0.56, 0.56, 180),
    ],
  },
  {
    id: 'meia_meia',
    label: 'Meio a Meio Diagonal',
    buildShapes: (p, seed) => [
      mkShape('mm-half', 'half', p.primary, seed % 2 === 0 ? -0.5 : 0.5, 0, 1.35, 2.4, seed % 2 === 0 ? 22 : -22),
      mkShape('mm-dia', 'diamond', p.secondary, 0, 0.08, 0.72, 0.72, 0),
      mkShape('mm-dot', 'circle', p.highlight, 0, 0.08, 0.28, 0.28, 0),
    ],
  },
  {
    id: 'corte_recorte_nobre',
    label: 'Corte & Recorte Duplo',
    buildShapes: (p) => [
      mkShape('cr-v1', 'stripe_v', p.primary, -0.46, 0, 0.24, 2.0, 0),
      mkShape('cr-v2', 'stripe_v', p.primary, 0.46, 0, 0.24, 2.0, 0),
      mkShape('cr-band', 'band', p.secondary, 0, 0.22, 2.0, 0.28, 0),
      mkShape('cr-dia', 'diamond', p.highlight, 0, 0.18, 0.54, 0.68, 0),
      mkShape('cr-check', 'checker', p.secondary, 0, -0.45, 0.72, 0.58, 0),
    ],
  },
];

export const ALL_ROD_FINISHES: readonly RodFinishId[] = Object.keys(
  ROD_FINISH_LABELS,
) as RodFinishId[];

const ALL_BOT_MODELS: readonly KiteModelId[] = ['tradicional', 'peixinho', 'raia', 'flechinha'];

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  const r = Math.max(0, Math.min(0.999999, rng()));
  return arr[Math.floor(r * arr.length)];
}

export interface GeneratedBotKiteBundle {
  modelId: KiteModelId;
  patternId: string;
  paletteId: string;
  rodFinish: RodFinishId;
  rabiolaMeters: number;
  customization: KiteCustomizationConfig;
  signature: string;
}

export function buildBotFrameWithRodStyle(
  modelId: KiteModelId,
  palette: BotSilkPalette,
  rodFinish: RodFinishId,
  rng: () => number,
): KiteFrameConfig {
  const baseDef = createDefaultCustomizationForModel(modelId);
  const preset =
    modelId === 'tradicional'
      ? cloneCustomization({ ...baseDef, frame: pickFrom(FRAME_PRESETS, rng).frame }).frame
      : {
          ...baseDef.frame,
          spine: { ...baseDef.frame.spine },
          upper: { ...baseDef.frame.upper },
          lower: { ...baseDef.frame.lower },
        };

  // Safe realistic stick thickness & arch bow tweaks
  const spineThickDelta = (rng() - 0.5) * 0.8;
  const upperThickDelta = (rng() - 0.5) * 0.6;
  const lowerThickDelta = (rng() - 0.5) * 0.5;
  preset.spine.thicknessMm = Number(
    Math.max(1.5, Math.min(3.4, preset.spine.thicknessMm + spineThickDelta)).toFixed(2),
  );
  preset.upper.thicknessMm = Number(
    Math.max(1.3, Math.min(2.8, preset.upper.thicknessMm + upperThickDelta)).toFixed(2),
  );
  preset.lower.thicknessMm = Number(
    Math.max(1.2, Math.min(2.6, preset.lower.thicknessMm + lowerThickDelta)).toFixed(2),
  );

  if (modelId !== 'tradicional') {
    preset.upper.curvature = Number((0.012 + rng() * 0.028).toFixed(3));
  }

  preset.rodStyle = {
    finish: rodFinish,
    spineColor:
      rodFinish === 'fibra_colorida'
        ? palette.rodAccent
        : rodFinish === 'fibra_preta'
        ? '#181c22'
        : rodFinish === 'fibra_branca'
        ? '#f1f5f9'
        : undefined,
    upperColor:
      rodFinish === 'fibra_colorida'
        ? palette.primary
        : rodFinish === 'fibra_preta'
        ? '#1e242c'
        : rodFinish === 'fibra_branca'
        ? '#f8fafc'
        : undefined,
    lowerColor:
      rodFinish === 'fibra_colorida'
        ? palette.secondary
        : rodFinish === 'fibra_preta'
        ? '#1e242c'
        : rodFinish === 'fibra_branca'
        ? '#f8fafc'
        : undefined,
  };

  return preset;
}

export function resolveBotRabiolaMeters(
  modelId: KiteModelId,
  randomRabiola: boolean,
  fixedRabiolaMeters: number | undefined,
  rng: () => number,
): number {
  if (!kiteHasRabiola(modelId)) {
    return 0;
  }
  if (!randomRabiola && typeof fixedRabiolaMeters === 'number' && Number.isFinite(fixedRabiolaMeters)) {
    return Math.max(1, Math.min(28, Math.round(fixedRabiolaMeters)));
  }
  if (!randomRabiola) {
    return KITE_CATALOG[modelId].baseRabiolaMeters;
  }
  if (modelId === 'peixinho') {
    return 4 + Math.floor(rng() * 6); // 4..9m
  }
  if (modelId === 'flechinha') {
    return 5 + Math.floor(rng() * 6); // 5..10m
  }
  return 8 + Math.floor(rng() * 11); // tradicional: 8..18m
}

/**
 * Generates a genuinely distinct, randomized kite setup (model, pattern, palette, rods, rabiola)
 * respecting each F10 BotPlacementSpec flag while guaranteeing uniqueness across active bots.
 */
export function generateBotKiteBundle(options: {
  spec?: Partial<BotPlacementSpec>;
  forcedModelId?: KiteModelId;
  avoidModelId?: KiteModelId;
  usedSignatures?: Set<string>;
  rng?: () => number;
}): GeneratedBotKiteBundle {
  const rng = options.rng ?? Math.random;
  const spec = options.spec;
  const used = options.usedSignatures;

  const allowRandomModel = spec?.randomModel === true;
  const allowRandomCustom = spec?.randomCustomization !== false;
  const allowRandomRods = spec?.randomRods !== false && allowRandomCustom;
  const allowRandomPattern = spec?.randomPattern !== false && allowRandomCustom;
  const allowRandomColors = spec?.randomColors !== false && allowRandomCustom;
  const allowRandomRabiola = spec?.randomRabiola !== false;

  const chooseModel = (): KiteModelId => {
    if (options.forcedModelId) return options.forcedModelId;
    if (!allowRandomModel && spec?.modelId) return spec.modelId;
    const pool = options.avoidModelId
      ? ALL_BOT_MODELS.filter((m) => m !== options.avoidModelId)
      : ALL_BOT_MODELS;
    return pickFrom(pool.length > 0 ? pool : ALL_BOT_MODELS, rng);
  };

  // If user locked a full custom object and disabled customization randomization, keep it cleanly
  if (
    !allowRandomCustom &&
    !allowRandomRods &&
    !allowRandomPattern &&
    !allowRandomColors &&
    spec?.customization
  ) {
    const fixedModel = chooseModel();
    const cloned = cloneCustomization(spec.customization);
    cloned.modelId = fixedModel;
    const rodFinish = cloned.frame.rodStyle?.finish ?? 'bambu_natural';
    const rab = resolveBotRabiolaMeters(
      fixedModel,
      allowRandomRabiola,
      spec.fixedRabiolaMeters,
      rng,
    );
    const sig = `${fixedModel}|custom|${cloned.silkBaseColor}|${rodFinish}`;
    used?.add(sig);
    return {
      modelId: fixedModel,
      patternId: 'custom',
      paletteId: cloned.silkBaseColor,
      rodFinish,
      rabiolaMeters: rab,
      customization: cloned,
      signature: sig,
    };
  }

  let bestBundle: GeneratedBotKiteBundle | null = null;
  const maxAttempts = used ? 28 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const modelId = chooseModel();
    const palette =
      !allowRandomColors && spec?.fixedPaletteId
        ? BOT_SILK_PALETTES.find((p) => p.id === spec.fixedPaletteId) ?? BOT_SILK_PALETTES[0]
        : pickFrom(BOT_SILK_PALETTES, rng);

    const pattern =
      !allowRandomPattern && spec?.fixedPatternId
        ? BOT_SILK_PATTERNS.find((pt) => pt.id === spec.fixedPatternId) ?? BOT_SILK_PATTERNS[0]
        : pickFrom(BOT_SILK_PATTERNS, rng);

    const rodFinish =
      !allowRandomRods && spec?.fixedRodFinish
        ? spec.fixedRodFinish
        : allowRandomRods
        ? pickFrom(ALL_ROD_FINISHES, rng)
        : 'bambu_natural';

    const frame = allowRandomRods
      ? buildBotFrameWithRodStyle(modelId, palette, rodFinish, rng)
      : (() => {
          const def = createDefaultCustomizationForModel(modelId).frame;
          if (spec?.fixedRodFinish) {
            def.rodStyle = { finish: spec.fixedRodFinish };
          }
          return def;
        })();

    const shapesSeed = Math.floor(rng() * 1000);
    const shapes = allowRandomPattern || allowRandomCustom || spec?.fixedPatternId
      ? pattern.buildShapes(palette, shapesSeed)
      : [
          mkShape('fb-band', 'band', palette.primary, 0, 0.24, 1.9, 0.36, 0),
          mkShape('fb-dia', 'diamond', palette.secondary, 0, 0.04, 0.56, 0.68, 0),
        ];

    const customization: KiteCustomizationConfig = {
      modelId,
      useClassicSilk: false,
      silkBaseColor: palette.base,
      frame,
      shapes,
    };

    const rabiolaMeters = resolveBotRabiolaMeters(
      modelId,
      allowRandomRabiola,
      spec?.fixedRabiolaMeters,
      rng,
    );

    const signature = `${modelId}|${pattern.id}|${palette.id}|${rodFinish}`;
    const bundle: GeneratedBotKiteBundle = {
      modelId,
      patternId: pattern.id,
      paletteId: palette.id,
      rodFinish,
      rabiolaMeters,
      customization,
      signature,
    };
    bestBundle = bundle;

    if (!used || !used.has(signature)) {
      used?.add(signature);
      return bundle;
    }
  }

  if (bestBundle && used) {
    used.add(bestBundle.signature);
  }
  return bestBundle!;
}
