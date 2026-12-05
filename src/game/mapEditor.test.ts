import assert from 'node:assert/strict';
import test from 'node:test';
import {
  connectPolesWithWire,
  createBotFromPreset,
  createHouseFromPreset,
  createPoleFromPreset,
  createPropFromPreset,
  createRoadFromPreset,
  createTerrainModFromPreset,
  createTreeFromPreset,
  createWallFromPreset,
  createXepeiroFromPreset,
  deleteEntityFromMap,
  disconnectPolesWires,
  duplicateEntityInMap,
  EDITOR_CATALOG,
  EDITOR_CATEGORIES,
  pickEntityAtWorldPoint,
  UndoStack,
} from './mapEditor.ts';
import { buildDefaultWorldMap } from './worldLayout.ts';

test('EDITOR_CATEGORIES covers all 10 required editor categories including Bots and Xepeiros', () => {
  assert.equal(EDITOR_CATEGORIES.length, 10);
  const labels = EDITOR_CATEGORIES.map((c) => c.label);
  for (const required of [
    'Casas',
    'Árvores',
    'Ruas',
    'Estradas de terra',
    'Postes e fios',
    'Muros e calçadas',
    'Terrenos e montanhas',
    'Bots',
    'Xepeiros',
    'Outros objetos',
  ]) {
    assert.ok(labels.includes(required), `Missing category: ${required}`);
    const catId = EDITOR_CATEGORIES.find((c) => c.label === required)!.id;
    assert.ok(
      EDITOR_CATALOG.some((item) => item.category === catId),
      `Category ${required} has no catalog items`,
    );
  }
});

test('mapEditor supports create, duplicate, pick, delete, wire linking, and undo', () => {
  const doc = buildDefaultWorldMap();
  const undo = new UndoStack(10);
  undo.push(doc);

  // Add house, tree, poles, road, wall, prop, terrainMod
  const house = createHouseFromPreset('sobrado', 120, 120, 0, 0.5);
  const tree = createTreeFromPreset('ipe', 130, 120, 0, 0);
  const poleA = createPoleFromPreset('pole_simple', 140, 120, 0, 0);
  const poleB = createPoleFromPreset('pole_transformer', 160, 120, 0, 0);
  const road = createRoadFromPreset('dirt_30', 150, 140, 0, 0);
  const wall = createWallFromPreset('portao', 120, 132, 0, 0);
  const prop = createPropFromPreset('soccer_field', 180, 160, 0, 0);
  const mod = createTerrainModFromPreset('mountain', 220, 220, 0, 50, 35);

  doc.houses.push(house);
  doc.trees.push(tree);
  doc.poles.push(poleA, poleB);
  doc[road.bucket].push(road.spec);
  doc.walls.push(wall);
  doc.props.push(prop);
  doc.terrainMods.push(mod);

  // Wire connect & disconnect
  const conn1 = connectPolesWithWire(doc, poleA.id, poleB.id);
  assert.equal(conn1.added, true);
  const connDup = connectPolesWithWire(doc, poleA.id, poleB.id);
  assert.equal(connDup.added, false);

  // Pick entities
  const pickedHouse = pickEntityAtWorldPoint(doc, 120, 120);
  assert.deepEqual(pickedHouse, { kind: 'house', id: house.id });
  const pickedPole = pickEntityAtWorldPoint(doc, 140.4, 120.2);
  assert.deepEqual(pickedPole, { kind: 'pole', id: poleA.id });

  // Duplicate house
  const dupHouse = duplicateEntityInMap(doc, { kind: 'house', id: house.id }, 6, 0);
  assert.ok(dupHouse);
  assert.notEqual(dupHouse.id, house.id);

  // Delete poleA -> also removes attached wire
  const wireCountBefore = doc.wireLinks.length;
  assert.equal(deleteEntityFromMap(doc, { kind: 'pole', id: poleA.id }), true);
  assert.equal(doc.wireLinks.length, wireCountBefore - 1);

  // Disconnect remaining wire helper
  connectPolesWithWire(doc, poleB.id, doc.poles[0].id);
  assert.ok(disconnectPolesWires(doc, poleB.id) >= 1);

  // Undo restores snapshot cleanly
  const restored = undo.pop();
  assert.ok(restored);
  assert.equal(restored.houses.some((h) => h.id === house.id), false);
});

test('mapEditor handles independent Bots and Xepeiros creation, picking, duplication, and deletion', () => {
  const doc = buildDefaultWorldMap();
  assert.equal((doc.bots ?? []).length, 0, 'Default map must start with zero auto-spawned bots');
  assert.equal((doc.xepeiros ?? []).length, 0, 'Default map must start with zero auto-spawned xepeiros');

  const bot = createBotFromPreset('bot_raia_verde', 12, 82, 0, 0.7);
  const xp = createXepeiroFromPreset('xepeiro_bike_azul', -14, 78, 0, -0.4);
  doc.bots = [bot];
  doc.xepeiros = [xp];

  assert.deepEqual(pickEntityAtWorldPoint(doc, 12.2, 82.1), { kind: 'bot', id: bot.id });
  assert.deepEqual(pickEntityAtWorldPoint(doc, -13.8, 78.2), { kind: 'xepeiro', id: xp.id });

  const dupBot = duplicateEntityInMap(doc, { kind: 'bot', id: bot.id }, 4, 2);
  assert.ok(dupBot);
  assert.equal(dupBot.kind, 'bot');
  assert.equal(doc.bots.length, 2);

  const dupXp = duplicateEntityInMap(doc, { kind: 'xepeiro', id: xp.id }, 4, 2);
  assert.ok(dupXp);
  assert.equal(dupXp.kind, 'xepeiro');
  assert.equal(doc.xepeiros.length, 2);

  assert.equal(deleteEntityFromMap(doc, { kind: 'bot', id: bot.id }), true);
  assert.equal(doc.bots.length, 1);
  assert.equal(deleteEntityFromMap(doc, { kind: 'xepeiro', id: xp.id }), true);
  assert.equal(doc.xepeiros.length, 1);
});
