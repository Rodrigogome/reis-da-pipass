import {
  computeFrameLayout,
  getModelId,
  type KiteCustomizationConfig,
  type KiteModelId,
  type SilkShape,
} from './kiteCustomization';
import {
  evaluateKiteSilkColor,
  KITE_PROPORTIONS,
  VARIANT_KITE_SPECS,
  variantHalfWidthAtY,
} from './kiteModel';

export const WHITE_LINE_TUBE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">
  <defs>
    <linearGradient id="tubeCore" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#9C7A54"/>
      <stop offset="50%" stop-color="#CFA97E"/>
      <stop offset="100%" stop-color="#8A6743"/>
    </linearGradient>
    <linearGradient id="threadBody" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#D7DEE8"/>
      <stop offset="28%" stop-color="#FFFFFF"/>
      <stop offset="68%" stop-color="#F8FAFC"/>
      <stop offset="100%" stop-color="#CBD5E1"/>
    </linearGradient>
  </defs>
  <!-- Top & bottom cardboard/plastic inner tube rims -->
  <ellipse cx="48" cy="14" rx="15" ry="4.5" fill="#7C5E3C"/>
  <rect x="33" y="14" width="30" height="68" rx="2" fill="url(#tubeCore)"/>
  <ellipse cx="48" cy="82" rx="15" ry="4.5" fill="#7C5E3C"/>
  <ellipse cx="48" cy="14" rx="10" ry="2.6" fill="#3B2A1A"/>
  <!-- Wound white thread cylinder -->
  <rect x="26" y="21" width="44" height="54" rx="5" fill="url(#threadBody)" stroke="#94A3B8" stroke-width="1.4"/>
  <!-- Horizontal thread wrap ridges -->
  <g stroke="#CBD5E1" stroke-width="1.15" opacity="0.85">
    <path d="M27 27 Q48 30 69 27"/>
    <path d="M27 33 Q48 36 69 33"/>
    <path d="M27 39 Q48 42 69 39"/>
    <path d="M27 45 Q48 48 69 45"/>
    <path d="M27 51 Q48 54 69 51"/>
    <path d="M27 57 Q48 60 69 57"/>
    <path d="M27 63 Q48 66 69 63"/>
    <path d="M27 69 Q48 72 69 69"/>
  </g>
  <!-- Small paper band label -->
  <rect x="35" y="42" width="26" height="12" rx="2" fill="#0EA5E9" opacity="0.9"/>
  <text x="48" y="50.5" text-anchor="middle" font-family="sans-serif" font-size="7" font-weight="900" fill="#FFFFFF">FIO 10</text>
  <!-- Loose white thread tail -->
  <path d="M69 31 C79 34, 83 45, 76 56 C71 63, 77 73, 84 78" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round"/>
</svg>`;

export const WHITE_LINE_TUBE_IMAGE_URL = `data:image/svg+xml;utf8,${encodeURIComponent(WHITE_LINE_TUBE_SVG)}`;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderShapeSvg(
  shape: SilkShape,
  minX: number,
  minY: number,
  spanW: number,
  spanH: number,
): string {
  const cx = minX + (shape.x * 0.5 + 0.5) * spanW;
  const cy = minY + (0.5 - shape.y * 0.5) * spanH;
  const w = Math.max(2, shape.width * shape.scale * spanW * 0.5);
  const h = Math.max(2, shape.height * shape.scale * spanH * 0.5);
  const color = escapeXml(shape.color || '#ef4444');
  const transform = `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${(-shape.rotationDeg).toFixed(1)})`;

  switch (shape.kind) {
    case 'band':
    case 'stripe_v':
    case 'half':
      return `<rect x="${(-w * 0.5).toFixed(2)}" y="${(-h * 0.5).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${color}" transform="${transform}"/>`;
    case 'circle':
      return `<ellipse cx="0" cy="0" rx="${(w * 0.5).toFixed(2)}" ry="${(h * 0.5).toFixed(2)}" fill="${color}" transform="${transform}"/>`;
    case 'triangle':
      return `<polygon points="0,${(-h * 0.55).toFixed(2)} ${(w * 0.52).toFixed(2)},${(h * 0.45).toFixed(2)} ${(-w * 0.52).toFixed(2)},${(h * 0.45).toFixed(2)}" fill="${color}" transform="${transform}"/>`;
    case 'diamond':
      return `<polygon points="0,${(-h * 0.55).toFixed(2)} ${(w * 0.5).toFixed(2)},0 0,${(h * 0.55).toFixed(2)} ${(-w * 0.5).toFixed(2)},0" fill="${color}" transform="${transform}"/>`;
    case 'star': {
      const spikes = 5;
      const rxO = w * 0.52;
      const ryO = h * 0.52;
      const rxI = rxO * 0.42;
      const ryI = ryO * 0.42;
      const pts: string[] = [];
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes - Math.PI / 2;
        const rx = i % 2 === 0 ? rxO : rxI;
        const ry = i % 2 === 0 ? ryO : ryI;
        pts.push(`${(Math.cos(ang) * rx).toFixed(2)},${(Math.sin(ang) * ry).toFixed(2)}`);
      }
      return `<polygon points="${pts.join(' ')}" fill="${color}" transform="${transform}"/>`;
    }
    case 'chevron': {
      const hw = w * 0.5;
      const hh = h * 0.5;
      const thick = Math.max(2, h * 0.34);
      const pts = [
        `${(-hw).toFixed(2)},${(hh - thick).toFixed(2)}`,
        `0,${(-hh).toFixed(2)}`,
        `${hw.toFixed(2)},${(hh - thick).toFixed(2)}`,
        `${hw.toFixed(2)},${hh.toFixed(2)}`,
        `0,${(-hh + thick).toFixed(2)}`,
        `${(-hw).toFixed(2)},${hh.toFixed(2)}`,
      ].join(' ');
      return `<polygon points="${pts}" fill="${color}" transform="${transform}"/>`;
    }
    case 'cross': {
      const armW = Math.max(2, w * 0.34);
      const armH = Math.max(2, h * 0.34);
      return `<g transform="${transform}"><rect x="${(-armW * 0.5).toFixed(2)}" y="${(-h * 0.5).toFixed(2)}" width="${armW.toFixed(2)}" height="${h.toFixed(2)}" fill="${color}"/><rect x="${(-w * 0.5).toFixed(2)}" y="${(-armH * 0.5).toFixed(2)}" width="${w.toFixed(2)}" height="${armH.toFixed(2)}" fill="${color}"/></g>`;
    }
    case 'checker': {
      const cols = 4;
      const rows = 4;
      const cw = w / cols;
      const ch = h / rows;
      let rects = '';
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 === 0) {
            const rx = -w * 0.5 + c * cw;
            const ry = -h * 0.5 + r * ch;
            rects += `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${(cw + 0.3).toFixed(2)}" height="${(ch + 0.3).toFixed(2)}" fill="${color}"/>`;
          }
        }
      }
      return `<g transform="${transform}">${rects}</g>`;
    }
    case 'sunburst': {
      const rays = 8;
      let tris = '';
      for (let i = 0; i < rays; i++) {
        const a0 = (i / rays) * Math.PI * 2;
        const a1 = a0 + Math.PI / rays;
        const p1 = `${(Math.cos(a0) * w * 0.6).toFixed(2)},${(Math.sin(a0) * h * 0.6).toFixed(2)}`;
        const p2 = `${(Math.cos(a1) * w * 0.6).toFixed(2)},${(Math.sin(a1) * h * 0.6).toFixed(2)}`;
        tris += `<polygon points="0,0 ${p1} ${p2}" fill="${color}"/>`;
      }
      return `<g transform="${transform}">${tris}</g>`;
    }
    case 'frame_border': {
      const stroke = Math.max(2, Math.min(w, h) * 0.14);
      return `<rect x="${(-w * 0.5 + stroke * 0.5).toFixed(2)}" y="${(-h * 0.5 + stroke * 0.5).toFixed(2)}" width="${Math.max(1, w - stroke).toFixed(2)}" height="${Math.max(1, h - stroke).toFixed(2)}" fill="none" stroke="${color}" stroke-width="${stroke.toFixed(2)}" transform="${transform}"/>`;
    }
  }
}

function buildTradicionalClassicSvg(
  silkBounds: { minX: number; maxX: number; minY: number; maxY: number },
  yBot: number,
  yUpper: number,
  upperWidth: number,
): string {
  const cols = 10;
  const rows = 12;
  const cellW = (silkBounds.maxX - silkBounds.minX) / cols;
  const cellH = (silkBounds.maxY - silkBounds.minY) / rows;
  const palette = {
    yellow: '#d6c610',
    purple: '#6e2ca6',
    red: '#c61814',
  };
  let rects = '';
  for (let r = 0; r < rows; r++) {
    const tTop = (r + 0.5) / rows;
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols;
      const xNorm = (u - 0.5) * upperWidth;
      const colorKey = evaluateKiteSilkColor(xNorm, tTop);
      const x = silkBounds.minX + c * cellW;
      const y = silkBounds.minY + r * cellH;
      rects += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cellW + 0.4).toFixed(2)}" height="${(cellH + 0.4).toFixed(2)}" fill="${palette[colorKey]}"/>`;
    }
  }
  void yBot;
  void yUpper;
  return rects;
}

function buildPeixinhoClassicSvg(size: number): string {
  const half = size * 0.5;
  const blue = '#669ec2';
  const cream = '#ded9cf';
  const charcoal = '#585046';
  const quads: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  let out = `<rect x="0" y="0" width="${size}" height="${size}" fill="${blue}"/>`;
  const wingOffset = size * 0.105;
  for (const [sx, sy] of quads) {
    out += `<g transform="translate(${half},${half}) scale(${sx},${sy})">
      <polygon points="${(size * 0.06).toFixed(1)},${(size * 0.06).toFixed(1)} ${(size * 0.48).toFixed(1)},${(size * 0.04).toFixed(1)} ${(size * 0.48).toFixed(1)},${(size * 0.48).toFixed(1)} ${(size * 0.04).toFixed(1)},${(size * 0.48).toFixed(1)}" fill="${cream}"/>
      <polygon points="${wingOffset.toFixed(1)},${wingOffset.toFixed(1)} ${(size * 0.48).toFixed(1)},${(wingOffset - size * 0.02).toFixed(1)} ${(size * 0.48).toFixed(1)},${(size * 0.48).toFixed(1)} ${(wingOffset - size * 0.02).toFixed(1)},${(size * 0.48).toFixed(1)}" fill="${charcoal}"/>
      <rect x="0" y="0" width="${(size * 0.058).toFixed(1)}" height="${(size * 0.48).toFixed(1)}" fill="${blue}"/>
      <rect x="0" y="0" width="${(size * 0.48).toFixed(1)}" height="${(size * 0.058).toFixed(1)}" fill="${blue}"/>
    </g>`;
  }
  const cell = size * 0.046;
  const c0 = half - cell * 1.5;
  for (let gx = 0; gx < 3; gx++) {
    for (let gy = 0; gy < 3; gy++) {
      const fill = gx === 1 && gy === 1 ? cream : gx === 1 || gy === 1 ? charcoal : '#7bb3d4';
      out += `<rect x="${(c0 + gx * cell).toFixed(1)}" y="${(c0 + gy * cell).toFixed(1)}" width="${(cell + 0.5).toFixed(1)}" height="${(cell + 0.5).toFixed(1)}" fill="${fill}"/>`;
    }
  }
  return out;
}

/**
 * Generates an accurate SVG thumbnail string reflecting a kite's model silhouette
 * AND current customization (colors, patterns, and frame geometry for tradicional).
 */
export function buildKiteThumbnailSvg(
  modelIdInput: KiteModelId,
  customization: KiteCustomizationConfig,
  clipUid = 'kclip',
): string {
  const size = 100;
  const modelId = getModelId({ modelId: modelIdInput });
  const clipId = `${clipUid}_${modelId}`;

  if (modelId === 'tradicional') {
    const layout = computeFrameLayout(customization.frame);
    const scale = 128;
    const cx = size * 0.5;
    const cy = size * 0.51;
    const toSvgX = (xNorm: number) => cx + xNorm * scale;
    const toSvgY = (yNorm: number) => cy - yNorm * scale;

    const topTip = { x: toSvgX(layout.spineOffsetX), y: toSvgY(layout.yTop) };
    const botTip = { x: toSvgX(layout.spineOffsetX), y: toSvgY(layout.yBot) };
    const upperLeft = {
      x: toSvgX(layout.upperOffsetX - layout.upperWidth * 0.5),
      y: toSvgY(layout.yUpper),
    };
    const upperRight = {
      x: toSvgX(layout.upperOffsetX + layout.upperWidth * 0.5),
      y: toSvgY(layout.yUpper),
    };
    const lowerLeft = {
      x: toSvgX(layout.lowerOffsetX - layout.lowerWidth * 0.5),
      y: toSvgY(layout.yLower),
    };
    const lowerRight = {
      x: toSvgX(layout.lowerOffsetX + layout.lowerWidth * 0.5),
      y: toSvgY(layout.yLower),
    };

    // Silk covers ONLY below yUpper down to yBot (leaving uncovered top bico triangle)
    const silkPoly = [
      `${upperLeft.x.toFixed(1)},${upperLeft.y.toFixed(1)}`,
      `${upperRight.x.toFixed(1)},${upperRight.y.toFixed(1)}`,
      `${lowerRight.x.toFixed(1)},${lowerRight.y.toFixed(1)}`,
      `${botTip.x.toFixed(1)},${botTip.y.toFixed(1)}`,
      `${lowerLeft.x.toFixed(1)},${lowerLeft.y.toFixed(1)}`,
    ].join(' ');

    const minX = Math.min(upperLeft.x, lowerLeft.x);
    const maxX = Math.max(upperRight.x, lowerRight.x);
    const minY = upperLeft.y;
    const maxY = botTip.y;

    let silkContent = '';
    if (customization.useClassicSilk) {
      silkContent = buildTradicionalClassicSvg(
        { minX, maxX, minY, maxY },
        layout.yBot,
        layout.yUpper,
        KITE_PROPORTIONS.upperWidth,
      );
    } else {
      const baseColor = escapeXml(customization.silkBaseColor || '#f8fafc');
      silkContent = `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${(maxX - minX).toFixed(1)}" height="${(maxY - minY).toFixed(1)}" fill="${baseColor}"/>`;
      for (const s of customization.shapes) {
        silkContent += renderShapeSvg(s, minX, minY, maxX - minX, maxY - minY);
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <defs>
        <clipPath id="${clipId}">
          <polygon points="${silkPoly}"/>
        </clipPath>
      </defs>
      <!-- Tiny rabiola tail cue -->
      <path d="M ${botTip.x.toFixed(1)} ${botTip.y.toFixed(1)} Q ${(botTip.x - 6).toFixed(1)} ${(botTip.y + 7).toFixed(1)}, ${(botTip.x - 13).toFixed(1)} ${(botTip.y + 9).toFixed(1)}" stroke="#CBD5E1" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <!-- Silk surface clipped strictly below upper stick -->
      <g clip-path="url(#${clipId})">${silkContent}</g>
      <!-- Perimeter cord outline around uncovered top bico -->
      <polygon points="${topTip.x.toFixed(1)},${topTip.y.toFixed(1)} ${upperRight.x.toFixed(1)},${upperRight.y.toFixed(1)} ${lowerRight.x.toFixed(1)},${lowerRight.y.toFixed(1)} ${botTip.x.toFixed(1)},${botTip.y.toFixed(1)} ${lowerLeft.x.toFixed(1)},${lowerLeft.y.toFixed(1)} ${upperLeft.x.toFixed(1)},${upperLeft.y.toFixed(1)}" fill="none" stroke="#94A3B8" stroke-width="1.1"/>
      <!-- 3 Bamboo sticks visible -->
      <line x1="${topTip.x.toFixed(1)}" y1="${topTip.y.toFixed(1)}" x2="${botTip.x.toFixed(1)}" y2="${botTip.y.toFixed(1)}" stroke="#B68F52" stroke-width="2.1" stroke-linecap="round"/>
      <line x1="${upperLeft.x.toFixed(1)}" y1="${upperLeft.y.toFixed(1)}" x2="${upperRight.x.toFixed(1)}" y2="${upperRight.y.toFixed(1)}" stroke="#B68F52" stroke-width="1.7" stroke-linecap="round"/>
      <line x1="${lowerLeft.x.toFixed(1)}" y1="${lowerLeft.y.toFixed(1)}" x2="${lowerRight.x.toFixed(1)}" y2="${lowerRight.y.toFixed(1)}" stroke="#B68F52" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`;
  }

  // Variant models: peixinho, raia, flechinha (NO sticks on front!)
  const spec = VARIANT_KITE_SPECS[modelId];
  const scale = 132;
  const cx = size * 0.5;
  const cy = size * 0.49;

  const sampleCount = 16;
  const rightPts: string[] = [];
  const leftPts: string[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const frac = i / sampleCount;
    const yNorm = spec.yTop + (spec.yBot - spec.yTop) * frac;
    const hw = variantHalfWidthAtY(modelId, yNorm);
    const sxR = cx + hw * scale;
    const sxL = cx - hw * scale;
    const sy = cy - yNorm * scale;
    rightPts.push(`${sxR.toFixed(1)},${sy.toFixed(1)}`);
    leftPts.unshift(`${sxL.toFixed(1)},${sy.toFixed(1)}`);
  }
  const polyPts = [...rightPts, ...leftPts].join(' ');
  const minX = cx - spec.halfW * scale;
  const maxX = cx + spec.halfW * scale;
  const minY = cy - spec.yTop * scale;
  const maxY = cy - spec.yBot * scale;

  let silkContent = '';
  if (customization.useClassicSilk) {
    if (modelId === 'peixinho') {
      silkContent = buildPeixinhoClassicSvg(size);
    } else {
      const defColor = modelId === 'raia' ? '#59c800' : '#e64005';
      silkContent = `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${(maxX - minX).toFixed(1)}" height="${(maxY - minY).toFixed(1)}" fill="${defColor}"/>`;
    }
  } else {
    const defColor =
      modelId === 'raia' ? '#59c800' : modelId === 'flechinha' ? '#e64005' : '#669ec2';
    const baseColor = escapeXml(customization.silkBaseColor || defColor);
    silkContent = `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${(maxX - minX).toFixed(1)}" height="${(maxY - minY).toFixed(1)}" fill="${baseColor}"/>`;
    for (const s of customization.shapes) {
      silkContent += renderShapeSvg(s, minX, minY, maxX - minX, maxY - minY);
    }
  }

  const tailSvg = spec.hasRabiola
    ? `<path d="M ${cx.toFixed(1)} ${maxY.toFixed(1)} Q ${(cx - 5).toFixed(1)} ${(maxY + 6).toFixed(1)}, ${(cx - 11).toFixed(1)} ${(maxY + 8).toFixed(1)}" stroke="#CBD5E1" stroke-width="1.3" fill="none" stroke-linecap="round"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <clipPath id="${clipId}">
        <polygon points="${polyPts}"/>
      </clipPath>
    </defs>
    ${tailSvg}
    <g clip-path="url(#${clipId})">${silkContent}</g>
    <polygon points="${polyPts}" fill="none" stroke="rgba(15,23,42,0.45)" stroke-width="1.2"/>
  </svg>`;
}

export function kiteThumbnailDataUri(
  modelId: KiteModelId,
  customization: KiteCustomizationConfig,
): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    buildKiteThumbnailSvg(modelId, customization),
  )}`;
}
