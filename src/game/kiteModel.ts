import * as THREE from 'three';
import {
  computeFrameLayout,
  createDefaultCustomization,
  getModelId,
  type ComputedFrameLayout,
  type KiteCustomizationConfig,
  type KiteModelId,
  type RodFinishId,
  type RodStyleConfig,
  type SilkShape,
  type StickId,
} from './kiteCustomization';

/**
 * Traditional Brazilian 60cm Pipa proportions matching the reference frame (60 : 40 : 38)
 * and bare top "bico" silk coverage.
 */
export const KITE_PROPORTIONS = {
  spineLength: 0.60, // 60 cm
  upperWidth: 0.40,  // 40 cm (1.8mm stick)
  lowerWidth: 0.38,  // 38 cm (1.6mm stick)
  yTop: 0.30,
  yUpper: 0.132,     // ~28% down from top tip
  yLower: -0.024,    // ~54% down from top tip (waist corners)
  yBot: -0.30,
  bowDepth: 0.022,   // Subtle realistic backward bow on horizontal sticks
  yellowBandEndT: 0.22,
  purpleBandEndT: 0.36, // Aligns with lower horizontal stick (yLower)
};

export interface KiteFramePoints {
  topTip: THREE.Vector3;
  bottomTip: THREE.Vector3;
  upperLeft: THREE.Vector3;
  upperRight: THREE.Vector3;
  lowerLeft: THREE.Vector3;
  lowerRight: THREE.Vector3;
  upperCenter: THREE.Vector3;
  lowerCenter: THREE.Vector3;
  spineMid: THREE.Vector3;
  // Attachment anchors for cabresto, linha, and rabiola
  bridleTop: THREE.Vector3;
  bridleBottom: THREE.Vector3;
  tailAnchor: THREE.Vector3;
}

export function createKiteFramePoints(scale = 1): KiteFramePoints {
  const { yTop, yUpper, yLower, yBot, upperWidth, lowerWidth, bowDepth } = KITE_PROPORTIONS;
  const hwU = (upperWidth / 2) * scale;
  const hwL = (lowerWidth / 2) * scale;
  const bow = bowDepth * scale;

  return {
    topTip: new THREE.Vector3(0, yTop * scale, -0.004 * scale),
    bottomTip: new THREE.Vector3(0, yBot * scale, -0.004 * scale),
    upperLeft: new THREE.Vector3(-hwU, yUpper * scale, -bow),
    upperRight: new THREE.Vector3(hwU, yUpper * scale, -bow),
    lowerLeft: new THREE.Vector3(-hwL, yLower * scale, -bow * 0.92),
    lowerRight: new THREE.Vector3(hwL, yLower * scale, -bow * 0.92),
    upperCenter: new THREE.Vector3(0, yUpper * scale, -0.002 * scale),
    lowerCenter: new THREE.Vector3(0, yLower * scale, -0.002 * scale),
    spineMid: new THREE.Vector3(0, ((yTop + yBot) * 0.5) * scale, -0.0055 * scale),
    bridleTop: new THREE.Vector3(0, yUpper * scale, 0.004 * scale),
    bridleBottom: new THREE.Vector3(0, (yLower - 0.05) * scale, 0.004 * scale),
    tailAnchor: new THREE.Vector3(0, yBot * scale, -0.004 * scale),
  };
}

export function createCustomKiteFramePoints(
  layout: ComputedFrameLayout,
  scale = 1,
): KiteFramePoints {
  const hwU = (layout.upperWidth / 2) * scale;
  const hwL = (layout.lowerWidth / 2) * scale;
  const sx = layout.spineOffsetX * scale;
  const ux = layout.upperOffsetX * scale;
  const lx = layout.lowerOffsetX * scale;
  const uBow = layout.upperBow * scale;
  const lBow = layout.lowerBow * scale;
  const sCurve = layout.spineCurvature * scale;

  return {
    topTip: new THREE.Vector3(sx, layout.yTop * scale, -0.004 * scale),
    bottomTip: new THREE.Vector3(sx, layout.yBot * scale, -0.004 * scale),
    upperLeft: new THREE.Vector3(ux - hwU, layout.yUpper * scale, -uBow),
    upperRight: new THREE.Vector3(ux + hwU, layout.yUpper * scale, -uBow),
    lowerLeft: new THREE.Vector3(lx - hwL, layout.yLower * scale, -lBow),
    lowerRight: new THREE.Vector3(lx + hwL, layout.yLower * scale, -lBow),
    upperCenter: new THREE.Vector3(ux, layout.yUpper * scale, -0.002 * scale + sCurve * 0.35),
    lowerCenter: new THREE.Vector3(lx, layout.yLower * scale, -0.002 * scale + sCurve * 0.55),
    spineMid: new THREE.Vector3(
      sx,
      ((layout.yTop + layout.yBot) * 0.5) * scale,
      -0.0055 * scale + sCurve,
    ),
    bridleTop: new THREE.Vector3(ux, layout.yUpper * scale, 0.004 * scale),
    bridleBottom: new THREE.Vector3(lx, (layout.yLower - 0.05) * scale, 0.004 * scale),
    tailAnchor: new THREE.Vector3(sx, layout.yBot * scale, -0.004 * scale),
  };
}

export function kiteHalfWidthAtY(yNorm: number): number {
  const { yUpper, yLower, yBot, upperWidth, lowerWidth } = KITE_PROPORTIONS;
  const hwU = upperWidth / 2;
  const hwL = lowerWidth / 2;
  if (yNorm >= yLower) {
    const t = Math.max(0, Math.min(1, (yNorm - yLower) / (yUpper - yLower)));
    return hwL + (hwU - hwL) * t;
  }
  const t = Math.max(0, Math.min(1, (yNorm - yBot) / (yLower - yBot)));
  return 0.003 + (hwL - 0.003) * t;
}

function customBoundsAtY(
  yNorm: number,
  layout: ComputedFrameLayout,
): { minX: number; maxX: number; bow: number; maxHalfW: number } {
  const hwU = layout.upperWidth / 2;
  const hwL = layout.lowerWidth / 2;
  const maxHalfW = Math.max(hwU, hwL, 0.05);

  if (yNorm >= layout.yLower) {
    const span = Math.max(0.001, layout.yUpper - layout.yLower);
    const t = Math.max(0, Math.min(1, (yNorm - layout.yLower) / span));
    const leftX = (layout.lowerOffsetX - hwL) * (1 - t) + (layout.upperOffsetX - hwU) * t;
    const rightX = (layout.lowerOffsetX + hwL) * (1 - t) + (layout.upperOffsetX + hwU) * t;
    const bow = layout.lowerBow * (1 - t) + layout.upperBow * t;
    return { minX: leftX, maxX: rightX, bow, maxHalfW };
  }

  const span = Math.max(0.001, layout.yLower - layout.yBot);
  const t = Math.max(0, Math.min(1, (yNorm - layout.yBot) / span));
  const leftX = (layout.spineOffsetX - 0.003) * (1 - t) + (layout.lowerOffsetX - hwL) * t;
  const rightX = (layout.spineOffsetX + 0.003) * (1 - t) + (layout.lowerOffsetX + hwL) * t;
  const bow = 0.004 * (1 - t) + layout.lowerBow * t;
  return { minX: leftX, maxX: rightX, bow, maxHalfW };
}

export function silkOvalHalfWidth(tTop: number): number {
  const clamped = Math.max(0, Math.min(1, tTop));
  return 0.092 * Math.sin(Math.PI * Math.pow(0.14 + 0.86 * clamped, 0.88));
}

export type SilkRegionColor = 'yellow' | 'purple' | 'red';

/**
 * Evaluates the exact "corte e recorte" geometric silk region color matching Reference Image 2.
 * xNorm in [-0.20, +0.20], tTop in [0, 1] where 0 = yUpper and 1 = yBot.
 */
export function evaluateKiteSilkColor(xNorm: number, tTop: number): SilkRegionColor {
  const inOval = Math.abs(xNorm) <= silkOvalHalfWidth(tTop);
  const isLeft = xNorm < 0;

  if (tTop < KITE_PROPORTIONS.yellowBandEndT) {
    if (!inOval) return 'yellow';
    return isLeft ? 'red' : 'purple';
  }
  if (tTop < KITE_PROPORTIONS.purpleBandEndT) {
    if (!inOval) return 'purple';
    return isLeft ? 'yellow' : 'red';
  }
  if (!inOval) return 'red';
  return isLeft ? 'purple' : 'yellow';
}

const SILK_RGB: Record<SilkRegionColor, [number, number, number]> = {
  yellow: [214, 198, 16],
  purple: [110, 44, 166],
  red: [198, 24, 20],
};

const sharedBambooTextureCache = new Map<string, THREE.CanvasTexture>();
const sharedSilkMapsCache = new Map<number, SilkSurfaceMaps>();
const sharedRodMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
let sharedCordMat: THREE.MeshStandardMaterial | null = null;
let sharedLashingMat: THREE.MeshStandardMaterial | null = null;
let sharedTapeMat: THREE.MeshStandardMaterial | null = null;

function createBambooTextureForFinish(
  finish: RodFinishId,
  maxAnisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${finish}:${maxAnisotropy}`;
  const existing = sharedBambooTextureCache.get(cacheKey);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isToasted = finish === 'bambu_tostado';
  const isVarnished = finish === 'envernizada';
  ctx.fillStyle = isToasted ? '#5a3d20' : isVarnished ? '#a26c31' : '#8b6838';
  ctx.fillRect(0, 0, 64, 256);

  for (let x = 0; x < 64; x += 2) {
    const shade = (isToasted ? 96 : isVarnished ? 154 : 135) + Math.floor((Math.sin(x * 0.9) + 1) * 20);
    ctx.fillStyle = `rgba(${shade}, ${Math.floor(shade * (isToasted ? 0.68 : 0.78))}, ${Math.floor(shade * 0.45)}, 0.35)`;
    ctx.fillRect(x, 0, 1, 256);
  }

  [48, 128, 208].forEach((ny) => {
    ctx.fillStyle = isToasted ? 'rgba(42, 24, 10, 0.82)' : 'rgba(84, 58, 28, 0.72)';
    ctx.fillRect(0, ny, 64, 4);
    ctx.fillStyle = isToasted ? 'rgba(155, 112, 68, 0.42)' : 'rgba(218, 192, 138, 0.45)';
    ctx.fillRect(0, ny + 4, 64, 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  sharedBambooTextureCache.set(cacheKey, tex);
  return tex;
}

function getSharedRodMaterial(
  rodStyle: RodStyleConfig | undefined,
  stickId: StickId,
  fallbackHex: number,
  isHighlighted: boolean,
  maxAnisotropy: number,
): { mat: THREE.MeshStandardMaterial; isShared: boolean } {
  if (isHighlighted) {
    const bambooTex = createBambooTextureForFinish('bambu_natural', maxAnisotropy);
    return {
      mat: new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        map: bambooTex,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        roughness: 0.45,
        metalness: 0.04,
      }),
      isShared: false,
    };
  }

  const finish: RodFinishId = rodStyle?.finish ?? 'bambu_natural';
  const customColor =
    stickId === 'spine'
      ? rodStyle?.spineColor
      : stickId === 'upper'
      ? rodStyle?.upperColor
      : rodStyle?.lowerColor;

  let colorKey = customColor || `def:${fallbackHex.toString(16)}`;
  let roughness = 0.72;
  let metalness = 0.04;
  let useBambooGrain = true;

  if (finish === 'bambu_tostado') {
    colorKey = customColor || '#ffffff';
    roughness = 0.76;
    metalness = 0.03;
  } else if (finish === 'envernizada') {
    colorKey = customColor || '#ffffff';
    roughness = 0.34;
    metalness = 0.08;
  } else if (finish === 'fibra_preta') {
    useBambooGrain = false;
    colorKey = customColor || '#1e242c';
    roughness = 0.42;
    metalness = 0.14;
  } else if (finish === 'fibra_branca') {
    useBambooGrain = false;
    colorKey = customColor || '#f1f5f9';
    roughness = 0.38;
    metalness = 0.06;
  } else if (finish === 'fibra_colorida') {
    useBambooGrain = false;
    colorKey = customColor || `#${fallbackHex.toString(16).padStart(6, '0')}`;
    roughness = 0.36;
    metalness = 0.10;
  } else if (!rodStyle) {
    // Preserve exact legacy fallback colors when no rodStyle override is set
    useBambooGrain = fallbackHex === 0xa88754 || fallbackHex === 0xc5a268;
    colorKey = useBambooGrain ? 'tex_natural' : `flat:${fallbackHex.toString(16)}`;
    roughness = useBambooGrain ? 0.72 : 0.48;
    metalness = useBambooGrain ? 0.04 : 0.06;
  }

  const cacheKey = `${finish}|${colorKey}|${useBambooGrain ? maxAnisotropy : 'flat'}`;
  const cached = sharedRodMaterialCache.get(cacheKey);
  if (cached) {
    return { mat: cached, isShared: true };
  }

  const map = useBambooGrain ? createBambooTextureForFinish(finish, maxAnisotropy) : null;
  const matColor: THREE.ColorRepresentation =
    colorKey === 'tex_natural'
      ? map
        ? 0xffffff
        : fallbackHex
      : colorKey.startsWith('flat:') || colorKey.startsWith('def:')
      ? fallbackHex
      : customColor || fallbackHex;

  const mat = new THREE.MeshStandardMaterial({
    color: matColor,
    map,
    roughness,
    metalness,
  });
  sharedRodMaterialCache.set(cacheKey, mat);
  return { mat, isShared: true };
}

function getSharedCordMat(): THREE.MeshStandardMaterial {
  if (!sharedCordMat) {
    sharedCordMat = new THREE.MeshStandardMaterial({
      color: 0x2f3640,
      roughness: 0.85,
      metalness: 0.05,
    });
  }
  return sharedCordMat;
}

function getSharedLashingMat(): THREE.MeshStandardMaterial {
  if (!sharedLashingMat) {
    sharedLashingMat = new THREE.MeshStandardMaterial({
      color: 0x161b22,
      roughness: 0.9,
      metalness: 0.0,
    });
  }
  return sharedLashingMat;
}

function getSharedTapeMat(): THREE.MeshStandardMaterial {
  if (!sharedTapeMat) {
    sharedTapeMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.75,
      metalness: 0.02,
    });
  }
  return sharedTapeMat;
}

function createClassicSilkTexture(maxAnisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const { upperWidth } = KITE_PROPORTIONS;

  for (let py = 0; py < size; py++) {
    const tTop = py / (size - 1);
    const ovalW = silkOvalHalfWidth(tTop);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const xNorm = (u - 0.5) * upperWidth;
      const colorKey = evaluateKiteSilkColor(xNorm, tTop);
      const [baseR, baseG, baseB] = SILK_RGB[colorKey];

      const grain =
        (Math.sin(px * 0.7 + py * 0.3) +
          Math.cos(px * 0.25 - py * 0.85) +
          Math.sin(px * 1.9 - py * 1.4) * 0.45) *
        3.6;

      const distBand1 = Math.abs(tTop - KITE_PROPORTIONS.yellowBandEndT);
      const distBand2 = Math.abs(tTop - KITE_PROPORTIONS.purpleBandEndT);
      const distCenter = Math.abs(xNorm);
      const distOval = Math.abs(Math.abs(xNorm) - ovalW);
      const overlapBand =
        distBand1 < 0.009 || distBand2 < 0.009 || distCenter < 0.0024 || distOval < 0.0036;
      const seamFactor = overlapBand ? 0.85 : 1.0;

      // Subtle paper fiber tone modulation & radial corner sheen
      const edgeDist = Math.abs(u - 0.5) * 2.0;
      const tensionLight = 1.0 + Math.sin(tTop * 11.0 + edgeDist * 6.0) * 0.022;
      const spineGhost = distCenter < 0.0045 ? 0.84 : 1.0;
      const lowerStickGhost = Math.abs(tTop - KITE_PROPORTIONS.purpleBandEndT) < 0.006 ? 0.89 : 1.0;

      const mult = seamFactor * spineGhost * lowerStickGhost * tensionLight;
      const idx = (py * size + px) * 4;
      data[idx] = Math.max(0, Math.min(255, (baseR + grain) * mult));
      data[idx + 1] = Math.max(0, Math.min(255, (baseG + grain) * mult));
      data[idx + 2] = Math.max(0, Math.min(255, (baseB + grain) * mult));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

interface SilkSurfaceMaps {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates procedural stretched-silk (papel de seda) normal + roughness maps
 * with radial tension creases from anchor corners and fine paper fiber weave.
 */
function getSharedSilkSurfaceMaps(maxAnisotropy: number): SilkSurfaceMaps | null {
  if (typeof document === 'undefined') return null;
  const cached = sharedSilkMapsCache.get(maxAnisotropy);
  if (cached) return cached;
  const size = 256;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  if (!nCtx || !rCtx) return null;

  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nData = nImg.data;
  const rData = rImg.data;

  const heightAt = (u: number, v: number): number => {
    // Radial tension folds converging toward side wing corners & bottom tip
    const dxL = u - 0.05;
    const dyL = v - 0.56;
    const angL = Math.atan2(dyL, dxL);
    const foldL = Math.sin(angL * 14.0 + Math.hypot(dxL, dyL) * 8.0) * Math.exp(-Math.hypot(dxL, dyL) * 2.1);

    const dxR = u - 0.95;
    const dyR = v - 0.56;
    const angR = Math.atan2(dyR, dxR);
    const foldR = Math.sin(angR * 14.0 - Math.hypot(dxR, dyR) * 8.0) * Math.exp(-Math.hypot(dxR, dyR) * 2.1);

    const dxB = u - 0.5;
    const dyB = v - 0.04;
    const angB = Math.atan2(dyB, dxB);
    const foldB = Math.sin(angB * 12.0) * Math.exp(-Math.hypot(dxB, dyB) * 2.8);

    // Subtle tissue-paper ripples & fine cellulose fiber texture
    const ripple =
      Math.sin(u * 19.0 + Math.cos(v * 15.0) * 1.4) * 0.38 +
      Math.cos(v * 23.0 - Math.sin(u * 17.0) * 1.2) * 0.34;
    const fiber =
      Math.sin(u * 96.0 + v * 58.0) * 0.14 +
      Math.cos(u * 64.0 - v * 102.0) * 0.12;

    return (foldL + foldR) * 0.55 + foldB * 0.4 + ripple * 0.45 + fiber * 0.35;
  };

  const eps = 1 / size;
  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const hC = heightAt(u, v);
      const hX = heightAt(Math.min(1, u + eps), v);
      const hY = heightAt(u, Math.min(1, v + eps));

      const strength = 3.8;
      let nx = (hC - hX) * strength;
      let ny = (hC - hY) * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      const nzz = nz * inv;

      const idx = (py * size + px) * 4;
      nData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((nzz * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;

      // Natural satin-paper roughness variation (0.46..0.76 -> 117..194 grayscale)
      const fiberR =
        Math.sin(u * 84.0 + v * 48.0) * 0.04 + Math.cos(v * 72.0 - u * 56.0) * 0.04;
      const roughVal = Math.max(0.42, Math.min(0.82, 0.62 - hC * 0.09 + fiberR));
      const rv = Math.round(roughVal * 255);
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = maxAnisotropy;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;

  const maps = { normalMap, roughnessMap };
  sharedSilkMapsCache.set(maxAnisotropy, maps);
  return maps;
}

export interface SilkShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uAirSpeed: { value: number };
  uTension: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uScaleInv: { value: number };
}

/**
 * Adds subtle wind-pressure membrane vibration, natural tension ripples, and warm backlit
 * paper/plastic translucency to kite silk without breaking opaque front-face invariants.
 */
function applySilkWindAndTranslucencyShader(
  material: THREE.MeshStandardMaterial,
  scale: number,
  isTradicional: boolean,
  cacheTag: string,
): SilkShaderUniforms {
  const uniforms: SilkShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.45 },
    uAirSpeed: { value: 7.5 },
    uTension: { value: 0.25 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uScaleInv: { value: 1 / Math.max(0.2, scale) },
  };

  material.customProgramCacheKey = () => `kite-silk-wind-translucency-${cacheTag}-v1`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uAirSpeed = uniforms.uAirSpeed;
    shader.uniforms.uTension = uniforms.uTension;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uScaleInv = uniforms.uScaleInv;

    shader.vertexShader =
      `uniform float uTime;\nuniform float uWindStrength;\nuniform float uAirSpeed;\nuniform float uTension;\nuniform float uScaleInv;\nvarying vec3 vSilkWorldPos;\nvarying vec2 vSilkPanelUv;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec2 normP = transformed.xy * uScaleInv;
      vSilkPanelUv = uv;
      // Pin central spine (x=0) and upper/lower perimeter corners cleanly; ripple slack silk bays
      float spinePin = smoothstep(0.012, 0.085, abs(normP.x));
      float edgePin = 1.0 - smoothstep(0.68, 1.0, abs(uv.x - 0.5) * 2.0) * 0.55;
      float vertPin = sin(clamp(uv.y, 0.02, 0.98) * 3.14159265);
      float membraneMask = spinePin * edgePin * (0.38 + 0.62 * vertPin);
      float flutterFreq = 7.5 + clamp(uAirSpeed, 0.0, 26.0) * 0.72 + uTension * 4.5;
      float rippleA = sin(uTime * flutterFreq + normP.y * 17.5 + abs(normP.x) * 14.0);
      float rippleB = cos(uTime * (flutterFreq * 1.47) - normP.y * 23.0 + normP.x * 19.0) * 0.55;
      float bellyLift = (0.0022 + clamp(uWindStrength, 0.0, 1.5) * 0.0032 + uTension * 0.0025) * membraneMask;
      float flutterAmp = (0.0014 + clamp(uWindStrength, 0.0, 1.5) * 0.0028 + uTension * 0.0014) * membraneMask;
      transformed.z += (bellyLift + (rippleA + rippleB) * flutterAmp) / max(uScaleInv, 0.1);
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vSilkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `,
    );

    shader.fragmentShader =
      `uniform vec3 uSunDir;\nuniform float uTension;\nuniform float uWindStrength;\nvarying vec3 vSilkWorldPos;\nvarying vec2 vSilkPanelUv;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      vec3 viewDirW = normalize(cameraPosition - vSilkWorldPos);
      // Warm sunlit paper translucency when light shines from behind the kite
      float sunAlign = max(0.0, dot(viewDirW, -normalize(uSunDir)));
      float backlit = pow(sunAlign, 2.3) * ${isTradicional ? '0.46' : '0.34'};
      // Subtle translucent bamboo silhouette when sun strongly backlights the paper
      float centerStickShadow = 1.0 - (1.0 - smoothstep(0.0, 0.018, abs(vSilkPanelUv.x - 0.5))) * 0.42;
      ${
        isTradicional
          ? 'float crossStickShadow = 1.0 - (1.0 - smoothstep(0.0, 0.022, abs(vSilkPanelUv.y - 0.36))) * 0.28;'
          : 'float crossStickShadow = 1.0;'
      }
      float skyWrapGlow = 0.06 + 0.04 * clamp(uWindStrength, 0.0, 1.2);
      vec3 transColor = diffuseColor.rgb * (backlit * centerStickShadow * crossStickShadow + skyWrapGlow);
      // Soft fiber micro-glint at grazing angles (never plastic specular)
      float grazing = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0))), 2.2);
      totalEmissiveRadiance += transColor + diffuseColor.rgb * (grazing * (0.045 + uTension * 0.03));
      `,
    );
  };
  material.needsUpdate = true;
  return uniforms;
}

function drawShapeOnSilk(ctx: CanvasRenderingContext2D, shape: SilkShape, size: number): void {
  ctx.save();
  // Map x in [-1, 1] -> [0, size], y in [-1, 1] (top=+1, bottom=-1) -> [size, 0]
  const cx = (shape.x * 0.5 + 0.5) * size;
  const cy = (0.5 - shape.y * 0.5) * size;
  ctx.translate(cx, cy);
  ctx.rotate((-shape.rotationDeg * Math.PI) / 180);

  const w = Math.max(4, shape.width * shape.scale * size * 0.5);
  const h = Math.max(4, shape.height * shape.scale * size * 0.5);

  ctx.fillStyle = shape.color;
  ctx.beginPath();

  switch (shape.kind) {
    case 'band':
    case 'stripe_v':
    case 'half': {
      ctx.rect(-w * 0.5, -h * 0.5, w, h);
      break;
    }
    case 'circle': {
      ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      break;
    }
    case 'triangle': {
      ctx.moveTo(0, -h * 0.55);
      ctx.lineTo(w * 0.52, h * 0.45);
      ctx.lineTo(-w * 0.52, h * 0.45);
      ctx.closePath();
      break;
    }
    case 'diamond': {
      ctx.moveTo(0, -h * 0.55);
      ctx.lineTo(w * 0.5, 0);
      ctx.lineTo(0, h * 0.55);
      ctx.lineTo(-w * 0.5, 0);
      ctx.closePath();
      break;
    }
    case 'star': {
      const spikes = 5;
      const rxOuter = w * 0.52;
      const ryOuter = h * 0.52;
      const rxInner = rxOuter * 0.42;
      const ryInner = ryOuter * 0.42;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes - Math.PI / 2;
        const rx = i % 2 === 0 ? rxOuter : rxInner;
        const ry = i % 2 === 0 ? ryOuter : ryInner;
        const px = Math.cos(ang) * rx;
        const py = Math.sin(ang) * ry;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'chevron': {
      const tipDrop = h * 0.48;
      ctx.moveTo(-w * 0.5, -h * 0.48);
      ctx.lineTo(0, tipDrop * 0.15);
      ctx.lineTo(w * 0.5, -h * 0.48);
      ctx.lineTo(w * 0.5, h * 0.08);
      ctx.lineTo(0, h * 0.58);
      ctx.lineTo(-w * 0.5, h * 0.08);
      ctx.closePath();
      break;
    }
    case 'cross': {
      const armW = Math.max(8, w * 0.2);
      const armH = Math.max(8, h * 0.2);
      ctx.rect(-armW * 0.5, -h * 0.5, armW, h);
      ctx.rect(-w * 0.5, -armH * 0.5, w, armH);
      break;
    }
    case 'checker': {
      const cols = 4;
      const rows = 4;
      const cellW = w / cols;
      const cellH = h / rows;
      const x0 = -w * 0.5;
      const y0 = -h * 0.5;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 === 0) {
            ctx.rect(x0 + c * cellW, y0 + r * cellH, cellW + 0.5, cellH + 0.5);
          }
        }
      }
      break;
    }
    case 'sunburst': {
      const rays = 8;
      const rx = w * 0.52;
      const ry = h * 0.52;
      for (let i = 0; i < rays; i++) {
        const a0 = (i * Math.PI * 2) / rays;
        const a1 = a0 + Math.PI / (rays * 1.45);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
        ctx.lineTo(Math.cos(a1) * rx, Math.sin(a1) * ry);
        ctx.closePath();
      }
      break;
    }
    case 'frame_border': {
      const thick = Math.max(10, Math.min(w, h) * 0.14);
      ctx.rect(-w * 0.5, -h * 0.5, w, thick);
      ctx.rect(-w * 0.5, h * 0.5 - thick, w, thick);
      ctx.rect(-w * 0.5, -h * 0.5, thick, h);
      ctx.rect(w * 0.5 - thick, -h * 0.5, thick, h);
      break;
    }
  }

  ctx.fill();
  ctx.restore();
}

function createCustomSilkTexture(
  baseColor: string,
  shapes: SilkShape[],
  layout: ComputedFrameLayout,
  maxAnisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Base silk color
  ctx.fillStyle = baseColor || '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // 2. Added shapes in layer order
  for (let i = 0; i < shapes.length; i++) {
    drawShapeOnSilk(ctx, shapes[i], size);
  }

  // 3. Subtle translucent silk paper texture & bamboo stick shadows
  const lowerT = clamp01((layout.yUpper - layout.yLower) / Math.max(0.01, layout.yUpper - layout.yBot));
  const lowerPy = lowerT * size;
  ctx.fillStyle = 'rgba(72, 52, 26, 0.14)';
  ctx.fillRect(size * 0.5 - 3, 0, 6, size);
  ctx.fillRect(0, lowerPy - 2, size, 4);

  // Subtle paper weave lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.03)';
  ctx.lineWidth = 1;
  for (let y = 0; y < size; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Builds the curved 3D Silk Mesh covering ONLY from yUpper down to yBot.
 * The upper triangle (yUpper -> yTop) remains completely uncovered!
 */
export function buildSilkGeometry(scale: number): THREE.BufferGeometry {
  const { yUpper, yBot, upperWidth, bowDepth } = KITE_PROPORTIONS;
  const cols = 18;
  const rows = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const vFrac = r / rows;
    const yNorm = yBot + (yUpper - yBot) * vFrac;
    const hw = kiteHalfWidthAtY(yNorm);
    const vTex = (yNorm - yBot) / (yUpper - yBot);

    for (let c = 0; c <= cols; c++) {
      const s = (c / cols) * 2 - 1;
      const xNorm = s * hw;
      const zNorm = -bowDepth * s * s * (hw / (upperWidth / 2));

      positions.push(xNorm * scale, yNorm * scale, zNorm * scale);
      const uTex = 0.5 + xNorm / upperWidth;
      uvs.push(uTex, vTex);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the curved 3D Silk Mesh following modified stick endpoints, widths, offsets, and curvatures.
 */
export function buildCustomSilkGeometry(
  layout: ComputedFrameLayout,
  scale: number,
): THREE.BufferGeometry {
  const cols = 18;
  const rows = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const vFrac = r / rows;
    const yNorm = layout.yBot + (layout.yUpper - layout.yBot) * vFrac;
    const bounds = customBoundsAtY(yNorm, layout);
    const centerX = (bounds.minX + bounds.maxX) * 0.5;
    const halfSpan = Math.max(0.002, (bounds.maxX - bounds.minX) * 0.5);
    const vTex = (yNorm - layout.yBot) / Math.max(0.01, layout.yUpper - layout.yBot);

    for (let c = 0; c <= cols; c++) {
      const s = (c / cols) * 2 - 1;
      const xNorm = centerX + s * halfSpan;
      const zNorm =
        -bounds.bow * s * s +
        layout.spineCurvature * (1 - s * s) * Math.sin(Math.PI * vFrac) * 0.45;

      positions.push(xNorm * scale, yNorm * scale, zNorm * scale);
      const uTex = 0.5 + (xNorm - centerX) / Math.max(0.04, bounds.maxHalfW * 2);
      uvs.push(clamp01(uTex), clamp01(vTex));
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface KiteFlightVisualParams {
  elapsedTime: number;
  windSpeed: number;
  airSpeed: number;
  tension: number;
  sunDir?: { x: number; y: number; z: number };
}

export interface BrazilianKiteInstance {
  group: THREE.Group;
  scale: number;
  anchors: KiteFramePoints;
  stickMeshes: THREE.Mesh[];
  silkMesh: THREE.Mesh;
  setWingFlex: (flexAmount: number) => void;
  updateFlightVisuals?: (params: KiteFlightVisualParams) => void;
  updateIdle: (elapsedTime: number, basePos: THREE.Vector3, baseRotY: number) => void;
  dispose: () => void;
}

export interface BuildKiteOptions {
  scale?: number;
  maxAnisotropy?: number;
  castShadow?: boolean;
  customization?: KiteCustomizationConfig;
  frameOnly?: boolean;
  whiteSilkPreview?: boolean;
  highlightStick?: StickId | null;
}

type VariantModelId = Exclude<KiteModelId, 'tradicional'>;

export interface VariantKiteDimensions {
  yTop: number;
  yBot: number;
  yWaist: number;
  halfW: number;
  bowDepth: number;
  archHeight: number;
  upperConvex: number;
  lowerTaperPow: number;
  spineRadius: number;
  archRadius: number;
  archColor: number;
  hasRabiola: boolean;
}

export const VARIANT_KITE_SPECS: Record<VariantModelId, VariantKiteDimensions> = {
  // Peixinho (Image 2): slightly smaller than Raia, balanced diamond with subtle upper shoulder curve
  peixinho: {
    yTop: 0.25,
    yBot: -0.25,
    yWaist: 0.0,
    halfW: 0.24,
    bowDepth: 0.022,
    archHeight: 0.142,
    upperConvex: 0.012,
    lowerTaperPow: 1.0,
    spineRadius: 0.0046,
    archRadius: 0.0038,
    archColor: 0x3b424c,
    hasRabiola: true,
  },
  // Raia Verde (Image 1): slightly larger than Peixinho, broad green diamond, NO rabiola
  raia: {
    yTop: 0.30,
    yBot: -0.30,
    yWaist: 0.02,
    halfW: 0.29,
    bowDepth: 0.026,
    archHeight: 0.165,
    upperConvex: 0.008,
    lowerTaperPow: 1.03,
    spineRadius: 0.0052,
    archRadius: 0.0042,
    archColor: 0x0b8c38,
    hasRabiola: false,
  },
  // Flechinha (Image 3): sharper/narrower arrow silhouette, higher waist & concave dart lower flanks
  flechinha: {
    yTop: 0.28,
    yBot: -0.28,
    yWaist: 0.025,
    halfW: 0.23,
    bowDepth: 0.024,
    archHeight: 0.158,
    upperConvex: 0.015,
    lowerTaperPow: 1.24,
    spineRadius: 0.0048,
    archRadius: 0.0038,
    archColor: 0x45352b,
    hasRabiola: true,
  },
};

export function variantHalfWidthAtY(modelId: VariantModelId, yNorm: number): number {
  const spec = VARIANT_KITE_SPECS[modelId];
  if (yNorm >= spec.yWaist) {
    const t = clamp01((spec.yTop - yNorm) / Math.max(0.001, spec.yTop - spec.yWaist));
    const curve = Math.sin(t * Math.PI) * spec.upperConvex;
    return Math.max(0.002, spec.halfW * t + curve);
  }
  const t = clamp01((yNorm - spec.yBot) / Math.max(0.001, spec.yWaist - spec.yBot));
  return Math.max(0.002, spec.halfW * Math.pow(t, spec.lowerTaperPow));
}

export function buildVariantSilkGeometry(
  modelId: VariantModelId,
  scale: number,
): THREE.BufferGeometry {
  const spec = VARIANT_KITE_SPECS[modelId];
  const cols = 22;
  const rows = 26;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const vFrac = r / rows;
    const yNorm = spec.yBot + (spec.yTop - spec.yBot) * vFrac;
    const hw = variantHalfWidthAtY(modelId, yNorm);
    const vTex = (yNorm - spec.yBot) / Math.max(0.001, spec.yTop - spec.yBot);
    const bowEnvelope = Math.sin(vFrac * Math.PI);

    for (let c = 0; c <= cols; c++) {
      const s = (c / cols) * 2 - 1;
      const xNorm = s * hw;
      const zNorm = -spec.bowDepth * bowEnvelope * s * s;

      positions.push(xNorm * scale, yNorm * scale, zNorm * scale);
      const uTex = clamp01(0.5 + xNorm / (spec.halfW * 2));
      uvs.push(uTex, clamp01(vTex));
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Reproduces the Peixinho Azul geometric pattern from Reference Image 2 cleanly with NO sticks on front.
 */
function createPeixinhoClassicTexture(maxAnisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const blue = '#669ec2';
  const cream = '#ded9cf';
  const charcoal = '#585046';

  // Background pale blue across full diamond
  ctx.fillStyle = blue;
  ctx.fillRect(0, 0, size, size);

  // Dark charcoal curved wing wedges on all 4 diagonal corners (matching Image 2)
  const wingOffset = size * 0.105;
  const curveR = size * 0.36;
  const quadrants: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [sx, sy] of quadrants) {
    ctx.save();
    ctx.translate(half, half);
    ctx.scale(sx, sy);

    // Outer cream arc band framing each charcoal wedge
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(size * 0.06, size * 0.06);
    ctx.lineTo(size * 0.48, size * 0.04);
    ctx.lineTo(size * 0.48, size * 0.48);
    ctx.lineTo(size * 0.04, size * 0.48);
    ctx.closePath();
    ctx.fill();

    // Charcoal wedge slightly inset from cream arc
    ctx.fillStyle = charcoal;
    ctx.beginPath();
    ctx.moveTo(wingOffset, wingOffset);
    ctx.quadraticCurveTo(wingOffset + curveR * 0.35, wingOffset + size * 0.015, size * 0.48, wingOffset - size * 0.025);
    ctx.lineTo(size * 0.48, size * 0.48);
    ctx.lineTo(wingOffset - size * 0.025, size * 0.48);
    ctx.quadraticCurveTo(wingOffset + size * 0.015, wingOffset + curveR * 0.35, wingOffset, wingOffset);
    ctx.closePath();
    ctx.fill();

    // Re-carve sweeping pale-blue arm boundaries cleanly
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.moveTo(size * 0.062, size * 0.062);
    ctx.quadraticCurveTo(size * 0.14, size * 0.095, size * 0.48, size * 0.088);
    ctx.lineTo(size * 0.48, size * 0.056);
    ctx.quadraticCurveTo(size * 0.13, size * 0.062, size * 0.062, size * 0.062);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(size * 0.062, size * 0.062);
    ctx.quadraticCurveTo(size * 0.095, size * 0.14, size * 0.088, size * 0.48);
    ctx.lineTo(size * 0.056, size * 0.48);
    ctx.quadraticCurveTo(size * 0.062, size * 0.13, size * 0.062, size * 0.062);
    ctx.closePath();
    ctx.fill();

    // Blue sweeping arm inside the cross
    ctx.fillStyle = blue;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.058, 0);
    ctx.lineTo(size * 0.058, size * 0.48);
    ctx.lineTo(0, size * 0.48);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.48, 0);
    ctx.lineTo(size * 0.48, size * 0.058);
    ctx.lineTo(0, size * 0.058);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // Central grid motif: 3x3 mosaic (cream center, charcoal sides, pale-blue corners)
  const cell = size * 0.044;
  const c0 = half - cell * 1.5;
  for (let gx = 0; gx < 3; gx++) {
    for (let gy = 0; gy < 3; gy++) {
      if (gx === 1 && gy === 1) ctx.fillStyle = cream;
      else if (gx === 1 || gy === 1) ctx.fillStyle = charcoal;
      else ctx.fillStyle = '#7bb3d4';
      ctx.fillRect(c0 + gx * cell, c0 + gy * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Subtle cream hem along lower left & lower right edges (visible in Image 2)
  ctx.strokeStyle = cream;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, half);
  ctx.lineTo(half, size);
  ctx.lineTo(size, half);
  ctx.stroke();

  // Subtle paper fiber grain & cut-paper edge crispness without painting sticks on front
  const imgData = ctx.getImageData(0, 0, size, size);
  const pxData = imgData.data;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const idx = (py * size + px) * 4;
      const grain =
        (Math.sin(px * 0.8 + py * 0.35) +
          Math.cos(px * 0.3 - py * 0.9) +
          Math.sin(px * 2.1 - py * 1.3) * 0.5) *
        2.8;
      pxData[idx] = Math.max(0, Math.min(255, pxData[idx] + grain));
      pxData[idx + 1] = Math.max(0, Math.min(255, pxData[idx + 1] + grain));
      pxData[idx + 2] = Math.max(0, Math.min(255, pxData[idx + 2] + grain));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates clean silk/film front texture for Raia Verde or Flechinha with ZERO sticks drawn.
 */
function createCleanVariantSilkTexture(
  baseColor: string,
  shapes: SilkShape[],
  highlightSheen: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  if (highlightSheen) {
    const grad = ctx.createLinearGradient(0, 0, size, size * 0.85);
    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.09)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < shapes.length; i++) {
    drawShapeOnSilk(ctx, shapes[i], size);
  }

  // Subtle surface fiber/film variation so stretched silk never reads as flat toy color
  const imgData = ctx.getImageData(0, 0, size, size);
  const pxData = imgData.data;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const idx = (py * size + px) * 4;
      const micro =
        (Math.sin(px * 0.65 + py * 0.4) + Math.cos(px * 0.25 - py * 0.75)) * 2.2;
      pxData[idx] = Math.max(0, Math.min(255, pxData[idx] + micro));
      pxData[idx + 1] = Math.max(0, Math.min(255, pxData[idx + 1] + micro));
      pxData[idx + 2] = Math.max(0, Math.min(255, pxData[idx + 2] + micro));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildVariantKite(
  modelId: VariantModelId,
  options: BuildKiteOptions,
): BrazilianKiteInstance {
  const scale = options.scale ?? 2.2;
  const maxAnisotropy = options.maxAnisotropy ?? 4;
  const castShadow = options.castShadow ?? false;
  const config = options.customization ?? createDefaultCustomization();
  const frameOnly = options.frameOnly ?? false;
  const whiteSilkPreview = options.whiteSilkPreview ?? false;
  const spec = VARIANT_KITE_SPECS[modelId];

  const group = new THREE.Group();
  group.name = `brazilian_kite_${modelId}`;
  const disposables: Array<{ dispose: () => void }> = [];

  const yUpperAnchor = spec.yWaist + spec.archHeight * 0.55;
  const anchors: KiteFramePoints = {
    topTip: new THREE.Vector3(0, spec.yTop * scale, 0),
    bottomTip: new THREE.Vector3(0, spec.yBot * scale, 0),
    upperLeft: new THREE.Vector3(-spec.halfW * scale, spec.yWaist * scale, -spec.bowDepth * scale),
    upperRight: new THREE.Vector3(spec.halfW * scale, spec.yWaist * scale, -spec.bowDepth * scale),
    lowerLeft: new THREE.Vector3(-spec.halfW * 0.72 * scale, (spec.yBot * 0.5) * scale, -spec.bowDepth * 0.5 * scale),
    lowerRight: new THREE.Vector3(spec.halfW * 0.72 * scale, (spec.yBot * 0.5) * scale, -spec.bowDepth * 0.5 * scale),
    upperCenter: new THREE.Vector3(0, yUpperAnchor * scale, -(spec.spineRadius + 0.003) * scale),
    lowerCenter: new THREE.Vector3(0, (spec.yWaist - 0.05) * scale, -(spec.spineRadius + 0.003) * scale),
    spineMid: new THREE.Vector3(0, 0, -(spec.spineRadius + 0.003) * scale),
    bridleTop: new THREE.Vector3(0, (spec.yWaist + spec.archHeight * 0.68) * scale, 0.004 * scale),
    bridleBottom: new THREE.Vector3(0, (spec.yBot * 0.34) * scale, 0.004 * scale),
    tailAnchor: new THREE.Vector3(0, spec.yBot * scale, -0.004 * scale),
  };

  // Textures & cached materials (opaque paper, zero stick shadows painted on front)
  const defaultBase =
    modelId === 'raia' ? '#59c800' : modelId === 'flechinha' ? '#e64005' : '#669ec2';

  let silkTex: THREE.CanvasTexture | null = null;
  if (!frameOnly) {
    if (whiteSilkPreview) {
      silkTex = createCleanVariantSilkTexture('#f8fafc', [], false, maxAnisotropy);
    } else if (config.useClassicSilk) {
      silkTex =
        modelId === 'peixinho'
          ? createPeixinhoClassicTexture(maxAnisotropy)
          : createCleanVariantSilkTexture(defaultBase, [], true, maxAnisotropy);
    } else {
      silkTex = createCleanVariantSilkTexture(
        config.silkBaseColor || defaultBase,
        config.shapes,
        true,
        maxAnisotropy,
      );
    }
  }
  if (silkTex) disposables.push(silkTex);

  const silkMaps = getSharedSilkSurfaceMaps(maxAnisotropy);

  const silkMat = new THREE.MeshStandardMaterial({
    color: silkTex ? 0xffffff : defaultBase,
    map: silkTex,
    normalMap: silkMaps?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: silkMaps?.roughnessMap ?? null,
    roughness: modelId === 'peixinho' ? 0.62 : 0.46,
    metalness: 0.02,
    side: THREE.DoubleSide,
    transparent: false,
    opacity: 1.0,
  });
  const silkUniforms = applySilkWindAndTranslucencyShader(silkMat, scale, false, modelId);

  const spineMatRes = getSharedRodMaterial(
    config.frame.rodStyle,
    'spine',
    0xc5a268,
    false,
    maxAnisotropy,
  );
  const archMatRes = getSharedRodMaterial(
    config.frame.rodStyle,
    'upper',
    spec.archColor,
    false,
    maxAnisotropy,
  );
  const spineMat = spineMatRes.mat;
  const archMat = archMatRes.mat;
  const tapeMat = getSharedTapeMat();

  disposables.push(silkMat);
  if (!spineMatRes.isShared) disposables.push(spineMat);
  if (!archMatRes.isShared) disposables.push(archMat);

  // === 1. PAPER / PLASTIC SILK SURFACE (Front +Z completely clean) ===
  const silkGeo = buildVariantSilkGeometry(modelId, scale);
  const silkMesh = new THREE.Mesh(silkGeo, silkMat);
  silkMesh.name = 'kite_silk_surface';
  silkMesh.visible = !frameOnly;
  silkMesh.castShadow = castShadow;
  silkMesh.receiveShadow = true;
  group.add(silkMesh);
  disposables.push(silkGeo);

  // === 2. BACK-ONLY STICKS (-Z strictly behind silk paper) ===
  const stickMeshes: THREE.Mesh[] = [];
  const flexGeos: Array<{ geo: THREE.BufferGeometry; rest: Float32Array }> = [];
  const registerFlexGeo = (geo: THREE.BufferGeometry) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    flexGeos.push({ geo, rest: new Float32Array(pos.array as Float32Array) });
  };
  registerFlexGeo(silkGeo);

  const spineThickScale = clamp01((config.frame.spine.thicknessMm - 1.0) / 3.5);
  const archThickScale = clamp01((config.frame.upper.thicknessMm - 1.0) / 3.5);
  const effSpineRadius = spec.spineRadius * (0.78 + spineThickScale * 0.54);
  const effArchRadius = spec.archRadius * (0.78 + archThickScale * 0.54);
  const effArchHeight = clampVal(
    spec.archHeight + (config.frame.upper.curvature - 0.022) * 0.35,
    spec.archHeight * 0.82,
    spec.archHeight * 1.16,
  );

  // Back Stick 1: Vertical Spine strictly inset from top/bottom tips & strictly on -Z side
  const spineBackZ = -(effSpineRadius + 0.0034) * scale;
  const spineCurve = new THREE.LineCurve3(
    new THREE.Vector3(0, (spec.yTop - 0.022) * scale, spineBackZ),
    new THREE.Vector3(0, (spec.yBot + 0.028) * scale, spineBackZ),
  );
  const spineGeo = new THREE.TubeGeometry(spineCurve, 14, effSpineRadius * scale, 8, false);
  const spineMesh = new THREE.Mesh(spineGeo, spineMat);
  spineMesh.name = 'stick_spine_vertical';
  spineMesh.castShadow = castShadow;
  group.add(spineMesh);
  stickMeshes.push(spineMesh);
  disposables.push(spineGeo);

  // Back Stick 2: Curved Upper Arch Bow strictly inside paper border & strictly on -Z side
  const archPoints: THREE.Vector3[] = [];
  const archSamples = 20;
  for (let i = 0; i <= archSamples; i++) {
    const t = (i / archSamples) * 2 - 1; // -1..1
    const yNorm = Math.min(spec.yTop - 0.024, spec.yWaist + effArchHeight * (1 - t * t));
    const maxAllowedX = Math.max(0.01, variantHalfWidthAtY(modelId, yNorm) - 0.014);
    const xNorm = t * maxAllowedX;
    const hwPaper = Math.max(0.01, variantHalfWidthAtY(modelId, yNorm));
    const sPaper = xNorm / hwPaper;
    const vFrac = clamp01((yNorm - spec.yBot) / Math.max(0.001, spec.yTop - spec.yBot));
    const zPaper = -spec.bowDepth * Math.sin(vFrac * Math.PI) * sPaper * sPaper;
    const zStick = zPaper - effArchRadius - 0.0036;
    archPoints.push(new THREE.Vector3(xNorm * scale, yNorm * scale, zStick * scale));
  }
  const archCurve = new THREE.CatmullRomCurve3(archPoints);
  const archGeo = new THREE.TubeGeometry(archCurve, 24, effArchRadius * scale, 8, false);
  const archMesh = new THREE.Mesh(archGeo, archMat);
  archMesh.name = 'stick_arch_bow';
  archMesh.castShadow = castShadow;
  group.add(archMesh);
  stickMeshes.push(archMesh);
  registerFlexGeo(archGeo);
  disposables.push(archGeo);

  // Small backing tape patches on the -Z side only where sticks cross or anchor
  const tapeGeo = new THREE.BoxGeometry(0.016 * scale, 0.012 * scale, 0.002 * scale);
  disposables.push(tapeGeo);
  const crossY = Math.min(spec.yTop - 0.024, spec.yWaist + effArchHeight) * scale;
  const crossTape = new THREE.Mesh(tapeGeo, tapeMat);
  crossTape.position.set(0, crossY, -(effSpineRadius * 2 + 0.004) * scale);
  group.add(crossTape);

  const maxHalfW = spec.halfW * scale;
  let lastFlex = 0;
  const setWingFlex = (flexAmount: number) => {
    const clamped = Math.max(0, Math.min(1, flexAmount));
    if (Math.abs(clamped - lastFlex) < 0.002) return;
    lastFlex = clamped;

    for (let g = 0; g < flexGeos.length; g++) {
      const { geo, rest } = flexGeos[g];
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const x0 = rest[i];
        const y0 = rest[i + 1];
        const z0 = rest[i + 2];
        const s = Math.min(1, Math.abs(x0) / maxHalfW);
        const s2 = s * s;
        arr[i] = x0 * (1 - 0.075 * s2 * clamped);
        arr[i + 1] = y0;
        arr[i + 2] = z0 - s2 * clamped * 0.135 * scale;
      }
      posAttr.needsUpdate = true;
      if (geo === silkGeo) {
        geo.computeVertexNormals();
      }
    }
  };

  const updateFlightVisuals = (params: KiteFlightVisualParams) => {
    silkUniforms.uTime.value = params.elapsedTime;
    silkUniforms.uWindStrength.value = Math.max(0, Math.min(1.5, params.windSpeed / 10.0));
    silkUniforms.uAirSpeed.value = params.airSpeed;
    silkUniforms.uTension.value = Math.max(0, Math.min(1, params.tension));
    if (params.sunDir) {
      silkUniforms.uSunDir.value.set(params.sunDir.x, params.sunDir.y, params.sunDir.z).normalize();
    }
  };

  const updateIdle = (elapsedTime: number, basePos: THREE.Vector3, baseRotY: number) => {
    const hoverY = Math.sin(elapsedTime * 1.45) * 0.14;
    const driftX = Math.sin(elapsedTime * 0.72) * 0.22;
    const driftZ = Math.cos(elapsedTime * 0.95) * 0.09;
    group.position.set(basePos.x + driftX, basePos.y + hoverY, basePos.z + driftZ);

    group.rotation.order = 'YXZ';
    group.rotation.y = baseRotY + Math.sin(elapsedTime * 0.85) * 0.12;
    group.rotation.x = 0.26 + Math.sin(elapsedTime * 1.65) * 0.05;
    group.rotation.z = Math.sin(elapsedTime * 1.15) * 0.09;
    setWingFlex(0);
    updateFlightVisuals({
      elapsedTime,
      windSpeed: 7.5,
      airSpeed: 7.5,
      tension: 0.22,
    });
  };

  return {
    group,
    scale,
    anchors,
    stickMeshes,
    silkMesh,
    setWingFlex,
    updateFlightVisuals,
    updateIdle,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function buildBrazilianKite(options: BuildKiteOptions = {}): BrazilianKiteInstance {
  const scale = options.scale ?? 2.2;
  const maxAnisotropy = options.maxAnisotropy ?? 4;
  const castShadow = options.castShadow ?? false;
  const config = options.customization ?? createDefaultCustomization();
  const modelId = getModelId(config);
  if (modelId !== 'tradicional') {
    return buildVariantKite(modelId, options);
  }
  const frameOnly = options.frameOnly ?? false;
  const whiteSilkPreview = options.whiteSilkPreview ?? false;
  const highlightStick = options.highlightStick ?? null;

  const layout = computeFrameLayout(config.frame);
  const group = new THREE.Group();
  group.name = 'brazilian_pipa_3d';
  const anchors = options.customization
    ? createCustomKiteFramePoints(layout, scale)
    : createKiteFramePoints(scale);

  const disposables: Array<{ dispose: () => void }> = [];

  // Textures & cached materials
  const silkTex = frameOnly
    ? null
    : whiteSilkPreview
    ? createCustomSilkTexture('#f8fafc', [], layout, maxAnisotropy)
    : config.useClassicSilk
    ? createClassicSilkTexture(maxAnisotropy)
    : createCustomSilkTexture(config.silkBaseColor, config.shapes, layout, maxAnisotropy);
  if (silkTex) disposables.push(silkTex);

  const makeStickMat = (id: StickId) => {
    const isHighlighted = highlightStick === id;
    const res = getSharedRodMaterial(
      config.frame.rodStyle,
      id,
      0xa88754,
      isHighlighted,
      maxAnisotropy,
    );
    if (!res.isShared) {
      disposables.push(res.mat);
    }
    return res.mat;
  };

  const cordMat = getSharedCordMat();
  const lashingMat = getSharedLashingMat();
  const silkMaps = getSharedSilkSurfaceMaps(maxAnisotropy);

  const silkMat = new THREE.MeshStandardMaterial({
    color: silkTex ? 0xffffff : 0xd4d024,
    map: silkTex,
    normalMap: silkMaps?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.56, 0.56),
    roughnessMap: silkMaps?.roughnessMap ?? null,
    roughness: 0.66,
    metalness: 0.015,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.98,
  });
  const silkUniforms = applySilkWindAndTranslucencyShader(silkMat, scale, true, 'tradicional');
  disposables.push(silkMat);

  // === 1. EXACTLY 3 BAMBOO STICKS (Armação) ===
  const stickMeshes: THREE.Mesh[] = [];

  // Stick 1: Central Vertical Spine (continuous through uncovered top bico, supports curvature)
  const spineCurve = new THREE.QuadraticBezierCurve3(
    anchors.topTip,
    anchors.spineMid,
    anchors.bottomTip,
  );
  const spineGeo = new THREE.TubeGeometry(spineCurve, 16, layout.spineRadius * scale, 10, false);
  const spineMesh = new THREE.Mesh(spineGeo, makeStickMat('spine'));
  spineMesh.name = 'stick_spine_vertical';
  spineMesh.castShadow = castShadow;
  group.add(spineMesh);
  stickMeshes.push(spineMesh);
  disposables.push(spineGeo);

  // Stick 2: Upper Horizontal Stick (parabolic Bezier matching z(s) = -upperBow * s^2 on silk)
  const upperCtrl = anchors.upperCenter.clone();
  upperCtrl.z = layout.upperBow * scale + layout.spineCurvature * scale * 0.35;
  const upperCurve = new THREE.QuadraticBezierCurve3(
    anchors.upperLeft,
    upperCtrl,
    anchors.upperRight,
  );
  const upperStickGeo = new THREE.TubeGeometry(upperCurve, 16, layout.upperRadius * scale, 8, false);
  const upperStickMesh = new THREE.Mesh(upperStickGeo, makeStickMat('upper'));
  upperStickMesh.name = 'stick_upper_horizontal';
  upperStickMesh.castShadow = castShadow;
  group.add(upperStickMesh);
  stickMeshes.push(upperStickMesh);
  disposables.push(upperStickGeo);

  // Stick 3: Lower Horizontal Stick (parabolic Bezier matching z(s) = -lowerBow * s^2 on silk)
  const lowerCtrl = anchors.lowerCenter.clone();
  lowerCtrl.z = layout.lowerBow * scale + layout.spineCurvature * scale * 0.55;
  const lowerCurve = new THREE.QuadraticBezierCurve3(
    anchors.lowerLeft,
    lowerCtrl,
    anchors.lowerRight,
  );
  const lowerStickGeo = new THREE.TubeGeometry(lowerCurve, 16, layout.lowerRadius * scale, 8, false);
  const lowerStickMesh = new THREE.Mesh(lowerStickGeo, makeStickMat('lower'));
  lowerStickMesh.name = 'stick_lower_horizontal';
  lowerStickMesh.castShadow = castShadow;
  group.add(lowerStickMesh);
  stickMeshes.push(lowerStickMesh);
  disposables.push(lowerStickGeo);

  // === 2. PERIMETER FRAME CORD (Linha de Armação) ===
  const flexGeos: Array<{ geo: THREE.BufferGeometry; rest: Float32Array }> = [];
  const registerFlexGeo = (geo: THREE.BufferGeometry) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    flexGeos.push({ geo, rest: new Float32Array(pos.array as Float32Array) });
  };
  registerFlexGeo(upperStickGeo);
  registerFlexGeo(lowerStickGeo);

  const perimeterLoop: Array<[THREE.Vector3, THREE.Vector3]> = [
    [anchors.topTip, anchors.upperRight],
    [anchors.upperRight, anchors.lowerRight],
    [anchors.lowerRight, anchors.bottomTip],
    [anchors.bottomTip, anchors.lowerLeft],
    [anchors.lowerLeft, anchors.upperLeft],
    [anchors.upperLeft, anchors.topTip],
  ];
  for (const [pA, pB] of perimeterLoop) {
    const segCurve = new THREE.LineCurve3(pA, pB);
    const cordGeo = new THREE.TubeGeometry(segCurve, 10, 0.0020 * scale, 6, false);
    const cordMesh = new THREE.Mesh(cordGeo, cordMat);
    group.add(cordMesh);
    registerFlexGeo(cordGeo);
    disposables.push(cordGeo);
  }

  // === 3. LASHING KNOTS AT STICK CROSSINGS & TIPS ===
  const knotGeo = new THREE.SphereGeometry(0.0055 * scale, 8, 6);
  const tipCapGeo = new THREE.CylinderGeometry(0.0045 * scale, 0.0045 * scale, 0.008 * scale, 8);
  disposables.push(knotGeo, tipCapGeo);

  [anchors.upperCenter, anchors.lowerCenter].forEach((pos) => {
    const knot = new THREE.Mesh(knotGeo, lashingMat);
    knot.position.copy(pos);
    knot.position.z -= 0.002 * scale;
    group.add(knot);
  });

  [anchors.topTip, anchors.bottomTip].forEach((pos) => {
    const cap = new THREE.Mesh(tipCapGeo, lashingMat);
    cap.position.copy(pos);
    group.add(cap);
  });

  // === 4. SILK COVERAGE (Seda, strictly from yUpper down to yBot) ===
  const silkGeo = options.customization
    ? buildCustomSilkGeometry(layout, scale)
    : buildSilkGeometry(scale);
  const silkMesh = new THREE.Mesh(silkGeo, silkMat);
  silkMesh.name = 'kite_silk_surface';
  silkMesh.visible = !frameOnly;
  silkMesh.castShadow = castShadow;
  silkMesh.receiveShadow = true;
  group.add(silkMesh);
  registerFlexGeo(silkGeo);
  disposables.push(silkGeo);

  const maxHalfW = Math.max(layout.upperWidth / 2, layout.lowerWidth / 2, 0.1) * scale;
  let lastFlex = 0;
  const setWingFlex = (flexAmount: number) => {
    const clamped = Math.max(0, Math.min(1, flexAmount));
    if (Math.abs(clamped - lastFlex) < 0.002) return;
    lastFlex = clamped;

    for (let g = 0; g < flexGeos.length; g++) {
      const { geo, rest } = flexGeos[g];
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const x0 = rest[i];
        const y0 = rest[i + 1];
        const z0 = rest[i + 2];
        const s = Math.min(1, Math.abs(x0) / maxHalfW);
        const s2 = s * s;
        arr[i] = x0 * (1 - 0.075 * s2 * clamped);
        arr[i + 1] = y0;
        arr[i + 2] = z0 - s2 * clamped * 0.135 * scale;
      }
      posAttr.needsUpdate = true;
      if (geo === silkGeo) {
        geo.computeVertexNormals();
      }
    }
  };

  const updateFlightVisuals = (params: KiteFlightVisualParams) => {
    silkUniforms.uTime.value = params.elapsedTime;
    silkUniforms.uWindStrength.value = Math.max(0, Math.min(1.5, params.windSpeed / 10.0));
    silkUniforms.uAirSpeed.value = params.airSpeed;
    silkUniforms.uTension.value = Math.max(0, Math.min(1, params.tension));
    if (params.sunDir) {
      silkUniforms.uSunDir.value.set(params.sunDir.x, params.sunDir.y, params.sunDir.z).normalize();
    }
  };

  const updateIdle = (elapsedTime: number, basePos: THREE.Vector3, baseRotY: number) => {
    const hoverY = Math.sin(elapsedTime * 1.45) * 0.14;
    const driftX = Math.sin(elapsedTime * 0.72) * 0.22;
    const driftZ = Math.cos(elapsedTime * 0.95) * 0.09;
    group.position.set(basePos.x + driftX, basePos.y + hoverY, basePos.z + driftZ);

    group.rotation.order = 'YXZ';
    group.rotation.y = baseRotY + Math.sin(elapsedTime * 0.85) * 0.12;
    group.rotation.x = 0.26 + Math.sin(elapsedTime * 1.65) * 0.05;
    group.rotation.z = Math.sin(elapsedTime * 1.15) * 0.09;
    setWingFlex(0);
    updateFlightVisuals({
      elapsedTime,
      windSpeed: 7.5,
      airSpeed: 7.5,
      tension: 0.22,
    });
  };

  return {
    group,
    scale,
    anchors,
    stickMeshes,
    silkMesh,
    setWingFlex,
    updateFlightVisuals,
    updateIdle,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
