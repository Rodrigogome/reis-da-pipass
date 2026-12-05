import type { TailConfig } from './tailConfig';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TailSnagPin {
  /** Posição normalizada ao longo da linha central (0 = bico da pipa, 1 = ponta da rabiola). */
  paramU: number;
  contactPoint: Vec3Like;
  hookNormal: Vec3Like;
  lineTangent?: Vec3Like;
  hookOffset: number;
  strength: number;
  tangleTightness?: number;
}

export interface TailKiteState {
  /** Posição em mundo do ponto de fixação no bico inferior da pipa (`tailAnchor`). */
  tailAnchorWorld: Vec3Like;
  /** Velocidade linear da pipa em mundo (m/s). */
  kiteVelocity: Vec3Like;
  /** Centro da pipa em mundo para anticolisão com o corpo da pipa. */
  kiteCenterWorld?: Vec3Like;
  /** Ponta superior da pipa em mundo para cápsula de anticolisão. */
  kiteTopWorld?: Vec3Like;
  /** Normal da face da seda (frente +Z local rotacionada). */
  kiteFaceNormal?: Vec3Like;
  /** Raio de afastamento do corpo da pipa (m). */
  kiteClearanceRadius?: number;
  /** Velocidade angular do bico para injetar chicote realista em curvas rápidas. */
  kiteBicoAngVel?: number;
  /** Tensão normalizada da linha principal (0..1). */
  tension?: number;
  /** Indica puxão ativo (aumenta velocidade relativa e tensão de arrasto). */
  isPulling?: boolean;
  /** Indica pipa em desbique / queda lateral. */
  desbiqueActive?: boolean;
  /** Pulso instantâneo de entrada em desbique (0..1). */
  desbiquePulse?: number;
  /** Tempo acumulado de simulação da cena em segundos. */
  elapsedTime: number;
}

export interface RibbonParticleChain {
  /** Índice do nó inferior na linha central onde a fitinha está amarrada. */
  anchorNode0: number;
  /** Índice do nó seguinte na linha central para interpolação contínua. */
  anchorNode1: number;
  /** Fator de interpolação [0..1] entre anchorNode0 e anchorNode1. */
  anchorAlpha: number;
  /** Parâmetro normalizado ao longo da linha central (0..1). */
  cordU: number;
  /** Comprimento individual desta fitinha (m). */
  length: number;
  /** Largura individual desta fitinha (m). */
  width: number;
  /** Ângulo radial ao redor da linha central (alternando lados + torção helicoidal). */
  radialAngle: number;
  /** Fator de massa relativa (afeta gravidade e inércia). */
  massScale: number;
  /** Fator de arrasto individual. */
  dragScale: number;
  /** Rigidez leve individual de dobra do papel. */
  bendStiffness: number;
  /** Torção natural estrutural da tira de papel (radianos). */
  naturalTwist: number;
  /** Semente individual de turbulência espacial. */
  turbulenceOffset: number;
  /** Índice na paleta de cores da configuração. */
  colorIndex: number;
  /** Posições Verlet das partículas (stride 3, count = ribbonNodeCount). */
  pos: Float32Array;
  /** Posições anteriores Verlet (stride 3, count = ribbonNodeCount). */
  prev: Float32Array;
}

export interface TailSplitResult {
  keptMeters: number;
  severedMeters: number;
  severedSpineSlice: Float32Array;
  severedNodeCount: number;
}

/** Gerador pseudoaleatório determinístico Mulberry32 para variação orgânica sem instabilidade. */
function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampFinite(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

/**
 * Núcleo físico 3D da rabiola usando integração Verlet + PBD (Position-Based Dynamics)
 * com acumulador de passo fixo (`fixedTimeStep`), arrasto aerodinâmico quadrático,
 * vento espacialmente variável com rajadas/turbulência e cadeias Verlet independentes por fitinha.
 */
export class TailPhysics {
  public config: TailConfig;
  public spineNodeCount = 0;
  public cordSegmentLength = 0;
  public ribbonNodeCount = 0;
  public ribbonCount = 0;

  public spinePos!: Float32Array;
  public spinePrev!: Float32Array;
  public ribbons: RibbonParticleChain[] = [];

  private accumulator = 0;
  private initialized = false;
  private freeFallMode = false;
  private hasPrevAnchor = false;
  private prevAnchor = { x: 0, y: 0, z: 0 };

  // Estado suavizado para enrosco/picotada na linha adversária (sem saltos bruscos)
  private hasSmoothPin = false;
  private smoothContact = { x: 0, y: 0, z: 0 };
  private smoothTangent = { x: 0, y: 0.707, z: -0.707 };
  private smoothNormal = { x: 0, y: 1, z: 0 };
  private smoothParamU = 0.5;

  // Scratch pré-alocado para zero-GC no loop
  private readonly tmpWind = { x: 0, y: 0, z: 0 };
  private readonly tmpCenter = { x: 0, y: 0, z: 0 };
  private readonly tmpTop = { x: 0, y: 0, z: 0 };

  constructor(config: TailConfig) {
    this.config = config;
    this.allocateFromConfig(config);
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getTotalLengthMeters(): number {
    return (this.spineNodeCount - 1) * this.cordSegmentLength;
  }

  public setFreeFallMode(enabled: boolean): void {
    this.freeFallMode = enabled;
  }

  public allocateFromConfig(config: TailConfig): void {
    this.config = config;
    this.spineNodeCount = Math.max(4, config.cordSegments + 1);
    this.cordSegmentLength = config.tailLength / (this.spineNodeCount - 1);
    this.ribbonNodeCount = Math.max(4, config.ribbonSegments + 1);
    this.ribbonCount = Math.max(2, config.ribbonCount);

    this.spinePos = new Float32Array(this.spineNodeCount * 3);
    this.spinePrev = new Float32Array(this.spineNodeCount * 3);
    this.ribbons = [];

    const rng = createSeededRng(config.randomSeed);
    const uStart = Math.max(0.01, Math.min(0.25, config.ribbonAttachmentStart));
    const uEnd = Math.max(uStart + 0.1, Math.min(0.995, config.ribbonAttachmentEnd));
    const uSpan = uEnd - uStart;
    const baseStepU = uSpan / Math.max(1, this.ribbonCount - 1);

    for (let r = 0; r < this.ribbonCount; r++) {
      const baseU = this.ribbonCount === 1 ? (uStart + uEnd) * 0.5 : uStart + r * baseStepU;
      const jitterU =
        r === 0 || r === this.ribbonCount - 1
          ? 0
          : (rng() - 0.5) * 2 * baseStepU * config.ribbonSpacingJitter * 0.45;
      const cordU = Math.max(uStart, Math.min(uEnd, baseU + jitterU));
      const fNode = cordU * (this.spineNodeCount - 1);
      const anchorNode0 = Math.min(this.spineNodeCount - 2, Math.max(0, Math.floor(fNode)));
      const anchorNode1 = anchorNode0 + 1;
      const anchorAlpha = Math.max(0, Math.min(1, fNode - anchorNode0));

      const length =
        config.ribbonLengthMin + rng() * Math.max(0.01, config.ribbonLengthMax - config.ribbonLengthMin);
      const width =
        config.ribbonWidth * (1 + (rng() - 0.5) * 2 * config.ribbonWidthJitter);

      // Alterna lados (esquerda/direita) e adiciona progressão helicoidal suave ao redor da linha
      const sideSign = r % 2 === 0 ? 0 : Math.PI;
      const radialAngle = sideSign + r * 0.37 + (rng() - 0.5) * 0.55;

      this.ribbons.push({
        anchorNode0,
        anchorNode1,
        anchorAlpha,
        cordU,
        length,
        width: Math.max(0.005, width),
        radialAngle,
        massScale: 0.86 + rng() * 0.28,
        dragScale: 0.88 + rng() * 0.26,
        bendStiffness: config.bendStiffnessRibbon * (0.75 + rng() * 0.5),
        naturalTwist: (rng() - 0.5) * Math.PI * 1.4,
        turbulenceOffset: rng() * 100.0,
        colorIndex: Math.floor(rng() * config.colorPalette.length),
        pos: new Float32Array(this.ribbonNodeCount * 3),
        prev: new Float32Array(this.ribbonNodeCount * 3),
      });
    }

    this.initialized = false;
    this.hasPrevAnchor = false;
    this.hasSmoothPin = false;
    this.accumulator = 0;
  }

  public resetAt(anchorWorld: Vec3Like, initialDir: Vec3Like): void {
    const dirLen = Math.hypot(initialDir.x, initialDir.y, initialDir.z) || 1;
    const dx = initialDir.x / dirLen;
    const dy = Math.min(-0.18, (initialDir.y / dirLen) * 0.4 - 0.18);
    const dz = initialDir.z / dirLen;
    const nLen = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / nLen;
    const uy = dy / nLen;
    const uz = dz / nLen;

    for (let i = 0; i < this.spineNodeCount; i++) {
      const dist = i * this.cordSegmentLength;
      const sag = Math.min(1.6, i * 0.015) * (i / this.spineNodeCount);
      const x = anchorWorld.x + ux * dist;
      const y = Math.max(0.08, anchorWorld.y + uy * dist - sag);
      const z = anchorWorld.z + uz * dist;
      const p = i * 3;
      this.spinePos[p] = x;
      this.spinePos[p + 1] = y;
      this.spinePos[p + 2] = z;
      this.spinePrev[p] = x;
      this.spinePrev[p + 1] = y;
      this.spinePrev[p + 2] = z;
    }

    this.resetRibbonsAroundSpine(ux, uy, uz);
    this.prevAnchor.x = anchorWorld.x;
    this.prevAnchor.y = anchorWorld.y;
    this.prevAnchor.z = anchorWorld.z;
    this.hasPrevAnchor = true;
    this.hasSmoothPin = false;
    this.accumulator = 0;
    this.initialized = true;
  }

  public resetFromWorldSlice(slicePositions: Float32Array, nodeCount: number): void {
    const srcCount = Math.max(2, Math.min(Math.floor(slicePositions.length / 3), nodeCount));
    const maxSrc = srcCount - 1;
    const dstSpan = Math.max(1, this.spineNodeCount - 1);

    for (let i = 0; i < this.spineNodeCount; i++) {
      const u = (i / dstSpan) * maxSrc;
      const i0 = Math.min(maxSrc, Math.floor(u));
      const i1 = Math.min(maxSrc, i0 + 1);
      const a = u - i0;
      const p0 = i0 * 3;
      const p1 = i1 * 3;
      const x = slicePositions[p0] + (slicePositions[p1] - slicePositions[p0]) * a;
      const y = slicePositions[p0 + 1] + (slicePositions[p1 + 1] - slicePositions[p0 + 1]) * a;
      const z = slicePositions[p0 + 2] + (slicePositions[p1 + 2] - slicePositions[p0 + 2]) * a;
      const dst = i * 3;
      this.spinePos[dst] = x;
      this.spinePos[dst + 1] = y;
      this.spinePos[dst + 2] = z;
      this.spinePrev[dst] = x;
      this.spinePrev[dst + 1] = y;
      this.spinePrev[dst + 2] = z;
    }

    this.resetRibbonsAroundSpine(0, -1, 0);
    this.hasPrevAnchor = false;
    this.hasSmoothPin = false;
    this.accumulator = 0;
    this.initialized = true;
  }

  public copyStateFrom(source: TailPhysics): void {
    if (!source.isInitialized()) return;
    const srcCount = source.spineNodeCount;
    if (srcCount < 2) return;

    const maxSrc = srcCount - 1;
    const dstSpan = Math.max(1, this.spineNodeCount - 1);
    for (let i = 0; i < this.spineNodeCount; i++) {
      const u = (i / dstSpan) * maxSrc;
      const i0 = Math.min(maxSrc, Math.floor(u));
      const i1 = Math.min(maxSrc, i0 + 1);
      const a = u - i0;
      const p0 = i0 * 3;
      const p1 = i1 * 3;
      const dst = i * 3;
      this.spinePos[dst] = source.spinePos[p0] + (source.spinePos[p1] - source.spinePos[p0]) * a;
      this.spinePos[dst + 1] =
        source.spinePos[p0 + 1] + (source.spinePos[p1 + 1] - source.spinePos[p0 + 1]) * a;
      this.spinePos[dst + 2] =
        source.spinePos[p0 + 2] + (source.spinePos[p1 + 2] - source.spinePos[p0 + 2]) * a;
      this.spinePrev[dst] =
        source.spinePrev[p0] + (source.spinePrev[p1] - source.spinePrev[p0]) * a;
      this.spinePrev[dst + 1] =
        source.spinePrev[p0 + 1] + (source.spinePrev[p1 + 1] - source.spinePrev[p0 + 1]) * a;
      this.spinePrev[dst + 2] =
        source.spinePrev[p0 + 2] + (source.spinePrev[p1 + 2] - source.spinePrev[p0 + 2]) * a;
    }

    if (this.ribbons.length === source.ribbons.length && this.ribbonNodeCount === source.ribbonNodeCount) {
      for (let r = 0; r < this.ribbons.length; r++) {
        this.ribbons[r].pos.set(source.ribbons[r].pos);
        this.ribbons[r].prev.set(source.ribbons[r].prev);
      }
    } else {
      this.resetRibbonsAroundSpine(0, -0.7, 0.7);
    }

    this.prevAnchor.x = this.spinePos[0];
    this.prevAnchor.y = this.spinePos[1];
    this.prevAnchor.z = this.spinePos[2];
    this.hasPrevAnchor = true;
    this.initialized = true;
  }

  public splitAtParam(paramU: number, rebuildForConfig: (keptMeters: number) => TailConfig): TailSplitResult | null {
    if (!this.initialized || this.spineNodeCount < 8) return null;
    const totalMeters = this.getTotalLengthMeters();
    if (totalMeters < 2.2) return null;

    const clampedU = Math.max(0.18, Math.min(0.84, paramU));
    const splitIdx = Math.max(
      3,
      Math.min(this.spineNodeCount - 4, Math.round(clampedU * (this.spineNodeCount - 1))),
    );

    const oldPos = new Float32Array(this.spinePos);
    const oldPrev = new Float32Array(this.spinePrev);
    const oldCount = this.spineNodeCount;
    const oldSegLen = this.cordSegmentLength;

    const severedCount = oldCount - splitIdx;
    const severedSpineSlice = new Float32Array(severedCount * 3);
    for (let i = 0; i < severedCount; i++) {
      const s = (splitIdx + i) * 3;
      severedSpineSlice[i * 3] = oldPos[s];
      severedSpineSlice[i * 3 + 1] = oldPos[s + 1];
      severedSpineSlice[i * 3 + 2] = oldPos[s + 2];
    }

    const keptMeters = Math.max(1.0, splitIdx * oldSegLen);
    const severedMeters = Math.max(1.0, (severedCount - 1) * oldSegLen);

    const nextCfg = rebuildForConfig(keptMeters);
    this.allocateFromConfig(nextCfg);

    const maxOldSpan = Math.max(1, splitIdx);
    const newSpan = Math.max(1, this.spineNodeCount - 1);
    for (let i = 0; i < this.spineNodeCount; i++) {
      const u = (i / newSpan) * maxOldSpan;
      const i0 = Math.min(splitIdx, Math.floor(u));
      const i1 = Math.min(splitIdx, i0 + 1);
      const t = u - i0;
      const p0 = i0 * 3;
      const p1 = i1 * 3;
      const dst = i * 3;
      this.spinePos[dst] = oldPos[p0] + (oldPos[p1] - oldPos[p0]) * t;
      this.spinePos[dst + 1] = oldPos[p0 + 1] + (oldPos[p1 + 1] - oldPos[p0 + 1]) * t;
      this.spinePos[dst + 2] = oldPos[p0 + 2] + (oldPos[p1 + 2] - oldPos[p0 + 2]) * t;
      this.spinePrev[dst] = oldPrev[p0] + (oldPrev[p1] - oldPrev[p0]) * t;
      this.spinePrev[dst + 1] = oldPrev[p0 + 1] + (oldPrev[p1 + 1] - oldPrev[p0 + 1]) * t;
      this.spinePrev[dst + 2] = oldPrev[p0 + 2] + (oldPrev[p1 + 2] - oldPrev[p0 + 2]) * t;
    }

    this.resetRibbonsAroundSpine(0, -0.75, 0.65);
    this.prevAnchor.x = this.spinePos[0];
    this.prevAnchor.y = this.spinePos[1];
    this.prevAnchor.z = this.spinePos[2];
    this.hasPrevAnchor = true;
    this.hasSmoothPin = false;
    this.initialized = true;

    return {
      keptMeters,
      severedMeters,
      severedSpineSlice,
      severedNodeCount: severedCount,
    };
  }

  private resetRibbonsAroundSpine(flowX: number, flowY: number, flowZ: number): void {
    const fLen = Math.hypot(flowX, flowY, flowZ) || 1;
    const ux = flowX / fLen;
    const uy = flowY / fLen;
    const uz = flowZ / fLen;

    for (let r = 0; r < this.ribbons.length; r++) {
      const rb = this.ribbons[r];
      const p0 = rb.anchorNode0 * 3;
      const p1 = rb.anchorNode1 * 3;
      const a = rb.anchorAlpha;
      const ax = this.spinePos[p0] + (this.spinePos[p1] - this.spinePos[p0]) * a;
      const ay = this.spinePos[p0 + 1] + (this.spinePos[p1 + 1] - this.spinePos[p0 + 1]) * a;
      const az = this.spinePos[p0 + 2] + (this.spinePos[p1 + 2] - this.spinePos[p0 + 2]) * a;

      const tanX = this.spinePos[p1] - this.spinePos[p0];
      const tanY = this.spinePos[p1 + 1] - this.spinePos[p0 + 1];
      const tanZ = this.spinePos[p1 + 2] - this.spinePos[p0 + 2];
      const { nx, ny, nz } = this.computeRadialOutDir(tanX, tanY, tanZ, rb.radialAngle);

      const subLen = rb.length / (this.ribbonNodeCount - 1);
      for (let k = 0; k < this.ribbonNodeCount; k++) {
        const d = k * subLen;
        const spread = k === 0 ? 0 : 0.16;
        const dirX = ux + nx * spread;
        const dirY = uy - 0.32 + ny * spread;
        const dirZ = uz + nz * spread;
        const dLen = Math.hypot(dirX, dirY, dirZ) || 1;
        const px = ax + (dirX / dLen) * d;
        const py = ay + (dirY / dLen) * d;
        const pz = az + (dirZ / dLen) * d;
        const idx = k * 3;
        rb.pos[idx] = px;
        rb.pos[idx + 1] = py;
        rb.pos[idx + 2] = pz;
        rb.prev[idx] = px;
        rb.prev[idx + 1] = py;
        rb.prev[idx + 2] = pz;
      }
    }
  }

  private computeRadialOutDir(
    tx: number,
    ty: number,
    tz: number,
    radialAngle: number,
  ): { nx: number; ny: number; nz: number } {
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    const uz = tz / tLen;

    let px = 1 - Math.abs(ux) * 0.4;
    let py = 0.15;
    let pz = 0.2;
    if (Math.abs(ux * px + uy * py + uz * pz) > 0.85) {
      px = 0.2;
      py = 0.15;
      pz = 1;
    }
    const dot = px * ux + py * uy + pz * uz;
    px -= ux * dot;
    py -= uy * dot;
    pz -= uz * dot;
    const pLen = Math.hypot(px, py, pz) || 1;
    px /= pLen;
    py /= pLen;
    pz /= pLen;

    const bx = uy * pz - uz * py;
    const by = uz * px - ux * pz;
    const bz = ux * py - uy * px;

    const c = Math.cos(radialAngle);
    const s = Math.sin(radialAngle);
    return {
      nx: px * c + bx * s,
      ny: py * c + by * s,
      nz: pz * c + bz * s,
    };
  }

  /**
   * Avalia vento local em (x, y, z, t) somando ao vento global da pipa
   * rajadas coerentes que viajam ao longo do escoamento e turbulência espacial 3D.
   */
  private evaluateLocalWind(
    x: number,
    y: number,
    z: number,
    t: number,
    baseWind: Vec3Like,
    distFromAnchor: number,
    kiteWakeStrength: number,
    ribbonPhaseOffset: number,
    out: Vec3Like,
  ): void {
    const inf = this.config.windInfluence;
    const wx = baseWind.x * inf;
    const wy = baseWind.y * inf * 0.38;
    const wz = baseWind.z * inf;
    const wMag = Math.hypot(wx, wy, wz);
    const wDirX = wMag > 0.05 ? wx / wMag : 0;
    const wDirZ = wMag > 0.05 ? wz / wMag : 1;

    // Coordenadas advectadas pelo vento para rajadas coerentes que correm pela rabiola
    const flowCoord = x * wDirX + z * wDirZ;
    const advectedA = flowCoord * 0.55 - t * (3.1 + wMag * 0.42);
    const advectedB = (x * -wDirZ + z * wDirX) * 0.85 + y * 0.48 - t * 2.45;

    const gustAmp = this.config.gustStrength * (0.45 + wMag * 0.18);
    const gustWave1 = Math.sin(advectedA + y * 0.25);
    const gustWave2 = Math.cos(advectedB * 1.17 + advectedA * 0.43);

    // Turbulência fina espacial (sem loop repetitivo por nó: depende de posição 3D real)
    const turbScale = this.config.turbulenceScale;
    const turbAmp = turbScale * (0.38 + wMag * 0.16);
    const tx =
      Math.sin(x * 1.7 + y * 2.3 - t * 4.7 + ribbonPhaseOffset) *
      Math.cos(z * 1.4 + t * 3.1 + ribbonPhaseOffset * 0.5);
    const ty =
      Math.sin(z * 2.1 - x * 1.3 + t * 4.1 + ribbonPhaseOffset * 0.7) * 0.75;
    const tz =
      Math.cos(x * 1.9 + z * 1.6 - t * 4.4 - ribbonPhaseOffset * 0.35);

    // Esteira turbulenta logo atrás da pipa (vórtices gerados pela seda/puxão)
    const wakeFalloff = Math.exp(-distFromAnchor * 0.55);
    const wakeAmp = kiteWakeStrength * wakeFalloff * turbScale;

    out.x = wx + (-wDirZ * gustWave1 * gustAmp) + tx * (turbAmp + wakeAmp);
    out.y = wy + gustWave2 * gustAmp * 0.55 + ty * (turbAmp * 0.8 + wakeAmp * 0.75);
    out.z = wz + (wDirX * gustWave1 * gustAmp * 0.85) + tz * (turbAmp + wakeAmp);
  }

  /**
   * Avança toda a física da rabiola (linha central + fitinhas individuais)
   * usando acumulador de passo fixo (`fixedTimeStep`).
   */
  public step(
    rawDt: number,
    kiteState: TailKiteState,
    wind: Vec3Like,
    groundHeightFn: (x: number, z: number) => number,
    snagPin?: TailSnagPin | null,
  ): number {
    const dt = Math.max(0, Math.min(rawDt, this.config.maxFrameDt));
    if (dt <= 0) return 0;

    if (!this.initialized) {
      this.resetAt(kiteState.tailAnchorWorld, {
        x: wind.x,
        y: wind.y - 0.25,
        z: wind.z,
      });
    }

    if (!this.hasPrevAnchor) {
      this.prevAnchor.x = kiteState.tailAnchorWorld.x;
      this.prevAnchor.y = kiteState.tailAnchorWorld.y;
      this.prevAnchor.z = kiteState.tailAnchorWorld.z;
      this.hasPrevAnchor = true;
    }

    const fixedDt = this.config.fixedTimeStep;
    this.accumulator += dt;

    let steps = Math.floor(this.accumulator / fixedDt);
    if (steps > this.config.maxSubStepsPerFrame) {
      steps = this.config.maxSubStepsPerFrame;
      this.accumulator = 0;
    } else {
      this.accumulator -= steps * fixedDt;
    }

    // Se o delta foi menor que 1 substep (ex. monitor 240Hz), faz ao menos 1 passo proporcional
    // apenas para garantir suavidade imediata se necessário, mantendo acumulador exato.
    if (steps === 0) {
      return this.freeFallMode ? this.computeMaxHeightAboveGround(groundHeightFn) : 0;
    }

    const startAnchorX = this.prevAnchor.x;
    const startAnchorY = this.prevAnchor.y;
    const startAnchorZ = this.prevAnchor.z;
    const endAnchorX = kiteState.tailAnchorWorld.x;
    const endAnchorY = kiteState.tailAnchorWorld.y;
    const endAnchorZ = kiteState.tailAnchorWorld.z;

    let maxGroundClearance = 0;
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const anchorX = startAnchorX + (endAnchorX - startAnchorX) * frac;
      const anchorY = startAnchorY + (endAnchorY - startAnchorY) * frac;
      const anchorZ = startAnchorZ + (endAnchorZ - startAnchorZ) * frac;
      const stepTime = kiteState.elapsedTime - (steps - s) * fixedDt;

      maxGroundClearance = this.stepFixed(
        fixedDt,
        anchorX,
        anchorY,
        anchorZ,
        stepTime,
        kiteState,
        wind,
        groundHeightFn,
        snagPin,
      );
    }

    this.prevAnchor.x = endAnchorX;
    this.prevAnchor.y = endAnchorY;
    this.prevAnchor.z = endAnchorZ;

    return maxGroundClearance;
  }

  private computeMaxHeightAboveGround(groundHeightFn: (x: number, z: number) => number): number {
    let maxH = 0;
    for (let i = 0; i < this.spineNodeCount; i++) {
      const idx = i * 3;
      const h = this.spinePos[idx + 1] - groundHeightFn(this.spinePos[idx], this.spinePos[idx + 2]);
      if (h > maxH) maxH = h;
    }
    return maxH;
  }

  private stepFixed(
    dt: number,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    elapsedTime: number,
    kiteState: TailKiteState,
    wind: Vec3Like,
    groundHeightFn: (x: number, z: number) => number,
    snagPin?: TailSnagPin | null,
  ): number {
    const cfg = this.config;
    const invDt = 1 / dt;
    const damping = cfg.damping;
    const maxSpeed = cfg.maxParticleSpeed;
    const maxStep = maxSpeed * dt;
    const desbiqueBoost = kiteState.desbiqueActive ? 1 + (kiteState.desbiquePulse ?? 0) * 0.85 : 1;
    const pullWake =
      (kiteState.isPulling ? 1.45 : 0.45) +
      Math.min(2.2, Math.abs(kiteState.kiteBicoAngVel ?? 0) * 0.35) +
      (kiteState.desbiqueActive ? 0.6 : 0);

    // 1. Integração Verlet da linha central
    if (!this.freeFallMode) {
      this.spinePos[0] = anchorX;
      this.spinePos[1] = anchorY;
      this.spinePos[2] = anchorZ;
      this.spinePrev[0] = anchorX;
      this.spinePrev[1] = anchorY;
      this.spinePrev[2] = anchorZ;
    }

    const startSpineIdx = this.freeFallMode ? 0 : 1;
    for (let i = startSpineIdx; i < this.spineNodeCount; i++) {
      const idx = i * 3;
      const x = this.spinePos[idx];
      const y = this.spinePos[idx + 1];
      const z = this.spinePos[idx + 2];

      let vx = (x - this.spinePrev[idx]) * invDt * damping;
      let vy = (y - this.spinePrev[idx + 1]) * invDt * damping;
      let vz = (z - this.spinePrev[idx + 2]) * invDt * damping;

      const floorY = groundHeightFn(x, z) + 0.04;
      const onGround = y <= floorY + 0.03;

      if (onGround) {
        vx *= 0.72;
        vz *= 0.72;
        vy = Math.max(0, vy * 0.2);
      }

      // Gravidade real (atenuada levemente no contato com o chão)
      vy += (onGround ? 0 : cfg.gravity) * dt;

      // Escoamento relativo local (vento - velocidade da partícula)
      const distApprox = i * this.cordSegmentLength;
      this.evaluateLocalWind(
        x,
        y,
        z,
        elapsedTime,
        wind,
        distApprox,
        pullWake * desbiqueBoost,
        i * 0.31,
        this.tmpWind,
      );

      const relX = this.tmpWind.x - vx;
      const relY = this.tmpWind.y - vy;
      const relZ = this.tmpWind.z - vz;
      const relMag = Math.hypot(relX, relY, relZ);
      const dragFactor = Math.min(0.75, cfg.airDragCord * relMag * dt * (onGround ? 0.2 : 1.0));
      vx += relX * dragFactor;
      vy += relY * dragFactor;
      vz += relZ * dragFactor;

      // Limita velocidade máxima para estabilidade numérica em puxões fortes
      const sp = Math.hypot(vx, vy, vz);
      if (sp > maxSpeed) {
        const s = maxSpeed / sp;
        vx *= s;
        vy *= s;
        vz *= s;
      }

      this.spinePrev[idx] = x;
      this.spinePrev[idx + 1] = y;
      this.spinePrev[idx + 2] = z;

      let nx = x + clampFinite(vx * dt, -maxStep, maxStep, 0);
      let ny = y + clampFinite(vy * dt, -maxStep, maxStep, 0);
      let nz = z + clampFinite(vz * dt, -maxStep, maxStep, 0);
      const nextFloor = groundHeightFn(nx, nz) + 0.035;
      if (ny < nextFloor) ny = nextFloor;

      this.spinePos[idx] = nx;
      this.spinePos[idx + 1] = ny;
      this.spinePos[idx + 2] = nz;
    }

    // Suavização de enrosco (aparo/picotada em linha adversária)
    let centerSnagIdx = -1;
    let wrapSpread = 3;
    let knotStrength = 0;
    let tx = 0;
    let ty = 0.707;
    let tz = -0.707;
    let nxPin = 0;
    let nyPin = 1;
    let nzPin = 0;

    if (snagPin && snagPin.strength > 0.01 && !this.freeFallMode) {
      const targetTan = snagPin.lineTangent ?? { x: 0, y: 0.707, z: -0.707 };
      const smoothAlpha = Math.min(1, 1 - Math.exp(-15 * dt));
      if (!this.hasSmoothPin) {
        this.smoothContact.x = snagPin.contactPoint.x;
        this.smoothContact.y = snagPin.contactPoint.y;
        this.smoothContact.z = snagPin.contactPoint.z;
        this.smoothTangent.x = targetTan.x;
        this.smoothTangent.y = targetTan.y;
        this.smoothTangent.z = targetTan.z;
        this.smoothNormal.x = snagPin.hookNormal.x;
        this.smoothNormal.y = snagPin.hookNormal.y;
        this.smoothNormal.z = snagPin.hookNormal.z;
        this.smoothParamU = snagPin.paramU;
        this.hasSmoothPin = true;
      } else {
        this.smoothContact.x += (snagPin.contactPoint.x - this.smoothContact.x) * smoothAlpha;
        this.smoothContact.y += (snagPin.contactPoint.y - this.smoothContact.y) * smoothAlpha;
        this.smoothContact.z += (snagPin.contactPoint.z - this.smoothContact.z) * smoothAlpha;
        this.smoothTangent.x += (targetTan.x - this.smoothTangent.x) * smoothAlpha;
        this.smoothTangent.y += (targetTan.y - this.smoothTangent.y) * smoothAlpha;
        this.smoothTangent.z += (targetTan.z - this.smoothTangent.z) * smoothAlpha;
        this.smoothNormal.x += (snagPin.hookNormal.x - this.smoothNormal.x) * smoothAlpha;
        this.smoothNormal.y += (snagPin.hookNormal.y - this.smoothNormal.y) * smoothAlpha;
        this.smoothNormal.z += (snagPin.hookNormal.z - this.smoothNormal.z) * smoothAlpha;
        this.smoothParamU += (snagPin.paramU - this.smoothParamU) * smoothAlpha;
      }

      const tLen =
        Math.hypot(this.smoothTangent.x, this.smoothTangent.y, this.smoothTangent.z) || 1;
      tx = this.smoothTangent.x / tLen;
      ty = this.smoothTangent.y / tLen;
      tz = this.smoothTangent.z / tLen;

      const nDotT =
        this.smoothNormal.x * tx + this.smoothNormal.y * ty + this.smoothNormal.z * tz;
      nxPin = this.smoothNormal.x - tx * nDotT;
      nyPin = this.smoothNormal.y - ty * nDotT;
      nzPin = this.smoothNormal.z - tz * nDotT;
      const nLen = Math.hypot(nxPin, nyPin, nzPin) || 1;
      nxPin /= nLen;
      nyPin /= nLen;
      nzPin /= nLen;

      centerSnagIdx = Math.max(
        2,
        Math.min(
          this.spineNodeCount - 2,
          Math.round(this.smoothParamU * (this.spineNodeCount - 1)),
        ),
      );
      const tightness = Math.max(0, Math.min(1, snagPin.tangleTightness ?? 0.65));
      wrapSpread = Math.max(1, Math.min(3, Math.round(1.5 + tightness * 1.5)));
      knotStrength = Math.min(0.68, snagPin.strength * (0.55 + tightness * 0.35));
    } else {
      this.hasSmoothPin = false;
    }

    const bxPin = ty * nzPin - tz * nyPin;
    const byPin = tz * nxPin - tx * nzPin;
    const bzPin = tx * nyPin - ty * nxPin;

    const hasKiteClearance = Boolean(kiteState.kiteCenterWorld && !this.freeFallMode);
    if (hasKiteClearance && kiteState.kiteCenterWorld) {
      this.tmpCenter.x = kiteState.kiteCenterWorld.x;
      this.tmpCenter.y = kiteState.kiteCenterWorld.y;
      this.tmpCenter.z = kiteState.kiteCenterWorld.z;
      if (kiteState.kiteTopWorld) {
        this.tmpTop.x = kiteState.kiteTopWorld.x;
        this.tmpTop.y = kiteState.kiteTopWorld.y;
        this.tmpTop.z = kiteState.kiteTopWorld.z;
      } else {
        this.tmpTop.x = this.tmpCenter.x;
        this.tmpTop.y = this.tmpCenter.y + 0.55;
        this.tmpTop.z = this.tmpCenter.z;
      }
    }
    const clearanceRadius = kiteState.kiteClearanceRadius ?? cfg.kiteBodyClearanceRadius;

    // 2. Iterações PBD da linha central (estiramento + curvatura suave + colisão pipa/solo)
    const bendRest2 = this.cordSegmentLength * 1.985;
    for (let iter = 0; iter < cfg.constraintIterations; iter++) {
      if (!this.freeFallMode) {
        this.spinePos[0] = anchorX;
        this.spinePos[1] = anchorY;
        this.spinePos[2] = anchorZ;
      }

      if (centerSnagIdx >= 2) {
        const minW = Math.max(2, centerSnagIdx - wrapSpread);
        const maxW = Math.min(this.spineNodeCount - 1, centerSnagIdx + wrapSpread);
        for (let wi = minW; wi <= maxW; wi++) {
          const offsetNodes = wi - centerSnagIdx;
          const distNorm = Math.abs(offsetNodes) / Math.max(1, wrapSpread);
          const localHold = knotStrength * Math.max(0.25, 1.0 - distNorm * 0.65);
          const wrapAngle = offsetNodes * 2.15 + elapsedTime * 0.9;
          const wrapRadius = 0.024 + distNorm * 0.028;
          const axial = offsetNodes * 0.04;
          const targetX =
            this.smoothContact.x +
            tx * axial +
            (nxPin * Math.cos(wrapAngle) + bxPin * Math.sin(wrapAngle)) * wrapRadius;
          const targetY =
            this.smoothContact.y +
            ty * axial +
            (nyPin * Math.cos(wrapAngle) + byPin * Math.sin(wrapAngle)) * wrapRadius;
          const targetZ =
            this.smoothContact.z +
            tz * axial +
            (nzPin * Math.cos(wrapAngle) + bzPin * Math.sin(wrapAngle)) * wrapRadius;

          const pIdx = wi * 3;
          this.spinePos[pIdx] += (targetX - this.spinePos[pIdx]) * localHold;
          this.spinePos[pIdx + 1] += (targetY - this.spinePos[pIdx + 1]) * localHold;
          this.spinePos[pIdx + 2] += (targetZ - this.spinePos[pIdx + 2]) * localHold;
        }
      }

      // Restrição de distância entre nós adjacentes (varredura alternada frente/trás para baixa elasticidade)
      const forward = (iter & 1) === 0;
      const lastSeg = this.spineNodeCount - 2;
      for (let s = 0; s <= lastSeg; s++) {
        const i = forward ? s : lastSeg - s;
        const i0 = i * 3;
        const i1 = (i + 1) * 3;
        const dx = this.spinePos[i1] - this.spinePos[i0];
        const dy = this.spinePos[i1 + 1] - this.spinePos[i0 + 1];
        const dz = this.spinePos[i1 + 2] - this.spinePos[i0 + 2];
        const dist = Math.hypot(dx, dy, dz) || 1e-5;
        const err = ((dist - this.cordSegmentLength) / dist) * cfg.stiffnessCord;
        if (i === 0 && !this.freeFallMode) {
          this.spinePos[i1] -= dx * err;
          this.spinePos[i1 + 1] -= dy * err;
          this.spinePos[i1 + 2] -= dz * err;
        } else {
          const half = err * 0.5;
          this.spinePos[i0] += dx * half;
          this.spinePos[i0 + 1] += dy * half;
          this.spinePos[i0 + 2] += dz * half;
          this.spinePos[i1] -= dx * half;
          this.spinePos[i1 + 1] -= dy * half;
          this.spinePos[i1 + 2] -= dz * half;
        }
      }

      // Restrição suave de curvatura (i-1 .. i+1) para curvas S orgânicas sem colapso sanfonado
      if (cfg.bendStiffnessCord > 0.001) {
        for (let i = 1; i < this.spineNodeCount - 1; i++) {
          const ia = (i - 1) * 3;
          const ib = (i + 1) * 3;
          const dx = this.spinePos[ib] - this.spinePos[ia];
          const dy = this.spinePos[ib + 1] - this.spinePos[ia + 1];
          const dz = this.spinePos[ib + 2] - this.spinePos[ia + 2];
          const dist = Math.hypot(dx, dy, dz) || 1e-5;
          if (dist < bendRest2) {
            const push = ((dist - bendRest2) / dist) * cfg.bendStiffnessCord;
            if (i === 1 && !this.freeFallMode) {
              this.spinePos[ib] -= dx * push;
              this.spinePos[ib + 1] -= dy * push;
              this.spinePos[ib + 2] -= dz * push;
            } else {
              const half = push * 0.5;
              this.spinePos[ia] += dx * half;
              this.spinePos[ia + 1] += dy * half;
              this.spinePos[ia + 2] += dz * half;
              this.spinePos[ib] -= dx * half;
              this.spinePos[ib + 1] -= dy * half;
              this.spinePos[ib + 2] -= dz * half;
            }
          }
        }
      }

      // Colisão suave com cápsula/plano da pipa nos primeiros nós para evitar atravessar a seda
      if (hasKiteClearance && iter >= cfg.constraintIterations - 2) {
        const checkLimit = Math.min(this.spineNodeCount, 12);
        for (let i = 2; i < checkLimit; i++) {
          const idx = i * 3;
          this.pushPointOutOfKiteCapsule(
            this.spinePos,
            idx,
            this.tmpCenter,
            this.tmpTop,
            kiteState.kiteFaceNormal,
            clearanceRadius,
          );
        }
      }

      // Colisão com o terreno na última iteração
      if (iter === cfg.constraintIterations - 1) {
        for (let i = startSpineIdx; i < this.spineNodeCount; i++) {
          const idx = i * 3;
          const gy = groundHeightFn(this.spinePos[idx], this.spinePos[idx + 2]) + 0.035;
          if (this.spinePos[idx + 1] < gy) this.spinePos[idx + 1] = gy;
        }
      }
    }

    // Passe final raiz->ponta evitando estiramento elástico excessivo em puxões bruscos
    if (!this.freeFallMode && centerSnagIdx < 0) {
      const maxSegLen = this.cordSegmentLength * 1.06;
      for (let i = 0; i < this.spineNodeCount - 1; i++) {
        const i0 = i * 3;
        const i1 = (i + 1) * 3;
        const dx = this.spinePos[i1] - this.spinePos[i0];
        const dy = this.spinePos[i1 + 1] - this.spinePos[i0 + 1];
        const dz = this.spinePos[i1 + 2] - this.spinePos[i0 + 2];
        const dist = Math.hypot(dx, dy, dz) || 1e-5;
        if (dist > maxSegLen) {
          const scale = maxSegLen / dist;
          this.spinePos[i1] = this.spinePos[i0] + dx * scale;
          this.spinePos[i1 + 1] = this.spinePos[i0 + 1] + dy * scale;
          this.spinePos[i1 + 2] = this.spinePos[i0 + 2] + dz * scale;
          const gy = groundHeightFn(this.spinePos[i1], this.spinePos[i1 + 2]) + 0.035;
          if (this.spinePos[i1 + 1] < gy) this.spinePos[i1 + 1] = gy;
        }
      }
    }

    // 3. Simulação física Verlet independente para cada fitinha (4..8 nós)
    for (let r = 0; r < this.ribbons.length; r++) {
      const rb = this.ribbons[r];
      const p0 = rb.anchorNode0 * 3;
      const p1 = rb.anchorNode1 * 3;
      const a = rb.anchorAlpha;

      const ax = this.spinePos[p0] + (this.spinePos[p1] - this.spinePos[p0]) * a;
      const ay = this.spinePos[p0 + 1] + (this.spinePos[p1 + 1] - this.spinePos[p0 + 1]) * a;
      const az = this.spinePos[p0 + 2] + (this.spinePos[p1 + 2] - this.spinePos[p0 + 2]) * a;

      rb.pos[0] = ax;
      rb.pos[1] = ay;
      rb.pos[2] = az;
      rb.prev[0] = ax;
      rb.prev[1] = ay;
      rb.prev[2] = az;

      // Direção radial de saída na corda (alternância lateral + torção ao redor da linha)
      const cordTx = this.spinePos[p1] - this.spinePos[p0];
      const cordTy = this.spinePos[p1 + 1] - this.spinePos[p0 + 1];
      const cordTz = this.spinePos[p1 + 2] - this.spinePos[p0 + 2];
      const { nx: outX, ny: outY, nz: outZ } = this.computeRadialOutDir(
        cordTx,
        cordTy,
        cordTz,
        rb.radialAngle,
      );

      const subLen = rb.length / (this.ribbonNodeCount - 1);
      const distAlongCord = rb.cordU * cfg.tailLength;

      for (let k = 1; k < this.ribbonNodeCount; k++) {
        const kIdx = k * 3;
        const x = rb.pos[kIdx];
        const y = rb.pos[kIdx + 1];
        const z = rb.pos[kIdx + 2];

        let vx = (x - rb.prev[kIdx]) * invDt * damping;
        let vy = (y - rb.prev[kIdx + 1]) * invDt * damping;
        let vz = (z - rb.prev[kIdx + 2]) * invDt * damping;

        const rFloor = groundHeightFn(x, z) + 0.02;
        const onFloor = y <= rFloor + 0.02;
        if (onFloor) {
          vx *= 0.65;
          vz *= 0.65;
          vy = Math.max(0, vy * 0.2);
        }

        // Gravidade individual da tira
        vy += (onFloor ? 0 : cfg.gravity * rb.massScale * 0.92) * dt;

        // Vento local avaliado na posição real desta partícula da fitinha
        this.evaluateLocalWind(
          x,
          y,
          z,
          elapsedTime,
          wind,
          distAlongCord,
          pullWake * 0.9,
          rb.turbulenceOffset + k * 0.45,
          this.tmpWind,
        );

        const relX = this.tmpWind.x - vx;
        const relY = this.tmpWind.y - vy;
        const relZ = this.tmpWind.z - vz;
        const relMag = Math.hypot(relX, relY, relZ);

        // Arrasto aerodinâmico anisotrópico: maior resistência perpendicular ao segmento da fita
        const prevK = (k - 1) * 3;
        const segX = x - rb.pos[prevK];
        const segY = y - rb.pos[prevK + 1];
        const segZ = z - rb.pos[prevK + 2];
        const segD = Math.hypot(segX, segY, segZ) || 1e-5;
        const dirX = segX / segD;
        const dirY = segY / segD;
        const dirZ = segZ / segD;

        const parallelDot = relX * dirX + relY * dirY + relZ * dirZ;
        const perpX = relX - dirX * parallelDot;
        const perpY = relY - dirY * parallelDot;
        const perpZ = relZ - dirZ * parallelDot;

        const baseDrag = cfg.airDragRibbon * rb.dragScale;
        const axialFactor = Math.min(0.68, baseDrag * 0.65 * relMag * dt * (onFloor ? 0.2 : 1.0));
        const normalFactor = Math.min(0.84, baseDrag * 1.25 * relMag * dt * (onFloor ? 0.2 : 1.0));

        vx += dirX * parallelDot * axialFactor + perpX * normalFactor;
        vy += dirY * parallelDot * axialFactor + perpY * normalFactor;
        vz += dirZ * parallelDot * axialFactor + perpZ * normalFactor;

        // Sustentação transversal / vórtice aerodinâmico proporcional ao fluxo de ar relativo
        // (zero em ar calmo -> sem animação falsa; abre e faz as fitinhas tremularem no vento)
        if (!onFloor && relMag > 0.35) {
          const flutterGate = Math.min(1.0, (relMag - 0.35) / 3.0) * Math.min(9.0, relMag * 0.72);
          const vortexPhase =
            x * 2.1 + y * 2.4 + z * 1.9 - elapsedTime * (2.6 + relMag * 0.45) + rb.turbulenceOffset;
          const sideSign = (r & 1) === 0 ? 1 : -1;
          const lateralFlutter = Math.sin(vortexPhase) * 0.95 + sideSign * 0.55;
          const liftScale = flutterGate * dt * 1.15;
          vx += outX * lateralFlutter * liftScale;
          vy += (outY * lateralFlutter * 0.65 + Math.cos(vortexPhase * 1.17) * 0.45) * liftScale;
          vz += outZ * lateralFlutter * liftScale;
        }

        // Leve abertura lateral no nó 1 para separar claramente cada fitinha da linha branca
        if (k === 1 && !onFloor) {
          const flowGate = Math.min(1.0, relMag / 3.5 + 0.18);
          const splay = 1.45 * flowGate;
          vx += outX * splay * dt;
          vy += outY * splay * dt;
          vz += outZ * splay * dt;
        }

        const sp = Math.hypot(vx, vy, vz);
        if (sp > maxSpeed) {
          const sc = maxSpeed / sp;
          vx *= sc;
          vy *= sc;
          vz *= sc;
        }

        rb.prev[kIdx] = x;
        rb.prev[kIdx + 1] = y;
        rb.prev[kIdx + 2] = z;

        let nx = x + clampFinite(vx * dt, -maxStep, maxStep, 0);
        let ny = y + clampFinite(vy * dt, -maxStep, maxStep, 0);
        let nz = z + clampFinite(vz * dt, -maxStep, maxStep, 0);
        const nf = groundHeightFn(nx, nz) + 0.02;
        if (ny < nf) ny = nf;

        rb.pos[kIdx] = nx;
        rb.pos[kIdx + 1] = ny;
        rb.pos[kIdx + 2] = nz;
      }

      // Restrições PBD da fitinha (estiramento + leve firmeza de dobra do papel)
      const rbIterations = Math.max(2, Math.min(4, Math.ceil(cfg.constraintIterations * 0.5)));
      const rbBendRest2 = subLen * 1.92;
      for (let it = 0; it < rbIterations; it++) {
        for (let k = 0; k < this.ribbonNodeCount - 1; k++) {
          const k0 = k * 3;
          const k1 = (k + 1) * 3;
          const dx = rb.pos[k1] - rb.pos[k0];
          const dy = rb.pos[k1 + 1] - rb.pos[k0 + 1];
          const dz = rb.pos[k1 + 2] - rb.pos[k0 + 2];
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const err = ((d - subLen) / d) * cfg.stiffnessRibbon;
          if (k === 0) {
            rb.pos[k1] -= dx * err;
            rb.pos[k1 + 1] -= dy * err;
            rb.pos[k1 + 2] -= dz * err;
          } else {
            const half = err * 0.5;
            rb.pos[k0] += dx * half;
            rb.pos[k0 + 1] += dy * half;
            rb.pos[k0 + 2] += dz * half;
            rb.pos[k1] -= dx * half;
            rb.pos[k1 + 1] -= dy * half;
            rb.pos[k1 + 2] -= dz * half;
          }
        }

        if (rb.bendStiffness > 0.001) {
          for (let k = 1; k < this.ribbonNodeCount - 1; k++) {
            const ka = (k - 1) * 3;
            const kb = (k + 1) * 3;
            const dx = rb.pos[kb] - rb.pos[ka];
            const dy = rb.pos[kb + 1] - rb.pos[ka + 1];
            const dz = rb.pos[kb + 2] - rb.pos[ka + 2];
            const d = Math.hypot(dx, dy, dz) || 1e-5;
            if (d < rbBendRest2) {
              const push = ((d - rbBendRest2) / d) * rb.bendStiffness;
              if (k === 1) {
                rb.pos[kb] -= dx * push;
                rb.pos[kb + 1] -= dy * push;
                rb.pos[kb + 2] -= dz * push;
              } else {
                const half = push * 0.5;
                rb.pos[ka] += dx * half;
                rb.pos[ka + 1] += dy * half;
                rb.pos[ka + 2] += dz * half;
                rb.pos[kb] -= dx * half;
                rb.pos[kb + 1] -= dy * half;
                rb.pos[kb + 2] -= dz * half;
              }
            }
          }
        }
      }

      // Anticolisão com a pipa apenas para fitinhas muito próximas do bico (antes do clamp final de comprimento)
      if (hasKiteClearance && rb.cordU < 0.25) {
        for (let k = 1; k < this.ribbonNodeCount; k++) {
          this.pushPointOutOfKiteCapsule(
            rb.pos,
            k * 3,
            this.tmpCenter,
            this.tmpTop,
            kiteState.kiteFaceNormal,
            clearanceRadius,
          );
        }
      }

      // Garante que nenhuma fitinha estique além de 1.06x em puxões bruscos ou deflexão de cápsula
      const maxRbSeg = subLen * 1.06;
      for (let k = 0; k < this.ribbonNodeCount - 1; k++) {
        const k0 = k * 3;
        const k1 = (k + 1) * 3;
        const dx = rb.pos[k1] - rb.pos[k0];
        const dy = rb.pos[k1 + 1] - rb.pos[k0 + 1];
        const dz = rb.pos[k1 + 2] - rb.pos[k0 + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-5;
        if (d > maxRbSeg) {
          const sc = maxRbSeg / d;
          rb.pos[k1] = rb.pos[k0] + dx * sc;
          rb.pos[k1 + 1] = rb.pos[k0 + 1] + dy * sc;
          rb.pos[k1 + 2] = rb.pos[k0 + 2] + dz * sc;
        }
      }
    }

    // 4. Separação suave entre fitinhas vizinhas (O(N) local sem N^2 caro) para não empilharem
    const sepDist = cfg.neighborSeparationDist;
    const sepStrength = cfg.neighborSeparationStrength;
    if (sepDist > 0.002 && sepStrength > 0.002 && this.ribbons.length > 1) {
      const midIdx = Math.floor(this.ribbonNodeCount * 0.55) * 3;
      const tipIdx = (this.ribbonNodeCount - 1) * 3;
      for (let r = 0; r < this.ribbons.length - 1; r++) {
        const a = this.ribbons[r];
        const b = this.ribbons[r + 1];
        this.applyNeighborSoftSeparation(a.pos, b.pos, midIdx, sepDist, sepStrength * 0.7);
        this.applyNeighborSoftSeparation(a.pos, b.pos, tipIdx, sepDist * 1.15, sepStrength);
      }
    }

    return this.freeFallMode ? this.computeMaxHeightAboveGround(groundHeightFn) : 0;
  }

  private applyNeighborSoftSeparation(
    posA: Float32Array,
    posB: Float32Array,
    idx: number,
    minDist: number,
    strength: number,
  ): void {
    const dx = posB[idx] - posA[idx];
    const dy = posB[idx + 1] - posA[idx + 1];
    const dz = posB[idx + 2] - posA[idx + 2];
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= minDist * minDist || distSq < 1e-10) return;
    const dist = Math.sqrt(distSq);
    const push = ((minDist - dist) / dist) * 0.5 * strength;
    posA[idx] -= dx * push;
    posA[idx + 1] -= dy * push;
    posA[idx + 2] -= dz * push;
    posB[idx] += dx * push;
    posB[idx + 1] += dy * push;
    posB[idx + 2] += dz * push;
  }

  private pushPointOutOfKiteCapsule(
    arr: Float32Array,
    idx: number,
    center: Vec3Like,
    top: Vec3Like,
    faceNormal: Vec3Like | undefined,
    radius: number,
  ): void {
    const px = arr[idx];
    const py = arr[idx + 1];
    const pz = arr[idx + 2];

    // Segmento central da armação da pipa (center -> top)
    const abX = top.x - center.x;
    const abY = top.y - center.y;
    const abZ = top.z - center.z;
    const abLenSq = abX * abX + abY * abY + abZ * abZ;
    let t = 0;
    if (abLenSq > 1e-5) {
      t = ((px - center.x) * abX + (py - center.y) * abY + (pz - center.z) * abZ) / abLenSq;
      t = t < 0.15 ? 0.15 : t > 1 ? 1 : t;
    }
    const cx = center.x + abX * t;
    const cy = center.y + abY * t;
    const cz = center.z + abZ * t;

    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= radius * radius) return;

    const dist = Math.sqrt(distSq) || 1e-4;
    if (faceNormal) {
      const fnLen = Math.hypot(faceNormal.x, faceNormal.y, faceNormal.z) || 1;
      const fnx = faceNormal.x / fnLen;
      const fny = faceNormal.y / fnLen;
      const fnz = faceNormal.z / fnLen;
      const side = dx * fnx + dy * fny + dz * fnz;
      // Empurra para trás da face (-faceNormal) para não atravessar a seda pela frente
      if (side > -0.18) {
        const pushBack = side + 0.22;
        arr[idx] -= fnx * pushBack * 0.65;
        arr[idx + 1] -= fny * pushBack * 0.65;
        arr[idx + 2] -= fnz * pushBack * 0.65;
      }
    }

    const radialPush = (radius - dist) / dist;
    arr[idx] += dx * radialPush * 0.55;
    arr[idx + 1] += dy * radialPush * 0.55;
    arr[idx + 2] += dz * radialPush * 0.55;
  }
}
