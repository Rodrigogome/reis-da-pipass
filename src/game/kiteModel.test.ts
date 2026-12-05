import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrazilianKite,
  buildSilkGeometry,
  createKiteFramePoints,
  evaluateKiteSilkColor,
  KITE_PROPORTIONS,
  VARIANT_KITE_SPECS,
  variantHalfWidthAtY,
} from './kiteModel';
import { createDefaultCustomizationForModel } from './kiteCustomization';

test('kite proportions reproduce 60 : 40 : 38 Brazilian reference frame', () => {
  assert.equal(KITE_PROPORTIONS.spineLength, 0.60);
  assert.equal(KITE_PROPORTIONS.upperWidth, 0.40);
  assert.equal(KITE_PROPORTIONS.lowerWidth, 0.38);
  assert.ok(KITE_PROPORTIONS.upperWidth > KITE_PROPORTIONS.lowerWidth);
  assert.ok(KITE_PROPORTIONS.yTop > KITE_PROPORTIONS.yUpper);
  assert.ok(KITE_PROPORTIONS.yUpper > KITE_PROPORTIONS.yLower);
  assert.ok(KITE_PROPORTIONS.yLower > KITE_PROPORTIONS.yBot);
});

test('silk geometry starts at yUpper and leaves top triangle bico completely uncovered', () => {
  const scale = 2.0;
  const silkGeo = buildSilkGeometry(scale);
  const pos = silkGeo.attributes.position;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const expectedMaxY = KITE_PROPORTIONS.yUpper * scale;
  const expectedMinY = KITE_PROPORTIONS.yBot * scale;
  const topTipY = KITE_PROPORTIONS.yTop * scale;

  assert.ok(Math.abs(maxY - expectedMaxY) < 1e-5, `Expected silk maxY=${expectedMaxY}, got ${maxY}`);
  assert.ok(Math.abs(minY - expectedMinY) < 1e-5, `Expected silk minY=${expectedMinY}, got ${minY}`);
  assert.ok(maxY < topTipY - 0.25, 'Top bico triangle must stay completely uncovered');
  silkGeo.dispose();
});

test('silk color pattern matches geometric reference regions', () => {
  // Top band (tTop = 0.10): wings yellow, oval left red, oval right purple
  assert.equal(evaluateKiteSilkColor(-0.16, 0.10), 'yellow');
  assert.equal(evaluateKiteSilkColor(0.16, 0.10), 'yellow');
  assert.equal(evaluateKiteSilkColor(-0.02, 0.10), 'red');
  assert.equal(evaluateKiteSilkColor(0.02, 0.10), 'purple');

  // Middle band (tTop = 0.28): wings purple, oval left yellow, oval right red
  assert.equal(evaluateKiteSilkColor(-0.16, 0.28), 'purple');
  assert.equal(evaluateKiteSilkColor(0.16, 0.28), 'purple');
  assert.equal(evaluateKiteSilkColor(-0.02, 0.28), 'yellow');
  assert.equal(evaluateKiteSilkColor(0.02, 0.28), 'red');

  // Bottom triangle (tTop = 0.65): wings red, oval left purple, oval right yellow
  assert.equal(evaluateKiteSilkColor(-0.12, 0.65), 'red');
  assert.equal(evaluateKiteSilkColor(0.12, 0.65), 'red');
  assert.equal(evaluateKiteSilkColor(-0.02, 0.65), 'purple');
  assert.equal(evaluateKiteSilkColor(0.02, 0.65), 'yellow');
});

test('buildBrazilianKite creates 3 bamboo sticks, silk mesh, and future attachment anchors', () => {
  const kite = buildBrazilianKite({ scale: 2.0 });
  assert.equal(kite.stickMeshes.length, 3);
  assert.equal(kite.stickMeshes[0].name, 'stick_spine_vertical');
  assert.equal(kite.stickMeshes[1].name, 'stick_upper_horizontal');
  assert.equal(kite.stickMeshes[2].name, 'stick_lower_horizontal');
  assert.equal(kite.silkMesh.name, 'kite_silk_surface');

  const anchors = createKiteFramePoints(2.0);
  assert.ok(kite.anchors.topTip.equals(anchors.topTip));
  assert.ok(kite.anchors.bridleTop.y > kite.anchors.bridleBottom.y);
  assert.ok(kite.anchors.tailAnchor.equals(anchors.bottomTip));

  kite.dispose();
});

test('Raia, Peixinho, and Flechinha have distinct 3D silhouettes and Raia is slightly larger than Peixinho', () => {
  const raia = VARIANT_KITE_SPECS.raia;
  const peixinho = VARIANT_KITE_SPECS.peixinho;
  const flechinha = VARIANT_KITE_SPECS.flechinha;

  assert.ok(raia.halfW > peixinho.halfW, 'Raia must be wider than Peixinho');
  assert.ok(raia.yTop > peixinho.yTop, 'Raia must be taller than Peixinho');
  assert.equal(raia.hasRabiola, false);
  assert.equal(peixinho.hasRabiola, true);
  assert.equal(flechinha.hasRabiola, true);

  // Flechinha is narrower and has a sharper arrow lower taper than Raia
  assert.ok(flechinha.halfW < raia.halfW);
  assert.ok(flechinha.lowerTaperPow > raia.lowerTaperPow);
  assert.ok(variantHalfWidthAtY('flechinha', -0.14) < variantHalfWidthAtY('raia', -0.14));
});

test('Raia, Peixinho, and Flechinha place sticks strictly on the back (-Z) behind opaque paper', () => {
  const scale = 2.2;
  for (const modelId of ['raia', 'peixinho', 'flechinha'] as const) {
    const cfg = createDefaultCustomizationForModel(modelId);
    const kite = buildBrazilianKite({ scale, customization: cfg });

    assert.equal(kite.stickMeshes.length, 2, `${modelId} must have spine + arch bow sticks`);
    assert.equal(kite.stickMeshes[0].name, 'stick_spine_vertical');
    assert.equal(kite.stickMeshes[1].name, 'stick_arch_bow');

    const silkMat = kite.silkMesh.material as { transparent: boolean; opacity: number };
    assert.equal(silkMat.transparent, false, `${modelId} silk paper must be opaque`);
    assert.equal(silkMat.opacity, 1.0);

    const spec = VARIANT_KITE_SPECS[modelId];
    for (const stick of kite.stickMeshes) {
      const pos = stick.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const yNorm = vy / scale;
        const hw = Math.max(0.005, variantHalfWidthAtY(modelId, yNorm));
        const s = Math.min(1, Math.abs(vx / scale) / hw);
        const vFrac = Math.max(0, Math.min(1, (yNorm - spec.yBot) / (spec.yTop - spec.yBot)));
        const zPaperAtVertex = -spec.bowDepth * Math.sin(vFrac * Math.PI) * s * s * scale;
        assert.ok(
          vz < zPaperAtVertex - 0.0005,
          `${modelId} stick ${stick.name} vertex z=${vz} must stay strictly behind paper z=${zPaperAtVertex}`,
        );
      }
    }

    kite.dispose();
  }
});
