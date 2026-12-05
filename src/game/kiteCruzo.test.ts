import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  BOT_PRESETS,
  createInitialBotSims,
  severBotKite,
  stepBotSim,
} from './kiteBots';
import {
  canRecoverCutKite,
  createInitialCruzoState,
  stepCruzoSystem,
  stepCutKiteGlideFall,
} from './kiteCruzo';
import {
  addCapturedKiteToInventory,
  createInitialInventoryState,
  equipKite,
  getEquippedKite,
  KITE_CATALOG,
} from './kiteInventory';
import { KitePhysicalLine } from './kiteLine';
import { computeLineDuelRates } from './kiteLineTypes';
import { createInitialKiteState } from './kitePhysics';
import { KiteRabiola } from './kiteRabiola';

const flatGround = () => 0;

function makeStraightLinePositions(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  nodeCount = 24,
): Float32Array {
  const arr = new Float32Array(nodeCount * 3);
  for (let i = 0; i < nodeCount; i++) {
    const t = i / (nodeCount - 1);
    arr[i * 3] = ax + (bx - ax) * t;
    arr[i * 3 + 1] = ay + (by - ay) * t;
    arr[i * 3 + 2] = az + (bz - az) * t;
  }
  return arr;
}

test('Bots spawn with varied kites flying naturally under wind and AI phases', () => {
  const bots = createInitialBotSims();
  assert.ok(bots.length >= 18);
  assert.equal(bots.length, BOT_PRESETS.length);

  const ids = new Set(bots.map((b) => b.id));
  assert.equal(ids.size, bots.length);

  const seenModels = new Set(bots.map((b) => b.modelId));
  assert.ok(seenModels.has('flechinha'));
  assert.ok(seenModels.has('peixinho'));
  assert.ok(seenModels.has('tradicional'));

  const target = bots[0];
  const startKiteX = target.kite.x;
  const startKiteZ = target.kite.z;
  const phasesSeen = new Set<string>([target.aiPhase]);

  for (let i = 0; i < 160; i++) {
    stepBotSim(target, 2.0 + i * 0.03, 0.03, false, flatGround);
    phasesSeen.add(target.aiPhase);
    assert.ok(Number.isFinite(target.kite.x));
    assert.ok(Number.isFinite(target.kite.y));
    assert.ok(Number.isFinite(target.kite.z));
  }

  assert.equal(target.kite.mode, 'flying');
  assert.ok(target.kite.y > 5, `bot kite should stay aloft, got y=${target.kite.y}`);
  assert.ok(target.player.walkDistance > 0.1, 'bot should step naturally on the ground');
  assert.ok(
    Math.hypot(target.kite.x - startKiteX, target.kite.z - startKiteZ) > 0.05,
    'bot kite should move naturally with wind and maneuvers',
  );
  assert.ok(phasesSeen.size >= 2, 'bot AI should cycle between kite control phases');
});

test('Cruzo detects 3D line crossing, pins/hooks physical lines, and transfers tension/drag', () => {
  const bots = createInitialBotSims();
  const bot = bots[0];
  const playerKite = createInitialKiteState({
    x: 0,
    y: 0,
    z: 20,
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
  });
  playerKite.vx = 5.0;
  playerKite.vz = -4.0;
  playerKite.tension = 0.25;
  bot.kite.vx = -4.5;
  bot.kite.vz = 3.5;
  bot.kite.tension = 0.82;

  // Player line runs roughly from (0, 1.5, 20) to (10, 14, 10)
  // Bot line runs roughly from (10, 1.5, 20) to (0, 14, 10) — crossing around (5, 7.75, 15)
  const playerPos = makeStraightLinePositions(0, 1.5, 20, 10, 14, 10, 24);
  const botPos = makeStraightLinePositions(10, 1.5, 20, 0, 14, 10, 24);

  const cruzo = createInitialCruzoState();
  const res = stepCruzoSystem(
    cruzo,
    playerKite,
    playerPos,
    2,
    24,
    'linha-pura-55',
    [
      {
        botId: bot.id,
        botLineId: bot.lineId,
        botKite: bot.kite,
        linePositions: botPos,
        startNode: 0,
        nodeCount: 24,
      },
    ],
    0.03,
  );

  assert.equal(res.active, true);
  assert.equal(res.engagedBotId, bot.id);
  assert.ok(res.playerPin !== null);
  assert.ok(res.botPin !== null);
  assert.ok(playerKite.vx < 5.0, 'cruzo snag should slow/drag player kite velocity');
  assert.ok(playerKite.tension >= 0.34, 'cruzo contact should increase player line tension');

  // Verify physical line simulation bends around the cruzoPin (V-hook geometry)
  const physLine = new KitePhysicalLine(24);
  physLine.resetAt({ x: 0, y: 1.5, z: 20 }, { x: 10, y: 14, z: 10 });

  const customPin = {
    paramU: 0.5,
    contactPoint: { x: 5, y: 8.6, z: 15 },
    hookNormal: { x: 0, y: 1, z: 0 },
    hookOffset: 0.25,
    strength: 0.95,
  };
  const midIdx = 12 * 3;
  const unpinnedY = physLine.sim.positions[midIdx + 1];

  for (let i = 0; i < 12; i++) {
    physLine.update({
      reelExit: { x: 0, y: 1.5, z: 20 },
      kiteAttach: { x: 10, y: 14, z: 10 },
      connectedToKite: true,
      lineLength: 21,
      tension: 0.55,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 2.5,
      windY: 0,
      windZ: -1.5,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: i * 0.02,
      dt: 0.02,
      groundHeightFn: flatGround,
      cruzoPin: customPin,
    });
  }

  const pinnedY = physLine.sim.positions[midIdx + 1];
  assert.ok(
    pinnedY > unpinnedY + 0.4,
    `line should hook upward toward cruzo contact (${unpinnedY.toFixed(2)} -> ${pinnedY.toFixed(2)})`,
  );
  physLine.dispose();
});

test('Cut duel speed depends on equipped line type and severs bot kite cleanly', () => {
  const weakRates = computeLineDuelRates({
    playerLineId: 'linha-comum',
    botLineId: 'linha-encerada',
    playerTension: 0.65,
    botTension: 0.65,
    playerPulling: true,
    botPulling: false,
    relativeSlideSpeed: 4.0,
  });
  const strongRates = computeLineDuelRates({
    playerLineId: 'linha-chilena',
    botLineId: 'linha-encerada',
    playerTension: 0.65,
    botTension: 0.65,
    playerPulling: true,
    botPulling: false,
    relativeSlideSpeed: 4.0,
  });

  assert.ok(
    strongRates.botDamagePerSec > weakRates.botDamagePerSec * 2.0,
    'linha-chilena must cut opposing line significantly faster than linha-comum',
  );
  assert.ok(
    strongRates.playerDamagePerSec < weakRates.playerDamagePerSec,
    'higher durability line must take less damage per second',
  );

  const bots = createInitialBotSims();
  const bot = bots[0];
  const playerKite = createInitialKiteState({
    x: 0,
    y: 0,
    z: 20,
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
  });
  playerKite.isPulling = true;
  playerKite.tension = 0.85;

  const playerPos = makeStraightLinePositions(0, 1.5, 20, 10, 14, 10, 24);
  const botPos = makeStraightLinePositions(10, 1.5, 20, 0, 14, 10, 24);
  const cruzo = createInitialCruzoState();

  let botCutSeen = false;
  for (let i = 0; i < 120; i++) {
    const step = stepCruzoSystem(
      cruzo,
      playerKite,
      playerPos,
      2,
      24,
      'linha-chilena',
      [
        {
          botId: bot.id,
          botLineId: bot.lineId,
          botKite: bot.kite,
          linePositions: botPos,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.03,
    );
    if (step.botCut) {
      botCutSeen = true;
      break;
    }
  }
  assert.equal(botCutSeen, true, 'sustained cruzo with stronger line should cut bot line');

  const cutEntity = severBotKite(bot, 1);
  assert.equal(bot.kite.mode, 'lost');
  assert.ok(bot.cutCooldown > 5);
  assert.equal(cutEntity.botId, bot.id);
  assert.equal(cutEntity.modelId, bot.modelId);
});

test('Cut bot kite glides naturally with wind, falls slowly without rock drop, and rabiola stays reactive', () => {
  const bots = createInitialBotSims();
  const bot = bots[0];
  bot.kite.x = 4;
  bot.kite.y = 14;
  bot.kite.z = 8;
  bot.kite.vx = 1.6;
  bot.kite.vy = 0.2;
  bot.kite.vz = -1.2;

  const cut = severBotKite(bot, 1);
  const rabiola = new KiteRabiola({ totalLengthMeters: cut.rabiolaMeters });
  rabiola.resetAt(
    new THREE.Vector3(cut.x, cut.y, cut.z),
    new THREE.Vector3(2.5, -0.2, -3.5),
  );

  // Bot input no longer affects cut kite position
  const yBeforeBotStep = cut.y;
  stepBotSim(bot, 10, 0.03, false, flatGround);
  assert.equal(cut.y, yBeforeBotStep);

  let minVy = 0;
  let altitudeAfter1Sec = cut.y;
  const anchorVec = new THREE.Vector3();
  for (let i = 0; i < 650; i++) {
    const dt = 0.03;
    stepCutKiteGlideFall(cut, { x: 2.5, y: 0.1, z: -3.5 }, dt, flatGround);
    minVy = Math.min(minVy, cut.vy);
    if (i === 33) {
      altitudeAfter1Sec = cut.y;
    }
    anchorVec.set(cut.x, cut.y, cut.z);
    rabiola.update(
      anchorVec,
      {
        windX: 2.5,
        windY: 0.1,
        windZ: -3.5,
        kiteVx: cut.vx,
        kiteVy: cut.vy,
        kiteVz: cut.vz,
        desbiquePulse: 0.25,
        isPulling: false,
        desbiqueActive: !cut.hasLanded,
      },
      i * dt,
      dt,
      flatGround,
    );
  }

  assert.ok(
    altitudeAfter1Sec > 11.5,
    `cut kite should glide gently after 1s rather than plummeting (got ${altitudeAfter1Sec.toFixed(2)}m)`,
  );
  assert.ok(
    minVy >= -1.86,
    `cut kite sink speed must remain slow and bounded (minVy=${minVy.toFixed(2)})`,
  );
  assert.equal(cut.hasLanded, true, 'cut kite should eventually reach ground softly');
  assert.ok(Math.abs(cut.y - 0.24) < 0.05);

  // Ensure rabiola nodes remained completely finite during & after the fall
  const spineLine = rabiola.group.children.find(
    (c): c is THREE.Line => (c as THREE.Line).isLine === true,
  );
  assert.ok(spineLine, 'rabiola spine line should exist');
  const posAttr = spineLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let idx = 0; idx < posAttr.count; idx++) {
    assert.ok(Number.isFinite(posAttr.getX(idx)));
    assert.ok(Number.isFinite(posAttr.getY(idx)));
    assert.ok(Number.isFinite(posAttr.getZ(idx)));
  }
  rabiola.dispose();
});

test('Player can recover cut kite with [E] into Pipas tab and cannot duplicate collection', () => {
  const bots = createInitialBotSims();
  const bot = bots[0]; // flechinha (category 'pipas')
  const cut = severBotKite(bot, 42);
  cut.x = 6;
  cut.y = 0.24;
  cut.z = 18;
  cut.hasLanded = true;

  // Too far away -> cannot recover
  assert.equal(canRecoverCutKite(cut, { x: 20, y: 0, z: 20 }), false);
  // Within pickup distance -> can recover
  assert.equal(canRecoverCutKite(cut, { x: 5.2, y: 0, z: 17.5 }), true);

  let inv = createInitialInventoryState();
  const initialCount = inv.kites.length;

  const first = addCapturedKiteToInventory(inv, {
    cutId: cut.cutId,
    modelId: cut.modelId,
    name: cut.kiteName,
    extraRabiolaMeters: 0,
    customization: cut.customization,
  });
  assert.ok(first.addedItem !== null);
  assert.equal(first.alreadyCollected, false);
  assert.equal(KITE_CATALOG[first.addedItem.modelId].category, 'pipas');
  inv = first.state;
  assert.equal(inv.kites.length, initialCount + 1);

  // Equipping the recovered kite works
  inv = equipKite(inv, first.addedItem.instanceId);
  assert.equal(getEquippedKite(inv)?.instanceId, first.addedItem.instanceId);

  // Trying to collect the same cut kite twice is rejected cleanly
  const dup = addCapturedKiteToInventory(inv, {
    cutId: cut.cutId,
    modelId: cut.modelId,
    name: cut.kiteName,
    extraRabiolaMeters: 0,
    customization: cut.customization,
  });
  assert.equal(dup.addedItem, null);
  assert.equal(dup.alreadyCollected, true);
  assert.equal(dup.state.kites.length, initialCount + 1);
});
