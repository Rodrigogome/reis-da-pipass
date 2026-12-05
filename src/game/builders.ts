import * as THREE from 'three';
import {
  applyBoxWorldUvAndWeathering,
  naturalizeArchitecturalColor,
  naturalizeFabricColor,
} from './materialShaders';
import {
  createCurvedPalmFrondGeo,
  createLeafClusterGeo,
  createOrganicTreeTrunkGeo,
  createSculptedRockGeo,
} from './organicMeshes';
import type { ProceduralTextureSet } from './textures';
import type {
  HouseSpec,
  PoleSpec,
  RoadSegmentSpec,
  TreeSpec,
  WallSpec,
  WoodenLadderSpec,
  WorldPropSpec,
} from './types';
import { surfaceHeightAt, terrainHeightAt } from './worldLayout';

export interface SharedBuilderResources {
  textures: ProceduralTextureSet;
  concreteMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  whiteSteelMat: THREE.MeshStandardMaterial;
  ceramicMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  waterTankBlueMat: THREE.MeshStandardMaterial;
  clayTileMat: THREE.MeshStandardMaterial;
  brasilitMat: THREE.MeshStandardMaterial;
  brickWallMat: THREE.MeshStandardMaterial;
  glassWindowMat: THREE.MeshStandardMaterial;
  woodBenchMat: THREE.MeshStandardMaterial;
  ladderWoodMat: THREE.MeshStandardMaterial;
  barkMat: THREE.MeshStandardMaterial;
  palmTrunkMat: THREE.MeshStandardMaterial;
  foliageDetailMap: THREE.CanvasTexture;
  foliageBumpMap: THREE.CanvasTexture;
  contactShadowGeo: THREE.PlaneGeometry;
  contactShadowMat: THREE.MeshBasicMaterial;
  wallMats: Map<string, THREE.MeshStandardMaterial>;
  accentMats: Map<string, THREE.MeshStandardMaterial>;
  unitBoxGeo: THREE.BoxGeometry;
  gableGeo: THREE.BufferGeometry;
  poleGeo: THREE.CylinderGeometry;
  tankBodyGeo: THREE.LatheGeometry;
  dispose: () => void;
}

/**
 * Unit triangular gable wedge (oitão) spanning X in [-0.5, 0.5], Y in [0, 1], Z in [-0.5, 0.5]
 * with ridge peak at (y = 1, z = 0) so colonial roof gable ends close solidly.
 */
function createUnitGableGeo(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Left face (-X = -0.5)
    -0.5, 0, -0.5,  -0.5, 0, 0.5,  -0.5, 1, 0,
    // Right face (+X = +0.5)
     0.5, 0,  0.5,   0.5, 0, -0.5,  0.5, 1, 0,
    // Front slope (+Z -> peak)
    -0.5, 0, 0.5,    0.5, 0, 0.5,   0.5, 1, 0,
    -0.5, 0, 0.5,    0.5, 1, 0,    -0.5, 1, 0,
    // Back slope (-Z -> peak)
     0.5, 0, -0.5,  -0.5, 0, -0.5, -0.5, 1, 0,
     0.5, 0, -0.5,  -0.5, 1, 0,     0.5, 1, 0,
    // Bottom cap (y = 0)
    -0.5, 0, -0.5,   0.5, 0, -0.5,  0.5, 0, 0.5,
    -0.5, 0, -0.5,   0.5, 0, 0.5,  -0.5, 0, 0.5,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function computeCornerPlinthMetrics(spec: HouseSpec): { plinthH: number; plinthCenterY: number } {
  const cos = Math.cos(spec.rotationY);
  const sin = Math.sin(spec.rotationY);
  const hw = spec.width * 0.5 + 0.15;
  const hd = spec.depth * 0.5 + 0.15;
  let minTerrain = spec.baseY;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = sx * hw;
      const lz = sz * hd;
      const wx = spec.x + lx * cos + lz * sin;
      const wz = spec.z - lx * sin + lz * cos;
      minTerrain = Math.min(minTerrain, terrainHeightAt(wx, wz));
    }
  }
  const topLocalY = 0.24;
  const bottomLocalY = Math.min(-0.85, minTerrain - spec.baseY - 1.55);
  const plinthH = Math.max(1.1, topLocalY - bottomLocalY);
  const plinthCenterY = topLocalY - plinthH * 0.5;
  return { plinthH, plinthCenterY };
}

export function createSharedResources(textures: ProceduralTextureSet): SharedBuilderResources {
  const concreteMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xd0cac0,
      map: textures.concreteMap,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      roughnessMap: textures.concreteRoughness,
      metalness: 0.02,
    }),
    { metersPerTile: 3.4, weatheringStrength: 0.22, worldVariation: 0.08, cacheKey: 'box-concrete-v1' },
  );

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x333a42,
    roughness: 0.44,
    metalness: 0.72,
  });

  const whiteSteelMat = new THREE.MeshStandardMaterial({
    color: 0xdfe4ea,
    roughness: 0.38,
    metalness: 0.58,
  });

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xe3dcd0,
    roughness: 0.26,
    metalness: 0.04,
  });

  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffd175,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.08,
  });

  const waterTankBlueMat = new THREE.MeshStandardMaterial({
    color: 0x1d6598,
    roughness: 0.44,
    metalness: 0.04,
  });

  const clayTileMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.clayTileMap,
      normalMap: textures.clayTileNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.82,
      roughnessMap: textures.clayTileRoughness,
      metalness: 0.02,
    }),
    { metersPerTile: 2.6, weatheringStrength: 0.14, worldVariation: 0.10, cacheKey: 'box-claytile-v1' },
  );

  const brasilitMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.brasilitMap,
      normalMap: textures.brasilitNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.78,
      roughnessMap: textures.brasilitRoughness,
      metalness: 0.06,
    }),
    { metersPerTile: 2.2, weatheringStrength: 0.18, worldVariation: 0.09, cacheKey: 'box-brasilit-v1' },
  );

  const brickWallMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.brickMap,
      normalMap: textures.brickNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.90,
      roughnessMap: textures.brickRoughness,
      metalness: 0.01,
    }),
    { metersPerTile: 2.5, weatheringStrength: 0.28, worldVariation: 0.11, cacheKey: 'box-brick-v1' },
  );

  const glassWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.windowMap,
    roughness: 1.0,
    roughnessMap: textures.windowRoughness,
    metalness: 0.22,
    envMapIntensity: 1.35,
  });

  const woodBenchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodMap,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.82,
    metalness: 0.02,
  });

  const ladderWoodMat = new THREE.MeshStandardMaterial({
    color: 0xdbb384,
    map: textures.woodMap,
    normalMap: textures.woodNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.84,
    metalness: 0.02,
  });

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barkMap,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.94,
    metalness: 0.0,
  });

  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: 0xcabaa5,
    map: textures.barkMap,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.90,
    metalness: 0.0,
  });

  const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });

  const wallMats = new Map<string, THREE.MeshStandardMaterial>();
  const accentMats = new Map<string, THREE.MeshStandardMaterial>();

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const gableGeo = createUnitGableGeo();
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, 8.6, 10);

  // Lathed Fortlev-style Caixa d'Água profile
  const tankPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.60, 0.25),
    new THREE.Vector2(0.58, 0.30),
    new THREE.Vector2(0.64, 0.72),
    new THREE.Vector2(0.68, 0.85),
    new THREE.Vector2(0.68, 0.92),
    new THREE.Vector2(0.52, 0.98),
    new THREE.Vector2(0.52, 1.06),
    new THREE.Vector2(0.0, 1.08),
  ];
  const tankBodyGeo = new THREE.LatheGeometry(tankPoints, 14);

  return {
    textures,
    concreteMat,
    darkSteelMat,
    whiteSteelMat,
    ceramicMat,
    lampBulbMat,
    waterTankBlueMat,
    clayTileMat,
    brasilitMat,
    brickWallMat,
    glassWindowMat,
    woodBenchMat,
    ladderWoodMat,
    barkMat,
    palmTrunkMat,
    foliageDetailMap: textures.foliageMap,
    foliageBumpMap: textures.foliageBump,
    contactShadowGeo,
    contactShadowMat,
    wallMats,
    accentMats,
    unitBoxGeo,
    gableGeo,
    poleGeo,
    tankBodyGeo,
    dispose: () => {
      concreteMat.dispose();
      darkSteelMat.dispose();
      whiteSteelMat.dispose();
      ceramicMat.dispose();
      lampBulbMat.dispose();
      waterTankBlueMat.dispose();
      clayTileMat.dispose();
      brasilitMat.dispose();
      brickWallMat.dispose();
      glassWindowMat.dispose();
      woodBenchMat.dispose();
      ladderWoodMat.dispose();
      barkMat.dispose();
      palmTrunkMat.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      wallMats.forEach((m) => m.dispose());
      accentMats.forEach((m) => m.dispose());
      unitBoxGeo.dispose();
      gableGeo.dispose();
      poleGeo.dispose();
      tankBodyGeo.dispose();
    },
  };
}

function getWallMat(res: SharedBuilderResources, hex: string): THREE.MeshStandardMaterial {
  const natHex = naturalizeArchitecturalColor(hex);
  let mat = res.wallMats.get(natHex);
  if (!mat) {
    mat = applyBoxWorldUvAndWeathering(
      new THREE.MeshStandardMaterial({
        color: natHex,
        map: res.textures.plasterMap,
        normalMap: res.textures.plasterNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.88,
        roughnessMap: res.textures.plasterRoughness,
        metalness: 0.02,
      }),
      { metersPerTile: 3.6, weatheringStrength: 0.24, worldVariation: 0.08, cacheKey: 'box-plaster-v1' },
    );
    res.wallMats.set(natHex, mat);
  }
  return mat;
}

function getAccentMat(res: SharedBuilderResources, hex: string): THREE.MeshStandardMaterial {
  const natHex = naturalizeArchitecturalColor(hex, 0, 0.72);
  let mat = res.accentMats.get(natHex);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: natHex,
      map: res.textures.metalDoorMap,
      normalMap: res.textures.metalDoorNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.78,
      roughnessMap: res.textures.metalDoorRoughness,
      metalness: 0.16,
    });
    res.accentMats.set(natHex, mat);
  }
  return mat;
}

/**
 * Composite 7-14 part Brazilian House Group (plinth, main facade, trim/windows, metal gate,
 * pitched/laje/platibanda roof, balcony with balusters, blue caixa d'água, optional shop sign & awning).
 */
export function buildBrazilianHouse(
  spec: HouseSpec,
  res: SharedBuilderResources,
  castShadows: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, spec.baseY, spec.z);
  group.rotation.y = spec.rotationY;

  const w = spec.width;
  const d = spec.depth;
  const storyH = spec.height;
  const totalH = storyH * spec.stories;

  const wallMat = spec.isBrickExposed ? res.brickWallMat : getWallMat(res, spec.wallColor);
  const trimMat = getWallMat(res, spec.trimColor);
  const accentMat = getAccentMat(res, spec.accentColor);

  // 1. Concrete Foundation Plinth (alicerce) — anchored deep on hillsides
  const { plinthH, plinthCenterY } = computeCornerPlinthMetrics(spec);
  const plinth = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
  plinth.scale.set(w + 0.28, plinthH, d + 0.28);
  plinth.position.y = plinthCenterY;
  plinth.receiveShadow = true;
  plinth.castShadow = castShadows;
  group.add(plinth);

  // 2. Primary Body Volume (favela_mista supports plastered 1st floor + brick upper floor)
  if (spec.styleVariant === 'favela_mista' && spec.stories >= 2) {
    const lowerBody = new THREE.Mesh(res.unitBoxGeo, getWallMat(res, spec.wallColor));
    lowerBody.scale.set(w, storyH, d);
    lowerBody.position.y = storyH * 0.5 + 0.2;
    lowerBody.castShadow = castShadows;
    lowerBody.receiveShadow = true;
    group.add(lowerBody);

    const upperH = totalH - storyH;
    const upperBody = new THREE.Mesh(res.unitBoxGeo, res.brickWallMat);
    upperBody.scale.set(w, upperH, d);
    upperBody.position.y = storyH + upperH * 0.5 + 0.2;
    upperBody.castShadow = castShadows;
    upperBody.receiveShadow = true;
    group.add(upperBody);
  } else {
    const body = new THREE.Mesh(res.unitBoxGeo, wallMat);
    body.scale.set(w, totalH, d);
    body.position.y = totalH / 2 + 0.2;
    body.castShadow = castShadows;
    body.receiveShadow = true;
    group.add(body);
  }

  // 3. Floor Band(s) — only between multi-story floors (no band bisecting 1-story houses!)
  for (let s = 1; s < spec.stories; s++) {
    const band = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    band.scale.set(w + 0.16, 0.22, d + 0.16);
    band.position.y = storyH * s + 0.2;
    band.castShadow = castShadows;
    group.add(band);
  }

  // 4. Front Gate / Doorway (Portão de Ferro) on +Z front face
  const gateW = spec.isShop ? w * 0.45 : 1.75;
  const gateH = 2.25;
  const gateFrame = new THREE.Mesh(res.unitBoxGeo, trimMat);
  gateFrame.scale.set(gateW + 0.22, gateH + 0.14, 0.14);
  gateFrame.position.set(-w * 0.22, gateH / 2 + 0.2, d / 2 + 0.04);
  group.add(gateFrame);

  const gatePanel = new THREE.Mesh(res.unitBoxGeo, accentMat);
  gatePanel.scale.set(gateW, gateH, 0.10);
  gatePanel.position.set(-w * 0.22, gateH / 2 + 0.2, d / 2 + 0.09);
  group.add(gatePanel);

  // 5. Recessed Windows with Frames & Sills
  for (let s = 0; s < spec.stories; s++) {
    const wy = s * storyH + storyH * 0.56 + 0.2;
    const winPositions = s === 0 ? [w * 0.24] : [-w * 0.25, w * 0.24];
    for (const wx of winPositions) {
      const frame = new THREE.Mesh(res.unitBoxGeo, trimMat);
      frame.scale.set(1.38, 1.08, 0.14);
      frame.position.set(wx, wy, d / 2 + 0.03);
      group.add(frame);

      const pane = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
      pane.scale.set(1.16, 0.86, 0.10);
      pane.position.set(wx, wy, d / 2 + 0.08);
      group.add(pane);
    }

    const sideWin = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
    sideWin.scale.set(0.12, 0.9, 1.2);
    sideWin.position.set(w / 2 + 0.03, wy, 0);
    group.add(sideWin);
  }

  // 6. Roof Structure (Laje / Platibanda / Colonial Pitched + Gable / Brasilit)
  const roofY = totalH + 0.2;
  if (spec.roofStyle === 'laje' || spec.roofStyle === 'platibanda') {
    const slab = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    slab.scale.set(w + 0.36, 0.22, d + 0.36);
    slab.position.y = roofY + 0.11;
    slab.castShadow = castShadows;
    slab.receiveShadow = true;
    group.add(slab);

    const parapetH = spec.roofStyle === 'platibanda' ? 0.92 : 0.55;
    const pMat = spec.roofStyle === 'platibanda' ? trimMat : wallMat;
    const side = spec.isWalkableLaje ? (spec.ladderSide ?? 'front') : null;
    if (side !== 'front') {
      const pFront = new THREE.Mesh(res.unitBoxGeo, pMat);
      pFront.scale.set(w + 0.22, parapetH, 0.18);
      pFront.position.set(0, roofY + 0.22 + parapetH / 2, d / 2);
      group.add(pFront);
    }
    if (side !== 'back') {
      const pBack = new THREE.Mesh(res.unitBoxGeo, pMat);
      pBack.scale.set(w + 0.22, parapetH, 0.18);
      pBack.position.set(0, roofY + 0.22 + parapetH / 2, -d / 2);
      group.add(pBack);
    }
    if (side !== 'left') {
      const pLeft = new THREE.Mesh(res.unitBoxGeo, pMat);
      pLeft.scale.set(0.18, parapetH, d);
      pLeft.position.set(-w / 2, roofY + 0.22 + parapetH / 2, 0);
      group.add(pLeft);
    }
    if (side !== 'right') {
      const pRight = new THREE.Mesh(res.unitBoxGeo, pMat);
      pRight.scale.set(0.18, parapetH, d);
      pRight.position.set(w / 2, roofY + 0.22 + parapetH / 2, 0);
      group.add(pRight);
    }
  } else if (spec.roofStyle === 'colonial') {
    const slopeAngle = 0.34;
    const slopeHalfD = (d / 2 + 0.55) / Math.cos(slopeAngle);
    const roofPeak = Math.tan(slopeAngle) * (d / 2 + 0.28);

    const frontSlope = new THREE.Mesh(res.unitBoxGeo, res.clayTileMat);
    frontSlope.scale.set(w + 0.72, 0.16, slopeHalfD);
    frontSlope.position.set(0, roofY + roofPeak * 0.5 + 0.04, d / 4 + 0.14);
    frontSlope.rotation.x = slopeAngle;
    frontSlope.castShadow = castShadows;
    frontSlope.receiveShadow = true;
    group.add(frontSlope);

    const backSlope = new THREE.Mesh(res.unitBoxGeo, res.clayTileMat);
    backSlope.scale.set(w + 0.72, 0.16, slopeHalfD);
    backSlope.position.set(0, roofY + roofPeak * 0.5 + 0.04, -(d / 4 + 0.14));
    backSlope.rotation.x = -slopeAngle;
    backSlope.castShadow = castShadows;
    backSlope.receiveShadow = true;
    group.add(backSlope);

    const ridge = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    ridge.scale.set(w + 0.76, 0.2, 0.26);
    ridge.position.set(0, roofY + roofPeak + 0.05, 0);
    group.add(ridge);

    for (const gx of [-w / 2 + 0.09, w / 2 - 0.09]) {
      const gable = new THREE.Mesh(res.gableGeo, wallMat);
      gable.scale.set(0.22, roofPeak, d);
      gable.position.set(gx, roofY - 0.02, 0);
      gable.castShadow = castShadows;
      group.add(gable);
    }
  } else {
    // Non-clipping elevated single-pitch Brasilit roof
    const liftY = roofY + Math.sin(0.12) * (d * 0.5 + 0.35) + 0.12;
    const slab = new THREE.Mesh(res.unitBoxGeo, res.brasilitMat);
    slab.scale.set(w + 0.65, 0.12, d + 0.75);
    slab.position.set(0, liftY, 0);
    slab.rotation.x = 0.12;
    slab.castShadow = castShadows;
    slab.receiveShadow = true;
    group.add(slab);

    const topSupport = new THREE.Mesh(res.unitBoxGeo, wallMat);
    topSupport.scale.set(w, Math.max(0.28, Math.sin(0.12) * d * 0.9), 0.28);
    topSupport.position.set(0, roofY + 0.16, -d * 0.45);
    group.add(topSupport);
  }

  // 7. Optional Upper-Floor Balcony (sacada com grade metálica completa)
  if (spec.hasBalcony && spec.stories >= 2) {
    const balcFloor = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    balcFloor.scale.set(w * 0.52, 0.16, 1.15);
    balcFloor.position.set(w * 0.18, storyH + 0.2, d / 2 + 0.55);
    balcFloor.castShadow = castShadows;
    group.add(balcFloor);

    const railTop = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
    railTop.scale.set(w * 0.52, 0.07, 0.07);
    railTop.position.set(w * 0.18, storyH + 1.1, d / 2 + 1.08);
    group.add(railTop);

    for (let k = 0; k < 4; k++) {
      const px = w * 0.18 + ((k / 3) - 0.5) * w * 0.48;
      const post = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
      post.scale.set(0.06, 0.88, 0.06);
      post.position.set(px, storyH + 0.66, d / 2 + 1.08);
      group.add(post);
    }
  }

  // 8. Optional Shop Awning & Painted Sign (Mercearia & Pipas do Seu Zé)
  if (spec.hasAwning || spec.isShop) {
    const awning = new THREE.Mesh(res.unitBoxGeo, accentMat);
    awning.scale.set(w * 0.78, 0.1, 1.35);
    awning.position.set(0, 2.85, d / 2 + 0.62);
    awning.rotation.x = 0.24;
    awning.castShadow = castShadows;
    group.add(awning);
  }

  if (spec.isShop) {
    const signGeo = new THREE.PlaneGeometry(4.6, 1.4);
    const signMat = new THREE.MeshStandardMaterial({
      map: res.textures.shopSignMap,
      roughness: 0.45,
      metalness: 0.05,
    });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(0, storyH + 0.55, d / 2 + 0.12);
    group.add(signMesh);
  }

  // 9. Iconic Blue Water Tank (Caixa d'Água) on Roof
  if (spec.hasWaterTank) {
    const tankBaseY =
      spec.roofStyle === 'laje' || spec.roofStyle === 'platibanda'
        ? roofY + 0.22
        : roofY + (spec.roofStyle === 'colonial' ? 0.68 : 0.48);

    const stand = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    stand.scale.set(1.25, 0.55, 1.25);
    stand.position.set(-w * 0.22, tankBaseY + 0.27, -d * 0.18);
    group.add(stand);

    const tank = new THREE.Mesh(res.tankBodyGeo, res.waterTankBlueMat);
    tank.position.set(-w * 0.22, tankBaseY + 0.55, -d * 0.18);
    tank.castShadow = castShadows;
    group.add(tank);
  }

  return group;
}

interface InstanceTransformItem {
  matrix: THREE.Matrix4;
  colorHex?: string;
}

function createInstancedLayer(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: InstanceTransformItem[],
  castShadow: boolean,
  receiveShadow: boolean,
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  const tmpColor = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    mesh.setMatrixAt(i, items[i].matrix);
    if (items[i].colorHex) {
      tmpColor.set(items[i].colorHex!);
      mesh.setColorAt(i, tmpColor);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  return mesh;
}

/**
 * Packs 300+ diverse residential Bairro & Favela houses into batched InstancedMeshes
 * with slope-grounded foundations, sealed gables, multi-volume variants, and realistic textures.
 */
export function buildInstancedNeighborhoodHouses(
  houses: HouseSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();

  const plasterMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: res.textures.plasterMap,
      normalMap: res.textures.plasterNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      roughnessMap: res.textures.plasterRoughness,
      metalness: 0.02,
    }),
    { metersPerTile: 3.6, weatheringStrength: 0.26, worldVariation: 0.09, cacheKey: 'box-plaster-inst-v1' },
  );
  const accentInstMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: res.textures.metalDoorMap,
      normalMap: res.textures.metalDoorNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.76,
      roughnessMap: res.textures.metalDoorRoughness,
      metalness: 0.16,
    }),
    { metersPerTile: 2.1, weatheringStrength: 0.14, worldVariation: 0.06, cacheKey: 'box-accent-inst-v1' },
  );

  const concreteItems: InstanceTransformItem[] = [];
  const brickItems: InstanceTransformItem[] = [];
  const plasterItems: InstanceTransformItem[] = [];
  const brickGableItems: InstanceTransformItem[] = [];
  const plasterGableItems: InstanceTransformItem[] = [];
  const accentItems: InstanceTransformItem[] = [];
  const clayRoofItems: InstanceTransformItem[] = [];
  const brasilitItems: InstanceTransformItem[] = [];
  const glassItems: InstanceTransformItem[] = [];
  const steelItems: InstanceTransformItem[] = [];
  const woodItems: InstanceTransformItem[] = [];
  const tankItems: InstanceTransformItem[] = [];

  const houseRoot = new THREE.Matrix4();
  const houseQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const localPos = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localEuler = new THREE.Euler();
  const localScale = new THREE.Vector3();
  const localMat = new THREE.Matrix4();

  const pushPart = (
    target: InstanceTransformItem[],
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    colorHex?: string,
  ) => {
    localPos.set(px, py, pz);
    localEuler.set(rx, ry, rz);
    localQuat.setFromEuler(localEuler);
    localScale.set(sx, sy, sz);
    localMat.compose(localPos, localQuat, localScale);
    const worldMat = new THREE.Matrix4().multiplyMatrices(houseRoot, localMat);
    target.push({ matrix: worldMat, colorHex });
  };

  for (const spec of houses) {
    if (spec.isShop) continue;

    houseQuat.setFromAxisAngle(yAxis, spec.rotationY);
    houseRoot.compose(
      new THREE.Vector3(spec.x, spec.baseY, spec.z),
      houseQuat,
      new THREE.Vector3(1, 1, 1),
    );

    const w = spec.width;
    const d = spec.depth;
    const storyH = spec.height;
    const totalH = storyH * spec.stories;
    const wallTarget = spec.isBrickExposed ? brickItems : plasterItems;
    const gableTarget = spec.isBrickExposed ? brickGableItems : plasterGableItems;
    const colorSeed = spec.x * 0.37 + spec.z * 0.29;
    const natWallColor = naturalizeArchitecturalColor(spec.wallColor, colorSeed);
    const natTrimColor = naturalizeArchitecturalColor(spec.trimColor, colorSeed + 1.3, 0.55);
    const natAccentColor = naturalizeArchitecturalColor(spec.accentColor, colorSeed + 2.7, 0.70);
    const wallColor = spec.isBrickExposed ? undefined : natWallColor;
    const variant = spec.styleVariant;

    // 1. Deep Concrete Embasamento (prevents floating corners on Favela mountain slopes)
    const { plinthH, plinthCenterY } = computeCornerPlinthMetrics(spec);
    pushPart(concreteItems, 0, plinthCenterY, 0, w + 0.28, plinthH, d + 0.28);

    // 2. Primary Body Volume (with Favela mixed lower plaster + upper exposed brick)
    if (variant === 'favela_mista' && spec.stories >= 2) {
      pushPart(plasterItems, 0, storyH * 0.5 + 0.2, 0, w, storyH, d, 0, 0, 0, natWallColor);
      const upperH = totalH - storyH;
      pushPart(brickItems, 0, storyH + upperH * 0.5 + 0.2, 0, w, upperH, d);
    } else {
      pushPart(wallTarget, 0, totalH / 2 + 0.2, 0, w, totalH, d, 0, 0, 0, wallColor);
    }

    // 2b. Exposed concrete corner columns on Favela houses & Casarão pilasters
    if (spec.region === 'favela' || variant === 'casarao') {
      for (const cx of [-w * 0.5 + 0.06, w * 0.5 - 0.06]) {
        for (const cz of [-d * 0.5 + 0.06, d * 0.5 - 0.06]) {
          pushPart(concreteItems, cx, totalH * 0.5 + 0.2, cz, 0.22, totalH + 0.04, 0.22);
        }
      }
    }

    // 2c. Puxadinho side wing extension
    if (variant === 'puxadinho') {
      const wingW = Math.min(2.6, w * 0.34);
      const wingD = d * 0.72;
      const wingH = Math.min(2.85, storyH * 0.88);
      const wx = w * 0.5 + wingW * 0.48;
      pushPart(concreteItems, wx, 0.0, -d * 0.08, wingW + 0.2, 0.85, wingD + 0.2);
      pushPart(wallTarget, wx, wingH * 0.5 + 0.2, -d * 0.08, wingW, wingH, wingD, 0, 0, 0, wallColor);
      pushPart(brasilitItems, wx + 0.08, wingH + 0.32, -d * 0.08, wingW + 0.45, 0.09, wingD + 0.45, 0, 0, -0.14);
      pushPart(woodItems, wx, 1.25, -d * 0.08 + wingD * 0.5 + 0.04, 0.9, 2.0, 0.09);
    }

    // 2d. Favela Sobrado upper staggered terrace overhang
    if (variant === 'favela_sobrado' && spec.stories >= 2) {
      pushPart(concreteItems, -w * 0.1, storyH + 0.2, d * 0.5 + 0.42, w * 0.72, 0.18, 0.9);
      pushPart(steelItems, -w * 0.1, storyH + 1.05, d * 0.5 + 0.84, w * 0.72, 0.07, 0.07);
      for (let k = 0; k < 4; k++) {
        const bx = -w * 0.1 + ((k / 3) - 0.5) * w * 0.66;
        pushPart(steelItems, bx, storyH + 0.63, d * 0.5 + 0.84, 0.055, 0.82, 0.055);
      }
    }

    // 3. Multi-story Concrete Floor Bands (FIXED: only between s = 1 .. stories - 1!)
    for (let s = 1; s < spec.stories; s++) {
      pushPart(concreteItems, 0, storyH * s + 0.2, 0, w + 0.16, 0.22, d + 0.16);
    }
    if (variant === 'geminada' || variant === 'vila') {
      pushPart(concreteItems, 0, totalH / 2 + 0.2, d / 2 + 0.06, 0.24, totalH + 0.15, 0.22);
    }

    // 4. Front Gate / Portão / Mercadinho Storefront
    if (variant === 'comercio' || variant === 'bar' || variant === 'mercadinho') {
      const doorW = Math.min(w * 0.62, 3.6);
      pushPart(steelItems, -w * 0.12, 1.35, d / 2 + 0.06, doorW, 2.35, 0.14);
      pushPart(accentItems, 0, storyH - 0.15, d / 2 + 0.14, w * 0.88, 0.58, 0.16, 0, 0, 0, natAccentColor);
      if (variant === 'mercadinho') {
        pushPart(concreteItems, 0, 0.1, d / 2 + 0.6, w + 0.3, 0.2, 1.15);
      }
    } else if (variant === 'galpao') {
      const doorW = Math.min(w * 0.55, 4.4);
      pushPart(steelItems, 0, 1.75, d / 2 + 0.06, doorW, 3.1, 0.16);
    } else if (variant === 'geminada' || variant === 'vila') {
      const doorW = Math.min(1.28, w * 0.16);
      const offsets = variant === 'vila' ? [-0.32, 0.32] : [-0.26, 0.26];
      for (const side of offsets) {
        pushPart(plasterItems, side * w, 1.32, d / 2 + 0.04, doorW + 0.2, 2.3, 0.14, 0, 0, 0, natTrimColor);
        pushPart(accentItems, side * w, 1.32, d / 2 + 0.09, doorW, 2.2, 0.1, 0, 0, 0, natAccentColor);
      }
    } else {
      const gateW = spec.hasGarage ? Math.min(2.6, w * 0.34) : 1.72;
      const gateH = 2.25;
      pushPart(plasterItems, -w * 0.22, gateH / 2 + 0.2, d / 2 + 0.04, gateW + 0.22, gateH + 0.14, 0.14, 0, 0, 0, natTrimColor);
      pushPart(accentItems, -w * 0.22, gateH / 2 + 0.2, d / 2 + 0.09, gateW, gateH, 0.10, 0, 0, 0, natAccentColor);
    }

    // 4b. Garage / Front Varanda / Sobrado Varanda Upper Loggia / Casarão Portico
    if (spec.hasGarage && w >= 6.5) {
      const garW = Math.min(2.7, w * 0.32);
      pushPart(steelItems, w * 0.24, 1.28, d / 2 + 0.06, garW, 2.2, 0.12);
    }
    if ((spec.hasVeranda || variant === 'sobrado_varanda') && !spec.isWalkableLaje) {
      pushPart(clayRoofItems, 0, 2.92, d / 2 + 0.72, w * 0.9, 0.12, 1.5, 0.18, 0, 0);
      pushPart(concreteItems, -w * 0.38, 1.4, d / 2 + 1.28, 0.2, 2.75, 0.2);
      pushPart(concreteItems, w * 0.38, 1.4, d / 2 + 1.28, 0.2, 2.75, 0.2);
      if (variant === 'sobrado_varanda' && spec.stories >= 2) {
        pushPart(concreteItems, 0, storyH + 0.2, d / 2 + 0.68, w * 0.9, 0.18, 1.4);
        pushPart(steelItems, 0, storyH + 1.08, d / 2 + 1.32, w * 0.88, 0.07, 0.07);
        for (let k = 0; k < 5; k++) {
          const px = ((k / 4) - 0.5) * w * 0.82;
          pushPart(steelItems, px, storyH + 0.64, d / 2 + 1.32, 0.06, 0.86, 0.06);
        }
      }
    }
    if (variant === 'casarao') {
      pushPart(concreteItems, -w * 0.22, 1.5, d / 2 + 0.95, 0.22, 2.9, 0.22);
      pushPart(concreteItems, w * 0.05, 1.5, d / 2 + 0.95, 0.22, 2.9, 0.22);
      pushPart(clayRoofItems, -w * 0.08, 3.05, d / 2 + 0.65, w * 0.42, 0.14, 1.3, 0.22, 0, 0);
    }

    // 5. Recessed Windows with Frames, Sills & Wood Shutters
    for (let s = 0; s < spec.stories; s++) {
      const wy = s * storyH + storyH * 0.56 + 0.2;
      const winXs =
        s === 0
          ? spec.hasGarage
            ? [0]
            : variant === 'vila'
              ? [-0.1, 0.1]
              : [w * 0.24]
          : [-w * 0.25, w * 0.24];
      for (const wx of winXs) {
        pushPart(plasterItems, wx, wy, d / 2 + 0.03, 1.38, 1.08, 0.14, 0, 0, 0, natTrimColor);
        pushPart(concreteItems, wx, wy - 0.56, d / 2 + 0.09, 1.48, 0.1, 0.2);
        pushPart(glassItems, wx, wy, d / 2 + 0.08, 1.16, 0.86, 0.10);
      }
      pushPart(glassItems, w / 2 + 0.03, wy, 0, 0.12, 0.9, 1.2);
      if (spec.stories >= 2 || variant === 'casarao') {
        pushPart(glassItems, -w / 2 - 0.03, wy, 0, 0.12, 0.9, 1.2);
      }
    }

    // 6. Roof Structure (Laje / Platibanda / Sealed Colonial + Gables / Elevated Brasilit)
    const roofY = totalH + 0.2;
    if (spec.roofStyle === 'laje' || spec.roofStyle === 'platibanda') {
      pushPart(concreteItems, 0, roofY + 0.11, 0, w + 0.36, 0.22, d + 0.36);
      const pH = spec.roofStyle === 'platibanda' ? 0.92 : 0.55;
      const py = roofY + 0.22 + pH / 2;
      const pTarget = spec.roofStyle === 'platibanda' ? plasterItems : wallTarget;
      const pColor = spec.roofStyle === 'platibanda' ? natTrimColor : wallColor;
      const openSide = spec.isWalkableLaje ? (spec.ladderSide ?? 'front') : null;

      if (openSide !== 'front') {
        pushPart(pTarget, 0, py, d / 2, w + 0.22, pH, 0.18, 0, 0, 0, pColor);
      }
      if (openSide !== 'back') {
        pushPart(pTarget, 0, py, -d / 2, w + 0.22, pH, 0.18, 0, 0, 0, pColor);
      }
      if (openSide !== 'left') {
        pushPart(pTarget, -w / 2, py, 0, 0.18, pH, d, 0, 0, 0, pColor);
      }
      if (openSide !== 'right') {
        pushPart(pTarget, w / 2, py, 0, 0.18, pH, d, 0, 0, 0, pColor);
      }
    } else if (spec.roofStyle === 'colonial') {
      const slopeAngle = 0.34;
      const slopeHalfD = (d / 2 + 0.55) / Math.cos(slopeAngle);
      const roofPeak = Math.tan(slopeAngle) * (d / 2 + 0.28);
      pushPart(clayRoofItems, 0, roofY + roofPeak * 0.5 + 0.04, d / 4 + 0.14, w + 0.72, 0.16, slopeHalfD, slopeAngle, 0, 0);
      pushPart(clayRoofItems, 0, roofY + roofPeak * 0.5 + 0.04, -(d / 4 + 0.14), w + 0.72, 0.16, slopeHalfD, -slopeAngle, 0, 0);
      pushPart(concreteItems, 0, roofY + roofPeak + 0.05, 0, w + 0.76, 0.2, 0.26);
      // Sealed triangular gables on left & right ends
      pushPart(gableTarget, -w / 2 + 0.09, roofY - 0.02, 0, 0.22, roofPeak, d, 0, 0, 0, wallColor);
      pushPart(gableTarget, w / 2 - 0.09, roofY - 0.02, 0, 0.22, roofPeak, d, 0, 0, 0, wallColor);
      // Wood eave fascia boards front & back
      pushPart(woodItems, 0, roofY - 0.08, d / 2 + 0.45, w + 0.72, 0.12, 0.08);
      pushPart(woodItems, 0, roofY - 0.08, -d / 2 - 0.45, w + 0.72, 0.12, 0.08);
    } else {
      // Non-clipping tilted Brasilit fiber-cement roof
      const liftY = roofY + Math.sin(0.12) * (d * 0.5 + 0.35) + 0.12;
      pushPart(brasilitItems, 0, liftY, 0, w + 0.65, 0.12, d + 0.75, 0.12, 0, 0);
      pushPart(wallTarget, 0, roofY + 0.16, -d * 0.45, w, Math.max(0.28, Math.sin(0.12) * d * 0.9), 0.28, 0, 0, 0, wallColor);
    }

    // 7. Optional Balcony with Vertical Balusters
    if (spec.hasBalcony && spec.stories >= 2) {
      pushPart(concreteItems, w * 0.18, storyH + 0.2, d / 2 + 0.55, w * 0.52, 0.16, 1.15);
      pushPart(steelItems, w * 0.18, storyH + 1.1, d / 2 + 1.08, w * 0.52, 0.07, 0.07);
      for (let k = 0; k < 4; k++) {
        const px = w * 0.18 + ((k / 3) - 0.5) * w * 0.48;
        pushPart(steelItems, px, storyH + 0.66, d / 2 + 1.08, 0.055, 0.86, 0.055);
      }
      pushPart(steelItems, w * 0.18 - w * 0.25, storyH + 1.1, d / 2 + 0.55, 0.06, 0.06, 1.06);
      pushPart(steelItems, w * 0.18 + w * 0.25, storyH + 1.1, d / 2 + 0.55, 0.06, 0.06, 1.06);
    }

    // 8. Optional Awning
    if (spec.hasAwning) {
      pushPart(accentItems, 0, 2.85, d / 2 + 0.62, w * 0.78, 0.1, 1.35, 0.24, 0, 0, natAccentColor);
    }

    // 9. Rooftop Caixa d'Água
    if (spec.hasWaterTank) {
      const tankBaseY =
        spec.roofStyle === 'laje' || spec.roofStyle === 'platibanda'
          ? roofY + 0.22
          : roofY + (spec.roofStyle === 'colonial' ? 0.68 : 0.48);
      pushPart(concreteItems, -w * 0.22, tankBaseY + 0.27, -d * 0.18, 1.32, 0.55, 1.32);
      pushPart(tankItems, -w * 0.22, tankBaseY + 0.55, -d * 0.18, 1.18, 1.15, 1.18);
    }

    // 10. Authentic Favela Rooftop Details (exposed rebar stubs, laundry varais, parabolic antennas)
    const isFlatSlab = spec.roofStyle === 'laje' || spec.roofStyle === 'platibanda';
    if (isFlatSlab && (spec.region === 'favela' || variant === 'favela_mista' || variant === 'favela_sobrado')) {
      const stubY = roofY + 0.46;
      for (const cx of [-w * 0.46, w * 0.46]) {
        for (const cz of [-d * 0.46, d * 0.46]) {
          pushPart(steelItems, cx, stubY, cz, 0.055, 0.48, 0.055);
        }
      }
    }

    if (spec.hasClothesline && isFlatSlab && !spec.isWalkableLaje) {
      const vY = roofY + 0.22;
      const vSpan = Math.min(w * 0.54, 3.6);
      const vz = d * 0.16;
      pushPart(steelItems, -vSpan * 0.5, vY + 0.62, vz, 0.055, 1.24, 0.055);
      pushPart(steelItems, vSpan * 0.5, vY + 0.62, vz, 0.055, 1.24, 0.055);
      pushPart(steelItems, 0, vY + 1.18, vz, vSpan, 0.028, 0.028);
      const shirtColors = ['#c94d58', '#4f91b8', '#c9a646', '#dcdad3', '#498b5b'];
      const shirtCount = 4;
      for (let g = 0; g < shirtCount; g++) {
        const gx = ((g + 0.5) / shirtCount - 0.5) * (vSpan * 0.82);
        const col = naturalizeFabricColor(
          shirtColors[(Math.abs(Math.round(spec.x * 7 + g)) + g) % shirtColors.length],
        );
        pushPart(accentItems, gx, vY + 0.94, vz, 0.34, 0.44, 0.04, 0.06, 0, 0, col);
      }
    }

    if (spec.hasAntenna) {
      const antBaseY = isFlatSlab
        ? roofY + 0.22
        : roofY + (spec.roofStyle === 'colonial' ? 0.62 : 0.42);
      const ax = w * 0.28;
      const az = -d * 0.22;
      pushPart(steelItems, ax, antBaseY + 0.52, az, 0.06, 1.04, 0.06);
      pushPart(plasterItems, ax, antBaseY + 1.06, az + 0.08, 0.86, 0.78, 0.08, -0.45, 0.3, 0, '#cbd5e1');
      pushPart(steelItems, ax, antBaseY + 1.04, az + 0.34, 0.04, 0.04, 0.42);
    }
  }

  const layers = [
    createInstancedLayer(res.unitBoxGeo, res.concreteMat, concreteItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.brickWallMat, brickItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, plasterMat, plasterItems, castShadows, true),
    createInstancedLayer(res.gableGeo, res.brickWallMat, brickGableItems, castShadows, true),
    createInstancedLayer(res.gableGeo, plasterMat, plasterGableItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, accentInstMat, accentItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.clayTileMat, clayRoofItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.brasilitMat, brasilitItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.woodBenchMat, woodItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.glassWindowMat, glassItems, false, false),
    createInstancedLayer(res.unitBoxGeo, res.darkSteelMat, steelItems, false, false),
    createInstancedLayer(res.tankBodyGeo, res.waterTankBlueMat, tankItems, castShadows, true),
  ];

  layers.forEach((layer) => {
    if (layer) group.add(layer);
  });

  return {
    group,
    dispose: () => {
      plasterMat.dispose();
      accentInstMat.dispose();
      layers.forEach((l) => l?.dispose());
    },
  };
}

/**
 * Builds leaning wooden construction ladders (escadas de obra de madeira: tábuas laterais e ripas/degraus)
 * resting against house walls up to walkable lajes. Zero concrete or masonry stairs!
 */
export function buildWoodenLadders(
  ladders: WoodenLadderSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const woodItems: InstanceTransformItem[] = [];
  const shadowItems: InstanceTransformItem[] = [];

  const yAxis = new THREE.Vector3(0, 1, 0);
  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  for (const lad of ladders) {
    const yaw = Math.atan2(lad.dirX, lad.dirZ);
    const bot = new THREE.Vector3(lad.footX, lad.bottomY, lad.footZ);
    const top = new THREE.Vector3(lad.topX, lad.topY, lad.topZ);
    const spanVec = new THREE.Vector3().subVectors(top, bot);
    const ladderSlopeLen = spanVec.length();
    if (ladderSlopeLen < 0.5) continue;

    tmpDir.copy(spanVec).normalize();
    // Extend side rails 0.55m past the top laje edge as grab handles
    const totalRailLen = ladderSlopeLen + 0.55;
    const midRail = new THREE.Vector3().copy(bot).addScaledVector(tmpDir, totalRailLen * 0.5 - 0.04);

    // Local right vector perpendicular to ladder forward
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const halfRailOffset = lad.width * 0.5 - 0.035;

    // Align unitBox Y axis with tmpDir while keeping local X along right vector
    const railBasis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(rightX, 0, rightZ),
      tmpDir,
      new THREE.Vector3().crossVectors(new THREE.Vector3(rightX, 0, rightZ), tmpDir).normalize(),
    );
    tmpQuat.setFromRotationMatrix(railBasis);

    for (const sideSign of [-1, 1]) {
      tmpPos.set(
        midRail.x + rightX * halfRailOffset * sideSign,
        midRail.y,
        midRail.z + rightZ * halfRailOffset * sideSign,
      );
      tmpScale.set(0.068, totalRailLen, 0.095);
      woodItems.push({ matrix: new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale) });
    }

    // Horizontal wooden rungs/slats (ripas pregadas) every 0.29m
    const rungSpacing = 0.29;
    const rungCount = Math.max(4, Math.floor((ladderSlopeLen - 0.22) / rungSpacing));
    const rungQuat = new THREE.Quaternion().setFromAxisAngle(yAxis, yaw);
    for (let r = 0; r <= rungCount; r++) {
      const dist = 0.24 + (r / rungCount) * (ladderSlopeLen - 0.26);
      tmpPos.copy(bot).addScaledVector(tmpDir, dist);
      // Rungs nail slightly onto the outer side of the rails for authentic obra look
      tmpPos.x -= tmpDir.x * 0.035;
      tmpPos.z -= tmpDir.z * 0.035;
      tmpScale.set(lad.width + 0.04, 0.045, 0.075);
      woodItems.push({ matrix: new THREE.Matrix4().compose(tmpPos, rungQuat, tmpScale) });
    }

    // Soft contact shadow under ladder feet
    const flatQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -Math.PI / 2,
    );
    tmpPos.set(lad.footX, lad.bottomY + 0.025, lad.footZ);
    tmpScale.set(1.25, 1.25, 1);
    shadowItems.push({ matrix: new THREE.Matrix4().compose(tmpPos, flatQuat, tmpScale) });
  }

  void upAxis;
  const woodMesh = createInstancedLayer(
    res.unitBoxGeo,
    res.ladderWoodMat,
    woodItems,
    castShadows,
    true,
  );
  const shadowMesh = createInstancedLayer(
    res.contactShadowGeo,
    res.contactShadowMat,
    shadowItems,
    false,
    false,
  );
  if (woodMesh) group.add(woodMesh);
  if (shadowMesh) group.add(shadowMesh);

  return {
    group,
    dispose: () => {
      woodMesh?.dispose();
      shadowMesh?.dispose();
    },
  };
}

/**
 * Packs 60+ concrete utility poles across the expanded Bairro & Favela into 5 InstancedMeshes.
 */
export function buildInstancedUtilityPoles(
  poles: PoleSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const insGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.18, 8);
  const drumGeo = new THREE.CylinderGeometry(0.34, 0.34, 1.05, 10);

  const poleItems: InstanceTransformItem[] = [];
  const steelItems: InstanceTransformItem[] = [];
  const insItems: InstanceTransformItem[] = [];
  const bulbItems: InstanceTransformItem[] = [];
  const drumItems: InstanceTransformItem[] = [];

  const rootMat = new THREE.Matrix4();
  const rootQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const localPos = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localEuler = new THREE.Euler();
  const localScale = new THREE.Vector3();
  const localMat = new THREE.Matrix4();

  const pushPart = (
    target: InstanceTransformItem[],
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
  ) => {
    localPos.set(px, py, pz);
    localEuler.set(rx, 0, 0);
    localQuat.setFromEuler(localEuler);
    localScale.set(sx, sy, sz);
    localMat.compose(localPos, localQuat, localScale);
    target.push({ matrix: new THREE.Matrix4().multiplyMatrices(rootMat, localMat) });
  };

  for (const spec of poles) {
    const baseY = surfaceHeightAt(spec.x, spec.z);
    rootQuat.setFromAxisAngle(yAxis, spec.rotationY);
    rootMat.compose(new THREE.Vector3(spec.x, baseY, spec.z), rootQuat, new THREE.Vector3(1, 1, 1));

    pushPart(poleItems, 0, 4.3, 0, 1, 1, 1);
    pushPart(steelItems, 0, 8.15, 0, 1.9, 0.12, 0.12);
    [-0.82, 0, 0.82].forEach((ix) => pushPart(insItems, ix, 8.29, 0, 1, 1, 1));
    pushPart(steelItems, 0, 6.75, 0.72, 0.08, 0.08, 1.45, -0.22);
    pushPart(steelItems, 0, 6.9, 1.38, 0.32, 0.1, 0.52);
    pushPart(bulbItems, 0, 6.84, 1.38, 0.24, 0.07, 0.36);
    if (spec.hasTransformer) {
      pushPart(drumItems, 0, 5.9, -0.45, 1, 1, 1);
    }
  }

  const layers = [
    createInstancedLayer(res.poleGeo, res.concreteMat, poleItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.darkSteelMat, steelItems, false, false),
    createInstancedLayer(insGeo, res.ceramicMat, insItems, false, false),
    createInstancedLayer(res.unitBoxGeo, res.lampBulbMat, bulbItems, false, false),
    createInstancedLayer(drumGeo, res.darkSteelMat, drumItems, castShadows, true),
  ];

  layers.forEach((l) => {
    if (l) group.add(l);
  });

  return {
    group,
    dispose: () => {
      insGeo.dispose();
      drumGeo.dispose();
      layers.forEach((l) => l?.dispose());
    },
  };
}

/**
 * Composite 6-part Brazilian Concrete Utility Pole (pole, crossarm, 3 ceramic insulators,
 * curved streetlamp bracket + glowing bulb, optional transformer drum).
 */
export function buildUtilityPole(
  spec: PoleSpec,
  res: SharedBuilderResources,
  castShadows: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const baseY = surfaceHeightAt(spec.x, spec.z);
  group.position.set(spec.x, baseY, spec.z);
  group.rotation.y = spec.rotationY;

  const shadow = new THREE.Mesh(res.contactShadowGeo, res.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.2, 1.2, 1);
  shadow.position.y = 0.02;
  group.add(shadow);

  const pole = new THREE.Mesh(res.poleGeo, res.concreteMat);
  pole.position.y = 4.3;
  pole.castShadow = castShadows;
  pole.receiveShadow = true;
  group.add(pole);

  const crossarm = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
  crossarm.scale.set(1.9, 0.12, 0.12);
  crossarm.position.set(0, 8.15, 0);
  group.add(crossarm);

  const insGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.18, 8);
  [-0.82, 0, 0.82].forEach((ix) => {
    const ins = new THREE.Mesh(insGeo, res.ceramicMat);
    ins.position.set(ix, 8.29, 0);
    group.add(ins);
  });

  const arm = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
  arm.scale.set(0.08, 0.08, 1.45);
  arm.position.set(0, 6.75, 0.72);
  arm.rotation.x = -0.22;
  group.add(arm);

  const hood = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
  hood.scale.set(0.32, 0.1, 0.52);
  hood.position.set(0, 6.9, 1.38);
  group.add(hood);

  const bulb = new THREE.Mesh(res.unitBoxGeo, res.lampBulbMat);
  bulb.scale.set(0.24, 0.07, 0.36);
  bulb.position.set(0, 6.84, 1.38);
  group.add(bulb);

  if (spec.hasTransformer) {
    const drumGeo = new THREE.CylinderGeometry(0.34, 0.34, 1.05, 10);
    const drum = new THREE.Mesh(drumGeo, res.darkSteelMat);
    drum.position.set(0, 5.9, -0.45);
    drum.castShadow = castShadows;
    group.add(drum);
  }

  return group;
}

/**
 * Composite 6-8 part Brazilian Tree (Mango, Yellow Ipê, or Coconut Palm).
 * Returns animated palm crown reference if palm so foliage can sway gently in the breeze.
 */
export function buildTree(
  spec: TreeSpec,
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; swayTarget?: THREE.Object3D } {
  const group = new THREE.Group();
  const baseY = surfaceHeightAt(spec.x, spec.z);
  group.position.set(spec.x, baseY, spec.z);
  group.rotation.y = spec.rotationY;
  group.scale.setScalar(spec.scale);

  const shadow = new THREE.Mesh(res.contactShadowGeo, res.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(spec.kind === 'palm' ? 2.8 : 4.2, spec.kind === 'palm' ? 2.8 : 4.2, 1);
  shadow.position.y = 0.02;
  group.add(shadow);

  if (spec.kind === 'palm') {
    const segCount = 6;
    let curY = 0;
    let curZ = 0;
    const segH = 1.05;
    for (let i = 0; i < segCount; i++) {
      const rBot = 0.24 - i * 0.022;
      const rTop = 0.21 - i * 0.022;
      const segGeo = new THREE.CylinderGeometry(rTop, rBot, segH + 0.06, 8);
      const seg = new THREE.Mesh(segGeo, res.palmTrunkMat);
      const tilt = i * 0.045;
      seg.position.set(0, curY + segH / 2, curZ);
      seg.rotation.x = tilt;
      seg.castShadow = castShadows;
      group.add(seg);
      curY += segH * Math.cos(tilt);
      curZ += segH * Math.sin(tilt);
    }

    const crown = new THREE.Group();
    crown.position.set(0, curY, curZ);

    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x456b38,
      map: res.textures.palmFrondMap,
      normalMap: res.textures.palmFrondNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.01,
    });
    const coconutMat = new THREE.MeshStandardMaterial({
      color: 0x5c3d22,
      roughness: 0.85,
      metalness: 0.0,
    });

    const cocoGeo = new THREE.SphereGeometry(0.16, 7, 6);
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2;
      const coco = new THREE.Mesh(cocoGeo, coconutMat);
      coco.position.set(Math.cos(a) * 0.22, -0.1, Math.sin(a) * 0.22);
      crown.add(coco);
    }

    const bladeGeo = createCurvedPalmFrondGeo(2.65, 1.44);
    for (let f = 0; f < 10; f++) {
      const angle = (f / 10) * Math.PI * 2;
      const frondGroup = new THREE.Group();
      frondGroup.rotation.y = angle;

      const blade = new THREE.Mesh(bladeGeo, frondMat);
      blade.rotation.x = f % 2 === 0 ? -0.16 : 0.22;
      blade.castShadow = castShadows;
      frondGroup.add(blade);
      crown.add(frondGroup);
    }

    group.add(crown);
    return { group, swayTarget: crown };
  }

  const trunkGeo = createOrganicTreeTrunkGeo();
  const trunk = new THREE.Mesh(trunkGeo, res.barkMat);
  trunk.castShadow = castShadows;
  trunk.receiveShadow = true;
  group.add(trunk);

  const foliageColor = spec.kind === 'ipe' ? 0xb58822 : 0x375f2e;
  const foliageHi = spec.kind === 'ipe' ? 0xcba033 : 0x4b773c;
  const canopyMat1 = new THREE.MeshStandardMaterial({
    color: foliageColor,
    map: res.textures.foliageMap,
    normalMap: res.textures.foliageNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
  });
  const canopyMat2 = new THREE.MeshStandardMaterial({
    color: foliageHi,
    map: res.textures.foliageMap,
    normalMap: res.textures.foliageNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.80,
    metalness: 0.0,
  });

  const clusterGeo = createLeafClusterGeo(1.06);
  const canopySpecs = [
    { x: 0.04, y: 3.65, z: 0.02, r: 1.42, mat: canopyMat1, ry: 0.2 },
    { x: 0.96, y: 3.18, z: 0.42, r: 1.08, mat: canopyMat2, ry: 1.4 },
    { x: -0.92, y: 3.12, z: -0.38, r: 1.12, mat: canopyMat1, ry: 2.6 },
    { x: 0.22, y: 3.30, z: -0.94, r: 1.02, mat: canopyMat2, ry: 3.8 },
    { x: -0.26, y: 4.12, z: 0.34, r: 0.96, mat: canopyMat2, ry: 5.1 },
    { x: 0.14, y: 3.24, z: 0.88, r: 0.98, mat: canopyMat1, ry: 0.9 },
  ];
  for (const cs of canopySpecs) {
    const spray = new THREE.Mesh(clusterGeo, cs.mat);
    spray.position.set(cs.x, cs.y, cs.z);
    spray.rotation.y = cs.ry;
    spray.scale.set(cs.r, cs.r * 0.84, cs.r);
    spray.castShadow = castShadows;
    spray.receiveShadow = true;
    group.add(spray);
  }

  return { group };
}

/**
 * Multi-part Brazilian Campinho Soccer Goal (trave de futebol).
 */
export function buildSoccerGoal(
  res: SharedBuilderResources,
  castShadows: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const width = 5.2;
  const height = 2.25;
  const depth = 1.45;
  const postGeo = new THREE.CylinderGeometry(0.065, 0.065, height, 8);
  const barGeo = new THREE.CylinderGeometry(0.065, 0.065, width, 8);
  const sideGeo = new THREE.CylinderGeometry(0.045, 0.045, depth, 6);

  const leftPost = new THREE.Mesh(postGeo, res.whiteSteelMat);
  leftPost.position.set(0, height / 2, -width / 2);
  leftPost.castShadow = castShadows;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, res.whiteSteelMat);
  rightPost.position.set(0, height / 2, width / 2);
  rightPost.castShadow = castShadows;
  group.add(rightPost);

  const crossbar = new THREE.Mesh(barGeo, res.whiteSteelMat);
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(0, height, 0);
  crossbar.castShadow = castShadows;
  group.add(crossbar);

  const backBar = new THREE.Mesh(barGeo, res.whiteSteelMat);
  backBar.rotation.x = Math.PI / 2;
  backBar.position.set(-depth, 0.06, 0);
  group.add(backBar);

  [-width / 2, width / 2].forEach((zPos) => {
    const bottomSide = new THREE.Mesh(sideGeo, res.whiteSteelMat);
    bottomSide.rotation.z = Math.PI / 2;
    bottomSide.position.set(-depth / 2, 0.06, zPos);
    group.add(bottomSide);

    const topSide = new THREE.Mesh(sideGeo, res.whiteSteelMat);
    topSide.rotation.z = Math.PI / 2;
    topSide.position.set(-depth / 2, height, zPos);
    group.add(topSide);

    const backPost = new THREE.Mesh(postGeo, res.whiteSteelMat);
    backPost.position.set(-depth, height / 2, zPos);
    group.add(backPost);
  });

  const netMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    wireframe: true,
    transparent: true,
    opacity: 0.4,
  });
  const backNet = new THREE.Mesh(new THREE.PlaneGeometry(width, height, 10, 5), netMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(-depth, height / 2, 0);
  group.add(backNet);

  return group;
}

/**
 * Multi-part wooden plaza bench (banco de praça).
 */
export function buildBench(res: SharedBuilderResources, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const shadow = new THREE.Mesh(res.contactShadowGeo, res.contactShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(4.2, 1.3, 1);
  shadow.position.y = 0.02;
  group.add(shadow);

  [-1.4, 1.4].forEach((lx) => {
    const leg = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
    leg.scale.set(0.18, 0.45, 0.65);
    leg.position.set(lx, 0.225, 0);
    leg.castShadow = castShadows;
    group.add(leg);
  });

  [-0.14, 0.14].forEach((sz) => {
    const plank = new THREE.Mesh(res.unitBoxGeo, res.woodBenchMat);
    plank.scale.set(3.5, 0.07, 0.24);
    plank.position.set(0, 0.47, sz);
    plank.castShadow = castShadows;
    group.add(plank);
  });

  const back = new THREE.Mesh(res.unitBoxGeo, res.woodBenchMat);
  back.scale.set(3.5, 0.28, 0.07);
  back.position.set(0, 0.78, -0.28);
  back.rotation.x = -0.15;
  group.add(back);

  return group;
}

/**
 * Packs hundreds of Brazilian Mango, Yellow Ipê, and Coconut Palm trees into ~5 InstancedMeshes.
 */
export function buildInstancedTrees(
  trees: TreeSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const trunkGeo = createOrganicTreeTrunkGeo();
  const canopyGeo = createLeafClusterGeo(1.06);
  const palmTrunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 1.15, 7);
  const palmBladeGeo = createCurvedPalmFrondGeo(2.65, 1.44);

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.foliageMap,
    normalMap: res.textures.foliageNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });

  const palmFrondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.palmFrondMap,
    normalMap: res.textures.palmFrondNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.01,
    envMapIntensity: 0.48,
  });

  const barkItems: InstanceTransformItem[] = [];
  const palmTrunkItems: InstanceTransformItem[] = [];
  const canopyItems: InstanceTransformItem[] = [];
  const palmFrondItems: InstanceTransformItem[] = [];
  const shadowItems: InstanceTransformItem[] = [];

  const rootMat = new THREE.Matrix4();
  const rootQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const localPos = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localEuler = new THREE.Euler();
  const localScale = new THREE.Vector3();
  const localMat = new THREE.Matrix4();

  const pushPart = (
    target: InstanceTransformItem[],
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    colorHex?: string,
  ) => {
    localPos.set(px, py, pz);
    localEuler.set(rx, ry, rz, 'YXZ');
    localQuat.setFromEuler(localEuler);
    localScale.set(sx, sy, sz);
    localMat.compose(localPos, localQuat, localScale);
    target.push({ matrix: new THREE.Matrix4().multiplyMatrices(rootMat, localMat), colorHex });
  };

  const mangoPalette = ['#315829', '#3d6833', '#49753c', '#2a4d22', '#527c42'];
  const ipePalette = ['#b4861e', '#c99c2c', '#9d7217', '#d1a838', '#8c6514'];

  for (const spec of trees) {
    const baseY = spec.baseY ?? surfaceHeightAt(spec.x, spec.z);
    rootQuat.setFromAxisAngle(yAxis, spec.rotationY);
    rootMat.compose(
      new THREE.Vector3(spec.x, baseY, spec.z),
      rootQuat,
      new THREE.Vector3(spec.scale, spec.scale, spec.scale),
    );

    const shadowScale = spec.kind === 'palm' ? 2.8 : 4.2;
    pushPart(shadowItems, 0, 0.03, 0, shadowScale, shadowScale, 1, -Math.PI / 2, 0, 0);

    if (spec.kind === 'palm') {
      let curY = 0;
      let curZ = 0;
      const segH = 1.05;
      for (let i = 0; i < 6; i++) {
        const tilt = i * 0.045;
        const taper = 1 - i * 0.07;
        pushPart(palmTrunkItems, 0, curY + segH * 0.5, curZ, taper, 1, taper, tilt, 0, 0);
        curY += segH * Math.cos(tilt);
        curZ += segH * Math.sin(tilt);
      }
      // 11 arching pinnate fronds in 2 natural tiers (upper upright crown + lower drooping skirt)
      for (let f = 0; f < 11; f++) {
        const isUpper = f < 5;
        const angle = (f / (isUpper ? 5 : 6)) * Math.PI * 2 + (isUpper ? 0.35 : 0) + (spec.x * 0.17);
        const pitch = isUpper ? -0.32 : 0.14 + (f % 2) * 0.12;
        const roll = Math.sin(f * 2.1 + spec.z) * 0.14;
        const lenScale = isUpper ? 0.86 : 1.04;
        pushPart(
          palmFrondItems,
          0,
          curY + (isUpper ? 0.16 : 0.04),
          curZ,
          lenScale,
          lenScale,
          lenScale,
          pitch,
          angle,
          roll,
          isUpper ? '#4d763c' : '#3d6330',
        );
      }
      continue;
    }

    pushPart(barkItems, 0, 0, 0, 1, 1, 1);

    const seed = Math.abs(Math.round(spec.x * 13 + spec.z * 7));
    const palette = spec.kind === 'ipe' ? ipePalette : mangoPalette;
    const clusters = [
      { x: 0.04, y: 3.68, z: 0.02, r: 1.38, ry: 0.3 + seed * 0.1 },
      { x: 0.98, y: 3.16, z: 0.44, r: 1.08, ry: 1.5 + seed * 0.2 },
      { x: -0.92, y: 3.10, z: -0.36, r: 1.12, ry: 2.7 + seed * 0.3 },
      { x: 0.24, y: 3.28, z: -0.94, r: 1.02, ry: 3.9 + seed * 0.15 },
      { x: -0.28, y: 4.14, z: 0.34, r: 0.96, ry: 5.0 + seed * 0.25 },
      { x: 0.18, y: 3.22, z: 0.88, r: 0.98, ry: 0.9 + seed * 0.35 },
    ];
    for (let k = 0; k < clusters.length; k++) {
      const pf = clusters[k];
      const col = palette[(seed + k) % palette.length];
      pushPart(
        canopyItems,
        pf.x,
        pf.y,
        pf.z,
        pf.r,
        pf.r * 0.84,
        pf.r,
        Math.sin(seed + k) * 0.16,
        pf.ry,
        Math.cos(seed + k * 2) * 0.14,
        col,
      );
    }
  }

  const layers = [
    createInstancedLayer(trunkGeo, res.barkMat, barkItems, castShadows, true),
    createInstancedLayer(palmTrunkGeo, res.palmTrunkMat, palmTrunkItems, castShadows, true),
    createInstancedLayer(canopyGeo, foliageMat, canopyItems, castShadows, true),
    createInstancedLayer(palmBladeGeo, palmFrondMat, palmFrondItems, castShadows, true),
    createInstancedLayer(res.contactShadowGeo, res.contactShadowMat, shadowItems, false, false),
  ];

  layers.forEach((l) => {
    if (l) group.add(l);
  });

  return {
    group,
    dispose: () => {
      trunkGeo.dispose();
      canopyGeo.dispose();
      palmTrunkGeo.dispose();
      palmBladeGeo.dispose();
      foliageMat.dispose();
      palmFrondMat.dispose();
      layers.forEach((l) => l?.dispose());
    },
  };
}

/**
 * Packs neighborhood yard walls, brick walls, wooden fences, and iron gates into InstancedMeshes.
 */
export function buildInstancedWalls(
  walls: WallSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const plasterInstMat = applyBoxWorldUvAndWeathering(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: res.textures.plasterMap,
      normalMap: res.textures.plasterNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.89,
      roughnessMap: res.textures.plasterRoughness,
      metalness: 0.02,
    }),
    { metersPerTile: 3.4, weatheringStrength: 0.24, worldVariation: 0.08, cacheKey: 'box-wall-plaster-v1' },
  );

  const plasterItems: InstanceTransformItem[] = [];
  const brickItems: InstanceTransformItem[] = [];
  const concreteItems: InstanceTransformItem[] = [];
  const steelItems: InstanceTransformItem[] = [];
  const woodItems: InstanceTransformItem[] = [];

  const rootMat = new THREE.Matrix4();
  const rootQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const localPos = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localScale = new THREE.Vector3();
  const localMat = new THREE.Matrix4();

  const pushPart = (
    target: InstanceTransformItem[],
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    colorHex?: string,
  ) => {
    localPos.set(px, py, pz);
    localScale.set(sx, sy, sz);
    localMat.compose(localPos, localQuat, localScale);
    target.push({ matrix: new THREE.Matrix4().multiplyMatrices(rootMat, localMat), colorHex });
  };

  for (const w of walls) {
    const baseY = w.baseY ?? terrainHeightAt(w.x, w.z);
    rootQuat.setFromAxisAngle(yAxis, w.rotationY);
    rootMat.compose(new THREE.Vector3(w.x, baseY, w.z), rootQuat, new THREE.Vector3(1, 1, 1));

    const target =
      w.style === 'tijolo'
        ? brickItems
        : w.style === 'madeira'
          ? woodItems
          : plasterItems;
    const colHex =
      w.style === 'tijolo' || w.style === 'madeira'
        ? undefined
        : naturalizeArchitecturalColor(w.color, w.x * 0.4 + w.z * 0.3);

    const addWing = (cx: number, segLen: number) => {
      if (w.style === 'grade') {
        const lowH = Math.min(0.85, w.height * 0.45);
        pushPart(plasterItems, cx, lowH * 0.5, 0, segLen, lowH, w.thickness, colHex);
        pushPart(steelItems, cx, w.height - 0.06, 0, segLen, 0.07, 0.07);
        const postCount = Math.max(2, Math.floor(segLen / 1.4) + 1);
        for (let p = 0; p < postCount; p++) {
          const px = cx - segLen * 0.5 + (segLen * p) / Math.max(1, postCount - 1);
          pushPart(steelItems, px, (w.height + lowH) * 0.5, 0, 0.07, w.height - lowH, 0.07);
        }
      } else {
        pushPart(target, cx, w.height * 0.5 - 0.1, 0, segLen, w.height + 0.2, w.thickness, colHex);
        pushPart(concreteItems, cx, w.height + 0.05, 0, segLen + 0.08, 0.1, w.thickness + 0.1);
      }
      // Corner/end columns
      pushPart(concreteItems, cx - segLen * 0.5, w.height * 0.5, 0, w.thickness + 0.14, w.height + 0.25, w.thickness + 0.14);
      pushPart(concreteItems, cx + segLen * 0.5, w.height * 0.5, 0, w.thickness + 0.14, w.height + 0.25, w.thickness + 0.14);
    };

    if (w.hasGate && w.length >= 4.4) {
      const gateGap = 2.4;
      const sideLen = (w.length - gateGap) / 2;
      const shift = sideLen * 0.5 + gateGap * 0.5;
      addWing(-shift, sideLen);
      addWing(shift, sideLen);
      // Gate overhead lintel/portal signifier + ajar metal gate leaf
      pushPart(steelItems, -gateGap * 0.5 + 0.04, w.height * 0.5, 0.65, 0.08, w.height * 0.9, 1.1);
    } else {
      addWing(0, w.length);
    }
  }

  const layers = [
    createInstancedLayer(res.unitBoxGeo, plasterInstMat, plasterItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.brickWallMat, brickItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.concreteMat, concreteItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.darkSteelMat, steelItems, castShadows, true),
    createInstancedLayer(res.unitBoxGeo, res.woodBenchMat, woodItems, castShadows, true),
  ];

  layers.forEach((l) => {
    if (l) group.add(l);
  });

  return {
    group,
    dispose: () => {
      plasterInstMat.dispose();
      layers.forEach((l) => l?.dispose());
    },
  };
}

/**
 * Builds editable world props (benches, soccer goals, extra soccer fields, bus stops, water towers, rocks, crates, trash bins).
 */
export function buildWorldProps(
  props: WorldPropSpec[],
  res: SharedBuilderResources,
  castShadows: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const rockGeo = createSculptedRockGeo(1.15, 17);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xb6aea4,
    map: res.textures.rockMap,
    normalMap: res.textures.rockNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.94,
    roughnessMap: res.textures.rockRoughness,
    metalness: 0.02,
  });
  const binMat = new THREE.MeshStandardMaterial({
    color: 0x2f537a,
    roughness: 0.58,
    metalness: 0.10,
  });
  const busRoofMat = new THREE.MeshStandardMaterial({
    color: 0x285a56,
    roughness: 0.50,
    metalness: 0.28,
  });
  const dirtPitchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.dirtPitchMap,
    normalMap: res.textures.dirtPitchNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.95,
    metalness: 0.0,
  });
  disposables.push(rockGeo, rockMat, binMat, busRoofMat, dirtPitchMat);

  const rockItems: InstanceTransformItem[] = [];
  const crateItems: InstanceTransformItem[] = [];
  const binItems: InstanceTransformItem[] = [];

  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);

  for (const pr of props) {
    const baseY = pr.baseY ?? surfaceHeightAt(pr.x, pr.z);

    if (pr.kind === 'bench') {
      const bench = buildBench(res, castShadows);
      bench.position.set(pr.x, baseY, pr.z);
      bench.rotation.y = pr.rotationY;
      bench.scale.setScalar(pr.scale);
      group.add(bench);
    } else if (pr.kind === 'soccer_goal') {
      const goal = buildSoccerGoal(res, castShadows);
      goal.position.set(pr.x, baseY, pr.z);
      goal.rotation.y = pr.rotationY;
      goal.scale.setScalar(pr.scale);
      group.add(goal);
    } else if (pr.kind === 'soccer_field') {
      const w = pr.width ?? 28;
      const len = pr.length ?? 20;
      const geo = new THREE.PlaneGeometry(w, len);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, dirtPitchMat);
      mesh.position.set(pr.x, baseY + 0.035, pr.z);
      mesh.rotation.y = pr.rotationY;
      mesh.receiveShadow = true;
      group.add(mesh);
      disposables.push(geo);
    } else if (pr.kind === 'bus_stop') {
      const bs = new THREE.Group();
      bs.position.set(pr.x, baseY, pr.z);
      bs.rotation.y = pr.rotationY;
      bs.scale.setScalar(pr.scale);

      const postL = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
      postL.scale.set(0.12, 2.45, 0.12);
      postL.position.set(-1.35, 1.22, -0.55);
      bs.add(postL);

      const postR = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
      postR.scale.set(0.12, 2.45, 0.12);
      postR.position.set(1.35, 1.22, -0.55);
      bs.add(postR);

      const backGlass = new THREE.Mesh(res.unitBoxGeo, res.glassWindowMat);
      backGlass.scale.set(2.6, 1.75, 0.06);
      backGlass.position.set(0, 1.25, -0.58);
      bs.add(backGlass);

      const roof = new THREE.Mesh(res.unitBoxGeo, busRoofMat);
      roof.scale.set(3.2, 0.12, 1.65);
      roof.position.set(0, 2.52, 0.05);
      roof.rotation.x = 0.08;
      roof.castShadow = castShadows;
      bs.add(roof);

      const seat = new THREE.Mesh(res.unitBoxGeo, res.woodBenchMat);
      seat.scale.set(2.2, 0.09, 0.42);
      seat.position.set(0, 0.48, -0.25);
      bs.add(seat);

      group.add(bs);
    } else if (pr.kind === 'water_tower') {
      const wt = new THREE.Group();
      wt.position.set(pr.x, baseY, pr.z);
      wt.rotation.y = pr.rotationY;
      wt.scale.setScalar(pr.scale);

      for (const [lx, lz] of [
        [-1.0, -1.0],
        [1.0, -1.0],
        [-1.0, 1.0],
        [1.0, 1.0],
      ]) {
        const leg = new THREE.Mesh(res.unitBoxGeo, res.darkSteelMat);
        leg.scale.set(0.24, 7.2, 0.24);
        leg.position.set(lx, 3.6, lz);
        leg.castShadow = castShadows;
        wt.add(leg);
      }
      const deck = new THREE.Mesh(res.unitBoxGeo, res.concreteMat);
      deck.scale.set(2.8, 0.35, 2.8);
      deck.position.set(0, 7.2, 0);
      wt.add(deck);

      const bigTank = new THREE.Mesh(res.tankBodyGeo, res.waterTankBlueMat);
      bigTank.scale.set(2.2, 2.5, 2.2);
      bigTank.position.set(0, 7.35, 0);
      bigTank.castShadow = castShadows;
      wt.add(bigTank);

      group.add(wt);
    } else if (pr.kind === 'rock') {
      q.setFromAxisAngle(yAxis, pr.rotationY);
      const mat = new THREE.Matrix4().compose(
        new THREE.Vector3(pr.x, baseY + 0.08 * pr.scale, pr.z),
        q,
        new THREE.Vector3(pr.scale * 1.25, pr.scale * 0.78, pr.scale * 1.05),
      );
      rockItems.push({ matrix: mat });
    } else if (pr.kind === 'crate_stack') {
      q.setFromAxisAngle(yAxis, pr.rotationY);
      const mat = new THREE.Matrix4().compose(
        new THREE.Vector3(pr.x, baseY + 0.45 * pr.scale, pr.z),
        q,
        new THREE.Vector3(0.9 * pr.scale, 0.9 * pr.scale, 0.9 * pr.scale),
      );
      crateItems.push({ matrix: mat });
      const mat2 = new THREE.Matrix4().compose(
        new THREE.Vector3(pr.x + 0.45 * pr.scale, baseY + 0.4 * pr.scale, pr.z + 0.35 * pr.scale),
        q,
        new THREE.Vector3(0.75 * pr.scale, 0.8 * pr.scale, 0.75 * pr.scale),
      );
      crateItems.push({ matrix: mat2 });
    } else if (pr.kind === 'trash_bin') {
      q.setFromAxisAngle(yAxis, pr.rotationY);
      const mat = new THREE.Matrix4().compose(
        new THREE.Vector3(pr.x, baseY + 0.5 * pr.scale, pr.z),
        q,
        new THREE.Vector3(0.55 * pr.scale, 1.0 * pr.scale, 0.55 * pr.scale),
      );
      binItems.push({ matrix: mat });
    }
  }

  const instRock = createInstancedLayer(rockGeo, rockMat, rockItems, castShadows, true);
  const instCrate = createInstancedLayer(res.unitBoxGeo, res.woodBenchMat, crateItems, castShadows, true);
  const instBin = createInstancedLayer(res.unitBoxGeo, binMat, binItems, castShadows, true);
  [instRock, instCrate, instBin].forEach((m) => {
    if (m) {
      group.add(m);
      disposables.push(m);
    }
  });

  return {
    group,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Renders editable asphalt roads, dirt roads, alleys, and sidewalks (supporting rotated and terrain-hugging segments).
 */
export function buildRoadSegmentsLayer(
  asphaltRoads: RoadSegmentSpec[],
  dirtRoads: RoadSegmentSpec[],
  sidewalks: RoadSegmentSpec[],
  res: SharedBuilderResources,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.asphaltMap,
    normalMap: res.textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.96,
    roughnessMap: res.textures.asphaltRoughness,
    metalness: 0.03,
  });
  const dirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.dirtRoadMap,
    normalMap: res.textures.dirtRoadNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.96,
    roughnessMap: res.textures.dirtRoadRoughness,
    metalness: 0.0,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: res.textures.sidewalkMap,
    normalMap: res.textures.sidewalkNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
    roughnessMap: res.textures.sidewalkRoughness,
    metalness: 0.02,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xd9b348,
    roughness: 0.80,
  });
  const dashGeo = new THREE.PlaneGeometry(2.2, 0.22);
  dashGeo.rotateX(-Math.PI / 2);

  disposables.push(roadMat, dirtMat, sidewalkMat, dashMat, dashGeo);

  const dashMatrices: THREE.Matrix4[] = [];
  const dPos = new THREE.Vector3();
  const dQuat = new THREE.Quaternion();
  const dScale = new THREE.Vector3(1, 1, 1);

  const buildSegMesh = (
    seg: RoadSegmentSpec,
    mat: THREE.Material,
    thickness: number,
    yLift: number,
  ) => {
    if (seg.followTerrain) {
      const segCount = Math.max(4, Math.min(36, Math.round(seg.length / 8)));
      const hw = seg.width * 0.5;
      const hl = seg.length * 0.5;
      const cos = Math.cos(seg.rotationY);
      const sin = Math.sin(seg.rotationY);
      const verts: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= segCount; i++) {
        const t = i / segCount;
        const lz = -hl + seg.length * t;
        const lxL = -hw;
        const lxR = hw;
        const wxL = seg.x + lxL * cos + lz * sin;
        const wzL = seg.z - lxL * sin + lz * cos;
        const wxR = seg.x + lxR * cos + lz * sin;
        const wzR = seg.z - lxR * sin + lz * cos;
        verts.push(
          wxL,
          terrainHeightAt(wxL, wzL) + yLift,
          wzL,
          wxR,
          terrainHeightAt(wxR, wzR) + yLift,
          wzR,
        );
        uvs.push(0, (t * seg.length) / 14, 1, (t * seg.length) / 14);
        if (i < segCount) {
          const r0 = i * 2;
          const r1 = (i + 1) * 2;
          indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
      disposables.push(geo);
      return;
    }

    const baseY = seg.baseY ?? terrainHeightAt(seg.x, seg.z);
    const geo = new THREE.BoxGeometry(seg.width, thickness, seg.length);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(seg.x, baseY + yLift - thickness * 0.5, seg.z);
    mesh.rotation.y = seg.rotationY;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  };

  for (const r of asphaltRoads) {
    buildSegMesh(r, roadMat, 0.06, 0.04);
    if (r.length >= 40 && Math.abs(r.rotationY) < 0.01 && r.width > r.length) {
      for (let dx = -r.width * 0.5 + 5; dx <= r.width * 0.5 - 5; dx += 6.0) {
        dPos.set(r.x + dx, (r.baseY ?? 0) + 0.05, r.z);
        dashMatrices.push(new THREE.Matrix4().compose(dPos, dQuat, dScale));
      }
    } else if (r.width >= 40 && r.length < r.width) {
      const cos = Math.cos(r.rotationY);
      const sin = Math.sin(r.rotationY);
      dQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.rotationY);
      for (let dx = -r.width * 0.5 + 5; dx <= r.width * 0.5 - 5; dx += 6.0) {
        dPos.set(r.x + dx * cos, (r.baseY ?? 0) + 0.05, r.z - dx * sin);
        dashMatrices.push(new THREE.Matrix4().compose(dPos, dQuat, dScale));
      }
    }
  }

  for (const dr of dirtRoads) {
    buildSegMesh(dr, dr.kind === 'alley' ? res.concreteMat : dirtMat, 0.05, 0.045);
  }

  for (const sw of sidewalks) {
    buildSegMesh(sw, sidewalkMat, 0.16, 0.14);
  }

  if (dashMatrices.length > 0) {
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashMatrices.length);
    for (let i = 0; i < dashMatrices.length; i++) {
      dashes.setMatrixAt(i, dashMatrices[i]);
    }
    dashes.computeBoundingSphere();
    group.add(dashes);
    disposables.push(dashes);
  }

  return {
    group,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

