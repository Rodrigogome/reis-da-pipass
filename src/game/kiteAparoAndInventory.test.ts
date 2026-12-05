import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  BOT_PRESETS,
  BOT_RESPAWN_COOLDOWN_SEC,
  createBotVsBotPairState,
  createInitialBotSims,
  pickNextBotKiteSpec,
  severBotKite,
  stepBotSim,
  stepBotVsBotCruzoPair,
  stepBotVsCutKiteAparo,
  type BotCutAparoLinkState,
} from './kiteBots';
import {
  canRecoverCutKite,
  computeCutLineSegments,
  createCutKiteFromPlayerState,
  createInitialCruzoState,
  createInitialRabiolaSnagState,
  enforceHookedRabiolaConstraints,
  findNearestGrabbableTrailingLine,
  rotateLocalToWorld,
  stepCruzoSystem,
  stepCutKiteGlideFall,
  stepRabiolaSnagSystem,
  transferSnagToCutKite,
} from './kiteCruzo';
import {
  createDefaultCustomizationForModel,
  createSilkShape,
  type KiteModelId,
} from './kiteCustomization';
import {
  addCapturedKiteToInventory,
  createInitialInventoryState,
  detachLostKiteFromInventory,
  equipKite,
  kiteHasRabiola,
  KITE_CATALOG,
} from './kiteInventory';
import { CutTrailingLineSim, KiteLineSimulation, KitePhysicalLine } from './kiteLine';
import { computeBicoWorldDir, createInitialKiteState, stepKitePhysics } from './kitePhysics';
import { KiteRabiola } from './kiteRabiola';
import {
  buildKiteThumbnailSvg,
  WHITE_LINE_TUBE_IMAGE_URL,
} from './kiteThumbnail';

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

function makeDummyPlayer(x = 0, z = 20) {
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

test('Hooking a bot rabiola NEVER cuts on passive touch or cuts main line, coils smoothly, and executes real picotada under strong puxão + friction', () => {
  const bots = createInitialBotSims();
  const bot = bots[1]; // peixinho with rabiola
  const playerPos = makeDummyPlayer(0, 22);
  bot.kite.x = 1.5;
  bot.kite.y = 14;
  bot.kite.z = 9;
  bot.kite.vx = 0.2;
  bot.kite.vy = 0;
  bot.kite.vz = -0.2;

  // Bot main line stays far off to the right (x = 14) so player line NEVER touches bot main line
  const botMainLinePos = makeLineSegmentArray(14, 1.5, 22, 14, 14, 9, 24);

  const botRab = new KiteRabiola({ totalLengthMeters: bot.rabiolaMeters });
  botRab.resetAt(new THREE.Vector3(bot.kite.x, bot.kite.y, bot.kite.z), new THREE.Vector3(0, -0.4, -1));
  const rabPos = botRab.getSpinePositions();
  const midIdx = Math.floor(botRab.getSpineCount() * 0.5) * 3;
  const rx = rabPos[midIdx];
  const ry = rabPos[midIdx + 1];
  const rz = rabPos[midIdx + 2];

  const playerKite = createInitialKiteState(playerPos);
  playerKite.vx = 2.2;
  playerKite.vz = -1.1;
  playerKite.tension = 0.72;
  playerKite.isPulling = false;

  const handPos = { x: playerPos.x, y: 1.35, z: playerPos.z };
  const playerLinePos = makeLineSegmentArray(
    handPos.x,
    handPos.y,
    handPos.z,
    rx + 3,
    ry + 3,
    rz - 4,
    24,
  );
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    if (t <= 0.5) {
      const k = t * 2;
      playerLinePos[i * 3] = handPos.x + (rx - handPos.x) * k;
      playerLinePos[i * 3 + 1] = handPos.y + (ry - handPos.y) * k;
      playerLinePos[i * 3 + 2] = handPos.z + (rz - handPos.z) * k;
    } else {
      const k = (t - 0.5) * 2;
      playerLinePos[i * 3] = rx + 3.5 * k;
      playerLinePos[i * 3 + 1] = ry + 3.5 * k;
      playerLinePos[i * 3 + 2] = rz - 4.0 * k;
    }
  }

  const cruzo = createInitialCruzoState();
  const snag = createInitialRabiolaSnagState();

  // Stage 1: Passive contact for 2.0 seconds (50 ticks) -> stays snagged & coiled, NEVER picotas on light touch!
  let prevSpine = new Float32Array(botRab.getSpinePositions());
  let maxNodeStepAfterSettle = 0;

  for (let i = 0; i < 50; i++) {
    const dt = 0.04;
    const snagRes = stepRabiolaSnagSystem(
      snag,
      cruzo,
      playerKite,
      playerLinePos,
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
          rabiolaPositions: botRab.getSpinePositions(),
          rabiolaCount: botRab.getSpineCount(),
        },
      ],
      dt,
      { playerPos },
    );

    const cruzoRes = stepCruzoSystem(
      cruzo,
      playerKite,
      playerLinePos,
      2,
      24,
      'linha-chilena',
      [
        {
          botId: bot.id,
          botLineId: 'linha-comum',
          botKite: bot.kite,
          linePositions: botMainLinePos,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      dt,
    );

    assert.equal(snagRes.active, true, `rabiola should stay snagged passively at step ${i}`);
    assert.equal(snagRes.rabiolaPicotadaTargetId ?? null, null, 'must NOT picotar without strong pull');
    assert.equal(snagRes.snagBotCutId, null, 'rabiola snag must NEVER cut main line');
    assert.equal(cruzoRes.active, false, 'main-line cruzo must NOT trigger on rabiola alone');
    assert.equal(bot.kite.mode, 'flying');
    assert.ok(snagRes.rabiolaPin?.lineTangent, 'rabiolaPin carries lineTangent for helical wrap');

    botRab.update(
      new THREE.Vector3(bot.kite.x, bot.kite.y, bot.kite.z),
      {
        windX: 1.5,
        windY: 0,
        windZ: -1.5,
        kiteVx: bot.kite.vx,
        kiteVy: bot.kite.vy,
        kiteVz: bot.kite.vz,
        desbiquePulse: 0.2,
        isPulling: playerKite.isPulling,
        desbiqueActive: true,
      },
      i * dt,
      dt,
      flatGround,
      snagRes.rabiolaPin,
    );

    const curSpine = botRab.getSpinePositions();
    if (i > 20) {
      for (let n = 0; n < botRab.getSpineCount(); n++) {
        const idx = n * 3;
        const delta = Math.hypot(
          curSpine[idx] - prevSpine[idx],
          curSpine[idx + 1] - prevSpine[idx + 1],
          curSpine[idx + 2] - prevSpine[idx + 2],
        );
        if (delta > maxNodeStepAfterSettle) {
          maxNodeStepAfterSettle = delta;
        }
      }
    }
    prevSpine.set(curSpine);
  }

  assert.ok(
    maxNodeStepAfterSettle < 0.65,
    `coiled rabiola nodes must settle smoothly without jitter spikes (maxStep=${maxNodeStepAfterSettle.toFixed(3)})`,
  );

  // Verify embolada spine node physically hugs the contact point before picotada
  const pinIdx = Math.round(snag.sRabiola * (botRab.getSpineCount() - 1)) * 3;
  const wrappedSp = botRab.getSpinePositions();
  const knotDist = Math.hypot(
    wrappedSp[pinIdx] - snag.contactPoint.x,
    wrappedSp[pinIdx + 1] - snag.contactPoint.y,
    wrappedSp[pinIdx + 2] - snag.contactPoint.z,
  );
  assert.ok(knotDist < 0.75, `coiled rabiola node must stay locked near line knot (dist=${knotDist.toFixed(2)})`);

  // Stage 2: Strong puxão builds remaining friction and triggers real picotada of the rabiola while kite stays flying!
  let picotadaParam: number | null = null;
  for (let i = 50; i < 200; i++) {
    const dt = 0.04;
    playerKite.isPulling = true;
    playerKite.tension = 0.94;
    playerKite.vx = Math.sin(i * 0.25) * 3.8;
    const snagRes = stepRabiolaSnagSystem(
      snag,
      cruzo,
      playerKite,
      playerLinePos,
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
          rabiolaPositions: botRab.getSpinePositions(),
          rabiolaCount: botRab.getSpineCount(),
        },
      ],
      dt,
      { playerPos },
    );
    assert.equal(snagRes.snagBotCutId, null, 'rabiola picotada must NEVER sever main line');
    assert.equal(bot.kite.mode, 'flying');
    if (snagRes.rabiolaPicotadaTargetId) {
      assert.equal(snagRes.rabiolaPicotadaTargetId, bot.id);
      picotadaParam = snagRes.rabiolaPicotadaParamU ?? 0.5;
      break;
    }
    botRab.update(
      new THREE.Vector3(bot.kite.x, bot.kite.y, bot.kite.z),
      {
        windX: 1.5,
        windY: 0,
        windZ: -1.5,
        kiteVx: bot.kite.vx,
        kiteVy: bot.kite.vy,
        kiteVz: bot.kite.vz,
        desbiquePulse: 0.2,
        isPulling: playerKite.isPulling,
        desbiqueActive: true,
      },
      i * dt,
      dt,
      flatGround,
      snagRes.rabiolaPin,
    );
  }

  assert.ok(picotadaParam !== null, 'strong puxão after friction should picotar the bot rabiola');
  const split = botRab.splitAtParam(picotadaParam);
  assert.ok(split !== null, 'splitAtParam returns shortened rabiola & severed piece');
  assert.ok(split.keptMeters < bot.rabiolaMeters && split.severedMeters > 0.5);
  botRab.dispose();
});

test('Cruzo cuts ONLY on valid main-line contact, stops & resets on separation, recalculates on re-cross, and completes aparo reel-in', () => {
  const bots = createInitialBotSims();
  const bot = bots[1]; // peixinho with rabiola
  const playerPos = makeDummyPlayer(0, 22);
  const handPos = { x: playerPos.x, y: 1.35, z: playerPos.z };

  const playerKite = createInitialKiteState(playerPos);
  playerKite.isPulling = true;
  playerKite.tension = 0.85;
  playerKite.vx = 2.0;

  const cruzo = createInitialCruzoState();
  const snag = createInitialRabiolaSnagState();

  const botRab = new KiteRabiola({ totalLengthMeters: bot.rabiolaMeters });
  botRab.resetAt(new THREE.Vector3(bot.kite.x, bot.kite.y, bot.kite.z), new THREE.Vector3(0, -0.35, -1));

  const crossedPlayerLine = makeLineSegmentArray(0, 1.5, 22, 10, 14, 10, 24);
  const crossedBotLine = makeLineSegmentArray(10, 1.5, 22, 0, 14, 10, 24);
  const separatedBotLine = makeLineSegmentArray(16, 1.5, 22, 16, 14, 10, 24);

  // 1. Touch main line to bot main line -> cruzo engages and advances progress
  let partialProgress = 0;
  for (let i = 0; i < 12; i++) {
    const res = stepCruzoSystem(
      cruzo,
      playerKite,
      crossedPlayerLine,
      2,
      24,
      'linha-chilena',
      [
        {
          botId: bot.id,
          botLineId: 'linha-comum',
          botKite: bot.kite,
          linePositions: crossedBotLine,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.04,
    );
    assert.equal(res.active, true);
    assert.equal(res.botCut, false);
    partialProgress = res.botCutProgress;
  }
  assert.ok(partialProgress > 0.15 && partialProgress < 0.95);

  // 2. Separate lines past breakDistanceM -> contest stops and resets completely to 0
  const sepRes = stepCruzoSystem(
    cruzo,
    playerKite,
    crossedPlayerLine,
    2,
    24,
    'linha-chilena',
    [
      {
        botId: bot.id,
        botLineId: 'linha-comum',
        botKite: bot.kite,
        linePositions: separatedBotLine,
        startNode: 0,
        nodeCount: 24,
      },
    ],
    0.04,
  );
  assert.equal(sepRes.active, false);
  assert.equal(sepRes.botCut, false);
  assert.equal(cruzo.botCutDamage, 0, 'separating lines must clear accumulated cut damage');
  assert.equal(cruzo.playerCutDamage, 0);

  // Waiting 5s while separated must NEVER trigger a delayed cut
  for (let i = 0; i < 125; i++) {
    const waitRes = stepCruzoSystem(
      cruzo,
      playerKite,
      crossedPlayerLine,
      2,
      24,
      'linha-chilena',
      [
        {
          botId: bot.id,
          botLineId: 'linha-comum',
          botKite: bot.kite,
          linePositions: separatedBotLine,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.04,
    );
    assert.equal(waitRes.botCut, false);
  }

  // 3. Re-cross main lines -> recalculates cleanly from 0 and cuts bot
  const recrossFirst = stepCruzoSystem(
    cruzo,
    playerKite,
    crossedPlayerLine,
    2,
    24,
    'linha-chilena',
    [
      {
        botId: bot.id,
        botLineId: 'linha-comum',
        botKite: bot.kite,
        linePositions: crossedBotLine,
        startNode: 0,
        nodeCount: 24,
      },
    ],
    0.04,
  );
  assert.equal(recrossFirst.active, true);
  assert.ok(recrossFirst.botCutProgress < 0.1, 're-crossing must restart cut duel from zero');

  let botWasCut = false;
  for (let i = 0; i < 80; i++) {
    const step = stepCruzoSystem(
      cruzo,
      playerKite,
      crossedPlayerLine,
      2,
      24,
      'linha-chilena',
      [
        {
          botId: bot.id,
          botLineId: 'linha-comum',
          botKite: bot.kite,
          linePositions: crossedBotLine,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.04,
    );
    if (step.botCut) {
      botWasCut = true;
      break;
    }
  }
  assert.equal(botWasCut, true, 'valid main-line cruzo contest should complete cut');

  // 4. Sever bot kite and complete aparo via carretilha reel-in until auto-collect
  const cut = severBotKite(bot, 101);
  const cutRab = new KiteRabiola({ totalLengthMeters: cut.rabiolaMeters });
  cutRab.copyStateFrom(botRab);
  botRab.dispose();

  transferSnagToCutKite(snag, cut, playerPos);
  assert.equal(cut.hookedToPlayer, true);
  assert.equal(snag.active, true);
  assert.equal(snag.mode, 'cut_voada');
  assert.equal(canRecoverCutKite(cut, playerPos), false, 'far cut kite must NOT auto-collect immediately');

  let capturedId: string | null = null;
  const distHistory: number[] = [];
  let lineLength = 15.0;
  let prevKitePos = { x: cut.x, y: cut.y, z: cut.z };
  let maxKiteStep = 0;

  for (let step = 0; step < 260; step++) {
    const dt = 0.04;
    lineLength = Math.max(3.5, lineLength - 5.2 * dt);
    playerKite.lineLength = lineLength;
    playerKite.reelVelocity = 5.2;
    const frac = (lineLength - 3.5) / (15.0 - 3.5);
    const tipX = handPos.x + (cut.x - handPos.x) * (0.2 + 0.8 * frac);
    const tipY = handPos.y + 0.8 + (cut.y - (handPos.y + 0.8)) * (0.2 + 0.8 * frac);
    const tipZ = handPos.z + (cut.z - handPos.z) * (0.2 + 0.8 * frac);
    const reeledLine = makeLineSegmentArray(handPos.x, handPos.y, handPos.z, tipX, tipY, tipZ, 24);

    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      playerKite,
      reeledLine,
      2,
      24,
      'linha-chilena',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: cutRab.getSpinePositions(),
          rabiolaCount: cutRab.getSpineCount(),
        },
      ],
      dt,
      { playerPos, playerReelingIn: true },
    );

    if (res.aparoCapturedCutId) {
      capturedId = res.aparoCapturedCutId;
      break;
    }

    assert.equal(res.active, true, 'cut kite must stay attached during active carretilha reel-in');
    stepCutKiteGlideFall(cut, { x: 1.4, y: 0.05, z: -1.6 }, dt, flatGround);
    const stepJump = Math.hypot(cut.x - prevKitePos.x, cut.y - prevKitePos.y, cut.z - prevKitePos.z);
    if (stepJump > maxKiteStep) maxKiteStep = stepJump;
    prevKitePos = { x: cut.x, y: cut.y, z: cut.z };

    cutRab.update(
      new THREE.Vector3(cut.x, cut.y, cut.z),
      {
        windX: 1.4,
        windY: 0.05,
        windZ: -1.6,
        kiteVx: cut.vx,
        kiteVy: cut.vy,
        kiteVz: cut.vz,
        desbiquePulse: 0.3,
        isPulling: true,
        desbiqueActive: true,
      },
      step * dt,
      dt,
      flatGround,
      res.rabiolaPin,
    );

    if (step % 15 === 0) {
      distHistory.push(Math.hypot(cut.x - playerPos.x, cut.y - playerPos.y, cut.z - playerPos.z));
    }
  }

  assert.ok(maxKiteStep < 1.0, `reeling cut kite must glide smoothly without teleporting (maxStep=${maxKiteStep.toFixed(2)})`);
  assert.ok(distHistory.length >= 2);
  assert.ok(
    distHistory[distHistory.length - 1] < distHistory[0],
    `reeling in must progressively bring cut kite closer (${distHistory[0].toFixed(1)} -> ${distHistory[distHistory.length - 1].toFixed(1)})`,
  );
  assert.equal(capturedId, cut.cutId, 'auto-collect triggers only when cut kite reaches near player');
  assert.equal(cut.hookedToPlayer, false);

  const inv = createInitialInventoryState();
  const added = addCapturedKiteToInventory(inv, {
    cutId: cut.cutId,
    modelId: cut.modelId,
    name: cut.kiteName,
    extraRabiolaMeters: 0,
    customization: cut.customization,
  });
  assert.ok(added.addedItem !== null);
  assert.equal(added.addedItem.modelId, cut.modelId);
  assert.equal(KITE_CATALOG[added.addedItem.modelId].category, 'pipas');

  const dup = addCapturedKiteToInventory(added.state, {
    cutId: cut.cutId,
    modelId: cut.modelId,
    name: cut.kiteName,
    extraRabiolaMeters: 0,
    customization: cut.customization,
  });
  assert.equal(dup.addedItem, null);
  assert.equal(dup.alreadyCollected, true);
  cutRab.dispose();
});

test('Hooked cut kite animates with gentle wind-dependent propeller spin, follows downward and sideways pulls at exact contact point, and keeps line smooth without V-spike', () => {
  // 1. Verify exact YXZ Euler transform parity with Three.js
  const localProbe = { x: -0.44, y: 0.29, z: -0.05 };
  const yaw = 0.65;
  const pitch = 0.42;
  const roll = -1.1;
  const rotCustom = rotateLocalToWorld(localProbe, yaw, pitch, roll);
  const rotThree = new THREE.Vector3(localProbe.x, localProbe.y, localProbe.z).applyEuler(
    new THREE.Euler(pitch, yaw, roll, 'YXZ'),
  );
  assert.ok(Math.abs(rotCustom.x - rotThree.x) < 1e-6);
  assert.ok(Math.abs(rotCustom.y - rotThree.y) < 1e-6);
  assert.ok(Math.abs(rotCustom.z - rotThree.z) < 1e-6);

  // 2. Weak vs strong wind propeller spin comparison (smooth, never frozen or frantic)
  const bots = createInitialBotSims();
  const raiaBot = bots.find((b) => b.modelId === 'raia')!;
  const playerPos = makeDummyPlayer(0, 22);
  const handPos = { x: 0, y: 1.35, z: 22 };

  const makeHookedRaia = () => {
    const cut = severBotKite(raiaBot, 303);
    cut.x = 0.44; // positioned so left wingtip (-0.44) sits near x = 0
    cut.y = 12;
    cut.z = 12;
    cut.vx = 0;
    cut.vy = 0;
    cut.vz = 0;
    cut.yaw = 0;
    cut.pitch = 0;
    cut.roll = 0;
    return cut;
  };

  const runWindSpin = (wind: { x: number; y: number; z: number }) => {
    const cut = makeHookedRaia();
    const snag = createInitialRabiolaSnagState();
    const cruzo = createInitialCruzoState();
    const pk = createInitialKiteState(playerPos);
    pk.tension = 0.55;
    // Line passes right across the left wingtip (0, 12.29, 12) — off-center!
    const linePos = makeLineSegmentArray(0, 1.35, 22, 0, 20, 4, 24);
    const startRoll = cut.roll;
    for (let i = 0; i < 40; i++) {
      const dt = 0.04;
      stepRabiolaSnagSystem(
        snag,
        cruzo,
        pk,
        linePos,
        2,
        24,
        'linha-pura-55',
        [
          {
            mode: 'cut_voada',
            targetId: cut.cutId,
            targetName: cut.kiteName,
            cutKite: cut,
            rabiolaPositions: new Float32Array(0),
            rabiolaCount: 0,
          },
        ],
        dt,
        { playerPos, wind },
      );
      stepCutKiteGlideFall(cut, wind, dt, flatGround);
    }
    return { snag, cut, rollDelta: Math.abs(cut.roll - startRoll) };
  };

  const weakRes = runWindSpin({ x: 0.6, y: 0.05, z: -1.8 });
  const strongRes = runWindSpin({ x: 2.5, y: 0.2, z: -10.0 });

  assert.equal(weakRes.snag.attachMode, 'kite_body', 'off-center Raia contact must register kite_body mode');
  assert.ok(
    Math.abs(weakRes.snag.localAttachOffset.x) > 0.2,
    `contact must preserve off-center local offset rather than forcing center (x=${weakRes.snag.localAttachOffset.x.toFixed(2)})`,
  );
  assert.ok(weakRes.rollDelta > 0.5, `kite must NOT be frozen in weak wind (rollDelta=${weakRes.rollDelta.toFixed(2)})`);
  assert.ok(
    strongRes.rollDelta > weakRes.rollDelta * 1.4,
    `strong wind must spin faster than weak wind (${weakRes.rollDelta.toFixed(2)} vs ${strongRes.rollDelta.toFixed(2)})`,
  );
  assert.ok(strongRes.rollDelta < 6.5, 'propeller spin must remain gentle, never frantic');

  // 3. Pulling line DOWNWARD & SIDEWAYS moves the hooked cut kite cleanly without a sharp V spike
  const cut = makeHookedRaia();
  const snag = createInitialRabiolaSnagState();
  const cruzo = createInitialCruzoState();
  const pk = createInitialKiteState(playerPos);
  pk.tension = 0.78;
  pk.isPulling = true;

  const physLine = new KitePhysicalLine(24);
  physLine.resetAt(handPos, { x: 0, y: 20, z: 4 });

  const kiteTip = { x: 0, y: 20, z: 4 };
  let lastPin: ReturnType<typeof stepRabiolaSnagSystem>['playerPin'] = null;

  // Initial hook
  for (let i = 0; i < 15; i++) {
    const dt = 0.04;
    physLine.update({
      reelExit: handPos,
      kiteAttach: kiteTip,
      connectedToKite: true,
      lineLength: 20,
      tension: pk.tension,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: true,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.2,
      windY: 0.1,
      windZ: -3.5,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: i * dt,
      dt,
      groundHeightFn: flatGround,
      cruzoPin: lastPin,
    });
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      pk,
      physLine.sim.positions,
      0,
      24,
      'linha-pura-55',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: new Float32Array(0),
          rabiolaCount: 0,
        },
      ],
      dt,
      { playerPos, wind: { x: 1.2, y: 0.1, z: -3.5 } },
    );
    lastPin = res.playerPin;
    assert.equal(lastPin?.softBend, true, 'aparo playerPin must use softBend so line never kinks into an artificial V');
    stepCutKiteGlideFall(cut, { x: 1.2, y: 0.1, z: -3.5 }, dt, flatGround);
  }

  const yBeforeDownPull = cut.y;
  // Pull line DOWNWARD (tip Y drops from 20 -> 10)
  for (let i = 0; i < 35; i++) {
    const dt = 0.04;
    kiteTip.y = Math.max(9.0, kiteTip.y - 8.5 * dt);
    physLine.update({
      reelExit: handPos,
      kiteAttach: kiteTip,
      connectedToKite: true,
      lineLength: 16,
      tension: 0.85,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: true,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.2,
      windY: 0.1,
      windZ: -3.5,
      kiteVx: 0,
      kiteVy: -6.0,
      kiteVz: 0,
      elapsedTime: 1 + i * dt,
      dt,
      groundHeightFn: flatGround,
      cruzoPin: lastPin,
    });
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      pk,
      physLine.sim.positions,
      0,
      24,
      'linha-pura-55',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: new Float32Array(0),
          rabiolaCount: 0,
        },
      ],
      dt,
      { playerPos, wind: { x: 1.2, y: 0.1, z: -3.5 } },
    );
    lastPin = res.playerPin;
    stepCutKiteGlideFall(cut, { x: 1.2, y: 0.1, z: -3.5 }, dt, flatGround);
  }

  assert.ok(
    cut.y < yBeforeDownPull - 1.5,
    `pulling line downward must pull hooked kite down (${yBeforeDownPull.toFixed(2)} -> ${cut.y.toFixed(2)})`,
  );

  // Check player line has NO sharp V-spike upward above the endpoints
  const pArr = physLine.sim.positions;
  const maxEndpointY = Math.max(pArr[1], pArr[23 * 3 + 1]);
  let maxMidY = -Infinity;
  for (let n = 1; n < 23; n++) {
    if (pArr[n * 3 + 1] > maxMidY) maxMidY = pArr[n * 3 + 1];
  }
  assert.ok(
    maxMidY <= maxEndpointY + 0.6,
    `player line must stay smooth without an inverted V-spike in the sky (maxMidY=${maxMidY.toFixed(2)}, endY=${maxEndpointY.toFixed(2)})`,
  );

  // Pull line SIDEWAYS (+X) -> hooked kite follows sideways
  const xBeforeSidePull = cut.x;
  for (let i = 0; i < 35; i++) {
    const dt = 0.04;
    kiteTip.x += 7.5 * dt;
    physLine.update({
      reelExit: handPos,
      kiteAttach: kiteTip,
      connectedToKite: true,
      lineLength: 17,
      tension: 0.85,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: true,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.2,
      windY: 0.1,
      windZ: -3.5,
      kiteVx: 6.0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: 3 + i * dt,
      dt,
      groundHeightFn: flatGround,
      cruzoPin: lastPin,
    });
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      pk,
      physLine.sim.positions,
      0,
      24,
      'linha-pura-55',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: new Float32Array(0),
          rabiolaCount: 0,
        },
      ],
      dt,
      { playerPos, wind: { x: 1.2, y: 0.1, z: -3.5 } },
    );
    lastPin = res.playerPin;
    stepCutKiteGlideFall(cut, { x: 1.2, y: 0.1, z: -3.5 }, dt, flatGround);
  }

  assert.ok(
    cut.x > xBeforeSidePull + 1.5,
    `pulling line sideways must pull hooked kite sideways (${xBeforeSidePull.toFixed(2)} -> ${cut.x.toFixed(2)})`,
  );
  physLine.dispose();
});

test('Snagging a live bot rabiola drags gently without teleporting, keeps bot flying, and releases only on physical separation', () => {
  const bots = createInitialBotSims();
  const bot = bots[0]; // flechinha (has rabiola)
  bot.kite.x = 0;
  bot.kite.y = 14;
  bot.kite.z = 12;
  bot.kite.vx = 0;
  bot.kite.vz = 0;

  const rabPos = makeLineSegmentArray(0, 14, 12, 0, 11.5, 6, 20);
  const playerLinePos = makeLineSegmentArray(-4, 9, 16, 4, 15, 4, 24);
  const farPlayerLinePos = makeLineSegmentArray(-18, 9, 26, -12, 15, 22, 24);

  const playerKite = createInitialKiteState(makeDummyPlayer(0, 20));
  playerKite.vx = 4.2;
  playerKite.vz = -2.4;
  playerKite.tension = 0.78;
  playerKite.isPulling = true;

  const cruzo = createInitialCruzoState();
  const snag = createInitialRabiolaSnagState();

  const startX = bot.kite.x;
  const res = stepRabiolaSnagSystem(
    snag,
    cruzo,
    playerKite,
    playerLinePos,
    2,
    24,
    'linha-pura-55',
    [
      {
        mode: 'bot_flying',
        targetId: bot.id,
        targetName: bot.name,
        botLineId: bot.lineId,
        botKite: bot.kite,
        rabiolaPositions: rabPos,
        rabiolaCount: 20,
      },
    ],
    0.04,
  );

  assert.equal(res.active, true);
  assert.equal(res.mode, 'bot_flying');
  assert.ok(res.rabiolaPin !== null);
  assert.equal(res.snagBotCutId, null);
  assert.equal(res.durabilityOverrideBotId, null);
  assert.equal(res.durabilityOverrideMult, 1.0);
  assert.equal(bot.kite.x, startX);
  assert.ok(bot.kite.vx > 0.05, `bot kite should accelerate toward player drag (vx=${bot.kite.vx})`);

  // Move player line far away (> breakDistanceM) -> rabiola releases cleanly
  const releasedRes = stepRabiolaSnagSystem(
    snag,
    cruzo,
    playerKite,
    farPlayerLinePos,
    2,
    24,
    'linha-pura-55',
    [
      {
        mode: 'bot_flying',
        targetId: bot.id,
        targetName: bot.name,
        botLineId: bot.lineId,
        botKite: bot.kite,
        rabiolaPositions: rabPos,
        rabiolaCount: 20,
      },
    ],
    0.04,
  );
  assert.equal(releasedRes.justReleased, true);
  assert.equal(releasedRes.active, false);
  assert.equal(releasedRes.rabiolaPin, null);

  // Immediately afterward on close frame, reSnagCooldownSec prevents instant re-sticking
  const nextStep = stepRabiolaSnagSystem(
    snag,
    cruzo,
    playerKite,
    playerLinePos,
    2,
    24,
    'linha-pura-55',
    [
      {
        mode: 'bot_flying',
        targetId: bot.id,
        targetName: bot.name,
        botLineId: bot.lineId,
        botKite: bot.kite,
        rabiolaPositions: rabPos,
        rabiolaCount: 20,
      },
    ],
    0.04,
  );
  assert.equal(nextStep.active, false);
});

test('Inventory thumbnails reflect exact customization and Linhas tab uses white thread tube SVG', () => {
  const inv = createInitialInventoryState();
  const linha = inv.gear.find((g) => g.id === 'linha-pura-55');
  assert.ok(linha);
  assert.equal(linha.imageUrl, WHITE_LINE_TUBE_IMAGE_URL);
  assert.equal(linha.imageUrl.includes('CARRETEL'), false);

  // Customized Peixinho updates base color & shapes without front sticks
  const peixCustom = createDefaultCustomizationForModel('peixinho');
  peixCustom.useClassicSilk = false;
  peixCustom.silkBaseColor = '#ff2288';
  peixCustom.shapes = [createSilkShape('star', '#facc15')];
  const peixSvg = buildKiteThumbnailSvg('peixinho', peixCustom, 't1');
  assert.ok(peixSvg.includes('#ff2288'));
  assert.ok(peixSvg.includes('#facc15'));
  assert.equal(peixSvg.includes('stroke="#B68F52"'), false, 'variant models show no front sticks');

  // Raia never shows rabiola cue or front sticks
  const raiaCustom = createDefaultCustomizationForModel('raia');
  raiaCustom.useClassicSilk = false;
  raiaCustom.silkBaseColor = '#10b981';
  const raiaSvg = buildKiteThumbnailSvg('raia', raiaCustom, 't2');
  assert.ok(raiaSvg.includes('#10b981'));
  assert.equal(raiaSvg.includes('stroke="#CBD5E1"'), false, 'raia thumbnail has no rabiola');
  assert.equal(raiaSvg.includes('stroke="#B68F52"'), false);

  // Tradicional keeps 3 front bamboo sticks
  const tradCustom = createDefaultCustomizationForModel('tradicional');
  tradCustom.useClassicSilk = false;
  tradCustom.silkBaseColor = '#3b82f6';
  const tradSvg = buildKiteThumbnailSvg('tradicional', tradCustom, 't3');
  assert.ok(tradSvg.includes('#3b82f6'));
  assert.ok(tradSvg.includes('stroke="#B68F52"'));
});

test('Bots spawn with all 4 models, wait 60s when cut, and relaunch varied different models obeying Raia rules', () => {
  const bots = createInitialBotSims();
  const initialModels = new Set(bots.map((b) => b.modelId));
  assert.equal(initialModels.has('raia'), true);
  assert.equal(initialModels.has('peixinho'), true);
  assert.equal(initialModels.has('flechinha'), true);
  assert.equal(initialModels.has('tradicional'), true);

  const raiaBot = bots.find((b) => b.modelId === 'raia');
  assert.ok(raiaBot);
  assert.equal(raiaBot.rabiolaMeters, 0);
  assert.equal(kiteHasRabiola('raia'), false);

  const playerInvBefore = JSON.stringify(createInitialInventoryState());

  const target = bots[0]; // flechinha
  const prevModel = target.modelId;
  severBotKite(target, 7);
  assert.equal(target.kite.mode, 'lost');
  assert.equal(target.cutCooldown, BOT_RESPAWN_COOLDOWN_SEC);

  // Step 59.0 seconds -> bot MUST still be waiting without a kite
  for (let i = 0; i < 1180; i++) {
    stepBotSim(target, i * 0.05, 0.05, false, flatGround, ['peixinho', 'raia', 'tradicional']);
  }
  assert.equal(target.kite.mode, 'lost', 'bot must stay without kite for ~60 seconds');
  assert.ok(target.cutCooldown > 0.5 && target.cutCooldown <= 1.2);

  // Step remaining 1.5 seconds -> bot relaunches with a DIFFERENT model
  for (let i = 0; i < 30; i++) {
    stepBotSim(
      target,
      60 + i * 0.05,
      0.05,
      false,
      flatGround,
      ['peixinho', 'tradicional'],
      () => 0.1,
    );
  }
  assert.equal(target.kite.mode, 'flying');
  assert.notEqual(target.modelId, prevModel, 'relaunched bot must pick a different kite model');

  // Verify pickNextBotKiteSpec always enforces no-rabiola for Raia and rabiola for other models
  const modelsToPick: KiteModelId[] = ['raia', 'peixinho', 'flechinha', 'tradicional'];
  for (const prev of modelsToPick) {
    for (let r = 0; r < 4; r++) {
      const spec = pickNextBotKiteSpec('Tester', prev, [], () => r * 0.24);
      assert.notEqual(spec.modelId, prev);
      if (spec.modelId === 'raia') {
        assert.equal(spec.rabiolaMeters, 0);
      } else {
        assert.ok(spec.rabiolaMeters > 0);
      }
    }
  }

  // Player inventory completely unaffected by bot relaunches
  assert.equal(JSON.stringify(createInitialInventoryState()), playerInvBefore);
});

test('Cut line piece length matches exact cut location (near hand = long, middle = medium, near kite = short) and hangs from bridle knot', () => {
  const totalLen = 20;
  const nearHand = computeCutLineSegments(totalLen, 0.15);
  const middle = computeCutLineSegments(totalLen, 0.5);
  const nearKite = computeCutLineSegments(totalLen, 0.85);

  assert.ok(Math.abs(nearHand.trailingKiteMeters - 17) < 0.01);
  assert.ok(Math.abs(middle.trailingKiteMeters - 10) < 0.01);
  assert.ok(Math.abs(nearKite.trailingKiteMeters - 3) < 0.01);
  assert.ok(nearHand.trailingKiteMeters > middle.trailingKiteMeters);
  assert.ok(middle.trailingKiteMeters > nearKite.trailingKiteMeters);
  assert.ok(Math.abs(nearHand.reelStubMeters + nearHand.trailingKiteMeters - totalLen) < 0.01);

  // Verify CutTrailingLineSim initializes strictly from [cutParam .. 1.0] along original line
  const origLine = makeLineSegmentArray(0, 1.3, 0, 0, 17.3, -12, 24);
  const bridleKnot = { x: 0, y: 17.3, z: -12 };
  const simLong = new CutTrailingLineSim(18, 0.4);
  simLong.resetFromLineSlice(origLine, 0, 24, nearHand.normalizedCutParam, bridleKnot, nearHand.trailingKiteMeters);

  // Node 0 pinned strictly to bridle knot, final node sits at exact 0.15 cut point
  assert.ok(Math.abs(simLong.positions[0] - bridleKnot.x) < 1e-5);
  assert.ok(Math.abs(simLong.positions[1] - bridleKnot.y) < 1e-5);
  assert.ok(Math.abs(simLong.positions[2] - bridleKnot.z) < 1e-5);
  const lastIdx = (simLong.nodeCount - 1) * 3;
  const expectedTipY = 1.3 + (17.3 - 1.3) * 0.15;
  const expectedTipZ = -12 * 0.15;
  assert.ok(Math.abs(simLong.positions[lastIdx + 1] - expectedTipY) < 0.05);
  assert.ok(Math.abs(simLong.positions[lastIdx + 2] - expectedTipZ) < 0.05);

  // Step physics: node 0 follows moving bridle knot while tail droops & sways with gravity/wind
  const prevTipY = simLong.positions[lastIdx + 1];
  for (let i = 0; i < 45; i++) {
    const movedKnot = { x: i * 0.08, y: 16.5 - i * 0.04, z: -12 - i * 0.06 };
    simLong.step(movedKnot, { x: 1.5, y: 0.1, z: -4.2 }, i * 0.04, 0.04, flatGround, false);
    assert.ok(Math.abs(simLong.positions[0] - movedKnot.x) < 1e-5);
    assert.ok(Math.abs(simLong.positions[1] - movedKnot.y) < 1e-5);
    assert.ok(Math.abs(simLong.positions[2] - movedKnot.z) < 1e-5);
    for (let n = 1; n < simLong.nodeCount; n++) {
      assert.ok(simLong.positions[n * 3 + 1] >= 0.04, 'trailing line stays above ground');
    }
  }
  assert.ok(simLong.positions[lastIdx + 1] < prevTipY + 1.0, 'loose tail reacts to gravity and wind');

  // Verify reel-side retraction resamples strictly to [0 .. cutParam]
  const reelSim = new KiteLineSimulation(24);
  reelSim.resetConnected({ x: 0, y: 1.3, z: 0 }, bridleKnot);
  reelSim.beginRetract(nearHand.reelStubMeters, nearHand.normalizedCutParam, 0);
  const retractedEndIdx = (reelSim.nodeCount - 1) * 3;
  assert.ok(
    reelSim.positions[retractedEndIdx + 1] < bridleKnot.y - 8,
    'reel-side line stops at cut point instead of staying attached to cut kite',
  );
});

test('Cruzo exposes exact cut location for both botCut and playerCut, and player cut kite survives in world until recovered', () => {
  const player = makeDummyPlayer(0, 20);
  const playerKite = createInitialKiteState(player);
  playerKite.mode = 'flying';
  playerKite.lineLength = 24;
  playerKite.tension = 0.25;
  playerKite.isPulling = false;

  const bots = createInitialBotSims();
  const bot = bots[0];
  bot.kite.mode = 'flying';
  bot.kite.lineLength = 24;
  bot.kite.tension = 0.88;
  bot.kite.isPulling = true;

  // Cross lines near 35% along player's line and 72% along bot's line
  const pLine = makeLineSegmentArray(0, 1.3, 20, 0, 18, 0, 24);
  const crossPt = {
    x: 0,
    y: 1.3 + (18 - 1.3) * 0.35,
    z: 20 + (0 - 20) * 0.35,
  };
  // Bot line crosses tightly through crossPt around u = 0.72
  const bLine = makeLineSegmentArray(
    crossPt.x - 7.2,
    crossPt.y - 3.6,
    crossPt.z,
    crossPt.x + 2.8,
    crossPt.y + 1.4,
    crossPt.z,
    24,
  );

  const cruzo = createInitialCruzoState();
  let finalResult = null;
  for (let i = 0; i < 120; i++) {
    const res = stepCruzoSystem(
      cruzo,
      playerKite,
      pLine,
      2,
      24,
      'linha-comum',
      [
        {
          botId: bot.id,
          botLineId: 'linha-chilena',
          botKite: bot.kite,
          linePositions: bLine,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.05,
    );
    if (res.playerCut) {
      finalResult = res;
      break;
    }
  }

  assert.ok(finalResult !== null && finalResult.playerCut, 'stronger bot line should cut player in cruzo');
  assert.ok(
    typeof finalResult.cutParamPlayer === 'number' &&
      finalResult.cutParamPlayer > 0.15 &&
      finalResult.cutParamPlayer < 0.65,
    `cutParamPlayer must reflect actual cross location (~0.29..0.35), got ${finalResult.cutParamPlayer}`,
  );
  assert.ok(
    typeof finalResult.cutParamBot === 'number' && finalResult.cutParamBot > 0.55,
    `cutParamBot must reflect bot cross location (~0.72), got ${finalResult.cutParamBot}`,
  );

  // Player loses equipped kite from inventory when cut, while persistent CutKiteEntityState keeps gliding in world
  let inv = createInitialInventoryState();
  const starterId = inv.kites[0].instanceId;
  inv = equipKite(inv, starterId);
  const equipped = inv.kites[0];

  const playerCutEntity = createCutKiteFromPlayerState({
    playerKite,
    modelId: equipped.modelId,
    kiteName: equipped.name,
    customization: equipped.customization,
    rabiolaMeters: 5,
    cutParamPlayer: finalResult.cutParamPlayer!,
    cutSeq: 99,
  });

  inv = detachLostKiteFromInventory(inv, starterId);
  assert.equal(inv.kites.length, 0);
  assert.equal(inv.equippedKiteInstanceId, null);
  assert.equal(playerCutEntity.fromPlayer, true);
  assert.equal(playerCutEntity.collected, false);
  assert.ok(
    Math.abs(
      playerCutEntity.trailingLineMeters! -
        24 * (1 - finalResult.cutParamPlayer!),
    ) < 0.1,
    'player cut kite carries exact remaining piece from cut point to kite',
  );

  // Step glide fall: kite stays visible, drifts gently, and lands intact inside playable bounds
  const startY = playerCutEntity.y;
  for (let s = 0; s < 300; s++) {
    stepCutKiteGlideFall(playerCutEntity, { x: 1.2, y: 0.2, z: -3.5 }, 0.05, flatGround);
  }
  assert.equal(playerCutEntity.hasLanded, true);
  assert.ok(startY > playerCutEntity.y);
  assert.equal(playerCutEntity.collected, false);

  // Player walks over to fallen kite and recovers it cleanly into inventory
  const walker = makeDummyPlayer(playerCutEntity.x + 0.5, playerCutEntity.z + 0.5);
  assert.equal(canRecoverCutKite(playerCutEntity, walker), true);
  const rec = addCapturedKiteToInventory(inv, {
    cutId: playerCutEntity.cutId,
    modelId: playerCutEntity.modelId,
    name: playerCutEntity.kiteName,
    extraRabiolaMeters: 0,
    customization: playerCutEntity.customization,
  });
  assert.ok(rec.addedItem !== null);
  assert.equal(rec.state.kites.length, 1);
  assert.equal(rec.addedItem.modelId, equipped.modelId);
});

test('Trailing line grab detects reachable dragging/mid-height lines, rejects distant/overhead lines, and enforces real remaining line cap', () => {
  const bots = createInitialBotSims();
  const bot = bots[1]; // peixinho
  const cut = severBotKite(bot, 404);
  cut.x = 0;
  cut.y = 8.5;
  cut.z = 8;
  cut.trailingLineMeters = 9.4;

  // Case 1: Line drags along ground (y ~ 0.05) passing near player at (0, 0, 14)
  const draggingPos = makeLineSegmentArray(0, 8.5, 8, 0, 0.05, 14.5, 18);
  const playerClose = makeDummyPlayer(0.8, 13.8);
  const matchGround = findNearestGrabbableTrailingLine(playerClose, [
    {
      cutState: cut,
      trailingPositions: draggingPos,
      trailingNodeCount: 18,
      trailingLengthMeters: 9.4,
    },
  ]);
  assert.ok(matchGround !== null, 'Player within reach of ground-dragging line should see INTERAGIR — T');
  assert.equal(matchGround.cutState.cutId, cut.cutId);
  assert.ok(matchGround.distance < 2.25);

  // Case 2: Line passes at player torso/hand height (y ~ 1.4) within reach
  const chestPos = makeLineSegmentArray(0, 8.5, 8, 0.2, 1.35, 14.2, 18);
  const matchChest = findNearestGrabbableTrailingLine(playerClose, [
    {
      cutState: cut,
      trailingPositions: chestPos,
      trailingNodeCount: 18,
      trailingLengthMeters: 9.4,
    },
  ]);
  assert.ok(matchChest !== null, 'Player within reach of chest-height passing line should see INTERAGIR — T');

  // Case 3: Player too far horizontally (> 3.0m) -> NOT reachable
  const playerFar = makeDummyPlayer(5.5, 14.0);
  const matchFar = findNearestGrabbableTrailingLine(playerFar, [
    {
      cutState: cut,
      trailingPositions: draggingPos,
      trailingNodeCount: 18,
      trailingLengthMeters: 9.4,
    },
  ]);
  assert.equal(matchFar, null, 'Distant player must NOT trigger INTERAGIR — T');

  // Case 4: Line high overhead (y >= 4.0) -> NOT reachable
  const highPos = makeLineSegmentArray(0, 12.0, 8, 0, 4.2, 14.0, 18);
  const matchHigh = findNearestGrabbableTrailingLine(playerClose, [
    {
      cutState: cut,
      trailingPositions: highPos,
      trailingNodeCount: 18,
      trailingLengthMeters: 9.4,
    },
  ]);
  assert.equal(matchHigh, null, 'Line high overhead above reach must NOT trigger INTERAGIR — T');

  // Case 5: Already hooked or collected -> NOT reachable
  const hookedCut = { ...cut, hookedToPlayer: true };
  assert.equal(
    findNearestGrabbableTrailingLine(playerClose, [
      { cutState: hookedCut, trailingPositions: draggingPos, trailingNodeCount: 18, trailingLengthMeters: 9.4 },
    ]),
    null,
  );

  // Verify KiteLineSimulation.resetFromTrailingLine maps kite & hand anchors seamlessly
  const lineSim = new KiteLineSimulation(31);
  const leftHand = { x: playerClose.x - 0.15, y: 1.32, z: playerClose.z - 0.35 };
  const rightHand = { x: playerClose.x + 0.15, y: 1.32, z: playerClose.z - 0.35 };
  const bridleKnot = { x: cut.x, y: cut.y, z: cut.z };
  lineSim.resetFromTrailingLine(rightHand, bridleKnot, draggingPos, 18, [leftHand]);
  assert.ok(Math.hypot(lineSim.positions[0] - leftHand.x, lineSim.positions[1] - leftHand.y, lineSim.positions[2] - leftHand.z) < 1e-4);
  assert.ok(Math.hypot(lineSim.positions[3] - rightHand.x, lineSim.positions[4] - rightHand.y, lineSim.positions[5] - rightHand.z) < 1e-4);
  const endIdx = (lineSim.nodeCount - 1) * 3;
  assert.ok(Math.hypot(lineSim.positions[endIdx] - bridleKnot.x, lineSim.positions[endIdx + 1] - bridleKnot.y, lineSim.positions[endIdx + 2] - bridleKnot.z) < 1e-4);

  // Verify KitePhysicsState strictly enforces exact real remaining line cap (9.4m) on Scroll Up
  const caughtPhysics = createInitialKiteState(playerClose);
  caughtPhysics.maxLineLength = 9.4;
  caughtPhysics.minLineLength = 2.2;
  caughtPhysics.lineLength = 8.2;
  caughtPhysics.targetLineLength = 8.2;

  for (let i = 0; i < 40; i++) {
    stepKitePhysics(
      caughtPhysics,
      playerClose,
      {
        isPulling: false,
        isSpinning: false,
        reelInSteps: 0,
        letOutSteps: 3.0, // continuous Scroll Up trying to exceed 9.4m
      },
      i * 0.04,
      0.04,
      flatGround,
    );
  }
  assert.ok(
    caughtPhysics.targetLineLength <= 9.4 + 1e-6 && caughtPhysics.lineLength <= 9.4 + 1e-6,
    `Letting out line must NEVER exceed cut kite remaining line 9.4m (got target=${caughtPhysics.targetLineLength}, len=${caughtPhysics.lineLength})`,
  );

  // Puxão & Scroll Down reeling still operate cleanly on caught kite
  for (let i = 0; i < 25; i++) {
    stepKitePhysics(
      caughtPhysics,
      playerClose,
      {
        isPulling: true,
        isSpinning: false,
        reelInSteps: 1.5,
        letOutSteps: 0,
      },
      2.0 + i * 0.04,
      0.04,
      flatGround,
    );
  }
  assert.equal(caughtPhysics.isPulling, true);
  assert.ok(caughtPhysics.lineLength < 9.4, 'Reeling down still shortens caught line cleanly');
});

test('21 bots span expanded Bairro, Favela streets, and elevated walkable lajes; Bot-vs-Bot cruzo, aparo, and slow line reeling work realistically', () => {
  assert.ok(BOT_PRESETS.length >= 18);
  const bots = createInitialBotSims();
  assert.equal(bots.length, BOT_PRESETS.length);

  const lajeBots = bots.filter((b) => b.region === 'favela_laje');
  const favelaStreetBots = bots.filter((b) => b.region === 'favela');
  const bairroBots = bots.filter((b) => b.region === 'bairro');
  assert.ok(bairroBots.length >= 10);
  assert.ok(favelaStreetBots.length >= 4);
  assert.ok(lajeBots.length >= 4);
  for (const lb of lajeBots) {
    assert.ok(lb.player.y > 29.0, `Expected laje bot ${lb.name} standing on high rooftop (>29m), got y=${lb.player.y}`);
  }

  // Real Bot-vs-Bot cruzo duel: stronger pulling bot cuts weaker idle bot
  const botA = bots[0];
  const botB = bots[2];
  botA.kite.mode = 'flying';
  botA.kite.isPulling = true;
  botA.kite.tension = 0.92;
  botA.kite.vx = 3.5;
  botA.lineId = 'linha-chilena';
  botB.kite.mode = 'flying';
  botB.kite.isPulling = false;
  botB.kite.tension = 0.25;
  botB.lineId = 'linha-comum';

  const lineA = makeLineSegmentArray(0, 1.5, 20, 10, 16, 0, 24);
  const lineB = makeLineSegmentArray(10, 1.5, 20, 0, 16, 0, 24);
  const pairState = createBotVsBotPairState(botA.id, botB.id);

  let loserId: string | null = null;
  for (let i = 0; i < 120; i++) {
    const res = stepBotVsBotCruzoPair(
      pairState,
      { botId: botA.id, lineId: botA.lineId, kite: botA.kite, linePositions: lineA, startNode: 0, nodeCount: 24 },
      { botId: botB.id, lineId: botB.lineId, kite: botB.kite, linePositions: lineB, startNode: 0, nodeCount: 24 },
      0.05,
    );
    if (res.loserBotId) {
      loserId = res.loserBotId;
      break;
    }
  }
  assert.equal(loserId, botB.id, 'Bot-vs-Bot cruzo should cut the weaker bot line');

  // Bot aparo: passing bot line through cut voada kite captures it cleanly
  const cutKite = severBotKite(botB, 901);
  cutKite.x = 5;
  cutKite.y = 9.0;
  cutKite.z = 10;
  const catcherLine = makeLineSegmentArray(2, 1.4, 18, 8, 16.6, 2, 24);
  let aparoLink: BotCutAparoLinkState | null = null;

  let capturedByBot: string | null = null;
  for (let i = 0; i < 80; i++) {
    const out = stepBotVsCutKiteAparo(
      aparoLink,
      cutKite,
      new Float32Array(0),
      0,
      [
        {
          botId: botA.id,
          botPos: { x: 2, y: 0, z: 18 },
          botKite: botA.kite,
          linePositions: catcherLine,
          startNode: 0,
          nodeCount: 24,
        },
      ],
      0.05,
      flatGround,
    );
    aparoLink = out.link;
    if (out.result.capturedByBotId) {
      capturedByBot = out.result.capturedByBotId;
      break;
    }
  }
  assert.equal(capturedByBot, botA.id, 'Bot aparo should hook & reel in cut voada kite');

  // Slow broken-line retraction speed for bots (~2.4..3.8 m/s, never snapping instantly)
  const slowSim = new KiteLineSimulation(26);
  slowSim.resetConnected({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 20, z: -12 });
  slowSim.beginRetract(22.0, 0.75, 0);
  for (let i = 0; i < 25; i++) {
    slowSim.step({
      reelExit: { x: 0, y: 1.4, z: 0 },
      kiteAttach: { x: 0, y: 1.4, z: 0 },
      connectedToKite: false,
      lineLength: 22.0,
      tension: 0.2,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1,
      windY: 0,
      windZ: -1,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: 1 + i * 0.04,
      dt: 0.04,
      groundHeightFn: flatGround,
      slowRetract: true,
      retractSpeedMax: 3.4,
    });
  }
  assert.ok(
    slowSim.retractRemainingLength > 17.5 && slowSim.retractRemainingLength < 20.6,
    `Expected gradual slow retraction (~2.2..3.6m in 1.0s), got remaining=${slowSim.retractRemainingLength}`,
  );
});

test('APARADA via rabiola hangs strictly below attachment point, clears holding line without clipping, and spins proportionally to pull vs stops when slack', () => {
  const bots = createInitialBotSims();
  const flechinhaBot = bots.find((b) => kiteHasRabiola(b.modelId))!;
  const playerPos = makeDummyPlayer(0, 24);
  const wind = { x: 1.1, y: 0.08, z: -2.6 };

  const cut = severBotKite(flechinhaBot, 980);
  cut.x = 0.35;
  cut.y = 14.5;
  cut.z = 11.0;
  cut.vx = 0;
  cut.vy = 0;
  cut.vz = 0;
  cut.yaw = 0;
  cut.pitch = 0.5;
  cut.roll = 0;

  const rab = new KiteRabiola({ totalLengthMeters: Math.max(8, cut.rabiolaMeters) });
  rab.resetAt(
    new THREE.Vector3(cut.x, cut.y - 0.65, cut.z),
    new THREE.Vector3(wind.x, wind.y, wind.z),
  );

  const playerKite = createInitialKiteState(playerPos);
  playerKite.mode = 'flying';
  playerKite.isPulling = true;
  playerKite.tension = 0.82;
  playerKite.reelVelocity = 3.5;
  playerKite.letOutSlack = 0;

  const linePos = makeLineSegmentArray(0, 1.35, 24, 0, 24, 0, 24);
  const snag = createInitialRabiolaSnagState();
  const cruzo = createInitialCruzoState();

  const minPointToPolylineDist = (px: number, py: number, pz: number, arr: Float32Array, count: number): number => {
    let bestSq = Infinity;
    for (let i = 2; i < count - 1; i++) {
      const i0 = i * 3;
      const i1 = (i + 1) * 3;
      const ax = arr[i0];
      const ay = arr[i0 + 1];
      const az = arr[i0 + 2];
      const bx = arr[i1];
      const by = arr[i1 + 1];
      const bz = arr[i1 + 2];
      const abx = bx - ax;
      const aby = by - ay;
      const abz = bz - az;
      const lenSq = abx * abx + aby * aby + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq));
      const cx = ax + abx * t;
      const cy = ay + aby * t;
      const cz = az + abz * t;
      const dSq = (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2;
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  };

  // Phase 1: Pulling/reeling -> must hang below knot, clear line >= 0.60m, and rotate smoothly
  const pullOmegas: number[] = [];
  for (let i = 0; i < 45; i++) {
    const dt = 0.04;
    const rabSpine = rab.getSpinePositions();
    const rabCount = rab.getSpineCount();
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      playerKite,
      linePos,
      2,
      24,
      'linha-pura-55',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: rabSpine,
          rabiolaCount: rabCount,
        },
      ],
      dt,
      { playerPos, playerReelingIn: true, wind },
    );
    assert.equal(res.active, true);
    assert.equal(snag.attachMode, 'rabiola');

    stepCutKiteGlideFall(cut, wind, dt, flatGround);
    enforceHookedRabiolaConstraints(cut, snag.contactPoint, linePos, 2, 24, flatGround, dt);
    rab.update(
      new THREE.Vector3(cut.x, cut.y, cut.z),
      {
        windX: wind.x,
        windY: wind.y,
        windZ: wind.z,
        kiteVx: cut.vx,
        kiteVy: cut.vy,
        kiteVz: cut.vz,
        desbiquePulse: 0.25,
        isPulling: true,
        desbiqueActive: false,
      },
      i * dt,
      dt,
      flatGround,
      res.rabiolaPin,
    );

    if (i > 12) {
      assert.ok(
        cut.y < snag.contactPoint.y - 0.35,
        `Hooked aparada kite must hang strictly below rabiola knot (cut.y=${cut.y.toFixed(2)}, knot.y=${snag.contactPoint.y.toFixed(2)})`,
      );
      const lineDist = minPointToPolylineDist(cut.x, cut.y, cut.z, linePos, 24);
      assert.ok(
        lineDist >= 0.58,
        `Hooked aparada kite must never clip through holding line (dist=${lineDist.toFixed(2)}m)`,
      );
      pullOmegas.push(Math.abs(cut.aparoSpinOmega ?? 0));
    }
  }
  const avgPullOmega = pullOmegas.reduce((a, b) => a + b, 0) / pullOmegas.length;
  assert.ok(
    avgPullOmega > 1.0,
    `Pulling/reeling must drive smooth orbital spin (avgOmega=${avgPullOmega.toFixed(2)})`,
  );

  // Phase 2: Letting out line / slack desbique -> rotation stops/slows dramatically while kite still hangs below knot
  playerKite.isPulling = false;
  playerKite.reelVelocity = -4.0;
  playerKite.letOutSlack = 1.4;
  playerKite.desbiqueActive = true;
  playerKite.tension = 0.08;

  for (let i = 0; i < 40; i++) {
    const dt = 0.04;
    const res = stepRabiolaSnagSystem(
      snag,
      cruzo,
      playerKite,
      linePos,
      2,
      24,
      'linha-pura-55',
      [
        {
          mode: 'cut_voada',
          targetId: cut.cutId,
          targetName: cut.kiteName,
          cutKite: cut,
          rabiolaPositions: rab.getSpinePositions(),
          rabiolaCount: rab.getSpineCount(),
        },
      ],
      dt,
      { playerPos, playerReelingIn: false, wind },
    );
    stepCutKiteGlideFall(cut, wind, dt, flatGround);
    enforceHookedRabiolaConstraints(cut, snag.contactPoint, linePos, 2, 24, flatGround, dt);
    assert.ok(res.active || res.justReleased === false);
  }
  const slackOmega = Math.abs(cut.aparoSpinOmega ?? 0);
  assert.ok(
    slackOmega < avgPullOmega * 0.25 && slackOmega < 0.45,
    `Letting out line / slack must calm/stop orbital rotation (slackOmega=${slackOmega.toFixed(2)}, pullOmega=${avgPullOmega.toFixed(2)})`,
  );
  assert.ok(cut.y < snag.contactPoint.y - 0.35, 'Kite must remain hanging below knot even when slack');
  rab.dispose();
});

test('AVOADA preserves pre-cut momentum ("embalo") with velocity-aligned bico when moving, and gives zero artificial pop when stationary', () => {
  const wind = { x: 1.5, y: 0.05, z: -2.2 };

  // 1. Stationary cut must have ZERO artificial upward vy pop
  const bots = createInitialBotSims();
  const botStat = bots[0];
  botStat.kite.vx = 0;
  botStat.kite.vy = 0;
  botStat.kite.vz = 0;
  const stationaryCut = severBotKite(botStat, 991);
  assert.equal(stationaryCut.vy, 0, 'Stationary bot cut must not inject artificial +0.55 upward velocity');
  stepCutKiteGlideFall(stationaryCut, wind, 0.05, flatGround);
  assert.ok(stationaryCut.vy <= 0.02, `Stationary cut must begin gentle glide-fall rather than popping up (vy=${stationaryCut.vy.toFixed(3)})`);

  // 2. Moving/diving player kite cut preserves downward-forward momentum ("embalo") and aligns bico with velocity
  const player = makeDummyPlayer(0, 0);
  const pk = createInitialKiteState(player);
  pk.x = 0;
  pk.y = 48;
  pk.z = -18;
  // Diving downward & forward at ~16 m/s
  pk.vx = 10.5;
  pk.vy = -8.0;
  pk.vz = -9.2;
  const movingCut = createCutKiteFromPlayerState({
    playerKite: pk,
    modelId: 'peixinho',
    kiteName: 'Peixinho Azul',
    customization: createDefaultCustomizationForModel('peixinho'),
    rabiolaMeters: 12,
    cutParamPlayer: 0.45,
    cutSeq: 992,
  });

  // Step 0.35s into post-cut embalo
  for (let i = 0; i < 14; i++) {
    stepCutKiteGlideFall(movingCut, wind, 0.025, flatGround);
  }
  const spd = Math.hypot(movingCut.vx, movingCut.vy, movingCut.vz);
  assert.ok(spd > 9.5, `Moving cut must retain real pre-cut embalo speed during first ~0.35s (spd=${spd.toFixed(2)})`);
  assert.ok(movingCut.vy < -3.0, `Kite cut mid-dive must keep diving embalo instead of snapping upward (vy=${movingCut.vy.toFixed(2)})`);
  assert.ok(movingCut.x > 2.5 && movingCut.z < -20.5, 'Kite must travel cleanly along its pre-cut velocity vector');

  const bico = computeBicoWorldDir(movingCut.yaw, movingCut.pitch, movingCut.roll);
  const velDot = (bico.x * movingCut.vx + bico.y * movingCut.vy + bico.z * movingCut.vz) / spd;
  assert.ok(
    velDot > 0.85,
    `During embalo/disparo, kite bico must point along travel direction while rabiola trails behind (dot=${velDot.toFixed(2)})`,
  );

  // Step further (~3.0s) -> embalo tapers off and kite enters gentle controlled descent
  for (let i = 0; i < 100; i++) {
    stepCutKiteGlideFall(movingCut, wind, 0.03, flatGround);
  }
  const lateSpd = Math.hypot(movingCut.vx, movingCut.vy, movingCut.vz);
  assert.ok(
    lateSpd < spd && movingCut.vy > -3.2,
    `After embalo fades, cut kite must lose lift gradually and slow down into gentle descent (lateSpd=${lateSpd.toFixed(2)}, vy=${movingCut.vy.toFixed(2)})`,
  );
});



