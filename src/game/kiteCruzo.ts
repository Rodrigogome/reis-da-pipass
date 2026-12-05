import { cloneCustomization, type KiteCustomizationConfig, type KiteModelId } from './kiteCustomization';
import type { LineCruzoPin } from './kiteLine';
import { computeLineDuelRates, getLineTypeSpec } from './kiteLineTypes';
import type { KitePhysicsState } from './kitePhysics';
import type { RabiolaSnagPin } from './kiteRabiola';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const CRUZO_CONSTANTS = {
  engageDistanceM: 1.05, // Closest 3D polyline distance to catch into a cruzo
  contactDistanceM: 1.2, // Max 3D separation where active main-line abrasion/cutting can advance
  breakDistanceM: 1.85, // Distance beyond which crossed lines slip apart and reset contest
  minParamU: 0.05,
  maxParamU: 0.95,
  // Walkable neighborhood & Favela bounds so cut kites always remain recoverable on foot
  playableMinX: -158,
  playableMaxX: 158,
  playableMinZ: -404,
  playableMaxZ: 168,
  pickupRadiusHoriz: 3.4,
  pickupRadiusVert: 3.0,
};

export interface ClosestLineMatch {
  dist: number;
  paramA: number;
  paramB: number;
  ptA: Vec3;
  ptB: Vec3;
  dirA: Vec3;
  dirB: Vec3;
}

export interface CruzoContactState {
  active: boolean;
  botId: string | null;
  sPlayer: number;
  sBot: number;
  contactPoint: Vec3;
  hookNormalPlayer: Vec3;
  hookNormalBot: Vec3;
  botCutDamage: number; // 0..1 (>=1 => bot line cut)
  playerCutDamage: number; // 0..1 (>=1 => player line cut)
  relativeSlideSpeed: number;
  hasPrevContact: boolean;
  prevContactPoint: Vec3;
  cooldownTimer: number;
}

export function createInitialCruzoState(): CruzoContactState {
  return {
    active: false,
    botId: null,
    sPlayer: 0.5,
    sBot: 0.5,
    contactPoint: { x: 0, y: 0, z: 0 },
    hookNormalPlayer: { x: 0, y: 1, z: 0 },
    hookNormalBot: { x: 0, y: -1, z: 0 },
    botCutDamage: 0,
    playerCutDamage: 0,
    relativeSlideSpeed: 0,
    hasPrevContact: false,
    prevContactPoint: { x: 0, y: 0, z: 0 },
    cooldownTimer: 0,
  };
}

export function resetCruzoState(state: CruzoContactState): void {
  state.active = false;
  state.botId = null;
  state.botCutDamage = 0;
  state.playerCutDamage = 0;
  state.relativeSlideSpeed = 0;
  state.hasPrevContact = false;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dot3(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return ax * bx + ay * by + az * bz;
}

/**
 * Computes exact closest points between two 3D line segments P1->Q1 and P2->Q2.
 */
export function closestSegmentPair3D(
  p1x: number,
  p1y: number,
  p1z: number,
  q1x: number,
  q1y: number,
  q1z: number,
  p2x: number,
  p2y: number,
  p2z: number,
  q2x: number,
  q2y: number,
  q2z: number,
): { distSq: number; t1: number; t2: number; c1: Vec3; c2: Vec3 } {
  const d1x = q1x - p1x;
  const d1y = q1y - p1y;
  const d1z = q1z - p1z;
  const d2x = q2x - p2x;
  const d2y = q2y - p2y;
  const d2z = q2z - p2z;
  const rx = p1x - p2x;
  const ry = p1y - p2y;
  const rz = p1z - p2z;

  const a = dot3(d1x, d1y, d1z, d1x, d1y, d1z);
  const e = dot3(d2x, d2y, d2z, d2x, d2y, d2z);
  const f = dot3(d2x, d2y, d2z, rx, ry, rz);

  let s = 0;
  let t = 0;

  if (a <= 1e-6 && e <= 1e-6) {
    return {
      distSq: dot3(rx, ry, rz, rx, ry, rz),
      t1: 0,
      t2: 0,
      c1: { x: p1x, y: p1y, z: p1z },
      c2: { x: p2x, y: p2y, z: p2z },
    };
  }
  if (a <= 1e-6) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = dot3(d1x, d1y, d1z, rx, ry, rz);
    if (e <= 1e-6) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot3(d1x, d1y, d1z, d2x, d2y, d2z);
      const denom = a * e - b * b;
      if (denom !== 0) {
        s = clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1x = p1x + d1x * s;
  const c1y = p1y + d1y * s;
  const c1z = p1z + d1z * s;
  const c2x = p2x + d2x * t;
  const c2y = p2y + d2y * t;
  const c2z = p2z + d2z * t;
  const dx = c1x - c2x;
  const dy = c1y - c2y;
  const dz = c1z - c2z;

  return {
    distSq: dx * dx + dy * dy + dz * dz,
    t1: s,
    t2: t,
    c1: { x: c1x, y: c1y, z: c1z },
    c2: { x: c2x, y: c2y, z: c2z },
  };
}

/**
 * Finds the closest crossing between two 3D polylines within custom U/V bounds.
 */
export function findClosestPolylineCrossing(
  posA: Float32Array,
  startNodeA: number,
  nodeCountA: number,
  posB: Float32Array,
  startNodeB: number,
  nodeCountB: number,
  minParamA = CRUZO_CONSTANTS.minParamU,
  maxParamA = CRUZO_CONSTANTS.maxParamU,
  minParamB = CRUZO_CONSTANTS.minParamU,
  maxParamB = CRUZO_CONSTANTS.maxParamU,
): ClosestLineMatch | null {
  const spanA = nodeCountA - 1 - startNodeA;
  const spanB = nodeCountB - 1 - startNodeB;
  if (spanA < 2 || spanB < 2) return null;

  let bestDistSq = Infinity;
  let bestParamA = 0.5;
  let bestParamB = 0.5;
  let bestPtA: Vec3 = { x: 0, y: 0, z: 0 };
  let bestPtB: Vec3 = { x: 0, y: 0, z: 0 };
  let bestDirA: Vec3 = { x: 0, y: 1, z: 0 };
  let bestDirB: Vec3 = { x: 0, y: 1, z: 0 };

  for (let i = startNodeA; i < nodeCountA - 1; i++) {
    const i0 = i * 3;
    const i1 = (i + 1) * 3;
    const p1x = posA[i0];
    const p1y = posA[i0 + 1];
    const p1z = posA[i0 + 2];
    const q1x = posA[i1];
    const q1y = posA[i1 + 1];
    const q1z = posA[i1 + 2];

    for (let j = startNodeB; j < nodeCountB - 1; j++) {
      const j0 = j * 3;
      const j1 = (j + 1) * 3;
      const p2x = posB[j0];
      const p2y = posB[j0 + 1];
      const p2z = posB[j0 + 2];
      const q2x = posB[j1];
      const q2y = posB[j1 + 1];
      const q2z = posB[j1 + 2];

      const res = closestSegmentPair3D(
        p1x,
        p1y,
        p1z,
        q1x,
        q1y,
        q1z,
        p2x,
        p2y,
        p2z,
        q2x,
        q2y,
        q2z,
      );
      if (res.distSq < bestDistSq) {
        const uA = (i - startNodeA + res.t1) / spanA;
        const uB = (j - startNodeB + res.t2) / spanB;
        if (uA < minParamA || uA > maxParamA || uB < minParamB || uB > maxParamB) {
          continue;
        }
        bestDistSq = res.distSq;
        bestParamA = uA;
        bestParamB = uB;
        bestPtA = res.c1;
        bestPtB = res.c2;

        const lenA = Math.hypot(q1x - p1x, q1y - p1y, q1z - p1z) || 1;
        bestDirA = {
          x: (q1x - p1x) / lenA,
          y: (q1y - p1y) / lenA,
          z: (q1z - p1z) / lenA,
        };
        const lenB = Math.hypot(q2x - p2x, q2y - p2y, q2z - p2z) || 1;
        bestDirB = {
          x: (q2x - p2x) / lenB,
          y: (q2y - p2y) / lenB,
          z: (q2z - p2z) / lenB,
        };
      }
    }
  }

  if (!Number.isFinite(bestDistSq)) return null;
  return {
    dist: Math.sqrt(bestDistSq),
    paramA: bestParamA,
    paramB: bestParamB,
    ptA: bestPtA,
    ptB: bestPtB,
    dirA: bestDirA,
    dirB: bestDirB,
  };
}

/**
 * Finds the closest crossing between two 3D line polylines within their flying spans.
 */
export function findClosestLineCrossing(
  posA: Float32Array,
  startNodeA: number,
  nodeCountA: number,
  posB: Float32Array,
  startNodeB: number,
  nodeCountB: number,
): ClosestLineMatch | null {
  return findClosestPolylineCrossing(
    posA,
    startNodeA,
    nodeCountA,
    posB,
    startNodeB,
    nodeCountB,
    CRUZO_CONSTANTS.minParamU,
    CRUZO_CONSTANTS.maxParamU,
    CRUZO_CONSTANTS.minParamU,
    CRUZO_CONSTANTS.maxParamU,
  );
}

export interface CruzoStepCandidate {
  botId: string;
  botLineId: string;
  botKite: KitePhysicsState;
  linePositions: Float32Array;
  startNode: number;
  nodeCount: number;
}

export interface CruzoStepResult {
  active: boolean;
  engagedBotId: string | null;
  playerPin: LineCruzoPin | null;
  botPin: LineCruzoPin | null;
  botCut: boolean;
  playerCut: boolean;
  botCutProgress: number; // 0..1
  playerCutProgress: number; // 0..1
  cutParamPlayer?: number | null;
  cutParamBot?: number | null;
  cutPoint?: Vec3 | null;
}

/**
 * Splits a kite's total nominal line length at the exact cut parameter (0 = hand, 1 = kite)
 * into the reel-side stub that stays on the hand/carretilha and the trailing piece
 * that remains anchored to the severed kite.
 */
export function computeCutLineSegments(
  totalLineLength: number,
  cutParamU: number,
): {
  normalizedCutParam: number;
  reelStubMeters: number;
  trailingKiteMeters: number;
} {
  const normalizedCutParam = clamp(
    cutParamU,
    CRUZO_CONSTANTS.minParamU,
    CRUZO_CONSTANTS.maxParamU,
  );
  const total = Math.max(0.5, totalLineLength);
  return {
    normalizedCutParam,
    reelStubMeters: Math.max(0.35, total * normalizedCutParam),
    trailingKiteMeters: Math.max(0.35, total * (1 - normalizedCutParam)),
  };
}

/**
 * Measures the exact 3D polyline arc length from startNode (hand/reel exit, u=0)
 * up to cutParamU (reelStubMeters) and from cutParamU to the bridle knot (u=1, trailingKiteMeters).
 * Ensures severed lines match the real 3D cut position even when nominal lineLength has slack.
 */
export function measurePolylineSliceLengths(
  positions: Float32Array,
  startNode: number,
  nodeCount: number,
  cutParamU: number,
): {
  normalizedCutParam: number;
  totalCurveMeters: number;
  reelStubMeters: number;
  trailingKiteMeters: number;
  cutPoint: Vec3;
} {
  const normalizedCutParam = clamp(
    cutParamU,
    CRUZO_CONSTANTS.minParamU,
    0.985,
  );
  const span = nodeCount - 1 - startNode;
  if (span < 1 || positions.length < nodeCount * 3) {
    return {
      normalizedCutParam,
      totalCurveMeters: 1.0,
      reelStubMeters: Math.max(0.35, normalizedCutParam),
      trailingKiteMeters: Math.max(0.35, 1 - normalizedCutParam),
      cutPoint: { x: 0, y: 0, z: 0 },
    };
  }

  const fIdx = startNode + normalizedCutParam * span;
  const cutSeg = Math.max(startNode, Math.min(nodeCount - 2, Math.floor(fIdx)));
  const alpha = clamp(fIdx - cutSeg, 0, 1);

  let reelSide = 0;
  let kiteSide = 0;
  for (let i = startNode; i < nodeCount - 1; i++) {
    const i0 = i * 3;
    const i1 = (i + 1) * 3;
    const segLen = Math.hypot(
      positions[i1] - positions[i0],
      positions[i1 + 1] - positions[i0 + 1],
      positions[i1 + 2] - positions[i0 + 2],
    );
    if (i < cutSeg) {
      reelSide += segLen;
    } else if (i === cutSeg) {
      reelSide += segLen * alpha;
      kiteSide += segLen * (1 - alpha);
    } else {
      kiteSide += segLen;
    }
  }

  const p0 = cutSeg * 3;
  const p1 = (cutSeg + 1) * 3;
  const cutPoint: Vec3 = {
    x: positions[p0] + (positions[p1] - positions[p0]) * alpha,
    y: positions[p0 + 1] + (positions[p1 + 1] - positions[p0 + 1]) * alpha,
    z: positions[p0 + 2] + (positions[p1 + 2] - positions[p0 + 2]) * alpha,
  };

  const reelStubMeters = Math.max(0.35, reelSide);
  const trailingKiteMeters = Math.max(0.35, kiteSide);
  return {
    normalizedCutParam,
    totalCurveMeters: Math.max(0.7, reelSide + kiteSide),
    reelStubMeters,
    trailingKiteMeters,
    cutPoint,
  };
}

/**
 * Evaluates and solves physical 3D line crossing (cruzo) between the player's
 * active flying line and all flying bot lines, applying coupled snag reaction,
 * hook-pin deflection matching the reference image, and line-type cut duel math.
 */
export function stepCruzoSystem(
  cruzo: CruzoContactState,
  playerKite: KitePhysicsState,
  playerLinePos: Float32Array,
  playerStartNode: number,
  playerNodeCount: number,
  playerLineId: string,
  candidates: readonly CruzoStepCandidate[],
  dt: number,
  botDurabilityOverrides?: Record<string, number>,
): CruzoStepResult {
  if (cruzo.cooldownTimer > 0) {
    cruzo.cooldownTimer = Math.max(0, cruzo.cooldownTimer - dt);
  }

  if (playerKite.mode !== 'flying' || dt <= 0) {
    resetCruzoState(cruzo);
    return {
      active: false,
      engagedBotId: null,
      playerPin: null,
      botPin: null,
      botCut: false,
      playerCut: false,
      botCutProgress: 0,
      playerCutProgress: 0,
    };
  }

  let matched: CruzoStepCandidate | null = null;
  let matchInfo: ClosestLineMatch | null = null;

  if (cruzo.active && cruzo.botId) {
    const currentTarget = candidates.find(
      (c) => c.botId === cruzo.botId && c.botKite.mode === 'flying',
    );
    if (currentTarget) {
      const m = findClosestPolylineCrossing(
        playerLinePos,
        playerStartNode,
        playerNodeCount,
        currentTarget.linePositions,
        currentTarget.startNode,
        currentTarget.nodeCount,
        CRUZO_CONSTANTS.minParamU,
        0.985,
        CRUZO_CONSTANTS.minParamU,
        0.99,
      );
      if (m && m.dist <= CRUZO_CONSTANTS.breakDistanceM) {
        matched = currentTarget;
        matchInfo = m;
      }
    }
    if (!matched) {
      resetCruzoState(cruzo);
    }
  }

  if (!matched && cruzo.cooldownTimer <= 0) {
    let bestDist = CRUZO_CONSTANTS.engageDistanceM;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (cand.botKite.mode !== 'flying') continue;
      const m = findClosestPolylineCrossing(
        playerLinePos,
        playerStartNode,
        playerNodeCount,
        cand.linePositions,
        cand.startNode,
        cand.nodeCount,
        CRUZO_CONSTANTS.minParamU,
        0.985,
        CRUZO_CONSTANTS.minParamU,
        0.99,
      );
      if (m && m.dist <= bestDist) {
        bestDist = m.dist;
        matched = cand;
        matchInfo = m;
      }
    }
    if (matched && matchInfo) {
      cruzo.active = true;
      cruzo.botId = matched.botId;
      cruzo.sPlayer = matchInfo.paramA;
      cruzo.sBot = matchInfo.paramB;
      cruzo.botCutDamage = 0;
      cruzo.playerCutDamage = 0;
      cruzo.hasPrevContact = false;
    }
  }

  if (!matched || !matchInfo) {
    return {
      active: false,
      engagedBotId: null,
      playerPin: null,
      botPin: null,
      botCut: false,
      playerCut: false,
      botCutProgress: 0,
      playerCutProgress: 0,
    };
  }

  // Smooth parameter slide along both lines
  const paramBlend = 1 - Math.exp(-14 * dt);
  cruzo.sPlayer += (matchInfo.paramA - cruzo.sPlayer) * paramBlend;
  cruzo.sBot += (matchInfo.paramB - cruzo.sBot) * paramBlend;

  // Tension-weighted shared crossing point so higher-tension line holds straighter
  // and lower-tension line bends & hooks around the crossing point
  const tP = clamp(playerKite.tension + (playerKite.isPulling ? 0.25 : 0), 0.1, 1.25);
  const tB = clamp(matched.botKite.tension + (matched.botKite.isPulling ? 0.25 : 0), 0.1, 1.25);
  const weightPlayer = tP / (tP + tB);

  const sharedX = matchInfo.ptB.x + (matchInfo.ptA.x - matchInfo.ptB.x) * weightPlayer;
  const sharedY = matchInfo.ptB.y + (matchInfo.ptA.y - matchInfo.ptB.y) * weightPlayer;
  const sharedZ = matchInfo.ptB.z + (matchInfo.ptA.z - matchInfo.ptB.z) * weightPlayer;

  const kiteRelSpeed = Math.hypot(
    playerKite.vx - matched.botKite.vx,
    playerKite.vy - matched.botKite.vy,
    playerKite.vz - matched.botKite.vz,
  );
  if (cruzo.hasPrevContact) {
    const moveDist = Math.hypot(
      sharedX - cruzo.prevContactPoint.x,
      sharedY - cruzo.prevContactPoint.y,
      sharedZ - cruzo.prevContactPoint.z,
    );
    cruzo.relativeSlideSpeed = moveDist / Math.max(0.004, dt) + kiteRelSpeed * 0.45;
  } else {
    cruzo.relativeSlideSpeed = kiteRelSpeed * 0.45;
  }

  cruzo.prevContactPoint = { x: sharedX, y: sharedY, z: sharedZ };
  cruzo.hasPrevContact = true;
  cruzo.contactPoint = { x: sharedX, y: sharedY, z: sharedZ };

  // Compute perpendicular wrap/hook vector from cross(dirA, dirB) so lines visibly pinch & hook
  let nx = matchInfo.dirA.y * matchInfo.dirB.z - matchInfo.dirA.z * matchInfo.dirB.y;
  let ny = matchInfo.dirA.z * matchInfo.dirB.x - matchInfo.dirA.x * matchInfo.dirB.z;
  let nz = matchInfo.dirA.x * matchInfo.dirB.y - matchInfo.dirA.y * matchInfo.dirB.x;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-4) {
    nx = 0;
    ny = 1;
    nz = 0;
  } else {
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
  }
  // Keep hook offset curving smoothly upward/outward for crisp silhouette against sky
  if (ny < -0.25) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  cruzo.hookNormalPlayer = { x: nx, y: ny, z: nz };
  cruzo.hookNormalBot = { x: -nx, y: -ny, z: -nz };

  // Lower-tension line shows deeper hook wrap around the taut cutting line
  const playerHookOffset = clamp((1 - weightPlayer) * 0.22 + 0.04, 0.03, 0.22);
  const botHookOffset = clamp(weightPlayer * 0.22 + 0.04, 0.03, 0.22);

  const playerPin: LineCruzoPin = {
    paramU: cruzo.sPlayer,
    contactPoint: { ...cruzo.contactPoint },
    hookNormal: { ...cruzo.hookNormalPlayer },
    hookOffset: playerHookOffset,
    strength: 0.92,
  };
  const botPin: LineCruzoPin = {
    paramU: cruzo.sBot,
    contactPoint: { ...cruzo.contactPoint },
    hookNormal: { ...cruzo.hookNormalBot },
    hookOffset: botHookOffset,
    strength: 0.95,
  };

  // Physical snag coupling: both kites experience realistic line-crossing drag & tension feedback
  const snagFactor = clamp(1 - matchInfo.dist / CRUZO_CONSTANTS.breakDistanceM, 0.2, 1.0);
  const dragPlayer = (1.6 + tB * 1.4) * snagFactor;
  const dragBot = (1.8 + tP * 1.5) * snagFactor;

  playerKite.vx *= Math.exp(-dragPlayer * dt);
  playerKite.vz *= Math.exp(-dragPlayer * dt);
  playerKite.tension = clamp(Math.max(playerKite.tension, 0.34 * snagFactor), 0.03, 1.0);

  matched.botKite.vx *= Math.exp(-dragBot * dt);
  matched.botKite.vz *= Math.exp(-dragBot * dt);
  matched.botKite.tension = clamp(Math.max(matched.botKite.tension, 0.38 * snagFactor), 0.03, 1.0);

  // Pull both kites slightly toward each other's crossing tension vector
  const pToCX = sharedX - playerKite.x;
  const pToCZ = sharedZ - playerKite.z;
  const pToCLen = Math.hypot(pToCX, pToCZ) || 1;
  playerKite.vx += (pToCX / pToCLen) * tB * 1.35 * dt;
  playerKite.vz += (pToCZ / pToCLen) * tB * 1.35 * dt;

  const bToCX = sharedX - matched.botKite.x;
  const bToCZ = sharedZ - matched.botKite.z;
  const bToCLen = Math.hypot(bToCX, bToCZ) || 1;
  matched.botKite.vx += (bToCX / bToCLen) * tP * 1.45 * dt;
  matched.botKite.vz += (bToCZ / bToCLen) * tP * 1.45 * dt;

  // Compute cutting duel progress ONLY while main lines remain in valid physical contact
  // AND under active contest (pulling or sliding under tension).
  const hasValidContact = matchInfo.dist <= CRUZO_CONSTANTS.contactDistanceM;
  const hasValidContest =
    playerKite.isPulling ||
    matched.botKite.isPulling ||
    (cruzo.relativeSlideSpeed >= 0.45 &&
      playerKite.tension >= 0.22 &&
      matched.botKite.tension >= 0.22);

  if (hasValidContact && hasValidContest) {
    const durabilityMult = botDurabilityOverrides?.[matched.botId] ?? 1.0;
    const rates = computeLineDuelRates({
      playerLineId,
      botLineId: matched.botLineId,
      playerTension: playerKite.tension,
      botTension: matched.botKite.tension,
      playerPulling: playerKite.isPulling,
      botPulling: matched.botKite.isPulling,
      relativeSlideSpeed: cruzo.relativeSlideSpeed,
      botDurabilityMult: durabilityMult,
    });

    cruzo.botCutDamage = Math.min(1, cruzo.botCutDamage + rates.botDamagePerSec * dt);
    cruzo.playerCutDamage = Math.min(1, cruzo.playerCutDamage + rates.playerDamagePerSec * dt);
  } else {
    // Lines drifted out of tight contact or lack active contest -> stop & cool down progress
    cruzo.botCutDamage = Math.max(0, cruzo.botCutDamage - dt * 0.28);
    cruzo.playerCutDamage = Math.max(0, cruzo.playerCutDamage - dt * 0.28);
  }

  const botCut = hasValidContact && hasValidContest && cruzo.botCutDamage >= 1.0;
  const playerCut =
    !botCut && hasValidContact && hasValidContest && cruzo.playerCutDamage >= 1.0;
  const botCutProgress = cruzo.botCutDamage;
  const playerCutProgress = cruzo.playerCutDamage;

  if (botCut || playerCut) {
    const cutParamPlayer = cruzo.sPlayer;
    const cutParamBot = cruzo.sBot;
    const cutPoint = { ...cruzo.contactPoint };
    cruzo.cooldownTimer = 0.8;
    resetCruzoState(cruzo);
    return {
      active: false,
      engagedBotId: matched.botId,
      playerPin: null,
      botPin: null,
      botCut,
      playerCut,
      botCutProgress,
      playerCutProgress,
      cutParamPlayer,
      cutParamBot,
      cutPoint,
    };
  }

  return {
    active: true,
    engagedBotId: matched.botId,
    playerPin,
    botPin,
    botCut: false,
    playerCut: false,
    botCutProgress,
    playerCutProgress,
    cutParamPlayer: null,
    cutParamBot: null,
    cutPoint: null,
  };
}

export interface CutKiteEntityState {
  cutId: string;
  botId: string;
  botName: string;
  modelId: KiteModelId;
  kiteName: string;
  customization: KiteCustomizationConfig;
  rabiolaMeters: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  cutElapsed: number;
  hasLanded: boolean;
  collected: boolean;
  swayPhase: number;
  ageAfterLanding: number;
  fromPlayer?: boolean;
  cutParamU?: number;
  trailingLineMeters?: number;
  hookedToPlayer?: boolean;
  hookedToBotId?: string | null;
  attachMode?: 'rabiola' | 'kite_body';
  localAttachOffset?: Vec3;
  // Real momentum ("embalo") captured at the exact cut instant
  cutInitSpeed?: number;
  cutInitDirX?: number;
  cutInitDirY?: number;
  cutInitDirZ?: number;
  // Aparada orbital/hanging state around rabiola attachment pivot
  aparoOrbitAngle?: number;
  aparoSpinOmega?: number;
  aparoHangRadius?: number;
  aparoAnchorY?: number;
  aparoHangDrop?: number;
}

export function createCutKiteFromPlayerState(params: {
  playerKite: KitePhysicsState;
  modelId: KiteModelId;
  kiteName: string;
  customization: KiteCustomizationConfig;
  rabiolaMeters: number;
  cutParamPlayer: number;
  cutSeq: number;
}): CutKiteEntityState {
  const { playerKite, modelId, kiteName, customization, rabiolaMeters, cutParamPlayer, cutSeq } = params;
  const { normalizedCutParam, trailingKiteMeters } = computeCutLineSegments(
    playerKite.lineLength,
    cutParamPlayer,
  );
  const initSpeed = Math.hypot(playerKite.vx, playerKite.vy, playerKite.vz);
  const invSpd = initSpeed > 1e-4 ? 1 / initSpeed : 1;
  return {
    cutId: `player-cut-${cutSeq}`,
    botId: 'player',
    botName: 'Você',
    modelId,
    kiteName,
    customization: cloneCustomization(customization),
    rabiolaMeters: Math.max(0, rabiolaMeters),
    x: playerKite.x,
    y: playerKite.y,
    z: playerKite.z,
    vx: playerKite.vx,
    vy: playerKite.vy,
    vz: playerKite.vz,
    yaw: playerKite.yaw,
    pitch: playerKite.pitch,
    roll: playerKite.roll,
    cutElapsed: 0,
    hasLanded: false,
    collected: false,
    swayPhase: (cutSeq * 1.37) % (Math.PI * 2),
    ageAfterLanding: 0,
    fromPlayer: true,
    cutParamU: normalizedCutParam,
    trailingLineMeters: trailingKiteMeters,
    hookedToPlayer: false,
    cutInitSpeed: initSpeed,
    cutInitDirX: initSpeed > 0.5 ? playerKite.vx * invSpd : 0,
    cutInitDirY: initSpeed > 0.5 ? playerKite.vy * invSpd : 0,
    cutInitDirZ: initSpeed > 0.5 ? playerKite.vz * invSpd : 0,
  };
}

export const KITE_TAIL_LOCAL_OFFSET: Vec3 = { x: 0, y: -0.66, z: 0 };

/**
 * Rotates a local kite-space offset into world space using Three.js 'YXZ' Euler order
 * (R = Ry(yaw) * Rx(pitch) * Rz(roll)).
 */
export function rotateLocalToWorld(
  local: Vec3,
  yaw: number,
  pitch: number,
  roll: number,
): Vec3 {
  const c1 = Math.cos(pitch);
  const s1 = Math.sin(pitch);
  const c2 = Math.cos(yaw);
  const s2 = Math.sin(yaw);
  const c3 = Math.cos(roll);
  const s3 = Math.sin(roll);

  const m00 = c2 * c3 + s2 * s1 * s3;
  const m01 = -c2 * s3 + s2 * s1 * c3;
  const m02 = s2 * c1;
  const m10 = c1 * s3;
  const m11 = c1 * c3;
  const m12 = -s1;
  const m20 = -s2 * c3 + c2 * s1 * s3;
  const m21 = s2 * s3 + c2 * s1 * c3;
  const m22 = c2 * c1;

  return {
    x: m00 * local.x + m01 * local.y + m02 * local.z,
    y: m10 * local.x + m11 * local.y + m12 * local.z,
    z: m20 * local.x + m21 * local.y + m22 * local.z,
  };
}

/**
 * Inverse of rotateLocalToWorld (transpose of orthonormal R) converting a world offset
 * from the kite center into local kite coordinates.
 */
export function worldToLocalOffset(
  worldOffset: Vec3,
  yaw: number,
  pitch: number,
  roll: number,
): Vec3 {
  const c1 = Math.cos(pitch);
  const s1 = Math.sin(pitch);
  const c2 = Math.cos(yaw);
  const s2 = Math.sin(yaw);
  const c3 = Math.cos(roll);
  const s3 = Math.sin(roll);

  const m00 = c2 * c3 + s2 * s1 * s3;
  const m01 = -c2 * s3 + s2 * s1 * c3;
  const m02 = s2 * c1;
  const m10 = c1 * s3;
  const m11 = c1 * c3;
  const m12 = -s1;
  const m20 = -s2 * c3 + c2 * s1 * s3;
  const m21 = s2 * s3 + c2 * s1 * c3;
  const m22 = c2 * c1;

  return {
    x: m00 * worldOffset.x + m10 * worldOffset.y + m20 * worldOffset.z,
    y: m01 * worldOffset.x + m11 * worldOffset.y + m21 * worldOffset.z,
    z: m02 * worldOffset.x + m12 * worldOffset.y + m22 * worldOffset.z,
  };
}

export function getHookedKiteAttachWorld(
  kitePos: Vec3,
  yaw: number,
  pitch: number,
  roll: number,
  attachMode: 'rabiola' | 'kite_body' = 'rabiola',
  localAttachOffset?: Vec3,
): Vec3 {
  const local =
    attachMode === 'kite_body' && localAttachOffset
      ? localAttachOffset
      : KITE_TAIL_LOCAL_OFFSET;
  const rot = rotateLocalToWorld(local, yaw, pitch, roll);
  return {
    x: kitePos.x + rot.x,
    y: kitePos.y + rot.y,
    z: kitePos.z + rot.z,
  };
}

const KITE_BODY_LOCAL_SEGMENTS: ReadonlyArray<[Vec3, Vec3]> = [
  // Spine (bottom tip -> top bico)
  [
    { x: 0, y: -0.66, z: 0 },
    { x: 0, y: 0.66, z: 0 },
  ],
  // Upper spar (left wing -> right wing)
  [
    { x: -0.44, y: 0.29, z: -0.05 },
    { x: 0.44, y: 0.29, z: -0.05 },
  ],
  // Lower spar
  [
    { x: -0.42, y: -0.05, z: -0.05 },
    { x: 0.42, y: -0.05, z: -0.05 },
  ],
  // Side outlines
  [
    { x: -0.44, y: 0.29, z: -0.05 },
    { x: 0, y: -0.66, z: 0 },
  ],
  [
    { x: 0.44, y: 0.29, z: -0.05 },
    { x: 0, y: -0.66, z: 0 },
  ],
];

export interface KiteBodyCrossingMatch extends ClosestLineMatch {
  localAttachOffset: Vec3;
}

/**
 * Finds the exact closest point where the player's line crosses the 3D kite body frame,
 * returning both the world contact point and its local offset on the kite.
 */
export function findLineToKiteBodyCrossing(
  playerLinePos: Float32Array,
  playerStartNode: number,
  playerNodeCount: number,
  kitePos: Vec3,
  yaw: number,
  pitch: number,
  roll: number,
): KiteBodyCrossingMatch | null {
  const spanA = playerNodeCount - 1 - playerStartNode;
  if (spanA < 2) return null;

  let bestDistSq = Infinity;
  let bestParamA = 0.5;
  let bestPtA: Vec3 = { x: 0, y: 0, z: 0 };
  let bestPtB: Vec3 = { x: 0, y: 0, z: 0 };
  let bestDirA: Vec3 = { x: 0, y: 1, z: 0 };
  let bestDirB: Vec3 = { x: 0, y: 1, z: 0 };
  let bestLocalB: Vec3 = { x: 0, y: 0, z: 0 };

  for (let s = 0; s < KITE_BODY_LOCAL_SEGMENTS.length; s++) {
    const [la, lb] = KITE_BODY_LOCAL_SEGMENTS[s];
    const waRot = rotateLocalToWorld(la, yaw, pitch, roll);
    const wbRot = rotateLocalToWorld(lb, yaw, pitch, roll);
    const p2x = kitePos.x + waRot.x;
    const p2y = kitePos.y + waRot.y;
    const p2z = kitePos.z + waRot.z;
    const q2x = kitePos.x + wbRot.x;
    const q2y = kitePos.y + wbRot.y;
    const q2z = kitePos.z + wbRot.z;

    const lenB = Math.hypot(q2x - p2x, q2y - p2y, q2z - p2z) || 1;
    const dirB: Vec3 = {
      x: (q2x - p2x) / lenB,
      y: (q2y - p2y) / lenB,
      z: (q2z - p2z) / lenB,
    };

    for (let i = playerStartNode; i < playerNodeCount - 1; i++) {
      const i0 = i * 3;
      const i1 = (i + 1) * 3;
      const p1x = playerLinePos[i0];
      const p1y = playerLinePos[i0 + 1];
      const p1z = playerLinePos[i0 + 2];
      const q1x = playerLinePos[i1];
      const q1y = playerLinePos[i1 + 1];
      const q1z = playerLinePos[i1 + 2];

      const res = closestSegmentPair3D(
        p1x,
        p1y,
        p1z,
        q1x,
        q1y,
        q1z,
        p2x,
        p2y,
        p2z,
        q2x,
        q2y,
        q2z,
      );
      if (res.distSq < bestDistSq) {
        const uA = (i - playerStartNode + res.t1) / spanA;
        if (
          uA < RABIOLA_SNAG_CONSTANTS.minLineParamU ||
          uA > RABIOLA_SNAG_CONSTANTS.maxLineParamU
        ) {
          continue;
        }
        bestDistSq = res.distSq;
        bestParamA = uA;
        bestPtA = res.c1;
        bestPtB = res.c2;
        const lenA = Math.hypot(q1x - p1x, q1y - p1y, q1z - p1z) || 1;
        bestDirA = {
          x: (q1x - p1x) / lenA,
          y: (q1y - p1y) / lenA,
          z: (q1z - p1z) / lenA,
        };
        bestDirB = dirB;
        bestLocalB = {
          x: la.x + (lb.x - la.x) * res.t2,
          y: la.y + (lb.y - la.y) * res.t2,
          z: la.z + (lb.z - la.z) * res.t2,
        };
      }
    }
  }

  if (!Number.isFinite(bestDistSq)) return null;
  return {
    dist: Math.sqrt(bestDistSq),
    paramA: bestParamA,
    paramB: 0,
    ptA: bestPtA,
    ptB: bestPtB,
    dirA: bestDirA,
    dirB: bestDirB,
    localAttachOffset: bestLocalB,
  };
}

/**
 * Finds the closest point on a 3D polyline to an arbitrary point P.
 */
function closestPointOnPolyline(
  px: number,
  py: number,
  pz: number,
  linePos: Float32Array,
  startNode: number,
  nodeCount: number,
): { distSq: number; pt: Vec3 } {
  let bestDistSq = Infinity;
  let bestPt: Vec3 = { x: px, y: py, z: pz };
  for (let i = startNode; i < nodeCount - 1; i++) {
    const i0 = i * 3;
    const i1 = (i + 1) * 3;
    const ax = linePos[i0];
    const ay = linePos[i0 + 1];
    const az = linePos[i0 + 2];
    const bx = linePos[i1];
    const by = linePos[i1 + 1];
    const bz = linePos[i1 + 2];
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    const t = abLenSq > 1e-6
      ? clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq, 0, 1)
      : 0;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const cz = az + abz * t;
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestPt = { x: cx, y: cy, z: cz };
    }
  }
  return { distSq: bestDistSq, pt: bestPt };
}

/**
 * Enforces strict hanging-below-attachment and non-clipping radial clearance
 * around the holding line for an aparada kite hooked via rabiola.
 */
export function enforceHookedRabiolaConstraints(
  cut: CutKiteEntityState,
  attachKnot: Vec3,
  playerLinePos: Float32Array,
  playerStartNode: number,
  playerNodeCount: number,
  groundHeightFn: (x: number, z: number) => number,
  dt = 0.016,
  minLineClearance = 0.62,
): void {
  if (!cut.hookedToPlayer || cut.attachMode !== 'rabiola') return;

  const minAirY = groundHeightFn(cut.x, cut.z) + 0.45;
  const minDrop = Math.max(0.42, (cut.aparoHangDrop ?? 0.72) * 0.52);
  const maxAllowedY = Math.max(minAirY, attachKnot.y - minDrop);
  if (cut.y > maxAllowedY) {
    const excess = cut.y - maxAllowedY;
    // If far above the attachment knot (e.g. just transferred from a high cruzo), glide smoothly
    // downward rather than teleporting in a single frame; otherwise strictly clamp below the knot.
    const maxStepDrop = Math.max(0.18, 6.2 * Math.max(0.008, dt));
    if (excess > 1.25) {
      cut.y -= Math.min(excess, maxStepDrop);
      cut.vy = Math.max(-7.5, Math.min(cut.vy, -2.8));
    } else {
      cut.y = maxAllowedY;
      if (cut.vy > 0) cut.vy = 0;
    }
  }

  if (playerNodeCount - playerStartNode >= 2) {
    const near = closestPointOnPolyline(
      cut.x,
      cut.y,
      cut.z,
      playerLinePos,
      playerStartNode,
      playerNodeCount,
    );
    const dist = Math.sqrt(near.distSq);
    if (dist < minLineClearance) {
      let rx = cut.x - near.pt.x;
      let ry = Math.min(0, cut.y - near.pt.y); // Prefer radial push outward/downward, never upward above knot
      let rz = cut.z - near.pt.z;
      let rLen = Math.hypot(rx, ry, rz);
      if (rLen < 1e-4) {
        const ang = cut.aparoOrbitAngle ?? cut.swayPhase;
        rx = Math.cos(ang);
        ry = 0;
        rz = Math.sin(ang);
        rLen = 1;
      }
      rx /= rLen;
      ry /= rLen;
      rz /= rLen;
      const needed = minLineClearance - dist;
      const maxPush = Math.max(0.18, 8.5 * Math.max(0.008, dt));
      const push = Math.min(needed, maxPush);
      cut.x += rx * push;
      if (cut.y <= maxAllowedY + 1.25) {
        cut.y = Math.min(maxAllowedY, Math.max(minAirY, cut.y + ry * push));
      } else {
        cut.y = Math.max(minAirY, cut.y + ry * push);
      }
      cut.z += rz * push;

      const vn = cut.vx * rx + cut.vy * ry + cut.vz * rz;
      if (vn < 0) {
        cut.vx -= rx * vn;
        cut.vy -= ry * vn;
        cut.vz -= rz * vn;
      }
    }
  }
}

/**
 * Simulates both hooked (aparada) kite motion and unhooked (avoada) post-cut glide & descent.
 * - Avoaada when moving at cut: preserves real pre-cut momentum ("embalo") for ~0.55s
 *   with velocity-aligned bico and natural forward darting ("disparos"), then loses lift gradually.
 * - Avoaada when stationary at cut: enters gentle wind glide-fall immediately with zero artificial kick.
 */
export function stepCutKiteGlideFall(
  cut: CutKiteEntityState,
  wind: { x: number; y: number; z: number },
  dt: number,
  groundHeightFn: (x: number, z: number) => number,
): void {
  if (cut.collected) return;

  if (cut.hookedToPlayer) {
    cut.cutElapsed += dt;
    cut.hasLanded = false;

    const relVx = wind.x - cut.vx;
    const relVz = wind.z - cut.vz;
    const isRabHang = cut.attachMode === 'rabiola';
    const ax = relVx * (isRabHang ? 0.25 : 0.42) - cut.vx * (isRabHang ? 0.65 : 0.45);
    const az = relVz * (isRabHang ? 0.25 : 0.42) - cut.vz * (isRabHang ? 0.65 : 0.45);
    const ay = -5.4 * (isRabHang ? 0.34 : 0.18) + wind.y * 0.1 - cut.vy * 0.72;

    cut.vx += ax * dt;
    cut.vy += ay * dt;
    cut.vz += az * dt;

    const speed = Math.hypot(cut.vx, cut.vy, cut.vz);
    if (speed > 13.5) {
      const s = 13.5 / speed;
      cut.vx *= s;
      cut.vy *= s;
      cut.vz *= s;
    }

    cut.x += cut.vx * dt;
    cut.y += cut.vy * dt;
    cut.z += cut.vz * dt;

    if (cut.x < CRUZO_CONSTANTS.playableMinX) {
      cut.x = CRUZO_CONSTANTS.playableMinX;
      cut.vx = Math.abs(cut.vx) * 0.35;
    } else if (cut.x > CRUZO_CONSTANTS.playableMaxX) {
      cut.x = CRUZO_CONSTANTS.playableMaxX;
      cut.vx = -Math.abs(cut.vx) * 0.35;
    }
    if (cut.z < CRUZO_CONSTANTS.playableMinZ) {
      cut.z = CRUZO_CONSTANTS.playableMinZ;
      cut.vz = Math.abs(cut.vz) * 0.35;
    } else if (cut.z > CRUZO_CONSTANTS.playableMaxZ) {
      cut.z = CRUZO_CONSTANTS.playableMaxZ;
      cut.vz = -Math.abs(cut.vz) * 0.35;
    }

    const minAirY = groundHeightFn(cut.x, cut.z) + 0.48;
    if (cut.y < minAirY) {
      cut.y = minAirY;
      cut.vy = Math.max(0, cut.vy);
    }

    if (isRabHang && cut.aparoAnchorY !== undefined) {
      const minDrop = Math.max(0.42, (cut.aparoHangDrop ?? 0.72) * 0.52);
      const maxHangY = Math.max(minAirY, cut.aparoAnchorY - minDrop);
      if (cut.y > maxHangY && cut.y - maxHangY <= 1.25) {
        cut.y = maxHangY;
        if (cut.vy > 0) cut.vy = 0;
      }
    }
    return;
  }

  if (cut.hasLanded) {
    cut.ageAfterLanding += dt;
    const floorY = groundHeightFn(cut.x, cut.z) + 0.24;
    cut.y = floorY;
    cut.vx = 0;
    cut.vy = 0;
    cut.vz = 0;
    return;
  }

  cut.cutElapsed += dt;

  // Preserve real pre-cut momentum ("embalo") if the kite was moving when severed
  const initSpd = cut.cutInitSpeed ?? 0;
  const hasEmbalo = initSpd > 1.2;
  const embaloWeight = hasEmbalo ? clamp(1 - (cut.cutElapsed - 0.46) / 0.38, 0, 1) : 0;

  // Phase 1 (~0..0.55s when moving): preserve pre-cut momentum + subtle forward aerodynamic dart ("disparo").
  // Phase 2: gradually lose lift and glide slowly down under wind & gravity.
  const decayStart = hasEmbalo ? 0.58 : 0.15;
  const liftDecayT = clamp((cut.cutElapsed - decayStart) / 2.25, 0, 1);
  const residualLiftRatio = (0.94 - liftDecayT * 0.28) * (1 - embaloWeight * 0.08) + embaloWeight * 0.08;
  const gravity = 5.4;

  const relVx = wind.x - cut.vx;
  const relVz = wind.z - cut.vz;

  const swayArg = cut.cutElapsed * 2.15 + cut.swayPhase;
  const leafSwayX = Math.sin(swayArg) * 1.35 * (1 - embaloWeight * 0.75);
  const leafSwayZ = Math.cos(swayArg * 0.82) * 0.8 * (1 - embaloWeight * 0.75);

  // Subtle aerodynamic forward glide push along instant velocity vector during initial embalo
  const curSpeed = Math.hypot(cut.vx, cut.vy, cut.vz);
  let dartX = 0;
  let dartY = 0;
  let dartZ = 0;
  if (embaloWeight > 0.05 && curSpeed > 1.0) {
    const dartAccel = 0.75 * embaloWeight;
    dartX = (cut.vx / curSpeed) * dartAccel;
    dartY = (cut.vy / curSpeed) * dartAccel * 0.7;
    dartZ = (cut.vz / curSpeed) * dartAccel;
  }

  const windCoupling = 0.76 * (1 - embaloWeight * 0.82);
  const linDrag = 0.62 * (1 - embaloWeight * 0.58);
  const ax = relVx * windCoupling + leafSwayX - cut.vx * linDrag + dartX;
  const az = relVz * windCoupling + leafSwayZ - cut.vz * linDrag + dartZ;

  // Preserve dive/climb momentum during embalo; gently cap sink rate once lift fades
  const sinkDragMag = (cut.vy < 0 ? 1.3 : 1.05) * (1 - embaloWeight * 0.72);
  const sinkDrag = -cut.vy * sinkDragMag;
  const ay =
    -gravity * (1 - residualLiftRatio) * (1 - embaloWeight * 0.55) +
    wind.y * 0.2 * (1 - embaloWeight * 0.6) +
    sinkDrag +
    dartY;

  cut.vx += ax * dt;
  cut.vy += ay * dt;
  cut.vz += az * dt;

  // Allow fast pre-cut embalo speed initially, tapering back to gentle glide terminal speed
  const maxHorizSpeed = 6.8 + embaloWeight * Math.max(0, initSpd - 6.8);
  const horizSpeed = Math.hypot(cut.vx, cut.vz);
  if (horizSpeed > maxHorizSpeed) {
    const s = maxHorizSpeed / horizSpeed;
    cut.vx *= s;
    cut.vz *= s;
  }
  const minVy = -1.85 - embaloWeight * 8.0;
  const maxVy = 3.2 + embaloWeight * 7.0;
  if (cut.vy < minVy) {
    cut.vy = minVy;
  } else if (cut.vy > maxVy) {
    cut.vy = maxVy;
  }

  cut.x += cut.vx * dt;
  cut.y += cut.vy * dt;
  cut.z += cut.vz * dt;

  // Keep cut kite within walkable bounds so it remains recoverable
  if (cut.x < CRUZO_CONSTANTS.playableMinX) {
    cut.x = CRUZO_CONSTANTS.playableMinX;
    cut.vx = Math.abs(cut.vx) * 0.4;
  } else if (cut.x > CRUZO_CONSTANTS.playableMaxX) {
    cut.x = CRUZO_CONSTANTS.playableMaxX;
    cut.vx = -Math.abs(cut.vx) * 0.4;
  }
  if (cut.z < CRUZO_CONSTANTS.playableMinZ) {
    cut.z = CRUZO_CONSTANTS.playableMinZ;
    cut.vz = Math.abs(cut.vz) * 0.4;
  } else if (cut.z > CRUZO_CONSTANTS.playableMaxZ) {
    cut.z = CRUZO_CONSTANTS.playableMaxZ;
    cut.vz = -Math.abs(cut.vz) * 0.4;
  }

  // Visual orientation: during embalo / forward motion, point bico toward velocity direction (rabiola trails behind);
  // as lift fades, transition smoothly into natural fluttering leaf-glide descent.
  const rotBlend = 1 - Math.exp(-(3.8 + embaloWeight * 4.5) * dt);
  if (embaloWeight > 0.12 && curSpeed > 1.1) {
    const dirX = cut.vx / curSpeed;
    const dirY = cut.vy / curSpeed;
    const dirZ = cut.vz / curSpeed;
    const targetYaw = Math.atan2(dirX, dirZ);
    const targetPitch = Math.acos(clamp(dirY, -0.96, 0.96));
    const yawDiff = Math.atan2(
      Math.sin(targetYaw - cut.yaw),
      Math.cos(targetYaw - cut.yaw),
    );
    cut.yaw += yawDiff * rotBlend;
    cut.pitch += (targetPitch - cut.pitch) * rotBlend;
    const targetRoll = Math.sin(swayArg * 1.35) * 0.24;
    cut.roll += (targetRoll - cut.roll) * rotBlend;
  } else {
    const targetRoll = Math.sin(swayArg) * 0.48;
    const targetPitch = 0.65 + liftDecayT * 0.48 + Math.cos(swayArg * 1.3) * 0.14;
    cut.roll += (targetRoll - cut.roll) * rotBlend;
    cut.pitch += (targetPitch - cut.pitch) * rotBlend;
    cut.yaw += Math.sin(swayArg * 0.7) * 0.55 * dt;
  }

  const floorY = groundHeightFn(cut.x, cut.z) + 0.24;
  if (cut.y <= floorY) {
    cut.y = floorY;
    cut.vx = 0;
    cut.vy = 0;
    cut.vz = 0;
    cut.pitch = 1.28;
    cut.roll = Math.sin(cut.swayPhase) * 0.25;
    cut.hasLanded = true;
  }
}

export function canRecoverCutKite(
  cut: CutKiteEntityState,
  playerPos: Vec3,
): boolean {
  if (cut.collected) return false;
  const dx = cut.x - playerPos.x;
  const dz = cut.z - playerPos.z;
  const horiz = Math.hypot(dx, dz);
  const vert = Math.abs(cut.y - (playerPos.y + 1.0));
  return (
    horiz <= CRUZO_CONSTANTS.pickupRadiusHoriz &&
    vert <= CRUZO_CONSTANTS.pickupRadiusVert
  );
}

// === RABIOLA SNAG, DRAG & APARO PHYSICS ===

export const RABIOLA_SNAG_CONSTANTS = {
  engageDistanceM: 1.25, // Closest 3D polyline distance between player line and rabiola spine
  breakDistanceM: 3.35, // Distance beyond which unhooked/live bot rabiola slips off
  minSnagBeforeCutSec: 0.85, // Physical tangle/wrap must stabilize before cutting can complete
  autoReleaseSec: 4.8, // Auto-release timeout for live bot rabiola drag
  voadaAparoReleaseSec: 6.5, // Idle slack timeout for cut kite hooked to line (never releases while reeling)
  rabiolaBotDurabilityMult: 0.42, // Easier bot line cut while bot's rabiola is snagged
  reSnagCooldownSec: 1.4, // Prevents instant re-hook immediately after auto-release
  minLineParamU: 0.06,
  maxLineParamU: 0.96,
  minRabiolaParamU: 0.08,
  maxRabiolaParamU: 0.96,
};

export type RabiolaSnagMode = 'bot_flying' | 'cut_voada';

export interface RabiolaSnagState {
  active: boolean;
  mode: RabiolaSnagMode | null;
  targetId: string | null; // botId for 'bot_flying', cutId for 'cut_voada'
  targetName: string | null;
  attachMode: 'rabiola' | 'kite_body';
  localAttachOffset: Vec3;
  sLine: number;
  sRabiola: number;
  contactPoint: Vec3;
  hookNormalLine: Vec3;
  hookNormalRabiola: Vec3;
  elapsedSec: number;
  idleSlackSec: number;
  initialDistanceM: number;
  aparoProgress: number; // 0..1 proximity/reeling progress toward player
  botCutDamage: number; // 0..1 abrasion when directly hooking/cutting a flying kite body
  picotadaFriction: number; // 0..1 accumulated friction on caught rabiola fitinha/spine
  caughtLoopParam: number | null;
  relativeSlideSpeed: number;
  hookTension: number;
  hasPrevContact: boolean;
  prevContactPoint: Vec3;
  hasPrevLineKnot: boolean;
  prevLineKnot: Vec3;
  lineKnotVel: Vec3;
  cooldownTimer: number;
  lastReleasedTargetId: string | null;
}

export function createInitialRabiolaSnagState(): RabiolaSnagState {
  return {
    active: false,
    mode: null,
    targetId: null,
    targetName: null,
    attachMode: 'rabiola',
    localAttachOffset: { ...KITE_TAIL_LOCAL_OFFSET },
    sLine: 0.5,
    sRabiola: 0.5,
    contactPoint: { x: 0, y: 0, z: 0 },
    hookNormalLine: { x: 0, y: 1, z: 0 },
    hookNormalRabiola: { x: 0, y: -1, z: 0 },
    elapsedSec: 0,
    idleSlackSec: 0,
    initialDistanceM: 12,
    aparoProgress: 0,
    botCutDamage: 0,
    picotadaFriction: 0,
    caughtLoopParam: null,
    relativeSlideSpeed: 0,
    hookTension: 0.25,
    hasPrevContact: false,
    prevContactPoint: { x: 0, y: 0, z: 0 },
    hasPrevLineKnot: false,
    prevLineKnot: { x: 0, y: 0, z: 0 },
    lineKnotVel: { x: 0, y: 0, z: 0 },
    cooldownTimer: 0,
    lastReleasedTargetId: null,
  };
}

export function resetRabiolaSnagState(state: RabiolaSnagState): void {
  state.active = false;
  state.mode = null;
  state.targetId = null;
  state.targetName = null;
  state.attachMode = 'rabiola';
  state.localAttachOffset = { ...KITE_TAIL_LOCAL_OFFSET };
  state.elapsedSec = 0;
  state.idleSlackSec = 0;
  state.initialDistanceM = 12;
  state.aparoProgress = 0;
  state.botCutDamage = 0;
  state.picotadaFriction = 0;
  state.caughtLoopParam = null;
  state.relativeSlideSpeed = 0;
  state.hookTension = 0.25;
  state.hasPrevContact = false;
  state.hasPrevLineKnot = false;
  state.lineKnotVel = { x: 0, y: 0, z: 0 };
}

export type RabiolaSnagCandidate =
  | {
      mode: 'bot_flying';
      targetId: string; // botId
      targetName: string;
      botLineId: string;
      botKite: KitePhysicsState;
      rabiolaPositions: Float32Array;
      rabiolaCount: number;
    }
  | {
      mode: 'cut_voada';
      targetId: string; // cutId
      targetName: string;
      cutKite: CutKiteEntityState;
      rabiolaPositions: Float32Array;
      rabiolaCount: number;
    };

export interface RabiolaSnagResult {
  active: boolean;
  mode: RabiolaSnagMode | null;
  targetId: string | null;
  targetName: string | null;
  playerPin: LineCruzoPin | null;
  rabiolaPin: RabiolaSnagPin | null;
  aparoProgress: number;
  remainingSec: number;
  aparoCapturedCutId: string | null;
  snagBotCutId: string | null;
  snagBotCutParam?: number | null;
  rabiolaPicotadaTargetId?: string | null;
  rabiolaPicotadaParamU?: number | null;
  rabiolaPicotadaPoint?: Vec3 | null;
  justReleased: boolean;
  durabilityOverrideBotId: string | null;
  durabilityOverrideMult: number;
}

export function findLineToRabiolaCrossing(
  playerLinePos: Float32Array,
  playerStartNode: number,
  playerNodeCount: number,
  rabiolaPositions: Float32Array,
  rabiolaCount: number,
): ClosestLineMatch | null {
  return findClosestPolylineCrossing(
    playerLinePos,
    playerStartNode,
    playerNodeCount,
    rabiolaPositions,
    0,
    rabiolaCount,
    RABIOLA_SNAG_CONSTANTS.minLineParamU,
    RABIOLA_SNAG_CONSTANTS.maxLineParamU,
    RABIOLA_SNAG_CONSTANTS.minRabiolaParamU,
    RABIOLA_SNAG_CONSTANTS.maxRabiolaParamU,
  );
}

/**
 * Evaluates and solves physical interaction between the player's flying line
 * and bot/voada rabiolas:
 *  - 'cut_voada': hooks into trailing rabiola, physically tows the cut kite, and completes aparo.
 *  - 'bot_flying': hooks into live bot rabiola, drags the bot kite against wind & tension,
 *    and lowers bot durability temporarily so cutting is easier.
 *  - Auto-releases cleanly after a short duration so rabiolas never remain stuck.
 */
export function samplePolylineAtParam(
  pos: Float32Array,
  startNode: number,
  nodeCount: number,
  paramU: number,
): { point: Vec3; tangent: Vec3 } {
  const span = Math.max(1, nodeCount - 1 - startNode);
  const clampedU = clamp(paramU, 0, 1);
  const fIdx = startNode + clampedU * span;
  const i0 = clamp(Math.floor(fIdx), startNode, Math.max(startNode, nodeCount - 2));
  const i1 = Math.min(nodeCount - 1, i0 + 1);
  const alpha = clamp(fIdx - i0, 0, 1);

  const p0 = i0 * 3;
  const p1 = i1 * 3;
  const x = pos[p0] + (pos[p1] - pos[p0]) * alpha;
  const y = pos[p0 + 1] + (pos[p1 + 1] - pos[p0 + 1]) * alpha;
  const z = pos[p0 + 2] + (pos[p1 + 2] - pos[p0 + 2]) * alpha;

  const dx = pos[p1] - pos[p0];
  const dy = pos[p1 + 1] - pos[p0 + 1];
  const dz = pos[p1 + 2] - pos[p0 + 2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return {
    point: { x, y, z },
    tangent: { x: dx / len, y: dy / len, z: dz / len },
  };
}

/**
 * Transfers an active live-bot rabiola snag seamlessly onto the newly severed
 * CutKiteEntityState so the cut kite remains physically hooked & coiled on the
 * player's line until reeled in with the carretilha.
 */
export function transferSnagToCutKite(
  snag: RabiolaSnagState,
  cut: CutKiteEntityState,
  playerPos?: Vec3,
): void {
  snag.active = true;
  snag.mode = 'cut_voada';
  snag.targetId = cut.cutId;
  snag.targetName = cut.kiteName;
  snag.elapsedSec = 0;
  snag.idleSlackSec = 0;
  snag.botCutDamage = 0;
  snag.aparoProgress = 0;
  snag.hasPrevLineKnot = false;
  snag.lineKnotVel = { x: 0, y: 0, z: 0 };
  const refX = playerPos ? playerPos.x : snag.contactPoint.x;
  const refY = playerPos ? playerPos.y + 1.0 : snag.contactPoint.y;
  const refZ = playerPos ? playerPos.z : snag.contactPoint.z;
  snag.initialDistanceM = Math.max(
    4.0,
    Math.hypot(cut.x - refX, cut.y - refY, cut.z - refZ),
  );
  cut.hookedToPlayer = true;
  cut.hasLanded = false;
  cut.attachMode = snag.attachMode;
  cut.localAttachOffset = { ...snag.localAttachOffset };
}

export interface StepRabiolaSnagOptions {
  playerPos?: Vec3;
  playerReelingIn?: boolean;
  wind?: Vec3;
}

/**
 * Evaluates and solves physical interaction between the player's flying line
 * and bot/voada rabiolas:
 *  - Touching a bot rabiola first hooks and tangles ("embola") without instant cut.
 *  - 'bot_flying': drags the bot kite against wind & tension; cutting requires
 *    established entanglement (>= minSnagBeforeCutSec) + active pull/contest.
 *  - 'cut_voada': stays physically hooked to the player's line via its rabiola;
 *    reeling in with the carretilha progressively brings it closer along the line
 *    corridor and collects automatically once within reach of the player.
 */
export function stepRabiolaSnagSystem(
  snag: RabiolaSnagState,
  _cruzo: CruzoContactState,
  playerKite: KitePhysicsState,
  playerLinePos: Float32Array,
  playerStartNode: number,
  playerNodeCount: number,
  _playerLineId: string,
  candidates: readonly RabiolaSnagCandidate[],
  dt: number,
  options?: StepRabiolaSnagOptions,
): RabiolaSnagResult {
  if (snag.cooldownTimer > 0) {
    snag.cooldownTimer = Math.max(0, snag.cooldownTimer - dt);
    if (snag.cooldownTimer === 0) {
      snag.lastReleasedTargetId = null;
    }
  }

  const inactiveResult = (justReleased = false): RabiolaSnagResult => ({
    active: false,
    mode: null,
    targetId: null,
    targetName: null,
    playerPin: null,
    rabiolaPin: null,
    aparoProgress: 0,
    remainingSec: 0,
    aparoCapturedCutId: null,
    snagBotCutId: null,
    justReleased,
    durabilityOverrideBotId: null,
    durabilityOverrideMult: 1.0,
  });

  if (playerKite.mode !== 'flying' || dt <= 0) {
    resetRabiolaSnagState(snag);
    return inactiveResult(false);
  }

  const pHandIdx = Math.max(0, playerStartNode) * 3;
  const playerAnchorX = playerLinePos[pHandIdx] ?? playerKite.x;
  const playerAnchorY = playerLinePos[pHandIdx + 1] ?? 1.3;
  const playerAnchorZ = playerLinePos[pHandIdx + 2] ?? playerKite.z;
  const effectivePlayerPos: Vec3 = options?.playerPos ?? {
    x: playerAnchorX,
    y: Math.max(0, playerAnchorY - 1.3),
    z: playerAnchorZ,
  };
  const playerReelingIn = Boolean(options?.playerReelingIn || playerKite.reelVelocity > 0.08);

  const effectiveWind: Vec3 = options?.wind ?? { x: 1.4, y: 0.2, z: 2.6 };

  let matched: RabiolaSnagCandidate | null = null;
  let matchInfo: ClosestLineMatch | null = null;
  let matchedAttachMode: 'rabiola' | 'kite_body' = snag.attachMode;
  let matchedLocalOffset: Vec3 = { ...snag.localAttachOffset };

  if (snag.active && snag.targetId) {
    const current = candidates.find(
      (c) =>
        c.targetId === snag.targetId &&
        c.mode === snag.mode &&
        (c.mode === 'bot_flying'
          ? c.botKite.mode === 'flying'
          : !c.cutKite.collected),
    );
    if (current) {
      if (current.mode === 'cut_voada') {
        matched = current;
        matchedAttachMode = snag.attachMode;
        matchedLocalOffset = { ...snag.localAttachOffset };
        const lineSample = samplePolylineAtParam(
          playerLinePos,
          playerStartNode,
          playerNodeCount,
          snag.sLine,
        );
        const attachPt = getHookedKiteAttachWorld(
          current.cutKite,
          current.cutKite.yaw,
          current.cutKite.pitch,
          current.cutKite.roll,
          snag.attachMode,
          snag.localAttachOffset,
        );
        if (snag.attachMode === 'rabiola' && current.rabiolaCount >= 4) {
          const rabSample = samplePolylineAtParam(
            current.rabiolaPositions,
            0,
            current.rabiolaCount,
            snag.sRabiola,
          );
          matchInfo = {
            dist: Math.hypot(
              lineSample.point.x - rabSample.point.x,
              lineSample.point.y - rabSample.point.y,
              lineSample.point.z - rabSample.point.z,
            ),
            paramA: snag.sLine,
            paramB: snag.sRabiola,
            ptA: lineSample.point,
            ptB: rabSample.point,
            dirA: lineSample.tangent,
            dirB: rabSample.tangent,
          };
        } else {
          matchInfo = {
            dist: Math.hypot(
              lineSample.point.x - attachPt.x,
              lineSample.point.y - attachPt.y,
              lineSample.point.z - attachPt.z,
            ),
            paramA: snag.sLine,
            paramB: 0,
            ptA: lineSample.point,
            ptB: attachPt,
            dirA: lineSample.tangent,
            dirB: { x: 0, y: 1, z: 0 },
          };
        }
      } else if (snag.attachMode === 'rabiola' && current.rabiolaCount >= 4) {
        const m = findLineToRabiolaCrossing(
          playerLinePos,
          playerStartNode,
          playerNodeCount,
          current.rabiolaPositions,
          current.rabiolaCount,
        );
        if (m && m.dist <= RABIOLA_SNAG_CONSTANTS.breakDistanceM) {
          matched = current;
          matchInfo = m;
        }
      } else if (snag.attachMode === 'kite_body') {
        const kState = current.botKite;
        const mBody = findLineToKiteBodyCrossing(
          playerLinePos,
          playerStartNode,
          playerNodeCount,
          kState,
          kState.yaw,
          kState.pitch,
          kState.roll,
        );
        if (mBody && mBody.dist <= RABIOLA_SNAG_CONSTANTS.breakDistanceM) {
          matched = current;
          matchInfo = mBody;
        }
      }
    }
    if (!matched) {
      snag.lastReleasedTargetId = snag.targetId;
      snag.cooldownTimer = RABIOLA_SNAG_CONSTANTS.reSnagCooldownSec;
      resetRabiolaSnagState(snag);
      return inactiveResult(true);
    }
  }

  if (!matched) {
    let bestScore = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (snag.cooldownTimer > 0 && snag.lastReleasedTargetId === cand.targetId) {
        continue;
      }
      if (cand.mode === 'bot_flying' && cand.botKite.mode !== 'flying') continue;
      if (
        cand.mode === 'cut_voada' &&
        (cand.cutKite.collected || cand.cutKite.hasLanded)
      ) {
        continue;
      }

      const mRab =
        cand.rabiolaCount >= 4
          ? findLineToRabiolaCrossing(
              playerLinePos,
              playerStartNode,
              playerNodeCount,
              cand.rabiolaPositions,
              cand.rabiolaCount,
            )
          : null;

      const kObj = cand.mode === 'cut_voada' ? cand.cutKite : cand.botKite;
      const mBody = findLineToKiteBodyCrossing(
        playerLinePos,
        playerStartNode,
        playerNodeCount,
        kObj,
        kObj.yaw,
        kObj.pitch,
        kObj.roll,
      );

      const rabHit = mRab && mRab.dist <= RABIOLA_SNAG_CONSTANTS.engageDistanceM;
      const bodyMaxDist =
        cand.mode === 'cut_voada' ? RABIOLA_SNAG_CONSTANTS.engageDistanceM : 0.95;
      const bodyHit = mBody && mBody.dist <= bodyMaxDist;

      let chosenMatch: ClosestLineMatch | null = null;
      let chosenMode: 'rabiola' | 'kite_body' = 'rabiola';
      let chosenOffset: Vec3 = { ...KITE_TAIL_LOCAL_OFFSET };

      if (rabHit && (cand.mode === 'cut_voada' || !bodyHit || mRab!.dist <= mBody!.dist + 0.35)) {
        chosenMatch = mRab;
        chosenMode = 'rabiola';
        chosenOffset = { ...KITE_TAIL_LOCAL_OFFSET };
      } else if (bodyHit) {
        chosenMatch = mBody;
        chosenMode = 'kite_body';
        chosenOffset = { ...mBody!.localAttachOffset };
      }

      if (chosenMatch) {
        const score = cand.mode === 'cut_voada' ? chosenMatch.dist * 0.85 : chosenMatch.dist;
        if (score < bestScore) {
          bestScore = score;
          matched = cand;
          matchInfo = chosenMatch;
          matchedAttachMode = chosenMode;
          matchedLocalOffset = chosenOffset;
        }
      }
    }

    if (matched && matchInfo) {
      snag.active = true;
      snag.mode = matched.mode;
      snag.targetId = matched.targetId;
      snag.targetName = matched.targetName;
      snag.attachMode = matchedAttachMode;
      snag.localAttachOffset = { ...matchedLocalOffset };
      snag.sLine = matchInfo.paramA;
      snag.sRabiola = matchedAttachMode === 'rabiola' ? matchInfo.paramB : 0;
      snag.elapsedSec = 0;
      snag.idleSlackSec = 0;
      snag.aparoProgress = 0;
      snag.botCutDamage = 0;
      snag.picotadaFriction = 0;
      snag.caughtLoopParam = matchedAttachMode === 'rabiola' ? Math.round(matchInfo.paramB * 12) / 12 : null;
      snag.hasPrevContact = false;
      snag.hasPrevLineKnot = false;
      snag.lineKnotVel = { x: 0, y: 0, z: 0 };
      if (matched.mode === 'cut_voada') {
        matched.cutKite.hookedToPlayer = true;
        matched.cutKite.hasLanded = false;
        matched.cutKite.attachMode = matchedAttachMode;
        matched.cutKite.localAttachOffset = { ...matchedLocalOffset };
        snag.initialDistanceM = Math.max(
          4.0,
          Math.hypot(
            matched.cutKite.x - effectivePlayerPos.x,
            matched.cutKite.y - (effectivePlayerPos.y + 1.0),
            matched.cutKite.z - effectivePlayerPos.z,
          ),
        );
      }
    }
  }

  if (!matched || !matchInfo) {
    return inactiveResult(false);
  }

  snag.elapsedSec += dt;

  // Release handling:
  // - 'bot_flying': pure capture/entanglement; never auto-cuts or pops off on a fixed timer.
  //   Stays hooked until the lines physically separate past breakDistanceM.
  // - 'cut_voada': NEVER drops while reeling in or holding tension; only releases after prolonged idle slack.
  let remainingSec = 0;
  if (matched.mode === 'bot_flying') {
    remainingSec = 0;
  } else {
    if (playerReelingIn || playerKite.isPulling || playerKite.tension >= 0.28) {
      snag.idleSlackSec = 0;
    } else {
      snag.idleSlackSec += dt;
      if (snag.idleSlackSec >= RABIOLA_SNAG_CONSTANTS.voadaAparoReleaseSec) {
        matched.cutKite.hookedToPlayer = false;
        snag.lastReleasedTargetId = matched.targetId;
        snag.cooldownTimer = RABIOLA_SNAG_CONSTANTS.reSnagCooldownSec;
        resetRabiolaSnagState(snag);
        return inactiveResult(true);
      }
    }
    remainingSec = Math.max(
      0,
      RABIOLA_SNAG_CONSTANTS.voadaAparoReleaseSec - snag.idleSlackSec,
    );
  }

  // Update contact parameters along line & rabiola
  if (matched.mode === 'cut_voada') {
    if (playerReelingIn) {
      // Winding the carretilha pulls the tangled knot along the line toward the hand
      // and draws the rabiola tether shorter toward the kite.
      snag.sLine = Math.max(0.08, snag.sLine - dt * 0.14);
      if (snag.attachMode === 'rabiola') {
        snag.sRabiola = Math.max(0.06, snag.sRabiola - dt * 0.14);
      }
    }
  } else {
    const paramBlend = 1 - Math.exp(-13 * dt);
    snag.sLine += (matchInfo.paramA - snag.sLine) * paramBlend;
    if (snag.attachMode === 'rabiola') {
      // Allow rabiola to slide along the line and latch onto a fitinha loop without jumping rapidly
      if (snag.caughtLoopParam === null || Math.abs(matchInfo.paramB - snag.caughtLoopParam) > 0.11) {
        snag.caughtLoopParam = clamp(Math.round(matchInfo.paramB * 12) / 12, 0.12, 0.92);
      }
      const catchPull = Math.abs(matchInfo.paramB - snag.caughtLoopParam) < 0.06 ? 0.48 : 0.14;
      const targetRabU = matchInfo.paramB + (snag.caughtLoopParam - matchInfo.paramB) * catchPull;
      snag.sRabiola += (targetRabU - snag.sRabiola) * (1 - Math.exp(-7.5 * dt));
    }
  }

  const lineSample = samplePolylineAtParam(
    playerLinePos,
    playerStartNode,
    playerNodeCount,
    snag.sLine,
  );
  const knotPos = lineSample.point;

  if (snag.hasPrevLineKnot) {
    const invDt = 1 / Math.max(0.004, dt);
    snag.lineKnotVel = {
      x: clamp((knotPos.x - snag.prevLineKnot.x) * invDt, -22, 22),
      y: clamp((knotPos.y - snag.prevLineKnot.y) * invDt, -22, 22),
      z: clamp((knotPos.z - snag.prevLineKnot.z) * invDt, -22, 22),
    };
  } else {
    snag.lineKnotVel = { x: 0, y: 0, z: 0 };
  }
  snag.prevLineKnot = { ...knotPos };
  snag.hasPrevLineKnot = true;

  const tP = clamp(playerKite.tension + (playerKite.isPulling ? 0.25 : 0), 0.12, 1.25);
  const rabResistance =
    matched.mode === 'bot_flying'
      ? clamp(0.28 + matched.botKite.tension * 0.42, 0.22, 0.72)
      : 0.22;
  const weightLine = tP / (tP + rabResistance);

  let sharedX: number;
  let sharedY: number;
  let sharedZ: number;
  if (matched.mode === 'cut_voada') {
    // Live moving knot on the player's line (never frozen at an old sky coordinate!)
    sharedX = knotPos.x;
    sharedY = knotPos.y;
    sharedZ = knotPos.z;
  } else {
    const targetX = matchInfo.ptB.x + (matchInfo.ptA.x - matchInfo.ptB.x) * weightLine;
    const targetY = matchInfo.ptB.y + (matchInfo.ptA.y - matchInfo.ptB.y) * weightLine;
    const targetZ = matchInfo.ptB.z + (matchInfo.ptA.z - matchInfo.ptB.z) * weightLine;
    const knotBlend = snag.hasPrevContact ? 1 - Math.exp(-18 * dt) : 1;
    sharedX = snag.hasPrevContact
      ? snag.contactPoint.x + (targetX - snag.contactPoint.x) * knotBlend
      : targetX;
    sharedY = snag.hasPrevContact
      ? snag.contactPoint.y + (targetY - snag.contactPoint.y) * knotBlend
      : targetY;
    sharedZ = snag.hasPrevContact
      ? snag.contactPoint.z + (targetZ - snag.contactPoint.z) * knotBlend
      : targetZ;
  }

  const targetVx = matched.mode === 'bot_flying' ? matched.botKite.vx : matched.cutKite.vx;
  const targetVy = matched.mode === 'bot_flying' ? matched.botKite.vy : matched.cutKite.vy;
  const targetVz = matched.mode === 'bot_flying' ? matched.botKite.vz : matched.cutKite.vz;

  if (snag.hasPrevContact) {
    const moveDist = Math.hypot(
      sharedX - snag.prevContactPoint.x,
      sharedY - snag.prevContactPoint.y,
      sharedZ - snag.prevContactPoint.z,
    );
    const kiteRelSpeed = Math.hypot(
      playerKite.vx - targetVx,
      playerKite.vy - targetVy,
      playerKite.vz - targetVz,
    );
    snag.relativeSlideSpeed = moveDist / Math.max(0.004, dt) + kiteRelSpeed * 0.5;
  } else {
    snag.relativeSlideSpeed = 0.6;
  }

  snag.prevContactPoint = { x: sharedX, y: sharedY, z: sharedZ };
  snag.hasPrevContact = true;
  snag.contactPoint = { x: sharedX, y: sharedY, z: sharedZ };

  const lineDir = lineSample.tangent;
  let nx = lineDir.y * matchInfo.dirB.z - lineDir.z * matchInfo.dirB.y;
  let ny = lineDir.z * matchInfo.dirB.x - lineDir.x * matchInfo.dirB.z;
  let nz = lineDir.x * matchInfo.dirB.y - lineDir.y * matchInfo.dirB.x;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-4) {
    nx = 0;
    ny = 1;
    nz = 0;
  } else {
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
  }
  if (ny < -0.25) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }

  snag.hookNormalLine = { x: nx, y: ny, z: nz };
  snag.hookNormalRabiola = { x: -nx, y: -ny, z: -nz };

  const tangleTightness = clamp(
    0.42 +
      Math.min(0.32, snag.elapsedSec * 0.25) +
      (playerKite.isPulling ? 0.22 : 0) +
      (playerReelingIn ? 0.22 : 0),
    0.35,
    1.0,
  );

  let playerPin: LineCruzoPin = {
    paramU: snag.sLine,
    contactPoint: { ...snag.contactPoint },
    hookNormal: { ...snag.hookNormalLine },
    hookOffset: clamp((1 - weightLine) * 0.12 + 0.03, 0.02, 0.14),
    strength: 0.45,
    softBend: true,
  };

  const rabiolaPin: RabiolaSnagPin | null =
    snag.attachMode === 'rabiola'
      ? {
          paramU: snag.sRabiola,
          contactPoint: { ...snag.contactPoint },
          hookNormal: { ...snag.hookNormalRabiola },
          hookOffset: clamp(weightLine * 0.16 + 0.05, 0.05, 0.22),
          strength: 0.96,
          lineTangent: { ...lineDir },
          tangleTightness,
        }
      : null;

  const snagFactor =
    matched.mode === 'cut_voada'
      ? 1.0
      : clamp(1 - matchInfo.dist / RABIOLA_SNAG_CONSTANTS.breakDistanceM, 0.25, 1.0);

  // Player's line feels realistic snag load & velocity damping
  const playerDrag = (matched.mode === 'bot_flying' ? 1.25 : 0.68) * snagFactor;
  playerKite.vx *= Math.exp(-playerDrag * dt);
  playerKite.vz *= Math.exp(-playerDrag * dt);
  playerKite.tension = clamp(
    Math.max(playerKite.tension, (matched.mode === 'bot_flying' ? 0.42 : 0.34) * snagFactor),
    0.04,
    1.0,
  );

  if (matched.mode === 'bot_flying') {
    const bot = matched.botKite;
    const toLineX = sharedX - bot.x;
    const toLineY = sharedY - bot.y;
    const toLineZ = sharedZ - bot.z;
    const toPlayerX = playerAnchorX - bot.x;
    const toPlayerZ = playerAnchorZ - bot.z;
    const toPlayerLen = Math.hypot(toPlayerX, toPlayerZ) || 1;

    const pullForce =
      (playerKite.isPulling ? 7.6 : 4.2) *
      (0.55 + playerKite.tension * 0.85) *
      snagFactor;
    const resistInv = clamp(1 - rabResistance * 0.55, 0.45, 0.92);

    bot.vx +=
      ((playerKite.vx - bot.vx) * 1.8 +
        (toPlayerX / toPlayerLen) * pullForce * 0.65 +
        toLineX * 0.35 +
        bot.windX * 0.14) *
      resistInv *
      dt;
    bot.vy +=
      ((playerKite.vy - bot.vy) * 0.95 + toLineY * 0.18) *
      resistInv *
      dt;
    bot.vz +=
      ((playerKite.vz - bot.vz) * 1.8 +
        (toPlayerZ / toPlayerLen) * pullForce * 0.65 +
        toLineZ * 0.35 +
        bot.windZ * 0.14) *
      resistInv *
      dt;

    bot.roll += clamp((playerKite.vx - bot.vx) * 0.04, -0.35, 0.35) * dt * 3.0;
    bot.tension = clamp(Math.max(bot.tension, 0.48 * snagFactor), 0.05, 1.0);

    if (snag.attachMode === 'kite_body') {
      // Player physically hooked/aparou a flying bot's kite frame or cabresto!
      // Pulling/reeling saws the bridle and severs the bot's main line cleanly near the kite.
      snag.picotadaFriction = 0;
      const pullingContest =
        playerKite.isPulling ||
        playerReelingIn ||
        (snag.relativeSlideSpeed >= 0.85 && playerKite.tension >= 0.35);
      if (snag.elapsedSec >= 0.25 && pullingContest && matchInfo.dist <= 1.25) {
        const rates = computeLineDuelRates({
          playerLineId: _playerLineId,
          botLineId: matched.botLineId,
          playerTension: Math.max(0.55, playerKite.tension),
          botTension: bot.tension,
          playerPulling: playerKite.isPulling || playerReelingIn,
          botPulling: bot.isPulling,
          relativeSlideSpeed: Math.max(1.2, snag.relativeSlideSpeed),
          botDurabilityMult: 0.65,
        });
        snag.botCutDamage = Math.min(1.0, snag.botCutDamage + rates.botDamagePerSec * 1.45 * dt);
      } else {
        snag.botCutDamage = Math.max(0, snag.botCutDamage - 0.2 * dt);
      }

      if (snag.botCutDamage >= 1.0) {
        const cutTargetId = matched.targetId;
        const cutTargetName = matched.targetName;
        // Leave snag active for BotManager to transfer onto the newly severed CutKiteEntityState
        snag.botCutDamage = 0;
        return {
          active: true,
          mode: 'bot_flying',
          targetId: cutTargetId,
          targetName: cutTargetName,
          playerPin,
          rabiolaPin: null,
          aparoProgress: 0.1,
          remainingSec: RABIOLA_SNAG_CONSTANTS.voadaAparoReleaseSec,
          aparoCapturedCutId: null,
          snagBotCutId: cutTargetId,
          snagBotCutParam: 0.96,
          justReleased: false,
          durabilityOverrideBotId: null,
          durabilityOverrideMult: 1.0,
        };
      }

      return {
        active: true,
        mode: 'bot_flying',
        targetId: matched.targetId,
        targetName: matched.targetName,
        playerPin,
        rabiolaPin,
        aparoProgress: snag.botCutDamage * 0.5,
        remainingSec,
        aparoCapturedCutId: null,
        snagBotCutId: null,
        justReleased: false,
        durabilityOverrideBotId: null,
        durabilityOverrideMult: 1.0,
      };
    }

    // === 'rabiola' snag against a flying bot ===
    // Never cuts the bot's main line (snagBotCutId = null) and NEVER cuts on initial touch.
    // Slides along line, catches on fitinha/laço, builds friction with movement & tension,
    // and triggers PICOTADA when friction + strong puxão sever the rabiola itself!
    snag.botCutDamage = 0;
    const lineSpec = getLineTypeSpec(_playerLineId);
    const strongPull = playerKite.isPulling && playerKite.tension >= 0.62;
    const activeAbrasion =
      strongPull ||
      playerReelingIn ||
      (snag.relativeSlideSpeed >= 1.35 && playerKite.tension >= 0.35);

    if (snag.elapsedSec >= 0.35 && activeAbrasion && matchInfo.dist <= 1.85) {
      const slideFactor = clamp(0.45 + snag.relativeSlideSpeed * 0.32, 0.45, 2.2);
      const pullMult = strongPull ? 1.45 : playerReelingIn ? 1.05 : 0.5;
      const tensionMult = 0.45 + playerKite.tension * 0.85;
      const frictionGain =
        0.32 * lineSpec.cutPower * lineSpec.frictionGrip * slideFactor * pullMult * tensionMult;
      const maxFriction = strongPull || (playerReelingIn && playerKite.tension >= 0.65) ? 1.0 : 0.55;
      snag.picotadaFriction = Math.min(maxFriction, snag.picotadaFriction + frictionGain * dt);
    } else {
      snag.picotadaFriction = Math.max(0, snag.picotadaFriction - 0.24 * dt);
    }

    const canPicotar =
      snag.elapsedSec >= 0.65 &&
      ((snag.picotadaFriction >= 0.72 && strongPull) ||
        (snag.picotadaFriction >= 0.96 && playerReelingIn && playerKite.tension >= 0.65));

    if (canPicotar) {
      const picotadaParam = clamp(snag.sRabiola, 0.16, 0.86);
      const picotadaPt = { ...snag.contactPoint };
      const tId = matched.targetId;
      const tName = matched.targetName;
      snag.lastReleasedTargetId = tId;
      snag.cooldownTimer = 0.75;
      resetRabiolaSnagState(snag);
      return {
        active: false,
        mode: 'bot_flying',
        targetId: tId,
        targetName: tName,
        playerPin: null,
        rabiolaPin: null,
        aparoProgress: 0,
        remainingSec: 0,
        aparoCapturedCutId: null,
        snagBotCutId: null,
        rabiolaPicotadaTargetId: tId,
        rabiolaPicotadaParamU: picotadaParam,
        rabiolaPicotadaPoint: picotadaPt,
        justReleased: true,
        durabilityOverrideBotId: null,
        durabilityOverrideMult: 1.0,
      };
    }

    return {
      active: true,
      mode: 'bot_flying',
      targetId: matched.targetId,
      targetName: matched.targetName,
      playerPin,
      rabiolaPin,
      aparoProgress: snag.picotadaFriction,
      remainingSec,
      aparoCapturedCutId: null,
      snagBotCutId: null,
      justReleased: false,
      durabilityOverrideBotId: null,
      durabilityOverrideMult: 1.0,
    };
  }

  // === 'cut_voada': Physically connected at exact contact point; rabiola-hooked kites hang below knot & orbit cleanly ===
  const cut = matched.cutKite;
  cut.hookedToPlayer = true;
  cut.hasLanded = false;
  cut.attachMode = snag.attachMode;
  cut.localAttachOffset = { ...snag.localAttachOffset };

  const windSpeed = Math.hypot(effectiveWind.x, effectiveWind.z);
  const windNorm = clamp(windSpeed / 8.0, 0.15, 1.6);
  const spinDir = Math.floor(cut.swayPhase * 10) % 2 === 0 ? 1 : -1;
  const oscPhase = cut.cutElapsed * (1.35 + windNorm * 0.95) + cut.swayPhase;
  const knotSpeed = Math.hypot(
    snag.lineKnotVel.x,
    snag.lineKnotVel.y,
    snag.lineKnotVel.z,
  );

  const isActivelyPulling =
    playerKite.isPulling || playerReelingIn || playerKite.reelVelocity > 0.08;
  const isActivelyLettingOut =
    playerKite.letOutSlack > 0.05 || playerKite.reelVelocity < -0.05;
  const isSlack =
    isActivelyLettingOut || (!isActivelyPulling && playerKite.desbiqueActive);

  let dirX = 0;
  let dirY = 1;
  let dirZ = 0;

  if (snag.attachMode === 'rabiola') {
    // Hanging tether length from knotPos on player's line down to the kite
    const rabiolaTether = clamp(
      Math.max(
        0.95,
        cut.rabiolaMeters *
          Math.max(0.14, snag.sRabiola) *
          (playerReelingIn ? 0.42 : 0.62),
      ),
      0.85,
      3.2,
    );

    const pullForce =
      (playerKite.isPulling ? 0.8 + playerKite.tension * 0.7 : 0) +
      (playerReelingIn
        ? 0.7 + clamp(Math.max(0, playerKite.reelVelocity) / 5.5, 0, 1.1)
        : 0);

    // Pull/reeling speeds up orbital rotation around the rabiola axis; letting out / slack stops rotation to gentle sway
    const targetOmega = isSlack
      ? 0
      : isActivelyPulling
      ? spinDir * clamp(1.25 + pullForce * 1.45 + windNorm * 0.45, 1.1, 3.6)
      : spinDir * (0.48 + windNorm * 0.65);

    const prevOmega = cut.aparoSpinOmega ?? 0;
    const omegaBlend = 1 - Math.exp(-(isSlack ? 5.2 : 4.2) * dt);
    cut.aparoSpinOmega = prevOmega + (targetOmega - prevOmega) * omegaBlend;
    cut.aparoOrbitAngle =
      (cut.aparoOrbitAngle ?? cut.swayPhase) + cut.aparoSpinOmega * dt;

    const spinNorm = clamp(Math.abs(cut.aparoSpinOmega) / 3.2, 0, 1);
    const orbitR = clamp(
      0.68 + rabiolaTether * (0.14 + spinNorm * 0.34),
      0.68,
      Math.max(0.88, rabiolaTether * 0.85),
    );
    const hangDrop = clamp(
      Math.sqrt(Math.max(0.28, rabiolaTether * rabiolaTether - orbitR * orbitR * 0.35)),
      0.58,
      rabiolaTether,
    );
    cut.aparoAnchorY = sharedY;
    cut.aparoHangDrop = hangDrop;
    cut.aparoHangRadius = orbitR;

    const ang = cut.aparoOrbitAngle;
    const outX = Math.cos(ang);
    const outZ = Math.sin(ang);
    const swayAmt = isSlack ? 0.14 : 0.05;
    const targetX =
      sharedX + outX * orbitR + Math.sin(oscPhase * 0.9) * swayAmt;
    const targetY = sharedY - hangDrop;
    const targetZ =
      sharedZ + outZ * orbitR + Math.cos(oscPhase * 0.8) * swayAmt;

    const toTargetX = targetX - cut.x;
    const toTargetY = targetY - cut.y;
    const toTargetZ = targetZ - cut.z;
    const distToTarget = Math.hypot(toTargetX, toTargetY, toTargetZ) || 0.001;

    const toKnotX = sharedX - cut.x;
    const toKnotY = sharedY - cut.y;
    const toKnotZ = sharedZ - cut.z;
    const distToKnot = Math.hypot(toKnotX, toKnotY, toKnotZ) || 0.001;
    dirX = toKnotX / distToKnot;
    dirY = toKnotY / distToKnot;
    dirZ = toKnotZ / distToKnot;

    snag.hookTension = clamp(
      (isSlack ? 0.12 : 0.28) +
        Math.min(0.38, distToTarget * 0.35) +
        (isActivelyPulling ? 0.28 + playerKite.tension * 0.25 : 0) +
        Math.min(0.18, knotSpeed * 0.04),
      0.1,
      1.0,
    );

    const springGain = isActivelyPulling ? 5.6 : isSlack ? 3.2 : 4.2;
    const desiredVx = snag.lineKnotVel.x + toTargetX * springGain;
    const desiredVy = snag.lineKnotVel.y + toTargetY * (springGain + 1.2);
    const desiredVz = snag.lineKnotVel.z + toTargetZ * springGain;
    const velBlend = 1 - Math.exp(-(isActivelyPulling ? 6.5 : 4.5) * dt);
    cut.vx += (desiredVx - cut.vx) * velBlend;
    cut.vy += (desiredVy - cut.vy) * velBlend;
    cut.vz += (desiredVz - cut.vz) * velBlend;

    // Gentle outward-tilted dangling pose (tail/rabiola up toward knotPos, bico hanging outward/downward)
    const outYaw = Math.atan2(outX, outZ);
    const yawDiff = Math.atan2(
      Math.sin(outYaw - cut.yaw),
      Math.cos(outYaw - cut.yaw),
    );
    cut.yaw += yawDiff * (1 - Math.exp(-5.0 * dt));

    const targetPitch = isSlack
      ? 1.92 + Math.sin(oscPhase) * 0.1
      : 1.72 - spinNorm * 0.26 + Math.cos(oscPhase) * 0.08;
    cut.pitch += (targetPitch - cut.pitch) * (1 - Math.exp(-4.5 * dt));

    if (isSlack) {
      const swayRoll = Math.sin(oscPhase * 0.85) * 0.24;
      cut.roll += (swayRoll - cut.roll) * (1 - Math.exp(-3.5 * dt));
    } else {
      cut.roll += cut.aparoSpinOmega * 0.65 * dt;
    }

    // Strictly enforce ceiling below rabiola attachment and non-clipping clearance from player line
    enforceHookedRabiolaConstraints(
      cut,
      { x: sharedX, y: sharedY, z: sharedZ },
      playerLinePos,
      playerStartNode,
      playerNodeCount,
      () => -1e6,
      dt,
    );
  } else {
    // Off-center 'kite_body' snag (e.g. Raia without rabiola)
    const attachWorld = getHookedKiteAttachWorld(
      cut,
      cut.yaw,
      cut.pitch,
      cut.roll,
      snag.attachMode,
      snag.localAttachOffset,
    );

    const toKnotX = sharedX - attachWorld.x;
    const toKnotY = sharedY - attachWorld.y;
    const toKnotZ = sharedZ - attachWorld.z;
    const distToKnot = Math.hypot(toKnotX, toKnotY, toKnotZ) || 0.001;
    dirX = toKnotX / distToKnot;
    dirY = toKnotY / distToKnot;
    dirZ = toKnotZ / distToKnot;

    const maxTether = 0.28;
    const stretch = Math.max(0, distToKnot - maxTether);

    snag.hookTension = clamp(
      0.16 +
        Math.min(0.45, stretch * 0.42) +
        playerKite.tension * 0.32 +
        (playerKite.isPulling ? 0.22 : 0) +
        (playerReelingIn ? 0.22 : 0) +
        Math.min(0.18, knotSpeed * 0.04),
      0.12,
      1.0,
    );

    const motionCoupling =
      (playerReelingIn || playerKite.isPulling ? 4.4 : 2.6) *
      (0.45 + playerKite.tension * 0.55);
    cut.vx += (snag.lineKnotVel.x - cut.vx) * Math.min(0.65, motionCoupling * dt * 0.45);
    cut.vy += (snag.lineKnotVel.y - cut.vy) * Math.min(0.65, motionCoupling * dt * 0.45);
    cut.vz += (snag.lineKnotVel.z - cut.vz) * Math.min(0.65, motionCoupling * dt * 0.45);

    const pullGain = clamp(
      distToKnot * 7.5 + (playerReelingIn ? 4.5 : 1.2) + (playerKite.isPulling ? 2.5 : 0),
      1.5,
      13.5,
    );
    cut.vx += (dirX * pullGain - cut.vx) * Math.min(1, 3.2 * dt);
    cut.vy += (dirY * pullGain - cut.vy) * Math.min(1, 3.2 * dt);
    cut.vz += (dirZ * pullGain - cut.vz) * Math.min(1, 3.2 * dt);

    const rx = attachWorld.x - cut.x;
    const ry = attachWorld.y - cut.y;
    const rz = attachWorld.z - cut.z;
    const torquePitch = ry * dirZ - rz * dirY;
    const torqueYaw = rz * dirX - rx * dirZ;
    const torqueRoll = -(rx * dirY - ry * dirX);

    const pullMult = isActivelyLettingOut ? 0.15 : isActivelyPulling ? 1.25 : 1.0;
    const propellerSpinSpeed =
      spinDir * (0.42 + windNorm * 1.15 + snag.hookTension * 0.35) * pullMult;
    cut.roll += (propellerSpinSpeed + torqueRoll * 1.8 * snag.hookTension) * dt;

    const windYaw = Math.atan2(-effectiveWind.x, -effectiveWind.z);
    const targetYaw = windYaw + Math.sin(oscPhase * 0.75) * (0.22 + windNorm * 0.18);
    const yawDiff = Math.atan2(
      Math.sin(targetYaw - cut.yaw),
      Math.cos(targetYaw - cut.yaw),
    );
    cut.yaw += (yawDiff * 1.6 + torqueYaw * 2.4 * snag.hookTension) * dt;

    const targetPitch =
      0.52 +
      Math.cos(oscPhase) * (0.14 + windNorm * 0.12) +
      clamp(-dirY * 0.35, -0.45, 0.45);
    cut.pitch += ((targetPitch - cut.pitch) * 2.4 + torquePitch * 1.4 * snag.hookTension) * dt;
  }

  // Gentle organic sag/pull on player line toward the hooked kite (zero sharp artificial V!)
  const hookDirX = -dirX;
  const hookDirY = -dirY;
  const hookDirZ = -dirZ;
  const sagMag = clamp(0.02 + snag.hookTension * 0.06, 0.02, 0.09);
  playerPin = {
    paramU: snag.sLine,
    contactPoint: {
      x: knotPos.x + hookDirX * sagMag,
      y: knotPos.y + hookDirY * sagMag,
      z: knotPos.z + hookDirZ * sagMag,
    },
    hookNormal: { x: hookDirX, y: hookDirY, z: hookDirZ },
    hookOffset: sagMag * 0.6,
    strength: clamp(0.24 + snag.hookTension * 0.14, 0.22, 0.42),
    softBend: true,
  };

  // Real physical proximity progress (100% once within auto-collect range of the player)
  const horizToPlayer = Math.hypot(cut.x - effectivePlayerPos.x, cut.z - effectivePlayerPos.z);
  const vertToPlayer = Math.abs(cut.y - (effectivePlayerPos.y + 1.0));
  const curDistToPlayer = Math.hypot(horizToPlayer, vertToPlayer);
  snag.aparoProgress = clamp(
    1 -
      Math.max(0, curDistToPlayer - CRUZO_CONSTANTS.pickupRadiusHoriz * 0.9) /
        Math.max(3.0, snag.initialDistanceM),
    0,
    0.99,
  );

  // Automatic collection ONLY once the hooked kite physically approaches near the player
  if (canRecoverCutKite(cut, effectivePlayerPos)) {
    const capturedId = matched.targetId;
    const capturedName = matched.targetName;
    cut.hookedToPlayer = false;
    resetRabiolaSnagState(snag);
    return {
      active: false,
      mode: 'cut_voada',
      targetId: capturedId,
      targetName: capturedName,
      playerPin: null,
      rabiolaPin: null,
      aparoProgress: 1,
      remainingSec: 0,
      aparoCapturedCutId: capturedId,
      snagBotCutId: null,
      justReleased: false,
      durabilityOverrideBotId: null,
      durabilityOverrideMult: 1.0,
    };
  }

  return {
    active: true,
    mode: 'cut_voada',
    targetId: matched.targetId,
    targetName: matched.targetName,
    playerPin,
    rabiolaPin,
    aparoProgress: snag.aparoProgress,
    remainingSec,
    aparoCapturedCutId: null,
    snagBotCutId: null,
    justReleased: false,
    durabilityOverrideBotId: null,
    durabilityOverrideMult: 1.0,
  };
}

// === TRAILING CUT-LINE REACH DETECTION (INTERAGIR — T) ===

export const TRAILING_LINE_GRAB_CONSTANTS = {
  maxHorizReachM: 2.35,
  maxReachDist3DM: 2.25,
  minHeightBelowFeetM: 0.35,
  maxHeightAboveFeetM: 2.45,
  minTrailingLengthM: 0.5,
};

export interface GrabbableTrailingLineCandidate {
  cutState: CutKiteEntityState;
  trailingPositions: Float32Array;
  trailingNodeCount: number;
  trailingLengthMeters: number;
}

export interface GrabbableTrailingLineMatch {
  cutState: CutKiteEntityState;
  contactPoint: Vec3;
  distance: number;
  trailingLengthMeters: number;
  paramU: number; // 0 = kite bridle knot, 1 = severed tip
}

/**
 * Finds the closest severed trailing line segment within arm's reach of the player
 * (either dragging along the ground or passing at reachable player height).
 */
export function findNearestGrabbableTrailingLine(
  playerPos: Vec3,
  candidates: ReadonlyArray<GrabbableTrailingLineCandidate>,
): GrabbableTrailingLineMatch | null {
  const reachBotY = playerPos.y + 0.02;
  const reachTopY = playerPos.y + 2.25;
  let best: GrabbableTrailingLineMatch | null = null;
  let bestScore = Infinity;

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const c = candidates[cIdx];
    const st = c.cutState;
    if (st.collected || st.hookedToPlayer) continue;
    if (c.trailingNodeCount < 2) continue;
    const realLen = Math.max(0, st.trailingLineMeters ?? c.trailingLengthMeters);
    if (realLen < TRAILING_LINE_GRAB_CONSTANTS.minTrailingLengthM) continue;

    const pos = c.trailingPositions;
    const span = c.trailingNodeCount - 1;
    let closestDistSq = Infinity;
    let closestPt: Vec3 | null = null;
    let closestU = 1;

    for (let i = 0; i < span; i++) {
      const i0 = i * 3;
      const i1 = (i + 1) * 3;
      const res = closestSegmentPair3D(
        playerPos.x,
        reachBotY,
        playerPos.z,
        playerPos.x,
        reachTopY,
        playerPos.z,
        pos[i0],
        pos[i0 + 1],
        pos[i0 + 2],
        pos[i1],
        pos[i1 + 1],
        pos[i1 + 2],
      );
      const pt = res.c2;
      const horiz = Math.hypot(pt.x - playerPos.x, pt.z - playerPos.z);
      if (
        horiz > TRAILING_LINE_GRAB_CONSTANTS.maxHorizReachM ||
        pt.y < playerPos.y - TRAILING_LINE_GRAB_CONSTANTS.minHeightBelowFeetM ||
        pt.y > playerPos.y + TRAILING_LINE_GRAB_CONSTANTS.maxHeightAboveFeetM
      ) {
        continue;
      }
      if (res.distSq < closestDistSq) {
        closestDistSq = res.distSq;
        closestPt = pt;
        closestU = (i + res.t2) / span;
      }
    }

    if (!closestPt) continue;
    const dist = Math.sqrt(closestDistSq);
    if (dist > TRAILING_LINE_GRAB_CONSTANTS.maxReachDist3DM) continue;

    // Slight preference for bot voada kites when distances are virtually tied
    const score = dist + (st.fromPlayer ? 0.15 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = {
        cutState: st,
        contactPoint: closestPt,
        distance: dist,
        trailingLengthMeters: realLen,
        paramU: closestU,
      };
    }
  }

  return best;
}

// === GENERALIZED RABIOLA PICOTADA CONTEST (BOT LINE vs PLAYER RABIOLA, RABIOLA vs RABIOLA, BOT vs BOT) ===

export interface RabiolaPicotadaPairState {
  active: boolean;
  sCutter: number;
  sTargetRab: number;
  friction: number;
  elapsedSec: number;
  hasPrev: boolean;
  prevPoint: Vec3;
  contactPoint: Vec3;
  cooldownTimer: number;
}

export function createRabiolaPicotadaPairState(): RabiolaPicotadaPairState {
  return {
    active: false,
    sCutter: 0.5,
    sTargetRab: 0.5,
    friction: 0,
    elapsedSec: 0,
    hasPrev: false,
    prevPoint: { x: 0, y: 0, z: 0 },
    contactPoint: { x: 0, y: 0, z: 0 },
    cooldownTimer: 0,
  };
}

export function stepRabiolaPicotadaPair(
  pair: RabiolaPicotadaPairState,
  cutterPositions: Float32Array,
  cutterStartNode: number,
  cutterNodeCount: number,
  cutterLineId: string,
  cutterKite: KitePhysicsState,
  targetRabPositions: Float32Array,
  targetRabCount: number,
  targetKite: KitePhysicsState,
  dt: number,
): {
  active: boolean;
  picotada: boolean;
  paramU: number;
  contactPoint: Vec3;
  rabiolaPin: RabiolaSnagPin | null;
} {
  if (pair.cooldownTimer > 0) {
    pair.cooldownTimer = Math.max(0, pair.cooldownTimer - dt);
  }
  if (
    dt <= 0 ||
    pair.cooldownTimer > 0 ||
    cutterNodeCount < 4 ||
    targetRabCount < 6 ||
    cutterKite.mode !== 'flying' ||
    targetKite.mode !== 'flying'
  ) {
    pair.active = false;
    pair.friction = 0;
    pair.elapsedSec = 0;
    pair.hasPrev = false;
    return {
      active: false,
      picotada: false,
      paramU: 0.5,
      contactPoint: pair.contactPoint,
      rabiolaPin: null,
    };
  }

  const m = findClosestPolylineCrossing(
    cutterPositions,
    cutterStartNode,
    cutterNodeCount,
    targetRabPositions,
    0,
    targetRabCount,
    0.08,
    0.96,
    0.1,
    0.94,
  );
  const maxDist = pair.active
    ? RABIOLA_SNAG_CONSTANTS.breakDistanceM * 0.85
    : RABIOLA_SNAG_CONSTANTS.engageDistanceM;

  if (!m || m.dist > maxDist) {
    pair.active = false;
    pair.friction = Math.max(0, pair.friction - 0.5 * dt);
    pair.elapsedSec = 0;
    pair.hasPrev = false;
    return {
      active: false,
      picotada: false,
      paramU: pair.sTargetRab,
      contactPoint: pair.contactPoint,
      rabiolaPin: null,
    };
  }

  pair.active = true;
  pair.elapsedSec += dt;
  const blend = 1 - Math.exp(-11 * dt);
  pair.sCutter += (m.paramA - pair.sCutter) * blend;
  const nearestKnot = clamp(Math.round(m.paramB * 10) / 10, 0.14, 0.9);
  const caughtTargetU = m.paramB + (nearestKnot - m.paramB) * 0.35;
  pair.sTargetRab += (caughtTargetU - pair.sTargetRab) * (1 - Math.exp(-7.5 * dt));

  const pt = {
    x: (m.ptA.x + m.ptB.x) * 0.5,
    y: (m.ptA.y + m.ptB.y) * 0.5,
    z: (m.ptA.z + m.ptB.z) * 0.5,
  };
  const relMove = pair.hasPrev
    ? Math.hypot(
        pt.x - pair.prevPoint.x,
        pt.y - pair.prevPoint.y,
        pt.z - pair.prevPoint.z,
      ) / Math.max(0.004, dt)
    : 0.4;
  const relKite = Math.hypot(
    cutterKite.vx - targetKite.vx,
    cutterKite.vy - targetKite.vy,
    cutterKite.vz - targetKite.vz,
  );
  const slideSpeed = relMove + relKite * 0.45;
  pair.prevPoint = pt;
  pair.contactPoint = pt;
  pair.hasPrev = true;

  let nx = m.dirA.y * m.dirB.z - m.dirA.z * m.dirB.y;
  let ny = m.dirA.z * m.dirB.x - m.dirA.x * m.dirB.z;
  let nz = m.dirA.x * m.dirB.y - m.dirA.y * m.dirB.x;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const rabiolaPin: RabiolaSnagPin = {
    paramU: pair.sTargetRab,
    contactPoint: pt,
    hookNormal: { x: -nx, y: -ny, z: -nz },
    hookOffset: 0.1,
    strength: 0.9,
    lineTangent: { ...m.dirA },
    tangleTightness: clamp(0.4 + pair.friction * 0.55, 0.35, 0.95),
  };

  const strongPull =
    (cutterKite.isPulling && cutterKite.tension >= 0.55) ||
    (targetKite.isPulling && targetKite.tension >= 0.65);

  if (pair.elapsedSec >= 0.35 && (strongPull || slideSpeed >= 1.4)) {
    const spec = getLineTypeSpec(cutterLineId);
    const rate =
      0.32 *
      spec.cutPower *
      spec.frictionGrip *
      clamp(0.45 + slideSpeed * 0.3, 0.45, 2.1) *
      (strongPull ? 1.45 : 0.55);
    const maxFric = strongPull ? 1.0 : 0.55;
    pair.friction = Math.min(maxFric, pair.friction + rate * dt);
  } else {
    pair.friction = Math.max(0, pair.friction - 0.25 * dt);
  }

  const picotada =
    pair.elapsedSec >= 0.65 && strongPull && pair.friction >= 0.7;

  if (picotada) {
    const outParam = clamp(pair.sTargetRab, 0.16, 0.86);
    pair.active = false;
    pair.friction = 0;
    pair.elapsedSec = 0;
    pair.hasPrev = false;
    pair.cooldownTimer = 1.6;
    return {
      active: false,
      picotada: true,
      paramU: outParam,
      contactPoint: pt,
      rabiolaPin: null,
    };
  }

  return {
    active: true,
    picotada: false,
    paramU: pair.sTargetRab,
    contactPoint: pt,
    rabiolaPin,
  };
}


