import * as THREE from 'three';
import type { SharedBuilderResources } from './builders';
import { buildBrazilianKite } from './kiteModel';
import {
  naturalizeArchitecturalColor,
  naturalizeFabricColor,
} from './materialShaders';
import type { BoxCollider, PlayerState } from './types';

export const KITE_SHOP_BOUNDS = {
  minX: -26.5,
  maxX: -17.0,
  minZ: 63.0,
  maxZ: 73.0,
  baseY: 2.0,
  floorY: 2.16,
  ceilingY: 6.1,
  doorMinZ: 66.1,
  doorMaxZ: 69.9,
};

export const KITE_SHOP_COUNTER = {
  minX: -24.0,
  maxX: -22.7,
  minZ: 65.4,
  maxZ: 70.6,
  height: 1.06,
};

export const FAVELA_SHOP_BOUNDS = {
  minX: -23.5,
  maxX: -14.0,
  minZ: -80.0,
  maxZ: -70.0,
  baseY: 20.0,
  floorY: 20.18,
  ceilingY: 24.1,
  doorMinZ: -76.9,
  doorMaxZ: -73.1,
};

export const FAVELA_SHOP_COUNTER = {
  minX: -21.0,
  maxX: -19.7,
  minZ: -77.6,
  maxZ: -72.4,
  height: 1.06,
};

export function isInsideBairroShop(x: number, z: number, y?: number): boolean {
  return (
    x >= KITE_SHOP_BOUNDS.minX &&
    x <= KITE_SHOP_BOUNDS.maxX &&
    z >= KITE_SHOP_BOUNDS.minZ &&
    z <= KITE_SHOP_BOUNDS.maxZ &&
    (y === undefined || Math.abs(y - KITE_SHOP_BOUNDS.floorY) < 3.5)
  );
}

export function isInsideFavelaShop(x: number, z: number, y?: number): boolean {
  return (
    x >= FAVELA_SHOP_BOUNDS.minX &&
    x <= FAVELA_SHOP_BOUNDS.maxX &&
    z >= FAVELA_SHOP_BOUNDS.minZ &&
    z <= FAVELA_SHOP_BOUNDS.maxZ &&
    (y === undefined || Math.abs(y - FAVELA_SHOP_BOUNDS.floorY) < 3.5)
  );
}

export function isInsideKiteShop(x: number, z: number, y?: number): boolean {
  return isInsideBairroShop(x, z, y) || isInsideFavelaShop(x, z, y);
}

export function isNearShopCounter(
  player: Pick<PlayerState, 'x' | 'z'> & { y?: number },
): boolean {
  // Check Bairro shop counter
  if (
    player.x >= KITE_SHOP_BOUNDS.minX - 0.5 &&
    player.x <= KITE_SHOP_BOUNDS.maxX + 1.0 &&
    player.z >= KITE_SHOP_BOUNDS.minZ &&
    player.z <= KITE_SHOP_BOUNDS.maxZ &&
    (player.y === undefined || Math.abs(player.y - KITE_SHOP_BOUNDS.floorY) < 2.8)
  ) {
    const cx = Math.max(KITE_SHOP_COUNTER.minX, Math.min(player.x, KITE_SHOP_COUNTER.maxX));
    const cz = Math.max(KITE_SHOP_COUNTER.minZ, Math.min(player.z, KITE_SHOP_COUNTER.maxZ));
    if (Math.hypot(player.x - cx, player.z - cz) <= 3.4) {
      return true;
    }
  }

  // Check Favela shop counter
  if (
    player.x >= FAVELA_SHOP_BOUNDS.minX - 0.5 &&
    player.x <= FAVELA_SHOP_BOUNDS.maxX + 1.0 &&
    player.z >= FAVELA_SHOP_BOUNDS.minZ &&
    player.z <= FAVELA_SHOP_BOUNDS.maxZ &&
    (player.y === undefined || Math.abs(player.y - FAVELA_SHOP_BOUNDS.floorY) < 2.8)
  ) {
    const cx = Math.max(FAVELA_SHOP_COUNTER.minX, Math.min(player.x, FAVELA_SHOP_COUNTER.maxX));
    const cz = Math.max(FAVELA_SHOP_COUNTER.minZ, Math.min(player.z, FAVELA_SHOP_COUNTER.maxZ));
    if (Math.hypot(player.x - cx, player.z - cz) <= 3.4) {
      return true;
    }
  }

  return false;
}

function buildSingleShopColliders(
  prefix: string,
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    floorY: number;
    ceilingY: number;
    doorMinZ: number;
    doorMaxZ: number;
    baseY?: number;
  },
  counter: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    height: number;
  },
): BoxCollider[] {
  const { minX, maxX, minZ, maxZ, doorMinZ, doorMaxZ } = bounds;
  const baseY = bounds.baseY ?? 0;
  const wallT = 0.34;
  const wallH = bounds.ceilingY - baseY + 0.1;

  return [
    {
      id: `${prefix}shop-wall-back`,
      minX: minX - 0.1,
      maxX: minX + wallT,
      minZ,
      maxZ,
      minY: baseY,
      maxY: baseY + wallH,
    },
    {
      id: `${prefix}shop-wall-north`,
      minX,
      maxX,
      minZ: minZ - 0.1,
      maxZ: minZ + wallT,
      minY: baseY,
      maxY: baseY + wallH,
    },
    {
      id: `${prefix}shop-wall-south`,
      minX,
      maxX,
      minZ: maxZ - wallT,
      maxZ: maxZ + 0.1,
      minY: baseY,
      maxY: baseY + wallH,
    },
    {
      id: `${prefix}shop-wall-front-n`,
      minX: maxX - wallT,
      maxX: maxX + 0.1,
      minZ,
      maxZ: doorMinZ,
      minY: baseY,
      maxY: baseY + wallH,
    },
    {
      id: `${prefix}shop-wall-front-s`,
      minX: maxX - wallT,
      maxX: maxX + 0.1,
      minZ: doorMaxZ,
      maxZ,
      minY: baseY,
      maxY: baseY + wallH,
    },
    {
      id: `${prefix}shop-counter`,
      minX: counter.minX,
      maxX: counter.maxX,
      minZ: counter.minZ,
      maxZ: counter.maxZ,
      minY: baseY,
      maxY: bounds.floorY + counter.height + 0.3,
    },
    {
      id: `${prefix}shop-shelf-north`,
      minX: minX + 1.4,
      maxX: maxX - 0.9,
      minZ: minZ + wallT,
      maxZ: minZ + wallT + 0.56,
      minY: baseY,
      maxY: baseY + 2.6,
    },
    {
      id: `${prefix}shop-shelf-south`,
      minX: minX + 1.4,
      maxX: maxX - 0.9,
      minZ: maxZ - wallT - 0.56,
      maxZ: maxZ - wallT,
      minY: baseY,
      maxY: baseY + 2.6,
    },
    {
      id: `${prefix}shop-shelf-back`,
      minX: minX + wallT,
      maxX: minX + wallT + 0.56,
      minZ: minZ + 1.5,
      maxZ: maxZ - 1.5,
      minY: baseY,
      maxY: baseY + 2.8,
    },
  ];
}

export function getShopColliders(): BoxCollider[] {
  return [
    ...buildSingleShopColliders('', KITE_SHOP_BOUNDS, KITE_SHOP_COUNTER),
    ...buildSingleShopColliders('favela-', FAVELA_SHOP_BOUNDS, FAVELA_SHOP_COUNTER),
  ];
}

function createCheckeredTileTexture(maxAnisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const tile = 64;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const even = ((x / tile) + (y / tile)) % 2 === 0;
      ctx.fillStyle = even ? '#e7dec8' : '#c97b53';
      ctx.fillRect(x, y, tile, tile);
      ctx.strokeStyle = 'rgba(60, 45, 35, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, tile, tile);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Real 3D Peixinho (Pixinho) kite model: curved upper bamboo arch + vertical spine + triangular silk.
 */
function buildPeixinho3D(
  colorHex: number,
  stripeHex: number,
  bambooMat: THREE.Material,
  scale = 0.55,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const silkGeo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    0, 0.26 * scale, 0.01 * scale,
    -0.25 * scale, 0.06 * scale, -0.025 * scale,
    0.25 * scale, 0.06 * scale, -0.025 * scale,
    0, -0.30 * scale, 0,
  ]);
  const indices = [0, 1, 3, 0, 3, 2];
  silkGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  silkGeo.setIndex(indices);
  silkGeo.computeVertexNormals();

  const silkMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  const silkMesh = new THREE.Mesh(silkGeo, silkMat);
  g.add(silkMesh);

  // Decorative diagonal stripe
  const stripeGeo = new THREE.PlaneGeometry(0.24 * scale, 0.06 * scale);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeHex,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, -0.02 * scale, 0.01 * scale);
  stripe.rotation.z = 0.28;
  g.add(stripe);

  // Spine stick
  const spineGeo = new THREE.CylinderGeometry(0.005 * scale, 0.005 * scale, 0.58 * scale, 6);
  const spine = new THREE.Mesh(spineGeo, bambooMat);
  spine.position.set(0, -0.02 * scale, -0.006 * scale);
  g.add(spine);

  // Bowed arch rod across top wings
  const bowCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.25 * scale, 0.06 * scale, -0.025 * scale),
    new THREE.Vector3(0, 0.28 * scale, 0.012 * scale),
    new THREE.Vector3(0.25 * scale, 0.06 * scale, -0.025 * scale),
  );
  const bowGeo = new THREE.TubeGeometry(bowCurve, 12, 0.004 * scale, 6, false);
  const bow = new THREE.Mesh(bowGeo, bambooMat);
  g.add(bow);

  disposables.push(silkGeo, silkMat, stripeGeo, stripeMat, spineGeo, bowGeo);
  return g;
}

/**
 * Real 3D Raia (sem rabiola) model: crisp diamond silhouette with arched cross-rod and no tail.
 */
function buildRaia3D(
  topColor: number,
  botColor: number,
  bambooMat: THREE.Material,
  scale = 0.56,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0.28 * scale, 0,
        -0.27 * scale, 0.02 * scale, -0.025 * scale,
        0.27 * scale, 0.02 * scale, -0.025 * scale,
      ],
      3,
    ),
  );
  topGeo.computeVertexNormals();
  const topMat = new THREE.MeshStandardMaterial({
    color: topColor,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(topGeo, topMat));

  const botGeo = new THREE.BufferGeometry();
  botGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.27 * scale, 0.02 * scale, -0.025 * scale,
        0, -0.28 * scale, 0,
        0.27 * scale, 0.02 * scale, -0.025 * scale,
      ],
      3,
    ),
  );
  botGeo.computeVertexNormals();
  const botMat = new THREE.MeshStandardMaterial({
    color: botColor,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(botGeo, botMat));

  const spineGeo = new THREE.CylinderGeometry(0.0045 * scale, 0.0045 * scale, 0.56 * scale, 6);
  const spine = new THREE.Mesh(spineGeo, bambooMat);
  spine.position.z = -0.006 * scale;
  g.add(spine);

  const archCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.27 * scale, 0.02 * scale, -0.025 * scale),
    new THREE.Vector3(0, 0.09 * scale, 0.01 * scale),
    new THREE.Vector3(0.27 * scale, 0.02 * scale, -0.025 * scale),
  );
  const archGeo = new THREE.TubeGeometry(archCurve, 10, 0.004 * scale, 6, false);
  g.add(new THREE.Mesh(archGeo, bambooMat));

  disposables.push(topGeo, topMat, botGeo, botMat, spineGeo, archGeo);
  return g;
}

/**
 * Real 3D Carretilha (Brazilian kite line reel) with rim flanges, wound spool, and handle pegs.
 */
function buildCarretilha3D(
  rimColor: number,
  lineColor: number,
  woodMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();

  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.022, 16);
  const coreGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.09, 14);
  const hubGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.15, 8);
  const pegGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.055, 6);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.35,
    metalness: 0.15,
  });
  const lineMat = new THREE.MeshStandardMaterial({
    color: lineColor,
    roughness: 0.72,
  });

  const rimL = new THREE.Mesh(rimGeo, rimMat);
  rimL.position.y = -0.052;
  const rimR = new THREE.Mesh(rimGeo, rimMat);
  rimR.position.y = 0.052;
  const spool = new THREE.Mesh(coreGeo, lineMat);
  const hub = new THREE.Mesh(hubGeo, woodMat);
  const peg = new THREE.Mesh(pegGeo, woodMat);
  peg.position.set(0.105, 0.075, 0);

  g.add(rimL, rimR, spool, hub, peg);
  g.rotation.x = Math.PI / 2;

  disposables.push(rimGeo, coreGeo, hubGeo, pegGeo, rimMat, lineMat);
  return g;
}

/**
 * Real 3D Line Spool / Tube (Lata/Cone de Linha).
 */
function buildLineSpool3D(
  lineColor: number,
  capColor: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.CylinderGeometry(0.055, 0.072, 0.19, 12);
  const capGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.022, 12);
  const bodyMat = new THREE.MeshStandardMaterial({ color: lineColor, roughness: 0.65 });
  const capMat = new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.45 });

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.105;
  const capBot = new THREE.Mesh(capGeo, capMat);
  capBot.position.y = 0.011;
  const capTop = new THREE.Mesh(capGeo, capMat);
  capTop.position.y = 0.205;

  g.add(body, capBot, capTop);
  disposables.push(bodyGeo, capGeo, bodyMat, capMat);
  return g;
}

function buildShopVendorNpc(
  opts: {
    shirtColor: number;
    pantsColor: number;
    skinColor: number;
    capColor: number;
    hasCap: boolean;
    hasApron?: boolean;
  },
  disposables: Array<{ dispose: () => void }>,
): { group: THREE.Group; headGroup: THREE.Group } {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinColor, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: naturalizeFabricColor(opts.shirtColor, 0.72),
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: naturalizeFabricColor(opts.pantsColor, 0.72),
    roughness: 0.88,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: naturalizeFabricColor(opts.capColor, 0.72),
    roughness: 0.80,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
  disposables.push(skinMat, shirtMat, pantsMat, capMat, eyeMat);

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.08, 0.068, 0.78, 8);
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.56, 0.24);
  const armGeo = new THREE.CylinderGeometry(0.052, 0.045, 0.48, 8);
  const headGeo = new THREE.SphereGeometry(0.145, 12, 10);
  const eyeGeo = new THREE.SphereGeometry(0.018, 6, 6);
  disposables.push(legGeo, torsoGeo, armGeo, headGeo, eyeGeo);

  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.set(s * 0.11, 0.39, 0);
    group.add(leg);
  }

  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.set(0, 1.05, 0);
  group.add(torso);

  if (opts.hasApron) {
    const apronGeo = new THREE.BoxGeometry(0.36, 0.54, 0.04);
    const apronMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(0, 0.92, -0.13);
    group.add(apron);
    disposables.push(apronGeo, apronMat);
  }

  // Arms resting toward the counter (-Z in local space when rotated +PI/2 toward +X)
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, skinMat);
    arm.position.set(s * 0.26, 1.05, -0.14);
    arm.rotation.x = 0.65;
    group.add(arm);
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.44, 0);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.04;
  headGroup.add(head);

  // Eyes facing customer (-Z local)
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(s * 0.052, 0.06, -0.13);
    headGroup.add(eye);
  }

  if (opts.hasCap) {
    const crownGeo = new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const brimGeo = new THREE.BoxGeometry(0.22, 0.025, 0.16);
    const crown = new THREE.Mesh(crownGeo, capMat);
    crown.position.y = 0.06;
    const brim = new THREE.Mesh(brimGeo, capMat);
    brim.position.set(0, 0.09, -0.13);
    headGroup.add(crown, brim);
    disposables.push(crownGeo, brimGeo);
  } else {
    const hairGeo = new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 0.055;
    headGroup.add(hair);
    disposables.push(hairGeo, hairMat);
  }

  group.add(headGroup);
  return { group, headGroup };
}

export interface KiteShopBuildResult {
  group: THREE.Group;
  vendorHeads: THREE.Object3D[];
  dispose: () => void;
}

/**
 * Builds the full walkable 3D "Loja de Pipas do Seu Zé" replacing the solid house-w3-shop box.
 */
export function buildKiteShopBuilding(
  res: SharedBuilderResources,
  castShadows: boolean,
): KiteShopBuildResult {
  const group = new THREE.Group();
  group.name = 'kite_shop_seu_ze';
  const disposables: Array<{ dispose: () => void }> = [];

  const { minX, maxX, minZ, maxZ, baseY, floorY, ceilingY, doorMinZ, doorMaxZ } =
    KITE_SHOP_BOUNDS;
  const wX = maxX - minX; // 9.5m
  const dZ = maxZ - minZ; // 10.0m
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const wallT = 0.34;
  const wallH = ceilingY - baseY;

  // Materials
  const maxAniso = res.textures.asphaltMap.anisotropy || 4;
  const floorTex = createCheckeredTileTexture(maxAniso);
  if (floorTex) disposables.push(floorTex);

  const floorMat = new THREE.MeshStandardMaterial({
    color: floorTex ? 0xffffff : 0xe5dcc8,
    map: floorTex,
    normalMap: res.textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.68,
    roughnessMap: res.textures.concreteRoughness,
    metalness: 0.04,
  });
  const extWallMat = new THREE.MeshStandardMaterial({
    color: naturalizeArchitecturalColor('#4f9fd8', 14, 0.56),
    map: res.textures.plasterMap,
    normalMap: res.textures.plasterNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.90,
    roughnessMap: res.textures.plasterRoughness,
  });
  const intWallMat = new THREE.MeshStandardMaterial({
    color: 0xeae3d4,
    map: res.textures.plasterMap,
    normalMap: res.textures.plasterNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.92,
    roughnessMap: res.textures.plasterRoughness,
  });
  const counterWoodMat = new THREE.MeshStandardMaterial({
    color: 0xc29b72,
    map: res.textures.woodMap,
    normalMap: res.textures.woodNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.76,
  });
  const counterTopMat = new THREE.MeshStandardMaterial({
    color: naturalizeArchitecturalColor('#facc15', 7, 0.68),
    roughness: 0.56,
    metalness: 0.06,
  });
  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xc4a472,
    map: res.textures.woodMap,
    roughness: 0.78,
  });
  const shelfMat = new THREE.MeshStandardMaterial({
    color: 0x9b724b,
    map: res.textures.woodMap,
    normalMap: res.textures.woodNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x3b4552,
    normalMap: res.textures.metalDoorNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.52,
    roughnessMap: res.textures.metalDoorRoughness,
    metalness: 0.58,
  });
  disposables.push(
    floorMat,
    extWallMat,
    intWallMat,
    counterWoodMat,
    counterTopMat,
    bambooMat,
    shelfMat,
    shutterMat,
  );

  // 1. Floor Slab + Sidewalk Entry Ramp Apron
  const floor = new THREE.Mesh(res.unitBoxGeo, floorMat);
  floor.scale.set(wX, 0.28, dZ);
  floor.position.set(cx, floorY - 0.14, cz);
  floor.receiveShadow = true;
  group.add(floor);

  const ramp = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  ramp.scale.set(1.6, 0.24, doorMaxZ - doorMinZ + 0.4);
  ramp.position.set(maxX + 0.75, baseY + 0.03, (doorMinZ + doorMaxZ) * 0.5);
  ramp.receiveShadow = true;
  group.add(ramp);

  // 2. Interior & Exterior Walls (with open storefront doorway on +X side)
  const addWall = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(res.unitBoxGeo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = castShadows;
    m.receiveShadow = true;
    group.add(m);
  };

  // Back wall (West)
  addWall(minX + wallT * 0.5, baseY + wallH * 0.5, cz, wallT, wallH, dZ, extWallMat);
  addWall(minX + wallT + 0.02, baseY + wallH * 0.5, cz, 0.04, wallH - 0.2, dZ - wallT * 2, intWallMat);

  // North & South walls
  addWall(cx, baseY + wallH * 0.5, minZ + wallT * 0.5, wX, wallH, wallT, extWallMat);
  addWall(cx, baseY + wallH * 0.5, minZ + wallT + 0.02, wX - wallT * 2, wallH - 0.2, 0.04, intWallMat);

  addWall(cx, baseY + wallH * 0.5, maxZ - wallT * 0.5, wX, wallH, wallT, extWallMat);
  addWall(cx, baseY + wallH * 0.5, maxZ - wallT - 0.02, wX - wallT * 2, wallH - 0.2, 0.04, intWallMat);

  // Front Wall Wings (+X) + Door Header + Rolled Metal Shutter Box
  const northWingLen = doorMinZ - minZ;
  addWall(maxX - wallT * 0.5, baseY + wallH * 0.5, minZ + northWingLen * 0.5, wallT, wallH, northWingLen, extWallMat);
  const southWingLen = maxZ - doorMaxZ;
  addWall(maxX - wallT * 0.5, baseY + wallH * 0.5, doorMaxZ + southWingLen * 0.5, wallT, wallH, southWingLen, extWallMat);

  const doorW = doorMaxZ - doorMinZ;
  const doorH = 2.95;
  addWall(maxX - wallT * 0.5, baseY + (wallH + doorH) * 0.5, (doorMinZ + doorMaxZ) * 0.5, wallT, wallH - doorH, doorW, extWallMat);

  // Rolled-up metal shutter drum above doorway
  const shutterDrum = new THREE.Mesh(res.unitBoxGeo, shutterMat);
  shutterDrum.scale.set(0.32, 0.34, doorW + 0.2);
  shutterDrum.position.set(maxX + 0.06, baseY + doorH + 0.14, (doorMinZ + doorMaxZ) * 0.5);
  group.add(shutterDrum);

  // Front display windows on North & South wings
  [minZ + northWingLen * 0.5, doorMaxZ + southWingLen * 0.5].forEach((wz) => {
    const frame = new THREE.Mesh(res.unitBoxGeo, res.ceramicMat);
    frame.scale.set(0.14, 1.35, 1.85);
    frame.position.set(maxX + 0.04, baseY + 1.85, wz);
    group.add(frame);

    const glass = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
    glass.scale.set(0.08, 1.15, 1.65);
    glass.position.set(maxX + 0.08, baseY + 1.85, wz);
    group.add(glass);
  });

  // 3. Ceiling Slab + Second Story & Roof Caixa d'Água (preserves outside skyline)
  const laje1 = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  laje1.scale.set(wX + 0.2, 0.26, dZ + 0.2);
  laje1.position.set(cx, ceilingY + 0.13, cz);
  laje1.castShadow = castShadows;
  laje1.receiveShadow = true;
  group.add(laje1);

  const upperH = 3.6;
  const upperBody = new THREE.Mesh(res.unitBoxGeo, extWallMat);
  upperBody.scale.set(wX, upperH, dZ);
  upperBody.position.set(cx, ceilingY + 0.26 + upperH * 0.5, cz);
  upperBody.castShadow = castShadows;
  group.add(upperBody);

  // Second-floor windows
  [cz - 2.4, cz + 2.4].forEach((wz) => {
    const f = new THREE.Mesh(res.unitBoxGeo, res.ceramicMat);
    f.scale.set(0.14, 1.08, 1.38);
    f.position.set(maxX + 0.04, ceilingY + 2.1, wz);
    group.add(f);
    const p = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
    p.scale.set(0.1, 0.86, 1.16);
    p.position.set(maxX + 0.08, ceilingY + 2.1, wz);
    group.add(p);
  });

  const roofY = ceilingY + 0.26 + upperH;
  const topSlab = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  topSlab.scale.set(wX + 0.36, 0.22, dZ + 0.36);
  topSlab.position.set(cx, roofY + 0.11, cz);
  group.add(topSlab);

  const tankStand = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  tankStand.scale.set(1.25, 0.55, 1.25);
  tankStand.position.set(cx - 1.4, roofY + 0.5, cz - 1.6);
  group.add(tankStand);

  const tank = new THREE.Mesh(res.tankBodyGeo, res.waterTankBlueMat);
  tank.position.set(cx - 1.4, roofY + 0.78, cz - 1.6);
  group.add(tank);

  // Exterior Awning & Shop Sign ("MERCEARIA & PIPAS DO SEU ZÉ")
  const awning = new THREE.Mesh(res.unitBoxGeo, counterTopMat);
  awning.scale.set(1.45, 0.12, dZ * 0.78);
  awning.position.set(maxX + 0.65, baseY + 3.22, cz);
  awning.rotation.z = -0.22;
  group.add(awning);

  const signGeo = new THREE.PlaneGeometry(5.2, 1.45);
  const signMat = new THREE.MeshStandardMaterial({
    map: res.textures.shopSignMap,
    roughness: 0.45,
    metalness: 0.05,
  });
  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.rotation.y = Math.PI / 2;
  signMesh.position.set(maxX + 0.14, ceilingY + 0.62, cz);
  group.add(signMesh);
  disposables.push(signGeo, signMat);

  // 4. Warm Interior Lighting & Ceiling Fixtures
  if (castShadows) {
    const shopLight = new THREE.PointLight(0xfff1d6, 3.2, 15, 1.3);
    shopLight.position.set(cx + 0.6, ceilingY - 0.55, cz);
    group.add(shopLight);
  }

  [cz - 2.2, cz + 2.2].forEach((lz) => {
    const fixture = new THREE.Mesh(res.unitBoxGeo, res.lampBulbMat);
    fixture.scale.set(1.4, 0.08, 0.24);
    fixture.position.set(cx + 0.5, ceilingY - 0.06, lz);
    group.add(fixture);
  });

  // 5. Service Counter (Balcão de Atendimento)
  const cntX = (KITE_SHOP_COUNTER.minX + KITE_SHOP_COUNTER.maxX) * 0.5;
  const cntZ = (KITE_SHOP_COUNTER.minZ + KITE_SHOP_COUNTER.maxZ) * 0.5;
  const cntW = KITE_SHOP_COUNTER.maxX - KITE_SHOP_COUNTER.minX;
  const cntD = KITE_SHOP_COUNTER.maxZ - KITE_SHOP_COUNTER.minZ;

  const counterBody = new THREE.Mesh(res.unitBoxGeo, counterWoodMat);
  counterBody.scale.set(cntW - 0.08, KITE_SHOP_COUNTER.height - 0.08, cntD - 0.08);
  counterBody.position.set(cntX, floorY + (KITE_SHOP_COUNTER.height - 0.08) * 0.5, cntZ);
  counterBody.castShadow = castShadows;
  counterBody.receiveShadow = true;
  group.add(counterBody);

  const counterTop = new THREE.Mesh(res.unitBoxGeo, counterTopMat);
  counterTop.scale.set(cntW + 0.14, 0.09, cntD + 0.14);
  counterTop.position.set(cntX, floorY + KITE_SHOP_COUNTER.height - 0.03, cntZ);
  group.add(counterTop);

  // Counter front badge / small display items on counter (Carretilha + Line cones + Mini Pipa)
  const counterKite = buildBrazilianKite({ scale: 0.72, maxAnisotropy: maxAniso });
  counterKite.group.position.set(cntX + 0.18, floorY + KITE_SHOP_COUNTER.height + 0.26, cntZ - 1.35);
  counterKite.group.rotation.set(-0.35, Math.PI * 0.45, 0.08);
  group.add(counterKite.group);
  disposables.push(counterKite);

  const counterReel = buildCarretilha3D(0xef4444, 0xf8fafc, counterWoodMat, disposables);
  counterReel.position.set(cntX + 0.12, floorY + KITE_SHOP_COUNTER.height + 0.17, cntZ + 0.35);
  counterReel.rotation.z = 0.4;
  group.add(counterReel);

  [0x22c55e, 0xfacc15, 0x3b82f6].forEach((col, i) => {
    const spool = buildLineSpool3D(col, 0x0f172a, disposables);
    spool.position.set(cntX - 0.05, floorY + KITE_SHOP_COUNTER.height, cntZ + 1.15 + i * 0.26);
    group.add(spool);
  });

  // 6. Wall Shelves (North, South, and Back Wall behind Counter)
  const buildShelfUnit = (x: number, z: number, len: number, alongX: boolean) => {
    const rack = new THREE.Group();
    rack.position.set(x, floorY, z);
    if (!alongX) rack.rotation.y = Math.PI / 2;

    // 2 uprights + 3 shelf planks
    [-len * 0.48, len * 0.48].forEach((ux) => {
      const post = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
      post.scale.set(0.08, 2.35, 0.46);
      post.position.set(ux, 1.175, 0);
      rack.add(post);
    });
    [0.65, 1.35, 2.05].forEach((py) => {
      const plank = new THREE.Mesh(res.unitBoxGeo, shelfMat);
      plank.scale.set(len, 0.06, 0.48);
      plank.position.set(0, py, 0);
      rack.add(plank);
    });
    group.add(rack);
  };

  buildShelfUnit(cx + 0.25, minZ + wallT + 0.28, 7.0, true);
  buildShelfUnit(cx + 0.25, maxZ - wallT - 0.28, 7.0, true);
  buildShelfUnit(minX + wallT + 0.28, cz, 6.8, false);

  // 7. Exposed 3D Products on Shelves & Hanging from Ceiling!
  // 7a. North Shelf: Carretilhas (bottom & middle) + Linhas de várias cores e tipos (top & middle)
  const reelColors = [0xef4444, 0x3b82f6, 0xeab308, 0x8b5cf6, 0x10b981, 0xf97316];
  const lineColors = [0xf8fafc, 0x22c55e, 0xfacc15, 0xef4444, 0xa855f7, 0x38bdf8, 0xf43f5e, 0xfb923c];

  reelColors.forEach((rc, i) => {
    const reel = buildCarretilha3D(rc, lineColors[i % lineColors.length], counterWoodMat, disposables);
    reel.position.set(minX + 2.2 + i * 1.12, floorY + 0.84, minZ + wallT + 0.28);
    reel.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.25;
    group.add(reel);
  });

  lineColors.forEach((lc, i) => {
    const spoolA = buildLineSpool3D(lc, 0x1e293b, disposables);
    spoolA.position.set(minX + 2.0 + i * 0.85, floorY + 1.38, minZ + wallT + 0.26);
    group.add(spoolA);

    const spoolB = buildLineSpool3D(lineColors[(i + 3) % lineColors.length], 0xfacc15, disposables);
    spoolB.position.set(minX + 2.0 + i * 0.85, floorY + 2.08, minZ + wallT + 0.26);
    group.add(spoolB);
  });

  // 7b. South Shelf: Peixinhos (Pixinhos) + Raias sem rabiola + Carretilhas
  const peixinhoSpecs = [
    { c: 0xfacc15, s: 0xef4444 },
    { c: 0x38bdf8, s: 0xfde047 },
    { c: 0xf43f5e, s: 0xf8fafc },
    { c: 0x4ade80, s: 0x7c3aed },
  ];
  peixinhoSpecs.forEach((ps, i) => {
    const px = buildPeixinho3D(ps.c, ps.s, bambooMat, 0.85, disposables);
    px.position.set(minX + 2.4 + i * 1.65, floorY + 1.66, maxZ - wallT - 0.24);
    px.rotation.y = Math.PI; // face into room
    px.rotation.x = -0.18;
    group.add(px);
  });

  const raiaSpecs = [
    { top: 0xef4444, bot: 0xfacc15 },
    { top: 0x2563eb, bot: 0xf8fafc },
    { top: 0x7c3aed, bot: 0x22c55e },
    { top: 0xf97316, bot: 0x0f172a },
  ];
  raiaSpecs.forEach((rs, i) => {
    const raia = buildRaia3D(rs.top, rs.bot, bambooMat, 0.85, disposables);
    raia.position.set(minX + 2.5 + i * 1.65, floorY + 2.36, maxZ - wallT - 0.24);
    raia.rotation.y = Math.PI;
    raia.rotation.x = -0.14;
    group.add(raia);
  });

  reelColors.slice(0, 5).forEach((rc, i) => {
    const reel = buildCarretilha3D(rc, lineColors[(i + 2) % lineColors.length], counterWoodMat, disposables);
    reel.position.set(minX + 2.5 + i * 1.35, floorY + 0.84, maxZ - wallT - 0.28);
    group.add(reel);
  });

  // 7c. Back Wall behind Counter: Traditional 3D Pipas & Frame-only Armação + Line Packs
  [-2.3, -0.8, 0.8, 2.3].forEach((dz, i) => {
    const wallKite = buildBrazilianKite({
      scale: 1.05,
      maxAnisotropy: maxAniso,
      frameOnly: i === 2,
    });
    wallKite.group.position.set(minX + wallT + 0.34, floorY + 2.48, cz + dz);
    wallKite.group.rotation.y = Math.PI / 2;
    wallKite.group.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
    group.add(wallKite.group);
    disposables.push(wallKite);
  });

  lineColors.slice(0, 6).forEach((lc, i) => {
    const sp = buildLineSpool3D(lc, 0xf8fafc, disposables);
    sp.position.set(minX + wallT + 0.28, floorY + 1.38, cz - 2.4 + i * 0.96);
    group.add(sp);
  });

  // 7d. Hanging Decorative Kites from Shop Ceiling (Pipas Tradicionais, Pixinhos, Raias)
  const hangingSpots = [
    { kind: 'pipa', x: cx + 1.85, z: cz - 2.3, y: ceilingY - 0.95, rotY: 0.7 },
    { kind: 'pipa', x: cx + 2.45, z: cz + 2.3, y: ceilingY - 0.88, rotY: -0.6 },
    { kind: 'pixinho', x: cx + 0.15, z: cz - 2.9, y: ceilingY - 0.98, rotY: 0.3 },
    { kind: 'raia', x: cx + 0.25, z: cz + 2.9, y: ceilingY - 0.94, rotY: -0.4 },
    { kind: 'pipa-frame', x: cx - 2.95, z: cz, y: ceilingY - 0.75, rotY: Math.PI / 2 },
  ] as const;

  for (const hs of hangingSpots) {
    // Hanging string
    const strGeo = new THREE.CylinderGeometry(0.006, 0.006, ceilingY - hs.y, 4);
    const strMesh = new THREE.Mesh(strGeo, res.darkSteelMat);
    strMesh.position.set(hs.x, (ceilingY + hs.y) * 0.5, hs.z);
    group.add(strMesh);
    disposables.push(strGeo);

    if (hs.kind === 'pipa' || hs.kind === 'pipa-frame') {
      const k = buildBrazilianKite({
        scale: 0.92,
        maxAnisotropy: maxAniso,
        frameOnly: hs.kind === 'pipa-frame',
      });
      k.group.position.set(hs.x, hs.y, hs.z);
      k.group.rotation.set(0.18, hs.rotY, 0.06);
      group.add(k.group);
      disposables.push(k);
    } else if (hs.kind === 'pixinho') {
      const p = buildPeixinho3D(0xfacc15, 0x7c3aed, bambooMat, 1.05, disposables);
      p.position.set(hs.x, hs.y, hs.z);
      p.rotation.set(0.15, hs.rotY, -0.05);
      group.add(p);
    } else {
      const r = buildRaia3D(0xef4444, 0x38bdf8, bambooMat, 1.05, disposables);
      r.position.set(hs.x, hs.y, hs.z);
      r.rotation.set(0.15, hs.rotY, 0.05);
      group.add(r);
    }
  }

  const vendorHeads: THREE.Object3D[] = [];
  const seuZe = buildShopVendorNpc(
    {
      shirtColor: 0x2563eb,
      pantsColor: 0x334155,
      skinColor: 0xc99268,
      capColor: 0xfacc15,
      hasCap: false,
      hasApron: true,
    },
    disposables,
  );
  seuZe.group.position.set(cntX - 0.95, floorY, cz);
  seuZe.group.rotation.y = -Math.PI / 2;
  group.add(seuZe.group);
  vendorHeads.push(seuZe.headGroup);

  return {
    group,
    vendorHeads,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Builds the second walkable 3D kite shop inside the elevated Favela:
 * exposed brick masonry, rustic concrete floor/counter, Brasilit awning,
 * displayed kites/carretilhas/lines, and 2 vendor NPCs behind the counter.
 */
export function buildFavelaKiteShopBuilding(
  res: SharedBuilderResources,
  castShadows: boolean,
): KiteShopBuildResult {
  const group = new THREE.Group();
  group.name = 'kite_shop_favela';
  const disposables: Array<{ dispose: () => void }> = [];
  const vendorHeads: THREE.Object3D[] = [];

  const {
    minX,
    maxX,
    minZ,
    maxZ,
    baseY,
    floorY,
    ceilingY,
    doorMinZ,
    doorMaxZ,
  } = FAVELA_SHOP_BOUNDS;
  const wX = maxX - minX;
  const dZ = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const wallT = 0.34;
  const wallH = ceilingY - baseY;

  const maxAniso = res.textures.asphaltMap.anisotropy || 4;
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xa8a196,
    map: res.textures.concreteMap,
    normalMap: res.textures.concreteNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    roughnessMap: res.textures.concreteRoughness,
  });
  const counterBrickMat = res.brickWallMat;
  const counterTopMat = new THREE.MeshStandardMaterial({
    color: 0xc28a58,
    map: res.textures.woodMap,
    normalMap: res.textures.woodNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.68,
  });
  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xc4a472,
    map: res.textures.woodMap,
    roughness: 0.78,
  });
  const shelfMat = new THREE.MeshStandardMaterial({
    color: 0x9b6d46,
    map: res.textures.woodMap,
    normalMap: res.textures.woodNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
  });
  const gateGrillMat = new THREE.MeshStandardMaterial({
    color: 0x26303d,
    normalMap: res.textures.metalDoorNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.46,
    roughnessMap: res.textures.metalDoorRoughness,
    metalness: 0.62,
  });
  disposables.push(floorMat, counterTopMat, bambooMat, shelfMat, gateGrillMat);

  // 1. Concrete Foundation & Floor Slab + Entry Step Ramp
  const floor = new THREE.Mesh(res.unitBoxGeo, floorMat);
  floor.scale.set(wX, 0.36, dZ);
  floor.position.set(cx, floorY - 0.18, cz);
  floor.receiveShadow = true;
  group.add(floor);

  const ramp = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  ramp.scale.set(1.8, 0.24, doorMaxZ - doorMinZ + 0.5);
  ramp.position.set(maxX + 0.85, baseY + 0.05, (doorMinZ + doorMaxZ) * 0.5);
  ramp.receiveShadow = true;
  group.add(ramp);

  // 2. Exposed Brick Walls + Concrete Corner Columns
  const addWall = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(res.unitBoxGeo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = castShadows;
    m.receiveShadow = true;
    group.add(m);
  };

  // Back wall (West) - raw brick inside & out
  addWall(minX + wallT * 0.5, baseY + wallH * 0.5, cz, wallT, wallH, dZ, res.brickWallMat);
  // North & South walls
  addWall(cx, baseY + wallH * 0.5, minZ + wallT * 0.5, wX, wallH, wallT, res.brickWallMat);
  addWall(cx, baseY + wallH * 0.5, maxZ - wallT * 0.5, wX, wallH, wallT, res.brickWallMat);

  // Front Wall Wings (+X) + Open Doorway + Rolled Shutter
  const northWingLen = doorMinZ - minZ;
  addWall(maxX - wallT * 0.5, baseY + wallH * 0.5, minZ + northWingLen * 0.5, wallT, wallH, northWingLen, res.brickWallMat);
  const southWingLen = maxZ - doorMaxZ;
  addWall(maxX - wallT * 0.5, baseY + wallH * 0.5, doorMaxZ + southWingLen * 0.5, wallT, wallH, southWingLen, res.brickWallMat);

  const doorW = doorMaxZ - doorMinZ;
  const doorH = 2.95;
  addWall(maxX - wallT * 0.5, baseY + (wallH + doorH) * 0.5, (doorMinZ + doorMaxZ) * 0.5, wallT, wallH - doorH, doorW, res.brickWallMat);

  const shutterDrum = new THREE.Mesh(res.unitBoxGeo, gateGrillMat);
  shutterDrum.scale.set(0.32, 0.34, doorW + 0.25);
  shutterDrum.position.set(maxX + 0.08, baseY + doorH + 0.14, (doorMinZ + doorMaxZ) * 0.5);
  group.add(shutterDrum);

  // Corner concrete pillars for authentic favela structural columns
  [
    [minX + 0.16, minZ + 0.16],
    [minX + 0.16, maxZ - 0.16],
    [maxX - 0.16, minZ + 0.16],
    [maxX - 0.16, maxZ - 0.16],
  ].forEach(([px, pz]) => {
    addWall(px, baseY + wallH * 0.5, pz, 0.36, wallH, 0.36, res.concreteMat);
  });

  // Front window openings with dark grill frames
  [minZ + northWingLen * 0.5, doorMaxZ + southWingLen * 0.5].forEach((wz) => {
    const frame = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    frame.scale.set(0.16, 1.32, 1.82);
    frame.position.set(maxX + 0.04, baseY + 1.85, wz);
    group.add(frame);

    const glass = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
    glass.scale.set(0.08, 1.12, 1.62);
    glass.position.set(maxX + 0.09, baseY + 1.85, wz);
    group.add(glass);
  });

  // 3. Upper Brick Floor & Open Laje Roof + Caixa d'Água
  const laje1 = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  laje1.scale.set(wX + 0.25, 0.24, dZ + 0.25);
  laje1.position.set(cx, ceilingY + 0.12, cz);
  laje1.castShadow = castShadows;
  laje1.receiveShadow = true;
  group.add(laje1);

  const upperH = 3.2;
  const upperBody = new THREE.Mesh(res.unitBoxGeo, res.brickWallMat);
  upperBody.scale.set(wX, upperH, dZ);
  upperBody.position.set(cx, ceilingY + 0.24 + upperH * 0.5, cz);
  upperBody.castShadow = castShadows;
  group.add(upperBody);

  const roofY = ceilingY + 0.24 + upperH;
  const topSlab = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  topSlab.scale.set(wX + 0.32, 0.2, dZ + 0.32);
  topSlab.position.set(cx, roofY + 0.1, cz);
  group.add(topSlab);

  const tankStand = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  tankStand.scale.set(1.25, 0.55, 1.25);
  tankStand.position.set(cx - 1.3, roofY + 0.45, cz - 1.4);
  group.add(tankStand);

  const tank = new THREE.Mesh(res.tankBodyGeo, res.waterTankBlueMat);
  tank.position.set(cx - 1.3, roofY + 0.72, cz - 1.4);
  group.add(tank);

  // Corrugated Brasilit Awning + Favela Shop Sign
  const awning = new THREE.Mesh(res.unitBoxGeo, res.brasilitMat);
  awning.scale.set(1.65, 0.09, dZ * 0.84);
  awning.position.set(maxX + 0.75, baseY + 3.18, cz);
  awning.rotation.z = -0.22;
  group.add(awning);

  const signGeo = new THREE.PlaneGeometry(5.3, 1.48);
  const signMat = new THREE.MeshStandardMaterial({
    map: res.textures.favelaShopSignMap,
    roughness: 0.45,
    metalness: 0.05,
  });
  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.rotation.y = Math.PI / 2;
  signMesh.position.set(maxX + 0.14, ceilingY + 0.65, cz);
  group.add(signMesh);
  disposables.push(signGeo, signMat);

  // 4. Warm Interior Lighting
  if (castShadows) {
    const shopLight = new THREE.PointLight(0xffedd5, 3.4, 15, 1.3);
    shopLight.position.set(cx + 0.6, ceilingY - 0.55, cz);
    group.add(shopLight);
  }
  [cz - 2.1, cz + 2.1].forEach((lz) => {
    const fixture = new THREE.Mesh(res.unitBoxGeo, res.lampBulbMat);
    fixture.scale.set(1.3, 0.08, 0.24);
    fixture.position.set(cx + 0.5, ceilingY - 0.06, lz);
    group.add(fixture);
  });

  // 5. Rustic Brick & Wood Service Counter (Balcão)
  const cntX = (FAVELA_SHOP_COUNTER.minX + FAVELA_SHOP_COUNTER.maxX) * 0.5;
  const cntZ = (FAVELA_SHOP_COUNTER.minZ + FAVELA_SHOP_COUNTER.maxZ) * 0.5;
  const cntW = FAVELA_SHOP_COUNTER.maxX - FAVELA_SHOP_COUNTER.minX;
  const cntD = FAVELA_SHOP_COUNTER.maxZ - FAVELA_SHOP_COUNTER.minZ;

  const counterBody = new THREE.Mesh(res.unitBoxGeo, counterBrickMat);
  counterBody.scale.set(cntW - 0.08, FAVELA_SHOP_COUNTER.height - 0.08, cntD - 0.08);
  counterBody.position.set(cntX, floorY + (FAVELA_SHOP_COUNTER.height - 0.08) * 0.5, cntZ);
  counterBody.castShadow = castShadows;
  counterBody.receiveShadow = true;
  group.add(counterBody);

  const counterTop = new THREE.Mesh(res.unitBoxGeo, counterTopMat);
  counterTop.scale.set(cntW + 0.14, 0.09, cntD + 0.14);
  counterTop.position.set(cntX, floorY + FAVELA_SHOP_COUNTER.height - 0.03, cntZ);
  group.add(counterTop);

  // Counter products
  const counterKite = buildBrazilianKite({ scale: 0.72, maxAnisotropy: maxAniso });
  counterKite.group.position.set(cntX + 0.18, floorY + FAVELA_SHOP_COUNTER.height + 0.26, cntZ - 1.25);
  counterKite.group.rotation.set(-0.35, Math.PI * 0.45, 0.08);
  group.add(counterKite.group);
  disposables.push(counterKite);

  const counterReel = buildCarretilha3D(0x22c55e, 0xfacc15, shelfMat, disposables);
  counterReel.position.set(cntX + 0.12, floorY + FAVELA_SHOP_COUNTER.height + 0.17, cntZ + 0.35);
  counterReel.rotation.z = 0.35;
  group.add(counterReel);

  [0xef4444, 0xf8fafc, 0x38bdf8].forEach((col, i) => {
    const spool = buildLineSpool3D(col, 0x0f172a, disposables);
    spool.position.set(cntX - 0.05, floorY + FAVELA_SHOP_COUNTER.height, cntZ + 1.1 + i * 0.26);
    group.add(spool);
  });

  // 6. Wall Shelves & Exposed Inventory
  const buildShelfUnit = (x: number, z: number, len: number, alongX: boolean) => {
    const rack = new THREE.Group();
    rack.position.set(x, floorY, z);
    if (!alongX) rack.rotation.y = Math.PI / 2;
    [-len * 0.48, len * 0.48].forEach((ux) => {
      const post = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
      post.scale.set(0.08, 2.35, 0.46);
      post.position.set(ux, 1.175, 0);
      rack.add(post);
    });
    [0.65, 1.35, 2.05].forEach((py) => {
      const plank = new THREE.Mesh(res.unitBoxGeo, shelfMat);
      plank.scale.set(len, 0.06, 0.48);
      plank.position.set(0, py, 0);
      rack.add(plank);
    });
    group.add(rack);
  };

  buildShelfUnit(cx + 0.25, minZ + wallT + 0.28, 7.0, true);
  buildShelfUnit(cx + 0.25, maxZ - wallT - 0.28, 7.0, true);
  buildShelfUnit(minX + wallT + 0.28, cz, 6.8, false);

  const reelColors = [0xf97316, 0x22c55e, 0xeab308, 0xef4444, 0x38bdf8, 0xa855f7];
  const lineColors = [0xf8fafc, 0xfacc15, 0xef4444, 0x22c55e, 0x38bdf8, 0xf43f5e, 0xa855f7, 0xfb923c];

  reelColors.forEach((rc, i) => {
    const reel = buildCarretilha3D(rc, lineColors[i % lineColors.length], shelfMat, disposables);
    reel.position.set(minX + 2.2 + i * 1.12, floorY + 0.84, minZ + wallT + 0.28);
    reel.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.25;
    group.add(reel);
  });

  lineColors.forEach((lc, i) => {
    const spA = buildLineSpool3D(lc, 0x1e293b, disposables);
    spA.position.set(minX + 2.0 + i * 0.85, floorY + 1.38, minZ + wallT + 0.26);
    group.add(spA);

    const spB = buildLineSpool3D(lineColors[(i + 2) % lineColors.length], 0xf97316, disposables);
    spB.position.set(minX + 2.0 + i * 0.85, floorY + 2.08, minZ + wallT + 0.26);
    group.add(spB);
  });

  [
    { c: 0x38bdf8, s: 0xfacc15 },
    { c: 0x4ade80, s: 0xef4444 },
    { c: 0xf43f5e, s: 0xf8fafc },
    { c: 0xf97316, s: 0x0f172a },
  ].forEach((ps, i) => {
    const px = buildPeixinho3D(ps.c, ps.s, bambooMat, 0.85, disposables);
    px.position.set(minX + 2.3 + i * 1.65, floorY + 1.66, maxZ - wallT - 0.24);
    px.rotation.y = Math.PI;
    px.rotation.x = -0.18;
    group.add(px);
  });

  [
    { top: 0x22c55e, bot: 0x16a34a },
    { top: 0xef4444, bot: 0xfacc15 },
    { top: 0x7c3aed, bot: 0x38bdf8 },
    { top: 0xf97316, bot: 0xf8fafc },
  ].forEach((rs, i) => {
    const raia = buildRaia3D(rs.top, rs.bot, bambooMat, 0.88, disposables);
    raia.position.set(minX + 2.4 + i * 1.65, floorY + 2.36, maxZ - wallT - 0.24);
    raia.rotation.y = Math.PI;
    raia.rotation.x = -0.14;
    group.add(raia);
  });

  [-2.3, -0.8, 0.8, 2.3].forEach((dz, i) => {
    const wallKite = buildBrazilianKite({
      scale: 1.05,
      maxAnisotropy: maxAniso,
      frameOnly: i === 1,
    });
    wallKite.group.position.set(minX + wallT + 0.34, floorY + 2.48, cz + dz);
    wallKite.group.rotation.y = Math.PI / 2;
    wallKite.group.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
    group.add(wallKite.group);
    disposables.push(wallKite);
  });

  // Hanging kites from Favela shop ceiling
  [
    { kind: 'raia', x: cx + 1.8, z: cz - 2.0, y: ceilingY - 0.9, rotY: 0.5 },
    { kind: 'pixinho', x: cx + 2.1, z: cz + 2.1, y: ceilingY - 0.85, rotY: -0.5 },
    { kind: 'pipa', x: cx - 0.2, z: cz + 2.3, y: ceilingY - 0.95, rotY: 0.25 },
  ].forEach((hs) => {
    const strGeo = new THREE.CylinderGeometry(0.006, 0.006, ceilingY - hs.y, 4);
    const strMesh = new THREE.Mesh(strGeo, res.darkSteelMat);
    strMesh.position.set(hs.x, (ceilingY + hs.y) * 0.5, hs.z);
    group.add(strMesh);
    disposables.push(strGeo);

    if (hs.kind === 'pipa') {
      const k = buildBrazilianKite({ scale: 0.9, maxAnisotropy: maxAniso });
      k.group.position.set(hs.x, hs.y, hs.z);
      k.group.rotation.set(0.16, hs.rotY, 0.05);
      group.add(k.group);
      disposables.push(k);
    } else if (hs.kind === 'pixinho') {
      const p = buildPeixinho3D(0x38bdf8, 0xfacc15, bambooMat, 1.05, disposables);
      p.position.set(hs.x, hs.y, hs.z);
      p.rotation.set(0.15, hs.rotY, -0.05);
      group.add(p);
    } else {
      const r = buildRaia3D(0x22c55e, 0xfacc15, bambooMat, 1.05, disposables);
      r.position.set(hs.x, hs.y, hs.z);
      r.rotation.set(0.15, hs.rotY, 0.05);
      group.add(r);
    }
  });

  // 7. Two Vendor NPCs standing behind the counter
  const vendorA = buildShopVendorNpc(
    {
      shirtColor: 0xf97316,
      pantsColor: 0x1e293b,
      skinColor: 0x8d5a3b,
      capColor: 0x22c55e,
      hasCap: true,
    },
    disposables,
  );
  vendorA.group.position.set(cntX - 0.95, floorY, cz - 1.15);
  vendorA.group.rotation.y = -Math.PI / 2;
  group.add(vendorA.group);
  vendorHeads.push(vendorA.headGroup);

  const vendorB = buildShopVendorNpc(
    {
      shirtColor: 0xfacc15,
      pantsColor: 0x0f172a,
      skinColor: 0xc68b5e,
      capColor: 0xef4444,
      hasCap: false,
      hasApron: true,
    },
    disposables,
  );
  vendorB.group.position.set(cntX - 0.92, floorY, cz + 1.15);
  vendorB.group.rotation.y = -Math.PI / 2 - 0.18;
  group.add(vendorB.group);
  vendorHeads.push(vendorB.headGroup);

  return {
    group,
    vendorHeads,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
