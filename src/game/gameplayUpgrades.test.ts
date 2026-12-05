import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  BOT_PERSONALITIES,
  createInitialBotSims,
  severBotKite,
  stepBotSim,
  type BotPersonality,
} from './kiteBots';
import {
  createInitialCruzoState,
  createInitialRabiolaSnagState,
  createRabiolaPicotadaPairState,
  stepRabiolaPicotadaPair,
  stepRabiolaSnagSystem,
} from './kiteCruzo';
import { createInitialKiteState, stepKitePhysics } from './kitePhysics';
import { DetachedRabiolaEntity, KiteRabiola } from './kiteRabiola';
import {
  buildWireKiteDecorationsLayer,
  evaluateWireSpanPointAndTangent,
  generateWireDecorationPlacements,
  type WireDecorationKind,
} from './wireDecorations';
import { buildNeighborhoodData } from './worldLayout';

const flatGround = () => 0;

function makeLineSegmentArray(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  count = 24,
): Float32Array {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    arr[i * 3] = ax + (bx - ax) * t;
    arr[i * 3 + 1] = ay + (by - ay) * t;
    arr[i * 3 + 2] = az + (bz - az) * t;
  }
  return arr;
}

function makePlayer(x = 0, z = 20) {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    isGrounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    walkDistance: 0,
    isSprinting: false,
  };
}

test('Kites have snappy duel puxão/tenteio speed and rabiola spine stays behind kite sail without clipping', () => {
  const player = makePlayer(0, 20);
  const kite = createInitialKiteState(player);
  kite.lineLength = 42;
  kite.targetLineLength = 42;

  let peakPuxaoSpeed = 0;
  for (let i = 0; i < 30; i++) {
    stepKitePhysics(
      kite,
      player,
      { isPulling: true, isSpinning: false, reelInSteps: 0, letOutSteps: 0 },
      i * 0.03,
      0.03,
      flatGround,
    );
    const spd = Math.hypot(kite.vx, kite.vy, kite.vz);
    if (spd > peakPuxaoSpeed) peakPuxaoSpeed = spd;
  }
  assert.ok(
    peakPuxaoSpeed >= 10.5,
    `Expected fast responsive duel puxão speed >= 10.5 m/s, got ${peakPuxaoSpeed.toFixed(2)}`,
  );

  // Check rabiola anti-clipping behind kite sail plane even during steep backward swing
  const rab = new KiteRabiola({ totalLengthMeters: 10 });
  const tailPos = new THREE.Vector3(kite.x, kite.y - 0.55, kite.z);
  rab.resetAt(tailPos, new THREE.Vector3(0, -0.3, -1));

  // Push kite forward toward rabiola (face normal +Z) and verify spine nodes stay clear behind face
  const faceNormal = { x: 0, y: 0, z: 1 };
  for (let i = 0; i < 20; i++) {
    rab.update(
      tailPos,
      {
        windX: 0,
        windY: 0,
        windZ: -8.5,
        kiteVx: 0,
        kiteVy: 0,
        kiteVz: -14.0,
        desbiquePulse: 0.4,
        isPulling: true,
        desbiqueActive: false,
        tension: 0.9,
        kiteCenterWorld: { x: kite.x, y: kite.y, z: kite.z },
        kiteFaceNormal: faceNormal,
        kiteClearanceRadius: 0.8,
      },
      1 + i * 0.03,
      0.03,
      flatGround,
    );
  }
  const sp = rab.getSpinePositions();
  for (let n = 1; n <= 7; n++) {
    const dx = sp[n * 3] - kite.x;
    const dy = sp[n * 3 + 1] - kite.y;
    const dz = sp[n * 3 + 2] - kite.z;
    const horizDist = Math.hypot(dx, dy);
    if (horizDist < 0.72) {
      const signedDepth = dx * faceNormal.x + dy * faceNormal.y + dz * faceNormal.z;
      assert.ok(
        signedDepth <= -0.04,
        `Spine node ${n} clipped in front of kite sail (signedDepth=${signedDepth.toFixed(3)})`,
      );
    }
  }
  rab.dispose();
});

test('Bot AI has varied personalities, reacts tactically to opponents, and enters cut_shock on severBotKite', () => {
  const bots = createInitialBotSims();
  const seenPersonalities = new Set<BotPersonality>(bots.map((b) => b.personality));
  for (const p of BOT_PERSONALITIES) {
    assert.equal(seenPersonalities.has(p), true, `Missing bot personality ${p}`);
  }

  const aggrBot = bots.find((b) => b.personality === 'agressivo')!;
  const defBot = bots.find((b) => b.personality === 'defensivo')!;
  aggrBot.kite.mode = 'flying';
  aggrBot.launchPhaseActive = false;
  defBot.kite.mode = 'flying';
  defBot.launchPhaseActive = false;

  const targetOpp = {
    id: 'opp-1',
    kiteX: aggrBot.kite.x + 12,
    kiteY: aggrBot.kite.y + 3,
    kiteZ: aggrBot.kite.z - 6,
    kiteVx: 0,
    kiteVy: 0,
    kiteVz: 0,
    lineLength: aggrBot.kite.lineLength,
    lineId: 'linha-comum',
    isPulling: false,
    tension: 0.5,
  };
  for (let i = 0; i < 6; i++) {
    stepBotSim(aggrBot, 10 + i * 0.04, 0.04, false, flatGround, [], undefined, {
      opponents: [targetOpp],
      rabiolaSnagged: false,
    });
  }
  assert.equal(
    aggrBot.aiMode === 'hunting_cruzo' || aggrBot.aiMode === 'attacking_cruzo',
    true,
    `Aggressive bot should hunt/attack nearby opponent, got ${aggrBot.aiMode}`,
  );
  assert.equal(aggrBot.aiTargetId, 'opp-1');

  const threatOpp = {
    id: 'opp-threat',
    kiteX: defBot.kite.x + 5,
    kiteY: defBot.kite.y + 1,
    kiteZ: defBot.kite.z + 2,
    kiteVx: -2,
    kiteVy: 0,
    kiteVz: 0,
    lineLength: defBot.kite.lineLength,
    lineId: 'linha-chilena',
    isPulling: true,
    tension: 0.9,
  };
  stepBotSim(defBot, 10, 0.04, false, flatGround, [], undefined, {
    opponents: [threatOpp],
    rabiolaSnagged: false,
  });
  assert.equal(defBot.aiMode, 'defending_evade', 'Defensive bot should evade close aggressive threat');

  // Severing bot kite triggers cut_shock reaction timer and stops autonomous flight
  severBotKite(aggrBot, 55);
  assert.equal(aggrBot.kite.mode, 'lost');
  assert.equal(aggrBot.aiMode, 'cut_shock');
  assert.ok(aggrBot.cutReactionTimer > 2.0);
  for (let i = 0; i < 12; i++) {
    stepBotSim(aggrBot, 11 + i * 0.05, 0.05, false, flatGround, [], undefined);
  }
  assert.ok(aggrBot.cutReactionTimer < 2.0 && aggrBot.cutReactionTimer > 1.4);
});

test('Wire decorations restore all 5 types anchored cleanly on power lines and poles without duplicates', () => {
  const world = buildNeighborhoodData();
  const spans = [];
  const poleMap = new Map(world.poles.map((p) => [p.id, p]));
  for (const [aId, bId] of world.wireLinks) {
    const pA = poleMap.get(aId);
    const pB = poleMap.get(bId);
    if (!pA || !pB) continue;
    if (Math.hypot(pA.x - pB.x, pA.z - pB.z) > 75) continue;
    for (const offset of [-0.55, 0.55]) {
      const aY = pA.baseY ?? 0;
      const bY = pB.baseY ?? 0;
      const start = { x: pA.x + offset * 0.35, y: aY + 8.15, z: pA.z + offset * 0.35 };
      const end = { x: pB.x + offset * 0.35, y: bY + 8.15, z: pB.z + offset * 0.35 };
      const mid = {
        x: (start.x + end.x) * 0.5,
        y: (start.y + end.y) * 0.5 - (0.56 + Math.abs(offset) * 0.12),
        z: (start.z + end.z) * 0.5,
      };
      spans.push({
        ax: start.x,
        ay: start.y,
        az: start.z,
        mx: mid.x,
        my: mid.y,
        mz: mid.z,
        bx: end.x,
        by: end.y,
        bz: end.z,
      });
    }
  }

  const placements = generateWireDecorationPlacements(spans, world.poles);
  assert.ok(placements.length >= 16);

  const kinds = new Set<WireDecorationKind>(placements.map((p) => p.kind));
  assert.equal(kinds.has('whole_kite'), true);
  assert.equal(kinds.has('kite_with_rabiola'), true);
  assert.equal(kinds.has('torn_kite'), true);
  assert.equal(kinds.has('loose_rabiola'), true);
  assert.equal(kinds.has('bamboo_frame_scraps'), true);

  // Check zero duplicate locations and exact anchor alignment on Bezier curves / pole arms
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    if (p.host === 'wire') {
      const { point } = evaluateWireSpanPointAndTangent(spans[p.spanIndex], p.t);
      assert.ok(
        Math.hypot(p.anchor.x - point.x, p.anchor.y - point.y, p.anchor.z - point.z) < 1e-4,
        'Wire decoration must sit strictly on power wire Bezier curve',
      );
    }
    for (let j = i + 1; j < placements.length; j++) {
      const q = placements[j];
      const d = Math.hypot(
        p.anchor.x - q.anchor.x,
        p.anchor.y - q.anchor.y,
        p.anchor.z - q.anchor.z,
      );
      assert.ok(d > 1.0, `Duplicate/overlapping decoration detected at dist=${d.toFixed(2)}`);
    }
  }

  const layer = buildWireKiteDecorationsLayer(spans, world.poles, {
    maxAnisotropy: 1,
    castShadows: false,
  });
  assert.equal(layer.group.children.length, placements.length);
  layer.dispose();
});

test('Generalized rabiola picotada pair cuts only after friction + strong pull and spawns falling DetachedRabiolaEntity', () => {
  const player = makePlayer(0, 20);
  const cutterKite = createInitialKiteState(player);
  cutterKite.mode = 'flying';
  cutterKite.isPulling = false;
  cutterKite.tension = 0.4;

  const targetKite = createInitialKiteState(player);
  targetKite.mode = 'flying';
  targetKite.x = 2;
  targetKite.y = 14;
  targetKite.z = 8;

  const rab = new KiteRabiola({ totalLengthMeters: 10 });
  rab.resetAt(new THREE.Vector3(2, 13.5, 8), new THREE.Vector3(0, -0.35, -1));
  const sp = rab.getSpinePositions();
  const mid = Math.floor(rab.getSpineCount() * 0.5) * 3;
  const cutterLine = makeLineSegmentArray(0, 1.5, 20, sp[mid], sp[mid + 1], sp[mid + 2], 20);

  const pair = createRabiolaPicotadaPairState();
  // First 0.5s light contact: must NEVER cut
  for (let i = 0; i < 12; i++) {
    const res = stepRabiolaPicotadaPair(
      pair,
      cutterLine,
      0,
      20,
      'linha-chilena',
      cutterKite,
      rab.getSpinePositions(),
      rab.getSpineCount(),
      targetKite,
      0.04,
    );
    assert.equal(res.picotada, false);
  }

  // Strong pull + friction -> picotada triggers and DetachedRabiolaEntity falls smoothly to ground
  let picParam: number | null = null;
  for (let i = 0; i < 80; i++) {
    cutterKite.isPulling = true;
    cutterKite.tension = 0.92;
    const res = stepRabiolaPicotadaPair(
      pair,
      cutterLine,
      0,
      20,
      'linha-chilena',
      cutterKite,
      rab.getSpinePositions(),
      rab.getSpineCount(),
      targetKite,
      0.04,
    );
    if (res.picotada) {
      picParam = res.paramU;
      break;
    }
  }
  assert.ok(picParam !== null, 'Strong pull should complete rabiola picotada');
  const split = rab.splitAtParam(picParam);
  assert.ok(split !== null);
  const detached = new DetachedRabiolaEntity(
    split.severedMeters,
    split.severedSpineSlice,
    split.severedNodeCount,
  );
  for (let i = 0; i < 120; i++) {
    detached.update({ x: 1.2, y: 0, z: -1.8 }, i * 0.05, 0.05, flatGround);
  }
  assert.ok(detached.ageAfterLanding > 0, 'Detached rabiola piece should fall to ground cleanly');
  detached.dispose();
  rab.dispose();
});

test('Direct kite_body aparo contact on a flying bot severs bot kite cleanly with snagBotCutId', () => {
  const bots = createInitialBotSims();
  const bot = bots.find((b) => b.modelId === 'raia')!;
  bot.kite.mode = 'flying';
  bot.kite.x = 0;
  bot.kite.y = 14;
  bot.kite.z = 10;
  bot.kite.yaw = 0;
  bot.kite.pitch = 0;
  bot.kite.roll = 0;

  const playerPos = makePlayer(0, 22);
  const pk = createInitialKiteState(playerPos);
  pk.mode = 'flying';
  pk.isPulling = true;
  pk.tension = 0.9;
  const pLine = makeLineSegmentArray(0, 1.35, 22, 0, 18, 4, 24);

  const cruzo = createInitialCruzoState();
  const snag = createInitialRabiolaSnagState();
  let cutBotId: string | null = null;

  for (let i = 0; i < 80; i++) {
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      pk,
      pLine,
      2,
      24,
      'linha-chilena',
      [
        {
          mode: 'bot_flying',
          targetId: bot.id,
          targetName: bot.name,
          botLineId: 'linha-comum',
          botKite: bot.kite,
          rabiolaPositions: new Float32Array(0),
          rabiolaCount: 0,
        },
      ],
      0.04,
      { playerPos },
    );
    if (res.snagBotCutId) {
      cutBotId = res.snagBotCutId;
      break;
    }
  }
  assert.equal(cutBotId, bot.id, 'kite_body aparo pull must sever bot kite via snagBotCutId');
});
