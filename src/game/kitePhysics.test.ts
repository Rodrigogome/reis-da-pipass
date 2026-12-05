import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  canCollectKite,
  collectKite,
  computeBicoWorldDir,
  createInitialKiteState,
  getPlayerHandPosition,
  KITE_PHYSICS_CONSTANTS,
  launchKite,
  stepKitePhysics,
  type KiteControlInput,
} from './kitePhysics';
import { KiteRabiola } from './kiteRabiola';
import { buildBrazilianKite } from './kiteModel';
import { createInitialBotSims } from './kiteBots';
import { createInitialPlayerState } from './physics';

function releasedInput(): KiteControlInput {
  return {
    isPulling: false,
    reelInSteps: 0,
    letOutSteps: 0,
  };
}

test('computeBicoWorldDir matches Three.js YXZ Euler local +Y axis exactly', () => {
  const cases = [
    { yaw: 0.2, pitch: 0.35, roll: 0 },
    { yaw: -0.7, pitch: 0.42, roll: -1.35 },
    { yaw: 1.4, pitch: 0.25, roll: 2.2 },
  ];
  for (const c of cases) {
    const got = computeBicoWorldDir(c.yaw, c.pitch, c.roll);
    const expected = new THREE.Vector3(0, 1, 0).applyEuler(
      new THREE.Euler(c.pitch, c.yaw, c.roll, 'YXZ'),
    );
    assert.ok(Math.abs(got.x - expected.x) < 1e-6);
    assert.ok(Math.abs(got.y - expected.y) < 1e-6);
    assert.ok(Math.abs(got.z - expected.z) < 1e-6);
  }
});

test('kite remains airborne during idle desbique without spinning when spin is off', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);

  for (let i = 0; i < 180; i++) {
    stepKitePhysics(kite, player, releasedInput(), i * 0.03, 0.03, () => 0);
  }

  assert.equal(kite.mode, 'flying');
  assert.ok(kite.y > 4.0, `Expected kite airborne above 4m, got ${kite.y}`);
  assert.equal(kite.desbiqueActive, true);
  assert.equal(kite.isSpinning, false);
  assert.equal(kite.isPulling, false);
  assert.ok(
    Math.abs(kite.bicoAngle) < 0.25,
    `Expected kite to stay calm/upright when idle without spinning, got ${kite.bicoAngle}`,
  );
});

test('tether constraint and reel-in wheel reduce line length and maintain tether', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const startLen = kite.lineLength;

  stepKitePhysics(
    kite,
    player,
    { ...releasedInput(), reelInSteps: 3 },
    0.5,
    0.03,
    () => 0,
  );

  assert.ok(kite.lineLength < startLen, 'Reel-in must shorten lineLength');
  assert.ok(kite.lineLength >= KITE_PHYSICS_CONSTANTS.minLineLength);

  const hand = getPlayerHandPosition(player);
  for (let i = 0; i < 40; i++) {
    stepKitePhysics(kite, player, releasedInput(), 0.6 + i * 0.03, 0.03, () => 0);
  }
  const dist = Math.hypot(kite.x - hand.x, kite.y - hand.y, kite.z - hand.z);
  assert.ok(dist <= kite.lineLength + 0.75, `Distance ${dist} exceeded tethered line ${kite.lineLength}`);
});

test('LMB released (Desbique) preserves slack and low tension without spinning unless RMB spin is toggled ON', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);
  const idleAngles: number[] = [];

  // 1. Default released LMB (Desbique) with spin OFF -> slack & low tension, NO continuous spinning
  for (let i = 0; i < 35; i++) {
    stepKitePhysics(kite, player, releasedInput(), i * 0.03, 0.03, () => 0);
    idleAngles.push(kite.bicoAngle);
  }

  assert.equal(kite.desbiqueActive, true);
  assert.equal(kite.isSpinning, false);
  assert.equal(kite.isPulling, false);
  assert.ok(kite.desbiqueSlack > 0.45, `Expected slack line (folga) > 0.45m, got ${kite.desbiqueSlack}`);
  assert.ok(kite.tension < 0.25, `Expected low slack tension during Desbique, got ${kite.tension}`);
  assert.ok(
    idleAngles.every((a) => Math.abs(a) < 0.25),
    'Kite must stay near upright without spinning when RMB spin is OFF',
  );

  // 2. RMB 1-click spin ON -> same bico rotation physics while keeping Desbique slack
  const spinAngles: number[] = [];
  for (let i = 0; i < 35; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isSpinning: true },
      1.1 + i * 0.03,
      0.03,
      () => 0,
    );
    spinAngles.push(kite.bicoAngle);
  }

  assert.equal(kite.desbiqueActive, true);
  assert.equal(kite.isSpinning, true);
  assert.ok(kite.desbiqueSlack > 0.45, 'Desbique slack must remain active while spinning');

  // Verify bico swept freely through a wide angle range (> 2.0 rad) while spinning is toggled ON
  let totalAngularTravel = 0;
  for (let i = 1; i < spinAngles.length; i++) {
    let diff = spinAngles[i] - spinAngles[i - 1];
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    totalAngularTravel += Math.abs(diff);
  }
  assert.ok(
    totalAngularTravel > 2.0,
    `Expected free bico rotation (> 2.0 rad over ~1s) when spinning is ON, got ${totalAngularTravel}`,
  );
});

test('LMB pressed (Puxão) locks bico immediately, tightens line, accelerates along bico, and releasing resumes spinning Desbique', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);

  // 1. RMB spin ON + LMB released (Desbique) until bico rotates to a diagonal/downward angle (~1.8 rad)
  for (let i = 0; i < 24; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isSpinning: true },
      i * 0.03,
      0.03,
      () => 0,
    );
  }
  const bicoAtAim = kite.bicoAngle;
  assert.ok(Math.abs(bicoAtAim) > 1.0, `Expected bico rotated into attack angle (>1.0 rad), got ${bicoAtAim}`);

  const startPos = { x: kite.x, y: kite.y, z: kite.z };

  // 2. Press & hold LMB (Puxão) -> locks rotation immediately, snaps line taut, shoots along bico
  const enterRes = stepKitePhysics(
    kite,
    player,
    { ...releasedInput(), isPulling: true, isSpinning: true },
    0.75,
    0.03,
    () => 0,
  );
  assert.equal(enterRes.enteredPuxao, true);
  assert.equal(kite.isPulling, true);
  assert.equal(kite.desbiqueActive, false);
  assert.equal(kite.desbiqueSlack, 0);
  const firstTickSpeedAlongBico =
    kite.vx * kite.bicoDirX + kite.vy * kite.bicoDirY + kite.vz * kite.bicoDirZ;
  assert.ok(
    firstTickSpeedAlongBico > 5.0,
    `Expected immediate click impulse along bico (>5.0 m/s), got ${firstTickSpeedAlongBico}`,
  );

  for (let i = 1; i < 15; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isPulling: true, isSpinning: true },
      0.75 + i * 0.03,
      0.03,
      () => 0,
    );
    assert.equal(kite.isPulling, true);
    assert.equal(kite.desbiqueActive, false);
    assert.equal(kite.desbiqueSlack, 0);
    assert.ok(
      Math.abs(kite.bicoAngle - bicoAtAim) < 1e-6,
      `Locked bicoAngle drifted from ${bicoAtAim} to ${kite.bicoAngle}`,
    );
  }

  assert.ok(kite.tension > 0.65, `Puxão should stretch line taut (>0.65), got ${kite.tension}`);
  assert.ok(kite.wingFlex > 0.5, `Puxão should flex bamboo wings, got ${kite.wingFlex}`);
  assert.ok(kite.pitch > 0.2 && kite.pitch <= 0.6, `Front face must stay angled toward player (${kite.pitch})`);

  const deltaX = kite.x - startPos.x;
  const deltaY = kite.y - startPos.y;
  const deltaZ = kite.z - startPos.z;
  const dotAlongBico = deltaX * kite.bicoDirX + deltaY * kite.bicoDirY + deltaZ * kite.bicoDirZ;
  assert.ok(
    dotAlongBico > 1.5,
    `Expected strong straight-line acceleration along locked bico (>1.5m), got ${dotAlongBico}`,
  );

  // 3. Release LMB again while spin is ON -> loses pull impulse, tension drops, and bico rotates freely again
  const releaseRes = stepKitePhysics(
    kite,
    player,
    { ...releasedInput(), isSpinning: true },
    1.23,
    0.03,
    () => 0,
  );
  assert.equal(releaseRes.enteredDesbique, true);
  assert.equal(kite.isPulling, false);
  assert.equal(kite.desbiqueActive, true);

  for (let i = 1; i <= 15; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isSpinning: true },
      1.23 + i * 0.03,
      0.03,
      () => 0,
    );
  }
  assert.ok(kite.desbiqueSlack > 0.35, 'Releasing after Puxão must restore line slack');
  assert.ok(kite.wingFlex < 0.25, 'Wing flex must relax when Puxão is released');
  assert.ok(
    Math.abs(kite.bicoAngle - bicoAtAim) > 0.4,
    'Releasing after Puxão with spin ON must resume rotating the bico freely',
  );

  const model = buildBrazilianKite({ scale: 2.2 });
  model.setWingFlex(0.85);
  const posAttr = model.silkMesh.geometry.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    assert.ok(Number.isFinite(posAttr.getX(i)));
    assert.ok(Number.isFinite(posAttr.getZ(i)));
  }
  model.dispose();
});

test('RMB 2nd click stops spin and smoothly returns kite to normal upright position', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);

  // Spin up into a large tilted angle (~1.8 rad)
  for (let i = 0; i < 24; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isSpinning: true },
      i * 0.03,
      0.03,
      () => 0,
    );
  }

  const angleBeforeStop = kite.bicoAngle;
  assert.ok(
    Math.abs(angleBeforeStop) > 1.0,
    `Expected kite rotated away from upright before stopping, got ${angleBeforeStop}`,
  );

  // First tick after stopping spin: must NOT snap/teleport instantaneously
  stepKitePhysics(kite, player, { ...releasedInput(), isSpinning: false }, 0.75, 0.03, () => 0);
  const firstTickDelta = Math.abs(kite.bicoAngle - angleBeforeStop);
  assert.equal(kite.isSpinning, false);
  assert.equal(kite.desbiqueActive, true);
  assert.ok(
    firstTickDelta < 0.25,
    `Expected smooth gradual return (no snap on tick 1), delta=${firstTickDelta}`,
  );

  // After ~1.95 seconds (65 ticks * 0.03s), kite converges smoothly back upright while keeping Desbique slack
  for (let i = 1; i <= 65; i++) {
    stepKitePhysics(
      kite,
      player,
      { ...releasedInput(), isSpinning: false },
      0.75 + i * 0.03,
      0.03,
      () => 0,
    );
  }
  assert.ok(
    Math.abs(kite.bicoAngle) < 0.2,
    `Expected smooth return near upright (<0.2 rad), got ${kite.bicoAngle}`,
  );
  assert.ok(
    Math.abs(kite.bicoAngVel) < 0.2,
    `Expected angular velocity settled near 0 (<0.2 rad/s), got ${kite.bicoAngVel}`,
  );
  assert.ok(kite.desbiqueSlack > 0.45, 'Desbique slack must stay active after stopping spin');
});

test('collect (R) requires kite close and launch (E) relaunches cleanly', () => {
  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);

  assert.equal(canCollectKite(kite, player), false);
  assert.equal(collectKite(kite, player), false);

  kite.lineLength = 7.5;
  assert.equal(canCollectKite(kite, player), true);
  assert.equal(collectKite(kite, player), true);
  assert.equal(kite.mode, 'stowed');

  assert.equal(launchKite(kite, player), true);
  assert.equal(kite.mode, 'flying');
  assert.ok(kite.vy > 3.0);
});

test('rabiola has long white central line and individual black plastic ribbons responding to wind, desbique, and puxao', () => {
  const rabiola = new KiteRabiola();
  assert.ok(
    rabiola.spineCount >= 41 && rabiola.spineCount <= 61,
    `Expected 40-60 cord segments (41..61 nodes), got ${rabiola.spineCount}`,
  );
  assert.ok(rabiola.ribbonCount >= 36, `Expected dozens of ribbons >= 36, got ${rabiola.ribbonCount}`);
  const totalSpineLength = (rabiola.spineCount - 1) * rabiola.segLen;
  assert.ok(totalSpineLength > 8.5, `Expected long rabiola > 8.5m, got ${totalSpineLength}`);

  const anchor = new THREE.Vector3(0, 10, -8);
  rabiola.resetAt(anchor, new THREE.Vector3(0, -0.2, -1));

  for (let i = 0; i < 30; i++) {
    rabiola.update(
      anchor,
      {
        windX: 1.5,
        windY: 0.4,
        windZ: -9.5,
        kiteVx: 0.4,
        kiteVy: 0.2,
        kiteVz: -0.5,
        desbiquePulse: i < 8 ? 1 : 0.15,
        isPulling: i >= 15,
        desbiqueActive: i < 15,
      },
      i * 0.03,
      0.03,
      () => 0,
    );
  }

  const spineAttr = (rabiola.group.children[0] as THREE.Line).geometry.attributes.position;
  assert.ok(Math.abs(spineAttr.getX(0) - anchor.x) < 1e-4);
  assert.ok(Math.abs(spineAttr.getY(0) - anchor.y) < 1e-4);
  assert.ok(Math.abs(spineAttr.getZ(0) - anchor.z) < 1e-4);

  const tailY = spineAttr.getY(rabiola.spineCount - 1);
  assert.ok(Number.isFinite(tailY) && tailY >= 0.05);

  rabiola.dispose();
});

test('maxLineLength is strictly 1000m in meters and Scroll Up stops cleanly at 1000.0m cap', () => {
  assert.equal(KITE_PHYSICS_CONSTANTS.maxLineLength, 1000.0);

  const player = createInitialPlayerState();
  const kite = createInitialKiteState(player);

  for (let i = 0; i < 1200; i++) {
    stepKitePhysics(
      kite,
      player,
      {
        isPulling: false,
        isSpinning: false,
        reelInSteps: 0,
        letOutSteps: 3.0,
      },
      i * 0.04,
      0.04,
      () => 0,
    );
  }

  assert.equal(kite.targetLineLength, 1000.0);
  assert.ok(kite.lineLength >= 995.0 && kite.lineLength <= 1000.0 + 1e-6);
});

test('global wind across the entire map blows from Favela toward Bairro (+Z)', () => {
  // 1. Player standing in Favela launching kite -> wind carries kite toward Bairro (+Z)
  const favelaPlayer = createInitialPlayerState();
  favelaPlayer.x = 2.0;
  favelaPlayer.y = 26.0;
  favelaPlayer.z = -240.0;
  favelaPlayer.yaw = Math.PI; // Facing Bairro (+Z)
  const favelaKite = createInitialKiteState(favelaPlayer);
  favelaKite.mode = 'stowed';
  launchKite(favelaKite, favelaPlayer);

  for (let i = 0; i < 120; i++) {
    stepKitePhysics(favelaKite, favelaPlayer, releasedInput(), i * 0.03, 0.03, () => 26.0);
  }
  assert.ok(favelaKite.windZ > 3.0, `Expected Favela windZ > 3.0 toward Bairro, got ${favelaKite.windZ}`);
  assert.ok(
    favelaKite.z > favelaPlayer.z + 4.0,
    `Expected Favela kite to blow toward Bairro (+Z), got kite.z=${favelaKite.z} vs player.z=${favelaPlayer.z}`,
  );

  // 2. Player standing in Bairro -> same global Favela->Bairro wind (+Z)
  const bairroPlayer = createInitialPlayerState();
  const bairroKite = createInitialKiteState(bairroPlayer);
  for (let i = 0; i < 240; i++) {
    stepKitePhysics(bairroKite, bairroPlayer, releasedInput(), i * 0.03, 0.03, () => 0);
  }
  assert.ok(bairroKite.windZ > 3.0, `Expected Bairro windZ > 3.0 toward +Z, got ${bairroKite.windZ}`);
  assert.ok(
    bairroKite.z > bairroPlayer.z + 3.0,
    `Expected Bairro kite to settle downwind (+Z), got kite.z=${bairroKite.z} vs player.z=${bairroPlayer.z}`,
  );

  // 3. All 18 bots (Bairro, Favela, Lajes) fly downwind toward Bairro (+Z)
  const bots = createInitialBotSims();
  for (const b of bots) {
    assert.ok(
      b.kite.z > b.player.z,
      `Bot ${b.name} (${b.region}) should fly downwind toward Bairro (+Z), got kite.z=${b.kite.z}, player.z=${b.player.z}`,
    );
  }
});

import { computeReelAudioParams } from './audio';
import { createDefaultCustomizationForModel } from './kiteCustomization';
import { KitePhysicalLine } from './kiteLine';

test('silk shader flight visuals update safely on all kite models and rabiola ribbons match reference slender/longer fitinhas + LOD', () => {
  for (const modelId of ['tradicional', 'peixinho', 'raia', 'flechinha'] as const) {
    const model = buildBrazilianKite({
      scale: 2.2,
      customization: createDefaultCustomizationForModel(modelId),
    });
    assert.equal(typeof model.updateFlightVisuals, 'function');
    model.updateFlightVisuals?.({
      elapsedTime: 1.5,
      windSpeed: 9.2,
      airSpeed: 10.4,
      tension: 0.72,
      sunDir: { x: 0.4, y: 0.8, z: 0.4 },
    });
    model.dispose();
  }

  const rabiola = new KiteRabiola();
  const ribbonsField = (rabiola as unknown as { ribbons: Array<{ length: number; width: number }> }).ribbons;
  const ribbonGeo = (rabiola as unknown as { ribbonGeo: THREE.BufferGeometry | null }).ribbonGeo;
  assert.ok(ribbonsField.length >= 36);
  assert.ok(ribbonGeo && ribbonGeo.getAttribute('aSideOffset'), 'Expected aSideOffset LOD attribute on rabiola ribbons');
  for (const rb of ribbonsField) {
    assert.ok(rb.length >= 0.16 && rb.length <= 0.30, `Expected slender ribbon 0.16..0.30m, got ${rb.length}`);
    assert.ok(rb.width >= 0.009 && rb.width <= 0.020, `Expected slender paper ribbon 0.009..0.020m, got ${rb.width}`);
  }
  rabiola.dispose();

  const line = new KitePhysicalLine();
  assert.ok(line.material.uniforms.uNearAlpha.value <= 0.26, `Expected ultra-thin near alpha <= 0.26, got ${line.material.uniforms.uNearAlpha.value}`);
  assert.ok(line.material.uniforms.uFarAlpha.value >= 0.18, `Expected distance LOD far alpha >= 0.18, got ${line.material.uniforms.uFarAlpha.value}`);
  line.dispose();
});

test('faster reel rate reels in quickly yet smoothly, and catraca reel audio clicks cleanly with zero continuous motor noise', () => {
  assert.ok(KITE_PHYSICS_CONSTANTS.reelRateMetersPerSec >= 15.0);
  assert.ok(KITE_PHYSICS_CONSTANTS.reelStepMeters >= 1.7);

  const idle = computeReelAudioParams(0, false);
  assert.equal(idle.active, false);
  assert.equal(idle.noiseGain, 0);
  assert.equal(idle.clickGain, 0);
  assert.equal(idle.clickRateHz, 0);

  const slowReel = computeReelAudioParams(6.0, false);
  const fastReel = computeReelAudioParams(22.0, false);
  assert.equal(slowReel.active, true);
  assert.equal(fastReel.active, true);
  assert.equal(slowReel.noiseGain, 0);
  assert.equal(fastReel.noiseGain, 0);
  assert.ok(slowReel.frictionFreqHz >= 2400);
  assert.ok(slowReel.clickRateHz >= 18.0);
  assert.ok(fastReel.clickRateHz > slowReel.clickRateHz);
  assert.ok(fastReel.frictionFreqHz > slowReel.frictionFreqHz);

  const retract = computeReelAudioParams(0, true);
  assert.equal(retract.active, true);
  assert.equal(retract.noiseGain, 0);
  assert.ok(retract.clickRateHz >= 18.0);
});
