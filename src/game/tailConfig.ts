/**
 * Configuração completa e documentada do sistema físico e visual da rabiola 3D.
 * Todos os parâmetros são ajustáveis por instância (com presets e detecção opcional de hardware).
 */

export type TailQualityTier = 'high' | 'medium' | 'low';

export interface TailLodDistances {
  /** Distância (m) até onde todas as fitinhas e subdivisões são renderizadas em detalhe total. */
  near: number;
  /** Distância (m) onde metade das fitinhas e seções intermediárias são simplificadas. */
  mid: number;
  /** Distância (m) a partir da qual o LOD distante mantém apenas a silhueta serrilhada essencial. */
  far: number;
}

export interface TailConfig {
  /** Comprimento total da linha central da rabiola em metros. */
  tailLength: number;
  /** Quantidade de segmentos da linha central (40–60 recomendado para rabiola completa). */
  cordSegments: number;
  /** Quantidade total de fitinhas presas ao longo da linha central. */
  ribbonCount: number;
  /** Comprimento mínimo de cada fitinha individual (m). */
  ribbonLengthMin: number;
  /** Comprimento máximo de cada fitinha individual (m). */
  ribbonLengthMax: number;
  /** Largura base de cada fitinha (m) — fina e delicada como papel seda/plástico real. */
  ribbonWidth: number;
  /** Variação percentual (±) na largura individual das fitinhas (0..0.4). */
  ribbonWidthJitter: number;
  /** Número de segmentos Verlet por fitinha (4–8 recomendado). */
  ribbonSegments: number;
  /** Irregularidade controlada (0..0.45) no espaçamento entre fitinhas ao longo da linha. */
  ribbonSpacingJitter: number;
  /** Posição normalizada inicial na linha (0..1) onde começam as fitinhas (evita nó no bico). */
  ribbonAttachmentStart: number;
  /** Posição normalizada final na linha (0..1) onde terminam as fitinhas. */
  ribbonAttachmentEnd: number;

  /** Aceleração da gravidade em m/s² (valor negativo puxa para baixo). */
  gravity: number;
  /** Coeficiente de arrasto aerodinâmico quadrático na linha central. */
  airDragCord: number;
  /** Coeficiente de arrasto aerodinâmico quadrático nas fitinhas (maior relação área/massa). */
  airDragRibbon: number;
  /** Fator multiplicador de resposta ao vento global da cena (0..1.5). */
  windInfluence: number;
  /** Intensidade das rajadas coerentes que viajam ao longo da rabiola. */
  gustStrength: number;
  /** Escala de turbulência espacial e vórtices locais ao redor da pipa/fitinhas. */
  turbulenceScale: number;

  /** Rigidez de estiramento da linha central (0.5..1.0). */
  stiffnessCord: number;
  /** Rigidez leve de curvatura da linha central para curvas S suaves sem dobrar como sanfona. */
  bendStiffnessCord: number;
  /** Rigidez de estiramento de cada fitinha (0.5..1.0). */
  stiffnessRibbon: number;
  /** Rigidez leve de dobra ao longo da fitinha (mantém leve firmeza do papel). */
  bendStiffnessRibbon: number;
  /** Amortecimento de velocidade por substep fixo (0.94..0.999). */
  damping: number;
  /** Limite máximo absoluto de velocidade de partícula (m/s) para estabilidade. */
  maxParticleSpeed: number;

  /** Número de iterações PBD das restrições por substep fixo. */
  constraintIterations: number;
  /** Passo de tempo fixo da simulação física em segundos (ex.: 1/120). */
  fixedTimeStep: number;
  /** Limite máximo de substeps por quadro em quedas de FPS. */
  maxSubStepsPerFrame: number;
  /** Limite máximo aceito para o dt bruto de entrada (s). */
  maxFrameDt: number;

  /** Distância mínima suave de separação entre nós externos de fitinhas vizinhas (m). */
  neighborSeparationDist: number;
  /** Força da repulsão suave entre fitinhas vizinhas (0..1). */
  neighborSeparationStrength: number;
  /** Raio da cápsula/esfera de proteção contra penetração no corpo da pipa (m). */
  kiteBodyClearanceRadius: number;

  /** Paleta de cores das fitinhas (variação sutil por fitinha via vertex color). */
  colorPalette: readonly string[];
  /** Cor da linha central de algodão. */
  cordColor: string;
  /** Distâncias de LOD visual para simplificação à distância. */
  lodDistances: TailLodDistances;
  /** Semente determinística para variação orgânica por pipa/bot. */
  randomSeed: number;
  /** Escala da textura/borda serrilhada e granulação do papel (0..1). */
  paperGrainStrength: number;
}

export type TailColorPalettePreset = 'black' | 'white' | 'carnival' | 'sunset';

export const TAIL_COLOR_PALETTES: Record<TailColorPalettePreset, readonly string[]> = {
  black: ['#14171d', '#1c2028', '#101318', '#222732'],
  white: ['#f3f5f8', '#e6ebf2', '#fafbfc', '#dde4ee'],
  carnival: ['#181c24', '#dc2626', '#facc15', '#2563eb', '#16a34a'],
  sunset: ['#171920', '#ea580c', '#f59e0b', '#e11d48'],
};

export const TAIL_DEFAULT_CONFIG: TailConfig = {
  tailLength: 9.8,
  cordSegments: 48,
  ribbonCount: 64,
  ribbonLengthMin: 0.17,
  ribbonLengthMax: 0.25,
  ribbonWidth: 0.0135,
  ribbonWidthJitter: 0.14,
  ribbonSegments: 6,
  ribbonSpacingJitter: 0.2,
  ribbonAttachmentStart: 0.025,
  ribbonAttachmentEnd: 0.988,

  gravity: -9.81,
  airDragCord: 0.48,
  airDragRibbon: 1.55,
  windInfluence: 1.0,
  gustStrength: 0.34,
  turbulenceScale: 0.92,

  stiffnessCord: 0.98,
  bendStiffnessCord: 0.055,
  stiffnessRibbon: 0.97,
  bendStiffnessRibbon: 0.018,
  damping: 0.99,
  maxParticleSpeed: 46.0,

  constraintIterations: 6,
  fixedTimeStep: 1 / 120,
  maxSubStepsPerFrame: 8,
  maxFrameDt: 0.05,

  neighborSeparationDist: 0.04,
  neighborSeparationStrength: 0.32,
  kiteBodyClearanceRadius: 0.58,

  colorPalette: TAIL_COLOR_PALETTES.black,
  cordColor: '#f4f7fb',
  lodDistances: {
    near: 22,
    mid: 50,
    far: 95,
  },
  randomSeed: 1337,
  paperGrainStrength: 0.24,
};

export interface TailConfigOptions extends Partial<TailConfig> {
  /** Atalho compatível com o inventário do jogo (ajusta comprimento e quantidade de fitinhas). */
  totalLengthMeters?: number;
  /** Preset rápido de paleta de fitinhas. */
  palettePreset?: TailColorPalettePreset;
  /** Perfil automático ou explícito de qualidade para desktop/mobile. */
  qualityTier?: TailQualityTier;
}

/**
 * Detecta automaticamente o perfil de desempenho (mobile / poucos núcleos / GPU limitada)
 * para manter 60 FPS mesmo com vários bots voando simultaneamente.
 */
export function detectTailQualityTier(): TailQualityTier {
  if (typeof navigator === 'undefined') return 'high';
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem =
    typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === 'number'
      ? (navigator as unknown as { deviceMemory: number }).deviceMemory
      : 8;
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (isMobile && (cores <= 4 || mem <= 3)) return 'low';
  if (isMobile || cores <= 4 || mem <= 4) return 'medium';
  return 'high';
}

/**
 * Constrói uma configuração completa validada para a rabiola,
 * escalando automaticamente a densidade de segmentos e fitinhas quando `totalLengthMeters` é fornecido.
 */
export function resolveTailConfig(options: TailConfigOptions = {}): TailConfig {
  const tier = options.qualityTier ?? detectTailQualityTier();
  const base = TAIL_DEFAULT_CONFIG;

  const lengthMeters =
    typeof options.totalLengthMeters === 'number' && Number.isFinite(options.totalLengthMeters)
      ? Math.max(0.8, Math.min(25, options.totalLengthMeters))
      : options.tailLength !== undefined
      ? Math.max(0.8, Math.min(25, options.tailLength))
      : base.tailLength;

  // Escala segmentos da linha central preservando 40-60 para rabiolas padrão (>= 4m)
  const tierCordMult = tier === 'low' ? 0.72 : tier === 'medium' ? 0.86 : 1.0;
  const tierRibbonMult = tier === 'low' ? 0.62 : tier === 'medium' ? 0.8 : 1.0;
  const tierRibSegs = tier === 'low' ? 4 : tier === 'medium' ? 5 : base.ribbonSegments;

  const defaultCordSegs =
    lengthMeters >= 4.0
      ? Math.max(40, Math.min(60, Math.round((32 + lengthMeters * 1.65) * tierCordMult)))
      : Math.max(10, Math.round(lengthMeters * 7.5));

  const defaultRibbonCount = Math.max(
    10,
    Math.min(84, Math.round(lengthMeters * 8.4 * tierRibbonMult)),
  );

  const palette =
    options.colorPalette ??
    (options.palettePreset ? TAIL_COLOR_PALETTES[options.palettePreset] : base.colorPalette);

  const cordSegments = Math.max(6, Math.min(80, Math.round(options.cordSegments ?? defaultCordSegs)));
  const ribbonCount = Math.max(4, Math.min(90, Math.round(options.ribbonCount ?? defaultRibbonCount)));
  const ribbonSegments = Math.max(3, Math.min(10, Math.round(options.ribbonSegments ?? tierRibSegs)));

  return {
    ...base,
    ...options,
    tailLength: lengthMeters,
    cordSegments,
    ribbonCount,
    ribbonSegments,
    colorPalette: palette.length > 0 ? palette : base.colorPalette,
    lodDistances: {
      ...base.lodDistances,
      ...(options.lodDistances ?? {}),
    },
    fixedTimeStep: Math.max(1 / 240, Math.min(1 / 30, options.fixedTimeStep ?? base.fixedTimeStep)),
    constraintIterations: Math.max(2, Math.min(14, Math.round(options.constraintIterations ?? base.constraintIterations))),
  };
}
