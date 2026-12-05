import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultCustomizationForModel,
  isFrameEditableModel,
} from './kiteCustomization';
import {
  addRabiolaMeter,
  buyKiteFromShop,
  createInitialInventoryState,
  equipGearItem,
  equipKite,
  getEffectiveRabiolaMeters,
  getEquippedKite,
  getNextRabiolaMeters,
  KITE_CATALOG,
  kiteHasRabiola,
  unequipKite,
  updateOwnedKiteCustomization,
} from './kiteInventory';
import { KiteRabiola } from './kiteRabiola';

test('initial inventory starts with ONLY 1 Peixinho Azul and NO equipped kite', () => {
  const inv = createInitialInventoryState();
  assert.equal(inv.coins, 150);
  assert.equal(inv.kites.length, 1);
  assert.equal(inv.kites[0].modelId, 'peixinho');
  assert.equal(inv.equippedKiteInstanceId, null);
  assert.equal(getEquippedKite(inv), null);
});

test('shop sells Raia Verde, Peixinho Azul, Flechinha, and Tradicional into inventory', () => {
  let inv = createInitialInventoryState();

  const buyRaia = buyKiteFromShop(inv, 'raia', 'raia-owned-1');
  assert.equal(buyRaia.error, null);
  assert.ok(buyRaia.boughtItem);
  inv = buyRaia.state;
  assert.equal(inv.coins, 150 - KITE_CATALOG.raia.price);

  const buyFlechinha = buyKiteFromShop(inv, 'flechinha', 'flechinha-owned-1');
  assert.equal(buyFlechinha.error, null);
  assert.ok(buyFlechinha.boughtItem);
  inv = buyFlechinha.state;
  assert.equal(inv.kites.length, 3);

  const equipRes = equipKite(inv, 'raia-owned-1');
  assert.equal(getEquippedKite(equipRes)?.modelId, 'raia');
  assert.equal(kiteHasRabiola('raia'), false);

  const stowedRes = unequipKite(equipRes);
  assert.equal(getEquippedKite(stowedRes), null);
});

test('rabiola +1m upgrade increases length by exact 1m for Peixinho/Flechinha and blocks Raia', () => {
  let inv = createInitialInventoryState();
  const peixinho = inv.kites[0];
  assert.equal(getEffectiveRabiolaMeters(peixinho), 5);
  assert.equal(getNextRabiolaMeters(peixinho), 6);

  const up1 = addRabiolaMeter(inv, peixinho.instanceId);
  assert.equal(up1.added, true);
  assert.equal(up1.newTotalMeters, 6);
  inv = up1.state;
  assert.equal(getEffectiveRabiolaMeters(inv.kites[0]), 6);
  assert.equal(getNextRabiolaMeters(inv.kites[0]), 7);

  // Buying Raia: has no rabiola and upgrade is blocked
  const raiaRes = buyKiteFromShop(inv, 'raia', 'raia-1');
  inv = raiaRes.state;
  const raiaItem = inv.kites.find((k) => k.instanceId === 'raia-1')!;
  assert.equal(getEffectiveRabiolaMeters(raiaItem), 0);
  assert.equal(getNextRabiolaMeters(raiaItem), null);

  const raiaUp = addRabiolaMeter(inv, 'raia-1');
  assert.equal(raiaUp.added, false);
  assert.equal(raiaUp.newTotalMeters, 0);
});

test('KiteRabiola updates 3D spine length & ribbon count proportionally with setTotalLengthMeters', () => {
  const rab = new KiteRabiola({ totalLengthMeters: 5 });
  const initialMeters = rab.getTotalLengthMeters();
  const initialRibbons = rab.ribbonCount;
  assert.ok(Math.abs(initialMeters - 5) < 0.05);

  rab.setTotalLengthMeters(6);
  assert.ok(Math.abs(rab.getTotalLengthMeters() - 6) < 0.05);
  assert.ok(rab.ribbonCount > initialRibbons);

  rab.setTotalLengthMeters(10);
  assert.ok(Math.abs(rab.getTotalLengthMeters() - 10) < 0.05);
  rab.dispose();
});

test('new models lock stick structure while allowing visual silk customization; tradicional allows both', () => {
  assert.equal(isFrameEditableModel('peixinho'), false);
  assert.equal(isFrameEditableModel('raia'), false);
  assert.equal(isFrameEditableModel('flechinha'), false);
  assert.equal(isFrameEditableModel('tradicional'), true);

  let inv = createInitialInventoryState();
  const originalFrame = JSON.stringify(inv.kites[0].customization.frame);

  // Attempt to alter frame + visual color on Peixinho
  const editedPeixinho = createDefaultCustomizationForModel('peixinho');
  editedPeixinho.useClassicSilk = false;
  editedPeixinho.silkBaseColor = '#ec4899';
  editedPeixinho.frame.bicoSizeCm = 99;
  editedPeixinho.frame.upper.lengthCm = 62;

  inv = updateOwnedKiteCustomization(inv, inv.kites[0].instanceId, editedPeixinho);
  assert.equal(inv.kites[0].customization.silkBaseColor, '#ec4899');
  assert.equal(inv.kites[0].customization.useClassicSilk, false);
  assert.equal(JSON.stringify(inv.kites[0].customization.frame), originalFrame);

  // Tradicional keeps edited frame
  const tradBuy = buyKiteFromShop(inv, 'tradicional', 'trad-1');
  inv = tradBuy.state;
  const editedTrad = createDefaultCustomizationForModel('tradicional');
  editedTrad.frame.bicoSizeCm = 14;
  inv = updateOwnedKiteCustomization(inv, 'trad-1', editedTrad);
  assert.equal(inv.kites.find((k) => k.instanceId === 'trad-1')!.customization.frame.bicoSizeCm, 14);
});

test('equipGearItem switches carretilha or linha safely', () => {
  const inv = createInitialInventoryState();
  const updated = equipGearItem(inv, 'linha-pura-55');
  assert.equal(updated.equippedLinhaId, 'linha-pura-55');
  assert.equal(updated.equippedCarretilhaId, 'carretilha-vermelha');
});
