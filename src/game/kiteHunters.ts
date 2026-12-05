import * as THREE from 'three';
import { buildCompositeBicycleMesh } from './bikeShopWorld';
import { computeReelWoundFillRatio } from './botCarretilha';
import { createBotSimsFromPlacements, stepBotSim, type BotSimState } from './kiteBots';
import type { CutKiteEntityState } from './kiteCruzo';
import { KITE_CATALOG, kiteHasRabiola } from './kiteInventory';
import {
  computeLocalBridleKnot,
  createDelicateThreadMaterial,
  KitePhysicalLine,
} from './kiteLine';
import { buildBrazilianKite, type BrazilianKiteInstance } from './kiteModel';
import type { KitePhysicsState } from './kitePhysics';
import { KiteRabiola } from './kiteRabiola';
import { buildManualXepeiroActor, type ManualXepeiroActor } from './manualNpcVisuals';
import { resolvePlayerCollision } from './physics';
import type {
  BoxCollider,
  CylinderCollider,
  XepeiroPlacementSpec,
  XepeiroRole,
} from './types';
import {
  climbingRoadCenterX,
  favelaRoadCenterX,
  surfaceHeightAt,
  terrainHeightAt,
  type ColliderQueryFn,
} from './worldLayout';

export const HUNTER_MAX_PER_REGION = 10;

export type HunterRegion = 'bairro' | 'favela';
export type HunterTransport = 'foot' | 'bike';
export type HunterAiState = 'patrol' | 'chasing' | 'recovering';

export interface HunterWaypoint {
  x: number;
  z: number;
  next: number[];
}

export interface HunterBotSim {
  id: string;
  name: string;
  region: HunterRegion;
  slotIndex: number; // 0..9 within its region
  transport: HunterTransport;
  active: boolean;
  state: HunterAiState;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  animPhase: number;
  shirtHex: string;
  shortsHex: string;
  capHex: string;
  skinHex: string;
  bikeColor: string;
  bikeAccent: string;
  waypointIndex: number;
  prevWaypointIndex: number;
  targetCutId: string | null;
  recoveryTimer: number;
  recoveryDuration: number;
  recoveryKiteX: number;
  recoveryKiteY: number;
  recoveryKiteZ: number;
  stuckTimer: number;
  lastProgressX: number;
  lastProgressZ: number;
}

export interface HunterRegionWaveState {
  targetCount: number; // 1..10
  rerollTimer: number;
}

export interface HunterSimulationState {
  hunters: HunterBotSim[];
  bairro: HunterRegionWaveState;
  favela: HunterRegionWaveState;
}

export interface HunterCountsSnapshot {
  bairroTarget: number;
  bairroActive: number;
  favelaTarget: number;
  favelaActive: number;
}

export interface CutKiteHunterCandidate {
  cutId: string;
  x: number;
  y: number;
  z: number;
  hasLanded: boolean;
  trailingLineMeters: number;
  hooked: boolean;
  collected: boolean;
}

export function rollRandomHunterCount(rng: () => number = Math.random): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  return 1 + Math.floor(r * HUNTER_MAX_PER_REGION);
}

export function classifyMapRegion(z: number): HunterRegion {
  return z < -125 ? 'favela' : 'bairro';
}

// Clean road/plaza patrol graph for Bairro (covering streets, Campinho, parks & expanded outer Bairro)
export const BAIRRO_PATROL_WAYPOINTS: HunterWaypoint[] = [
  { x: -16.5, z: 10.0, next: [1, 4, 8] },   // 0: Campinho West intersection
  { x: 24.0, z: 10.0, next: [0, 2, 5] },    // 1: Rua da Laje / Principal
  { x: 72.0, z: 10.0, next: [1, 3, 6] },    // 2: Av Leste / Principal (past bike shop)
  { x: 120.0, z: 10.0, next: [2, 7, 11, 19] }, // 3: Rua Por do Sol / Principal
  { x: -66.0, z: 10.0, next: [0, 9, 12, 18] }, // 4: Rua Mangueiras / Principal
  { x: 24.0, z: 61.0, next: [1, 6, 13] },   // 5: Av Coqueiros Central-E
  { x: 72.0, z: 61.0, next: [2, 5, 7, 14] },// 6: Av Coqueiros / Leste
  { x: 120.0, z: 61.0, next: [3, 6, 15, 21] }, // 7: Av Coqueiros Far East
  { x: -16.5, z: -35.0, next: [0, 9, 10] }, // 8: Campo Norte West
  { x: -66.0, z: -35.0, next: [4, 8] },     // 9: Mangueiras North
  { x: 24.0, z: -35.0, next: [1, 8, 11] },  // 10: Campo Norte / Laje
  { x: 72.0, z: -35.0, next: [2, 3, 10] },  // 11: Campo Norte East
  { x: -66.0, z: 61.0, next: [4, 13, 16, 20] }, // 12: Coqueiros West
  { x: -16.5, z: 61.0, next: [0, 5, 12, 17] }, // 13: Coqueiros Campinho
  { x: 72.0, z: 107.5, next: [6, 15, 17, 23] }, // 14: Rua das Pipas East
  { x: 120.0, z: 107.5, next: [7, 14] },    // 15: Rua das Pipas Far East
  { x: -66.0, z: 107.5, next: [12, 17, 22] }, // 16: Rua das Pipas West
  { x: 24.0, z: 107.5, next: [5, 13, 14, 16, 23] }, // 17: Rua das Pipas Center
  { x: -114.0, z: 10.0, next: [4, 20] },    // 18: Bairro Oeste / Principal
  { x: 170.0, z: 10.0, next: [3, 21] },     // 19: Bairro Leste / Principal
  { x: -114.0, z: 61.0, next: [12, 18, 22] }, // 20: Coqueiros Oeste
  { x: 170.0, z: 61.0, next: [7, 19] },     // 21: Coqueiros Leste
  { x: -66.0, z: 158.0, next: [16, 20, 23] }, // 22: Bairro Sul Oeste
  { x: 24.0, z: 158.0, next: [14, 17, 22] }, // 23: Bairro Sul Centro
];

// Clean uphill road & plaza patrol graph for Favela (follows climbing road + plaza + Av da Comunidade)
export function buildFavelaPatrolWaypoints(): HunterWaypoint[] {
  return [
    { x: climbingRoadCenterX(-135), z: -135, next: [1] },     // 0: Mid-lower Estrada da Subida
    { x: climbingRoadCenterX(-185), z: -185, next: [0, 2] },  // 1: Upper Estrada da Subida
    { x: -2.0, z: -229.0, next: [1, 3, 4] },                  // 2: Favela Entrance Plaza S
    { x: 8.5, z: -242.0, next: [2, 4] },                      // 3: Favela Plaza East
    { x: favelaRoadCenterX(-256), z: -256, next: [2, 3, 5] }, // 4: Favela Ave Start
    { x: favelaRoadCenterX(-282), z: -282, next: [4, 6] },    // 5: Favela Ave Curve 1
    { x: favelaRoadCenterX(-310), z: -310, next: [5, 7] },    // 6: Favela Ave Mid
    { x: favelaRoadCenterX(-338), z: -338, next: [6, 8] },    // 7: Favela Ave Upper Curve
    { x: favelaRoadCenterX(-366), z: -366, next: [7, 9] },    // 8: Favela Ave High
    { x: favelaRoadCenterX(-386), z: -386, next: [8] },       // 9: Favela Top Lookout
  ];
}

export const FAVELA_PATROL_WAYPOINTS: HunterWaypoint[] = buildFavelaPatrolWaypoints();

const HUNTER_PROFILES = [
  { name: 'Gabriel', shirt: '#EF4444', shorts: '#0F172A', cap: '#F8FAFC', skin: '#C68B59', bike: '#2563EB', accent: '#FACC15' },
  { name: 'Vitinho', shirt: '#3B82F6', shorts: '#1E293B', cap: '#FACC15', skin: '#8D5A3B', bike: '#DC2626', accent: '#FFFFFF' },
  { name: 'Wesley', shirt: '#10B981', shorts: '#111827', cap: '#1E293B', skin: '#B57B50', bike: '#16A34A', accent: '#38BDF8' },
  { name: 'Ruan', shirt: '#F59E0B', shorts: '#1E3A8A', cap: '#EF4444', skin: '#D49E76', bike: '#EAB308', accent: '#0F172A' },
  { name: 'Danilo', shirt: '#EC4899', shorts: '#0F172A', cap: '#38BDF8', skin: '#7C4B2F', bike: '#7C3AED', accent: '#FDE047' },
  { name: 'Breno', shirt: '#06B6D4', shorts: '#1E293B', cap: '#F8FAFC', skin: '#C99265', bike: '#EA580C', accent: '#FFFFFF' },
  { name: 'Caio', shirt: '#8B5CF6', shorts: '#0F172A', cap: '#22C55E', skin: '#9A6341', bike: '#0284C7', accent: '#FACC15' },
  { name: 'Thiaguinho', shirt: '#F97316', shorts: '#1E293B', cap: '#0F172A', skin: '#D8A27A', bike: '#16A34A', accent: '#FFFFFF' },
  { name: 'Yuri', shirt: '#EAB308', shorts: '#111827', cap: '#DC2626', skin: '#A66F47', bike: '#EF4444', accent: '#FDE047' },
  { name: 'Luan', shirt: '#14B8A6', shorts: '#0F172A', cap: '#FACC15', skin: '#865336', bike: '#2563EB', accent: '#F8FAFC' },
];

// Interleave foot and bike so even small random active counts (e.g. 2 or 3) include both runners & cyclists!
const SLOT_TRANSPORT_PATTERN: HunterTransport[] = [
  'foot',
  'bike',
  'foot',
  'bike',
  'foot',
  'foot',
  'bike',
  'foot',
  'bike',
  'foot',
];

function applyRegionTargetsToSlots(state: HunterSimulationState): void {
  let bairroActiveCount = 0;
  let favelaActiveCount = 0;

  for (const h of state.hunters) {
    const target = h.region === 'bairro' ? state.bairro.targetCount : state.favela.targetCount;
    const shouldBeActive = h.slotIndex < target;

    if (shouldBeActive) {
      if (!h.active) {
        h.active = true;
        h.state = 'patrol';
        h.targetCutId = null;
        h.speed = 0;
        const graph = h.region === 'bairro' ? BAIRRO_PATROL_WAYPOINTS : FAVELA_PATROL_WAYPOINTS;
        const wp = graph[h.waypointIndex % graph.length];
        h.x = wp.x;
        h.z = wp.z;
        h.y = surfaceHeightAt(h.x, h.z);
        h.lastProgressX = h.x;
        h.lastProgressZ = h.z;
      }
    } else if (h.active) {
      // Never cut off a hunter mid-recovery; deactivate once back in patrol
      if (h.state === 'patrol') {
        h.active = false;
        h.speed = 0;
        h.targetCutId = null;
      }
    }

    if (h.active) {
      if (h.region === 'bairro') bairroActiveCount++;
      else favelaActiveCount++;
    }
  }

  // Enforce strict upper ceiling <= 10 per region even if a non-slot-indexed chase is finishing
  if (bairroActiveCount > HUNTER_MAX_PER_REGION || favelaActiveCount > HUNTER_MAX_PER_REGION) {
    let bExcess = Math.max(0, bairroActiveCount - HUNTER_MAX_PER_REGION);
    let fExcess = Math.max(0, favelaActiveCount - HUNTER_MAX_PER_REGION);
    for (let i = state.hunters.length - 1; i >= 0; i--) {
      const h = state.hunters[i];
      if (!h.active) continue;
      if (h.region === 'bairro' && bExcess > 0) {
        h.active = false;
        h.state = 'patrol';
        h.targetCutId = null;
        bExcess--;
      } else if (h.region === 'favela' && fExcess > 0) {
        h.active = false;
        h.state = 'patrol';
        h.targetCutId = null;
        fExcess--;
      }
    }
  }
}

export function createInitialHunterSimulationState(
  rng: () => number = Math.random,
): HunterSimulationState {
  const bairroTarget = rollRandomHunterCount(rng);
  const favelaTarget = rollRandomHunterCount(rng);
  const hunters: HunterBotSim[] = [];

  for (const region of ['bairro', 'favela'] as const) {
    const graph = region === 'bairro' ? BAIRRO_PATROL_WAYPOINTS : FAVELA_PATROL_WAYPOINTS;
    for (let slot = 0; slot < HUNTER_MAX_PER_REGION; slot++) {
      const profile = HUNTER_PROFILES[(slot + (region === 'favela' ? 3 : 0)) % HUNTER_PROFILES.length];
      const transport = SLOT_TRANSPORT_PATTERN[slot];
      const wpIdx = (slot * 2 + (region === 'favela' ? 1 : 0)) % graph.length;
      const wp = graph[wpIdx];
      const nextIdx = wp.next[0] ?? ((wpIdx + 1) % graph.length);
      const nextWp = graph[nextIdx];
      const yaw = Math.atan2(-(nextWp.x - wp.x), -(nextWp.z - wp.z));

      hunters.push({
        id: `hunter-${region}-${slot}`,
        name: `${profile.name} (${transport === 'bike' ? 'Bike' : 'A pé'})`,
        region,
        slotIndex: slot,
        transport,
        active: false,
        state: 'patrol',
        x: wp.x,
        y: surfaceHeightAt(wp.x, wp.z),
        z: wp.z,
        yaw,
        speed: 0,
        steerAngle: 0,
        animPhase: slot * 1.15,
        shirtHex: profile.shirt,
        shortsHex: profile.shorts,
        capHex: profile.cap,
        skinHex: profile.skin,
        bikeColor: profile.bike,
        bikeAccent: profile.accent,
        waypointIndex: nextIdx,
        prevWaypointIndex: wpIdx,
        targetCutId: null,
        recoveryTimer: 0,
        recoveryDuration: 2.6,
        recoveryKiteX: wp.x,
        recoveryKiteY: 0,
        recoveryKiteZ: wp.z,
        stuckTimer: 0,
        lastProgressX: wp.x,
        lastProgressZ: wp.z,
      });
    }
  }

  const state: HunterSimulationState = {
    hunters,
    bairro: { targetCount: bairroTarget, rerollTimer: 22 + rng() * 14 },
    favela: { targetCount: favelaTarget, rerollTimer: 20 + rng() * 16 },
  };
  applyRegionTargetsToSlots(state);
  return state;
}

export function getHunterCountsSnapshot(state: HunterSimulationState): HunterCountsSnapshot {
  let bairroActive = 0;
  let favelaActive = 0;
  for (const h of state.hunters) {
    if (!h.active) continue;
    if (h.region === 'bairro') bairroActive++;
    else favelaActive++;
  }
  return {
    bairroTarget: state.bairro.targetCount,
    bairroActive,
    favelaTarget: state.favela.targetCount,
    favelaActive,
  };
}

function wrapRad(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function stepHunterSimulation(
  state: HunterSimulationState,
  cutKites: readonly CutKiteHunterCandidate[],
  rawDt: number,
  opts: {
    boxColliders?: BoxCollider[];
    cylinderColliders?: CylinderCollider[];
    colliderQuery?: ColliderQueryFn;
    groundHeightFn?: (x: number, z: number, hintY?: number) => number;
    onCutKiteCollected?: (cutId: string, hunter: HunterBotSim) => void;
    rng?: () => number;
  } = {},
): string[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return [];
  const rng = opts.rng ?? Math.random;
  const groundFn = opts.groundHeightFn ?? surfaceHeightAt;
  const collectedIds: string[] = [];

  // Periodic independent random target population rerolls [1..10] for Bairro and Favela
  state.bairro.rerollTimer -= dt;
  if (state.bairro.rerollTimer <= 0) {
    state.bairro.targetCount = rollRandomHunterCount(rng);
    state.bairro.rerollTimer = 22 + rng() * 16;
  }
  state.favela.rerollTimer -= dt;
  if (state.favela.rerollTimer <= 0) {
    state.favela.targetCount = rollRandomHunterCount(rng);
    state.favela.rerollTimer = 22 + rng() * 16;
  }
  applyRegionTargetsToSlots(state);

  // Track which cutIds are already claimed by a hunter so two hunters don't fight the exact same spot awkwardly
  // (up to 2 hunters can race for one cut kite, or 1 claims once recovering)
  const claimedInRecovery = new Set<string>();
  const chasingCounts = new Map<string, number>();
  for (const h of state.hunters) {
    if (!h.active || !h.targetCutId) continue;
    if (h.state === 'recovering') claimedInRecovery.add(h.targetCutId);
    else if (h.state === 'chasing') {
      chasingCounts.set(h.targetCutId, (chasingCounts.get(h.targetCutId) ?? 0) + 1);
    }
  }

  for (const h of state.hunters) {
    if (!h.active) continue;

    // 1. RECOVERING: stop, look at cut kite, naturally reel in trailing line over 2.2..3.6s before collecting
    if (h.state === 'recovering') {
      h.speed = Math.max(0, h.speed - 14 * dt);
      h.steerAngle *= Math.exp(-8 * dt);
      const cut = h.targetCutId
        ? cutKites.find((c) => c.cutId === h.targetCutId && !c.collected && !c.hooked)
        : undefined;
      if (!cut) {
        h.state = 'patrol';
        h.targetCutId = null;
        h.recoveryTimer = 0;
        continue;
      }

      h.recoveryKiteX = cut.x;
      h.recoveryKiteY = cut.y;
      h.recoveryKiteZ = cut.z;
      const dx = cut.x - h.x;
      const dz = cut.z - h.z;
      const targetYaw = Math.atan2(-dx, -dz);
      h.yaw = wrapRad(h.yaw + wrapRad(targetYaw - h.yaw) * (1 - Math.exp(-7 * dt)));
      h.animPhase += dt * 7.5;
      h.recoveryTimer += dt;

      if (h.recoveryTimer >= h.recoveryDuration) {
        collectedIds.push(cut.cutId);
        opts.onCutKiteCollected?.(cut.cutId, h);
        h.state = 'patrol';
        h.targetCutId = null;
        h.recoveryTimer = 0;
      }
      continue;
    }

    // 2. LOOK FOR REACHABLE LOW / LANDED CUT KITE IN SAME REGION
    let activeTarget: CutKiteHunterCandidate | undefined;
    if (h.targetCutId) {
      activeTarget = cutKites.find(
        (c) =>
          c.cutId === h.targetCutId &&
          !c.collected &&
          !c.hooked &&
          !claimedInRecovery.has(c.cutId),
      );
      if (!activeTarget) {
        h.targetCutId = null;
        h.state = 'patrol';
      }
    }

    if (!activeTarget) {
      let bestScore = Infinity;
      let bestCut: CutKiteHunterCandidate | null = null;
      const maxDetectDist = h.transport === 'bike' ? 115 : 85;
      for (const c of cutKites) {
        if (c.collected || c.hooked || claimedInRecovery.has(c.cutId)) continue;
        if (classifyMapRegion(c.z) !== h.region) continue;
        if ((chasingCounts.get(c.cutId) ?? 0) >= 2) continue;

        const cGround = groundFn(c.x, c.z, c.y);
        const heightAboveGround = c.y - cGround;
        if (!c.hasLanded && heightAboveGround > 5.8) continue;

        const dist = Math.hypot(c.x - h.x, c.z - h.z);
        if (dist <= maxDetectDist && dist < bestScore) {
          bestScore = dist;
          bestCut = c;
        }
      }
      if (bestCut) {
        h.targetCutId = bestCut.cutId;
        h.state = 'chasing';
        activeTarget = bestCut;
        chasingCounts.set(bestCut.cutId, (chasingCounts.get(bestCut.cutId) ?? 0) + 1);
      } else {
        h.state = 'patrol';
      }
    }

    // 3. DETERMINE STEERING DESTINATION (Chasing cut kite OR Patrol waypoint)
    const graph = h.region === 'bairro' ? BAIRRO_PATROL_WAYPOINTS : FAVELA_PATROL_WAYPOINTS;
    let destX = graph[h.waypointIndex % graph.length].x;
    let destZ = graph[h.waypointIndex % graph.length].z;

    if (h.state === 'chasing' && activeTarget) {
      destX = activeTarget.x;
      destZ = activeTarget.z;
      const distToCut = Math.hypot(destX - h.x, destZ - h.z);
      const cutGround = groundFn(activeTarget.x, activeTarget.z, activeTarget.y);
      const reachableVert = activeTarget.hasLanded || activeTarget.y - cutGround <= 4.4;
      const triggerRange = h.transport === 'bike' ? 2.5 : 2.1;

      if (distToCut <= triggerRange && reachableVert) {
        h.state = 'recovering';
        h.recoveryTimer = 0;
        const extraFromLine = Math.min(1.4, activeTarget.trailingLineMeters * 0.032);
        h.recoveryDuration = 2.2 + extraFromLine;
        h.recoveryKiteX = activeTarget.x;
        h.recoveryKiteY = activeTarget.y;
        h.recoveryKiteZ = activeTarget.z;
        claimedInRecovery.add(activeTarget.cutId);
        continue;
      }
    } else {
      const distWp = Math.hypot(destX - h.x, destZ - h.z);
      if (distWp < 2.2) {
        const currentWp = graph[h.waypointIndex % graph.length];
        const choices = currentWp.next.filter((n) => n !== h.prevWaypointIndex);
        const pool = choices.length > 0 ? choices : currentWp.next;
        const chosen = pool[Math.floor(rng() * pool.length)] ?? ((h.waypointIndex + 1) % graph.length);
        h.prevWaypointIndex = h.waypointIndex;
        h.waypointIndex = chosen;
        destX = graph[h.waypointIndex].x;
        destZ = graph[h.waypointIndex].z;
      }
    }

    // 4. STEER, ACCELERATE & MOVE WITH COLLISION RESOLUTION
    const toTargetYaw = Math.atan2(-(destX - h.x), -(destZ - h.z));
    const yawDiff = wrapRad(toTargetYaw - h.yaw);
    const maxTurnRate = h.transport === 'bike' ? 2.75 : 5.4;
    const yawStep = Math.sign(yawDiff) * Math.min(Math.abs(yawDiff), maxTurnRate * dt);
    h.yaw = wrapRad(h.yaw + yawStep);

    const targetSteer = Math.max(-0.42, Math.min(0.42, yawDiff * 0.55));
    h.steerAngle += (targetSteer - h.steerAngle) * (1 - Math.exp(-10 * dt));

    const maxSpeed =
      h.transport === 'bike'
        ? h.state === 'chasing'
          ? 7.8
          : 5.8
        : h.state === 'chasing'
        ? 4.7
        : 2.75;
    const accel = h.transport === 'bike' ? 5.2 : 8.5;
    // Slow down on sharp turns (prevents wide sideways arcing) and when braking into a cut kite
    const distDest = Math.hypot(destX - h.x, destZ - h.z);
    const turnSlowdown =
      h.transport === 'bike' && Math.abs(yawDiff) > 0.7
        ? Math.max(0.32, 1 - (Math.abs(yawDiff) - 0.7) * 0.45)
        : 1.0;
    const baseDesired =
      h.state === 'chasing' && distDest < 5.0
        ? Math.max(1.8, maxSpeed * (distDest / 5.0))
        : maxSpeed;
    const desiredSpeed = baseDesired * turnSlowdown;
    h.speed += Math.sign(desiredSpeed - h.speed) * Math.min(Math.abs(desiredSpeed - h.speed), accel * dt);

    const moveX = -Math.sin(h.yaw) * h.speed * dt;
    const moveZ = -Math.cos(h.yaw) * h.speed * dt;
    let nextX = h.x + moveX;
    let nextZ = h.z + moveZ;

    if (opts.colliderQuery || opts.boxColliders || opts.cylinderColliders) {
      let boxes = opts.boxColliders ?? [];
      let cyls = opts.cylinderColliders ?? [];
      if (opts.colliderQuery) {
        const local = opts.colliderQuery(nextX - 2.0, nextX + 2.0, nextZ - 2.0, nextZ + 2.0);
        boxes = local.boxes;
        cyls = local.cylinders;
      }
      const res = resolvePlayerCollision(
        nextX,
        h.y,
        nextZ,
        h.transport === 'bike' ? 0.45 : 0.35,
        1.65,
        boxes,
        cyls,
      );
      nextX = res.x;
      nextZ = res.z;
    }

    h.x = nextX;
    h.z = nextZ;
    h.y = groundFn(h.x, h.z, h.y);
    h.animPhase += dt * (h.transport === 'bike' ? 1.8 + h.speed * 1.15 : 2.2 + h.speed * 1.9);

    // Anti-stuck safeguard: if blocked while chasing or patrolling, nudge toward nearest waypoint
    const movedSinceCheck = Math.hypot(h.x - h.lastProgressX, h.z - h.lastProgressZ);
    if (movedSinceCheck > 0.6) {
      h.lastProgressX = h.x;
      h.lastProgressZ = h.z;
      h.stuckTimer = 0;
    } else {
      h.stuckTimer += dt;
      if (h.stuckTimer > 2.8) {
        h.stuckTimer = 0;
        h.yaw = wrapRad(h.yaw + (rng() > 0.5 ? 1.2 : -1.2));
        if (h.state === 'patrol') {
          h.waypointIndex = (h.waypointIndex + 1) % graph.length;
        }
      }
    }
  }

  return collectedIds;
}

// === MANUAL EDITOR-PLACED XEPEIROS (CHASE/RECOVER + OPTIONAL KITE FLYING) ===

export type ManualXepeiroState =
  | 'patrol'
  | 'chasing'
  | 'recovering'
  | 'launching'
  | 'flying';

export interface ManualXepeiroSim {
  id: string;
  spec: XepeiroPlacementSpec;
  role: XepeiroRole;
  region: HunterRegion;
  transport: HunterTransport;
  state: ManualXepeiroState;
  homeX: number;
  homeY: number;
  homeZ: number;
  homeYaw: number;
  isRooftop: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle: number;
  animPhase: number;
  patrolAngle: number;
  patrolRadius: number;
  targetCutId: string | null;
  recoveryTimer: number;
  recoveryDuration: number;
  recoveryKiteX: number;
  recoveryKiteY: number;
  recoveryKiteZ: number;
  stuckTimer: number;
  lastProgressX: number;
  lastProgressZ: number;
  kiteSim: BotSimState | null;
  relaunchWait: number;
}

export function resolveXepeiroRole(spec: XepeiroPlacementSpec): XepeiroRole {
  if (spec.role === 'xepeiro' || spec.role === 'empinar' || spec.role === 'hibrido') {
    return spec.role;
  }
  return spec.transport === 'foot' ? 'hibrido' : 'xepeiro';
}

export function createManualHunterSims(
  placements: readonly XepeiroPlacementSpec[],
  rng: () => number = Math.random,
): ManualXepeiroSim[] {
  return placements.map((spec, idx) => {
    const role = resolveXepeiroRole(spec);
    const groundY = surfaceHeightAt(spec.x, spec.z);
    const terrainY = terrainHeightAt(spec.x, spec.z);
    const homeY = spec.baseY ?? groundY;
    const isRooftop = Math.abs(homeY - terrainY) > 1.1;

    let kiteSim: BotSimState | null = null;
    if (role === 'empinar' || role === 'hibrido') {
      const modelId = spec.modelId ?? (idx % 2 === 0 ? 'peixinho' : 'flechinha');
      const [built] = createBotSimsFromPlacements(
        [
          {
            id: `${spec.id}-kite`,
            name: spec.name,
            presetKey: spec.presetKey,
            x: spec.x,
            z: spec.z,
            baseY: homeY,
            rotationY: spec.rotationY,
            shirtHex: spec.shirtHex,
            shortsHex: spec.shortsHex,
            capHex: spec.capHex,
            skinHex: spec.skinHex,
            modelId,
            kiteName: `${modelId === 'raia' ? 'Raia' : modelId === 'peixinho' ? 'Peixinho' : modelId === 'flechinha' ? 'Flechinha' : 'Pipa'} do ${spec.name}`,
            targetLineLength: spec.targetLineLength ?? 82,
            carretilhaVariantId: spec.carretilhaVariantId ?? 'metal-azul',
          },
        ],
        rng,
      );
      built.launchDelay = 0.3 + ((idx * 0.48) % 1.4);
      kiteSim = built;
    }

    const patrolRadius = isRooftop ? 0.45 : spec.transport === 'bike' ? 11.0 : 5.2;

    return {
      id: spec.id,
      spec,
      role,
      region: classifyMapRegion(spec.z),
      transport: spec.transport,
      state: role === 'xepeiro' ? 'patrol' : 'launching',
      homeX: spec.x,
      homeY,
      homeZ: spec.z,
      homeYaw: spec.rotationY,
      isRooftop,
      x: spec.x,
      y: homeY,
      z: spec.z,
      yaw: spec.rotationY,
      speed: 0,
      steerAngle: 0,
      animPhase: idx * 1.35,
      patrolAngle: idx * 1.9,
      patrolRadius,
      targetCutId: null,
      recoveryTimer: 0,
      recoveryDuration: 2.4,
      recoveryKiteX: spec.x,
      recoveryKiteY: homeY,
      recoveryKiteZ: spec.z,
      stuckTimer: 0,
      lastProgressX: spec.x,
      lastProgressZ: spec.z,
      kiteSim,
      relaunchWait: 0,
    };
  });
}

function stowManualXepeiroKite(sim: ManualXepeiroSim): void {
  if (!sim.kiteSim) return;
  sim.kiteSim.kite.mode = 'stowed';
  sim.kiteSim.kite.lineLength = 10.5;
  sim.kiteSim.kite.targetLineLength = 10.5;
  sim.kiteSim.launchPhaseActive = false;
  sim.kiteSim.launchProgress = 0;
  sim.kiteSim.launchDelay = 0.35;
}

function resetHibridoKiteToActor(sim: ManualXepeiroSim): void {
  if (!sim.kiteSim) return;
  sim.kiteSim.homeX = sim.x;
  sim.kiteSim.homeZ = sim.z;
  sim.kiteSim.homeY = sim.y;
  sim.kiteSim.isRooftop = sim.isRooftop;
  sim.kiteSim.player.x = sim.x;
  sim.kiteSim.player.y = sim.y;
  sim.kiteSim.player.z = sim.z;
  sim.kiteSim.player.yaw = sim.yaw;
  sim.kiteSim.launchDelay = 0.45;
  sim.kiteSim.launchPhaseActive = false;
  sim.kiteSim.launchProgress = 0;
  sim.kiteSim.kite.mode = 'stowed';
}

export function stepManualHunterSimulation(
  sims: ManualXepeiroSim[],
  cutKites: readonly CutKiteHunterCandidate[],
  elapsedTime: number,
  rawDt: number,
  opts: {
    boxColliders?: BoxCollider[];
    cylinderColliders?: CylinderCollider[];
    colliderQuery?: ColliderQueryFn;
    groundHeightFn?: (x: number, z: number, hintY?: number) => number;
    onCutKiteCollected?: (cutId: string, sim: ManualXepeiroSim) => void;
    rng?: () => number;
  } = {},
): string[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return [];
  const rng = opts.rng ?? Math.random;
  const groundFn = opts.groundHeightFn ?? surfaceHeightAt;
  const collectedIds: string[] = [];

  const claimedInRecovery = new Set<string>();
  const chasingCounts = new Map<string, number>();
  for (const s of sims) {
    if (!s.targetCutId) continue;
    if (s.state === 'recovering') claimedInRecovery.add(s.targetCutId);
    else if (s.state === 'chasing') {
      chasingCounts.set(s.targetCutId, (chasingCounts.get(s.targetCutId) ?? 0) + 1);
    }
  }

  for (const s of sims) {
    // 1. RECOVERING a cut kite hand-over-hand
    if (s.state === 'recovering') {
      s.speed = Math.max(0, s.speed - 14 * dt);
      s.steerAngle *= Math.exp(-8 * dt);
      const cut = s.targetCutId
        ? cutKites.find((c) => c.cutId === s.targetCutId && !c.collected && !c.hooked)
        : undefined;
      if (!cut) {
        s.targetCutId = null;
        s.recoveryTimer = 0;
        if (s.role === 'xepeiro') {
          s.state = 'patrol';
        } else {
          resetHibridoKiteToActor(s);
          s.state = 'launching';
        }
        continue;
      }

      s.recoveryKiteX = cut.x;
      s.recoveryKiteY = cut.y;
      s.recoveryKiteZ = cut.z;
      const dx = cut.x - s.x;
      const dz = cut.z - s.z;
      const targetYaw = Math.atan2(-dx, -dz);
      s.yaw = wrapRad(s.yaw + wrapRad(targetYaw - s.yaw) * (1 - Math.exp(-7 * dt)));
      s.animPhase += dt * 7.5;
      s.recoveryTimer += dt;

      if (s.recoveryTimer >= s.recoveryDuration) {
        collectedIds.push(cut.cutId);
        opts.onCutKiteCollected?.(cut.cutId, s);
        s.targetCutId = null;
        s.recoveryTimer = 0;
        if (s.role === 'hibrido' && s.kiteSim) {
          resetHibridoKiteToActor(s);
          s.state = 'launching';
        } else {
          s.state = 'patrol';
        }
      }
      continue;
    }

    // 2. LOOK FOR REACHABLE CUT KITE (when role allows chasing: 'xepeiro' or 'hibrido')
    const canChase = s.role === 'xepeiro' || s.role === 'hibrido';
    let activeTarget: CutKiteHunterCandidate | undefined;
    if (canChase && s.targetCutId) {
      activeTarget = cutKites.find(
        (c) =>
          c.cutId === s.targetCutId &&
          !c.collected &&
          !c.hooked &&
          !claimedInRecovery.has(c.cutId),
      );
      if (!activeTarget) {
        s.targetCutId = null;
        if (s.state === 'chasing') {
          if (s.role === 'xepeiro') {
            s.state = 'patrol';
          } else {
            resetHibridoKiteToActor(s);
            s.state = 'launching';
          }
        }
      }
    }

    if (canChase && !activeTarget) {
      let bestDist = Infinity;
      let bestCut: CutKiteHunterCandidate | null = null;
      const maxDetectDist = s.transport === 'bike' ? 120 : s.role === 'hibrido' ? 72 : 90;
      for (const c of cutKites) {
        if (c.collected || c.hooked || claimedInRecovery.has(c.cutId)) continue;
        if ((chasingCounts.get(c.cutId) ?? 0) >= 2) continue;
        if (s.isRooftop && Math.abs(c.y - s.homeY) > 4.5) continue;

        const cGround = groundFn(c.x, c.z, c.y);
        const heightAboveGround = c.y - cGround;
        if (!c.hasLanded && heightAboveGround > 5.8) continue;

        const dist = Math.hypot(c.x - s.x, c.z - s.z);
        if (dist <= maxDetectDist && dist < bestDist) {
          bestDist = dist;
          bestCut = c;
        }
      }
      if (bestCut) {
        if (s.state === 'flying' || s.state === 'launching') {
          stowManualXepeiroKite(s);
        }
        s.targetCutId = bestCut.cutId;
        s.state = 'chasing';
        activeTarget = bestCut;
        chasingCounts.set(bestCut.cutId, (chasingCounts.get(bestCut.cutId) ?? 0) + 1);
      }
    }

    // 3. KITE FLYING MODE ('empinar' or idle 'hibrido')
    if (s.state !== 'chasing' && (s.role === 'empinar' || s.role === 'hibrido') && s.kiteSim) {
      s.speed = Math.max(0, s.speed - 10 * dt);
      s.steerAngle *= Math.exp(-8 * dt);

      stepBotSim(s.kiteSim, elapsedTime, dt, false, groundFn, [], rng);

      s.x = s.kiteSim.player.x;
      s.y = s.kiteSim.player.y;
      s.z = s.kiteSim.player.z;
      s.yaw = s.kiteSim.player.yaw;
      s.state = s.kiteSim.kite.mode === 'flying' ? 'flying' : 'launching';
      s.animPhase += dt * (s.kiteSim.kite.isPulling ? 4.2 : 1.8);
      continue;
    }

    // 4. CHASING CUT KITE OR LOCAL HOME PATROL ('xepeiro')
    let destX = s.homeX;
    let destZ = s.homeZ;
    if (s.state === 'chasing' && activeTarget) {
      destX = activeTarget.x;
      destZ = activeTarget.z;
      const distToCut = Math.hypot(destX - s.x, destZ - s.z);
      const cutGround = groundFn(activeTarget.x, activeTarget.z, activeTarget.y);
      const reachableVert = activeTarget.hasLanded || activeTarget.y - cutGround <= 4.4;
      const triggerRange = s.transport === 'bike' ? 2.6 : 2.1;

      if (distToCut <= triggerRange && reachableVert) {
        s.state = 'recovering';
        s.recoveryTimer = 0;
        const extraFromLine = Math.min(1.4, activeTarget.trailingLineMeters * 0.032);
        s.recoveryDuration = 2.2 + extraFromLine;
        s.recoveryKiteX = activeTarget.x;
        s.recoveryKiteY = activeTarget.y;
        s.recoveryKiteZ = activeTarget.z;
        claimedInRecovery.add(activeTarget.cutId);
        continue;
      }
    } else {
      s.state = 'patrol';
      if (s.isRooftop) {
        s.speed = 0;
        s.animPhase += dt * 1.4;
        continue;
      }
      destX = s.homeX + Math.cos(s.patrolAngle) * s.patrolRadius;
      destZ = s.homeZ + Math.sin(s.patrolAngle) * (s.patrolRadius * 0.65);
      if (Math.hypot(destX - s.x, destZ - s.z) < 1.8) {
        s.patrolAngle += 1.05 + rng() * 0.85;
        destX = s.homeX + Math.cos(s.patrolAngle) * s.patrolRadius;
        destZ = s.homeZ + Math.sin(s.patrolAngle) * (s.patrolRadius * 0.65);
      }
    }

    const toTargetYaw = Math.atan2(-(destX - s.x), -(destZ - s.z));
    const yawDiff = wrapRad(toTargetYaw - s.yaw);
    const maxTurnRate = s.transport === 'bike' ? 2.75 : 5.4;
    s.yaw = wrapRad(s.yaw + Math.sign(yawDiff) * Math.min(Math.abs(yawDiff), maxTurnRate * dt));

    const targetSteer = Math.max(-0.42, Math.min(0.42, yawDiff * 0.55));
    s.steerAngle += (targetSteer - s.steerAngle) * (1 - Math.exp(-10 * dt));

    const maxSpeed =
      s.transport === 'bike'
        ? s.state === 'chasing'
          ? 7.6
          : 4.4
        : s.state === 'chasing'
        ? 4.7
        : 2.1;
    const accel = s.transport === 'bike' ? 4.8 : 8.0;
    const distDest = Math.hypot(destX - s.x, destZ - s.z);
    const turnSlowdown =
      s.transport === 'bike' && Math.abs(yawDiff) > 0.7
        ? Math.max(0.32, 1 - (Math.abs(yawDiff) - 0.7) * 0.45)
        : 1.0;
    const desiredSpeed =
      (s.state === 'chasing' && distDest < 5.0
        ? Math.max(1.8, maxSpeed * (distDest / 5.0))
        : maxSpeed) * turnSlowdown;
    s.speed +=
      Math.sign(desiredSpeed - s.speed) *
      Math.min(Math.abs(desiredSpeed - s.speed), accel * dt);

    let nextX = s.x - Math.sin(s.yaw) * s.speed * dt;
    let nextZ = s.z - Math.cos(s.yaw) * s.speed * dt;

    if (opts.colliderQuery || opts.boxColliders || opts.cylinderColliders) {
      let boxes = opts.boxColliders ?? [];
      let cyls = opts.cylinderColliders ?? [];
      if (opts.colliderQuery) {
        const local = opts.colliderQuery(nextX - 2.0, nextX + 2.0, nextZ - 2.0, nextZ + 2.0);
        boxes = local.boxes;
        cyls = local.cylinders;
      }
      const res = resolvePlayerCollision(
        nextX,
        s.y,
        nextZ,
        s.transport === 'bike' ? 0.45 : 0.35,
        1.65,
        boxes,
        cyls,
      );
      nextX = res.x;
      nextZ = res.z;
    }

    const candidateY = groundFn(nextX, nextZ, s.y);
    // Prevent patrolling xepeiros from walking off steep drops; chasing keeps going carefully
    if (s.state === 'patrol' && Math.abs(candidateY - s.y) > 1.1) {
      s.patrolAngle += 1.5;
    } else {
      s.x = nextX;
      s.z = nextZ;
      s.y = candidateY;
    }

    s.animPhase += dt * (s.transport === 'bike' ? 1.8 + s.speed * 1.15 : 2.0 + s.speed * 1.9);

    const moved = Math.hypot(s.x - s.lastProgressX, s.z - s.lastProgressZ);
    if (moved > 0.5) {
      s.lastProgressX = s.x;
      s.lastProgressZ = s.z;
      s.stuckTimer = 0;
    } else {
      s.stuckTimer += dt;
      if (s.stuckTimer > 2.4) {
        s.stuckTimer = 0;
        s.patrolAngle += 1.8;
        s.yaw = wrapRad(s.yaw + 1.3);
      }
    }
  }

  return collectedIds;
}

interface HunterVisualSlot {
  sim: HunterBotSim;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  bikeVisual?: {
    group: THREE.Group;
    frontWheel: THREE.Group;
    rearWheel: THREE.Group;
    forkGroup: THREE.Group;
    crankGroup: THREE.Group;
  };
  reelLineGeo: THREE.BufferGeometry;
  reelLinePos: Float32Array;
  reelLineMesh: THREE.Line;
}

interface ManualXepeiroVisualSlot {
  sim: ManualXepeiroSim;
  actor: ManualXepeiroActor;
  reelLineGeo: THREE.BufferGeometry;
  reelLinePos: Float32Array;
  reelLineMesh: THREE.Line;
  kite: BrazilianKiteInstance | null;
  rabiola: KiteRabiola | null;
  line: KitePhysicalLine | null;
  cabrestoGeo: THREE.BufferGeometry | null;
  cabrestoPos: Float32Array | null;
  cabrestoMat: THREE.ShaderMaterial | null;
  cabrestoMesh: THREE.Line | null;
  wasFlyingKite: boolean;
}

const _xpTmp1 = new THREE.Vector3();
const _xpTmp2 = new THREE.Vector3();
const _xpTmp3 = new THREE.Vector3();

export class KiteHunterWorldManager {
  private readonly scene: THREE.Scene;
  private readonly simState: HunterSimulationState | null = null;
  private readonly manualSims: ManualXepeiroSim[] = [];
  private readonly manualVisuals: ManualXepeiroVisualSlot[] = [];
  private readonly visuals: HunterVisualSlot[] = [];
  private readonly reelLineMat: THREE.ShaderMaterial;
  private readonly isManualMode: boolean;

  constructor(
    scene: THREE.Scene,
    castShadows: boolean,
    opts?: { manualPlacements?: readonly XepeiroPlacementSpec[]; maxAnisotropy?: number },
  ) {
    this.scene = scene;
    const maxAnisotropy = opts?.maxAnisotropy ?? 4;
    this.isManualMode = Boolean(opts?.manualPlacements);

    const reelLineMat = createDelicateThreadMaterial({
      color: 0xf1f5fa,
      opacity: 1.0,
      nearAlpha: 0.23,
      farAlpha: 0.17,
      attenRate: 0.058,
    });
    this.reelLineMat = reelLineMat;

    if (opts?.manualPlacements) {
      this.manualSims = createManualHunterSims(opts.manualPlacements);
      for (const sim of this.manualSims) {
        const actor = buildManualXepeiroActor(sim.spec, { castShadow: castShadows });
        actor.group.position.set(sim.x, sim.y, sim.z);
        actor.group.rotation.y = sim.yaw;
        this.scene.add(actor.group);

        const reelLinePos = new Float32Array(6);
        const reelLineGeo = new THREE.BufferGeometry();
        reelLineGeo.setAttribute('position', new THREE.BufferAttribute(reelLinePos, 3));
        const reelLineMesh = new THREE.Line(reelLineGeo, reelLineMat);
        reelLineMesh.frustumCulled = false;
        reelLineMesh.visible = false;
        this.scene.add(reelLineMesh);

        let kite: BrazilianKiteInstance | null = null;
        let rabiola: KiteRabiola | null = null;
        let line: KitePhysicalLine | null = null;
        let cabrestoGeo: THREE.BufferGeometry | null = null;
        let cabrestoPos: Float32Array | null = null;
        let cabrestoMat: THREE.ShaderMaterial | null = null;
        let cabrestoMesh: THREE.Line | null = null;

        if (sim.kiteSim) {
          kite = buildBrazilianKite({
            scale: 2.2,
            maxAnisotropy,
            castShadow: castShadows,
            customization: sim.kiteSim.customization,
          });
          kite.group.visible = false;
          this.scene.add(kite.group);

          if (kiteHasRabiola(sim.kiteSim.modelId)) {
            rabiola = new KiteRabiola({
              totalLengthMeters: sim.kiteSim.rabiolaMeters,
              randomSeed: 7109 + this.manualVisuals.length * 193,
            });
            rabiola.setVisible(false);
            this.scene.add(rabiola.group);
          }

          line = new KitePhysicalLine(24);
          line.setVisible(false);
          this.scene.add(line.lineMesh);

          cabrestoPos = new Float32Array(9);
          cabrestoGeo = new THREE.BufferGeometry();
          cabrestoGeo.setAttribute('position', new THREE.BufferAttribute(cabrestoPos, 3));
          cabrestoMat = createDelicateThreadMaterial({
            color: 0xe8eff7,
            nearAlpha: 0.21,
            farAlpha: 0.15,
            attenRate: 0.06,
          });
          cabrestoMesh = new THREE.Line(cabrestoGeo, cabrestoMat);
          cabrestoMesh.frustumCulled = false;
          cabrestoMesh.visible = false;
          this.scene.add(cabrestoMesh);
        }

        this.manualVisuals.push({
          sim,
          actor,
          reelLineGeo,
          reelLinePos,
          reelLineMesh,
          kite,
          rabiola,
          line,
          cabrestoGeo,
          cabrestoPos,
          cabrestoMat,
          cabrestoMesh,
          wasFlyingKite: false,
        });
      }
      return;
    }

    this.simState = createInitialHunterSimulationState();

    // Shared geometries across all 20 hunter slots for lightweight WebGL
    const torsoGeo = new THREE.BoxGeometry(0.46, 0.56, 0.25);
    const headGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const capGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.08, 10);
    const visorGeo = new THREE.BoxGeometry(0.24, 0.028, 0.15);
    const armGeo = new THREE.BoxGeometry(0.13, 0.44, 0.13);
    const legGeo = new THREE.BoxGeometry(0.16, 0.46, 0.16);

    for (const sim of this.simState.hunters) {
      const root = new THREE.Group();
      root.visible = sim.active;

      const shirtMat = new THREE.MeshStandardMaterial({ color: sim.shirtHex, roughness: 0.78 });
      const shortsMat = new THREE.MeshStandardMaterial({ color: sim.shortsHex, roughness: 0.85 });
      const skinMat = new THREE.MeshStandardMaterial({ color: sim.skinHex, roughness: 0.7 });
      const capMat = new THREE.MeshStandardMaterial({ color: sim.capHex, roughness: 0.7 });

      const bodyGroup = new THREE.Group();

      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = sim.transport === 'bike' ? 1.15 : 1.02;
      torso.castShadow = castShadows;
      bodyGroup.add(torso);

      const headGroup = new THREE.Group();
      headGroup.position.set(0, sim.transport === 'bike' ? 1.54 : 1.44, sim.transport === 'bike' ? -0.05 : 0);
      const head = new THREE.Mesh(headGeo, skinMat);
      headGroup.add(head);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.12;
      headGroup.add(cap);
      const visor = new THREE.Mesh(visorGeo, capMat);
      visor.position.set(0, 0.095, -0.17);
      visor.rotation.x = 0.08;
      headGroup.add(visor);
      bodyGroup.add(headGroup);

      const armShoulderY = sim.transport === 'bike' ? 1.34 : 1.22;
      const leftArm = new THREE.Group();
      leftArm.position.set(-0.30, armShoulderY, 0);
      const lArmMesh = new THREE.Mesh(armGeo, skinMat);
      lArmMesh.position.y = -0.18;
      leftArm.add(lArmMesh);
      bodyGroup.add(leftArm);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.30, armShoulderY, 0);
      const rArmMesh = new THREE.Mesh(armGeo, skinMat);
      rArmMesh.position.y = -0.18;
      rightArm.add(rArmMesh);
      bodyGroup.add(rightArm);

      const hipY = sim.transport === 'bike' ? 0.86 : 0.72;
      const leftLeg = new THREE.Group();
      leftLeg.position.set(-0.12, hipY, 0);
      const lLegMesh = new THREE.Mesh(legGeo, shortsMat);
      lLegMesh.position.y = -0.22;
      leftLeg.add(lLegMesh);
      bodyGroup.add(leftLeg);

      const rightLeg = new THREE.Group();
      rightLeg.position.set(0.12, hipY, 0);
      const rLegMesh = new THREE.Mesh(legGeo, shortsMat);
      rLegMesh.position.y = -0.22;
      rightLeg.add(rLegMesh);
      bodyGroup.add(rightLeg);

      let bikeVisual: HunterVisualSlot['bikeVisual'];
      if (sim.transport === 'bike') {
        bikeVisual = buildCompositeBicycleMesh(sim.bikeColor, sim.bikeAccent, true);
        root.add(bikeVisual.group);
        bodyGroup.position.set(0, 0.10, 0.20);
        torso.rotation.x = -0.26;
      }

      root.add(bodyGroup);

      const reelLinePos = new Float32Array(6);
      const reelLineGeo = new THREE.BufferGeometry();
      reelLineGeo.setAttribute('position', new THREE.BufferAttribute(reelLinePos, 3));
      const reelLineMesh = new THREE.Line(reelLineGeo, reelLineMat);
      reelLineMesh.frustumCulled = false;
      reelLineMesh.visible = false;

      this.scene.add(root);
      this.scene.add(reelLineMesh);

      this.visuals.push({
        sim,
        root,
        bodyGroup,
        headGroup,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        bikeVisual,
        reelLineGeo,
        reelLinePos,
        reelLineMesh,
      });
    }
  }

  public update(
    cutKiteStates: readonly CutKiteEntityState[],
    dt: number,
    opts: {
      elapsedTime?: number;
      boxColliders?: BoxCollider[];
      cylinderColliders?: CylinderCollider[];
      colliderQuery?: ColliderQueryFn;
      onCutKiteCollected?: (cutId: string, hunter: HunterBotSim | ManualXepeiroSim) => void;
    },
  ): string[] {
    const candidates: CutKiteHunterCandidate[] = cutKiteStates.map((c) => ({
      cutId: c.cutId,
      x: c.x,
      y: c.y,
      z: c.z,
      hasLanded: c.hasLanded,
      trailingLineMeters: c.trailingLineMeters ?? 4,
      hooked: Boolean(c.hookedToPlayer || c.hookedToBotId),
      collected: c.collected,
    }));

    if (this.isManualMode) {
      const elapsedTime = opts.elapsedTime ?? 0;
      const collected = stepManualHunterSimulation(
        this.manualSims,
        candidates,
        elapsedTime,
        dt,
        {
          boxColliders: opts.boxColliders,
          cylinderColliders: opts.cylinderColliders,
          colliderQuery: opts.colliderQuery,
          groundHeightFn: surfaceHeightAt,
          onCutKiteCollected: (cutId, sim) => opts.onCutKiteCollected?.(cutId, sim),
        },
      );

      for (const v of this.manualVisuals) {
        this.syncManualVisual(
          v,
          elapsedTime,
          dt,
          opts.boxColliders,
          opts.cylinderColliders,
          opts.colliderQuery,
        );
      }
      return collected;
    }

    if (!this.simState) return [];

    const collected = stepHunterSimulation(this.simState, candidates, dt, {
      boxColliders: opts.boxColliders,
      cylinderColliders: opts.cylinderColliders,
      colliderQuery: opts.colliderQuery,
      groundHeightFn: surfaceHeightAt,
      onCutKiteCollected: opts.onCutKiteCollected,
    });

    for (const v of this.visuals) {
      const s = v.sim;
      v.root.visible = s.active;
      if (!s.active) {
        v.reelLineMesh.visible = false;
        continue;
      }

      v.root.position.set(s.x, s.y, s.z);
      v.root.rotation.y = s.yaw;

      if (s.state === 'recovering') {
        const pullWave = Math.sin(s.animPhase * 1.4);
        v.leftArm.rotation.x = 1.05 + pullWave * 0.42;
        v.rightArm.rotation.x = 1.05 - pullWave * 0.42;
        v.leftLeg.rotation.x = 0.08;
        v.rightLeg.rotation.x = -0.08;
        v.headGroup.rotation.x = -0.15;

        const t = Math.min(1, s.recoveryTimer / Math.max(0.2, s.recoveryDuration));
        const handX = s.x - Math.sin(s.yaw) * 0.35;
        const handY = s.y + 1.15;
        const handZ = s.z - Math.cos(s.yaw) * 0.35;
        const tipX = s.recoveryKiteX + (handX - s.recoveryKiteX) * t;
        const tipY = s.recoveryKiteY + (handY - s.recoveryKiteY) * t;
        const tipZ = s.recoveryKiteZ + (handZ - s.recoveryKiteZ) * t;

        v.reelLinePos[0] = handX;
        v.reelLinePos[1] = handY;
        v.reelLinePos[2] = handZ;
        v.reelLinePos[3] = tipX;
        v.reelLinePos[4] = tipY;
        v.reelLinePos[5] = tipZ;
        (v.reelLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        v.reelLineMesh.visible = true;
      } else if (v.bikeVisual) {
        v.reelLineMesh.visible = false;
        v.leftArm.rotation.x = 1.02;
        v.rightArm.rotation.x = 1.02;
        v.leftArm.rotation.z = 0.06;
        v.rightArm.rotation.z = -0.06;
        v.leftLeg.rotation.x = Math.sin(s.animPhase) * 0.48 + 0.35;
        v.rightLeg.rotation.x = Math.sin(s.animPhase + Math.PI) * 0.48 + 0.35;
        v.headGroup.rotation.x = -0.05;

        const wheelRot = s.animPhase * 1.15;
        v.bikeVisual.frontWheel.rotation.x = -wheelRot;
        v.bikeVisual.rearWheel.rotation.x = -wheelRot;
        v.bikeVisual.forkGroup.rotation.y = s.steerAngle;
        v.bikeVisual.crankGroup.rotation.x = -s.animPhase;
      } else {
        v.reelLineMesh.visible = false;
        const stride = Math.sin(s.animPhase) * (s.state === 'chasing' ? 0.72 : 0.45);
        v.leftLeg.rotation.x = stride;
        v.rightLeg.rotation.x = -stride;
        v.leftArm.rotation.x = -stride * 0.85;
        v.rightArm.rotation.x = stride * 0.85;
        v.headGroup.rotation.x = 0.05;
      }
    }

    return collected;
  }

  private syncManualVisual(
    v: ManualXepeiroVisualSlot,
    elapsedTime: number,
    dt: number,
    boxColliders?: BoxCollider[],
    cylinderColliders?: CylinderCollider[],
    colliderQuery?: ColliderQueryFn,
  ): void {
    const s = v.sim;
    const a = v.actor;
    a.group.position.set(s.x, s.y, s.z);
    a.group.rotation.y = s.yaw;

    const kiteSim = s.kiteSim;
    const kp = kiteSim?.kite ?? null;
    const isLaunchingKite =
      (s.state === 'launching' || s.state === 'flying') &&
      Boolean(kiteSim?.launchPhaseActive) &&
      kp?.mode === 'stowed';
    const isFlyingKite =
      (s.state === 'launching' || s.state === 'flying') && kp?.mode === 'flying';
    const showCarretilha = Boolean(
      kiteSim && (s.state === 'launching' || s.state === 'flying') && !a.bikeVisual,
    );
    a.carretilha.group.visible = showCarretilha;

    if (s.state === 'recovering') {
      v.wasFlyingKite = false;
      this.hideSlotKiteVisuals(v);
      const pullWave = Math.sin(s.animPhase * 1.4);
      a.leftArm.rotation.set(1.05 + pullWave * 0.42, 0, 0, 'YXZ');
      a.rightArm.rotation.set(1.05 - pullWave * 0.42, 0, 0, 'YXZ');
      a.leftLeg.rotation.x = 0.08;
      a.rightLeg.rotation.x = -0.08;
      a.headGroup.rotation.set(-0.15, 0, 0, 'YXZ');

      const t = Math.min(1, s.recoveryTimer / Math.max(0.2, s.recoveryDuration));
      const handX = s.x - Math.sin(s.yaw) * 0.35;
      const handY = s.y + 1.15;
      const handZ = s.z - Math.cos(s.yaw) * 0.35;
      v.reelLinePos[0] = handX;
      v.reelLinePos[1] = handY;
      v.reelLinePos[2] = handZ;
      v.reelLinePos[3] = s.recoveryKiteX + (handX - s.recoveryKiteX) * t;
      v.reelLinePos[4] = s.recoveryKiteY + (handY - s.recoveryKiteY) * t;
      v.reelLinePos[5] = s.recoveryKiteZ + (handZ - s.recoveryKiteZ) * t;
      (v.reelLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      v.reelLineMesh.visible = true;
      return;
    }

    v.reelLineMesh.visible = false;

    if (kiteSim && kp && (s.state === 'launching' || s.state === 'flying')) {
      if (a.bikeVisual) {
        a.carretilha.group.visible = true;
      }
      if (v.line && Math.abs(kp.reelVelocity) > 0.05 && kp.mode === 'flying') {
        v.line.sim.windingPhase += kp.reelVelocity * dt * 2.2;
      } else if (v.line && isLaunchingKite && (kiteSim.launchProgress ?? 0) > 0.55) {
        v.line.sim.windingPhase -= dt * 6.5;
      }
      if (v.line) {
        a.carretilha.spoolGroup.rotation.x = v.line.sim.windingPhase;
        a.carretilha.setWoundFillRatio(
          computeReelWoundFillRatio({
            connected: kp.mode === 'flying',
            lineLength: kp.lineLength,
            maxLineLength: kiteSim.maxLineLength,
            isRetracting: false,
            retractProgress: 0,
          }),
        );
      }

      if (isLaunchingKite) {
        const p = kiteSim.launchProgress ?? 0;
        a.leftArm.rotation.set(0.88, 0.24, 0, 'YXZ');
        if (p < 0.48) {
          const t = p / 0.48;
          a.rightArm.rotation.set(0.45 + t * 0.78, 0.12 * t, -0.15 * t, 'YXZ');
          a.headGroup.rotation.set(0.2 + t * 0.14, 0, 0, 'YXZ');
        } else {
          const t = (p - 0.48) / 0.52;
          a.rightArm.rotation.set(1.23 - t * 1.45, 0.12 * (1 - t), 0, 'YXZ');
          a.headGroup.rotation.set(0.34, 0, 0, 'YXZ');
        }
      } else if (isFlyingKite) {
        const dxK = kp.x - s.x;
        const dyK = kp.y - (s.y + 1.45);
        const dzK = kp.z - s.z;
        const horizK = Math.max(0.5, Math.hypot(dxK, dzK));
        let headLocalYaw = Math.atan2(-dxK, -dzK) - s.yaw;
        while (headLocalYaw > Math.PI) headLocalYaw -= Math.PI * 2;
        while (headLocalYaw < -Math.PI) headLocalYaw += Math.PI * 2;
        headLocalYaw = Math.max(-0.55, Math.min(0.55, headLocalYaw));
        const headPitchK = Math.max(0.08, Math.min(0.75, Math.atan2(dyK, horizK) * 0.65));
        a.headGroup.rotation.set(headPitchK, headLocalYaw, 0, 'YXZ');

        a.leftArm.rotation.set(0.88, 0.2, 0, 'YXZ');
        if (kp.isPulling) {
          const stroke = Math.sin(elapsedTime * 10.5 + kiteSim.aiSeed);
          a.rightArm.rotation.set(1.18 + stroke * 0.26, 0.08, stroke * 0.08, 'YXZ');
        } else {
          const flick = Math.sin(elapsedTime * 4.6 + kiteSim.aiSeed);
          a.rightArm.rotation.set(1.28 + Math.sin(elapsedTime * 2.8) * 0.14, flick * 0.16, flick * 0.12, 'YXZ');
        }
      } else {
        a.leftArm.rotation.set(0.68, 0.15, 0, 'YXZ');
        a.rightArm.rotation.set(0.45 + Math.sin(elapsedTime * 1.8) * 0.06, 0, 0, 'YXZ');
        a.headGroup.rotation.set(0.14, Math.sin(elapsedTime * 0.8 + s.animPhase) * 0.18, 0, 'YXZ');
      }

      if (!a.bikeVisual) {
        const stride = Math.sin(kiteSim.player.walkDistance * 5.0 + kiteSim.aiSeed) * 0.22;
        a.leftLeg.rotation.x = stride;
        a.rightLeg.rotation.x = -stride;
      }

      a.group.updateMatrixWorld(true);
      a.handLineWorld.copy(a.handLineLocal).applyMatrix4(a.rightArm.matrixWorld);
      a.carretilha.spoolExitAnchor.getWorldPosition(a.spoolWorld);
      a.carretilha.cupLipAnchor.getWorldPosition(a.cupLipWorld);
      const guides = [
        { x: a.spoolWorld.x, y: a.spoolWorld.y, z: a.spoolWorld.z },
        { x: a.cupLipWorld.x, y: a.cupLipWorld.y, z: a.cupLipWorld.z },
      ];

      if (v.kite && v.line && v.cabrestoMesh && v.cabrestoPos && v.cabrestoGeo) {
        v.kite.group.visible = isFlyingKite || isLaunchingKite;
        v.cabrestoMesh.visible = isFlyingKite;
        v.rabiola?.setVisible(isFlyingKite);
        v.line.setVisible(isFlyingKite || isLaunchingKite);

        if (isLaunchingKite) {
          v.wasFlyingKite = false;
          const p = kiteSim.launchProgress ?? 0;
          const liftOut = Math.max(0, (p - 0.45) / 0.55);
          v.kite.group.position.set(
            a.handLineWorld.x - Math.sin(s.yaw) * (0.3 + liftOut * 1.65),
            a.handLineWorld.y + 0.35 + liftOut * 1.15,
            a.handLineWorld.z - Math.cos(s.yaw) * (0.3 + liftOut * 1.65),
          );
          v.kite.group.rotation.order = 'YXZ';
          v.kite.group.rotation.set(0.24 + liftOut * 0.1, s.yaw + 0.12, 0, 'YXZ');
          v.kite.setWingFlex(0);
          v.kite.group.updateMatrixWorld(true);
          _xpTmp3.copy(v.kite.anchors.bridleBottom).applyMatrix4(v.kite.group.matrixWorld);
          v.line.update({
            reelExit: a.handLineWorld,
            guidePoints: guides,
            kiteAttach: _xpTmp3,
            connectedToKite: true,
            lineLength: 2.6,
            tension: 0.25,
            desbiqueActive: false,
            desbiqueSlack: 0,
            desbiquePulse: 0,
            isPulling: false,
            letOutSlack: 0,
            reelVelocity: 0,
            windX: kp.windX,
            windY: kp.windY,
            windZ: kp.windZ,
            kiteVx: 0,
            kiteVy: 0,
            kiteVz: 0,
            elapsedTime,
            dt,
            groundHeightFn: surfaceHeightAt,
            boxColliders,
            cylinderColliders,
            colliderQuery,
          });
          return;
        }

        if (isFlyingKite) {
          const justEnteredFlight = !v.wasFlyingKite;
          v.wasFlyingKite = true;

          v.kite.group.position.set(kp.x, kp.y, kp.z);
          v.kite.group.rotation.order = 'YXZ';
          v.kite.group.rotation.set(kp.pitch, kp.yaw, kp.roll, 'YXZ');
          v.kite.setWingFlex(kp.wingFlex);
          v.kite.group.updateMatrixWorld(true);

          if (v.rabiola) {
            _xpTmp1.copy(v.kite.anchors.tailAnchor).applyMatrix4(v.kite.group.matrixWorld);
            if (justEnteredFlight) {
              _xpTmp2.set(kp.windX, Math.min(-0.18, kp.windY * 0.35 - 0.18), kp.windZ);
              v.rabiola.resetAt(_xpTmp1, _xpTmp2);
            } else {
              _xpTmp3.copy(v.kite.anchors.topTip).applyMatrix4(v.kite.group.matrixWorld);
              const faceNx = Math.sin(kp.yaw) * Math.cos(kp.pitch);
              const faceNy = -Math.sin(kp.pitch);
              const faceNz = Math.cos(kp.yaw) * Math.cos(kp.pitch);
              v.rabiola.update(
                _xpTmp1,
                {
                  windX: kp.windX,
                  windY: kp.windY,
                  windZ: kp.windZ,
                  kiteVx: kp.vx,
                  kiteVy: kp.vy,
                  kiteVz: kp.vz,
                  desbiquePulse: kp.desbiquePulse,
                  isPulling: kp.isPulling,
                  desbiqueActive: kp.desbiqueActive,
                  kiteBicoAngVel: kp.bicoAngVel,
                  tension: kp.tension,
                  kiteCenterWorld: { x: kp.x, y: kp.y, z: kp.z },
                  kiteTopWorld: { x: _xpTmp3.x, y: _xpTmp3.y, z: _xpTmp3.z },
                  kiteFaceNormal: { x: faceNx, y: faceNy, z: faceNz },
                  kiteClearanceRadius: 0.58,
                },
                elapsedTime,
                dt,
                surfaceHeightAt,
              );
            }
          }

          _xpTmp1.copy(v.kite.anchors.bridleTop).applyMatrix4(v.kite.group.matrixWorld);
          _xpTmp2.copy(v.kite.anchors.bridleBottom).applyMatrix4(v.kite.group.matrixWorld);
          computeLocalBridleKnot(
            v.kite.anchors.bridleTop,
            v.kite.anchors.bridleBottom,
            v.kite.scale,
            _xpTmp3,
          ).applyMatrix4(v.kite.group.matrixWorld);

          v.cabrestoPos[0] = _xpTmp1.x;
          v.cabrestoPos[1] = _xpTmp1.y;
          v.cabrestoPos[2] = _xpTmp1.z;
          v.cabrestoPos[3] = _xpTmp3.x;
          v.cabrestoPos[4] = _xpTmp3.y;
          v.cabrestoPos[5] = _xpTmp3.z;
          v.cabrestoPos[6] = _xpTmp2.x;
          v.cabrestoPos[7] = _xpTmp2.y;
          v.cabrestoPos[8] = _xpTmp2.z;
          (v.cabrestoGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

          if (justEnteredFlight) {
            v.line.resetAt(a.handLineWorld, _xpTmp3, guides);
          } else {
            v.line.update({
              reelExit: a.handLineWorld,
              guidePoints: guides,
              kiteAttach: _xpTmp3,
              connectedToKite: true,
              lineLength: kp.lineLength,
              tension: kp.tension,
              desbiqueActive: kp.desbiqueActive,
              desbiqueSlack: kp.desbiqueSlack,
              desbiquePulse: kp.desbiquePulse,
              isPulling: kp.isPulling,
              letOutSlack: kp.letOutSlack,
              reelVelocity: kp.reelVelocity,
              windX: kp.windX,
              windY: kp.windY,
              windZ: kp.windZ,
              kiteVx: kp.vx,
              kiteVy: kp.vy,
              kiteVz: kp.vz,
              elapsedTime,
              dt,
              groundHeightFn: surfaceHeightAt,
              boxColliders,
              cylinderColliders,
              colliderQuery,
            });
          }
          return;
        }
      }
      v.wasFlyingKite = false;
      this.hideSlotKiteVisuals(v);
      return;
    }

    // Patrol or Chasing locomotion (bike or foot)
    v.wasFlyingKite = false;
    this.hideSlotKiteVisuals(v);

    if (a.bikeVisual) {
      a.leftArm.rotation.set(1.02, 0, 0.06, 'YXZ');
      a.rightArm.rotation.set(1.02, 0, -0.06, 'YXZ');
      const movingFactor = Math.min(1, s.speed / 1.5);
      a.leftLeg.rotation.x = Math.sin(s.animPhase) * 0.48 * movingFactor + 0.35;
      a.rightLeg.rotation.x = Math.sin(s.animPhase + Math.PI) * 0.48 * movingFactor + 0.35;
      a.headGroup.rotation.set(
        -0.04 + Math.sin(s.animPhase * 0.4) * 0.06,
        Math.sin(elapsedTime * 0.9 + s.patrolAngle) * 0.25,
        0,
        'YXZ',
      );

      const wheelRot = s.animPhase * 1.15;
      a.bikeVisual.frontWheel.rotation.x = -wheelRot;
      a.bikeVisual.rearWheel.rotation.x = -wheelRot;
      a.bikeVisual.forkGroup.rotation.y = s.steerAngle;
      a.bikeVisual.crankGroup.rotation.x = -s.animPhase;
    } else {
      const moveScale = Math.min(1, s.speed / 1.4);
      const stride = Math.sin(s.animPhase) * (s.state === 'chasing' ? 0.72 : 0.45) * moveScale;
      a.leftLeg.rotation.x = stride;
      a.rightLeg.rotation.x = -stride;
      a.leftArm.rotation.set(-stride * 0.85, 0, 0, 'YXZ');
      a.rightArm.rotation.set(stride * 0.85, 0, 0, 'YXZ');
      a.headGroup.rotation.set(
        0.08 + Math.sin(elapsedTime * 1.2) * 0.06,
        Math.sin(elapsedTime * 1.0 + s.patrolAngle) * 0.34,
        0,
        'YXZ',
      );
    }
  }

  private hideSlotKiteVisuals(v: ManualXepeiroVisualSlot): void {
    if (v.kite) v.kite.group.visible = false;
    v.rabiola?.setVisible(false);
    v.line?.setVisible(false);
    if (v.cabrestoMesh) v.cabrestoMesh.visible = false;
  }

  public getFlyingKiteStates(): KitePhysicsState[] {
    const out: KitePhysicsState[] = [];
    for (const s of this.manualSims) {
      if (
        (s.state === 'flying' || s.state === 'launching') &&
        s.kiteSim &&
        s.kiteSim.kite.mode === 'flying'
      ) {
        out.push(s.kiteSim.kite);
      }
    }
    return out;
  }

  public getFlyingCount(): number {
    let count = 0;
    for (const s of this.manualSims) {
      if (s.kiteSim && s.kiteSim.kite.mode === 'flying') count++;
    }
    return count;
  }

  public getCountsSnapshot(): HunterCountsSnapshot {
    if (this.isManualMode) {
      let bairroActive = 0;
      let favelaActive = 0;
      for (const s of this.manualSims) {
        if (s.region === 'bairro') bairroActive++;
        else favelaActive++;
      }
      return {
        bairroTarget: bairroActive,
        bairroActive,
        favelaTarget: favelaActive,
        favelaActive,
      };
    }
    return getHunterCountsSnapshot(this.simState!);
  }

  public dispose(): void {
    for (const v of this.visuals) {
      this.scene.remove(v.root);
      this.scene.remove(v.reelLineMesh);
      v.reelLineGeo.dispose();
    }
    for (const v of this.manualVisuals) {
      this.scene.remove(v.actor.group);
      v.actor.dispose();
      this.scene.remove(v.reelLineMesh);
      v.reelLineGeo.dispose();
      if (v.kite) {
        this.scene.remove(v.kite.group);
        v.kite.dispose();
      }
      if (v.rabiola) {
        this.scene.remove(v.rabiola.group);
        v.rabiola.dispose();
      }
      if (v.line) {
        this.scene.remove(v.line.lineMesh);
        v.line.dispose();
      }
      if (v.cabrestoMesh) {
        this.scene.remove(v.cabrestoMesh);
        v.cabrestoGeo?.dispose();
        v.cabrestoMat?.dispose();
      }
    }
    this.reelLineMat.dispose();
    this.visuals.length = 0;
    this.manualVisuals.length = 0;
    this.manualSims.length = 0;
  }
}
