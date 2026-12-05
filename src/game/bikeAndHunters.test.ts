import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIKE_CATALOG,
  getBikeShopList,
  getBikeSpec,
  isValidBikeId,
} from './bikeCatalog';
import {
  createInitialBikeRideState,
  stepFirstPersonBike,
} from './bikePhysics';
import {
  BIKE_SHOP_BOUNDS,
  BIKE_SHOP_COUNTER,
  getBikeShopColliders,
  isInsideBikeShop,
  isNearBikeShopCounter,
} from './bikeShopWorld';
import {
  BOT_LINE_LIMIT_MAX,
  BOT_LINE_LIMIT_MIN,
  createInitialBotSims,
  rollBotMaxLineLength,
  stepBotSim,
} from './kiteBots';
import {
  BAIRRO_PATROL_WAYPOINTS,
  classifyMapRegion,
  createInitialHunterSimulationState,
  FAVELA_PATROL_WAYPOINTS,
  getHunterCountsSnapshot,
  HUNTER_MAX_PER_REGION,
  rollRandomHunterCount,
  stepHunterSimulation,
  type CutKiteHunterCandidate,
} from './kiteHunters';
import {
  buyBikeFromShop,
  createInitialInventoryState,
  equipBike,
  getEquippedBikeSpec,
} from './kiteInventory';
import { KITE_PHYSICS_CONSTANTS } from './kitePhysics';
import {
  buildNeighborhoodData,
  getZoneName,
  surfaceHeightAt,
} from './worldLayout';

test('Bike catalog and inventory purchase/equip flow', () => {
  const bikes = getBikeShopList();
  assert.equal(bikes.length, 4);
  assert.equal(isValidBikeId('bmx-bairro'), true);
  assert.equal(isValidBikeId('invalid-id'), false);
  assert.equal(getBikeSpec('mtb-morro').name, BIKE_CATALOG['mtb-morro'].name);

  let inv = createInitialInventoryState();
  assert.equal(inv.coins, 150);
  assert.equal(inv.ownedBikes.length, 0);
  assert.equal(getEquippedBikeSpec(inv), null);

  // Buying an expensive bike fails cleanly without mutating coins
  const tooExpensive = buyBikeFromShop(inv, 'speed-10');
  assert.equal(tooExpensive.boughtBikeId, null);
  assert.ok(tooExpensive.error);
  assert.equal(tooExpensive.state.coins, 150);

  // Buying the BMX succeeds, deducts 120 coins, and equips it
  const bought = buyBikeFromShop(inv, 'bmx-bairro');
  assert.equal(bought.error, null);
  assert.equal(bought.boughtBikeId, 'bmx-bairro');
  inv = bought.state;
  assert.equal(inv.coins, 30);
  assert.deepEqual(inv.ownedBikes, ['bmx-bairro']);
  assert.equal(inv.equippedBikeId, 'bmx-bairro');
  assert.equal(getEquippedBikeSpec(inv)?.id, 'bmx-bairro');

  // Cannot equip unowned bike
  const unownedAttempt = equipBike(inv, 'barra-forte');
  assert.equal(unownedAttempt.equippedBikeId, 'bmx-bairro');
});

test('Bike shop interior, counter detection, zone name, and zero procedural house overlap', () => {
  const shopCenterX = (BIKE_SHOP_BOUNDS.minX + BIKE_SHOP_BOUNDS.maxX) * 0.5;
  const shopCenterZ = (BIKE_SHOP_BOUNDS.minZ + BIKE_SHOP_BOUNDS.maxZ) * 0.5;
  assert.equal(isInsideBikeShop(shopCenterX, shopCenterZ, BIKE_SHOP_BOUNDS.floorY), true);
  assert.equal(isInsideBikeShop(shopCenterX, BIKE_SHOP_BOUNDS.minZ - 3.0, BIKE_SHOP_BOUNDS.baseY), false);
  assert.equal(surfaceHeightAt(shopCenterX, shopCenterZ), BIKE_SHOP_BOUNDS.floorY);
  assert.equal(getZoneName(shopCenterX, shopCenterZ), 'Bicicletaria do Morro');

  assert.equal(
    isNearBikeShopCounter({
      x: BIKE_SHOP_COUNTER.x,
      y: BIKE_SHOP_BOUNDS.floorY,
      z: BIKE_SHOP_COUNTER.z - 1.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      isGrounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      isSprinting: false,
      walkDistance: 0,
    }),
    true,
  );
  assert.equal(
    isNearBikeShopCounter({
      x: 2.0,
      y: 2.0,
      z: 82.0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      isGrounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      isSprinting: false,
      walkDistance: 0,
    }),
    false,
  );

  // Check doorway gap in front wall (-Z) allows walking straight inside
  const doorMidX = (BIKE_SHOP_BOUNDS.doorMinX + BIKE_SHOP_BOUNDS.doorMaxX) * 0.5;
  const colliders = getBikeShopColliders();
  const doorwayBlocked = colliders.some(
    (c) =>
      c.minX < doorMidX &&
      c.maxX > doorMidX &&
      c.minZ <= BIKE_SHOP_BOUNDS.minZ + 0.5 &&
      c.maxZ >= BIKE_SHOP_BOUNDS.minZ - 0.2,
  );
  assert.equal(doorwayBlocked, false);

  // Procedural Bairro houses must never intersect the Bike Shop footprint
  const world = buildNeighborhoodData();
  const overlappingHouses = world.houses.filter(
    (h) =>
      h.x + h.width * 0.5 > BIKE_SHOP_BOUNDS.minX - 1.0 &&
      h.x - h.width * 0.5 < BIKE_SHOP_BOUNDS.maxX + 1.0 &&
      h.z + h.depth * 0.5 > BIKE_SHOP_BOUNDS.minZ - 2.0 &&
      h.z - h.depth * 0.5 < BIKE_SHOP_BOUNDS.maxZ + 1.0,
  );
  assert.equal(overlappingHouses.length, 0);
});

test('First-person bicycle physics: throttle, braking, left/right steering, and climbing Favela hill', () => {
  const ride = createInitialBikeRideState();
  ride.isRiding = true;
  const spec = BIKE_CATALOG['mtb-morro'];

  let x = 0;
  let y = surfaceHeightAt(0, 10);
  let z = 10;
  let yaw = 0;

  // Accelerate forward (-Z) for 1.5s
  for (let i = 0; i < 45; i++) {
    const res = stepFirstPersonBike(ride, {
      x,
      y,
      z,
      yaw,
      dt: 1 / 30,
      input: { throttle: 1, steerInput: 0, sprint: false },
      spec,
      surfaceHeightAt,
      boxColliders: [],
      cylinderColliders: [],
    });
    x = res.x;
    y = res.y;
    z = res.z;
    yaw = res.yaw;
  }
  assert.ok(z < 3, `Expected forward -Z motion on bike, got z=${z}`);
  assert.ok(ride.speedMps > 5, `Expected bike speed > 5 m/s, got ${ride.speedMps}`);
  assert.ok(ride.pedalPhase > 0, 'Pedal phase should advance');

  // Steer left (+1 steerInput -> yaw increases, handlebar steerAngle > 0)
  const yawBeforeTurn = yaw;
  for (let i = 0; i < 15; i++) {
    const res = stepFirstPersonBike(ride, {
      x,
      y,
      z,
      yaw,
      dt: 1 / 30,
      input: { throttle: 1, steerInput: 1, sprint: false },
      spec,
      surfaceHeightAt,
      boxColliders: [],
      cylinderColliders: [],
    });
    x = res.x;
    y = res.y;
    z = res.z;
    yaw = res.yaw;
  }
  assert.ok(yaw > yawBeforeTurn + 0.3, 'Left steer should increase yaw');
  assert.ok(ride.steerAngle > 0.2, 'Handlebar steerAngle should rotate left');

  // Braking slows bike sharply
  const speedBeforeBrake = ride.speedMps;
  for (let i = 0; i < 12; i++) {
    const res = stepFirstPersonBike(ride, {
      x,
      y,
      z,
      yaw,
      dt: 1 / 30,
      input: { throttle: -1, steerInput: 0, sprint: false },
      spec,
      surfaceHeightAt,
      boxColliders: [],
      cylinderColliders: [],
    });
    x = res.x;
    y = res.y;
    z = res.z;
    yaw = res.yaw;
  }
  assert.ok(ride.speedMps < speedBeforeBrake - 3.5, 'Braking should strongly decelerate bike');

  // Uphill climb along Estrada da Subida into Favela (z=-120 to z=-220)
  ride.speedMps = 0;
  let climbX = 0;
  let climbZ = -115;
  let climbY = surfaceHeightAt(climbX, climbZ);
  for (let i = 0; i < 360; i++) {
    const res = stepFirstPersonBike(ride, {
      x: climbX,
      y: climbY,
      z: climbZ,
      yaw: 0,
      dt: 1 / 30,
      input: { throttle: 1, steerInput: 0, sprint: true },
      spec,
      surfaceHeightAt,
      boxColliders: [],
      cylinderColliders: [],
    });
    climbX = res.x;
    climbY = res.y;
    climbZ = res.z;
  }
  assert.ok(climbZ < -180, `Bike should climb uphill road toward Favela, reached z=${climbZ}`);
  assert.ok(climbY > 10, `Bike elevation should rise on Favela hill, reached y=${climbY}`);
});

test('Bot line limits vary randomly between 300m and 500m while player has 1000m limit, and bots fly kites high & far', () => {
  assert.equal(KITE_PHYSICS_CONSTANTS.maxLineLength, 1000);
  assert.equal(BOT_LINE_LIMIT_MIN, 300);
  assert.equal(BOT_LINE_LIMIT_MAX, 500);

  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  assert.equal(rollBotMaxLineLength(() => 0), 300);
  assert.equal(rollBotMaxLineLength(() => 0.999999), 500);

  const sims = createInitialBotSims(rng);
  const limits = sims.map((s) => s.maxLineLength);
  let totalLen = 0;
  for (const sim of sims) {
    assert.ok(
      sim.maxLineLength >= 300 && sim.maxLineLength <= 500,
      `Bot maxLineLength out of [300,500]: ${sim.maxLineLength}`,
    );
    assert.equal(sim.kite.maxLineLength, sim.maxLineLength);
    totalLen += sim.kite.lineLength;
    const heightAboveBot = sim.kite.y - sim.player.y;
    const horizDist = Math.hypot(sim.kite.x - sim.player.x, sim.kite.z - sim.player.z);
    assert.ok(
      sim.kite.lineLength >= 80,
      `Bot ${sim.name} lineLength should be >= 80m, got ${sim.kite.lineLength}`,
    );
    assert.ok(
      heightAboveBot >= 45,
      `Bot ${sim.name} kite should fly high (>= 45m above bot), got ${heightAboveBot}`,
    );
    assert.ok(
      heightAboveBot / Math.max(1, horizDist) >= 0.55,
      `Bot ${sim.name} elevation ratio too low: ${heightAboveBot / Math.max(1, horizDist)}`,
    );
  }
  const avgLen = totalLen / sims.length;
  assert.ok(avgLen >= 180, `Expected high average bot line length >= 180m, got ${avgLen}`);

  const uniqueLimits = new Set(limits);
  assert.ok(uniqueLimits.size > 4, 'Bots should receive varied randomized line limits');

  // Verify bot relaunch re-rolls & preserves maxLineLength in [300, 500] and aims high/far
  const firstBot = sims[0];
  firstBot.kite.mode = 'lost';
  firstBot.cutCooldown = 0.01;
  stepBotSim(firstBot, 100, 0.05, false, (x, z) => surfaceHeightAt(x, z), [], rng);
  assert.equal(firstBot.kite.mode, 'flying');
  assert.ok(firstBot.maxLineLength >= 300 && firstBot.maxLineLength <= 500);
  assert.equal(firstBot.kite.maxLineLength, firstBot.maxLineLength);
  assert.ok(firstBot.desiredLineLength >= 140);
});

test('Kite hunters: random counts (1..10 per region), foot + bike mix, Bairro & Favela, natural reel-in before collect', () => {
  assert.equal(HUNTER_MAX_PER_REGION, 10);
  assert.equal(rollRandomHunterCount(() => 0), 1);
  assert.equal(rollRandomHunterCount(() => 0.999999), 10);
  assert.equal(classifyMapRegion(20), 'bairro');
  assert.equal(classifyMapRegion(-250), 'favela');
  assert.ok(BAIRRO_PATROL_WAYPOINTS.length >= 10);
  assert.ok(FAVELA_PATROL_WAYPOINTS.length >= 8);

  // Test max cap = 10 even with rng near 1.0
  const maxState = createInitialHunterSimulationState(() => 0.999);
  const maxCounts = getHunterCountsSnapshot(maxState);
  assert.equal(maxCounts.bairroActive, 10);
  assert.equal(maxCounts.favelaActive, 10);

  const activeBairroTransports = new Set(
    maxState.hunters.filter((h) => h.active && h.region === 'bairro').map((h) => h.transport),
  );
  const activeFavelaTransports = new Set(
    maxState.hunters.filter((h) => h.active && h.region === 'favela').map((h) => h.transport),
  );
  assert.deepEqual(activeBairroTransports, new Set(['foot', 'bike']));
  assert.deepEqual(activeFavelaTransports, new Set(['foot', 'bike']));

  // Test independent random counts and strict cap across periodic rerolls
  let seed = 4242;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const state = createInitialHunterSimulationState(rng);
  for (let i = 0; i < 60; i++) {
    state.bairro.rerollTimer = 0.01;
    state.favela.rerollTimer = 0.01;
    stepHunterSimulation(state, [], 0.04, { rng });
    const snap = getHunterCountsSnapshot(state);
    assert.ok(snap.bairroActive >= 1 && snap.bairroActive <= 10);
    assert.ok(snap.favelaActive >= 1 && snap.favelaActive <= 10);
  }

  // Test cut-kite chasing & natural gradual line recovery (must NOT collect instantaneously)
  const testState = createInitialHunterSimulationState(() => 0.95);
  const bairroFootHunter = testState.hunters.find(
    (h) => h.active && h.region === 'bairro' && h.transport === 'foot',
  )!;
  const favelaBikeHunter = testState.hunters.find(
    (h) => h.active && h.region === 'favela' && h.transport === 'bike',
  )!;

  const cutBairro: CutKiteHunterCandidate = {
    cutId: 'cut-bairro-1',
    x: bairroFootHunter.x + 8,
    y: surfaceHeightAt(bairroFootHunter.x + 8, bairroFootHunter.z),
    z: bairroFootHunter.z,
    hasLanded: true,
    trailingLineMeters: 18,
    hooked: false,
    collected: false,
  };
  const cutFavela: CutKiteHunterCandidate = {
    cutId: 'cut-favela-1',
    x: favelaBikeHunter.x,
    y: surfaceHeightAt(favelaBikeHunter.x, favelaBikeHunter.z - 10),
    z: favelaBikeHunter.z - 10,
    hasLanded: true,
    trailingLineMeters: 22,
    hooked: false,
    collected: false,
  };

  const collected = new Set<string>();
  const candidates = [cutBairro, cutFavela];
  let sawRecoveryBeforeCollect = false;

  // Step 0.5s first — hunters should be chasing, NOT yet collected!
  for (let i = 0; i < 15; i++) {
    stepHunterSimulation(testState, candidates, 1 / 30, {
      rng,
      onCutKiteCollected: (id) => {
        collected.add(id);
        const c = candidates.find((k) => k.cutId === id);
        if (c) c.collected = true;
      },
    });
  }
  assert.equal(collected.size, 0, 'Hunters must chase and reel in line gradually, never instant-collect');

  // Continue stepping up to ~8 seconds; hunters reach kites, enter 'recovering', then collect
  for (let i = 0; i < 240; i++) {
    stepHunterSimulation(testState, candidates, 1 / 30, {
      rng,
      onCutKiteCollected: (id) => {
        collected.add(id);
        const c = candidates.find((k) => k.cutId === id);
        if (c) c.collected = true;
      },
    });
    if (testState.hunters.some((h) => h.state === 'recovering')) {
      sawRecoveryBeforeCollect = true;
    }
  }
  assert.equal(sawRecoveryBeforeCollect, true, 'Hunter must enter recovering/reeling phase');
  assert.equal(collected.has('cut-bairro-1'), true, 'Bairro hunter should collect cut kite');
  assert.equal(collected.has('cut-favela-1'), true, 'Favela hunter should collect cut kite');

  // Verify cyclist hunter bots always translate strictly along local forward (-Z: [-sin(yaw), -cos(yaw)])
  const bikeCheckState = createInitialHunterSimulationState(() => 0.95);
  const cyclist = bikeCheckState.hunters.find((h) => h.active && h.transport === 'bike')!;
  for (let i = 0; i < 40; i++) {
    const px = cyclist.x;
    const pz = cyclist.z;
    stepHunterSimulation(bikeCheckState, [], 1 / 30, { rng });
    const dx = cyclist.x - px;
    const dz = cyclist.z - pz;
    const stepLen = Math.hypot(dx, dz);
    if (stepLen > 0.01) {
      const fwdX = -Math.sin(cyclist.yaw);
      const fwdZ = -Math.cos(cyclist.yaw);
      const dot = (dx / stepLen) * fwdX + (dz / stepLen) * fwdZ;
      assert.ok(dot > 0.98, `Cyclist hunter must move forward along local -Z, got dot=${dot}`);
    }
  }
});
