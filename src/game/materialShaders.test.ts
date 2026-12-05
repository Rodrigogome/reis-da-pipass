import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  naturalizeArchitecturalColor,
  naturalizeFabricColor,
} from './materialShaders';
import {
  createCurvedPalmFrondGeo,
  createLeafClusterGeo,
  createOrganicTreeTrunkGeo,
  createSculptedRockGeo,
  evaluateRockDisplacement,
} from './organicMeshes';

test('naturalizeArchitecturalColor desaturates vivid tones and keeps valid hex', () => {
  const neonBlue = '#00aaff';
  const muted = naturalizeArchitecturalColor(neonBlue, 3, 0.65);
  assert.match(muted, /^#[0-9a-f]{6}$/i);

  const origColor = new THREE.Color(neonBlue);
  const nextColor = new THREE.Color(muted);
  const origHsl = { h: 0, s: 0, l: 0 };
  const nextHsl = { h: 0, s: 0, l: 0 };
  origColor.getHSL(origHsl);
  nextColor.getHSL(nextHsl);

  assert.ok(nextHsl.s < origHsl.s, 'saturation must decrease for vivid hex');
  assert.ok(nextHsl.s <= 0.6, 'saturation remains bounded after 8-bit hex quantization');
  assert.ok(nextHsl.l >= 0.15 && nextHsl.l <= 0.85, 'lightness stays balanced');

  const seedA = naturalizeArchitecturalColor('#d4633b', 1);
  const seedB = naturalizeArchitecturalColor('#d4633b', 9);
  assert.notEqual(seedA, seedB, 'different seeds produce subtle tonal variation');
});

test('naturalizeFabricColor softens clothing saturation safely', () => {
  const brightShirt = naturalizeFabricColor(0xff00aa, 0.72);
  assert.match(brightShirt, /^#[0-9a-f]{6}$/i);

  const c = new THREE.Color(brightShirt);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  assert.ok(hsl.s <= 0.62 + 1e-4);
  assert.ok(hsl.l >= 0.13 && hsl.l <= 0.83);
});

test('createLeafClusterGeo builds multi-card non-spherical canopy geometry', () => {
  const geo = createLeafClusterGeo(2.0);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  assert.ok(pos && pos.count >= 28, 'expected >= 7 quads (28+ vertices)');
  assert.equal(norm.count, pos.count);
  assert.equal(uv.count, pos.count);

  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)));
    assert.ok(Number.isFinite(pos.getY(i)));
    assert.ok(Number.isFinite(pos.getZ(i)));
    const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(nLen > 0.9 && nLen < 1.1, 'normals must be unit length');
  }
  geo.dispose();
});

test('createCurvedPalmFrondGeo builds arching V-folded palm frond anchored at origin', () => {
  const geo = createCurvedPalmFrondGeo(2.4, 0.85);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  assert.ok(pos && pos.count === 8 * 3);

  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    minZ = Math.min(minZ, pos.getZ(i));
    maxZ = Math.max(maxZ, pos.getZ(i));
    minY = Math.min(minY, pos.getY(i));
  }
  assert.ok(Math.abs(minZ) < 1e-4, 'frond petiole starts at z = 0');
  assert.ok(maxZ > 2.0, 'frond extends outward along +Z');
  assert.ok(minY < 0, 'frond arches naturally downward toward tip');
  assert.equal(uv.getY(0), 0, 'petiole base maps to v = 0');
  geo.dispose();
});

test('createOrganicTreeTrunkGeo combines root flare, trunk, and forked branches', () => {
  const geo = createOrganicTreeTrunkGeo();
  const pos = geo.getAttribute('position');
  assert.ok(pos && pos.count > 60);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minY = Math.min(minY, pos.getY(i));
    maxY = Math.max(maxY, pos.getY(i));
  }
  assert.ok(minY >= -0.35 && minY <= 0.05);
  assert.ok(maxY >= 3.2, 'branches extend up into crown');
  geo.dispose();
});

test('evaluateRockDisplacement and createSculptedRockGeo stay watertight and bounded', () => {
  const dA = evaluateRockDisplacement(1, 0, 0, 5);
  const dB = evaluateRockDisplacement(-0.5, 0.7, 0.5, 5);
  assert.ok(dA > 0.55 && dA < 1.55);
  assert.ok(dB > 0.55 && dB < 1.55);

  const rock = createSculptedRockGeo(1.5, 19);
  const pos = rock.getAttribute('position');
  const norm = rock.getAttribute('normal');
  assert.ok(pos && pos.count > 50);
  assert.equal(norm.count, pos.count);
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));
    assert.ok(r > 0.7 && r < 2.5);
  }
  rock.dispose();
});
