import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTail,
  disposeTail,
  TAIL_COLOR_PALETTES,
  TAIL_DEFAULT_CONFIG,
  updateTail,
  type TailKiteState,
} from './kiteRabiola';

const flatGround = () => 0;

function assertAllFinite(arr: Float32Array, label: string): void {
  for (let i = 0; i < arr.length; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}[${i}] must be finite (got ${arr[i]})`);
  }
}

function makeKiteState(
  x: number,
  y: number,
  z: number,
  elapsedTime: number,
  overrides: Partial<TailKiteState> = {},
): TailKiteState {
  return {
    tailAnchorWorld: { x, y, z },
    kiteVelocity: { x: 0, y: 0, z: 0 },
    kiteCenterWorld: { x, y: y + 0.66, z },
    kiteTopWorld: { x, y: y + 1.32, z },
    kiteFaceNormal: { x: 0, y: 0.25, z: -0.97 },
    kiteClearanceRadius: 0.78,
    kiteBicoAngVel: 0,
    tension: 0.5,
    isPulling: false,
    desbiqueActive: false,
    desbiquePulse: 0,
    elapsedTime,
    ...overrides,
  };
}

test('Test 1: Idle kite in calm/light wind shows natural gravity droop and gentle sway without NaN', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 101 });
  const anchor = { x: 0, y: 14, z: 0 };
  tail.physics.resetAt(anchor, { x: 0.3, y: -0.4, z: 1 });

  const dt = 1 / 60;
  for (let i = 0; i < 180; i++) {
    const t = i * dt;
    updateTail(
      tail,
      dt,
      makeKiteState(anchor.x, anchor.y, anchor.z, t),
      { x: 0.35, y: 0.0, z: 0.45 },
      flatGround,
    );
  }

  const pos = tail.physics.spinePos;
  assertAllFinite(pos, 'idleSpine');
  const tipIdx = (tail.physics.spineNodeCount - 1) * 3;
  const midIdx = Math.floor(tail.physics.spineNodeCount * 0.5) * 3;
  assert.ok(pos[midIdx + 1] < anchor.y - 2.0, 'Middle of cord must droop under gravity in calm wind');
  assert.ok(pos[tipIdx + 1] < pos[midIdx + 1] - 1.5, 'Tip of cord must hang lower than midpoint');

  for (const rb of tail.physics.ribbons) {
    assertAllFinite(rb.pos, 'idleRibbon');
    const last = (tail.physics.ribbonNodeCount - 1) * 3;
    assert.ok(rb.pos[last + 1] < rb.pos[1] + 0.05, 'Ribbons should drape downward in calm wind');
  }

  disposeTail(tail);
});

test('Test 2: Straight flight in steady wind extends central cord and ribbons cleanly downwind', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 202 });
  const anchor = { x: 0, y: 16, z: 0 };
  tail.physics.resetAt(anchor, { x: 0, y: -0.2, z: 1 });

  const dt = 1 / 60;
  for (let i = 0; i < 240; i++) {
    const t = i * dt;
    updateTail(
      tail,
      dt,
      makeKiteState(anchor.x, anchor.y, anchor.z, t, { tension: 0.72 }),
      { x: 1.2, y: 0.15, z: 9.2 },
      flatGround,
    );
  }

  const pos = tail.physics.spinePos;
  assertAllFinite(pos, 'steadyWindSpine');
  const tipIdx = (tail.physics.spineNodeCount - 1) * 3;
  const downwindSpanZ = pos[tipIdx + 2] - anchor.z;
  const verticalDrop = anchor.y - pos[tipIdx + 1];

  assert.ok(
    downwindSpanZ > 6.5,
    `Expected cord to trail strongly downwind (+Z > 6.5m), got ${downwindSpanZ.toFixed(2)}m`,
  );
  assert.ok(
    downwindSpanZ > verticalDrop,
    `Downwind stretch (${downwindSpanZ.toFixed(2)}m) should exceed gravity sag (${verticalDrop.toFixed(2)}m)`,
  );

  // Ribbons must also trail downwind rather than pointing rigidly vertical
  let downwindRibbonCount = 0;
  for (const rb of tail.physics.ribbons) {
    const last = (tail.physics.ribbonNodeCount - 1) * 3;
    if (rb.pos[last + 2] > rb.pos[2] + 0.15) {
      downwindRibbonCount++;
    }
  }
  assert.ok(
    downwindRibbonCount > tail.physics.ribbons.length * 0.85,
    `Expected >=85% ribbons trailing downwind, got ${downwindRibbonCount}/${tail.physics.ribbons.length}`,
  );

  disposeTail(tail);
});

test('Test 3: Tight curve produces delayed inertia trailing arc behind kite trajectory', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 303 });
  const radius = 6.5;
  const omega = 2.4; // rad/s tight circular swoop
  const dt = 1 / 60;

  // Initial flight straight toward +X, then whip into tight curve
  tail.physics.resetAt({ x: radius, y: 15, z: 0 }, { x: -1, y: -0.1, z: 0.5 });

  for (let i = 0; i < 120; i++) {
    const t = i * dt;
    const angle = omega * t;
    const kx = Math.cos(angle) * radius;
    const kz = Math.sin(angle) * radius;
    const vx = -Math.sin(angle) * radius * omega;
    const vz = Math.cos(angle) * radius * omega;
    updateTail(
      tail,
      dt,
      makeKiteState(kx, 15, kz, t, {
        kiteVelocity: { x: vx, y: 0, z: vz },
        kiteBicoAngVel: omega,
      }),
      { x: 0.5, y: 0.1, z: 4.0 },
      flatGround,
    );
  }

  const pos = tail.physics.spinePos;
  assertAllFinite(pos, 'curveSpine');

  // Measure curvature/deviation from straight line connecting anchor to tail tip
  const ax = pos[0];
  const az = pos[2];
  const tipIdx = (tail.physics.spineNodeCount - 1) * 3;
  const tx = pos[tipIdx];
  const tz = pos[tipIdx + 2];
  const chordLen = Math.hypot(tx - ax, tz - az) || 1;
  let maxArcDeviation = 0;
  for (let i = 1; i < tail.physics.spineNodeCount - 1; i++) {
    const px = pos[i * 3] - ax;
    const pz = pos[i * 3 + 2] - az;
    const cross = Math.abs(px * ((tz - az) / chordLen) - pz * ((tx - ax) / chordLen));
    if (cross > maxArcDeviation) maxArcDeviation = cross;
  }

  assert.ok(
    maxArcDeviation > 0.45,
    `Expected visible delayed trailing arc during tight curve (>0.45m), got ${maxArcDeviation.toFixed(2)}m`,
  );
  disposeTail(tail);
});

test('Test 4: Rapid tenteio and puxões propagate clean S-waves down the cord without explosion or jitter', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 404 });
  tail.physics.resetAt({ x: 0, y: 14, z: 0 }, { x: 0, y: -0.2, z: 1 });

  const dt = 1 / 60;
  let maxSegmentStretchRatio = 0;

  for (let i = 0; i < 180; i++) {
    const t = i * dt;
    // Rapid lateral tenteio + snapping puxão pulses
    const tenteioX = Math.sin(t * 14.0) * 1.45;
    const puxaoY = Math.cos(t * 10.5) * 0.75;
    updateTail(
      tail,
      dt,
      makeKiteState(tenteioX, 14 + puxaoY, Math.sin(t * 7) * 0.35, t, {
        kiteVelocity: { x: Math.cos(t * 14.0) * 20.3, y: -Math.sin(t * 10.5) * 7.8, z: 0 },
        kiteBicoAngVel: 5.5,
        isPulling: i % 30 < 15,
        tension: 0.92,
      }),
      { x: 1.0, y: 0.2, z: 8.5 },
      flatGround,
    );

    const pos = tail.physics.spinePos;
    for (let n = 0; n < tail.physics.spineNodeCount - 1; n++) {
      const i0 = n * 3;
      const i1 = (n + 1) * 3;
      const d = Math.hypot(pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]);
      const ratio = d / tail.physics.cordSegmentLength;
      if (ratio > maxSegmentStretchRatio) maxSegmentStretchRatio = ratio;
    }
  }

  assertAllFinite(tail.physics.spinePos, 'tenteioSpine');
  assert.ok(
    maxSegmentStretchRatio < 1.38,
    `Cord segment stretch ratio must remain bounded under rapid pulls (<1.38x), got ${maxSegmentStretchRatio.toFixed(3)}x`,
  );

  // Verify wave displacement varies smoothly along X (S-wave propagation)
  let signChanges = 0;
  let prevSign = 0;
  for (let n = 2; n < tail.physics.spineNodeCount - 1; n++) {
    const dx = tail.physics.spinePos[n * 3] - tail.physics.spinePos[(n - 1) * 3];
    const s = dx > 0.002 ? 1 : dx < -0.002 ? -1 : 0;
    if (s !== 0 && prevSign !== 0 && s !== prevSign) signChanges++;
    if (s !== 0) prevSign = s;
  }
  assert.ok(signChanges >= 1, `Expected S-wave inflection along cord, got ${signChanges} sign changes`);
  disposeTail(tail);
});

test('Test 5: Sudden acceleration stretches tail taut; sudden braking lets gravity sag and drag settle', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 505 });
  tail.physics.resetAt({ x: 0, y: 18, z: 0 }, { x: 0, y: -0.2, z: 1 });

  const dt = 1 / 60;
  let x = 0;
  // Phase A: Sudden rapid burst forward (-Z) for 1.5s -> high relative airflow stretches tail backward (+Z)
  for (let i = 0; i < 90; i++) {
    const t = i * dt;
    const z = -t * 14.0;
    updateTail(
      tail,
      dt,
      makeKiteState(x, 18, z, t, {
        kiteVelocity: { x: 0, y: 0, z: -14.0 },
        isPulling: true,
        tension: 0.95,
      }),
      { x: 0.3, y: 0.0, z: 5.5 },
      flatGround,
    );
  }

  const tipIdx = (tail.physics.spineNodeCount - 1) * 3;
  const endToEndAccel = Math.hypot(
    tail.physics.spinePos[tipIdx] - tail.physics.spinePos[0],
    tail.physics.spinePos[tipIdx + 1] - tail.physics.spinePos[1],
    tail.physics.spinePos[tipIdx + 2] - tail.physics.spinePos[2],
  );
  const dropAccel = tail.physics.spinePos[1] - tail.physics.spinePos[tipIdx + 1];

  // Phase B: Sudden dead brake + light wind -> gravity droop increases noticeably
  const brakeZ = -1.5 * 14.0;
  for (let i = 0; i < 120; i++) {
    const t = 1.5 + i * dt;
    updateTail(
      tail,
      dt,
      makeKiteState(x, 18, brakeZ, t, {
        kiteVelocity: { x: 0, y: 0, z: 0 },
        isPulling: false,
        desbiqueActive: true,
        tension: 0.15,
      }),
      { x: 0.2, y: 0.0, z: 1.5 },
      flatGround,
    );
  }

  const dropBraked = tail.physics.spinePos[1] - tail.physics.spinePos[tipIdx + 1];
  assertAllFinite(tail.physics.spinePos, 'accelBrakeSpine');
  assert.ok(
    endToEndAccel > tail.config.tailLength * 0.84,
    `During acceleration tail must stretch near full length (>84%), got ${endToEndAccel.toFixed(2)}m`,
  );
  assert.ok(
    dropBraked > dropAccel + 1.5,
    `After braking gravity droop (${dropBraked.toFixed(2)}m) must exceed acceleration droop (${dropAccel.toFixed(2)}m)`,
  );

  disposeTail(tail);
});

test('Test 6: Ribbons keep alternating sides, thin realistic dimensions, neighbor separation, and clear kite capsule', () => {
  const tail = createTail({ ...TAIL_DEFAULT_CONFIG, randomSeed: 606 });
  const anchor = { x: 0, y: 15, z: 0 };
  const center = { x: 0, y: 15.66, z: 0 };
  const top = { x: 0, y: 16.32, z: 0 };
  tail.physics.resetAt(anchor, { x: 0, y: 0.4, z: 0.9 });

  const dt = 1 / 60;
  for (let i = 0; i < 90; i++) {
    updateTail(
      tail,
      dt,
      makeKiteState(anchor.x, anchor.y, anchor.z, i * dt, {
        kiteCenterWorld: center,
        kiteTopWorld: top,
        kiteFaceNormal: { x: 0, y: 0.2, z: -0.98 },
        kiteClearanceRadius: 0.58,
      }),
      { x: 0.8, y: 0.1, z: 7.5 },
      flatGround,
    );
  }

  // Check alternating radial angles & slender strip dimensions
  let signTransitions = 0;
  for (let r = 1; r < tail.physics.ribbons.length; r++) {
    const a = Math.cos(tail.physics.ribbons[r - 1].radialAngle);
    const b = Math.cos(tail.physics.ribbons[r].radialAngle);
    if (a * b < 0) signTransitions++;
  }
  assert.ok(signTransitions > tail.physics.ribbons.length * 0.45, 'Ribbons must alternate sides along cord');

  for (const rb of tail.physics.ribbons) {
    assert.ok(rb.length >= 0.16 && rb.length <= 0.27);
    assert.ok(rb.width >= 0.009 && rb.width <= 0.017);
    assertAllFinite(rb.pos, 'ribbonBody');
  }

  // Check neighbor tips are not stacked onto identical coords
  let distinctCount = 0;
  const tipIdx = (tail.physics.ribbonNodeCount - 1) * 3;
  for (let r = 0; r < tail.physics.ribbons.length - 1; r++) {
    const a = tail.physics.ribbons[r].pos;
    const b = tail.physics.ribbons[r + 1].pos;
    const dist = Math.hypot(
      b[tipIdx] - a[tipIdx],
      b[tipIdx + 1] - a[tipIdx + 1],
      b[tipIdx + 2] - a[tipIdx + 2],
    );
    if (dist > 0.025) distinctCount++;
  }
  assert.ok(
    distinctCount > (tail.physics.ribbons.length - 1) * 0.85,
    `Expected separated neighbor ribbon tips, got ${distinctCount}/${tail.physics.ribbons.length - 1}`,
  );

  // Check first spine nodes stay clear of kite body sphere/capsule
  for (let i = 2; i < Math.min(12, tail.physics.spineNodeCount); i++) {
    const idx = i * 3;
    const distToCenter = Math.hypot(
      tail.physics.spinePos[idx] - center.x,
      tail.physics.spinePos[idx + 1] - center.y,
      tail.physics.spinePos[idx + 2] - center.z,
    );
    assert.ok(distToCenter > 0.52, `Spine node ${i} penetrated kite center (${distToCenter.toFixed(2)}m)`);
  }

  disposeTail(tail);
});

test('Test 7 & 9: 5-minute simulated flight (18,000 ticks) stability, LOD scaling, and clean GPU disposal', () => {
  const tail = createTail({
    ...TAIL_DEFAULT_CONFIG,
    colorPalette: TAIL_COLOR_PALETTES.carnival,
    randomSeed: 707,
  });
  tail.physics.resetAt({ x: 0, y: 20, z: 0 }, { x: 0, y: -0.2, z: 1 });

  const dt = 1 / 60;
  const totalSteps = 18000; // 300 seconds = 5 minutes
  for (let i = 0; i < totalSteps; i++) {
    const t = i * dt;
    const x = Math.sin(t * 0.9) * 3.5;
    const y = 20 + Math.cos(t * 0.7) * 2.0;
    const z = Math.sin(t * 0.45) * 2.5;
    updateTail(
      tail,
      dt,
      makeKiteState(x, y, z, t, {
        kiteVelocity: { x: Math.cos(t * 0.9) * 3.15, y: -Math.sin(t * 0.7) * 1.4, z: 0 },
        isPulling: i % 240 < 40,
      }),
      {
        x: 1.2 + Math.sin(t * 0.4) * 1.1,
        y: 0.15 + Math.cos(t * 0.3) * 0.25,
        z: 7.5 + Math.sin(t * 0.6) * 2.2,
      },
      flatGround,
      null,
      { x: 0, y: 1.6, z: -12 },
    );
  }

  assertAllFinite(tail.physics.spinePos, '5minSpine');
  for (const rb of tail.physics.ribbons) {
    assertAllFinite(rb.pos, '5minRibbon');
  }

  // Verify LOD drawRange reduces cleanly at far distance while staying > 0
  updateTail(
    tail,
    dt,
    makeKiteState(0, 20, 0, 300.1),
    { x: 1, y: 0, z: 7.5 },
    flatGround,
    null,
    { x: 0, y: 1.6, z: -10 }, // near (< 20m)
  );
  const nearDrawCount = tail.renderer.ribbonGeo!.drawRange.count;

  updateTail(
    tail,
    dt,
    makeKiteState(0, 20, 0, 300.2),
    { x: 1, y: 0, z: 7.5 },
    flatGround,
    null,
    { x: 0, y: 1.6, z: -140 }, // far (> 92m)
  );
  const farDrawCount = tail.renderer.ribbonGeo!.drawRange.count;

  assert.ok(nearDrawCount > 0 && farDrawCount > 0, 'Both near and far LOD must render active ribbons');
  assert.ok(
    farDrawCount < nearDrawCount,
    `Far LOD drawCount (${farDrawCount}) must be lower than near LOD (${nearDrawCount})`,
  );

  disposeTail(tail);
  assert.equal(tail.renderer.cordLineGeo, null);
  assert.equal(tail.renderer.ribbonGeo, null);
});

test('Test 8: Player + multiple bots run simultaneously with independent seeds and isolated state', () => {
  const playerTail = createTail({ totalLengthMeters: 10, randomSeed: 1001 });
  const botTails = [
    createTail({ totalLengthMeters: 6, randomSeed: 2002 }),
    createTail({ totalLengthMeters: 8, randomSeed: 3003 }),
    createTail({ totalLengthMeters: 12, randomSeed: 4004 }),
  ];

  playerTail.physics.resetAt({ x: 0, y: 14, z: 0 }, { x: 0, y: -0.2, z: 1 });
  botTails.forEach((bt, idx) => {
    bt.physics.resetAt({ x: (idx + 1) * 15, y: 16 + idx * 2, z: -5 }, { x: 0, y: -0.2, z: 1 });
  });

  const dt = 1 / 60;
  for (let i = 0; i < 90; i++) {
    const t = i * dt;
    updateTail(playerTail, dt, makeKiteState(0, 14, 0, t), { x: 1, y: 0.1, z: 8 }, flatGround);
    botTails.forEach((bt, idx) => {
      updateTail(
        bt,
        dt,
        makeKiteState((idx + 1) * 15, 16 + idx * 2, -5, t),
        { x: 1, y: 0.1, z: 8 },
        flatGround,
      );
    });
  }

  assertAllFinite(playerTail.physics.spinePos, 'playerMulti');
  botTails.forEach((bt, idx) => {
    assertAllFinite(bt.physics.spinePos, `botMulti${idx}`);
    assert.ok(
      Math.abs(bt.physics.spinePos[0] - (idx + 1) * 15) < 0.01,
      `Bot ${idx} anchor must remain isolated`,
    );
  });

  // Verify independent seeded ribbon lengths between two instances of identical length
  const twinA = createTail({ totalLengthMeters: 10, randomSeed: 111 });
  const twinB = createTail({ totalLengthMeters: 10, randomSeed: 999 });
  let diffLengths = 0;
  for (let r = 0; r < Math.min(twinA.physics.ribbons.length, twinB.physics.ribbons.length); r++) {
    if (Math.abs(twinA.physics.ribbons[r].length - twinB.physics.ribbons[r].length) > 1e-4) {
      diffLengths++;
    }
  }
  assert.ok(diffLengths > 10, 'Different randomSeeds must produce distinct ribbon variations');

  disposeTail(playerTail);
  botTails.forEach(disposeTail);
  disposeTail(twinA);
  disposeTail(twinB);
});
