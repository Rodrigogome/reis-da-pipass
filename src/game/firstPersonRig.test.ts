import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAluminumCarretilha,
  buildClothSleeveGeometry,
  buildSeamlessArmAndPalmGeometry,
  createInitialRigState,
  FirstPersonRig,
  stepFirstPersonRigState,
} from './firstPersonRig';
import { KiteLineSimulation } from './kiteLine';
import { createInitialKiteState, loseKite } from './kitePhysics';
import { createInitialPlayerState } from './physics';

test('1. seamless arm+palm geometry has continuous lofted rings behind eye plane and cloth sleeve cuff/folds', () => {
  const armGeo = buildSeamlessArmAndPalmGeometry('right');
  const posAttr = armGeo.getAttribute('position');
  assert.ok(posAttr.count > 180, 'Expected multi-ring seamless lofted arm+palm geometry');

  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const z = posAttr.getZ(i);
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  assert.ok(minZ < -0.05, 'Knuckle edge extends forward cleanly');
  assert.ok(maxZ >= 0.45, 'Upper forearm extends well behind eye plane so no floating bicep appears');

  const sleeve = buildClothSleeveGeometry('left');
  assert.ok(sleeve.sleeveGeo.getAttribute('position').count > 100);
  assert.ok(sleeve.cuffGeo.getAttribute('position').count > 60);

  armGeo.dispose();
  sleeve.sleeveGeo.dispose();
  sleeve.cuffGeo.dispose();
});

test('2. right hand animates Dando Linha (palm turns upward + cupped conchinha) vs sideways Desbique/Puxão', () => {
  const st = createInitialRigState(0, 0.25);

  // Baseline Desbique pose (palm sideways)
  for (let i = 0; i < 20; i++) {
    stepFirstPersonRigState(st, {
      playerYaw: 0,
      playerPitch: 0.25,
      walkDistance: 0,
      isGrounded: true,
      isSprinting: false,
      kiteMode: 'flying',
      isPulling: false,
      desbiqueActive: true,
      desbiquePulse: 0.4,
      tension: 0.15,
      reelVelocity: 0,
      letOutSlack: 0,
      windingPhase: 0,
      windingSpeed: 0,
      isZooming: false,
      elapsedTime: i * 0.03,
      dt: 0.03,
    });
  }
  const baseRollDeg = st.rightPalmRollDeg;
  assert.ok(baseRollDeg < 25, `Expected sideways palm during Desbique, got ${baseRollDeg}°`);
  assert.ok(st.cuppedAmount < 0.05);

  // Giving line (Scroll Up -> negative reelVelocity & positive letOutSlack)
  for (let i = 0; i < 25; i++) {
    stepFirstPersonRigState(st, {
      playerYaw: 0,
      playerPitch: 0.25,
      walkDistance: 0,
      isGrounded: true,
      isSprinting: false,
      kiteMode: 'flying',
      isPulling: false,
      desbiqueActive: true,
      desbiquePulse: 0.1,
      tension: 0.12,
      reelVelocity: -8.5,
      letOutSlack: 0.45,
      windingPhase: -i * 0.4,
      windingSpeed: -12,
      isZooming: false,
      elapsedTime: 0.7 + i * 0.03,
      dt: 0.03,
    });
  }
  assert.ok(
    st.rightPalmRollDeg >= 55,
    `Expected palm to rotate skyward during Dando Linha, got ${st.rightPalmRollDeg}°`,
  );
  assert.ok(
    st.cuppedAmount > 0.85,
    `Expected open cupped conchinha pose during Dando Linha, got ${st.cuppedAmount}`,
  );
});

test('3. left carretilha stays horizon-grounded, spins spool with windingPhase, and hands drop out during zoom', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const rig = new FirstPersonRig(1);

  // Steep upward camera pitch (looking high at kite) -> carretilha counter-pitches instead of flipping rigidly 1:1
  for (let i = 0; i < 15; i++) {
    player.pitch = 1.05;
    rig.update(
      player,
      kite,
      {
        exitPosition: { x: 0, y: 1.3, z: 0 },
        forwardDir: { x: 0, y: 0.4, z: -1 },
        connectedToKite: true,
        isRetracting: false,
        isWinding: true,
        windingDirection: 1,
        windingSpeed: 18,
        windingPhase: i * 0.6,
        tension: 0.3,
        remainingLength: 14,
      },
      false,
      true,
      i * 0.03,
      0.03,
    );
  }
  const snapNormal = rig.getSnapshot();
  assert.ok(snapNormal.spoolAngle > 5.0, 'Spool angle advances continuously with reel windingPhase');
  assert.ok(rig.state.carretilhaCounterPitch < -0.25, 'Carretilha compensates steep camera pitch');
  assert.ok(Math.abs(snapNormal.zoomDropY) < 0.01);

  // Zoom active -> hands & carretilha lower smoothly out of screen
  for (let i = 0; i < 28; i++) {
    rig.update(player, kite, null, true, true, 1 + i * 0.03, 0.03);
  }
  const snapZoom = rig.getSnapshot();
  assert.ok(
    snapZoom.zoomDropY <= -0.35,
    `Expected hands to exit downward naturally during zoom, got zoomDropY=${snapZoom.zoomDropY}`,
  );

  rig.dispose();
});

test('4. single continuous line threads spool -> aba do copo -> inside right hand -> kite and retracts cleanly on loss', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const rig = new FirstPersonRig(1);
  const snap = rig.update(player, kite, null, false, true, 0.03, 0.03);

  // Carretilha has distinct manopla, cup lip, and spool anchors without collapse
  const disp: Array<{ dispose: () => void }> = [];
  const carretilha = buildAluminumCarretilha(null, disp);
  assert.ok(carretilha.manoplaLocalCenter.x < 0);
  disp.forEach((d) => d.dispose());

  const sim = new KiteLineSimulation(31);
  const guidePoints = [snap.spoolWorld, snap.cupLipWorld];
  const kiteAttach = { x: kite.x, y: kite.y, z: kite.z };
  sim.resetConnected(snap.rightHandLineWorld, kiteAttach, 0.25, guidePoints);

  for (let i = 0; i < 12; i++) {
    sim.step({
      reelExit: snap.rightHandLineWorld,
      guidePoints,
      kiteAttach,
      connectedToKite: true,
      lineLength: kite.lineLength,
      tension: 0.35,
      desbiqueActive: true,
      desbiqueSlack: 0.4,
      desbiquePulse: 0.2,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: 0,
      windX: kite.windX,
      windY: kite.windY,
      windZ: kite.windZ,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }

  // Node 0 = spool, Node 1 = aba do copo, Node 2 = inside right hand, Node 30 = kiteAttach
  assert.ok(Math.hypot(sim.positions[0] - snap.spoolWorld.x, sim.positions[1] - snap.spoolWorld.y, sim.positions[2] - snap.spoolWorld.z) < 1e-4);
  assert.ok(Math.hypot(sim.positions[3] - snap.cupLipWorld.x, sim.positions[4] - snap.cupLipWorld.y, sim.positions[5] - snap.cupLipWorld.z) < 1e-4);
  assert.ok(Math.hypot(sim.positions[6] - snap.rightHandLineWorld.x, sim.positions[7] - snap.rightHandLineWorld.y, sim.positions[8] - snap.rightHandLineWorld.z) < 1e-4);
  const last = (sim.nodeCount - 1) * 3;
  assert.ok(Math.hypot(sim.positions[last] - kiteAttach.x, sim.positions[last + 1] - kiteAttach.y, sim.positions[last + 2] - kiteAttach.z) < 1e-4);

  // Lost kite triggers progressive retraction over aba do copo & spins spool fast
  loseKite(kite);
  sim.beginRetract(kite.lineLength);
  for (let i = 0; i < 15; i++) {
    sim.step({
      reelExit: snap.rightHandLineWorld,
      guidePoints,
      kiteAttach,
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
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: 0.5 + i * 0.03,
      dt: 0.03,
      groundHeightFn: () => 0,
    });
  }
  assert.equal(sim.isRetracting, true);
  assert.ok(sim.windingSpeed > 10.0, 'Spool spins rapidly while retracting lost kite line');

  rig.dispose();
});

test('5. reeling in releases line from right hand and inserts right index finger into rotating 5-hole carretilha', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const rig = new FirstPersonRig(1);

  assert.ok(rig.carretilha.crankHoleAnchor !== undefined, 'Expected crankHoleAnchor inside red 5-hole wheel');

  // Reeling in (Scroll Down -> positive reelVelocity)
  const holePositions: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < 24; i++) {
    kite.reelVelocity = 9.0;
    const snap = rig.update(
      player,
      kite,
      {
        exitPosition: { x: 0, y: 1.3, z: 0 },
        forwardDir: { x: 0, y: 0.4, z: -1 },
        connectedToKite: true,
        isRetracting: false,
        isWinding: true,
        windingDirection: 1,
        windingSpeed: 12,
        windingPhase: i * 0.45,
        tension: 0.4,
        remainingLength: 13.0,
      },
      false,
      true,
      i * 0.03,
      0.03,
    );
    if (i >= 18) {
      holePositions.push(snap.crankHoleWorld);
    }
  }

  const finalSnap = rig.getSnapshot();
  assert.ok(finalSnap.reelInBlend > 0.85, `Expected high reelInBlend, got ${finalSnap.reelInBlend}`);
  assert.ok(finalSnap.lineReleasedToSpool > 0.9, `Expected right hand to release line, got ${finalSnap.lineReleasedToSpool}`);

  // Index fingertip sits right inside the circular crank hole (< 1.5 cm tolerance)
  const tipHoleDist = Math.hypot(
    finalSnap.rightIndexTipWorld.x - finalSnap.crankHoleWorld.x,
    finalSnap.rightIndexTipWorld.y - finalSnap.crankHoleWorld.y,
    finalSnap.rightIndexTipWorld.z - finalSnap.crankHoleWorld.z,
  );
  assert.ok(tipHoleDist < 0.015, `Expected index tip inside crank hole, got dist=${tipHoleDist.toFixed(4)}m`);

  // Verify the crank hole itself actually orbits around the carretilha axis across frames
  const holeTravel = Math.hypot(
    holePositions[holePositions.length - 1].x - holePositions[0].x,
    holePositions[holePositions.length - 1].y - holePositions[0].y,
    holePositions[holePositions.length - 1].z - holePositions[0].z,
  );
  assert.ok(holeTravel > 0.02, `Expected crank hole to orbit circularly, got travel=${holeTravel.toFixed(4)}m`);

  rig.dispose();
});

test('6. connected carretilha winding speed stays calm and proportional to reelVelocity while keeping finger locked in hole', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const rig = new FirstPersonRig(1);
  const sim = new KiteLineSimulation(31);
  const snap0 = rig.update(player, kite, null, false, true, 0.016, 0.016);
  const guidePoints = [snap0.spoolWorld, snap0.cupLipWorld];
  const kiteAttach = { x: kite.x, y: kite.y, z: kite.z };
  sim.resetConnected(snap0.rightHandLineWorld, kiteAttach, 0.25, guidePoints);

  let maxWindingSpeed = 0;
  let minWindingSpeed = Infinity;
  let prevAngle = 0;
  let totalAngleTurned = 0;

  for (let i = 0; i < 30; i++) {
    const dt = 0.03;
    kite.reelVelocity = 9.2; // standard Scroll ↓ reel speed
    sim.step({
      reelExit: snap0.rightHandLineWorld,
      guidePoints,
      kiteAttach,
      connectedToKite: true,
      lineLength: 14.0 - i * 0.2,
      tension: 0.45,
      desbiqueActive: false,
      desbiqueSlack: 0,
      desbiquePulse: 0,
      isPulling: false,
      letOutSlack: 0,
      reelVelocity: kite.reelVelocity,
      windX: kite.windX,
      windY: kite.windY,
      windZ: kite.windZ,
      kiteVx: 0,
      kiteVy: 0,
      kiteVz: 0,
      elapsedTime: i * dt,
      dt,
      groundHeightFn: () => 0,
    });
    const absSpd = Math.abs(sim.windingSpeed);
    if (absSpd > maxWindingSpeed) maxWindingSpeed = absSpd;
    if (absSpd < minWindingSpeed) minWindingSpeed = absSpd;

    const snap = rig.update(
      player,
      kite,
      {
        exitPosition: snap0.rightHandLineWorld,
        forwardDir: { x: 0, y: 0.4, z: -1 },
        connectedToKite: true,
        isRetracting: false,
        isWinding: true,
        windingDirection: sim.windingDirection,
        windingSpeed: sim.windingSpeed,
        windingPhase: sim.windingPhase,
        tension: 0.45,
        remainingLength: 12.0,
      },
      false,
      true,
      i * dt,
      dt,
    );
    if (i > 0) {
      totalAngleTurned += Math.abs(snap.spoolAngle - prevAngle);
    }
    prevAngle = snap.spoolAngle;
  }

  assert.ok(
    minWindingSpeed >= 4.0 && maxWindingSpeed <= 11.5,
    `Expected calm natural windingSpeed (4..11.5 rad/s), got min=${minWindingSpeed.toFixed(2)}, max=${maxWindingSpeed.toFixed(2)}`,
  );
  assert.ok(
    totalAngleTurned > 3.0 && totalAngleTurned < 12.0,
    `Expected smooth continuous crank rotation (~1-2 rev/s), got totalAngleTurned=${totalAngleTurned.toFixed(2)} rad`,
  );

  const finalSnap = rig.getSnapshot();
  const tipHoleDist = Math.hypot(
    finalSnap.rightIndexTipWorld.x - finalSnap.crankHoleWorld.x,
    finalSnap.rightIndexTipWorld.y - finalSnap.crankHoleWorld.y,
    finalSnap.rightIndexTipWorld.z - finalSnap.crankHoleWorld.z,
  );
  assert.ok(tipHoleDist < 0.015, `Index finger stays inside crank hole, got ${tipHoleDist.toFixed(4)}m`);
  rig.dispose();
});

test('7. bareHandLineMode hides carretilha completely, uses both hands to hold line, and animates bare-hand pull on reel-in', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const rig = new FirstPersonRig(1);

  for (let i = 0; i < 20; i++) {
    kite.reelVelocity = 0;
    rig.update(player, kite, null, false, true, i * 0.03, 0.03, true);
  }
  const bareIdleSnap = rig.getSnapshot();
  assert.equal(rig.carretilha.group.visible, false, 'Carretilha must be hidden in bareHandLineMode');
  assert.equal(bareIdleSnap.bareHandMode, true);
  assert.equal(bareIdleSnap.reelInBlend, 0);
  assert.equal(bareIdleSnap.lineReleasedToSpool, 0);

  const handGap = Math.hypot(
    bareIdleSnap.leftHandLineWorld.x - bareIdleSnap.rightHandLineWorld.x,
    bareIdleSnap.leftHandLineWorld.y - bareIdleSnap.rightHandLineWorld.y,
    bareIdleSnap.leftHandLineWorld.z - bareIdleSnap.rightHandLineWorld.z,
  );
  assert.ok(handGap > 0.08 && handGap < 0.65, `Expected natural spacing between two bare hands, got ${handGap.toFixed(3)}m`);

  // Reeling in while bare-handed activates alternating hand pull without bringing back the carretilha
  for (let i = 0; i < 20; i++) {
    kite.reelVelocity = 8.5;
    rig.update(player, kite, null, false, true, 0.7 + i * 0.03, 0.03, true);
  }
  assert.equal(rig.carretilha.group.visible, false, 'Carretilha stays hidden even while reeling bare-handed');
  assert.ok(rig.state.bareReelPullBlend > 0.75, 'Bare-hand reel pull blend activates on Scroll ↓');
  assert.ok(rig.state.bareReelCyclePhase > 1.5, 'Alternating bare-hand reel cycle advances');

  // Exiting bareHandLineMode restores carretilha visibility smoothly
  for (let i = 0; i < 25; i++) {
    kite.reelVelocity = 0;
    rig.update(player, kite, null, false, true, 1.5 + i * 0.03, 0.03, false);
  }
  assert.equal(rig.carretilha.group.visible, true, 'Carretilha returns when bareHandLineMode turns off');
  rig.dispose();
});

