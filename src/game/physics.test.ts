import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLookDelta,
  createInitialPlayerState,
  getCompassInfo,
  JUMP_VELOCITY,
  PLAYER_RADIUS,
  stepPlayer,
} from './physics';
import {
  buildNeighborhoodData,
  favelaRoadCenterX,
  getZoneName,
  SPAWN_POINT,
  surfaceHeightAt,
  terrainHeightAt,
  WALKABLE_LAJES,
  WOODEN_LADDERS,
  WORLD_BOUNDS,
} from './worldLayout';
import { BIKE_SHOP_BOUNDS } from './bikeShopWorld';
import { FAVELA_SHOP_BOUNDS, isNearShopCounter, KITE_SHOP_BOUNDS } from './kiteShopWorld';

const EMPTY_INPUT = {
  forward: 0,
  strafe: 0,
  sprint: false,
  jumpPressed: false,
  jumpHeld: false,
};

test('spawn point is clear of colliders and grounded cleanly', () => {
  const world = buildNeighborhoodData();
  const player = createInitialPlayerState();

  assert.equal(player.x, SPAWN_POINT.x);
  assert.equal(player.z, SPAWN_POINT.z);
  assert.equal(player.isGrounded, true);
  assert.ok(player.y >= 1.9 && player.y <= 2.2);

  // Stepping with zero input must not move player into a collider
  for (let i = 0; i < 30; i++) {
    stepPlayer(player, EMPTY_INPUT, 0.016, world.boxColliders, world.cylinderColliders);
  }
  assert.ok(Math.abs(player.x - SPAWN_POINT.x) < 0.01);
  assert.ok(Math.abs(player.z - SPAWN_POINT.z) < 0.01);
});

test('terrain and surface heights distinguish Largo da Entrada, Avenida da Comunidade, Praça do Mirante, Campinho do Alto, and Pedra Grande', () => {
  const largoY = surfaceHeightAt(2, 80); // Largo da Entrada
  const avLowY = surfaceHeightAt(favelaRoadCenterX(-20), -20);
  const miranteY = surfaceHeightAt(-1.5, -74);
  const altoY = surfaceHeightAt(22, -168);
  const favelaTopY = terrainHeightAt(0, -210);
  const mountainPeakY = terrainHeightAt(0, -335);

  assert.ok(Math.abs(largoY - 2.14) < 0.01);
  assert.ok(avLowY > 5.0 && avLowY < 20.0);
  assert.ok(Math.abs(miranteY - 20.14) < 0.01);
  assert.equal(altoY, 48.0);
  assert.ok(favelaTopY > altoY + 12);
  assert.ok(mountainPeakY > 130, `Expected Pedra Grande peak > 130m, got ${mountainPeakY}`);
});

test('player walks forward in camera direction and jumps/lands cleanly', () => {
  const world = buildNeighborhoodData();
  const player = createInitialPlayerState();
  player.yaw = 0; // Looking straight North (-Z)
  const startZ = player.z;

  // Walk forward for 0.5s
  for (let i = 0; i < 30; i++) {
    stepPlayer(
      player,
      { ...EMPTY_INPUT, forward: 1 },
      1 / 60,
      world.boxColliders,
      world.cylinderColliders,
    );
  }
  assert.ok(player.z < startZ - 1.5, 'Expected player to advance along -Z');
  assert.ok(player.walkDistance > 1.5);

  // Jump
  const jumpRes = stepPlayer(
    player,
    { ...EMPTY_INPUT, jumpPressed: true, jumpHeld: true },
    1 / 60,
    world.boxColliders,
    world.cylinderColliders,
  );
  assert.equal(jumpRes.justJumped, true);
  assert.equal(player.isGrounded, false);
  assert.ok(player.vy > JUMP_VELOCITY * 0.8);

  // Simulate until landing
  let landed = false;
  for (let i = 0; i < 120; i++) {
    const res = stepPlayer(
      player,
      { ...EMPTY_INPUT, jumpHeld: true },
      1 / 60,
      world.boxColliders,
      world.cylinderColliders,
    );
    if (res.justLanded) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(player.isGrounded, true);
});

test('box and cylinder colliders prevent penetration and allow wall sliding', () => {
  const world = buildNeighborhoodData();
  const player = createInitialPlayerState();
  const houseCol = world.boxColliders.find((b) => b.id === 'col-favela-laje-0');
  assert.ok(houseCol);
  const startZ = (houseCol.minZ + houseCol.maxZ) * 0.5;
  player.x = houseCol.maxX + 0.6;
  player.z = startZ;
  player.y = surfaceHeightAt(player.x, player.z);
  player.yaw = Math.PI / 2; // Facing West (-X)

  // Walk West + slightly North into the wall for 1 second
  for (let i = 0; i < 60; i++) {
    stepPlayer(
      player,
      { ...EMPTY_INPUT, forward: 1, strafe: 0.5 },
      1 / 60,
      world.boxColliders,
      world.cylinderColliders,
    );
  }

  assert.ok(
    player.x >= houseCol.maxX + PLAYER_RADIUS - 0.01,
    `Player penetrated house wall: x=${player.x}, minAllowed=${houseCol.maxX + PLAYER_RADIUS}`,
  );
  assert.ok(player.z < startZ - 0.5, 'Player should slide along the wall on Z');

  // Test world bounds clamping
  player.x = WORLD_BOUNDS.maxX + 10;
  stepPlayer(player, EMPTY_INPUT, 1 / 60, world.boxColliders, world.cylinderColliders);
  assert.ok(player.x <= WORLD_BOUNDS.maxX - PLAYER_RADIUS + 0.001);
});

test('look delta wraps yaw 360 degrees and clamps vertical pitch', () => {
  const player = createInitialPlayerState();
  player.yaw = 0;
  player.pitch = 0;

  // Full 360 rotation
  applyLookDelta(player, 4000, 0, 1);
  assert.ok(player.yaw >= 0 && player.yaw < Math.PI * 2);

  // Extreme upward pitch clamps safely below 90 degrees
  applyLookDelta(player, 0, -5000, 1);
  assert.ok(player.pitch <= Math.PI * 0.46 + 0.001);

  // Extreme downward pitch clamps safely above -90 degrees
  applyLookDelta(player, 0, 10000, 1);
  assert.ok(player.pitch >= -Math.PI * 0.46 - 0.001);

  const north = getCompassInfo(0);
  assert.equal(north.label, 'N');
});

test('zone detection identifies Largo da Entrada, Avenida da Comunidade, Mirante, Campinho, shops, walkable lajes, and Pedra Grande', () => {
  assert.equal(getZoneName(2, 82), 'Largo da Entrada · Comunidade');
  assert.equal(getZoneName(favelaRoadCenterX(-40), -40), 'Avenida da Comunidade');
  assert.equal(getZoneName(-1.5, -74), 'Praça do Mirante · Favela');
  assert.equal(getZoneName(22, -168), 'Campinho do Alto · Favela');
  assert.equal(getZoneName(-21.5, 68, KITE_SHOP_BOUNDS.floorY), 'Loja de Pipas do Seu Zé');
  assert.equal(getZoneName(23.0, 68.0, BIKE_SHOP_BOUNDS.floorY), 'Bicicletaria do Morro');
  assert.equal(getZoneName(-19, -75, FAVELA_SHOP_BOUNDS.floorY), 'Loja Pipas da Laje');
  assert.equal(getZoneName(0, -320), 'Paredão da Pedra Grande');
});

test('Favela shop counter prompt works and leaning wooden ladders climb up and down walkable lajes smoothly', () => {
  const world = buildNeighborhoodData();
  assert.ok(world.houses.length >= 250, `Expected >= 250 favela houses, got ${world.houses.length}`);
  assert.ok(WOODEN_LADDERS.length >= 12, `Expected >= 12 wooden ladders, got ${WOODEN_LADDERS.length}`);

  // Mirante Favela shop proximity
  assert.equal(
    isNearShopCounter({ x: -19.2, y: FAVELA_SHOP_BOUNDS.floorY, z: -75.0 }),
    true,
  );
  assert.equal(isNearShopCounter({ x: 2.0, y: 20.0, z: -74.0 }), false);

  // Player climbs wooden construction ladder onto walkable laje rooftop and climbs back down
  const ladder0 = WOODEN_LADDERS[0];
  assert.ok(ladder0);
  const laje0 = WALKABLE_LAJES.find((l) => l.houseId === ladder0.houseId);
  assert.ok(laje0);

  const climber = createInitialPlayerState();
  climber.x = ladder0.footX - ladder0.dirX * 0.25;
  climber.z = ladder0.footZ - ladder0.dirZ * 0.25;
  climber.y = surfaceHeightAt(climber.x, climber.z);
  climber.yaw = Math.atan2(-ladder0.dirX, -ladder0.dirZ); // Face directly into the ladder

  for (let i = 0; i < 180; i++) {
    stepPlayer(
      climber,
      { ...EMPTY_INPUT, forward: 1, sprint: true },
      1 / 60,
      world.boxColliders,
      world.cylinderColliders,
    );
  }

  assert.ok(
    climber.x >= laje0.minX && climber.x <= laje0.maxX && climber.z >= laje0.minZ && climber.z <= laje0.maxZ,
    `Climber should step onto walkable laje rooftop (${laje0.minX}..${laje0.maxX}, ${laje0.minZ}..${laje0.maxZ}), got (${climber.x}, ${climber.z})`,
  );
  assert.ok(
    Math.abs(climber.y - laje0.floorY) < 0.25,
    `Climber height ${climber.y} should match laje floorY ${laje0.floorY}`,
  );
  assert.equal(getZoneName(climber.x, climber.z, climber.y), 'Laje da Comunidade');

  // Climb back down by holding backward ('S') from the ladder top edge
  for (let i = 0; i < 180; i++) {
    stepPlayer(
      climber,
      { ...EMPTY_INPUT, forward: -1, sprint: true },
      1 / 60,
      world.boxColliders,
      world.cylinderColliders,
    );
  }
  assert.ok(
    climber.y <= ladder0.bottomY + 0.55,
    `Climber should descend ladder back to ground (${ladder0.bottomY}), got y=${climber.y}`,
  );
});
