import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashPasscode,
  signAdminToken,
  verifyAdminToken,
  verifyPasscode,
} from './adminAuth.ts';
import type { TerrainModSpec } from './types.ts';
import {
  buildCollidersFromWorldMap,
  buildDefaultWorldMap,
  FAVELA_STAIRS,
  favelaEastDirtTrailX,
  favelaRoadCenterX,
  favelaWestDirtTrailX,
  setActiveWorldMap,
  terrainHeightAt,
  WOODEN_LADDERS,
} from './worldLayout.ts';
import {
  cloneWorldMapDocument,
  evaluateTerrainModsAt,
  isPointInsideRoadSegment,
  validateWorldMapDocument,
} from './worldMapData.ts';

test('evaluateTerrainModsAt supports mountain, hill, raise, lower, and flatten', () => {
  const mods: TerrainModSpec[] = [
    {
      id: 'm1',
      kind: 'hill',
      x: 100,
      z: 100,
      radius: 40,
      heightDelta: 12,
      falloff: 'smooth',
    },
    {
      id: 'm2',
      kind: 'raise',
      x: -100,
      z: -100,
      radius: 20,
      heightDelta: 6,
      falloff: 'smooth',
    },
    {
      id: 'm3',
      kind: 'lower',
      x: -100,
      z: 100,
      radius: 20,
      heightDelta: 4,
      falloff: 'smooth',
    },
    {
      id: 'm4',
      kind: 'flatten',
      x: 200,
      z: 0,
      radius: 20,
      heightDelta: 1,
      targetY: 5,
      falloff: 'smooth',
    },
  ];

  assert.ok(evaluateTerrainModsAt(100, 100, 0, mods) > 11.5);
  assert.equal(evaluateTerrainModsAt(100, 100, 0, mods) > evaluateTerrainModsAt(120, 100, 0, mods), true);
  assert.ok(evaluateTerrainModsAt(-100, -100, 2, mods) > 7.5);
  assert.ok(evaluateTerrainModsAt(-100, 100, 10, mods) < 6.5);
  assert.ok(Math.abs(evaluateTerrainModsAt(200, 0, 14, mods) - 5) < 0.25);
});

test('reconstructed open world builds complete Pedra Grande Favela hillside community', () => {
  setActiveWorldMap(null);
  const doc = buildDefaultWorldMap();

  assert.ok(doc.houses.length >= 250, `Expected >=250 houses, got ${doc.houses.length}`);
  assert.ok(doc.trees.length >= 250, `Expected >=250 trees, got ${doc.trees.length}`);
  assert.ok(doc.poles.length >= 45, `Expected >=45 poles, got ${doc.poles.length}`);
  assert.ok(doc.dirtRoads.length >= 4, 'Expected built-in dirt roads & alleys');
  assert.ok(doc.walls.length >= 2, 'Expected built-in retaining masonry walls');
  assert.ok(doc.props.length >= 25, 'Expected built-in props, goals, and boulders');

  // Verify Favela hillside houses are properly grounded off roads
  const favelaHouses = doc.houses.filter((h) => h.region === 'favela');
  assert.ok(favelaHouses.length >= 250, `Expected >=250 favela houses, got ${favelaHouses.length}`);
  assert.ok(
    favelaHouses.some((h) => h.id === 'favela-laje-0' || h.isWalkableLaje),
    'Expected walkable laje houses in Favela',
  );
  assert.equal(FAVELA_STAIRS.length, 0, 'Concrete Favela escadarias must be removed');
  assert.ok(WOODEN_LADDERS.length >= 12, `Expected >= 12 wooden ladders, got ${WOODEN_LADDERS.length}`);

  const variants = new Set(doc.houses.map((h) => h.styleVariant).filter(Boolean));
  for (const expected of [
    'puxadinho',
    'favela_mista',
    'favela_sobrado',
    'favela',
  ] as const) {
    assert.ok(variants.has(expected), `Expected varied house styleVariant '${expected}' in map`);
  }

  for (const fh of favelaHouses) {
    const centerGround = terrainHeightAt(fh.x, fh.z);
    assert.ok(
      fh.baseY <= centerGround + 0.5 && centerGround - fh.baseY <= 5.5,
      `Favela house ${fh.id} baseY (${fh.baseY}) misaligned with terrain (${centerGround})`,
    );
    const rot90 = Math.abs(Math.sin(fh.rotationY)) > 0.7;
    const halfX = (rot90 ? fh.depth : fh.width) / 2;
    if (fh.z < 50 && fh.z > -210) {
      const roadClear = Math.abs(fh.x - favelaRoadCenterX(fh.z)) - halfX;
      assert.ok(
        roadClear >= 1.5,
        `Favela house ${fh.id} overlaps main Favela street (clearance ${roadClear.toFixed(2)}m)`,
      );
      const westClear = Math.abs(fh.x - favelaWestDirtTrailX(fh.z)) - halfX;
      const eastClear = Math.abs(fh.x - favelaEastDirtTrailX(fh.z)) - halfX;
      assert.ok(
        westClear >= 0.8 && eastClear >= 0.8,
        `Favela house ${fh.id} overlaps dirt trail (W:${westClear.toFixed(2)}, E:${eastClear.toFixed(2)})`,
      );
    }
  }

  // Verify wall with gate creates two split box colliders leaving walkable gate gap
  const gatedWall = doc.walls.find((w) => w.hasGate);
  assert.ok(gatedWall, 'Expected at least one gated wall in default map');
  const baseEmpty = buildCollidersFromWorldMap({
    ...cloneWorldMapDocument(doc),
    houses: [],
    walls: [],
    props: [],
  });
  const withGatedWall = buildCollidersFromWorldMap({
    ...cloneWorldMapDocument(doc),
    houses: [],
    walls: [gatedWall],
    props: [],
  });
  assert.equal(withGatedWall.boxColliders.length, baseEmpty.boxColliders.length + 2);
});

test('validateWorldMapDocument validates valid docs and rejects malformed payloads', () => {
  const doc = buildDefaultWorldMap();
  const validated = validateWorldMapDocument(JSON.parse(JSON.stringify(doc)));
  assert.ok(validated);
  assert.equal(validated.houses.length, doc.houses.length);
  assert.deepEqual(validated.bots, []);
  assert.deepEqual(validated.xepeiros, []);

  const withNpcs = cloneWorldMapDocument(doc);
  withNpcs.bots = [
    {
      id: 'bot-test-1',
      name: 'Teste Bot',
      presetKey: 'bot_pipa_azul',
      x: 10,
      z: 75,
      baseY: 0.4,
      rotationY: 0.5,
      modelId: 'tradicional',
      kiteName: 'Pipa Clássica',
      shirtHex: '#2563eb',
      shortsHex: '#0f172a',
      skinHex: '#b47451',
      capHex: '#ef4444',
    },
  ];
  withNpcs.xepeiros = [
    {
      id: 'xp-test-1',
      name: 'Xepeiro Teste',
      presetKey: 'xepeiro_bike_azul',
      transport: 'bike',
      x: -8,
      z: 82,
      baseY: 0.4,
      rotationY: -0.3,
      shirtHex: '#eab308',
      shortsHex: '#1e293b',
      skinHex: '#a56746',
      capHex: '#16a34a',
      bikeColor: '#2563eb',
      bikeAccent: '#facc15',
    },
  ];
  const validatedNpcs = validateWorldMapDocument(JSON.parse(JSON.stringify(withNpcs)));
  assert.ok(validatedNpcs);
  assert.equal(validatedNpcs.bots?.length, 1);
  assert.equal(validatedNpcs.xepeiros?.length, 1);
  assert.equal(validatedNpcs.xepeiros?.[0].transport, 'bike');

  assert.equal(validateWorldMapDocument(null), null);
  assert.equal(validateWorldMapDocument({ version: 999 }), null);
  assert.equal(validateWorldMapDocument({ version: 1 }), null);
});

test('terrainHeightAt responds to active world map terrainMods and restores on clear', () => {
  const doc = buildDefaultWorldMap();
  const baseY = terrainHeightAt(35, 35);
  doc.terrainMods.push({
    id: 'test-peak',
    kind: 'mountain',
    x: 35,
    z: 35,
    radius: 30,
    heightDelta: 25,
    falloff: 'ridge',
    seed: 7,
  });
  setActiveWorldMap(doc);
  const elevatedY = terrainHeightAt(35, 35);
  assert.ok(elevatedY > baseY + 12);
  setActiveWorldMap(null);
  assert.equal(Math.abs(terrainHeightAt(35, 35) - baseY) < 0.001, true);
});

test('isPointInsideRoadSegment checks rotated road bounds accurately', () => {
  const seg = {
    id: 'r1',
    kind: 'dirt' as const,
    x: 20,
    z: 30,
    width: 6,
    length: 40,
    rotationY: Math.PI / 2,
  };
  assert.equal(isPointInsideRoadSegment(35, 30, seg), true);
  assert.equal(isPointInsideRoadSegment(20, 42, seg), false);
});

test('adminAuth hashes passcodes and signs/verifies HMAC tokens securely', () => {
  const secret = 'test-secret-key-at-least-32-chars-long';
  const hash = hashPasscode('pipa-admin-2026');
  assert.equal(verifyPasscode('pipa-admin-2026', hash), true);
  assert.equal(verifyPasscode('wrong-pass', hash), false);

  const { token } = signAdminToken(secret, 60_000);
  const ok = verifyAdminToken(token, secret);
  assert.equal(ok.valid, true);
  assert.ok(ok.payload?.jti);

  const tampered = `${token.slice(0, -4)}abcd`;
  assert.equal(verifyAdminToken(tampered, secret).valid, false);
  assert.equal(verifyAdminToken(token, 'different-secret').valid, false);

  const expired = signAdminToken(secret, -1000);
  assert.equal(verifyAdminToken(expired.token, secret).valid, false);
});
