import * as THREE from 'three';
import type { PowerWireSpan } from './kiteLine';
import { createDefaultCustomizationForModel, type KiteModelId } from './kiteCustomization';
import { buildBrazilianKite } from './kiteModel';
import type { PoleSpec } from './types';
import { surfaceHeightAt } from './worldLayout';

export type WireDecorationKind =
  | 'whole_kite'
  | 'kite_with_rabiola'
  | 'torn_kite'
  | 'loose_rabiola'
  | 'bamboo_frame_scraps';

export interface WireDecorationPlacement {
  id: string;
  kind: WireDecorationKind;
  host: 'wire' | 'pole';
  spanIndex: number;
  t: number; // 0..1 along wire span
  poleIndex: number;
  anchor: { x: number; y: number; z: number };
  tangent: { x: number; y: number; z: number };
  modelId: KiteModelId;
  silkHex: string;
  accentHex: string;
  scale: number;
  tiltAngle: number;
  rabiolaMeters: number;
  seed: number;
}

const DECOR_SILK_COLORS = [
  '#dc2626',
  '#facc15',
  '#0284c7',
  '#16a34a',
  '#f97316',
  '#7c3aed',
  '#ec4899',
  '#e2e8f0',
  '#0f766e',
];

const DECOR_RIBBON_COLORS = [0x15181e, 0x1e293b, 0xdc2626, 0xfacc15, 0xf8fafc, 0x0284c7];

function hashUInt(n: number): number {
  let x = (n + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function pseudoRand(seed: number): number {
  return (hashUInt(seed) % 100000) / 100000;
}

export function evaluateWireSpanPointAndTangent(
  span: PowerWireSpan,
  t: number,
): {
  point: { x: number; y: number; z: number };
  tangent: { x: number; y: number; z: number };
} {
  const u = Math.max(0.05, Math.min(0.95, t));
  const omt = 1 - u;
  const x = omt * omt * span.ax + 2 * omt * u * span.mx + u * u * span.bx;
  const y = omt * omt * span.ay + 2 * omt * u * span.my + u * u * span.by;
  const z = omt * omt * span.az + 2 * omt * u * span.mz + u * u * span.bz;

  const tx = 2 * omt * (span.mx - span.ax) + 2 * u * (span.bx - span.mx);
  const ty = 2 * omt * (span.my - span.ay) + 2 * u * (span.by - span.my);
  const tz = 2 * omt * (span.mz - span.az) + 2 * u * (span.bz - span.mz);
  const len = Math.hypot(tx, ty, tz) || 1;
  return {
    point: { x, y, z },
    tangent: { x: tx / len, y: ty / len, z: tz / len },
  };
}

/**
 * Computes deterministic, naturally spaced placements across power wire spans and utility poles
 * covering all 5 Brazilian street decoration archetypes without duplicates or floating pieces.
 */
export function generateWireDecorationPlacements(
  powerWireSpans: readonly PowerWireSpan[],
  poles: readonly PoleSpec[],
): WireDecorationPlacement[] {
  const placements: WireDecorationPlacement[] = [];
  const usedWireCells = new Set<string>();

  const kindsOrder: readonly WireDecorationKind[] = [
    'kite_with_rabiola',
    'loose_rabiola',
    'torn_kite',
    'whole_kite',
    'bamboo_frame_scraps',
  ];
  const models: readonly KiteModelId[] = ['tradicional', 'peixinho', 'flechinha', 'raia'];

  // 1. Wire span placements: pick well-spaced spans across the entire neighborhood & Favela
  //    (plus guaranteed visible placements near the spawn avenue & plaza).
  if (powerWireSpans.length > 0) {
    // Score spans so spawn/Bairro streets get crisp authentic density without clumping
    const chosenIndices: number[] = [];
    const stride = Math.max(2, Math.floor(powerWireSpans.length / 26));
    for (let i = 0; i < powerWireSpans.length && chosenIndices.length < 28; i += stride) {
      const s = powerWireSpans[i];
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay, s.bz - s.az);
      if (len < 6) continue;
      chosenIndices.push(i);
    }
    // Ensure early spawn-area wire spans (first 14 spans) have a couple natural pieces too
    for (let i = 1; i < Math.min(powerWireSpans.length, 14) && chosenIndices.length < 32; i += 4) {
      if (!chosenIndices.includes(i)) {
        const s = powerWireSpans[i];
        const len = Math.hypot(s.bx - s.ax, s.by - s.ay, s.bz - s.az);
        if (len >= 6) chosenIndices.push(i);
      }
    }

    for (let k = 0; k < chosenIndices.length; k++) {
      const spanIndex = chosenIndices[k];
      const span = powerWireSpans[spanIndex];
      const seed = hashUInt(spanIndex * 73 + k * 19 + 11);
      const t = 0.22 + pseudoRand(seed + 1) * 0.56;
      const { point, tangent } = evaluateWireSpanPointAndTangent(span, t);

      // Deduplicate by 4m spatial grid cell so twin parallel spans don't stack overlapping kites
      const cellKey = `${Math.round(point.x / 4)},${Math.round(point.y / 3)},${Math.round(point.z / 4)}`;
      if (usedWireCells.has(cellKey)) continue;
      usedWireCells.add(cellKey);

      const kind = kindsOrder[placements.length % kindsOrder.length];
      let modelId = models[seed % models.length];
      if (kind === 'kite_with_rabiola' && modelId === 'raia') {
        modelId = 'tradicional';
      }
      const silkHex = DECOR_SILK_COLORS[seed % DECOR_SILK_COLORS.length];
      const accentHex = DECOR_SILK_COLORS[(seed + 3) % DECOR_SILK_COLORS.length];

      placements.push({
        id: `wire-decor-${spanIndex}-${placements.length}`,
        kind,
        host: 'wire',
        spanIndex,
        t,
        poleIndex: -1,
        anchor: point,
        tangent,
        modelId,
        silkHex,
        accentHex,
        scale: 1.55 + pseudoRand(seed + 5) * 0.55,
        tiltAngle: (pseudoRand(seed + 9) - 0.5) * 1.4,
        rabiolaMeters:
          kind === 'kite_with_rabiola'
            ? 3.2 + pseudoRand(seed + 13) * 3.0
            : kind === 'loose_rabiola'
            ? 3.8 + pseudoRand(seed + 17) * 3.2
            : 0,
        seed,
      });
    }
  }

  // 2. Utility pole crossarm / insulator placements (bamboo frames & hanging torn/snagged kites on poles)
  if (poles.length > 0) {
    const poleKinds: readonly WireDecorationKind[] = [
      'bamboo_frame_scraps',
      'torn_kite',
      'kite_with_rabiola',
      'loose_rabiola',
    ];
    const poleStride = Math.max(4, Math.floor(poles.length / 8));
    for (let pIdx = 1; pIdx < poles.length && placements.length < 38; pIdx += poleStride) {
      const pole = poles[pIdx];
      const seed = hashUInt(pIdx * 131 + 97);
      const baseY = pole.baseY ?? surfaceHeightAt(pole.x, pole.z);
      const armSide = (pIdx % 2 === 0 ? 1 : -1) * (0.48 + pseudoRand(seed + 2) * 0.32);
      const cosY = Math.cos(pole.rotationY);
      const sinY = Math.sin(pole.rotationY);
      const anchor = {
        x: pole.x + armSide * cosY,
        y: baseY + 8.15,
        z: pole.z - armSide * sinY,
      };
      const kind = poleKinds[pIdx % poleKinds.length];
      const modelId: KiteModelId =
        kind === 'kite_with_rabiola' ? 'peixinho' : models[(seed + 1) % models.length];

      placements.push({
        id: `pole-decor-${pIdx}-${placements.length}`,
        kind,
        host: 'pole',
        spanIndex: -1,
        t: 0,
        poleIndex: pIdx,
        anchor,
        tangent: { x: cosY, y: 0, z: -sinY },
        modelId,
        silkHex: DECOR_SILK_COLORS[seed % DECOR_SILK_COLORS.length],
        accentHex: DECOR_SILK_COLORS[(seed + 4) % DECOR_SILK_COLORS.length],
        scale: 1.45 + pseudoRand(seed + 7) * 0.45,
        tiltAngle: (pseudoRand(seed + 11) - 0.5) * 1.1,
        rabiolaMeters: kind === 'kite_with_rabiola' || kind === 'loose_rabiola' ? 3.5 : 0,
        seed,
      });
    }
  }

  return placements;
}

function buildDrapedRabiolaMesh(
  startLocal: THREE.Vector3,
  lengthMeters: number,
  seed: number,
  splitBothSides: boolean,
  wireDirLocal: THREE.Vector3,
  disposables: Array<{ dispose: () => void }>,
  threadMat: THREE.Material,
  ribbonMatPrimary: THREE.Material,
  ribbonMatAccent: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  const buildBranch = (
    dirX: number,
    dirZ: number,
    branchLen: number,
    branchSeed: number,
    ribbonCount: number,
  ) => {
    const segs = 12;
    const pts: THREE.Vector3[] = [];
    const swaySign = branchSeed % 2 === 0 ? 1 : -1;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const sagX = dirX * u * branchLen * 0.24 + Math.sin(u * Math.PI * 1.8 + branchSeed) * 0.08 * swaySign;
      const sagY = -u * branchLen * 0.92 - Math.sin(u * Math.PI) * 0.14;
      const sagZ = dirZ * u * branchLen * 0.24 + Math.cos(u * Math.PI * 1.4 + branchSeed) * 0.07;
      pts.push(new THREE.Vector3(startLocal.x + sagX, startLocal.y + sagY, startLocal.z + sagZ));
    }

    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    disposables.push(lineGeo);
    const lineMesh = new THREE.Line(lineGeo, threadMat);
    g.add(lineMesh);

    // Individual curled thin paper fitinhas attached along the spine cord
    for (let r = 0; r < ribbonCount; r++) {
      const frac = 0.08 + (r / Math.max(1, ribbonCount - 1)) * 0.88;
      const f = frac * segs;
      const i0 = Math.min(segs - 1, Math.floor(f));
      const alpha = f - i0;
      const p0 = pts[i0];
      const p1 = pts[i0 + 1];
      const ax = p0.x + (p1.x - p0.x) * alpha;
      const ay = p0.y + (p1.y - p0.y) * alpha;
      const az = p0.z + (p1.z - p0.z) * alpha;

      const stripLen = 0.28 + ((r * 31 + branchSeed) % 7) * 0.025;
      const stripW = 0.015;
      const rGeo = new THREE.PlaneGeometry(stripW, stripLen, 1, 3);
      const posAttr = rGeo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < posAttr.count; v++) {
        const py = posAttr.getY(v);
        const dropFrac = 0.5 - py / stripLen; // 0 at top knot, 1 at bottom tip
        const px = posAttr.getX(v);
        const curlX = Math.sin(dropFrac * 4.2 + r * 1.3) * 0.022 * dropFrac;
        const curlZ = Math.cos(dropFrac * 3.7 + r * 2.1) * 0.024 * dropFrac;
        posAttr.setXYZ(v, px + curlX, -dropFrac * stripLen, curlZ);
      }
      rGeo.computeVertexNormals();
      disposables.push(rGeo);

      const mat = (r + branchSeed) % 5 === 0 ? ribbonMatAccent : ribbonMatPrimary;
      const strip = new THREE.Mesh(rGeo, mat);
      strip.position.set(ax, ay, az);
      strip.rotation.y = (r * 1.15 + branchSeed) % (Math.PI * 2);
      strip.rotation.z = ((r % 3) - 1) * 0.14;
      g.add(strip);
    }
  };

  if (splitBothSides) {
    // Draped over the wire with two uneven hanging ends + tiny wrap loop over wire
    const loopPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      loopPts.push(
        new THREE.Vector3(
          startLocal.x + wireDirLocal.x * (i / 8 - 0.5) * 0.18,
          startLocal.y + Math.sin(a) * 0.028,
          startLocal.z + Math.cos(a) * 0.028,
        ),
      );
    }
    const loopGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
    disposables.push(loopGeo);
    g.add(new THREE.Line(loopGeo, threadMat));

    buildBranch(0.45, 0.35, lengthMeters * 0.58, seed, 9);
    buildBranch(-0.42, -0.32, lengthMeters * 0.42, seed + 5, 7);
  } else {
    buildBranch(0.28, 0.24, lengthMeters, seed, 12);
  }

  return g;
}

function buildWeatheredBambooAndScraps(
  scale: number,
  silkHex: string,
  accentHex: string,
  isTornKite: boolean,
  seed: number,
  disposables: Array<{ dispose: () => void }>,
  bambooMat: THREE.Material,
  threadMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const halfH = 0.24 * scale;
  const halfW = 0.19 * scale;
  const stickR = 0.0065 * scale;

  // 1. Crossed curved bamboo frame (Spine + Bowed Upper Cross + Lower Cross)
  const addStick = (pts: THREE.Vector3[]) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 8, stickR, 5, false);
    disposables.push(geo);
    g.add(new THREE.Mesh(geo, bambooMat));
  };

  // Vertical spine
  addStick([
    new THREE.Vector3(0, halfH, 0),
    new THREE.Vector3(0, 0, 0.015 * scale),
    new THREE.Vector3(0, -halfH, 0),
  ]);
  // Upper bowed horizontal stick
  addStick([
    new THREE.Vector3(-halfW, halfH * 0.28, -0.025 * scale),
    new THREE.Vector3(0, halfH * 0.38, 0.018 * scale),
    new THREE.Vector3(halfW, halfH * 0.28, -0.025 * scale),
  ]);
  // Lower horizontal stick
  addStick([
    new THREE.Vector3(-halfW * 0.78, -halfH * 0.22, -0.015 * scale),
    new THREE.Vector3(0, -halfH * 0.18, 0.012 * scale),
    new THREE.Vector3(halfW * 0.78, -halfH * 0.22, -0.015 * scale),
  ]);

  // Perimeter tension cord (linha da armação)
  const rimPts = [
    new THREE.Vector3(0, halfH, 0),
    new THREE.Vector3(halfW, halfH * 0.28, -0.025 * scale),
    new THREE.Vector3(halfW * 0.78, -halfH * 0.22, -0.015 * scale),
    new THREE.Vector3(0, -halfH, 0),
    new THREE.Vector3(-halfW * 0.78, -halfH * 0.22, -0.015 * scale),
    new THREE.Vector3(-halfW, halfH * 0.28, -0.025 * scale),
    new THREE.Vector3(0, halfH, 0),
  ];
  const rimGeo = new THREE.BufferGeometry().setFromPoints(rimPts);
  disposables.push(rimGeo);
  g.add(new THREE.Line(rimGeo, threadMat));

  // 2. Torn / weathered silk patches (much larger jagged panels for `torn_kite`, small ragged scraps for `bamboo_frame_scraps`)
  const silkMatA = new THREE.MeshStandardMaterial({
    color: silkHex,
    roughness: 0.76,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const silkMatB = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  disposables.push(silkMatA, silkMatB);

  const buildPatch = (verts: number[], mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    disposables.push(geo);
    g.add(new THREE.Mesh(geo, mat));
  };

  if (isTornKite) {
    // Torn kite: keeps ~65% of the silk with missing jagged triangular tears & drooping ripped flap
    const mirror = seed % 2 === 0 ? 1 : -1;
    buildPatch(
      [
        0, halfH, 0.004,
        -halfW * mirror, halfH * 0.28, -0.02 * scale,
        0, halfH * 0.36, 0.02 * scale,

        0, halfH * 0.36, 0.02 * scale,
        -halfW * mirror, halfH * 0.28, -0.02 * scale,
        -halfW * 0.78 * mirror, -halfH * 0.22, -0.012 * scale,

        0, halfH * 0.36, 0.02 * scale,
        -halfW * 0.78 * mirror, -halfH * 0.22, -0.012 * scale,
        0, -halfH * 0.92, 0.005,

        // Ripped corner still clinging on opposite upper wing
        0, halfH, 0.004,
        0, halfH * 0.36, 0.02 * scale,
        halfW * 0.56 * mirror, halfH * 0.44, -0.01 * scale,
      ],
      silkMatA,
    );
    // Hanging torn flap
    buildPatch(
      [
        0, -halfH * 0.18, 0.015 * scale,
        halfW * 0.52 * mirror, -halfH * 0.12, -0.01 * scale,
        halfW * 0.28 * mirror, -halfH * 0.76, 0.06 * scale,
      ],
      silkMatB,
    );
  } else {
    // Bare bamboo frame with tattered silk scraps clinging to tips & spine
    buildPatch(
      [
        0, halfH, 0.005,
        -halfW * 0.36, halfH * 0.48, -0.008,
        0, halfH * 0.38, 0.018 * scale,
      ],
      silkMatA,
    );
    buildPatch(
      [
        halfW, halfH * 0.28, -0.02 * scale,
        halfW * 0.64, halfH * 0.22, -0.006,
        halfW * 0.88, -halfH * 0.08, 0.04 * scale,
      ],
      silkMatB,
    );
    buildPatch(
      [
        0, -halfH, 0.004,
        -halfW * 0.3, -halfH * 0.55, 0.025 * scale,
        0, -halfH * 0.46, 0.012 * scale,
      ],
      silkMatA,
    );
  }

  return g;
}

export function buildWireKiteDecorationsLayer(
  powerWireSpans: readonly PowerWireSpan[],
  poles: readonly PoleSpec[],
  options: { maxAnisotropy?: number; castShadows?: boolean } = {},
): {
  group: THREE.Group;
  placements: WireDecorationPlacement[];
  dispose: () => void;
} {
  const maxAnisotropy = options.maxAnisotropy ?? 4;
  const castShadows = options.castShadows ?? false;
  const group = new THREE.Group();
  group.name = 'wire_and_pole_kite_decorations';

  const disposables: Array<{ dispose: () => void }> = [];
  const placements = generateWireDecorationPlacements(powerWireSpans, poles);

  const threadMat = new THREE.LineBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.72,
  });
  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xa6834c,
    roughness: 0.84,
    metalness: 0.0,
  });
  const ribbonBlackMat = new THREE.MeshStandardMaterial({
    color: DECOR_RIBBON_COLORS[0],
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const ribbonAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  disposables.push(threadMat, bambooMat, ribbonBlackMat, ribbonAccentMat);

  for (const item of placements) {
    const itemGroup = new THREE.Group();
    itemGroup.name = item.id;
    itemGroup.position.set(item.anchor.x, item.anchor.y, item.anchor.z);

    // Orient around the wire/crossarm tangent naturally
    const yaw = Math.atan2(item.tangent.x, item.tangent.z) + item.tiltAngle;

    if (item.kind === 'whole_kite' || item.kind === 'kite_with_rabiola') {
      const cfg = createDefaultCustomizationForModel(item.modelId);
      cfg.useClassicSilk = false;
      cfg.silkBaseColor = item.silkHex;
      cfg.shapes = [
        {
          id: 'decor-band',
          kind: 'band',
          color: item.accentHex,
          x: 0,
          y: 0.18,
          scale: 1,
          width: 2.0,
          height: 0.42,
          rotationDeg: 0,
        },
      ];
      const kiteInst = buildBrazilianKite({
        scale: item.scale,
        maxAnisotropy,
        castShadow: castShadows,
        customization: cfg,
      });
      disposables.push(kiteInst);

      // Hang / snag naturally over the wire (tilted forward/down around bridle contact)
      kiteInst.group.rotation.order = 'YXZ';
      kiteInst.group.rotation.set(
        0.58 + (item.seed % 5) * 0.09,
        yaw,
        ((item.seed % 7) - 3) * 0.22,
        'YXZ',
      );
      // Offset slightly so the bamboo frame rests directly across the wire
      kiteInst.group.position.set(0, -0.08 * item.scale, 0.04);
      itemGroup.add(kiteInst.group);

      // Small snagged string wrap on wire
      const wrapPts = [
        new THREE.Vector3(-item.tangent.x * 0.22, 0.03, -item.tangent.z * 0.22),
        new THREE.Vector3(0, -0.05, 0),
        new THREE.Vector3(item.tangent.x * 0.22, 0.03, item.tangent.z * 0.22),
      ];
      const wrapGeo = new THREE.BufferGeometry().setFromPoints(wrapPts);
      disposables.push(wrapGeo);
      itemGroup.add(new THREE.Line(wrapGeo, threadMat));

      if (item.kind === 'kite_with_rabiola') {
        kiteInst.group.updateMatrixWorld(true);
        const tailLocal = kiteInst.anchors.tailAnchor.clone().applyMatrix4(kiteInst.group.matrix);
        const rabGroup = buildDrapedRabiolaMesh(
          tailLocal,
          item.rabiolaMeters,
          item.seed,
          false,
          new THREE.Vector3(item.tangent.x, item.tangent.y, item.tangent.z),
          disposables,
          threadMat,
          ribbonBlackMat,
          ribbonAccentMat,
        );
        itemGroup.add(rabGroup);
      }
    } else if (item.kind === 'torn_kite' || item.kind === 'bamboo_frame_scraps') {
      const scraps = buildWeatheredBambooAndScraps(
        item.scale,
        item.silkHex,
        item.accentHex,
        item.kind === 'torn_kite',
        item.seed,
        disposables,
        bambooMat,
        threadMat,
      );
      scraps.rotation.order = 'YXZ';
      scraps.rotation.set(
        0.65 + (item.seed % 4) * 0.14,
        yaw,
        ((item.seed % 9) - 4) * 0.2,
        'YXZ',
      );
      scraps.position.set(0, -0.06 * item.scale, 0);
      itemGroup.add(scraps);
    } else {
      // 'loose_rabiola': draped cleanly over the wire / pole arm with individual ribbons
      const rabGroup = buildDrapedRabiolaMesh(
        new THREE.Vector3(0, 0, 0),
        item.rabiolaMeters,
        item.seed,
        true,
        new THREE.Vector3(item.tangent.x, item.tangent.y, item.tangent.z),
        disposables,
        threadMat,
        ribbonBlackMat,
        ribbonAccentMat,
      );
      itemGroup.add(rabGroup);
    }

    group.add(itemGroup);
  }

  return {
    group,
    placements,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
