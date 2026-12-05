import * as THREE from 'three';
import {
  resolveTailConfig,
  TAIL_COLOR_PALETTES,
  TAIL_DEFAULT_CONFIG,
  type TailColorPalettePreset,
  type TailConfig,
  type TailConfigOptions,
  type TailLodDistances,
  type TailQualityTier,
} from './tailConfig';
import {
  TailPhysics,
  type RibbonParticleChain,
  type TailKiteState,
  type TailSnagPin,
  type TailSplitResult,
  type Vec3Like,
} from './TailPhysics';
import { TailRenderer } from './TailRenderer';

export {
  resolveTailConfig,
  TAIL_COLOR_PALETTES,
  TAIL_DEFAULT_CONFIG,
  TailPhysics,
  TailRenderer,
  type RibbonParticleChain,
  type TailColorPalettePreset,
  type TailConfig,
  type TailConfigOptions,
  type TailKiteState,
  type TailLodDistances,
  type TailQualityTier,
  type TailSnagPin,
  type TailSplitResult,
  type Vec3Like,
};

export interface TailWindInput {
  windX: number;
  windY: number;
  windZ: number;
}

export interface TailInstance {
  config: TailConfig;
  physics: TailPhysics;
  renderer: TailRenderer;
  group: THREE.Group;
}

/**
 * Cria uma instância modular completa da rabiola (configuração + física Verlet/PBD + renderizador 3D).
 */
export function createTail(options: TailConfigOptions = {}): TailInstance {
  const config = resolveTailConfig(options);
  const physics = new TailPhysics(config);
  const renderer = new TailRenderer(config);
  return {
    config,
    physics,
    renderer,
    group: renderer.group,
  };
}

/**
 * Atualiza a simulação física da rabiola (usando estado de voo e vento já calculados da pipa)
 * e sincroniza a geometria 3D com LOD por distância.
 */
export function updateTail(
  tail: TailInstance,
  dt: number,
  kiteState: TailKiteState,
  wind: Vec3Like | TailWindInput,
  groundHeightFn: (x: number, z: number) => number = () => 0,
  snagPin?: TailSnagPin | null,
  cameraPos?: Vec3Like | null,
): number {
  const windVec: Vec3Like =
    'x' in wind
      ? wind
      : {
          x: wind.windX,
          y: wind.windY,
          z: wind.windZ,
        };
  const clearance = tail.physics.step(dt, kiteState, windVec, groundHeightFn, snagPin);
  tail.renderer.sync(tail.physics, cameraPos);
  return clearance;
}

/**
 * Libera todas as geometrias, materiais e texturas procedurais da rabiola.
 */
export function disposeTail(tail: TailInstance): void {
  tail.renderer.dispose();
}

export interface RabiolaWindState {
  windX: number;
  windY: number;
  windZ: number;
  kiteVx: number;
  kiteVy: number;
  kiteVz: number;
  desbiquePulse: number;
  isPulling: boolean;
  desbiqueActive?: boolean;
  kiteBicoAngVel?: number;
  tension?: number;
  kiteCenterWorld?: { x: number; y: number; z: number };
  kiteTopWorld?: { x: number; y: number; z: number };
  kiteFaceNormal?: { x: number; y: number; z: number };
  kiteClearanceRadius?: number;
  cameraPos?: { x: number; y: number; z: number };
}

export interface RabiolaConfig extends TailConfigOptions {
  spineNodeCount?: number;
  segmentLength?: number;
}

export type RabiolaSnagPin = TailSnagPin;

/**
 * Adaptador de integração do jogo para a nova rabiola modular (`TailPhysics` + `TailRenderer`).
 * Mantém a interface usada por `ThreeEngine`, `kiteBots`, `kiteHunters` e pelos módulos de picotada/aparo,
 * eliminando integralmente a implementação antiga.
 */
export class KiteRabiola {
  public readonly tail: TailInstance;
  public readonly group: THREE.Group;
  private baseOptions: TailConfigOptions;

  constructor(config: RabiolaConfig = {}) {
    const resolvedOpts: TailConfigOptions = { ...config };
    if (
      typeof config.totalLengthMeters !== 'number' &&
      typeof config.tailLength !== 'number' &&
      typeof config.spineNodeCount === 'number' &&
      typeof config.segmentLength === 'number'
    ) {
      resolvedOpts.tailLength = Math.max(0.8, (config.spineNodeCount - 1) * config.segmentLength);
      resolvedOpts.cordSegments = Math.max(6, config.spineNodeCount - 1);
    }
    this.baseOptions = resolvedOpts;
    this.tail = createTail(resolvedOpts);
    this.group = this.tail.group;
  }

  public get spineCount(): number {
    return this.tail.physics.spineNodeCount;
  }

  public get segLen(): number {
    return this.tail.physics.cordSegmentLength;
  }

  public get ribbonCount(): number {
    return this.tail.physics.ribbonCount;
  }

  public get ribbons(): RibbonParticleChain[] {
    return this.tail.physics.ribbons;
  }

  public get ribbonGeo(): THREE.BufferGeometry | null {
    return this.tail.renderer.ribbonGeo;
  }

  public getTotalLengthMeters(): number {
    return this.tail.physics.getTotalLengthMeters();
  }

  public setTotalLengthMeters(meters: number): void {
    const clamped = Math.max(0.8, Math.min(25, meters));
    if (Math.abs(this.getTotalLengthMeters() - clamped) < 0.01) return;
    const nextConfig = resolveTailConfig({
      ...this.baseOptions,
      totalLengthMeters: clamped,
      tailLength: clamped,
      cordSegments: undefined,
      ribbonCount: undefined,
    });
    this.baseOptions = {
      ...this.baseOptions,
      totalLengthMeters: clamped,
    };
    this.tail.config = nextConfig;
    this.tail.physics.allocateFromConfig(nextConfig);
    this.tail.renderer.rebuildBuffers(nextConfig);
  }

  public isInitialized(): boolean {
    return this.tail.physics.isInitialized();
  }

  public getSpineCount(): number {
    return this.tail.physics.spineNodeCount;
  }

  public getSpinePositions(): Float32Array {
    return this.tail.physics.spinePos;
  }

  public copyStateFrom(source: KiteRabiola): void {
    if (!source.isInitialized()) return;
    this.tail.physics.copyStateFrom(source.tail.physics);
    this.tail.renderer.sync(this.tail.physics);
  }

  public resetAt(anchorWorld: THREE.Vector3, initialDir: THREE.Vector3): void {
    this.tail.physics.setFreeFallMode(false);
    this.tail.physics.resetAt(anchorWorld, initialDir);
    this.tail.renderer.sync(this.tail.physics);
  }

  public resetFromWorldSlice(slicePositions: Float32Array, nodeCount: number): void {
    this.tail.physics.setFreeFallMode(true);
    this.tail.physics.resetFromWorldSlice(slicePositions, nodeCount);
    this.tail.renderer.sync(this.tail.physics);
  }

  public splitAtParam(paramU: number): TailSplitResult | null {
    const result = this.tail.physics.splitAtParam(paramU, (keptMeters) =>
      resolveTailConfig({
        ...this.baseOptions,
        totalLengthMeters: keptMeters,
        tailLength: keptMeters,
        cordSegments: undefined,
        ribbonCount: undefined,
      }),
    );
    if (!result) return null;
    this.baseOptions = {
      ...this.baseOptions,
      totalLengthMeters: result.keptMeters,
    };
    this.tail.config = this.tail.physics.config;
    this.tail.renderer.rebuildBuffers(this.tail.config);
    this.tail.renderer.sync(this.tail.physics);
    return result;
  }

  public update(
    anchorWorld: THREE.Vector3,
    wind: RabiolaWindState,
    elapsedTime: number,
    rawDt: number,
    groundHeightFn: (x: number, z: number) => number,
    snagPin?: RabiolaSnagPin | null,
  ): void {
    this.tail.physics.setFreeFallMode(false);
    updateTail(
      this.tail,
      rawDt,
      {
        tailAnchorWorld: anchorWorld,
        kiteVelocity: { x: wind.kiteVx, y: wind.kiteVy, z: wind.kiteVz },
        kiteCenterWorld: wind.kiteCenterWorld,
        kiteTopWorld: wind.kiteTopWorld,
        kiteFaceNormal: wind.kiteFaceNormal,
        kiteClearanceRadius: wind.kiteClearanceRadius,
        kiteBicoAngVel: wind.kiteBicoAngVel,
        tension: wind.tension,
        isPulling: wind.isPulling,
        desbiqueActive: wind.desbiqueActive,
        desbiquePulse: wind.desbiquePulse,
        elapsedTime,
      },
      { x: wind.windX, y: wind.windY, z: wind.windZ },
      groundHeightFn,
      snagPin,
      wind.cameraPos,
    );
  }

  public updateFreeFall(
    wind: { x: number; y: number; z: number },
    elapsedTime: number,
    rawDt: number,
    groundHeightFn: (x: number, z: number) => number,
    cameraPos?: Vec3Like | null,
  ): boolean {
    this.tail.physics.setFreeFallMode(true);
    const maxHeightAboveGround = updateTail(
      this.tail,
      rawDt,
      {
        tailAnchorWorld: {
          x: this.tail.physics.spinePos[0] ?? 0,
          y: this.tail.physics.spinePos[1] ?? 0,
          z: this.tail.physics.spinePos[2] ?? 0,
        },
        kiteVelocity: { x: 0, y: 0, z: 0 },
        elapsedTime,
      },
      wind,
      groundHeightFn,
      null,
      cameraPos,
    );
    return maxHeightAboveGround < 0.35;
  }

  public setVisible(visible: boolean): void {
    this.tail.renderer.setVisible(visible);
  }

  public dispose(): void {
    disposeTail(this.tail);
  }
}

export class DetachedRabiolaEntity {
  public readonly rabiola: KiteRabiola;
  public ageAfterLanding = 0;
  public hasLanded = false;

  constructor(
    severedMeters: number,
    severedSpineSlice: Float32Array,
    severedNodeCount: number,
    randomSeed = 4099,
  ) {
    this.rabiola = new KiteRabiola({
      totalLengthMeters: severedMeters,
      randomSeed,
    });
    this.rabiola.resetFromWorldSlice(severedSpineSlice, severedNodeCount);
  }

  public update(
    wind: { x: number; y: number; z: number },
    elapsedTime: number,
    dt: number,
    groundHeightFn: (x: number, z: number) => number,
    cameraPos?: Vec3Like | null,
  ): void {
    const landed = this.rabiola.updateFreeFall(wind, elapsedTime, dt, groundHeightFn, cameraPos);
    if (landed) {
      this.hasLanded = true;
      this.ageAfterLanding += dt;
    }
  }

  public dispose(): void {
    this.rabiola.dispose();
  }
}
