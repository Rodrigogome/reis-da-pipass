import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BOT_CARRETILHA_VARIANTS,
  buildCustomCarretilha,
  computeReelWoundFillRatio,
  getBotCarretilhaVariantById,
  pickBotCarretilhaVariant,
  woundFillToRadialScale,
} from './botCarretilha';
import {
  createInitialBotSims,
} from './kiteBots';
import {
  measurePolylineSliceLengths,
  stepCutKiteGlideFall,
  type CutKiteEntityState,
} from './kiteCruzo';
import { createDefaultCustomizationForModel } from './kiteCustomization';
import { CutTrailingLineSim, KiteLineSimulation } from './kiteLine';

const flatGround = () => 0;

test('measurePolylineSliceLengths computes exact 3D reel-stub and trailing-line lengths from cut position regardless of nominal lineLength', () => {
  const sim = new KiteLineSimulation(26);
  const startNode = 2;
  const hand = { x: 0, y: 1.4, z: 0 };
  const kite = { x: 0, y: 40, z: 70 }; // direct dist ~= 80.1m even if nominal lineLength were 320m
  sim.resetConnected(hand, kite, 0.25, [
    { x: -0.05, y: 1.35, z: -0.05 },
    { x: -0.02, y: 1.38, z: -0.02 },
  ]);

  const nearHand = measurePolylineSliceLengths(sim.positions, startNode, sim.nodeCount, 0.15);
  const midCut = measurePolylineSliceLengths(sim.positions, startNode, sim.nodeCount, 0.5);
  const nearKite = measurePolylineSliceLengths(sim.positions, startNode, sim.nodeCount, 0.85);

  assert.ok(nearHand.totalCurveMeters > 78 && nearHand.totalCurveMeters < 86);
  assert.ok(
    nearHand.trailingKiteMeters > midCut.trailingKiteMeters &&
      midCut.trailingKiteMeters > nearKite.trailingKiteMeters,
    'Cut near hand must leave longest trailing piece; near kite must leave shortest',
  );
  assert.ok(
    nearHand.reelStubMeters < midCut.reelStubMeters &&
      midCut.reelStubMeters < nearKite.reelStubMeters,
    'Cut near hand must leave shortest reel stub; near kite must leave longest',
  );
  assert.ok(
    Math.abs(nearHand.reelStubMeters + nearHand.trailingKiteMeters - nearHand.totalCurveMeters) < 0.01,
    'Measured cut slices must conserve total 3D polyline length',
  );
});

test('CutTrailingLineSim falls rapidly under real gravity, drops below gliding kite, and drags across ground', () => {
  const trailing = new CutTrailingLineSim(28, 0.4);
  const cutKite: CutKiteEntityState = {
    cutId: 'cut-grav-test',
    botId: 'bot-1',
    botName: 'Bot',
    modelId: 'flechinha',
    kiteName: 'Flechinha',
    customization: createDefaultCustomizationForModel('flechinha'),
    rabiolaMeters: 6,
    x: 0,
    y: 28,
    z: 36,
    vx: 1.2,
    vy: -0.5,
    vz: 2.2,
    yaw: 0,
    pitch: 0.2,
    roll: 0,
    cutElapsed: 0,
    hasLanded: false,
    collected: false,
    swayPhase: 0.4,
    ageAfterLanding: 0,
    trailingLineMeters: 34,
  };

  // Start trailing line hanging horizontally/high from initial cut curve
  const sim = new KiteLineSimulation(26);
  sim.resetConnected({ x: 0, y: 1.4, z: 0 }, { x: cutKite.x, y: cutKite.y, z: cutKite.z });
  trailing.resetFromLineSlice(
    sim.positions,
    0,
    sim.nodeCount,
    0.22,
    { x: cutKite.x, y: cutKite.y, z: cutKite.z },
    34,
  );

  let touchedGroundBeforeKiteLanded = false;
  for (let step = 0; step < 180; step++) {
    stepCutKiteGlideFall(cutKite, { x: 0.8, y: 0, z: 2.4 }, 0.03, flatGround);
    trailing.step(
      { x: cutKite.x, y: cutKite.y, z: cutKite.z },
      { x: 0.8, y: 0, z: 2.4 },
      step * 0.03,
      0.03,
      flatGround,
      cutKite.hasLanded,
    );

    const tipY = trailing.positions[(trailing.nodeCount - 1) * 3 + 1];
    if (!cutKite.hasLanded && tipY <= 0.15) {
      touchedGroundBeforeKiteLanded = true;
    }
    for (let i = 1; i < trailing.nodeCount; i++) {
      assert.ok(
        trailing.positions[i * 3 + 1] >= 0.04,
        `Trailing node ${i} must never sink below ground clearance`,
      );
    }
  }

  assert.equal(
    touchedGroundBeforeKiteLanded,
    true,
    'Severed trailing line must drop faster than gliding kite and drag on terrain instead of floating',
  );
  const tipAfter = trailing.positions[(trailing.nodeCount - 1) * 3 + 1];
  assert.ok(tipAfter < 0.25, `Expected trailing line tip dragging near ground, got y=${tipAfter}`);
});

test('KiteLineSimulation.stepRetracting drops broken reel stub to ground under real gravity before finishing slow winding', () => {
  const sim = new KiteLineSimulation(26);
  const hand = { x: 0, y: 1.4, z: 0 };
  const cutTip = { x: 0, y: 26, z: 32 };
  sim.resetConnected(hand, cutTip, 0.25, [
    { x: -0.05, y: 1.35, z: -0.05 },
    { x: -0.02, y: 1.38, z: -0.02 },
  ]);
  sim.beginRetract(38, 0.72, 2);

  let lowestTipY = Infinity;
  let maxMidYAfterTwoSec = Infinity;
  for (let i = 0; i < 120; i++) {
    sim.step({
      reelExit: hand,
      guidePoints: [
        { x: -0.05, y: 1.35, z: -0.05 },
        { x: -0.02, y: 1.38, z: -0.02 },
      ],
      kiteAttach: hand,
      connectedToKite: false,
      lineLength: 38,
      tension: 0,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.0,
      windY: 0,
      windZ: 2.0,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: flatGround,
      slowRetract: true,
      retractSpeedMax: 3.4,
    });
    const tipY = sim.positions[(sim.nodeCount - 1) * 3 + 1];
    const midY = sim.positions[Math.floor(sim.nodeCount * 0.65) * 3 + 1];
    lowestTipY = Math.min(lowestTipY, tipY);
    if (i === 75) {
      maxMidYAfterTwoSec = midY;
    }
    for (let n = 2; n < sim.nodeCount; n++) {
      assert.ok(sim.positions[n * 3 + 1] >= 0.05, 'Retracting line must clear terrain');
    }
  }

  assert.ok(lowestTipY < 0.2, `Broken reel stub must drop onto ground quickly (minTipY=${lowestTipY})`);
  assert.ok(maxMidYAfterTwoSec < 0.5, `Mid-span must settle near ground during slow retract (midY=${maxMidYAfterTwoSec})`);
  assert.equal(sim.isRetracting, true, 'Slow 38m retract should still be visibly winding after 3.6s');
  assert.equal(sim.opacity, 0.96, 'Line must remain opaque while visibly reeling along ground');
});

test('Bot carretilha variants cover simple and elaborate models, bots roll varied reels, and wound roll thickens while reeling', () => {
  assert.ok(BOT_CARRETILHA_VARIANTS.length >= 10);
  const tiers = new Set(BOT_CARRETILHA_VARIANTS.map((v) => v.tier));
  assert.equal(tiers.has('simple'), true);
  assert.equal(tiers.has('elaborate'), true);

  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const bots = createInitialBotSims(rng);
  const pickedIds = new Set(bots.map((b) => b.carretilhaVariantId));
  assert.ok(pickedIds.size >= 5, `Expected varied bot carretilhas across 18 bots, got ${pickedIds.size}`);

  const pickedVariant = pickBotCarretilhaVariant(rng);
  assert.equal(getBotCarretilhaVariantById(pickedVariant.id).id, pickedVariant.id);

  // Wound line barrel thickens radially as retractProgress climbs 0 -> 1
  const fillStart = computeReelWoundFillRatio({
    connected: false,
    lineLength: 0,
    maxLineLength: 400,
    isRetracting: true,
    retractProgress: 0,
    baseFillAtCut: 0.34,
  });
  const fillEnd = computeReelWoundFillRatio({
    connected: false,
    lineLength: 0,
    maxLineLength: 400,
    isRetracting: true,
    retractProgress: 1,
    baseFillAtCut: 0.34,
  });
  assert.ok(fillEnd > fillStart + 0.4);
  assert.ok(woundFillToRadialScale(fillEnd) > woundFillToRadialScale(fillStart));

  // Headless Three.js mesh & anchor integrity for every variant
  const disposables: Array<{ dispose: () => void }> = [];
  for (const variant of BOT_CARRETILHA_VARIANTS) {
    const inst = buildCustomCarretilha(variant, disposables, 1.2);
    assert.ok(inst.group.children.length >= 3);
    assert.ok(inst.crankHoleAnchor.position.z < -0.04);
    inst.setWoundFillRatio(0.9);
    assert.ok(inst.lineRollGroup.scale.y > 0.95);
    inst.dispose();
  }
  disposables.forEach((d) => d.dispose());
});
