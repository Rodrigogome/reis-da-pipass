import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  sidewalkRoughness: THREE.CanvasTexture;
  dirtRoadMap: THREE.CanvasTexture;
  dirtRoadBump: THREE.CanvasTexture;
  dirtRoadNormal: THREE.CanvasTexture;
  dirtRoadRoughness: THREE.CanvasTexture;
  dirtPitchMap: THREE.CanvasTexture;
  dirtPitchNormal: THREE.CanvasTexture;
  grassHillMap: THREE.CanvasTexture;
  terrainDetailMap: THREE.CanvasTexture;
  terrainBumpMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  rockRoughness: THREE.CanvasTexture;
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickNormal: THREE.CanvasTexture;
  brickRoughness: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  plasterRoughness: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  clayTileMap: THREE.CanvasTexture;
  clayTileBump: THREE.CanvasTexture;
  clayTileNormal: THREE.CanvasTexture;
  clayTileRoughness: THREE.CanvasTexture;
  brasilitMap: THREE.CanvasTexture;
  brasilitNormal: THREE.CanvasTexture;
  brasilitRoughness: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  foliageBump: THREE.CanvasTexture;
  foliageNormal: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  palmFrondNormal: THREE.CanvasTexture;
  windowMap: THREE.CanvasTexture;
  windowRoughness: THREE.CanvasTexture;
  metalDoorMap: THREE.CanvasTexture;
  metalDoorNormal: THREE.CanvasTexture;
  metalDoorRoughness: THREE.CanvasTexture;
  shopSignMap: THREE.CanvasTexture;
  favelaShopSignMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

function makeSeededRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a tangent-space normal map via 3x3 Sobel filter.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  const sample = (x: number, y: number): number => {
    const sx = clamp ? Math.max(0, Math.min(w - 1, x)) : ((x % w) + w) % w;
    const sy = clamp ? Math.max(0, Math.min(h - 1, y)) : ((y % h) + h) % h;
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return configureTexture(
    new THREE.CanvasTexture(outCanvas),
    maxAnisotropy,
    false,
    repeatX,
    repeatY,
    clamp,
  );
}

/**
 * Applies fast pixel-buffer micro-grain directly via ImageData (100x faster than thousands of fillRect calls).
 */
function applyFastGrain(
  canvas: HTMLCanvasElement,
  amplitude: number,
  blockSize: number,
  seed: number,
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let s = (seed | 0) || 1337;
  const half = amplitude * 0.5;
  for (let y = 0; y < h; y += blockSize) {
    for (let x = 0; x < w; x += blockSize) {
      s = (s * 1664525 + 1013904223) | 0;
      const delta = Math.round(((s >>> 16) / 65535) * amplitude - half);
      for (let by = 0; by < blockSize && y + by < h; by++) {
        const rowOff = ((y + by) * w + x) * 4;
        for (let bx = 0; bx < blockSize && x + bx < w; bx++) {
          const i = rowOff + bx * 4;
          d[i] = Math.max(0, Math.min(255, d[i] + delta));
          d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + delta));
          d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + delta));
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = makeSeededRng(90210);

  // 1. Weathered Brazilian Asphalt Albedo + Height/Normal + Roughness (512x512)
  const [aspC, aspCtx] = makeCanvas(512, 512);
  const [aspBC, aspBCtx] = makeCanvas(512, 512);
  const [aspRC, aspRCtx] = makeCanvas(512, 512);
  aspCtx.fillStyle = '#40454d';
  aspCtx.fillRect(0, 0, 512, 512);
  aspBCtx.fillStyle = '#808080';
  aspBCtx.fillRect(0, 0, 512, 512);
  aspRCtx.fillStyle = '#dcdcdc'; // ~0.86 base roughness
  aspRCtx.fillRect(0, 0, 512, 512);

  // Subtle asphalt patching & worn aggregate variation
  for (let p = 0; p < 28; p++) {
    const shade = 52 + Math.floor(rand() * 24);
    aspCtx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.18)`;
    aspCtx.beginPath();
    aspCtx.ellipse(rand() * 512, rand() * 512, 18 + rand() * 44, 14 + rand() * 34, rand() * Math.PI, 0, Math.PI * 2);
    aspCtx.fill();
  }
  applyFastGrain(aspC, 22, 2, 101);
  applyFastGrain(aspBC, 36, 2, 102);

  // Wheel track polish (slightly smoother & darker rubber wear)
  aspCtx.fillStyle = 'rgba(22, 25, 30, 0.14)';
  aspCtx.fillRect(72, 0, 96, 512);
  aspCtx.fillRect(344, 0, 96, 512);
  aspRCtx.fillStyle = 'rgba(165, 165, 165, 0.50)';
  aspRCtx.fillRect(72, 0, 96, 512);
  aspRCtx.fillRect(344, 0, 96, 512);

  // Sealed tar hairline cracks (darker albedo, slight ridge in height, glossy tar roughness)
  for (let c = 0; c < 6; c++) {
    let cx = rand() * 512;
    let cy = rand() * 512;
    const pts: Array<[number, number]> = [[cx, cy]];
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 46;
      cy += 20 + rand() * 34;
      pts.push([cx, cy]);
    }
    const strokePts = (ctx: CanvasRenderingContext2D, strokeStyle: string, lw: number) => {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
    };
    strokePts(aspCtx, 'rgba(20, 22, 26, 0.50)', 2.4);
    strokePts(aspBCtx, '#383838', 2.4);
    strokePts(aspRCtx, '#7a7a7a', 2.8);
  }
  const asphaltMap = configureTexture(new THREE.CanvasTexture(aspC), maxAnisotropy, true, 1, 2);
  const asphaltBump = configureTexture(new THREE.CanvasTexture(aspBC), maxAnisotropy, false, 1, 2);
  const asphaltNormal = heightCanvasToNormalTexture(aspBC, 1.35, maxAnisotropy, 1, 2);
  const asphaltRoughness = configureTexture(new THREE.CanvasTexture(aspRC), maxAnisotropy, false, 1, 2);

  // 2. Brazilian Sidewalk Concrete Slabs + Joint Normal + Roughness (512x512)
  const [swC, swCtx] = makeCanvas(512, 512);
  const [swBC, swBCtx] = makeCanvas(512, 512);
  const [swRC, swRCtx] = makeCanvas(512, 512);
  swCtx.fillStyle = '#bab4a7';
  swCtx.fillRect(0, 0, 512, 512);
  swBCtx.fillStyle = '#9a9a9a';
  swBCtx.fillRect(0, 0, 512, 512);
  swRCtx.fillStyle = '#e0e0e0';
  swRCtx.fillRect(0, 0, 512, 512);
  applyFastGrain(swC, 18, 2, 201);
  applyFastGrain(swBC, 24, 2, 202);
  // Subtle damp/moss stains & pedestrian scuffs
  for (let i = 0; i < 48; i++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const r = 10 + rand() * 28;
    const g = 124 + Math.floor(rand() * 34);
    swCtx.fillStyle = `rgba(${g - 4},${g},${g - 14},0.18)`;
    swCtx.beginPath();
    swCtx.arc(sx, sy, r, 0, Math.PI * 2);
    swCtx.fill();
    swRCtx.fillStyle = 'rgba(235,235,235,0.22)';
    swRCtx.beginPath();
    swRCtx.arc(sx, sy, r, 0, Math.PI * 2);
    swRCtx.fill();
  }
  swCtx.strokeStyle = 'rgba(54, 50, 44, 0.58)';
  swCtx.lineWidth = 4;
  swBCtx.strokeStyle = '#3c3c3c';
  swBCtx.lineWidth = 5;
  for (let p = 0; p <= 512; p += 128) {
    for (const targetCtx of [swCtx, swBCtx]) {
      targetCtx.beginPath();
      targetCtx.moveTo(p, 0);
      targetCtx.lineTo(p, 512);
      targetCtx.stroke();
      targetCtx.beginPath();
      targetCtx.moveTo(0, p);
      targetCtx.lineTo(512, p);
      targetCtx.stroke();
    }
  }
  const sidewalkMap = configureTexture(new THREE.CanvasTexture(swC), maxAnisotropy, true, 1, 2);
  const sidewalkNormal = heightCanvasToNormalTexture(swBC, 1.8, maxAnisotropy, 1, 2);
  const sidewalkRoughness = configureTexture(new THREE.CanvasTexture(swRC), maxAnisotropy, false, 1, 2);

  // 2b. Brazilian Estrada de Terra (512x512 packed ochre earth + pebbles + ruts + normal + roughness)
  const [drC, drCtx] = makeCanvas(512, 512);
  const [drBC, drBCtx] = makeCanvas(512, 512);
  const [drRC, drRCtx] = makeCanvas(512, 512);
  drCtx.fillStyle = '#8b573b';
  drCtx.fillRect(0, 0, 512, 512);
  drBCtx.fillStyle = '#868686';
  drBCtx.fillRect(0, 0, 512, 512);
  drRCtx.fillStyle = '#ededed';
  drRCtx.fillRect(0, 0, 512, 512);

  drCtx.fillStyle = 'rgba(102, 58, 35, 0.36)';
  drCtx.fillRect(96, 0, 88, 512);
  drCtx.fillRect(328, 0, 88, 512);
  drBCtx.fillStyle = '#626262';
  drBCtx.fillRect(96, 0, 88, 512);
  drBCtx.fillRect(328, 0, 88, 512);
  drRCtx.fillStyle = '#cfcfcf';
  drRCtx.fillRect(96, 0, 88, 512);
  drRCtx.fillRect(328, 0, 88, 512);

  drCtx.fillStyle = 'rgba(176, 122, 84, 0.24)';
  drCtx.fillRect(204, 0, 104, 512);

  const edgeGradL = drCtx.createLinearGradient(0, 0, 56, 0);
  edgeGradL.addColorStop(0, 'rgba(84, 96, 52, 0.45)');
  edgeGradL.addColorStop(1, 'rgba(84, 96, 52, 0)');
  drCtx.fillStyle = edgeGradL;
  drCtx.fillRect(0, 0, 56, 512);
  const edgeGradR = drCtx.createLinearGradient(456, 0, 512, 0);
  edgeGradR.addColorStop(0, 'rgba(84, 96, 52, 0)');
  edgeGradR.addColorStop(1, 'rgba(84, 96, 52, 0.45)');
  drCtx.fillStyle = edgeGradR;
  drCtx.fillRect(456, 0, 56, 512);

  applyFastGrain(drC, 26, 2, 301);
  applyFastGrain(drBC, 38, 2, 302);
  const dirtRoadMap = configureTexture(new THREE.CanvasTexture(drC), maxAnisotropy, true, 1, 2);
  const dirtRoadBump = configureTexture(new THREE.CanvasTexture(drBC), maxAnisotropy, false, 1, 2);
  const dirtRoadNormal = heightCanvasToNormalTexture(drBC, 1.75, maxAnisotropy, 1, 2);
  const dirtRoadRoughness = configureTexture(new THREE.CanvasTexture(drRC), maxAnisotropy, false, 1, 2);

  // 3. Campinho de Terra (512x512) + Normal
  const [dpC, dpCtx] = makeCanvas(512, 512);
  const [dpBC, dpBCtx] = makeCanvas(512, 512);
  dpCtx.fillStyle = '#925236';
  dpCtx.fillRect(0, 0, 512, 512);
  dpBCtx.fillStyle = '#808080';
  dpBCtx.fillRect(0, 0, 512, 512);
  applyFastGrain(dpC, 24, 3, 401);
  applyFastGrain(dpBC, 34, 3, 402);
  // Worn turf edges & scuffed goalmouth dust
  const grad = dpCtx.createRadialGradient(256, 256, 20, 256, 256, 210);
  grad.addColorStop(0, 'rgba(176, 114, 78, 0.32)');
  grad.addColorStop(1, 'rgba(120, 62, 36, 0)');
  dpCtx.fillStyle = grad;
  dpCtx.fillRect(0, 0, 512, 512);
  dpCtx.strokeStyle = 'rgba(235, 232, 220, 0.72)';
  dpCtx.lineWidth = 6;
  dpCtx.strokeRect(18, 22, 476, 468);
  dpCtx.beginPath();
  dpCtx.moveTo(256, 22);
  dpCtx.lineTo(256, 490);
  dpCtx.stroke();
  dpCtx.beginPath();
  dpCtx.arc(256, 256, 66, 0, Math.PI * 2);
  dpCtx.stroke();
  dpCtx.strokeRect(18, 136, 76, 240);
  dpCtx.strokeRect(418, 136, 76, 240);
  const dirtPitchMap = configureTexture(new THREE.CanvasTexture(dpC), maxAnisotropy, true, 1, 1, true);
  const dirtPitchNormal = heightCanvasToNormalTexture(dpBC, 1.4, maxAnisotropy, 1, 1, true);

  // 4. Tropical Grass / Park Meadow (512x512 desaturated natural green)
  const [grC, grCtx] = makeCanvas(512, 512);
  grCtx.fillStyle = '#4e6c38';
  grCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 180; i++) {
    grCtx.fillStyle = i % 2 === 0 ? 'rgba(94, 118, 58, 0.22)' : 'rgba(54, 78, 38, 0.22)';
    grCtx.beginPath();
    grCtx.arc(rand() * 512, rand() * 512, 10 + rand() * 24, 0, Math.PI * 2);
    grCtx.fill();
  }
  applyFastGrain(grC, 22, 2, 501);
  const grassHillMap = configureTexture(new THREE.CanvasTexture(grC), maxAnisotropy, true, 24, 24);

  // 4b. Multi-Biome Terrain Detail + Bump (512x512)
  const [tdC, tdCtx] = makeCanvas(512, 512);
  tdCtx.fillStyle = '#e2e2e2';
  tdCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 320; i++) {
    const g = 176 + Math.floor(rand() * 64);
    tdCtx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    tdCtx.beginPath();
    tdCtx.arc(rand() * 512, rand() * 512, 10 + rand() * 34, 0, Math.PI * 2);
    tdCtx.fill();
  }
  for (let s = 0; s < 120; s++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const sh = 18 + rand() * 68;
    const g = 152 + Math.floor(rand() * 72);
    tdCtx.fillStyle = `rgba(${g},${g},${g},0.16)`;
    tdCtx.fillRect(sx, sy, 2 + rand() * 4, sh);
  }
  applyFastGrain(tdC, 22, 2, 601);
  const terrainDetailMap = configureTexture(new THREE.CanvasTexture(tdC), maxAnisotropy, true, 64, 64);

  const [tbC, tbCtx] = makeCanvas(512, 512);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 340; i++) {
    const g = 72 + Math.floor(rand() * 110);
    tbCtx.fillStyle = `rgba(${g},${g},${g},0.26)`;
    tbCtx.beginPath();
    tbCtx.arc(rand() * 512, rand() * 512, 10 + rand() * 28, 0, Math.PI * 2);
    tbCtx.fill();
  }
  for (let s = 0; s < 140; s++) {
    const g = 64 + Math.floor(rand() * 128);
    tbCtx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    tbCtx.fillRect(rand() * 512, rand() * 512, 3, 20 + rand() * 70);
  }
  applyFastGrain(tbC, 24, 2, 602);
  const terrainBumpMap = configureTexture(new THREE.CanvasTexture(tbC), maxAnisotropy, false, 64, 64);

  // 4c. Granite / Rio Gneiss Rock Map + Normal + Roughness (512x512 for Pedra Grande triplanar cliff & boulders)
  const [rkC, rkCtx] = makeCanvas(512, 512);
  const [rkBC, rkBCtx] = makeCanvas(512, 512);
  const [rkRC, rkRCtx] = makeCanvas(512, 512);
  rkCtx.fillStyle = '#8c8378';
  rkCtx.fillRect(0, 0, 512, 512);
  rkBCtx.fillStyle = '#828282';
  rkBCtx.fillRect(0, 0, 512, 512);
  rkRCtx.fillStyle = '#dedede';
  rkRCtx.fillRect(0, 0, 512, 512);

  // Diagonal gneiss strata & dark mineral weathering streaks
  for (let i = 0; i < 140; i++) {
    const y0 = rand() * 512;
    const h = 8 + rand() * 24;
    const light = rand() > 0.45;
    const g = light ? 148 + Math.floor(rand() * 34) : 78 + Math.floor(rand() * 36);
    rkCtx.fillStyle = `rgba(${g + 4},${g},${g - 6},0.22)`;
    rkCtx.fillRect(0, y0, 512, h);
    const bg = light ? 156 : 94;
    rkBCtx.fillStyle = `rgba(${bg},${bg},${bg},0.26)`;
    rkBCtx.fillRect(0, y0, 512, h);
  }
  // Vertical tropical rain-wash streaks & lichen pockets
  for (let s = 0; s < 75; s++) {
    const sx = rand() * 512;
    const sw = 4 + rand() * 18;
    const sh = 60 + rand() * 220;
    const sy = rand() * 512;
    rkCtx.fillStyle = `rgba(38, 36, 34, ${0.14 + rand() * 0.22})`;
    rkCtx.fillRect(sx, sy, sw, sh);
    rkRCtx.fillStyle = `rgba(240, 240, 240, 0.3)`;
    rkRCtx.fillRect(sx, sy, sw, sh);
  }
  // Sharp fractured rock crevices
  for (let c = 0; c < 18; c++) {
    let cx = rand() * 512;
    let cy = rand() * 512;
    const horiz = rand() > 0.4;
    rkCtx.strokeStyle = 'rgba(28, 25, 23, 0.56)';
    rkBCtx.strokeStyle = '#202020';
    rkCtx.lineWidth = 2 + rand() * 2.2;
    rkBCtx.lineWidth = 3 + rand() * 2.5;
    for (const target of [rkCtx, rkBCtx]) {
      target.beginPath();
      target.moveTo(cx, cy);
      let px = cx;
      let py = cy;
      for (let k = 0; k < 5; k++) {
        px += horiz ? 16 + rand() * 36 : (rand() - 0.5) * 26;
        py += horiz ? (rand() - 0.5) * 24 : 18 + rand() * 34;
        target.lineTo(px, py);
      }
      target.stroke();
    }
  }
  // Soft geological mineral grain (avoids noisy distant salt-and-pepper shimmer)
  applyFastGrain(rkC, 14, 2, 701);
  applyFastGrain(rkBC, 18, 2, 702);
  const rockMap = configureTexture(new THREE.CanvasTexture(rkC), maxAnisotropy, true, 1, 1);
  const rockNormal = heightCanvasToNormalTexture(rkBC, 1.55, maxAnisotropy, 1, 1);
  const rockRoughness = configureTexture(new THREE.CanvasTexture(rkRC), maxAnisotropy, false, 1, 1);

  // 5. Realistic Tijolo Baiano (512x512 Brick Wall + Mortar Normal + Roughness)
  const [brC, brCtx] = makeCanvas(512, 512);
  const [brBC, brBCtx] = makeCanvas(512, 512);
  const [brRC, brRCtx] = makeCanvas(512, 512);
  brCtx.fillStyle = '#8b8378'; // Weathered gray mortar
  brCtx.fillRect(0, 0, 512, 512);
  brBCtx.fillStyle = '#3c3c3c'; // Recessed mortar
  brBCtx.fillRect(0, 0, 512, 512);
  brRCtx.fillStyle = '#f2f2f2'; // Matte gritty mortar
  brRCtx.fillRect(0, 0, 512, 512);

  const bRows = 12;
  const bCols = 6;
  const bh = 512 / bRows;
  const bw = 512 / bCols;
  for (let r = 0; r < bRows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= bCols; c++) {
      const bx = c * bw + offset + 3.5;
      const by = r * bh + 3.5;
      const rw = bw - 7;
      const rh = bh - 7;
      const tone = Math.floor(rand() * 32);
      const redShift = Math.floor(rand() * 14);
      const cr = Math.min(200, 140 + tone + redShift);
      const cg = Math.min(130, 72 + Math.floor(tone * 0.50));
      const cb = Math.min(100, 50 + Math.floor(tone * 0.36));
      brCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
      brCtx.fillRect(bx, by, rw, rh);

      // Hollow ceramic brick scoring grooves (tijolo furado subtle horizontal lines)
      brCtx.fillStyle = 'rgba(245,212,182,0.12)';
      brCtx.fillRect(bx, by, rw, 3);
      brCtx.fillStyle = 'rgba(40,18,12,0.20)';
      brCtx.fillRect(bx, by + rh - 4, rw, 4);

      const bumpBase = 175 + Math.floor(rand() * 48);
      brBCtx.fillStyle = `rgb(${bumpBase},${bumpBase},${bumpBase})`;
      brBCtx.fillRect(bx, by, rw, rh);
      brBCtx.fillStyle = 'rgba(110,110,110,0.45)';
      brBCtx.fillRect(bx + 2, by + rh * 0.34, rw - 4, 2);
      brBCtx.fillRect(bx + 2, by + rh * 0.68, rw - 4, 2);

      const rg = 205 + Math.floor(rand() * 28);
      brRCtx.fillStyle = `rgb(${rg},${rg},${rg})`;
      brRCtx.fillRect(bx, by, rw, rh);
    }
  }
  applyFastGrain(brC, 16, 2, 801);
  // Subtle damp/soot patches on aged brick
  for (let i = 0; i < 18; i++) {
    brCtx.fillStyle = 'rgba(42, 34, 28, 0.14)';
    brCtx.beginPath();
    brCtx.arc(rand() * 512, rand() * 512, 16 + rand() * 34, 0, Math.PI * 2);
    brCtx.fill();
  }
  const brickMap = configureTexture(new THREE.CanvasTexture(brC), maxAnisotropy, true, 1, 1);
  const brickBump = configureTexture(new THREE.CanvasTexture(brBC), maxAnisotropy, false, 1, 1);
  const brickNormal = heightCanvasToNormalTexture(brBC, 2.2, maxAnisotropy, 1, 1);
  const brickRoughness = configureTexture(new THREE.CanvasTexture(brRC), maxAnisotropy, false, 1, 1);

  // 6. Plaster Stucco Map + Normal + Roughness (512x512 neutral off-white w/ patina & hairline cracks)
  const [pmC, pmCtx] = makeCanvas(512, 512);
  const [plC, plCtx] = makeCanvas(512, 512);
  const [plRC, plRCtx] = makeCanvas(512, 512);
  pmCtx.fillStyle = '#e8e5df';
  pmCtx.fillRect(0, 0, 512, 512);
  plCtx.fillStyle = '#828282';
  plCtx.fillRect(0, 0, 512, 512);
  plRCtx.fillStyle = '#dedede';
  plRCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 160; i++) {
    const sx = rand() * 512;
    const sy = rand() * 512;
    const rad = 14 + rand() * 44;
    const g = 210 + Math.floor(rand() * 36);
    pmCtx.fillStyle = `rgba(${g},${g - 2},${g - 5},0.24)`;
    pmCtx.beginPath();
    pmCtx.arc(sx, sy, rad, 0, Math.PI * 2);
    pmCtx.fill();

    const bg = 104 + Math.floor(rand() * 50);
    plCtx.fillStyle = `rgba(${bg},${bg},${bg},0.22)`;
    plCtx.beginPath();
    plCtx.arc(sx, sy, rad * 0.7, 0, Math.PI * 2);
    plCtx.fill();
  }
  // Vertical tropical water stain streaks + subtle hairline stucco cracks
  for (let s = 0; s < 26; s++) {
    const sx = rand() * 512;
    const sy = rand() * 420;
    const sg = pmCtx.createLinearGradient(sx, sy, sx, sy + 70 + rand() * 110);
    sg.addColorStop(0, 'rgba(92, 86, 78, 0.14)');
    sg.addColorStop(1, 'rgba(92, 86, 78, 0)');
    pmCtx.fillStyle = sg;
    pmCtx.fillRect(sx, sy, 3 + rand() * 6, 90 + rand() * 90);
  }
  pmCtx.strokeStyle = 'rgba(110, 104, 96, 0.24)';
  pmCtx.lineWidth = 1.2;
  plCtx.strokeStyle = '#525252';
  plCtx.lineWidth = 1.5;
  for (let c = 0; c < 7; c++) {
    let cx = rand() * 512;
    let cy = rand() * 512;
    const pts: Array<[number, number]> = [[cx, cy]];
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 32;
      cy += 12 + rand() * 24;
      pts.push([cx, cy]);
    }
    for (const ctx of [pmCtx, plCtx]) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
    }
  }
  applyFastGrain(pmC, 16, 2, 901);
  applyFastGrain(plC, 22, 2, 902);
  const plasterMap = configureTexture(new THREE.CanvasTexture(pmC), maxAnisotropy, true, 1, 1);
  const plasterBump = configureTexture(new THREE.CanvasTexture(plC), maxAnisotropy, false, 1, 1);
  const plasterNormal = heightCanvasToNormalTexture(plC, 1.35, maxAnisotropy, 1, 1);
  const plasterRoughness = configureTexture(new THREE.CanvasTexture(plRC), maxAnisotropy, false, 1, 1);

  // 6b. Poured Concrete / Laje Albedo + Normal + Roughness (512x512)
  const [cnC, cnCtx] = makeCanvas(512, 512);
  const [cnBC, cnBCtx] = makeCanvas(512, 512);
  const [cnRC, cnRCtx] = makeCanvas(512, 512);
  cnCtx.fillStyle = '#b4afa4';
  cnCtx.fillRect(0, 0, 512, 512);
  cnBCtx.fillStyle = '#808080';
  cnBCtx.fillRect(0, 0, 512, 512);
  cnRCtx.fillStyle = '#e4e4e4';
  cnRCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    cnCtx.fillStyle = 'rgba(78, 74, 68, 0.14)';
    cnCtx.beginPath();
    cnCtx.arc(rand() * 512, rand() * 512, 16 + rand() * 40, 0, Math.PI * 2);
    cnCtx.fill();
  }
  applyFastGrain(cnC, 18, 2, 1001);
  applyFastGrain(cnBC, 24, 2, 1002);
  cnCtx.strokeStyle = 'rgba(66, 62, 56, 0.30)';
  cnCtx.lineWidth = 2;
  cnBCtx.strokeStyle = '#484848';
  cnBCtx.lineWidth = 2;
  for (let y = 0; y < 512; y += 128) {
    for (const ctx of [cnCtx, cnBCtx]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
  }
  const concreteMap = configureTexture(new THREE.CanvasTexture(cnC), maxAnisotropy, true, 1, 1);
  const concreteBump = configureTexture(new THREE.CanvasTexture(cnBC), maxAnisotropy, false, 1, 1);
  const concreteNormal = heightCanvasToNormalTexture(cnBC, 1.6, maxAnisotropy, 1, 1);
  const concreteRoughness = configureTexture(new THREE.CanvasTexture(cnRC), maxAnisotropy, false, 1, 1);

  // 6c. Telha Colonial Ceramic Roof Tiles Albedo + Normal + Roughness (512x512)
  const [ctC, ctCtx] = makeCanvas(512, 512);
  const [ctBC, ctBCtx] = makeCanvas(512, 512);
  const [ctRC, ctRCtx] = makeCanvas(512, 512);
  ctCtx.fillStyle = '#924831';
  ctCtx.fillRect(0, 0, 512, 512);
  ctBCtx.fillStyle = '#707070';
  ctBCtx.fillRect(0, 0, 512, 512);
  ctRCtx.fillStyle = '#c8c8c8';
  ctRCtx.fillRect(0, 0, 512, 512);

  const tCols = 12;
  const tRows = 8;
  const tw = 512 / tCols;
  const th = 512 / tRows;
  for (let r = 0; r < tRows; r++) {
    for (let c = 0; c < tCols; c++) {
      const tx = c * tw;
      const ty = r * th;
      const tone = Math.floor(rand() * 28);
      const soot = rand() > 0.7 ? 16 : 0;
      const tileGrad = ctCtx.createLinearGradient(tx, ty, tx + tw, ty);
      tileGrad.addColorStop(0, `rgb(${118 + tone - soot},${54 + Math.floor(tone * 0.4)},${36 + Math.floor(tone * 0.25)})`);
      tileGrad.addColorStop(0.5, `rgb(${168 + tone - soot},${86 + Math.floor(tone * 0.45)},${54 + Math.floor(tone * 0.35)})`);
      tileGrad.addColorStop(1, `rgb(${108 + tone - soot},${48 + Math.floor(tone * 0.4)},${32 + Math.floor(tone * 0.2)})`);
      ctCtx.fillStyle = tileGrad;
      ctCtx.fillRect(tx, ty, tw - 1, th - 2);
      ctCtx.fillStyle = 'rgba(38, 18, 12, 0.42)';
      ctCtx.fillRect(tx, ty + th - 5, tw, 5);

      const bumpGrad = ctBCtx.createLinearGradient(tx, ty, tx + tw, ty);
      bumpGrad.addColorStop(0, '#464646');
      bumpGrad.addColorStop(0.5, '#e2e2e2');
      bumpGrad.addColorStop(1, '#404040');
      ctBCtx.fillStyle = bumpGrad;
      ctBCtx.fillRect(tx, ty, tw - 1, th - 3);
    }
  }
  // Subtle roof moss/soot mottling
  for (let i = 0; i < 60; i++) {
    ctCtx.fillStyle = 'rgba(42, 48, 30, 0.16)';
    ctCtx.beginPath();
    ctCtx.arc(rand() * 512, rand() * 512, 10 + rand() * 22, 0, Math.PI * 2);
    ctCtx.fill();
  }
  const clayTileMap = configureTexture(new THREE.CanvasTexture(ctC), maxAnisotropy, true, 1, 1);
  const clayTileBump = configureTexture(new THREE.CanvasTexture(ctBC), maxAnisotropy, false, 1, 1);
  const clayTileNormal = heightCanvasToNormalTexture(ctBC, 2.4, maxAnisotropy, 1, 1);
  const clayTileRoughness = configureTexture(new THREE.CanvasTexture(ctRC), maxAnisotropy, false, 1, 1);

  // 6c2. Corrugated Brasilit Fiber-Cement Roof Map + Normal + Roughness (256x256)
  const [crC, crCtx] = makeCanvas(256, 256);
  const [brsC, brsCtx] = makeCanvas(256, 256);
  const [brsRC, brsRCtx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x++) {
    const s = Math.sin((x / 256) * Math.PI * 16);
    const wave = Math.floor(128 + s * 110);
    crCtx.fillStyle = `rgb(${wave},${wave},${wave})`;
    crCtx.fillRect(x, 0, 1, 256);

    const alb = Math.floor(144 + s * 22);
    brsCtx.fillStyle = `rgb(${alb},${alb + 2},${alb + 4})`;
    brsCtx.fillRect(x, 0, 1, 256);

    const rg = Math.floor(195 - s * 28);
    brsRCtx.fillStyle = `rgb(${rg},${rg},${rg})`;
    brsRCtx.fillRect(x, 0, 1, 256);
  }
  // Sheet lap seams & mineral weathering
  brsCtx.strokeStyle = 'rgba(54, 58, 62, 0.36)';
  brsCtx.lineWidth = 2;
  for (const y of [64, 192]) {
    brsCtx.beginPath();
    brsCtx.moveTo(0, y);
    brsCtx.lineTo(256, y);
    brsCtx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    brsCtx.fillStyle = 'rgba(72, 76, 68, 0.14)';
    brsCtx.beginPath();
    brsCtx.arc(rand() * 256, rand() * 256, 8 + rand() * 18, 0, Math.PI * 2);
    brsCtx.fill();
  }
  const corrugatedBump = configureTexture(new THREE.CanvasTexture(crC), maxAnisotropy, false, 2, 1);
  const brasilitMap = configureTexture(new THREE.CanvasTexture(brsC), maxAnisotropy, true, 1, 1);
  const brasilitNormal = heightCanvasToNormalTexture(crC, 2.5, maxAnisotropy, 1, 1);
  const brasilitRoughness = configureTexture(new THREE.CanvasTexture(brsRC), maxAnisotropy, false, 1, 1);

  // 6d. Construction Lumber Wood Grain + Normal (256x256)
  const [wdC, wdCtx] = makeCanvas(256, 256);
  const [wdBC, wdBCtx] = makeCanvas(256, 256);
  wdCtx.fillStyle = '#9c6a3c';
  wdCtx.fillRect(0, 0, 256, 256);
  wdBCtx.fillStyle = '#808080';
  wdBCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 2) {
    const wave = Math.sin(x * 0.14) * 14 + (rand() - 0.5) * 20;
    const r = Math.max(85, Math.min(195, 152 + wave));
    const g = Math.max(52, Math.min(140, 102 + wave * 0.7));
    const b = Math.max(28, Math.min(90, 58 + wave * 0.4));
    wdCtx.fillStyle = `rgb(${Math.floor(r)},${Math.floor(g)},${Math.floor(b)})`;
    wdCtx.fillRect(x, 0, 2, 256);

    const bg = Math.max(70, Math.min(190, Math.floor(128 + wave * 1.4)));
    wdBCtx.fillStyle = `rgb(${bg},${bg},${bg})`;
    wdBCtx.fillRect(x, 0, 2, 256);
  }
  const woodMap = configureTexture(new THREE.CanvasTexture(wdC), maxAnisotropy, true, 1, 2);
  const woodBump = configureTexture(new THREE.CanvasTexture(wdBC), maxAnisotropy, false, 1, 2);
  const woodNormal = heightCanvasToNormalTexture(wdBC, 1.6, maxAnisotropy, 1, 2);

  // 6e. Tree Bark + Normal (256x256)
  const [bkC, bkCtx] = makeCanvas(256, 256);
  const [bkBC, bkBCtx] = makeCanvas(256, 256);
  bkCtx.fillStyle = '#564130';
  bkCtx.fillRect(0, 0, 256, 256);
  bkBCtx.fillStyle = '#7c7c7c';
  bkBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const h = 16 + rand() * 48;
    const shade = Math.floor(rand() * 44);
    bkCtx.fillStyle = `rgb(${64 + shade},${48 + Math.floor(shade * 0.75)},${34 + Math.floor(shade * 0.55)})`;
    bkCtx.fillRect(x, y, 3, h);
    const bg = 60 + shade * 2.2;
    bkBCtx.fillStyle = `rgb(${bg},${bg},${bg})`;
    bkBCtx.fillRect(x, y, 3, h);
  }
  const barkMap = configureTexture(new THREE.CanvasTexture(bkC), maxAnisotropy, true, 2, 2);
  const barkBump = configureTexture(new THREE.CanvasTexture(bkBC), maxAnisotropy, false, 2, 2);
  const barkNormal = heightCanvasToNormalTexture(bkBC, 2.2, maxAnisotropy, 2, 2);

  // 6f. Organic Alpha-Cutout Tropical Leaf Cluster Texture + Normal (256x256)
  const [flC, flCtx] = makeCanvas(256, 256);
  const [flBC, flBCtx] = makeCanvas(256, 256);
  flCtx.clearRect(0, 0, 256, 256);
  flBCtx.fillStyle = '#707070';
  flBCtx.fillRect(0, 0, 256, 256);

  // Subtle dark woody interior twigs
  flCtx.strokeStyle = '#544634';
  flCtx.lineWidth = 4;
  for (let t = 0; t < 7; t++) {
    const ang = (t / 7) * Math.PI * 2 + rand() * 0.4;
    flCtx.beginPath();
    flCtx.moveTo(128, 128);
    flCtx.lineTo(128 + Math.cos(ang) * 76, 128 + Math.sin(ang) * 76);
    flCtx.stroke();
  }

  // Dense overlapping pointed leaves inside organic circular cluster radius (no hard box edges!)
  for (let i = 0; i < 165; i++) {
    const rad = Math.pow(rand(), 0.58) * 102;
    const theta = rand() * Math.PI * 2;
    const lx = 128 + Math.cos(theta) * rad;
    const ly = 128 + Math.sin(theta) * rad;
    const len = 16 + rand() * 18;
    const wid = 7 + rand() * 7;
    const ang = theta + (rand() - 0.5) * 1.1;

    // Inner leaves slightly darker for depth AO; outer leaves luminous sage-white for per-instance color tinting
    const depthFactor = 0.62 + 0.38 * (rad / 102);
    const val = Math.floor((182 + rand() * 68) * depthFactor);
    const rCol = Math.min(255, Math.floor(val * 0.90));
    const gCol = Math.min(255, val);
    const bCol = Math.min(255, Math.floor(val * 0.84));

    const drawLeaf = (ctx: CanvasRenderingContext2D, fill: string, midrib?: string) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.55, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      if (midrib) {
        ctx.strokeStyle = midrib;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-len * 0.42, 0);
        ctx.lineTo(len * 0.46, 0);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawLeaf(
      flCtx,
      `rgb(${rCol},${gCol},${bCol})`,
      `rgba(${Math.floor(rCol * 0.72)},${Math.floor(gCol * 0.80)},${Math.floor(bCol * 0.68)},0.55)`,
    );
    const bg = Math.floor(96 + 135 * depthFactor);
    drawLeaf(flBCtx, `rgb(${bg},${bg},${bg})`);
  }
  const foliageMap = configureTexture(new THREE.CanvasTexture(flC), maxAnisotropy, true, 1, 1, true);
  const foliageBump = configureTexture(new THREE.CanvasTexture(flBC), maxAnisotropy, false, 1, 1, true);
  const foliageNormal = heightCanvasToNormalTexture(flBC, 1.9, maxAnisotropy, 1, 1, true);

  // 6g. Pinnate Coconut Palm Frond Alpha-Cutout + Normal (256x256, petiole at bottom y=256 -> tip y=0)
  const [pfC, pfCtx] = makeCanvas(256, 256);
  const [pfBC, pfBCtx] = makeCanvas(256, 256);
  pfCtx.clearRect(0, 0, 256, 256);
  pfBCtx.fillStyle = '#808080';
  pfBCtx.fillRect(0, 0, 256, 256);

  // Central woody rachis spine
  pfCtx.strokeStyle = '#9aa86c';
  pfCtx.lineWidth = 5;
  pfCtx.beginPath();
  pfCtx.moveTo(128, 254);
  pfCtx.lineTo(128, 8);
  pfCtx.stroke();
  pfBCtx.strokeStyle = '#d4d4d4';
  pfBCtx.lineWidth = 5;
  pfBCtx.beginPath();
  pfBCtx.moveTo(128, 254);
  pfBCtx.lineTo(128, 8);
  pfBCtx.stroke();

  const leafletPairs = 26;
  for (let i = 0; i < leafletPairs; i++) {
    const t = i / (leafletPairs - 1); // 0 = base, 1 = tip
    const py = 240 - t * 224;
    const span = (114 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.92 + 0.14)) * (0.85 + rand() * 0.25);
    const sweepUp = 28 + t * 18;
    const shade = Math.floor(175 + rand() * 64);

    for (const side of [-1, 1]) {
      const tipX = 128 + side * span;
      const tipY = py - sweepUp;
      const midX = 128 + side * span * 0.52;
      const midY = py - sweepUp * 0.56;

      pfCtx.fillStyle = `rgb(${Math.floor(shade * 0.84)},${shade},${Math.floor(shade * 0.72)})`;
      pfCtx.beginPath();
      pfCtx.moveTo(128, py - 3.5);
      pfCtx.quadraticCurveTo(midX, midY - 4.5, tipX, tipY);
      pfCtx.quadraticCurveTo(midX, midY + 4.5, 128, py + 3.5);
      pfCtx.closePath();
      pfCtx.fill();

      const bg = 110 + (side > 0 ? 35 : 0) + Math.floor(rand() * 45);
      pfBCtx.fillStyle = `rgb(${bg},${bg},${bg})`;
      pfBCtx.beginPath();
      pfBCtx.moveTo(128, py - 3.5);
      pfBCtx.quadraticCurveTo(midX, midY - 4.5, tipX, tipY);
      pfBCtx.quadraticCurveTo(midX, midY + 4.5, 128, py + 3.5);
      pfBCtx.closePath();
      pfBCtx.fill();
    }
  }
  const palmFrondMap = configureTexture(new THREE.CanvasTexture(pfC), maxAnisotropy, true, 1, 1, true);
  const palmFrondNormal = heightCanvasToNormalTexture(pfBC, 1.8, maxAnisotropy, 1, 1, true);

  // 7. Realistic House Window Albedo + Roughness (256x256, curtain interior depth + sash mullions)
  const [wnC, wnCtx] = makeCanvas(256, 256);
  const [wnRC, wnRCtx] = makeCanvas(256, 256);
  const winGrad = wnCtx.createLinearGradient(0, 0, 0, 256);
  winGrad.addColorStop(0, '#162432');
  winGrad.addColorStop(0.55, '#22364a');
  winGrad.addColorStop(1, '#121b24');
  wnCtx.fillStyle = winGrad;
  wnCtx.fillRect(0, 0, 256, 256);

  // Soft interior curtain / blind folds behind glass
  for (let cx = 16; cx < 112; cx += 16) {
    wnCtx.fillStyle = 'rgba(218, 212, 198, 0.14)';
    wnCtx.fillRect(cx, 16, 8, 224);
  }
  for (let cx = 152; cx < 240; cx += 16) {
    wnCtx.fillStyle = 'rgba(210, 204, 192, 0.10)';
    wnCtx.fillRect(cx, 16, 8, 224);
  }
  // Glass specular smoothness (very low roughness = ~0.09)
  wnRCtx.fillStyle = '#181818';
  wnRCtx.fillRect(0, 0, 256, 256);

  // Dark anodized aluminum / painted steel outer sash & central sliding mullions
  wnCtx.strokeStyle = '#252a30';
  wnCtx.lineWidth = 18;
  wnCtx.strokeRect(9, 9, 238, 238);
  wnCtx.fillStyle = '#2b3138';
  wnCtx.fillRect(122, 0, 12, 256);
  wnCtx.fillRect(0, 124, 256, 8);

  // Frame bars much more matte than glass (~0.55)
  wnRCtx.strokeStyle = '#909090';
  wnRCtx.lineWidth = 18;
  wnRCtx.strokeRect(9, 9, 238, 238);
  wnRCtx.fillStyle = '#909090';
  wnRCtx.fillRect(122, 0, 12, 256);
  wnRCtx.fillRect(0, 124, 256, 8);

  const windowMap = configureTexture(new THREE.CanvasTexture(wnC), maxAnisotropy, true, 1, 1, true);
  const windowRoughness = configureTexture(new THREE.CanvasTexture(wnRC), maxAnisotropy, false, 1, 1, true);

  // 7b. Slatted Metal Door / Portão / Awning Subtle Ribbed Detail (256x256 neutral bright for tinting)
  const [mdC, mdCtx] = makeCanvas(256, 256);
  const [mdBC, mdBCtx] = makeCanvas(256, 256);
  const [mdRC, mdRCtx] = makeCanvas(256, 256);
  mdCtx.fillStyle = '#ebebeb';
  mdCtx.fillRect(0, 0, 256, 256);
  mdBCtx.fillStyle = '#828282';
  mdBCtx.fillRect(0, 0, 256, 256);
  mdRCtx.fillStyle = '#8c8c8c'; // ~0.55 roughness
  mdRCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    mdCtx.fillStyle = 'rgba(0,0,0,0.08)';
    mdCtx.fillRect(x, 0, 3, 256);
    mdCtx.fillStyle = 'rgba(255,255,255,0.08)';
    mdCtx.fillRect(x + 3, 0, 2, 256);
    mdBCtx.fillStyle = '#4c4c4c';
    mdBCtx.fillRect(x, 0, 3, 256);
    mdBCtx.fillStyle = '#b4b4b4';
    mdBCtx.fillRect(x + 3, 0, 3, 256);
  }
  for (let y = 0; y < 256; y += 64) {
    mdCtx.fillStyle = 'rgba(0,0,0,0.10)';
    mdCtx.fillRect(0, y, 256, 3);
    mdBCtx.fillStyle = '#383838';
    mdBCtx.fillRect(0, y, 256, 3);
  }
  const metalDoorMap = configureTexture(new THREE.CanvasTexture(mdC), maxAnisotropy, true, 1, 1);
  const metalDoorNormal = heightCanvasToNormalTexture(mdBC, 1.5, maxAnisotropy, 1, 1);
  const metalDoorRoughness = configureTexture(new THREE.CanvasTexture(mdRC), maxAnisotropy, false, 1, 1);

  // 8. Mercearia & Pipas do Seu Zé Painted Sign
  const [sgC, sgCtx] = makeCanvas(512, 160);
  sgCtx.fillStyle = '#dfb44b';
  sgCtx.fillRect(0, 0, 512, 160);
  sgCtx.strokeStyle = '#1b4965';
  sgCtx.lineWidth = 10;
  sgCtx.strokeRect(8, 8, 496, 144);
  sgCtx.fillStyle = '#b84339';
  sgCtx.beginPath();
  sgCtx.moveTo(58, 28);
  sgCtx.lineTo(88, 68);
  sgCtx.lineTo(58, 128);
  sgCtx.lineTo(28, 68);
  sgCtx.closePath();
  sgCtx.fill();
  sgCtx.fillStyle = '#16324f';
  sgCtx.font = 'bold 34px sans-serif';
  sgCtx.fillText('MERCEARIA & PIPAS', 112, 66);
  sgCtx.fillStyle = '#9e3226';
  sgCtx.font = 'bold 38px sans-serif';
  sgCtx.fillText('DO SEU ZÉ', 175, 114);
  const shopSignMap = configureTexture(new THREE.CanvasTexture(sgC), maxAnisotropy, true, 1, 1, true);

  // 8b. Pipas da Laje · Favela Painted Sign
  const [fsgC, fsgCtx] = makeCanvas(512, 160);
  fsgCtx.fillStyle = '#202a38';
  fsgCtx.fillRect(0, 0, 512, 160);
  fsgCtx.strokeStyle = '#d16a2a';
  fsgCtx.lineWidth = 10;
  fsgCtx.strokeRect(8, 8, 496, 144);
  fsgCtx.fillStyle = '#389957';
  fsgCtx.beginPath();
  fsgCtx.moveTo(58, 26);
  fsgCtx.lineTo(94, 72);
  fsgCtx.lineTo(58, 130);
  fsgCtx.lineTo(22, 72);
  fsgCtx.closePath();
  fsgCtx.fill();
  fsgCtx.fillStyle = '#e5bd3e';
  fsgCtx.font = 'bold 34px sans-serif';
  fsgCtx.fillText('PIPAS DA LAJE', 118, 68);
  fsgCtx.fillStyle = '#edece6';
  fsgCtx.font = 'bold 30px sans-serif';
  fsgCtx.fillText('MORRO DO PAREDÃO', 118, 114);
  const favelaShopSignMap = configureTexture(new THREE.CanvasTexture(fsgC), maxAnisotropy, true, 1, 1, true);

  // 9. Soft Contact Shadow Radial Disc
  const [csC, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(12, 16, 22, 0.52)');
  csGrad.addColorStop(0.55, 'rgba(12, 16, 22, 0.22)');
  csGrad.addColorStop(1, 'rgba(12, 16, 22, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(csC);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  contactShadowMap.needsUpdate = true;

  const allTextures = [
    asphaltMap,
    asphaltBump,
    asphaltNormal,
    asphaltRoughness,
    sidewalkMap,
    sidewalkNormal,
    sidewalkRoughness,
    dirtRoadMap,
    dirtRoadBump,
    dirtRoadNormal,
    dirtRoadRoughness,
    dirtPitchMap,
    dirtPitchNormal,
    grassHillMap,
    terrainDetailMap,
    terrainBumpMap,
    rockMap,
    rockNormal,
    rockRoughness,
    brickMap,
    brickBump,
    brickNormal,
    brickRoughness,
    plasterMap,
    plasterBump,
    plasterNormal,
    plasterRoughness,
    concreteMap,
    concreteBump,
    concreteNormal,
    concreteRoughness,
    clayTileMap,
    clayTileBump,
    clayTileNormal,
    clayTileRoughness,
    brasilitMap,
    brasilitNormal,
    brasilitRoughness,
    corrugatedBump,
    woodMap,
    woodBump,
    woodNormal,
    barkMap,
    barkBump,
    barkNormal,
    foliageMap,
    foliageBump,
    foliageNormal,
    palmFrondMap,
    palmFrondNormal,
    windowMap,
    windowRoughness,
    metalDoorMap,
    metalDoorNormal,
    metalDoorRoughness,
    shopSignMap,
    favelaShopSignMap,
    contactShadowMap,
  ];

  return {
    asphaltMap,
    asphaltBump,
    asphaltNormal,
    asphaltRoughness,
    sidewalkMap,
    sidewalkNormal,
    sidewalkRoughness,
    dirtRoadMap,
    dirtRoadBump,
    dirtRoadNormal,
    dirtRoadRoughness,
    dirtPitchMap,
    dirtPitchNormal,
    grassHillMap,
    terrainDetailMap,
    terrainBumpMap,
    rockMap,
    rockNormal,
    rockRoughness,
    brickMap,
    brickBump,
    brickNormal,
    brickRoughness,
    plasterMap,
    plasterBump,
    plasterNormal,
    plasterRoughness,
    concreteMap,
    concreteBump,
    concreteNormal,
    concreteRoughness,
    clayTileMap,
    clayTileBump,
    clayTileNormal,
    clayTileRoughness,
    brasilitMap,
    brasilitNormal,
    brasilitRoughness,
    corrugatedBump,
    woodMap,
    woodBump,
    woodNormal,
    barkMap,
    barkBump,
    barkNormal,
    foliageMap,
    foliageBump,
    foliageNormal,
    palmFrondMap,
    palmFrondNormal,
    windowMap,
    windowRoughness,
    metalDoorMap,
    metalDoorNormal,
    metalDoorRoughness,
    shopSignMap,
    favelaShopSignMap,
    contactShadowMap,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
