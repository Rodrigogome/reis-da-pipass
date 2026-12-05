import * as THREE from 'three';

export type CarretilhaCutStyle =
  | 'simple_3_cutout'
  | 'classic_5_hole'
  | 'sport_6_hole'
  | 'pro_8_hole'
  | 'radial_6_slot';

export interface BotCarretilhaVariant {
  id: string;
  label: string;
  tier: 'simple' | 'elaborate';
  cutStyle: CarretilhaCutStyle;
  holeCount: number;
  wheelHex: number;
  cupHex: number;
  rimAccentHex: number | null;
  hubHex: number;
  lineHex: number;
  metalness: number;
  roughness: number;
}

export const BOT_CARRETILHA_VARIANTS: readonly BotCarretilhaVariant[] = [
  {
    id: 'simples-vermelha',
    label: 'Simples Vermelha 5 Furos',
    tier: 'simple',
    cutStyle: 'classic_5_hole',
    holeCount: 5,
    wheelHex: 0xdc2626,
    cupHex: 0x161920,
    rimAccentHex: null,
    hubHex: 0x101318,
    lineHex: 0xf8fafc,
    metalness: 0.14,
    roughness: 0.28,
  },
  {
    id: 'simples-azul',
    label: 'Simples Azul 3 Recortes',
    tier: 'simple',
    cutStyle: 'simple_3_cutout',
    holeCount: 3,
    wheelHex: 0x2563eb,
    cupHex: 0x1e2430,
    rimAccentHex: null,
    hubHex: 0x0f172a,
    lineHex: 0xf8fafc,
    metalness: 0.12,
    roughness: 0.32,
  },
  {
    id: 'simples-amarela',
    label: 'Simples Amarela 5 Furos',
    tier: 'simple',
    cutStyle: 'classic_5_hole',
    holeCount: 5,
    wheelHex: 0xfacc15,
    cupHex: 0x181c24,
    rimAccentHex: null,
    hubHex: 0x111827,
    lineHex: 0xfef9c3,
    metalness: 0.1,
    roughness: 0.34,
  },
  {
    id: 'simples-verde',
    label: 'Simples Verde 3 Recortes',
    tier: 'simple',
    cutStyle: 'simple_3_cutout',
    holeCount: 3,
    wheelHex: 0x16a34a,
    cupHex: 0x14171f,
    rimAccentHex: null,
    hubHex: 0x101318,
    lineHex: 0xd9f99d,
    metalness: 0.12,
    roughness: 0.32,
  },
  {
    id: 'simples-preta',
    label: 'Simples Preta Fosca 5 Furos',
    tier: 'simple',
    cutStyle: 'classic_5_hole',
    holeCount: 5,
    wheelHex: 0x1f2937,
    cupHex: 0x0f131a,
    rimAccentHex: null,
    hubHex: 0x090b10,
    lineHex: 0xfdba74,
    metalness: 0.2,
    roughness: 0.42,
  },
  {
    id: 'luxo-dourada-6',
    label: 'Alumínio Dourada CNC 6 Furos',
    tier: 'elaborate',
    cutStyle: 'sport_6_hole',
    holeCount: 6,
    wheelHex: 0xd97706,
    cupHex: 0x14161c,
    rimAccentHex: 0xfde047,
    hubHex: 0xf59e0b,
    lineHex: 0xf8fafc,
    metalness: 0.72,
    roughness: 0.2,
  },
  {
    id: 'luxo-roxa-8',
    label: 'Roxa Anodizada 8 Furos',
    tier: 'elaborate',
    cutStyle: 'pro_8_hole',
    holeCount: 8,
    wheelHex: 0x9333ea,
    cupHex: 0x1e1b2e,
    rimAccentHex: 0xe2e8f0,
    hubHex: 0xcbd5e1,
    lineHex: 0xe0f2fe,
    metalness: 0.68,
    roughness: 0.22,
  },
  {
    id: 'luxo-azul-cnc',
    label: 'Azul Cobalto 6 Raios',
    tier: 'elaborate',
    cutStyle: 'radial_6_slot',
    holeCount: 6,
    wheelHex: 0x0284c7,
    cupHex: 0x1e293b,
    rimAccentHex: 0x7dd3fc,
    hubHex: 0xe2e8f0,
    lineHex: 0xf8fafc,
    metalness: 0.7,
    roughness: 0.2,
  },
  {
    id: 'luxo-laranja-pro',
    label: 'Laranja Pro 8 Furos',
    tier: 'elaborate',
    cutStyle: 'pro_8_hole',
    holeCount: 8,
    wheelHex: 0xea580c,
    cupHex: 0x12141a,
    rimAccentHex: 0xf1f5f9,
    hubHex: 0x1e293b,
    lineHex: 0xfef08a,
    metalness: 0.62,
    roughness: 0.22,
  },
  {
    id: 'luxo-turquesa-6',
    label: 'Turquesa Sport 6 Furos',
    tier: 'elaborate',
    cutStyle: 'sport_6_hole',
    holeCount: 6,
    wheelHex: 0x0d9488,
    cupHex: 0x0f172a,
    rimAccentHex: 0xfacc15,
    hubHex: 0xfacc15,
    lineHex: 0xf8fafc,
    metalness: 0.66,
    roughness: 0.21,
  },
  {
    id: 'luxo-prata-cnc',
    label: 'Prata Polida 8 Furos',
    tier: 'elaborate',
    cutStyle: 'pro_8_hole',
    holeCount: 8,
    wheelHex: 0xcbd5e1,
    cupHex: 0x991b1b,
    rimAccentHex: 0xef4444,
    hubHex: 0xb91c1c,
    lineHex: 0xf8fafc,
    metalness: 0.78,
    roughness: 0.18,
  },
  {
    id: 'luxo-rosa-neon',
    label: 'Magenta CNC 6 Raios',
    tier: 'elaborate',
    cutStyle: 'radial_6_slot',
    holeCount: 6,
    wheelHex: 0xdb2777,
    cupHex: 0x16141e,
    rimAccentHex: 0xfde047,
    hubHex: 0xf8fafc,
    lineHex: 0xfce7f3,
    metalness: 0.64,
    roughness: 0.22,
  },
];

export function pickBotCarretilhaVariant(rng: () => number = Math.random): BotCarretilhaVariant {
  const r = Math.max(0, Math.min(0.999999, rng()));
  const idx = Math.floor(r * BOT_CARRETILHA_VARIANTS.length);
  return BOT_CARRETILHA_VARIANTS[idx];
}

export function getBotCarretilhaVariantById(id?: string): BotCarretilhaVariant {
  if (id) {
    const found = BOT_CARRETILHA_VARIANTS.find((v) => v.id === id);
    if (found) return found;
  }
  return BOT_CARRETILHA_VARIANTS[0];
}

/**
 * Computes a normalized spool fill ratio (0..1) so the visible wound line barrel
 * thins subtly when line is out in the sky and visibly thickens while reeling in.
 */
export function computeReelWoundFillRatio(params: {
  connected: boolean;
  lineLength: number;
  maxLineLength: number;
  isRetracting: boolean;
  retractProgress: number;
  baseFillAtCut?: number;
}): number {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const cap = Math.max(20, params.maxLineLength);
  if (params.isRetracting) {
    const startFill = clamp01(params.baseFillAtCut ?? 0.34);
    const targetFill = Math.max(startFill + 0.18, 0.94);
    return clamp01(startFill + (targetFill - startFill) * clamp01(params.retractProgress));
  }
  if (!params.connected) {
    return 0.94;
  }
  const outRatio = clamp01(params.lineLength / cap);
  return clamp01(0.96 - outRatio * 0.62);
}

export function woundFillToRadialScale(fillRatio: number): number {
  const t = Math.max(0, Math.min(1, fillRatio));
  return 0.72 + t * 0.32;
}

export interface CustomCarretilhaInstance {
  group: THREE.Group;
  spoolGroup: THREE.Group;
  lineRollGroup: THREE.Group;
  cupLipAnchor: THREE.Object3D;
  spoolExitAnchor: THREE.Object3D;
  crankHoleAnchor: THREE.Object3D;
  manoplaLocalCenter: THREE.Vector3;
  variant: BotCarretilhaVariant;
  setWoundFillRatio: (fillRatio: number) => void;
  dispose: () => void;
}

/**
 * Builds a multi-part Brazilian carretilha with the exact functional geometry of
 * the player's reel (flared rear cup, manopla bearing cylinder, growing/shrinking
 * wound line barrel, and perforated front crank wheel) customized by variant.
 */
export function buildCustomCarretilha(
  variant: BotCarretilhaVariant,
  disposables: Array<{ dispose: () => void }>,
  scale = 1.0,
): CustomCarretilhaInstance {
  const group = new THREE.Group();
  group.name = `carretilha_${variant.id}`;
  group.scale.setScalar(scale);

  const wheelMat = new THREE.MeshStandardMaterial({
    color: variant.wheelHex,
    roughness: variant.roughness,
    metalness: variant.metalness,
  });
  const cupMat = new THREE.MeshStandardMaterial({
    color: variant.cupHex,
    roughness: 0.32,
    metalness: variant.tier === 'elaborate' ? 0.34 : 0.2,
    side: THREE.DoubleSide,
  });
  const cylinderMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.44,
    metalness: 0.18,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: variant.hubHex,
    roughness: variant.tier === 'elaborate' ? 0.24 : 0.42,
    metalness: variant.tier === 'elaborate' ? 0.66 : 0.16,
  });
  const lineRollMat = new THREE.MeshStandardMaterial({
    color: variant.lineHex,
    roughness: 0.78,
    metalness: 0.02,
  });
  disposables.push(wheelMat, cupMat, cylinderMat, hubMat, lineRollMat);

  // 1. Rear Flared Cup (LatheGeometry around +X)
  const cupProfile = [
    new THREE.Vector2(0.019, -0.028),
    new THREE.Vector2(0.088, -0.036),
    new THREE.Vector2(0.091, -0.031),
    new THREE.Vector2(0.077, -0.022),
    new THREE.Vector2(0.073, 0.015),
    new THREE.Vector2(0.079, 0.024),
    new THREE.Vector2(0.072, 0.024),
    new THREE.Vector2(0.068, -0.018),
    new THREE.Vector2(0.020, -0.022),
  ];
  const cupGeo = new THREE.LatheGeometry(cupProfile, 26);
  cupGeo.rotateZ(-Math.PI / 2);
  const cupMesh = new THREE.Mesh(cupGeo, cupMat);
  group.add(cupMesh);
  disposables.push(cupGeo);

  // 2. Central Bearing Cylinder ("manopla" gripped by left hand)
  const manoplaLocalCenter = new THREE.Vector3(-0.064, 0.0, 0.0);
  const cylGeo = new THREE.CylinderGeometry(0.0175, 0.0175, 0.104, 16);
  cylGeo.rotateZ(-Math.PI / 2);
  const cylMesh = new THREE.Mesh(cylGeo, cylinderMat);
  cylMesh.position.set(-0.044, 0, 0);
  group.add(cylMesh);

  const capRingGeo = new THREE.TorusGeometry(0.0145, 0.0022, 6, 16);
  capRingGeo.rotateY(Math.PI / 2);
  const capRingMesh = new THREE.Mesh(capRingGeo, cylinderMat);
  capRingMesh.position.set(-0.096, 0, 0);
  group.add(capRingMesh);
  disposables.push(cylGeo, capRingGeo);

  // 3. Rotating Front Wheel + Wound Line Roll
  const spoolGroup = new THREE.Group();
  spoolGroup.position.set(0.024, 0, 0);
  group.add(spoolGroup);

  const lineRollGroup = new THREE.Group();
  spoolGroup.add(lineRollGroup);

  const coreGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.040, 20);
  coreGeo.rotateZ(-Math.PI / 2);
  const coreMesh = new THREE.Mesh(coreGeo, lineRollMat);
  coreMesh.position.x = -0.020;
  lineRollGroup.add(coreMesh);

  const ridgeGeo = new THREE.TorusGeometry(0.0465, 0.0018, 6, 18);
  ridgeGeo.rotateY(Math.PI / 2);
  [-0.032, -0.020, -0.008].forEach((rx) => {
    const rMesh = new THREE.Mesh(ridgeGeo, lineRollMat);
    rMesh.position.x = rx;
    lineRollGroup.add(rMesh);
  });

  // Perforated Front Wheel Geometry based on variant.cutStyle
  const outerRadius = 0.086;
  const wheelShape = new THREE.Shape();
  wheelShape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);

  let crankAnchorRadius = 0.0535;
  if (variant.cutStyle === 'simple_3_cutout') {
    crankAnchorRadius = 0.053;
    for (let i = 0; i < 3; i++) {
      const midAng = (i * Math.PI * 2) / 3;
      const spread = 0.56;
      const rIn = 0.030;
      const rOut = 0.072;
      const hole = new THREE.Path();
      const steps = 10;
      for (let s = 0; s <= steps; s++) {
        const a = midAng - spread + (2 * spread * s) / steps;
        const px = Math.cos(a) * rOut;
        const py = Math.sin(a) * rOut;
        if (s === 0) hole.moveTo(px, py);
        else hole.lineTo(px, py);
      }
      for (let s = steps; s >= 0; s--) {
        const a = midAng - spread * 0.72 + (2 * spread * 0.72 * s) / steps;
        hole.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      }
      hole.closePath();
      wheelShape.holes.push(hole);
    }
  } else if (variant.cutStyle === 'radial_6_slot') {
    crankAnchorRadius = 0.054;
    for (let i = 0; i < 6; i++) {
      const midAng = (i * Math.PI * 2) / 6;
      const spread = 0.25;
      const rIn = 0.032;
      const rOut = 0.073;
      const hole = new THREE.Path();
      const steps = 6;
      for (let s = 0; s <= steps; s++) {
        const a = midAng - spread + (2 * spread * s) / steps;
        const px = Math.cos(a) * rOut;
        const py = Math.sin(a) * rOut;
        if (s === 0) hole.moveTo(px, py);
        else hole.lineTo(px, py);
      }
      for (let s = steps; s >= 0; s--) {
        const a = midAng - spread * 0.68 + (2 * spread * 0.68 * s) / steps;
        hole.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      }
      hole.closePath();
      wheelShape.holes.push(hole);
    }
  } else {
    const holeCount = variant.holeCount;
    const holeRingRadius = holeCount >= 8 ? 0.0575 : holeCount === 6 ? 0.055 : 0.0535;
    const holeRadius = holeCount >= 8 ? 0.0124 : holeCount === 6 ? 0.0148 : 0.0168;
    crankAnchorRadius = holeRingRadius;
    for (let i = 0; i < holeCount; i++) {
      const ang = (i * Math.PI * 2) / holeCount;
      const hx = Math.cos(ang) * holeRingRadius;
      const hy = Math.sin(ang) * holeRingRadius;
      const hole = new THREE.Path();
      hole.absarc(hx, hy, holeRadius, 0, Math.PI * 2, true);
      wheelShape.holes.push(hole);
    }
  }

  const wheelGeo = new THREE.ExtrudeGeometry(wheelShape, {
    depth: 0.007,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0016,
    bevelSegments: 2,
    curveSegments: 20,
  });
  wheelGeo.rotateY(Math.PI / 2);
  const wheelMesh = new THREE.Mesh(wheelGeo, wheelMat);
  spoolGroup.add(wheelMesh);

  // Contrast anodized outer rim ring for elaborate CNC models
  if (variant.rimAccentHex !== null) {
    const rimMat = new THREE.MeshStandardMaterial({
      color: variant.rimAccentHex,
      roughness: 0.2,
      metalness: 0.78,
    });
    const rimGeo = new THREE.TorusGeometry(outerRadius - 0.001, 0.0038, 8, 28);
    rimGeo.rotateY(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.x = 0.0045;
    spoolGroup.add(rimMesh);

    const innerBevelGeo = new THREE.TorusGeometry(0.0235, 0.0022, 6, 20);
    innerBevelGeo.rotateY(Math.PI / 2);
    const innerBevelMesh = new THREE.Mesh(innerBevelGeo, rimMat);
    innerBevelMesh.position.x = 0.0075;
    spoolGroup.add(innerBevelMesh);
    disposables.push(rimMat, rimGeo, innerBevelGeo);
  }

  // Central bearing hub cap
  const hubCapGeo = new THREE.CylinderGeometry(0.021, 0.022, 0.012, 18);
  hubCapGeo.rotateZ(-Math.PI / 2);
  const hubCapMesh = new THREE.Mesh(hubCapGeo, hubMat);
  hubCapMesh.position.x = 0.004;
  spoolGroup.add(hubCapMesh);

  const crankHoleAnchor = new THREE.Object3D();
  crankHoleAnchor.position.set(0.004, 0, -crankAnchorRadius);
  spoolGroup.add(crankHoleAnchor);

  disposables.push(coreGeo, ridgeGeo, wheelGeo, hubCapGeo);

  const spoolExitAnchor = new THREE.Object3D();
  spoolExitAnchor.position.set(0.004, 0.044, -0.010);
  group.add(spoolExitAnchor);

  const cupLipAnchor = new THREE.Object3D();
  cupLipAnchor.position.set(0.026, 0.085, -0.010);
  group.add(cupLipAnchor);

  const setWoundFillRatio = (fillRatio: number) => {
    const radialScale = woundFillToRadialScale(fillRatio);
    lineRollGroup.scale.set(1, radialScale, radialScale);
  };
  setWoundFillRatio(0.8);

  return {
    group,
    spoolGroup,
    lineRollGroup,
    cupLipAnchor,
    spoolExitAnchor,
    crankHoleAnchor,
    manoplaLocalCenter,
    variant,
    setWoundFillRatio,
    dispose: () => {},
  };
}
