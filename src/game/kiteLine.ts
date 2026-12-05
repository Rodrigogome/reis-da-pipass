import * as THREE from 'three';
import type { BoxCollider, CylinderCollider, PlayerState } from './types';
import type { ColliderQueryFn } from './worldLayout';

export interface ReelAnchorInfo {
  exitPosition: { x: number; y: number; z: number };
  forwardDir: { x: number; y: number; z: number };
  connectedToKite: boolean;
  isRetracting: boolean;
  isWinding: boolean;
  windingDirection: -1 | 0 | 1; // +1 = recolhendo, -1 = soltando, 0 = parado
  windingSpeed: number; // rad/s ready for future 3D carretilha spool rotation
  windingPhase: number; // accumulated spool angle (rad)
  tension: number; // 0..1
  remainingLength: number;
}

export interface LineCruzoPin {
  paramU: number; // 0..1 along flying span (hand -> kite)
  contactPoint: { x: number; y: number; z: number };
  hookNormal: { x: number; y: number; z: number };
  hookOffset: number; // meters of hook wrap around opposing line
  strength: number; // 0..1 coupling strength
  softBend?: boolean; // true for smooth organic aparo/rabiola curve (no sharp V-kink)
}

export interface KiteLineStepParams {
  reelExit: { x: number; y: number; z: number };
  guidePoints?: Array<{ x: number; y: number; z: number }>; // e.g. [spoolWorld, cupLipWorld] before rightHand reelExit
  kiteAttach: { x: number; y: number; z: number };
  connectedToKite: boolean;
  lineLength: number; // active nominal line length (m)
  tension: number; // 0..1
  desbiqueActive: boolean;
  desbiqueSlack: number; // meters of slack during desbique
  desbiquePulse: number; // 0..1
  isPulling: boolean;
  letOutSlack: number; // extra slack when player pays out line (m)
  reelVelocity: number; // + = reeling in (m/s), - = letting out (m/s)
  windX: number;
  windY: number;
  windZ: number;
  kiteVx: number;
  kiteVy: number;
  kiteVz: number;
  elapsedTime: number;
  dt: number;
  groundHeightFn: (x: number, z: number) => number;
  boxColliders?: BoxCollider[];
  cylinderColliders?: CylinderCollider[];
  colliderQuery?: ColliderQueryFn;
  cruzoPin?: LineCruzoPin | null;
  slowRetract?: boolean;
  retractSpeedMax?: number;
}

export interface PowerWireSpan {
  ax: number;
  ay: number;
  az: number;
  mx: number;
  my: number;
  mz: number;
  bx: number;
  by: number;
  bz: number;
}

/**
 * Returns the player's carretilha / reel exit point in world space.
 * Structured so future 3D hands + carretilha models can override or attach directly here.
 */
export function getPlayerReelExitPosition(
  player: Pick<PlayerState, 'x' | 'y' | 'z' | 'yaw'>,
  customWorldOrigin?: { x: number; y: number; z: number } | null,
): { x: number; y: number; z: number } {
  if (customWorldOrigin) {
    return {
      x: customWorldOrigin.x,
      y: customWorldOrigin.y,
      z: customWorldOrigin.z,
    };
  }
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  return {
    x: player.x - sinY * 0.45 + cosY * 0.28,
    y: player.y + 1.32,
    z: player.z - cosY * 0.45 - sinY * 0.28,
  };
}

/**
 * Computes the kite-local bridle knot position from the kite's top & bottom bridle anchors.
 * Ensures the physical line meets the cabresto cleanly even when frame proportions are customized.
 */
export function computeLocalBridleKnot(
  bridleTop: THREE.Vector3,
  bridleBottom: THREE.Vector3,
  kiteScale: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(bridleTop).lerp(bridleBottom, 0.42);
  out.z += 0.21 * kiteScale;
  return out;
}

/**
 * Checks if a world-space point (the kite or bridle) touches an overhead street power wire.
 */
export function checkKitePowerWireContact(
  px: number,
  py: number,
  pz: number,
  wires: readonly PowerWireSpan[],
  hitRadius = 0.52,
): boolean {
  const rSq = hitRadius * hitRadius;
  for (let i = 0; i < wires.length; i++) {
    const w = wires[i];
    // Quick AABB precheck
    const minX = Math.min(w.ax, w.mx, w.bx) - hitRadius;
    const maxX = Math.max(w.ax, w.mx, w.bx) + hitRadius;
    if (px < minX || px > maxX) continue;
    const minZ = Math.min(w.az, w.mz, w.bz) - hitRadius;
    const maxZ = Math.max(w.az, w.mz, w.bz) + hitRadius;
    if (pz < minZ || pz > maxZ) continue;
    const minY = Math.min(w.ay, w.my, w.by) - hitRadius;
    const maxY = Math.max(w.ay, w.my, w.by) + hitRadius;
    if (py < minY || py > maxY) continue;

    // Sample 2 segments of the catenary wire (A -> M, M -> B)
    if (
      distSqPointToSegment(px, py, pz, w.ax, w.ay, w.az, w.mx, w.my, w.mz) <= rSq ||
      distSqPointToSegment(px, py, pz, w.mx, w.my, w.mz, w.bx, w.by, w.bz) <= rSq
    ) {
      return true;
    }
  }
  return false;
}

function distSqPointToSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq),
  );
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Pure Verlet-based continuous physical kite line simulation.
 * Handles variable tension, catenary curvature, desbique slack, wind oscillation,
 * obstacle/ground clearance, and progressive retraction when the kite is lost.
 */
export class KiteLineSimulation {
  public readonly nodeCount: number;
  public readonly positions: Float32Array;
  private readonly prevPositions: Float32Array;

  public initialized = false;
  public connectedToKite = true;
  public currentArcLength = 15.5;
  public effectiveSag = 0.25;
  public stretchRatio = 1.0;

  // Lost-kite progressive retraction state
  public isRetracting = false;
  public retractCompleted = false;
  public retractInitialLength = 0;
  public retractRemainingLength = 0;
  public retractProgress = 0; // 0 = just detached, 1 = fully reeled in
  private retractElapsed = 0;
  public visible = true;
  public opacity = 0.96;

  // Carretilha / spool integration telemetry
  public windingSpeed = 0;
  public windingPhase = 0;
  public windingDirection: -1 | 0 | 1 = 0;
  private lastDirectDist = 0;

  constructor(nodeCount = 29) {
    this.nodeCount = Math.max(6, nodeCount);
    this.positions = new Float32Array(this.nodeCount * 3);
    this.prevPositions = new Float32Array(this.nodeCount * 3);
  }

  public resetConnected(
    reelExit: { x: number; y: number; z: number },
    kiteAttach: { x: number; y: number; z: number },
    initialSag = 0.24,
    guidePoints: Array<{ x: number; y: number; z: number }> = [],
  ): void {
    this.connectedToKite = true;
    this.isRetracting = false;
    this.retractCompleted = false;
    this.retractProgress = 0;
    this.retractInitialLength = 0;
    this.retractRemainingLength = 0;
    this.visible = true;
    this.opacity = 0.96;
    this.windingSpeed = 0;
    this.windingDirection = 0;

    const leadCount = Math.min(guidePoints.length, this.nodeCount - 4);
    for (let g = 0; g < leadCount; g++) {
      const gp = guidePoints[g];
      const idx = g * 3;
      this.positions[idx] = gp.x;
      this.positions[idx + 1] = gp.y;
      this.positions[idx + 2] = gp.z;
      this.prevPositions[idx] = gp.x;
      this.prevPositions[idx + 1] = gp.y;
      this.prevPositions[idx + 2] = gp.z;
    }

    const dx = kiteAttach.x - reelExit.x;
    const dy = kiteAttach.y - reelExit.y;
    const dz = kiteAttach.z - reelExit.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    this.lastDirectDist = dist;
    this.currentArcLength = dist + initialSag * 0.5;
    this.effectiveSag = initialSag;

    const freeCount = this.nodeCount - leadCount;
    for (let i = 0; i < freeCount; i++) {
      const u = i / (freeCount - 1);
      const drop = 4 * u * (1 - u) * initialSag;
      const x = reelExit.x + dx * u;
      const y = reelExit.y + dy * u - drop;
      const z = reelExit.z + dz * u;
      const idx = (leadCount + i) * 3;
      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;
    }
    this.initialized = true;
  }

  /**
   * Seamlessly initializes the connected player line directly along an existing
   * CutTrailingLineSim (node 0 = kite bridle knot -> node N-1 = severed tip)
   * without snapping or jumping on grab.
   */
  public resetFromTrailingLine(
    reelExit: { x: number; y: number; z: number },
    kiteAttach: { x: number; y: number; z: number },
    trailingPos: Float32Array,
    trailingNodeCount: number,
    guidePoints: Array<{ x: number; y: number; z: number }> = [],
  ): void {
    this.connectedToKite = true;
    this.isRetracting = false;
    this.retractCompleted = false;
    this.retractProgress = 0;
    this.retractInitialLength = 0;
    this.retractRemainingLength = 0;
    this.visible = true;
    this.opacity = 0.96;
    this.windingSpeed = 0;
    this.windingDirection = 0;

    const leadCount = Math.min(guidePoints.length, this.nodeCount - 4);
    for (let g = 0; g < leadCount; g++) {
      const gp = guidePoints[g];
      const idx = g * 3;
      this.positions[idx] = gp.x;
      this.positions[idx + 1] = gp.y;
      this.positions[idx + 2] = gp.z;
      this.prevPositions[idx] = gp.x;
      this.prevPositions[idx + 1] = gp.y;
      this.prevPositions[idx + 2] = gp.z;
    }

    const dx = kiteAttach.x - reelExit.x;
    const dy = kiteAttach.y - reelExit.y;
    const dz = kiteAttach.z - reelExit.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    this.lastDirectDist = dist;
    this.currentArcLength = dist + 0.12;
    this.effectiveSag = 0.12;

    const freeCount = this.nodeCount - leadCount;
    const tSpan = Math.max(1, trailingNodeCount - 1);
    for (let i = 0; i < freeCount; i++) {
      const u = i / (freeCount - 1); // 0 = hand reelExit, 1 = kite bridle knot
      // trailingPos runs 0 (kite) -> tSpan (tip), so map (1 - u) * tSpan
      const fIdx = (1 - u) * tSpan;
      const i0 = Math.max(0, Math.min(trailingNodeCount - 2, Math.floor(fIdx)));
      const i1 = Math.min(trailingNodeCount - 1, i0 + 1);
      const alpha = Math.max(0, Math.min(1, fIdx - i0));
      const p0 = i0 * 3;
      const p1 = i1 * 3;
      const sx = trailingPos[p0] + (trailingPos[p1] - trailingPos[p0]) * alpha;
      const sy = trailingPos[p0 + 1] + (trailingPos[p1 + 1] - trailingPos[p0 + 1]) * alpha;
      const sz = trailingPos[p0 + 2] + (trailingPos[p1 + 2] - trailingPos[p0 + 2]) * alpha;

      // Smoothly anchor hand end (u < 0.28) to reelExit while preserving mid-air curve
      const handBlend = u < 0.28 ? 1 - u / 0.28 : 0;
      const x = i === 0 ? reelExit.x : i === freeCount - 1 ? kiteAttach.x : sx + (reelExit.x - sx) * handBlend;
      const y = i === 0 ? reelExit.y : i === freeCount - 1 ? kiteAttach.y : sy + (reelExit.y - sy) * handBlend;
      const z = i === 0 ? reelExit.z : i === freeCount - 1 ? kiteAttach.z : sz + (reelExit.z - sz) * handBlend;
      const idx = (leadCount + i) * 3;
      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;
    }
    this.initialized = true;
  }

  /**
   * Begins progressive retraction of the remaining line when the kite is lost/severed.
   * When cutParamU is provided (0 = hand, 1 = kite), resamples the retracting span
   * strictly to [0 .. cutParamU] so only the hand-side stub reels back.
   */
  public beginRetract(
    remainingLineLength?: number,
    cutParamU?: number,
    startNode = 0,
  ): void {
    if (this.isRetracting) return;
    if (
      cutParamU !== undefined &&
      this.initialized &&
      this.nodeCount - startNode >= 4
    ) {
      const clampedU = Math.max(0.05, Math.min(0.98, cutParamU));
      const span = this.nodeCount - 1 - startNode;
      const snap = new Float32Array(this.positions);
      for (let i = startNode; i < this.nodeCount; i++) {
        const u = ((i - startNode) / span) * clampedU;
        const fIdx = startNode + u * span;
        const i0 = Math.max(startNode, Math.min(this.nodeCount - 2, Math.floor(fIdx)));
        const i1 = Math.min(this.nodeCount - 1, i0 + 1);
        const alpha = Math.max(0, Math.min(1, fIdx - i0));
        const p0 = i0 * 3;
        const p1 = i1 * 3;
        const x = snap[p0] + (snap[p1] - snap[p0]) * alpha;
        const y = snap[p0 + 1] + (snap[p1 + 1] - snap[p0 + 1]) * alpha;
        const z = snap[p0 + 2] + (snap[p1 + 2] - snap[p0 + 2]) * alpha;
        const idx = i * 3;
        this.positions[idx] = x;
        this.positions[idx + 1] = y;
        this.positions[idx + 2] = z;
        this.prevPositions[idx] = x;
        this.prevPositions[idx + 1] = y;
        this.prevPositions[idx + 2] = z;
      }
    }

    this.connectedToKite = false;
    this.isRetracting = true;
    this.retractCompleted = false;
    const currentCurveLen = this.computeCurrentCurveLength();
    const len = Math.max(
      0.4,
      remainingLineLength !== undefined
        ? cutParamU !== undefined
          ? remainingLineLength
          : Math.max(currentCurveLen * 0.85, remainingLineLength)
        : currentCurveLen,
    );
    this.retractInitialLength = len;
    this.retractRemainingLength = len;
    this.retractProgress = 0;
    this.retractElapsed = 0;
    this.visible = true;
    this.opacity = 0.96;
  }

  public computeCurrentCurveLength(): number {
    if (!this.initialized) return 0;
    let total = 0;
    for (let i = 0; i < this.nodeCount - 1; i++) {
      const i0 = i * 3;
      const i1 = (i + 1) * 3;
      total += Math.hypot(
        this.positions[i1] - this.positions[i0],
        this.positions[i1 + 1] - this.positions[i0 + 1],
        this.positions[i1 + 2] - this.positions[i0 + 2],
      );
    }
    return total;
  }

  public step(params: KiteLineStepParams): void {
    const dt = Math.min(Math.max(params.dt, 0), 0.05);
    if (dt <= 0) return;

    if (!this.initialized) {
      this.resetConnected(params.reelExit, params.kiteAttach, 0.25, params.guidePoints);
      return;
    }

    if (params.connectedToKite && (this.isRetracting || this.retractCompleted)) {
      // Re-attached via launchKite / reset
      this.resetConnected(params.reelExit, params.kiteAttach, 0.25, params.guidePoints);
      return;
    }

    if (!params.connectedToKite) {
      if (this.retractCompleted) {
        this.visible = false;
        this.opacity = 0;
        this.windingSpeed = 0;
        this.windingDirection = 0;
        return;
      }
      if (!this.isRetracting) {
        this.beginRetract(params.lineLength);
      }
    }

    if (this.isRetracting) {
      this.stepRetracting(params, dt);
      return;
    }

    this.stepConnected(params, dt);
  }

  private stepConnected(params: KiteLineStepParams, dt: number): void {
    this.connectedToKite = true;
    this.visible = true;
    this.opacity = 0.96;

    const { reelExit, kiteAttach } = params;
    const dx = kiteAttach.x - reelExit.x;
    const dy = kiteAttach.y - reelExit.y;
    const dz = kiteAttach.z - reelExit.z;
    const directDist = Math.hypot(dx, dy, dz) || 0.001;

    // Detect rapid approach/dive toward player so the line billows naturally
    const radialVel = this.lastDirectDist > 0 ? (directDist - this.lastDirectDist) / dt : 0;
    this.lastDirectDist = directDist;
    const diveSlackBoost = radialVel < -1.2 ? Math.min(1.1, (-radialVel - 1.2) * 0.14) : 0;

    // Target physical arc length responds to tension, desbique slack, let-out slack, and dives
    const tensionNorm = Math.max(0, Math.min(1, params.tension));
    const desbiqueFactor = params.desbiqueActive ? 1.0 : 0.0;
    const tautBonus = params.isPulling ? 0.002 * directDist : 0;

    const targetSlackMeters =
      (1 - tensionNorm) * (0.28 + directDist * 0.022) +
      params.desbiqueSlack * (0.85 + desbiqueFactor * 0.45) +
      params.letOutSlack * 1.15 +
      diveSlackBoost;

    // Controlled visual stretch during high-tension Puxão vs soft slack during Desbique
    this.stretchRatio = params.isPulling
      ? 1.0 + tensionNorm * 0.0045
      : 1.0;

    const rawDesiredArc = Math.max(
      directDist * 1.001,
      Math.min(
        Math.max(directDist + 2.6, params.lineLength + params.desbiqueSlack + 0.8),
        directDist + (params.isPulling ? targetSlackMeters * 0.14 : targetSlackMeters),
      ),
    ) * this.stretchRatio + tautBonus * 0.1;

    // Smoothly blend arc length; tighten rapidly during Puxão without causing buckling
    const arcBlendRate = params.isPulling ? 26.0 : 9.5;
    this.currentArcLength +=
      (rawDesiredArc - this.currentArcLength) * (1 - Math.exp(-arcBlendRate * dt));
    if (params.isPulling && this.currentArcLength > directDist * 1.02) {
      this.currentArcLength = directDist * 1.015;
    }

    this.effectiveSag = Math.max(0.02, this.currentArcLength - directDist);

    // Update spool winding telemetry proportional to real retraction speed (keeps 9.2 m/s inside 4..11.5 rad/s while scaling briskly at faster reel speeds)
    if (Math.abs(params.reelVelocity) > 0.05) {
      this.windingDirection = params.reelVelocity > 0 ? 1 : -1;
      this.windingSpeed =
        this.windingDirection * Math.min(18.5, Math.abs(params.reelVelocity) * 0.92);
      this.windingPhase += this.windingSpeed * dt;
    } else {
      this.windingDirection = 0;
      this.windingSpeed *= Math.exp(-10.0 * dt);
    }

    // Orthonormal sideways vector perpendicular to line chord for wind bow & oscillation
    const ux = dx / directDist;
    const uz = dz / directDist;
    let sideX = -uz;
    let sideZ = ux;
    const sideLen = Math.hypot(sideX, sideZ) || 1;
    sideX /= sideLen;
    sideZ /= sideLen;

    const crossWind = params.windX * sideX + params.windZ * sideZ;
    const kiteSpeed = Math.hypot(params.kiteVx, params.kiteVy, params.kiteVz);
    const motionInfluence = Math.min(1.4, kiteSpeed * 0.08);

    // Smooth catenary + wind equilibrium guide (prevents odd/even node buckling)
    const rawSag = Math.sqrt(
      Math.max(0, (this.currentArcLength * this.currentArcLength - directDist * directDist) * 0.18),
    );
    const maxReasonableSag = params.isPulling
      ? Math.min(2.2, 0.3 + directDist * 0.008)
      : Math.min(8.5, 0.6 + directDist * 0.032);
    const sagAmount = Math.max(0.03, Math.min(maxReasonableSag, rawSag));
    const windBow = crossWind * (params.isPulling ? 0.012 : 0.068 + (1 - tensionNorm) * 0.04);

    // Verlet integration for intermediate nodes
    const damping = params.isPulling ? 0.78 : params.desbiqueActive ? 0.89 : 0.87;
    const gravityScale = params.isPulling
      ? 1.8
      : 6.4 + params.desbiqueSlack * 3.2 + params.letOutSlack * 2.0;
    const windScale = params.isPulling ? 0.14 : 0.52 + (1 - tensionNorm) * 0.3;
    const guideSpring = params.isPulling ? 16.0 : 5.5 + tensionNorm * 4.0;

    const N = this.nodeCount;
    const guides = params.guidePoints ?? [];
    const leadCount = Math.min(guides.length, N - 4);
    const handNode = leadCount;
    const spanCount = N - handNode;

    // Pin lead guide points (spool -> cup lip) before right-hand reelExit
    for (let g = 0; g < leadCount; g++) {
      const gp = guides[g];
      const gIdx = g * 3;
      this.positions[gIdx] = gp.x;
      this.positions[gIdx + 1] = gp.y;
      this.positions[gIdx + 2] = gp.z;
      this.prevPositions[gIdx] = gp.x;
      this.prevPositions[gIdx + 1] = gp.y;
      this.prevPositions[gIdx + 2] = gp.z;
    }

    // Pin hand exit & kite attach endpoints
    const handIdx = handNode * 3;
    this.positions[handIdx] = reelExit.x;
    this.positions[handIdx + 1] = reelExit.y;
    this.positions[handIdx + 2] = reelExit.z;
    this.prevPositions[handIdx] = reelExit.x;
    this.prevPositions[handIdx + 1] = reelExit.y;
    this.prevPositions[handIdx + 2] = reelExit.z;

    const lastIdx = (N - 1) * 3;
    this.positions[lastIdx] = kiteAttach.x;
    this.positions[lastIdx + 1] = kiteAttach.y;
    this.positions[lastIdx + 2] = kiteAttach.z;
    this.prevPositions[lastIdx] = kiteAttach.x;
    this.prevPositions[lastIdx + 1] = kiteAttach.y;
    this.prevPositions[lastIdx + 2] = kiteAttach.z;

    for (let i = handNode + 1; i < N - 1; i++) {
      const u = (i - handNode) / (spanCount - 1);
      const envelope = 4 * u * (1 - u); // 0 at ends, 1 at center
      const idx = i * 3;
      const x = this.positions[idx];
      const y = this.positions[idx + 1];
      const z = this.positions[idx + 2];

      const vx = (x - this.prevPositions[idx]) * damping;
      const vy = (y - this.prevPositions[idx + 1]) * damping;
      const vz = (z - this.prevPositions[idx + 2]) * damping;

      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;

      // Smooth long-wavelength wind oscillation + kite-velocity ripple (no high-freq zig-zag)
      const waveFreq = params.isPulling ? 8.5 : 4.0 + motionInfluence * 1.8;
      const wavePhase = params.elapsedTime * waveFreq - u * 4.2;
      const rippleAmp =
        envelope *
        (params.isPulling
          ? 0.14
          : 0.65 + params.desbiquePulse * 1.15 + motionInfluence * 0.45);

      const waveSide = Math.sin(wavePhase) * rippleAmp;
      const waveVert = Math.cos(wavePhase * 0.8 + 0.6) * rippleAmp * 0.25;

      // Smooth catenary equilibrium target curve
      const eqX = reelExit.x + dx * u + sideX * windBow * envelope;
      const eqY = reelExit.y + dy * u - sagAmount * envelope;
      const eqZ = reelExit.z + dz * u + sideZ * windBow * envelope;

      const ax =
        (params.windX * 0.42 + sideX * crossWind * 0.18) * windScale * envelope +
        sideX * waveSide +
        (eqX - x) * guideSpring -
        params.kiteVx * 0.06 * u * envelope;
      const ay =
        -gravityScale * envelope * 0.35 +
        params.windY * 0.25 * windScale * envelope +
        waveVert +
        (eqY - y) * guideSpring;
      const az =
        (params.windZ * 0.42 + sideZ * crossWind * 0.18) * windScale * envelope +
        sideZ * waveSide +
        (eqZ - z) * guideSpring -
        params.kiteVz * 0.06 * u * envelope;

      this.positions[idx] = x + vx + ax * dt * dt;
      this.positions[idx + 1] = y + vy + ay * dt * dt;
      this.positions[idx + 2] = z + vz + az * dt * dt;
    }

    // Distance constraints + Laplacian bending smoothness + ground/obstacle clearance
    const segLen = Math.max(0.05, this.currentArcLength / (spanCount - 1));
    const solverPasses = params.isPulling ? 8 : 7;
    const bendSmooth = params.isPulling ? 0.38 : 0.26;

    const cruzoPin = params.cruzoPin ?? null;
    const pinNodeF = cruzoPin
      ? handNode + Math.max(0.05, Math.min(0.95, cruzoPin.paramU)) * (spanCount - 1)
      : -1;
    const pinRadiusNodes = 3.2;

    for (let iter = 0; iter < solverPasses; iter++) {
      for (let g = 0; g < leadCount; g++) {
        const gp = guides[g];
        const gIdx = g * 3;
        this.positions[gIdx] = gp.x;
        this.positions[gIdx + 1] = gp.y;
        this.positions[gIdx + 2] = gp.z;
      }
      this.positions[handIdx] = reelExit.x;
      this.positions[handIdx + 1] = reelExit.y;
      this.positions[handIdx + 2] = reelExit.z;
      this.positions[lastIdx] = kiteAttach.x;
      this.positions[lastIdx + 1] = kiteAttach.y;
      this.positions[lastIdx + 2] = kiteAttach.z;

      // Apply physical cruzo crossing contact + hook bend around opponent line
      // (preserve axial spacing along ux/uy/uz so adjacent nodes never bunch up)
      if (cruzoPin && cruzoPin.strength > 0.01 && iter < 4) {
        const lineDirLen = directDist || 1;
        const ltx = dx / lineDirLen;
        const lty = dy / lineDirLen;
        const ltz = dz / lineDirLen;
        for (let i = handNode + 1; i < N - 1; i++) {
          const relNode = i - pinNodeF;
          const dNode = Math.abs(relNode);
          if (dNode <= pinRadiusNodes) {
            const w = Math.max(0, 1 - dNode / pinRadiusNodes);
            const maxPull = cruzoPin.softBend ? 0.34 : 0.62;
            const pullWeight = Math.min(
              maxPull,
              w * cruzoPin.strength * (dNode < 0.8 ? maxPull : maxPull * 0.58),
            );
            const hookMag = cruzoPin.hookOffset * Math.pow(w, 1.35);
            const axial = relNode * segLen * 0.92;
            const targetX = cruzoPin.contactPoint.x + ltx * axial + cruzoPin.hookNormal.x * hookMag;
            const targetY = cruzoPin.contactPoint.y + lty * axial + cruzoPin.hookNormal.y * hookMag;
            const targetZ = cruzoPin.contactPoint.z + ltz * axial + cruzoPin.hookNormal.z * hookMag;
            const idx = i * 3;
            this.positions[idx] += (targetX - this.positions[idx]) * pullWeight;
            this.positions[idx + 1] += (targetY - this.positions[idx + 1]) * pullWeight;
            this.positions[idx + 2] += (targetZ - this.positions[idx + 2]) * pullWeight;
          }
        }
      }

      for (let i = handNode; i < N - 1; i++) {
        const i0 = i * 3;
        const i1 = (i + 1) * 3;
        const sdx = this.positions[i1] - this.positions[i0];
        const sdy = this.positions[i1 + 1] - this.positions[i0 + 1];
        const sdz = this.positions[i1 + 2] - this.positions[i0 + 2];
        const dist = Math.hypot(sdx, sdy, sdz) || 0.0001;
        // Only pull inward when stretched beyond segLen (prevents compression zig-zag!)
        if (dist > segLen) {
          const diff = (dist - segLen) / dist;
          if (i === handNode) {
            this.positions[i1] -= sdx * diff;
            this.positions[i1 + 1] -= sdy * diff;
            this.positions[i1 + 2] -= sdz * diff;
          } else if (i === N - 2) {
            this.positions[i0] += sdx * diff;
            this.positions[i0 + 1] += sdy * diff;
            this.positions[i0 + 2] += sdz * diff;
          } else {
            this.positions[i0] += sdx * diff * 0.5;
            this.positions[i0 + 1] += sdy * diff * 0.5;
            this.positions[i0 + 2] += sdz * diff * 0.5;
            this.positions[i1] -= sdx * diff * 0.5;
            this.positions[i1 + 1] -= sdy * diff * 0.5;
            this.positions[i1 + 2] -= sdz * diff * 0.5;
          }
        }
      }

      // Laplacian bending stiffness pass keeps the cotton line silky smooth without kinks
      // (preserve crisp bend right at the cruzo contact node)
      for (let i = handNode + 1; i < N - 1; i++) {
        const idx = i * 3;
        const prev = (i - 1) * 3;
        const next = (i + 1) * 3;
        const midX = (this.positions[prev] + this.positions[next]) * 0.5;
        const midY = (this.positions[prev + 1] + this.positions[next + 1]) * 0.5;
        const midZ = (this.positions[prev + 2] + this.positions[next + 2]) * 0.5;
        let localSmooth = bendSmooth;
        if (cruzoPin && cruzoPin.strength > 0.01 && !cruzoPin.softBend) {
          const dNode = Math.abs(i - pinNodeF);
          if (dNode < 2.2) {
            localSmooth *= Math.max(0.08, dNode / 2.2);
          }
        }
        this.positions[idx] += (midX - this.positions[idx]) * localSmooth;
        this.positions[idx + 1] += (midY - this.positions[idx + 1]) * localSmooth;
        this.positions[idx + 2] += (midZ - this.positions[idx + 2]) * localSmooth;
      }

      if (iter === solverPasses - 2) {
        this.applyWorldClearance(
          params.groundHeightFn,
          params.boxColliders,
          params.cylinderColliders,
          handNode + 1,
          N - 1,
          params.colliderQuery,
        );
      }
    }

    this.applyWorldClearance(
      params.groundHeightFn,
      params.boxColliders,
      params.cylinderColliders,
      handNode + 1,
      N - 1,
      params.colliderQuery,
    );
  }

  private stepRetracting(params: KiteLineStepParams, dt: number): void {
    this.connectedToKite = false;
    const { reelExit } = params;
    const N = this.nodeCount;
    const guides = params.guidePoints ?? [];
    const leadCount = Math.min(guides.length, N - 4);
    const handNode = leadCount;
    const spanCount = N - handNode;
    const spoolOrigin = leadCount > 0 ? guides[0] : reelExit;

    this.retractElapsed += dt;

    // Progressive winding rate (calm ~2.1-4.0 m/s for slowRetract with gentle initial tension-release ramp)
    let retractSpeed = params.slowRetract
      ? Math.max(2.1, Math.min(4.0, this.retractInitialLength * 0.16))
      : Math.max(7.2, this.retractInitialLength * 0.78);
    if (params.retractSpeedMax !== undefined && params.retractSpeedMax > 0) {
      retractSpeed = Math.min(retractSpeed, params.retractSpeedMax);
    }
    if (params.slowRetract) {
      const ramp = this.retractElapsed < 0.45 ? 0.45 + 0.55 * (this.retractElapsed / 0.45) : 1.0;
      retractSpeed *= ramp;
    }

    this.retractRemainingLength = Math.max(0, this.retractRemainingLength - retractSpeed * dt);
    this.retractProgress =
      this.retractInitialLength > 0
        ? Math.min(1, 1 - this.retractRemainingLength / this.retractInitialLength)
        : 1;

    this.windingDirection = 1;
    this.windingSpeed = params.slowRetract
      ? Math.min(4.8, Math.max(2.2, retractSpeed * 1.05))
      : Math.min(13.5, Math.max(10.4, retractSpeed * 0.88));
    this.windingPhase += this.windingSpeed * dt;

    // Keep line clearly visible on ground until the final ~1.2m / last 8%
    if (this.retractRemainingLength <= 1.2 || this.retractProgress > 0.92) {
      const fadeByProg = this.retractProgress > 0.92 ? (this.retractProgress - 0.92) / 0.08 : 0;
      const fadeByLen = this.retractRemainingLength <= 1.2 ? 1 - this.retractRemainingLength / 1.2 : 0;
      const fadeT = Math.max(fadeByProg, fadeByLen);
      this.opacity = Math.max(0, 0.96 * (1 - fadeT));
    } else {
      this.opacity = 0.96;
    }

    if (this.retractRemainingLength <= 0.08) {
      this.retractRemainingLength = 0;
      this.retractProgress = 1;
      this.isRetracting = false;
      this.retractCompleted = true;
      this.visible = false;
      this.opacity = 0;
      this.windingSpeed = 0;
      this.windingDirection = 0;
      for (let i = 0; i < N; i++) {
        const idx = i * 3;
        this.positions[idx] = spoolOrigin.x;
        this.positions[idx + 1] = spoolOrigin.y;
        this.positions[idx + 2] = spoolOrigin.z;
        this.prevPositions[idx] = spoolOrigin.x;
        this.prevPositions[idx + 1] = spoolOrigin.y;
        this.prevPositions[idx + 2] = spoolOrigin.z;
      }
      return;
    }

    // Pin spool -> cupLip -> hand during sky/ground retraction; in final 0.45m collapse smoothly toward spool
    const finalSpoolPull =
      leadCount > 0 && this.retractRemainingLength < 0.45
        ? 1 - this.retractRemainingLength / 0.45
        : 0;
    const effectiveHand =
      finalSpoolPull > 0 && leadCount > 0
        ? {
            x: reelExit.x + (spoolOrigin.x - reelExit.x) * finalSpoolPull,
            y: reelExit.y + (spoolOrigin.y - reelExit.y) * finalSpoolPull,
            z: reelExit.z + (spoolOrigin.z - reelExit.z) * finalSpoolPull,
          }
        : reelExit;

    for (let g = 0; g < leadCount; g++) {
      const gp = guides[g];
      const gIdx = g * 3;
      this.positions[gIdx] = gp.x;
      this.positions[gIdx + 1] = gp.y;
      this.positions[gIdx + 2] = gp.z;
      this.prevPositions[gIdx] = gp.x;
      this.prevPositions[gIdx + 1] = gp.y;
      this.prevPositions[gIdx + 2] = gp.z;
    }

    const handIdx = handNode * 3;
    this.positions[handIdx] = effectiveHand.x;
    this.positions[handIdx + 1] = effectiveHand.y;
    this.positions[handIdx + 2] = effectiveHand.z;
    this.prevPositions[handIdx] = effectiveHand.x;
    this.prevPositions[handIdx + 1] = effectiveHand.y;
    this.prevPositions[handIdx + 2] = effectiveHand.z;

    const airHorizDamp = Math.exp(-2.4 * dt);
    const airVertDamp = Math.exp(-0.45 * dt);
    const groundDamp = Math.exp(-10.0 * dt);

    for (let i = handNode + 1; i < N; i++) {
      const u = (i - handNode) / (spanCount - 1);
      const idx = i * 3;
      const x = this.positions[idx];
      const y = this.positions[idx + 1];
      const z = this.positions[idx + 2];

      const minNodeGroundY = params.groundHeightFn(x, z) + 0.06;
      const onGround = y <= minNodeGroundY + 0.04;
      const horizDamp = onGround ? groundDamp : airHorizDamp;
      const vertDamp = onGround ? 0.2 : airVertDamp;
      const groundFlutter = onGround ? 0.05 : 1.0;

      const vx = (x - this.prevPositions[idx]) * horizDamp;
      const vy = (y - this.prevPositions[idx + 1]) * vertDamp;
      const vz = (z - this.prevPositions[idx + 2]) * horizDamp;

      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;

      // Real gravity drops the slack broken line cleanly to the ground before & during slow winding
      const sway = Math.sin(params.elapsedTime * 4.2 - u * 3.5) * 0.42 * u * groundFlutter;
      const ax = params.windX * 0.38 * groundFlutter + sway;
      const ay = -11.5 + params.windY * 0.18 * groundFlutter;
      const az = params.windZ * 0.38 * groundFlutter;

      this.positions[idx] = x + vx + ax * dt * dt;
      this.positions[idx + 1] = y + vy + ay * dt * dt;
      this.positions[idx + 2] = z + vz + az * dt * dt;
    }

    const segLen = Math.max(0.005, this.retractRemainingLength / (spanCount - 1));
    for (let iter = 0; iter < 8; iter++) {
      for (let g = 0; g < leadCount; g++) {
        const gp = guides[g];
        const gIdx = g * 3;
        this.positions[gIdx] = gp.x;
        this.positions[gIdx + 1] = gp.y;
        this.positions[gIdx + 2] = gp.z;
      }
      this.positions[handIdx] = effectiveHand.x;
      this.positions[handIdx + 1] = effectiveHand.y;
      this.positions[handIdx + 2] = effectiveHand.z;

      for (let i = handNode; i < N - 1; i++) {
        const i0 = i * 3;
        const i1 = (i + 1) * 3;
        const sdx = this.positions[i1] - this.positions[i0];
        const sdy = this.positions[i1 + 1] - this.positions[i0 + 1];
        const sdz = this.positions[i1 + 2] - this.positions[i0 + 2];
        const dist = Math.hypot(sdx, sdy, sdz) || 0.0001;
        if (dist > segLen) {
          const diff = (dist - segLen) / dist;
          if (i === handNode) {
            this.positions[i1] -= sdx * diff;
            this.positions[i1 + 1] -= sdy * diff;
            this.positions[i1 + 2] -= sdz * diff;
          } else {
            // Pull mostly outer tip along ground toward hand so grounded line reels in smoothly
            this.positions[i0] += sdx * diff * 0.15;
            this.positions[i0 + 1] += sdy * diff * 0.15;
            this.positions[i0 + 2] += sdz * diff * 0.15;
            this.positions[i1] -= sdx * diff * 0.85;
            this.positions[i1 + 1] -= sdy * diff * 0.85;
            this.positions[i1 + 2] -= sdz * diff * 0.85;
          }
        }
      }

      for (let i = handNode + 1; i < N - 1; i++) {
        const idx = i * 3;
        const prev = (i - 1) * 3;
        const next = (i + 1) * 3;
        this.positions[idx] += ((this.positions[prev] + this.positions[next]) * 0.5 - this.positions[idx]) * 0.2;
        this.positions[idx + 1] += ((this.positions[prev + 1] + this.positions[next + 1]) * 0.5 - this.positions[idx + 1]) * 0.2;
        this.positions[idx + 2] += ((this.positions[prev + 2] + this.positions[next + 2]) * 0.5 - this.positions[idx + 2]) * 0.2;
      }
    }

    this.applyWorldClearance(
      params.groundHeightFn,
      params.boxColliders,
      params.cylinderColliders,
      handNode + 1,
      N,
      params.colliderQuery,
    );
    // Prevent vertical ground-bounce on settled nodes
    for (let i = handNode + 1; i < N; i++) {
      const idx = i * 3;
      const minY = params.groundHeightFn(this.positions[idx], this.positions[idx + 2]) + 0.06;
      if (this.positions[idx + 1] <= minY + 0.005) {
        this.prevPositions[idx + 1] = Math.min(this.prevPositions[idx + 1], this.positions[idx + 1]);
      }
    }
  }

  private applyWorldClearance(
    groundHeightFn: (x: number, z: number) => number,
    boxColliders: BoxCollider[] | undefined,
    cylinderColliders: CylinderCollider[] | undefined,
    startIdx: number,
    endExclusive: number,
    colliderQuery?: ColliderQueryFn,
  ): void {
    const margin = 0.06;
    for (let i = startIdx; i < endExclusive; i++) {
      const idx = i * 3;
      let x = this.positions[idx];
      let y = this.positions[idx + 1];
      let z = this.positions[idx + 2];

      const minGroundY = groundHeightFn(x, z) + 0.06;
      if (y < minGroundY) {
        y = minGroundY;
      }

      const localCols = colliderQuery
        ? colliderQuery(x - margin, x + margin, z - margin, z + margin)
        : null;
      const boxes = localCols ? localCols.boxes : boxColliders;
      const cylinders = localCols ? localCols.cylinders : cylinderColliders;

      if (boxes) {
        for (let b = 0; b < boxes.length; b++) {
          const box = boxes[b];
          // Skip player's immediate shop interior walls/counter so walking near doorway stays clean
          if (box.id.endsWith('shop-counter')) continue;
          if (
            x > box.minX - margin &&
            x < box.maxX + margin &&
            z > box.minZ - margin &&
            z < box.maxZ + margin &&
            y > box.minY &&
            y < box.maxY + margin
          ) {
            const dTop = box.maxY + margin - y;
            const dMinX = x - (box.minX - margin);
            const dMaxX = box.maxX + margin - x;
            const dMinZ = z - (box.minZ - margin);
            const dMaxZ = box.maxZ + margin - z;
            const minHoriz = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
            if (dTop <= minHoriz * 1.35 || dTop < 1.2) {
              y = box.maxY + margin;
            } else if (minHoriz === dMinX) {
              x = box.minX - margin;
            } else if (minHoriz === dMaxX) {
              x = box.maxX + margin;
            } else if (minHoriz === dMinZ) {
              z = box.minZ - margin;
            } else {
              z = box.maxZ + margin;
            }
          }
        }
      }

      if (cylinders) {
        for (let c = 0; c < cylinders.length; c++) {
          const cyl = cylinders[c];
          if (y < cyl.minY || y > cyl.maxY + margin) continue;
          const dx = x - cyl.x;
          const dz = z - cyl.z;
          const r = cyl.radius + margin;
          const distSq = dx * dx + dz * dz;
          if (distSq < r * r) {
            const d = Math.sqrt(distSq) || 0.001;
            x = cyl.x + (dx / d) * r;
            z = cyl.z + (dz / d) * r;
          }
        }
      }

      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
    }
  }
}

export interface DelicateThreadMaterialOptions {
  color?: number;
  opacity?: number;
  nearAlpha?: number;
  farAlpha?: number;
  attenRate?: number;
  fogColor?: number;
  fogDensity?: number;
  enableVibration?: boolean;
}

export type DelicateThreadMaterial = THREE.ShaderMaterial & {
  color: THREE.Color;
};

/**
 * Optical sub-pixel hairline thread shader for WebGL gl.LINES.
 * Prevents 1px WebGL lines from looking like thick white plastic cables up close
 * or at long range while adding close-up twisted cotton/cerol fiber texture and
 * taut string micro-vibration under high tension.
 */
export function createDelicateThreadMaterial(
  opts: DelicateThreadMaterialOptions = {},
): DelicateThreadMaterial {
  const opacity = opts.opacity ?? 1.0;
  const enableVib = Boolean(opts.enableVibration);
  const colorObj = new THREE.Color(opts.color ?? 0xf0f4fa);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: colorObj },
      uOpacity: { value: opacity },
      uNearAlpha: { value: opts.nearAlpha ?? 0.25 },
      uFarAlpha: { value: opts.farAlpha ?? 0.19 },
      uAttenRate: { value: opts.attenRate ?? 0.058 },
      uFogColor: { value: new THREE.Color(opts.fogColor ?? 0xaad6fb) },
      uFogDensity: { value: opts.fogDensity ?? 0.00058 },
      uTime: { value: 0 },
      uTension: { value: 0.2 },
      uIsPulling: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uTension;
      uniform float uIsPulling;
      ${enableVib ? 'attribute float aLineU;' : ''}
      varying float vViewDist;
      varying vec3 vThreadWorldPos;
      void main() {
        vec3 pos = position;
        ${
          enableVib
            ? `
        float vibStrength = clamp((uTension - 0.52) * 1.45 + uIsPulling * 0.45, 0.0, 1.0);
        if (vibStrength > 0.01 && aLineU > 0.06) {
          float env = sin(clamp(aLineU, 0.0, 1.0) * 3.14159265) * smoothstep(0.06, 0.18, aLineU);
          float harmonic = sin(uTime * 58.0 + aLineU * 25.13274) * 0.65
                         + cos(uTime * 87.0 - aLineU * 37.699) * 0.35;
          float vibAmp = 0.0042 * vibStrength * env;
          pos.x += harmonic * vibAmp;
          pos.y += cos(uTime * 64.0 + aLineU * 18.85) * vibAmp * 0.6;
        }
        `
            : ''
        }
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vThreadWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vViewDist = length(mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uNearAlpha;
      uniform float uFarAlpha;
      uniform float uAttenRate;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTension;
      varying float vViewDist;
      varying vec3 vThreadWorldPos;
      void main() {
        float distFactor = 1.0 / (1.0 + vViewDist * uAttenRate);
        float baseAlpha = mix(uFarAlpha, uNearAlpha, distFactor);
        float farLod = smoothstep(42.0, 155.0, vViewDist);
        baseAlpha = mix(baseAlpha, max(baseAlpha, uFarAlpha), farLod);
        // Subtle close-range twisted cotton/cerol thread micro-sheen (fades out cleanly at distance)
        float closeMask = smoothstep(14.0, 1.2, vViewDist);
        float twistPhase = sin(vThreadWorldPos.x * 185.0 + vThreadWorldPos.y * 235.0 + vThreadWorldPos.z * 185.0);
        vec3 fiberColor = uColor * (0.94 + 0.10 * twistPhase * closeMask + clamp(uTension, 0.0, 1.0) * 0.04);
        // Subtle cool-silver contrast at distance so thin lines don't vanish into bright sky/clouds
        fiberColor = mix(fiberColor, fiberColor * vec3(0.84, 0.88, 0.94), farLod * 0.48);
        float fogMix = 1.0 - exp(-pow(uFogDensity * vViewDist, 2.0));
        vec3 finalColor = mix(fiberColor, uFogColor, clamp(fogMix * 0.34, 0.0, 0.28));
        float finalAlpha = clamp(baseAlpha * (0.92 + 0.10 * twistPhase * closeMask) * uOpacity, 0.0, 1.0);
        if (finalAlpha < 0.01) discard;
        gl_FragColor = vec4(finalColor, finalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  }) as DelicateThreadMaterial;
  mat.opacity = opacity;
  Object.defineProperty(mat, 'color', {
    get: () => mat.uniforms.uColor.value as THREE.Color,
    enumerable: true,
  });
  return mat;
}

/**
 * Three.js visual controller for the single continuous fine kite flying line.
 * Wraps KiteLineSimulation and exposes ReelAnchorInfo for 3D hands & carretilha.
 */
export class KitePhysicalLine {
  public readonly sim: KiteLineSimulation;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: DelicateThreadMaterial;
  public readonly lineMesh: THREE.Line;

  private lastReelExit = { x: 0, y: 1.32, z: 0 };
  private lastForwardDir = { x: 0, y: 0.4, z: -1 };
  private lastTension = 0.2;
  private lastLineLength = 15.5;

  constructor(nodeCount = 29) {
    this.sim = new KiteLineSimulation(nodeCount);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.sim.positions, 3),
    );
    const lineU = new Float32Array(this.sim.nodeCount);
    for (let i = 0; i < this.sim.nodeCount; i++) {
      lineU[i] = this.sim.nodeCount > 1 ? i / (this.sim.nodeCount - 1) : 0;
    }
    this.geometry.setAttribute('aLineU', new THREE.BufferAttribute(lineU, 1));
    // Fine cotton/cerol hairline thread that stays crisp yet delicate near & far
    this.material = createDelicateThreadMaterial({
      color: 0xffffff,
      opacity: 1.0,
      nearAlpha: 0.25,
      farAlpha: 0.19,
      attenRate: 0.058,
      enableVibration: true,
    });
    this.lineMesh = new THREE.Line(this.geometry, this.material);
    this.lineMesh.name = 'kite_physical_line';
    this.lineMesh.frustumCulled = false;
  }

  public resetAt(
    reelExit: { x: number; y: number; z: number },
    kiteAttach: { x: number; y: number; z: number },
    guidePoints: Array<{ x: number; y: number; z: number }> = [],
  ): void {
    this.lastReelExit = { ...reelExit };
    this.sim.resetConnected(reelExit, kiteAttach, 0.24, guidePoints);
    this.syncVisualState(reelExit, kiteAttach);
  }

  public resetFromTrailingLine(
    reelExit: { x: number; y: number; z: number },
    kiteAttach: { x: number; y: number; z: number },
    trailingPos: Float32Array,
    trailingNodeCount: number,
    guidePoints: Array<{ x: number; y: number; z: number }> = [],
  ): void {
    this.lastReelExit = { ...reelExit };
    this.sim.resetFromTrailingLine(
      reelExit,
      kiteAttach,
      trailingPos,
      trailingNodeCount,
      guidePoints,
    );
    this.syncVisualState(reelExit, kiteAttach);
  }

  public beginRetract(
    remainingLineLength?: number,
    cutParamU?: number,
    startNode = 0,
  ): void {
    this.sim.beginRetract(remainingLineLength, cutParamU, startNode);
    this.material.opacity = this.sim.opacity;
    this.material.uniforms.uOpacity.value = this.sim.opacity;
    this.lineMesh.visible = this.sim.visible;
  }

  public update(params: KiteLineStepParams): void {
    this.lastReelExit = { ...params.reelExit };
    this.lastTension = params.tension;
    this.lastLineLength = params.lineLength;
    this.material.uniforms.uTime.value = params.elapsedTime;
    this.material.uniforms.uTension.value = params.tension;
    this.material.uniforms.uIsPulling.value = params.isPulling ? 1.0 : 0.0;
    this.sim.step(params);
    this.syncVisualState(params.reelExit, params.kiteAttach);
  }

  private syncVisualState(
    reelExit: { x: number; y: number; z: number },
    kiteAttach: { x: number; y: number; z: number },
  ): void {
    const dx = kiteAttach.x - reelExit.x;
    const dy = kiteAttach.y - reelExit.y;
    const dz = kiteAttach.z - reelExit.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.lastForwardDir = { x: dx / len, y: dy / len, z: dz / len };

    this.lineMesh.visible = this.sim.visible;
    this.material.opacity = this.sim.opacity;
    this.material.uniforms.uOpacity.value = this.sim.opacity;
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public setVisible(visible: boolean): void {
    this.lineMesh.visible = visible && this.sim.visible;
  }

  public getReelAnchorInfo(): ReelAnchorInfo {
    return {
      exitPosition: { ...this.lastReelExit },
      forwardDir: { ...this.lastForwardDir },
      connectedToKite: this.sim.connectedToKite,
      isRetracting: this.sim.isRetracting,
      isWinding: Math.abs(this.sim.windingSpeed) > 0.1 || this.sim.isRetracting,
      windingDirection: this.sim.windingDirection,
      windingSpeed: this.sim.windingSpeed,
      windingPhase: this.sim.windingPhase,
      tension: this.lastTension,
      remainingLength: this.sim.isRetracting
        ? this.sim.retractRemainingLength
        : this.lastLineLength,
    };
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Pure Verlet simulation for the severed trailing line piece that remains
 * anchored to a cut kite's bridle knot (cabresto), with length determined by
 * the exact cut position along the original line.
 */
export class CutTrailingLineSim {
  public readonly nodeCount: number;
  public readonly positions: Float32Array;
  private readonly prevPositions: Float32Array;
  public totalLengthMeters = 5.0;
  public initialized = false;
  public phaseOffset = 0;

  constructor(nodeCount = 18, phaseOffset = 0) {
    this.nodeCount = Math.max(6, nodeCount);
    this.positions = new Float32Array(this.nodeCount * 3);
    this.prevPositions = new Float32Array(this.nodeCount * 3);
    this.phaseOffset = phaseOffset;
  }

  /**
   * Initializes the trailing line directly along the original flying line
   * from the bridle knot (param = 1.0, node 0) down to the exact cut point
   * (param = cutParamU, node N-1), avoiding any snap or opponent connection.
   */
  public resetFromLineSlice(
    sourcePos: Float32Array,
    startNode: number,
    sourceNodeCount: number,
    cutParamU: number,
    bridleKnot: { x: number; y: number; z: number },
    trailingLengthMeters: number,
  ): void {
    this.totalLengthMeters = Math.max(0.35, trailingLengthMeters);
    const clampedCut = Math.max(0.05, Math.min(0.95, cutParamU));
    const sourceSpan = Math.max(1, sourceNodeCount - 1 - startNode);
    const N = this.nodeCount;

    for (let i = 0; i < N; i++) {
      const t = i / (N - 1); // 0 = bridle knot, 1 = severed tip
      const srcU = 1.0 - t * (1.0 - clampedCut);
      const fIdx = startNode + srcU * sourceSpan;
      const i0 = Math.max(startNode, Math.min(sourceNodeCount - 2, Math.floor(fIdx)));
      const i1 = Math.min(sourceNodeCount - 1, i0 + 1);
      const alpha = Math.max(0, Math.min(1, fIdx - i0));
      const p0 = i0 * 3;
      const p1 = i1 * 3;

      const x = i === 0 ? bridleKnot.x : sourcePos[p0] + (sourcePos[p1] - sourcePos[p0]) * alpha;
      const y = i === 0 ? bridleKnot.y : sourcePos[p0 + 1] + (sourcePos[p1 + 1] - sourcePos[p0 + 1]) * alpha;
      const z = i === 0 ? bridleKnot.z : sourcePos[p0 + 2] + (sourcePos[p1 + 2] - sourcePos[p0 + 2]) * alpha;
      const idx = i * 3;
      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;
    }

    this.initialized = true;
  }

  public resetHanging(
    bridleKnot: { x: number; y: number; z: number },
    wind: { x: number; y: number; z: number },
    trailingLengthMeters: number,
  ): void {
    this.totalLengthMeters = Math.max(0.35, trailingLengthMeters);
    const wLen = Math.hypot(wind.x, wind.z) || 1;
    const dx = (wind.x / wLen) * 0.45;
    const dz = (wind.z / wLen) * 0.45;
    const N = this.nodeCount;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const dist = t * this.totalLengthMeters;
      const x = bridleKnot.x - dx * dist * 0.35;
      const y = bridleKnot.y - dist * 0.86;
      const z = bridleKnot.z - dz * dist * 0.35;
      const idx = i * 3;
      this.positions[idx] = x;
      this.positions[idx + 1] = y;
      this.positions[idx + 2] = z;
      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;
    }
    this.initialized = true;
  }

  public step(
    bridleKnot: { x: number; y: number; z: number },
    wind: { x: number; y: number; z: number },
    elapsedTime: number,
    rawDt: number,
    groundHeightFn: (x: number, z: number) => number,
    kiteLanded = false,
  ): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (dt <= 0) return;
    if (!this.initialized) {
      this.resetHanging(bridleKnot, wind, this.totalLengthMeters);
      return;
    }

    const N = this.nodeCount;
    const segLen = Math.max(0.018, this.totalLengthMeters / (N - 1));

    // Pin node 0 strictly to the kite's bridle knot
    this.positions[0] = bridleKnot.x;
    this.positions[1] = bridleKnot.y;
    this.positions[2] = bridleKnot.z;
    this.prevPositions[0] = bridleKnot.x;
    this.prevPositions[1] = bridleKnot.y;
    this.prevPositions[2] = bridleKnot.z;

    const flutterScale = kiteLanded ? 0.10 : 1.0;
    const airHorizDamp = Math.exp(-3.2 * dt);
    const airVertDamp = Math.exp(-0.55 * dt);
    const groundDamp = Math.exp(-12.0 * dt);

    for (let i = 1; i < N; i++) {
      const u = i / (N - 1);
      const idx = i * 3;
      const x = this.positions[idx];
      const y = this.positions[idx + 1];
      const z = this.positions[idx + 2];

      const minGroundY = groundHeightFn(x, z) + 0.045;
      const onGround = y <= minGroundY + 0.04;
      const horizDamp = onGround ? groundDamp : airHorizDamp;
      const vertDamp = onGround ? 0.2 : airVertDamp;
      const nodeFlutter = onGround ? 0.05 * flutterScale : flutterScale;

      const vx = (x - this.prevPositions[idx]) * horizDamp;
      const vy = (y - this.prevPositions[idx + 1]) * vertDamp;
      const vz = (z - this.prevPositions[idx + 2]) * horizDamp;

      this.prevPositions[idx] = x;
      this.prevPositions[idx + 1] = y;
      this.prevPositions[idx + 2] = z;

      const wave =
        Math.sin(elapsedTime * 4.2 - u * 4.2 + this.phaseOffset) * 0.38 * u * nodeFlutter;
      const crossWave =
        Math.cos(elapsedTime * 3.1 - u * 3.1 + this.phaseOffset * 0.7) * 0.28 * u * nodeFlutter;

      const ax = wind.x * 0.36 * nodeFlutter + wave;
      const ay = -11.2 + wind.y * 0.16 * nodeFlutter;
      const az = wind.z * 0.36 * nodeFlutter + crossWave;

      this.positions[idx] = x + vx + ax * dt * dt;
      this.positions[idx + 1] = y + vy + ay * dt * dt;
      this.positions[idx + 2] = z + vz + az * dt * dt;
    }

    for (let iter = 0; iter < 8; iter++) {
      this.positions[0] = bridleKnot.x;
      this.positions[1] = bridleKnot.y;
      this.positions[2] = bridleKnot.z;

      for (let i = 0; i < N - 1; i++) {
        const i0 = i * 3;
        const i1 = (i + 1) * 3;
        const dx = this.positions[i1] - this.positions[i0];
        const dy = this.positions[i1 + 1] - this.positions[i0 + 1];
        const dz = this.positions[i1 + 2] - this.positions[i0 + 2];
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        if (dist > segLen) {
          const diff = (dist - segLen) / dist;
          if (i === 0) {
            this.positions[i1] -= dx * diff;
            this.positions[i1 + 1] -= dy * diff;
            this.positions[i1 + 2] -= dz * diff;
          } else {
            this.positions[i0] += dx * diff * 0.5;
            this.positions[i0 + 1] += dy * diff * 0.5;
            this.positions[i0 + 2] += dz * diff * 0.5;
            this.positions[i1] -= dx * diff * 0.5;
            this.positions[i1 + 1] -= dy * diff * 0.5;
            this.positions[i1 + 2] -= dz * diff * 0.5;
          }
        }
      }
    }

    for (let i = 1; i < N; i++) {
      const idx = i * 3;
      const minY = groundHeightFn(this.positions[idx], this.positions[idx + 2]) + 0.045;
      if (this.positions[idx + 1] < minY) {
        this.positions[idx + 1] = minY;
        this.prevPositions[idx + 1] = minY;
      }
    }
  }
}

/**
 * Three.js visual controller for the severed line segment carried by a cut kite.
 */
export class KiteTrailingLine {
  public readonly sim: CutTrailingLineSim;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;
  public readonly lineMesh: THREE.Line;

  constructor(nodeCount = 18, phaseOffset = 0) {
    this.sim = new CutTrailingLineSim(nodeCount, phaseOffset);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.sim.positions, 3),
    );
    this.material = createDelicateThreadMaterial({
      color: 0xf1f5fa,
      opacity: 1.0,
      nearAlpha: 0.23,
      farAlpha: 0.17,
      attenRate: 0.058,
    });
    this.lineMesh = new THREE.Line(this.geometry, this.material);
    this.lineMesh.name = 'cut_kite_trailing_line';
    this.lineMesh.frustumCulled = false;
  }

  public resetFromLineSlice(
    sourcePos: Float32Array,
    startNode: number,
    sourceNodeCount: number,
    cutParamU: number,
    bridleKnot: { x: number; y: number; z: number },
    trailingLengthMeters: number,
  ): void {
    this.sim.resetFromLineSlice(
      sourcePos,
      startNode,
      sourceNodeCount,
      cutParamU,
      bridleKnot,
      trailingLengthMeters,
    );
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public resetHanging(
    bridleKnot: { x: number; y: number; z: number },
    wind: { x: number; y: number; z: number },
    trailingLengthMeters: number,
  ): void {
    this.sim.resetHanging(bridleKnot, wind, trailingLengthMeters);
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public update(
    bridleKnot: { x: number; y: number; z: number },
    wind: { x: number; y: number; z: number },
    elapsedTime: number,
    dt: number,
    groundHeightFn: (x: number, z: number) => number,
    kiteLanded = false,
  ): void {
    this.sim.step(bridleKnot, wind, elapsedTime, dt, groundHeightFn, kiteLanded);
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
