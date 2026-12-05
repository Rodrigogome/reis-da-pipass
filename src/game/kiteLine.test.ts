import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  checkKitePowerWireContact,
  computeLocalBridleKnot,
  getPlayerReelExitPosition,
  KiteLineSimulation,
  KitePhysicalLine,
  type PowerWireSpan,
} from './kiteLine';
import {
  createInitialKiteState,
  getPlayerHandPosition,
  launchKite,
  loseKite,
  stepKitePhysics,
} from './kitePhysics';
import { createInitialPlayerState } from './physics';
import type { BoxCollider } from './types';

function measureMidpointChordSag(
  sim: KiteLineSimulation,
  reelExit: { x: number; y: number; z: number },
  kiteAttach: { x: number; y: number; z: number },
): number {
  const midIdx = Math.floor(sim.nodeCount / 2) * 3;
  const mx = sim.positions[midIdx];
  const my = sim.positions[midIdx + 1];
  const mz = sim.positions[midIdx + 2];
  const chordX = (reelExit.x + kiteAttach.x) * 0.5;
  const chordY = (reelExit.y + kiteAttach.y) * 0.5;
  const chordZ = (reelExit.z + kiteAttach.z) * 0.5;
  return Math.hypot(mx - chordX, my - chordY, mz - chordZ);
}

test('1 & 2. physical line connects player reel exit to kite bridle knot continuously', () => {
  const player = createInitialPlayerState();
  const reelExit = getPlayerReelExitPosition(player);
  const hand = getPlayerHandPosition(player);
  assert.ok(Math.hypot(reelExit.x - hand.x, reelExit.y - hand.y, reelExit.z - hand.z) < 0.01);

  const customExit = getPlayerReelExitPosition(player, { x: 1.5, y: 2.2, z: -0.4 });
  assert.deepEqual(customExit, { x: 1.5, y: 2.2, z: -0.4 });

  const localKnot = computeLocalBridleKnot(
    new THREE.Vector3(0, 0.29, 0.008),
    new THREE.Vector3(0, -0.16, 0.008),
    2.2,
    new THREE.Vector3(),
  );
  assert.ok(localKnot.z > 0.4, 'Bridle knot sits cleanly in front of kite face');

  const kiteAttach = { x: 2.5, y: 11.2, z: 3.1 };
  const line = new KitePhysicalLine(29);
  line.resetAt(reelExit, kiteAttach);

  for (let i = 0; i < 20; i++) {
    line.update({
      reelExit,
      kiteAttach,
      connectedToKite: true,
      lineLength: 15.5,
      tension: 0.22,
      desbiqueActive: true,
      desbiqueSlack: 0.65,
      desbiquePulse: 0.3,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.2,
      windY: 0.4,
      windZ: -7.5,
      kiteVx: 0.2,
      kiteVy: 0.1,
      kiteVz: -0.3,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }

  const pos = line.sim.positions;
  const last = (line.sim.nodeCount - 1) * 3;
  assert.ok(Math.hypot(pos[0] - reelExit.x, pos[1] - reelExit.y, pos[2] - reelExit.z) < 1e-4);
  assert.ok(
    Math.hypot(pos[last] - kiteAttach.x, pos[last + 1] - kiteAttach.y, pos[last + 2] - kiteAttach.z) <
      1e-4,
  );
  assert.equal(line.lineMesh.visible, true);
  assert.equal(line.material.color.getHex(), 0xffffff);

  line.dispose();
});

test('3 & 4. line gains slack and bows during Desbique, and tightens cleanly during Puxão', () => {
  const sim = new KiteLineSimulation(29);
  const reelExit = { x: 2, y: 1.32, z: 18 };
  const kiteAttach = { x: 2.5, y: 9.8, z: 4.5 };
  sim.resetConnected(reelExit, kiteAttach, 0.25);

  // Desbique phase: low tension + slack
  for (let i = 0; i < 35; i++) {
    sim.step({
      reelExit,
      kiteAttach,
      connectedToKite: true,
      lineLength: 16.0,
      tension: 0.08,
      desbiqueActive: true,
      desbiqueSlack: 0.68,
      desbiquePulse: 0.4,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.5,
      windY: 0.5,
      windZ: -7.5,
      kiteVx: 0.4,
      kiteVy: -0.3,
      kiteVz: 0.2,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }
  const desbiqueSag = measureMidpointChordSag(sim, reelExit, kiteAttach);
  assert.ok(desbiqueSag > 0.35, `Expected visible bow/sag during Desbique, got ${desbiqueSag}`);

  // Puxão phase: high tension + no slack -> line pulls taut
  for (let i = 0; i < 30; i++) {
    sim.step({
      reelExit,
      kiteAttach,
      connectedToKite: true,
      lineLength: 16.0,
      tension: 0.92,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: true,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: 1.5,
      windY: 0.5,
      windZ: -7.5,
      kiteVx: 2.0,
      kiteVy: 1.0,
      kiteVz: -2.0,
      elapsedTime: 1.2 + i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }
  const puxaoSag = measureMidpointChordSag(sim, reelExit, kiteAttach);
  assert.ok(
    puxaoSag < desbiqueSag * 0.55,
    `Expected Puxão sag (${puxaoSag}) significantly tighter than Desbique sag (${desbiqueSag})`,
  );
  assert.ok(sim.stretchRatio > 1.0, 'Expected controlled visual stretch during high-tension Puxão');
});

test('5. progressive reeling shortens line gradually, boosts tension, and brings kite closer without teleporting', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const hand = getPlayerHandPosition(player);
  const startDist = Math.hypot(kite.x - hand.x, kite.y - hand.y, kite.z - hand.z);
  const startLen = kite.lineLength;

  // Trigger 4 steps of reel-in (-4.6m target)
  stepKitePhysics(
    kite,
    player,
    { isPulling: false, reelInSteps: 4, letOutSteps: 0 },
    0.03,
    0.03,
    () => 0,
  );

  // Single tick must NOT teleport kite instantaneously by 4.6m
  const afterOneTickDist = Math.hypot(kite.x - hand.x, kite.y - hand.y, kite.z - hand.z);
  assert.ok(Math.abs(afterOneTickDist - startDist) < 1.0, 'Kite must not teleport on reel-in');
  assert.ok(kite.lineLength < startLen && kite.lineLength > kite.targetLineLength);
  assert.ok(kite.reelVelocity > 1.0, 'Expected positive reel-in velocity');

  // Step ~0.6s progressively so reel completes smoothly
  for (let i = 1; i <= 25; i++) {
    stepKitePhysics(
      kite,
      player,
      { isPulling: false, reelInSteps: 0, letOutSteps: 0 },
      0.03 + i * 0.03,
      0.03,
      () => 0,
    );
  }

  const endDist = Math.hypot(kite.x - hand.x, kite.y - hand.y, kite.z - hand.z);
  assert.ok(kite.lineLength <= startLen - 4.0, `Expected progressive reel to reach target, got ${kite.lineLength}`);
  assert.ok(endDist < startDist - 1.5, `Expected kite pulled closer (${endDist} < ${startDist})`);
});

test('6. line responds to wind oscillation, kite movement, and clears ground/building colliders', () => {
  const sim = new KiteLineSimulation(29);
  const reelExit = { x: 0, y: 1.32, z: 12 };
  const kiteAttach = { x: 0, y: 2.4, z: 0 };
  sim.resetConnected(reelExit, kiteAttach, 1.5);

  const obstacles: BoxCollider[] = [
    { id: 'col-wall', minX: -2, maxX: 2, minZ: 4, maxZ: 8, minY: 0, maxY: 3.5 },
  ];

  // Strong crosswind + low height over wall obstacle
  for (let i = 0; i < 30; i++) {
    sim.step({
      reelExit,
      kiteAttach,
      connectedToKite: true,
      lineLength: 14.0,
      tension: 0.12,
      desbiqueActive: true,
      desbiqueSlack: 0.9,
      desbiquePulse: 0.7,
      isPulling: false,
      letOutSlack: 0.3,
      reelVelocity: 0,
      windX: 8.0,
      windY: 0.2,
      windZ: -2.0,
      kiteVx: 3.5,
      kiteVy: -1.5,
      kiteVz: 0.5,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0.5,
      boxColliders: obstacles,
    });
  }

  // Wind pushed intermediate nodes toward +X and no node clipped underground or inside wall box
  const midIdx = Math.floor(sim.nodeCount / 2) * 3;
  assert.ok(sim.positions[midIdx] > 0.08, `Expected crosswind bow toward +X, got ${sim.positions[midIdx]}`);

  for (let i = 1; i < sim.nodeCount - 1; i++) {
    const x = sim.positions[i * 3];
    const y = sim.positions[i * 3 + 1];
    const z = sim.positions[i * 3 + 2];
    assert.ok(y >= 0.55, `Node ${i} clipped below ground (${y})`);
    const insideWall = x > -2 && x < 2 && z > 4 && z < 8 && y < 3.5;
    assert.equal(insideWall, false, `Node ${i} penetrated building collider`);
  }
});

test('7. losing kite detaches connection, progressively reels in remaining line, updates carretilha spool data, and disappears', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const line = new KitePhysicalLine(29);
  const reelExit = getPlayerReelExitPosition(player);
  line.resetAt(reelExit, { x: kite.x, y: kite.y, z: kite.z });

  // Power wire contact check works accurately
  const wires: PowerWireSpan[] = [
    { ax: -10, ay: 8, az: 10, mx: 0, my: 7.4, mz: 10, bx: 10, by: 8, bz: 10 },
  ];
  assert.equal(checkKitePowerWireContact(0, 7.42, 10, wires, 0.5), true);
  assert.equal(checkKitePowerWireContact(kite.x, kite.y, kite.z, wires, 0.5), false);

  // Trigger lost kite
  assert.equal(loseKite(kite), true);
  assert.equal(kite.mode, 'lost');
  line.beginRetract(kite.lineLength);
  assert.equal(line.sim.connectedToKite, false);
  assert.equal(line.sim.isRetracting, true);

  const initialRem = line.sim.retractRemainingLength;
  assert.ok(initialRem >= 10.0);

  // Step ~0.6s -> still retracting, carretilha spool winding active, line still visible
  for (let i = 0; i < 20; i++) {
    stepKitePhysics(
      kite,
      player,
      { isPulling: false, reelInSteps: 0, letOutSteps: 0 },
      i * 0.03,
      0.03,
      () => 0,
    );
    line.update({
      reelExit,
      kiteAttach: { x: kite.x, y: kite.y, z: kite.z },
      connectedToKite: false,
      lineLength: kite.lineLength,
      tension: 0,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: kite.windX,
      windY: kite.windY,
      windZ: kite.windZ,
      kiteVx: kite.vx,
      kiteVy: kite.vy,
      kiteVz: kite.vz,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }

  const midInfo = line.getReelAnchorInfo();
  assert.equal(midInfo.connectedToKite, false);
  assert.equal(midInfo.isRetracting, true);
  assert.equal(midInfo.isWinding, true);
  assert.equal(midInfo.windingDirection, 1);
  assert.ok(midInfo.windingSpeed > 10.0, 'Expected active spool winding speed for future carretilha');
  assert.ok(midInfo.windingPhase > 1.0, 'Expected spool phase advancing during retraction');
  assert.ok(midInfo.remainingLength < initialRem, 'Remaining line must progressively shrink');

  // Finish retraction over next ~2.2s
  for (let i = 20; i < 95; i++) {
    line.update({
      reelExit,
      kiteAttach: { x: kite.x, y: kite.y, z: kite.z },
      connectedToKite: false,
      lineLength: kite.lineLength,
      tension: 0,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: kite.windX,
      windY: kite.windY,
      windZ: kite.windZ,
      kiteVx: kite.vx,
      kiteVy: kite.vy,
      kiteVz: kite.vz,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }

  assert.equal(line.sim.isRetracting, false);
  assert.equal(line.sim.retractRemainingLength, 0);
  assert.equal(line.lineMesh.visible, false);
  assert.equal(line.material.opacity, 0);

  // Relaunching new kite restores connection cleanly
  assert.equal(launchKite(kite, player), true);
  assert.equal(kite.mode, 'flying');
  line.resetAt(reelExit, { x: kite.x, y: kite.y, z: kite.z });
  assert.equal(line.lineMesh.visible, true);
  assert.equal(line.sim.connectedToKite, true);

  line.dispose();
});
