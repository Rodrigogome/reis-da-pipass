import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Builds a volumetric multi-plane irregular leaf spray cluster (7 pitched/crossed curved cards)
 * for realistic alpha-cutout tropical canopies with wrapped soft normals (zero Roblox spheres).
 */
export function createLeafClusterGeo(radius = 1.15): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  const cardConfigs: Array<[number, number, number, number, number, number, number]> = [
    // [rx, ry, rz, ox, oy, oz, scale]
    [0.24, 0.15, 0.08, 0, 0.08, 0, 1.0],
    [0.18, 1.08, -0.22, 0.12, 0.04, -0.08, 0.96],
    [-0.22, 2.12, 0.19, -0.10, -0.04, 0.09, 0.94],
    [1.14, 0.42, 0.28, 0.04, 0.12, 0.05, 0.92],
    [-1.08, -0.68, -0.18, -0.06, -0.08, -0.06, 0.88],
    [0.64, -1.44, 0.44, 0.08, 0.16, 0.04, 0.86],
    [-0.58, 1.62, -0.38, -0.08, 0.18, -0.04, 0.84],
  ];

  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3();

  for (const [rx, ry, rz, ox, oy, oz, s] of cardConfigs) {
    const plane = new THREE.PlaneGeometry(radius * 2 * s, radius * 2 * s, 2, 2);
    // Slightly bow the leaf card along its Z center so foliage catches varied sunlight
    const pAttr = plane.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const px = pAttr.getX(i);
      const py = pAttr.getY(i);
      const r2 = (px * px + py * py) / Math.max(0.01, radius * radius);
      pAttr.setZ(i, (0.22 - r2 * 0.24) * radius * s);
    }
    plane.computeVertexNormals();

    euler.set(rx, ry, rz);
    quat.setFromEuler(euler);
    pos.set(ox * radius, oy * radius, oz * radius);
    sc.set(1, 1, 1);
    mat.compose(pos, quat, sc);
    plane.applyMatrix4(mat);
    cards.push(plane);
  }

  const merged = mergeGeometries(cards, false);
  cards.forEach((c) => c.dispose());

  // Softly wrap normals outward from cluster center so crossed cards shade smoothly like a leafy crown
  const mPos = merged.attributes.position;
  const mNorm = merged.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < mPos.count; i++) {
    v.fromBufferAttribute(mPos, i).normalize();
    n.fromBufferAttribute(mNorm, i);
    n.lerp(v, 0.58).normalize();
    mNorm.setXYZ(i, n.x, n.y, n.z);
  }
  mNorm.needsUpdate = true;
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds a curved, V-folded pinnate palm frond extending from origin (0,0,0) along +Z.
 * UV v=0 at petiole base -> v=1 at arching tip, matching palmFrondMap.
 */
export function createCurvedPalmFrondGeo(length = 2.68, width = 1.44): THREE.BufferGeometry {
  const segsZ = 7;
  const segsX = 2; // center rachis spine + left/right leaflet edges (creates natural V-fold)
  const cols = segsX + 1;
  const rows = segsZ + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segsZ; iz++) {
    const t = iz / segsZ;
    const z = t * length;
    // Graceful upward arch then natural gravity droop toward tip
    const archY = t * 0.52 - t * t * 1.24;
    const widthProfile = Math.sin(Math.pow(t, 0.6) * Math.PI * 0.94 + 0.12);
    const halfW = width * 0.5 * (0.45 + 0.55 * widthProfile);

    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX; // 0, 0.5, 1
      const xSign = u * 2 - 1; // -1, 0, +1
      const x = xSign * halfW;
      // V-cross-section droop on outer leaflet margins
      const leafletFoldY = -Math.abs(xSign) * (0.09 + t * 0.12);
      positions.push(x, archY + leafletFoldY, z);
      uvs.push(u, t);
    }
  }

  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = (iz + 1) * cols + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  void rows;
  return geo;
}

/**
 * Builds an organic flared-root, gently curved trunk with 3 forked upper boughs.
 * Pivots at bottom center (y = 0).
 */
export function createOrganicTreeTrunkGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const addLimb = (
    rBot: number,
    rTop: number,
    len: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
  ) => {
    const cyl = new THREE.CylinderGeometry(rTop, rBot, len, 7, 1, false);
    const nonIdx = cyl.index ? cyl.toNonIndexed() : cyl;
    if (nonIdx !== cyl) cyl.dispose();
    const euler = new THREE.Euler(rx, ry, rz);
    const quat = new THREE.Quaternion().setFromEuler(euler);
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      quat,
      new THREE.Vector3(1, 1, 1),
    );
    nonIdx.applyMatrix4(mat);
    parts.push(nonIdx);
  };

  // Flared root collar
  addLimb(0.44, 0.31, 0.58, 0, 0.28, 0, 0, 0, 0.03);
  // Lower curved trunk
  addLimb(0.32, 0.25, 1.15, 0.04, 1.06, 0.02, 0.03, 0, -0.05);
  // Upper trunk slightly bent
  addLimb(0.25, 0.19, 1.10, 0.09, 2.06, -0.02, -0.04, 0, 0.04);
  // Three asymmetric forked branches
  addLimb(0.14, 0.075, 1.45, 0.44, 2.78, 0.18, 0.24, 0.2, -0.58);
  addLimb(0.13, 0.07, 1.38, -0.38, 2.72, -0.20, -0.22, -0.15, 0.54);
  addLimb(0.11, 0.06, 1.24, -0.06, 2.94, 0.40, 0.48, 0, 0.18);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Deterministic spatial displacement so shared icosahedron vertices stay watertight.
 */
export function evaluateRockDisplacement(nx: number, ny: number, nz: number, seed = 17): number {
  const n1 = Math.sin(nx * 3.1 + seed) * Math.cos(ny * 2.7 - seed * 0.4) * Math.sin(nz * 3.4 + 1.1);
  const n2 = Math.cos(nx * 6.3 - nz * 5.1 + seed * 1.7) * 0.35;
  const strata = Math.sin(ny * 7.5 + nx * 2.2) * 0.12;
  return 1.0 + n1 * 0.26 + n2 * 0.14 + strata;
}

/**
 * Sculpted angular Rio granite boulder geometry (non-spherical faceted crags with seated base).
 */
export function createSculptedRockGeo(radius = 1.15, seed = 17): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(radius, 1);
  const pos = base.attributes.position;
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i);
    const len = tmp.length() || 1;
    const nx = tmp.x / len;
    const ny = tmp.y / len;
    const nz = tmp.z / len;
    const disp = evaluateRockDisplacement(nx, ny, nz, seed);
    tmp.multiplyScalar(disp);
    // Slightly flatten bottom so boulders sit naturally in soil
    if (tmp.y < -radius * 0.48) {
      tmp.y = -radius * 0.48 + (tmp.y + radius * 0.48) * 0.28;
    }
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  pos.needsUpdate = true;
  base.computeVertexNormals();
  base.computeBoundingSphere();
  return base;
}
