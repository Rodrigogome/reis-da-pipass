import * as THREE from 'three';
import { createDelicateThreadMaterial } from './kiteLine';
import type { TailConfig } from './tailConfig';
import type { TailPhysics, Vec3Like } from './TailPhysics';

function createPaperGrainDataTexture(strength: number): THREE.DataTexture {
  const width = 32;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Micro-fibra sutil + amassado leve longitudinal
      const h = Math.sin(x * 1.9 + y * 0.7) * 0.5 + Math.cos(y * 1.3 - x * 0.8) * 0.5;
      const fold = Math.sin((y / height) * Math.PI * 5.0) * 0.45;
      const lum = Math.max(
        180,
        Math.min(255, Math.round(255 * (1 - strength * 0.35 + (h * 0.5 + fold * 0.5) * strength * 0.3))),
      );
      const idx = (y * width + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function createSerratedEdgeAlphaTexture(): THREE.DataTexture {
  const width = 32;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = nó na linha, 1 = ponta livre
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const edgeDist = Math.min(u, 1 - u);
      // Borda levemente serrilhada à tesoura sem corroer demais a largura útil da fitinha
      const edgeSerra = 0.022 + Math.sin(v * Math.PI * 12) * 0.014;
      const tipV = 1.0 - Math.abs(u - 0.5) * 0.12;
      const inside = edgeDist > edgeSerra && v < tipV;
      const alpha = inside ? 255 : 0;
      const idx = (y * width + x) * 4;
      data[idx] = alpha;
      data[idx + 1] = alpha;
      data[idx + 2] = alpha;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renderizador 3D modular da rabiola:
 * - 1 linha fina contínua (`THREE.Line`) para o cordão central de algodão.
 * - 1 único `THREE.Mesh` dinâmico (`BufferGeometry`) agrupando todas as fitinhas
 *   com textura procedural de papel/seda, alphaMap serrilhado, vertex colors e LOD por distância.
 */
export class TailRenderer {
  public readonly group = new THREE.Group();
  public cordLineGeo: THREE.BufferGeometry | null = null;
  public cordLineMat: THREE.ShaderMaterial;
  public cordLine: THREE.Line | null = null;

  public ribbonGeo: THREE.BufferGeometry | null = null;
  public ribbonMat: THREE.MeshStandardMaterial;
  public ribbonMesh: THREE.Mesh | null = null;

  private paperTex: THREE.DataTexture;
  private alphaTex: THREE.DataTexture;

  private cordRenderPos!: Float32Array;
  private ribbonPositions!: Float32Array;
  private ribbonNormals!: Float32Array;
  private ribbonUvs!: Float32Array;
  private ribbonColors!: Float32Array;
  private ribbonSideOffsets!: Float32Array;
  private ribbonIndices!: Uint16Array;

  private maxRibbons = 0;
  private ribbonSegments = 6;
  private vertsPerRibbon = 0;
  private trisPerRibbon = 0;
  private paletteColors: THREE.Color[] = [];
  private disposed = false;

  constructor(config: TailConfig) {
    this.group.name = 'kite_rabiola';
    this.paperTex = createPaperGrainDataTexture(config.paperGrainStrength);
    this.alphaTex = createSerratedEdgeAlphaTexture();

    this.cordLineMat = createDelicateThreadMaterial({
      color: new THREE.Color(config.cordColor).getHex(),
      opacity: 1.0,
      nearAlpha: 0.65,
      farAlpha: 0.42,
      attenRate: 0.045,
    });

    this.ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.paperTex,
      alphaMap: this.alphaTex,
      alphaTest: 0.3,
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });

    // Preserva visibilidade delicada e serrilhada em médias/longas distâncias sem engordar de perto
    this.ribbonMat.customProgramCacheKey = () => 'rabiola_paper_lod_v3';
    this.ribbonMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec3 aSideOffset;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float rViewDist = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
float rLodScale = clamp(1.0 + max(0.0, rViewDist - 7.5) * 0.052, 1.0, 4.4);
transformed += aSideOffset * (rLodScale - 1.0);`,
        );
    };

    this.rebuildBuffers(config);
  }

  public rebuildBuffers(config: TailConfig): void {
    if (this.disposed) return;

    if (this.cordLine) {
      this.group.remove(this.cordLine);
      this.cordLine = null;
    }
    if (this.cordLineGeo) {
      this.cordLineGeo.dispose();
      this.cordLineGeo = null;
    }
    if (this.ribbonMesh) {
      this.group.remove(this.ribbonMesh);
      this.ribbonMesh = null;
    }
    if (this.ribbonGeo) {
      this.ribbonGeo.dispose();
      this.ribbonGeo = null;
    }

    this.paletteColors = config.colorPalette.map((hex) => new THREE.Color(hex));
    if (this.paletteColors.length === 0) {
      this.paletteColors.push(new THREE.Color(0x161920));
    }

    const cordNodeCount = Math.max(4, config.cordSegments + 1);
    this.cordRenderPos = new Float32Array(cordNodeCount * 3);
    this.cordLineGeo = new THREE.BufferGeometry();
    this.cordLineGeo.setAttribute('position', new THREE.BufferAttribute(this.cordRenderPos, 3));
    this.cordLine = new THREE.Line(this.cordLineGeo, this.cordLineMat);
    this.cordLine.frustumCulled = false;
    this.cordLine.castShadow = false;
    this.cordLine.receiveShadow = false;
    this.group.add(this.cordLine);

    this.maxRibbons = Math.max(2, config.ribbonCount);
    this.ribbonSegments = Math.max(3, config.ribbonSegments);
    this.vertsPerRibbon = (this.ribbonSegments + 1) * 2;
    this.trisPerRibbon = this.ribbonSegments * 2;

    const totalVerts = this.maxRibbons * this.vertsPerRibbon;
    this.ribbonPositions = new Float32Array(totalVerts * 3);
    this.ribbonNormals = new Float32Array(totalVerts * 3);
    this.ribbonUvs = new Float32Array(totalVerts * 2);
    this.ribbonColors = new Float32Array(totalVerts * 3);
    this.ribbonSideOffsets = new Float32Array(totalVerts * 3);
    this.ribbonIndices = new Uint16Array(this.maxRibbons * this.trisPerRibbon * 3);

    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
    this.ribbonGeo.setAttribute('normal', new THREE.BufferAttribute(this.ribbonNormals, 3));
    this.ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(this.ribbonUvs, 2));
    this.ribbonGeo.setAttribute('color', new THREE.BufferAttribute(this.ribbonColors, 3));
    this.ribbonGeo.setAttribute(
      'aSideOffset',
      new THREE.BufferAttribute(this.ribbonSideOffsets, 3),
    );
    this.ribbonGeo.setIndex(new THREE.BufferAttribute(this.ribbonIndices, 1));

    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.castShadow = false;
    this.ribbonMesh.receiveShadow = false;
    this.group.add(this.ribbonMesh);
  }

  /**
   * Atualiza os buffers da linha central e da malha única das fitinhas a partir do estado físico.
   * Aplica LOD progressivo conforme distância da câmera sem alterar a simulação física.
   */
  public sync(physics: TailPhysics, cameraPos?: Vec3Like | null): void {
    if (this.disposed) return;

    // 1. Linha central
    const expectedCordFloats = physics.spineNodeCount * 3;
    if (this.cordRenderPos.length === expectedCordFloats && this.cordLineGeo) {
      this.cordRenderPos.set(physics.spinePos);
      (this.cordLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    if (!this.ribbonGeo || physics.ribbons.length === 0) return;

    // 2. Determinação de LOD por distância (mantendo silhueta serrilhada mesmo de longe)
    let ribbonStride = 1;
    let segStride = 1;
    if (cameraPos && physics.spineNodeCount >= 2) {
      const midIdx = Math.floor(physics.spineNodeCount * 0.35) * 3;
      const dx = physics.spinePos[midIdx] - cameraPos.x;
      const dy = physics.spinePos[midIdx + 1] - cameraPos.y;
      const dz = physics.spinePos[midIdx + 2] - cameraPos.z;
      const camDist = Math.hypot(dx, dy, dz);
      const lod = physics.config.lodDistances;
      if (camDist > lod.far) {
        ribbonStride = 3;
        segStride = 2;
      } else if (camDist > lod.mid) {
        ribbonStride = 2;
        segStride = 2;
      } else if (camDist > lod.near) {
        ribbonStride = 1;
        segStride = 1;
      }
    }

    const rNodes = physics.ribbonNodeCount;
    const totalSections = this.ribbonSegments + 1;
    let vPtr = 0;
    let uvPtr = 0;
    let idxPtr = 0;
    let activeVertOffset = 0;

    for (let r = 0; r < physics.ribbons.length && r < this.maxRibbons; r += ribbonStride) {
      const rb = physics.ribbons[r];
      const baseColor = this.paletteColors[rb.colorIndex % this.paletteColors.length];
      const halfW = rb.width * 0.5;

      // Eixo de largura inicial consistente com a torção natural da fita
      let prevWx = 0;
      let prevWy = 0;
      let prevWz = 0;
      let hasPrevW = false;
      let activeCrossSections = 0;

      for (let s = 0; s < totalSections; s++) {
        // Em LOD distante, pula seções intermediárias mas sempre preserva nó inicial (0) e ponta final
        if (segStride > 1 && s > 0 && s < totalSections - 1 && s % segStride !== 0) {
          continue;
        }

        const uFrac = s / (totalSections - 1);
        const fNode = uFrac * (rNodes - 1);
        const k0 = Math.min(rNodes - 2, Math.floor(fNode));
        const k1 = k0 + 1;
        const alpha = fNode - k0;

        const i0 = k0 * 3;
        const i1 = k1 * 3;
        const cx = rb.pos[i0] + (rb.pos[i1] - rb.pos[i0]) * alpha;
        const cy = rb.pos[i0 + 1] + (rb.pos[i1 + 1] - rb.pos[i0 + 1]) * alpha;
        const cz = rb.pos[i0 + 2] + (rb.pos[i1 + 2] - rb.pos[i0 + 2]) * alpha;

        // Tangente local ao longo da fitinha
        const kPrev = Math.max(0, k0 - 1) * 3;
        const kNext = Math.min(rNodes - 1, k1) * 3;
        const tx = rb.pos[kNext] - rb.pos[kPrev];
        const ty = rb.pos[kNext + 1] - rb.pos[kPrev + 1];
        const tz = rb.pos[kNext + 2] - rb.pos[kPrev + 2];
        const tLen = Math.hypot(tx, ty, tz) || 1;
        const ux = tx / tLen;
        const uy = ty / tLen;
        const uz = tz / tLen;

        // Transporte paralelo suave + leve torção helicoidal da tira de papel
        let px: number;
        let py: number;
        let pz: number;
        if (!hasPrevW) {
          px = 1 - Math.abs(ux) * 0.35;
          py = -ux * 0.18;
          pz = 0.28;
          if (Math.abs(ux * px + uy * py + uz * pz) > 0.85) {
            px = 0.2;
            py = 0.25;
            pz = 1;
          }
        } else {
          px = prevWx;
          py = prevWy;
          pz = prevWz;
        }

        const dot = px * ux + py * uy + pz * uz;
        px -= ux * dot;
        py -= uy * dot;
        pz -= uz * dot;
        const pLen = Math.hypot(px, py, pz) || 1;
        px /= pLen;
        py /= pLen;
        pz /= pLen;
        prevWx = px;
        prevWy = py;
        prevWz = pz;
        hasPrevW = true;

        // Binormal ortogonal para torcer sutilmente ao longo do comprimento sem achatar
        const bx = uy * pz - uz * py;
        const by = uz * px - ux * pz;
        const bz = ux * py - uy * px;

        const twistAngle = rb.naturalTwist + uFrac * 2.1;
        const cosT = Math.cos(twistAngle);
        const sinT = Math.sin(twistAngle);

        const wx = px * cosT + bx * sinT;
        const wy = py * cosT + by * sinT;
        const wz = pz * cosT + bz * sinT;

        // Normal da superfície para iluminação crinkle realista
        const nx = uy * wz - uz * wy;
        const ny = uz * wx - ux * wz;
        const nz = ux * wy - uy * wx;

        // Leve afunilamento no nó (s=0) mantendo ponta cortada nítida
        const widthProfile = s === 0 ? 0.64 : 1.0 - uFrac * 0.08;
        const ox = wx * halfW * widthProfile;
        const oy = wy * halfW * widthProfile;
        const oz = wz * halfW * widthProfile;

        // Lado esquerdo (-o) e direito (+o)
        const knotShade = s === 0 ? 0.86 : 0.94 + uFrac * 0.06;
        const cr = baseColor.r * knotShade;
        const cg = baseColor.g * knotShade;
        const cb = baseColor.b * knotShade;

        this.ribbonPositions[vPtr] = cx - ox;
        this.ribbonPositions[vPtr + 1] = cy - oy;
        this.ribbonPositions[vPtr + 2] = cz - oz;
        this.ribbonNormals[vPtr] = nx;
        this.ribbonNormals[vPtr + 1] = ny;
        this.ribbonNormals[vPtr + 2] = nz;
        this.ribbonColors[vPtr] = cr;
        this.ribbonColors[vPtr + 1] = cg;
        this.ribbonColors[vPtr + 2] = cb;
        this.ribbonSideOffsets[vPtr] = -ox;
        this.ribbonSideOffsets[vPtr + 1] = -oy;
        this.ribbonSideOffsets[vPtr + 2] = -oz;
        this.ribbonUvs[uvPtr] = 0;
        this.ribbonUvs[uvPtr + 1] = uFrac;

        this.ribbonPositions[vPtr + 3] = cx + ox;
        this.ribbonPositions[vPtr + 4] = cy + oy;
        this.ribbonPositions[vPtr + 5] = cz + oz;
        this.ribbonNormals[vPtr + 3] = nx;
        this.ribbonNormals[vPtr + 4] = ny;
        this.ribbonNormals[vPtr + 5] = nz;
        this.ribbonColors[vPtr + 3] = cr;
        this.ribbonColors[vPtr + 4] = cg;
        this.ribbonColors[vPtr + 5] = cb;
        this.ribbonSideOffsets[vPtr + 3] = ox;
        this.ribbonSideOffsets[vPtr + 4] = oy;
        this.ribbonSideOffsets[vPtr + 5] = oz;
        this.ribbonUvs[uvPtr + 2] = 1;
        this.ribbonUvs[uvPtr + 3] = uFrac;

        vPtr += 6;
        uvPtr += 4;
        activeCrossSections++;
      }

      for (let s = 0; s < activeCrossSections - 1; s++) {
        const v0 = activeVertOffset + s * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        this.ribbonIndices[idxPtr++] = v0;
        this.ribbonIndices[idxPtr++] = v1;
        this.ribbonIndices[idxPtr++] = v2;
        this.ribbonIndices[idxPtr++] = v1;
        this.ribbonIndices[idxPtr++] = v3;
        this.ribbonIndices[idxPtr++] = v2;
      }

      activeVertOffset += activeCrossSections * 2;
    }

    this.ribbonGeo.setDrawRange(0, idxPtr);
    (this.ribbonGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.aSideOffset as THREE.BufferAttribute).needsUpdate = true;
    if (this.ribbonGeo.index) {
      this.ribbonGeo.index.needsUpdate = true;
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cordLineGeo?.dispose();
    this.cordLineGeo = null;
    this.cordLineMat.dispose();
    this.ribbonGeo?.dispose();
    this.ribbonGeo = null;
    this.ribbonMat.dispose();
    this.paperTex.dispose();
    this.alphaTex.dispose();
  }
}
