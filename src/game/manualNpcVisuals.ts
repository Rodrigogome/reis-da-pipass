import * as THREE from 'three';
import { buildCompositeBicycleMesh } from './bikeShopWorld';
import {
  buildCustomCarretilha,
  getBotCarretilhaVariantById,
  type CustomCarretilhaInstance,
} from './botCarretilha';
import { naturalizeFabricColor } from './materialShaders';
import type { BotPlacementSpec, XepeiroPlacementSpec } from './types';

export interface ManualBotActor {
  spec: BotPlacementSpec;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  carretilha: CustomCarretilhaInstance;
  spoolGroup: THREE.Group;
  handLineLocal: THREE.Vector3;
  handLineWorld: THREE.Vector3;
  spoolWorld: THREE.Vector3;
  cupLipWorld: THREE.Vector3;
  aiState: 'idle' | 'launching' | 'flying' | 'paused';
  animPhase: number;
  dispose: () => void;
}

export interface ManualXepeiroActor {
  spec: XepeiroPlacementSpec;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  carretilha: CustomCarretilhaInstance;
  handLineLocal: THREE.Vector3;
  handLineWorld: THREE.Vector3;
  spoolWorld: THREE.Vector3;
  cupLipWorld: THREE.Vector3;
  bikeVisual?: {
    group: THREE.Group;
    frontWheel: THREE.Group;
    rearWheel: THREE.Group;
    forkGroup: THREE.Group;
    crankGroup: THREE.Group;
  };
  state: 'idle' | 'patrol' | 'chasing' | 'recovering' | 'launching' | 'flying';
  targetCutId: string | null;
  speed: number;
  animPhase: number;
  dispose: () => void;
}

/**
 * Builds the 3D visual rig for a manually placed Bot (pipeiro with carretilha).
 * Used for world placement, live kite-flying animation, and the F10 Editor hover preview.
 */
export function buildManualBotActor(
  spec: BotPlacementSpec,
  opts?: { isPreview?: boolean; castShadow?: boolean },
): ManualBotActor {
  const isPreview = Boolean(opts?.isPreview);
  const castShadow = Boolean(opts?.castShadow) && !isPreview;
  const group = new THREE.Group();
  group.name = isPreview ? `preview_bot_${spec.id}` : `manual_bot_${spec.id}`;
  const disposables: Array<{ dispose: () => void }> = [];

  const mkMat = (color: string | number, roughness: number) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      transparent: isPreview,
      opacity: isPreview ? 0.9 : 1.0,
      depthWrite: true,
      emissive: isPreview ? new THREE.Color(0x0ea5e9) : new THREE.Color(0x000000),
      emissiveIntensity: isPreview ? 0.28 : 0,
    });
    disposables.push(mat);
    return mat;
  };

  const skinMat = mkMat(spec.skinHex, 0.72);
  const shirtMat = mkMat(naturalizeFabricColor(spec.shirtHex, 0.72), 0.85);
  const shortsMat = mkMat(naturalizeFabricColor(spec.shortsHex, 0.72), 0.88);
  const capMat = mkMat(naturalizeFabricColor(spec.capHex, 0.72), 0.80);
  const shoeMat = mkMat(0xdedad2, 0.85);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const legGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.44, 10);
  const shortLegGeo = new THREE.CylinderGeometry(0.088, 0.082, 0.28, 10);
  const shoeGeo = new THREE.BoxGeometry(0.11, 0.07, 0.2);
  disposables.push(legGeo, shortLegGeo, shoeGeo);

  const buildLeg = (side: -1 | 1): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.11, 0.76, 0);

    const thigh = new THREE.Mesh(shortLegGeo, shortsMat);
    thigh.position.set(0, -0.14, 0);
    thigh.castShadow = castShadow;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(legGeo, skinMat);
    shin.position.set(0, -0.48, 0);
    shin.castShadow = castShadow;
    legPivot.add(shin);

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.72, -0.03);
    shoe.castShadow = castShadow;
    legPivot.add(shoe);

    bodyGroup.add(legPivot);
    return legPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const pelvisGeo = new THREE.BoxGeometry(0.32, 0.16, 0.2);
  const torsoGeo = new THREE.BoxGeometry(0.38, 0.48, 0.22);
  disposables.push(pelvisGeo, torsoGeo);
  const pelvis = new THREE.Mesh(pelvisGeo, shortsMat);
  pelvis.position.set(0, 0.8, 0);
  pelvis.castShadow = castShadow;
  bodyGroup.add(pelvis);

  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.set(0, 1.12, 0);
  torso.castShadow = castShadow;
  bodyGroup.add(torso);

  const headGroup = new THREE.Group();
  headGroup.rotation.order = 'YXZ';
  headGroup.position.set(0, 1.44, 0);
  const headGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const capCrownGeo = new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const capBrimGeo = new THREE.BoxGeometry(0.22, 0.025, 0.16);
  disposables.push(headGeo, capCrownGeo, capBrimGeo);

  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.08;
  head.castShadow = castShadow;
  headGroup.add(head);

  const crown = new THREE.Mesh(capCrownGeo, capMat);
  crown.position.y = 0.095;
  headGroup.add(crown);

  const brim = new THREE.Mesh(capBrimGeo, capMat);
  brim.position.set(0, 0.12, -0.13);
  brim.rotation.x = -0.15;
  headGroup.add(brim);
  bodyGroup.add(headGroup);

  const armGeo = new THREE.CylinderGeometry(0.048, 0.042, 0.46, 10);
  const handGeo = new THREE.SphereGeometry(0.048, 10, 8);
  disposables.push(armGeo, handGeo);

  const leftArm = new THREE.Group();
  leftArm.rotation.order = 'YXZ';
  leftArm.position.set(-0.25, 1.32, 0);
  const leftLimb = new THREE.Mesh(armGeo, skinMat);
  leftLimb.position.set(0, -0.18, -0.14);
  leftLimb.rotation.x = 0.72;
  leftLimb.castShadow = castShadow;
  leftArm.add(leftLimb);

  const leftHand = new THREE.Mesh(handGeo, skinMat);
  leftHand.position.set(0.0, -0.34, -0.3);
  leftArm.add(leftHand);

  const carretilha = buildCustomCarretilha(
    getBotCarretilhaVariantById(spec.carretilhaVariantId ?? 'madeira-ouro'),
    disposables,
    1.22,
  );
  carretilha.group.position.set(0.055, -0.32, -0.34);
  carretilha.group.rotation.set(-0.22, 0.34, 0.06, 'YXZ');
  leftArm.add(carretilha.group);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.rotation.order = 'YXZ';
  rightArm.position.set(0.25, 1.32, 0);
  const rightLimb = new THREE.Mesh(armGeo, skinMat);
  rightLimb.position.set(0, 0.08, -0.2);
  rightLimb.rotation.x = -1.1;
  rightLimb.castShadow = castShadow;
  rightArm.add(rightLimb);

  const rightHand = new THREE.Mesh(handGeo, skinMat);
  rightHand.position.set(0.0, 0.18, -0.38);
  rightArm.add(rightHand);
  bodyGroup.add(rightArm);

  if (isPreview) {
    addPreviewGroundIndicator(group, 0x38bdf8, 0.82, disposables);
  }

  return {
    spec,
    group,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    carretilha,
    spoolGroup: carretilha.spoolGroup,
    handLineLocal: new THREE.Vector3(0.0, 0.18, -0.38),
    handLineWorld: new THREE.Vector3(),
    spoolWorld: new THREE.Vector3(),
    cupLipWorld: new THREE.Vector3(),
    aiState: 'idle',
    animPhase: 0,
    dispose: () => {
      carretilha.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Builds the 3D visual rig for a manually placed Xepeiro (foot runner or cyclist).
 * Includes articulated limbs, optional bicycle, and toggleable carretilha for kite-flying roles.
 */
export function buildManualXepeiroActor(
  spec: XepeiroPlacementSpec,
  opts?: { isPreview?: boolean; castShadow?: boolean },
): ManualXepeiroActor {
  const isPreview = Boolean(opts?.isPreview);
  const castShadow = Boolean(opts?.castShadow) && !isPreview;
  const group = new THREE.Group();
  group.name = isPreview ? `preview_xepeiro_${spec.id}` : `manual_xepeiro_${spec.id}`;
  const disposables: Array<{ dispose: () => void }> = [];

  const mkMat = (color: string | number, roughness: number) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      transparent: isPreview,
      opacity: isPreview ? 0.9 : 1.0,
      depthWrite: true,
      emissive: isPreview ? new THREE.Color(0x16a34a) : new THREE.Color(0x000000),
      emissiveIntensity: isPreview ? 0.28 : 0,
    });
    disposables.push(mat);
    return mat;
  };

  const shirtMat = mkMat(naturalizeFabricColor(spec.shirtHex, 0.72), 0.85);
  const shortsMat = mkMat(naturalizeFabricColor(spec.shortsHex, 0.72), 0.88);
  const skinMat = mkMat(spec.skinHex, 0.72);
  const capMat = mkMat(naturalizeFabricColor(spec.capHex, 0.72), 0.80);
  const shoeMat = mkMat(0xdedad2, 0.85);

  const torsoGeo = new THREE.BoxGeometry(0.44, 0.52, 0.24);
  const headGeo = new THREE.SphereGeometry(0.15, 12, 10);
  const capGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
  const visorGeo = new THREE.BoxGeometry(0.22, 0.025, 0.14);
  const armGeo = new THREE.CylinderGeometry(0.048, 0.042, 0.44, 10);
  const handGeo = new THREE.SphereGeometry(0.046, 8, 8);
  const thighGeo = new THREE.BoxGeometry(0.16, 0.24, 0.16);
  const shinGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.34, 8);
  const shoeGeo = new THREE.BoxGeometry(0.11, 0.07, 0.21);
  disposables.push(
    torsoGeo,
    headGeo,
    capGeo,
    visorGeo,
    armGeo,
    handGeo,
    thighGeo,
    shinGeo,
    shoeGeo,
  );

  const bodyGroup = new THREE.Group();
  const isBike = spec.transport === 'bike';

  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = isBike ? 1.15 : 1.02;
  torso.castShadow = castShadow;
  bodyGroup.add(torso);

  const headGroup = new THREE.Group();
  headGroup.rotation.order = 'YXZ';
  headGroup.position.set(0, isBike ? 1.52 : 1.41, isBike ? -0.05 : 0);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.castShadow = castShadow;
  headGroup.add(head);

  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.y = 0.11;
  headGroup.add(cap);

  const visor = new THREE.Mesh(visorGeo, capMat);
  visor.position.set(0, 0.088, -0.16);
  visor.rotation.x = 0.08;
  headGroup.add(visor);
  bodyGroup.add(headGroup);

  const armShoulderY = isBike ? 1.33 : 1.21;
  const leftArm = new THREE.Group();
  leftArm.rotation.order = 'YXZ';
  leftArm.position.set(-0.28, armShoulderY, 0);
  const lArmMesh = new THREE.Mesh(armGeo, skinMat);
  lArmMesh.position.y = -0.18;
  lArmMesh.castShadow = castShadow;
  leftArm.add(lArmMesh);

  const lHandMesh = new THREE.Mesh(handGeo, skinMat);
  lHandMesh.position.set(0, -0.39, -0.02);
  leftArm.add(lHandMesh);

  const carretilha = buildCustomCarretilha(
    getBotCarretilhaVariantById(spec.carretilhaVariantId ?? 'metal-azul'),
    disposables,
    1.16,
  );
  // Placed at forearm/hand grip (oriented smoothly when leftArm raises forward to fly a kite)
  carretilha.group.position.set(0.055, -0.4, -0.08);
  carretilha.group.rotation.set(-0.75, 0.25, 0.06, 'YXZ');
  carretilha.group.visible = false;
  leftArm.add(carretilha.group);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.rotation.order = 'YXZ';
  rightArm.position.set(0.28, armShoulderY, 0);
  const rArmMesh = new THREE.Mesh(armGeo, skinMat);
  rArmMesh.position.y = -0.18;
  rArmMesh.castShadow = castShadow;
  rightArm.add(rArmMesh);

  const rHandMesh = new THREE.Mesh(handGeo, skinMat);
  rHandMesh.position.set(0, -0.4, 0);
  rightArm.add(rHandMesh);
  bodyGroup.add(rightArm);

  const hipY = isBike ? 0.86 : 0.74;
  const buildLeg = (xPos: number) => {
    const leg = new THREE.Group();
    leg.position.set(xPos, hipY, 0);
    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    thigh.position.y = -0.12;
    thigh.castShadow = castShadow;
    leg.add(thigh);
    const shin = new THREE.Mesh(shinGeo, skinMat);
    shin.position.y = -0.42;
    leg.add(shin);
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.64, -0.03);
    leg.add(shoe);
    bodyGroup.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(-0.11);
  const rightLeg = buildLeg(0.11);

  let bikeVisual: ManualXepeiroActor['bikeVisual'];
  if (isBike) {
    bikeVisual = buildCompositeBicycleMesh(
      spec.bikeColor ?? '#2563eb',
      spec.bikeAccent ?? '#facc15',
      castShadow,
    );
    group.add(bikeVisual.group);
    bodyGroup.position.set(0, 0.1, 0.2);
    torso.rotation.x = -0.26;
    leftArm.rotation.x = 1.02;
    rightArm.rotation.x = 1.02;
    leftArm.rotation.z = 0.06;
    rightArm.rotation.z = -0.06;
    leftLeg.rotation.x = 0.42;
    rightLeg.rotation.x = 0.14;
  } else {
    leftArm.rotation.x = 0.14;
    rightArm.rotation.x = -0.12;
  }

  group.add(bodyGroup);

  if (isPreview) {
    addPreviewGroundIndicator(group, 0x22c55e, isBike ? 1.15 : 0.82, disposables);
  }

  return {
    spec,
    group,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    carretilha,
    handLineLocal: new THREE.Vector3(0, -0.4, 0),
    handLineWorld: new THREE.Vector3(),
    spoolWorld: new THREE.Vector3(),
    cupLipWorld: new THREE.Vector3(),
    bikeVisual,
    state: 'idle',
    targetCutId: null,
    speed: 0,
    animPhase: 0,
    dispose: () => {
      carretilha.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}

function addPreviewGroundIndicator(
  group: THREE.Group,
  colorHex: number,
  radius: number,
  disposables: Array<{ dispose: () => void }>,
): void {
  const ringGeo = new THREE.RingGeometry(Math.max(0.4, radius - 0.16), radius + 0.14, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.12;
  group.add(ring);

  // Forward direction arrow (-Z) so user knows where bot/xepeiro faces while rotating
  const arrowGeo = new THREE.ConeGeometry(0.24, 0.56, 8);
  arrowGeo.rotateX(-Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
  });
  const arrow = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.position.set(0, 0.2, -(radius + 0.36));
  group.add(arrow);

  disposables.push(ringGeo, ringMat, arrowGeo, arrowMat);
}
