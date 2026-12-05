import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cloneCustomization,
  computeFrameLayout,
  createDefaultCustomization,
  createSilkShape,
  pushHistoryState,
  redoHistoryState,
  undoHistoryState,
  type UndoRedoHistory,
} from './kiteCustomization';
import { buildBrazilianKite, KITE_PROPORTIONS } from './kiteModel';
import {
  getShopColliders,
  isInsideKiteShop,
  isNearShopCounter,
  KITE_SHOP_BOUNDS,
} from './kiteShopWorld';
import { buildNeighborhoodData, getZoneName, surfaceHeightAt } from './worldLayout';
import { stepPlayer } from './physics';

test('computeFrameLayout reproduces 60:40:38 Brazilian proportions at defaults', () => {
  const cfg = createDefaultCustomization();
  const layout = computeFrameLayout(cfg.frame);

  assert.ok(Math.abs(layout.spineLength - KITE_PROPORTIONS.spineLength) < 1e-6);
  assert.ok(Math.abs(layout.upperWidth - KITE_PROPORTIONS.upperWidth) < 1e-6);
  assert.ok(Math.abs(layout.lowerWidth - KITE_PROPORTIONS.lowerWidth) < 1e-6);
  assert.ok(Math.abs(layout.yTop - KITE_PROPORTIONS.yTop) < 1e-6);
  assert.ok(Math.abs(layout.yUpper - KITE_PROPORTIONS.yUpper) < 1e-6);
  assert.ok(Math.abs(layout.yLower - KITE_PROPORTIONS.yLower) < 1e-6);
  assert.ok(Math.abs(layout.yBot - KITE_PROPORTIONS.yBot) < 1e-6);
});

test('stick length, curvature, thickness, offset, and bico changes alter real 3D geometry', () => {
  const cfg = createDefaultCustomization();
  cfg.frame.spine.lengthCm = 72;
  cfg.frame.upper.lengthCm = 52;
  cfg.frame.upper.curvature = 0.06;
  cfg.frame.lower.offsetY = -0.04;
  cfg.frame.lower.offsetX = 0.025;
  cfg.frame.bicoSizeCm = 22;

  const base = buildBrazilianKite({ scale: 1.5, frameOnly: true });
  const mod = buildBrazilianKite({ scale: 1.5, customization: cfg, frameOnly: true });

  assert.equal(base.silkMesh.visible, false);
  assert.equal(mod.silkMesh.visible, false);
  assert.equal(mod.stickMeshes.length, 3);
  assert.ok(mod.anchors.topTip.y > base.anchors.topTip.y);
  assert.ok(mod.anchors.upperRight.x > base.anchors.upperRight.x);
  assert.ok(mod.anchors.upperRight.z < base.anchors.upperRight.z);
  assert.ok(mod.anchors.lowerCenter.x > 0);
  assert.ok(mod.anchors.lowerCenter.y < base.anchors.lowerCenter.y);

  // White silk preview preserves modified stick anchors and shows silk
  const whitePreview = buildBrazilianKite({
    scale: 1.5,
    customization: cfg,
    frameOnly: false,
    whiteSilkPreview: true,
  });
  assert.equal(whitePreview.silkMesh.visible, true);
  assert.ok(Math.abs(whitePreview.anchors.upperRight.x - mod.anchors.upperRight.x) < 1e-6);

  base.dispose();
  mod.dispose();
  whitePreview.dispose();
});

test('undo/redo history stack reverts and restores customization steps accurately', () => {
  const base = createDefaultCustomization();
  let hist: UndoRedoHistory<typeof base> = { past: [], present: base, future: [] };

  const step1 = cloneCustomization(hist.present);
  step1.useClassicSilk = false;
  step1.silkBaseColor = '#22c55e';
  hist = pushHistoryState(hist, step1);

  const step2 = cloneCustomization(hist.present);
  const star = createSilkShape('star', '#facc15');
  step2.shapes.push(star);
  hist = pushHistoryState(hist, step2);

  assert.equal(hist.present.shapes.length, 1);
  hist = undoHistoryState(hist);
  assert.equal(hist.present.shapes.length, 0);
  assert.equal(hist.present.silkBaseColor, '#22c55e');

  hist = redoHistoryState(hist);
  assert.equal(hist.present.shapes.length, 1);
  assert.equal(hist.present.shapes[0].kind, 'star');
});

test('kite shop doorway is walkable, grounded, and counter proximity triggers interaction', () => {
  const world = buildNeighborhoodData();
  assert.equal(
    world.boxColliders.some((b) => b.id === 'col-house-w3-shop'),
    false,
    'Solid exterior shop box must be replaced by walkable interior colliders',
  );
  assert.ok(getShopColliders().length >= 8);

  // Player starts right outside the doorway facing West (+PI/2) and walks straight inside
  const doorMidZ = (KITE_SHOP_BOUNDS.doorMinZ + KITE_SHOP_BOUNDS.doorMaxZ) * 0.5;
  const startX = KITE_SHOP_BOUNDS.maxX + 2.5;
  const player = {
    x: startX,
    y: surfaceHeightAt(startX, doorMidZ),
    z: doorMidZ,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI / 2, // Facing -X (West into the open shop)
    pitch: 0,
    isGrounded: true,
    coyoteTimer: 0.1,
    jumpBufferTimer: 0,
    walkDistance: 0,
    isSprinting: false,
  };

  assert.equal(isNearShopCounter(player), false);

  for (let i = 0; i < 45; i++) {
    stepPlayer(
      player,
      { forward: 1, strafe: 0, sprint: false, jumpPressed: false, jumpHeld: false },
      0.025,
      world.boxColliders,
      world.cylinderColliders,
    );
  }

  assert.equal(isInsideKiteShop(player.x, player.z), true, `Expected inside shop, got x=${player.x}`);
  assert.equal(getZoneName(player.x, player.z), 'Loja de Pipas do Seu Zé');
  assert.ok(Math.abs(player.y - KITE_SHOP_BOUNDS.floorY) < 0.01);
  assert.equal(isNearShopCounter(player), true, 'Expected near counter inside shop');
});
