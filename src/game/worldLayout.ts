import type {
  BoxCollider,
  CylinderCollider,
  HouseSpec,
  HouseStyleVariant,
  LadderSide,
  PoleSpec,
  RoadSegmentSpec,
  RoofStyle,
  TerrainModSpec,
  TreeSpec,
  WallSpec,
  WireLinkSpec,
  WoodenLadderSpec,
  WorldMapDocument,
  WorldPropSpec,
} from './types';
import {
  FAVELA_SHOP_BOUNDS,
  getShopColliders,
  isInsideBairroShop,
  isInsideFavelaShop,
  isInsideKiteShop,
  KITE_SHOP_BOUNDS,
} from './kiteShopWorld';
import {
  BIKE_SHOP_BOUNDS,
  getBikeShopColliders,
  isInsideBikeShop,
} from './bikeShopWorld';
import {
  cloneWorldMapDocument,
  evaluateTerrainModsAt,
  isPointInsideRoadSegment,
} from './worldMapData';

export const WORLD_BOUNDS = {
  minX: -280,
  maxX: 280,
  minZ: -360,
  maxZ: 145,
};

export const SPAWN_POINT = {
  x: 2.0,
  z: 82.0,
  yaw: 0.03, // Facing -Z straight across Largo da Entrada up the Favela hillside & Pedra Grande cliff
  pitch: 0.07,
};

export interface RoadRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SlopedStairSpec {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startY: number;
  endY: number;
}

export interface WalkableLajeDeck {
  houseId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  region?: 'bairro' | 'favela' | 'valley';
}

export interface ColliderSpatialGrid {
  cellSize: number;
  boxes: BoxCollider[];
  cylinders: CylinderCollider[];
  boxCells: Map<number, number[]>;
  cylCells: Map<number, number[]>;
}

export type ColliderQueryFn = (
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
) => { boxes: BoxCollider[]; cylinders: CylinderCollider[] };

const GRID_OFFSET = 512;
const GRID_STRIDE = 1024;

function gridKey(cx: number, cz: number): number {
  return (cx + GRID_OFFSET) * GRID_STRIDE + (cz + GRID_OFFSET);
}

export function buildColliderSpatialGrid(
  boxes: BoxCollider[],
  cylinders: CylinderCollider[],
  cellSize = 14,
): ColliderSpatialGrid {
  const boxCells = new Map<number, number[]>();
  const cylCells = new Map<number, number[]>();

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const cx0 = Math.floor(b.minX / cellSize);
    const cx1 = Math.floor(b.maxX / cellSize);
    const cz0 = Math.floor(b.minZ / cellSize);
    const cz1 = Math.floor(b.maxZ / cellSize);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = gridKey(cx, cz);
        let list = boxCells.get(key);
        if (!list) {
          list = [];
          boxCells.set(key, list);
        }
        list.push(i);
      }
    }
  }

  for (let i = 0; i < cylinders.length; i++) {
    const c = cylinders[i];
    const cx0 = Math.floor((c.x - c.radius) / cellSize);
    const cx1 = Math.floor((c.x + c.radius) / cellSize);
    const cz0 = Math.floor((c.z - c.radius) / cellSize);
    const cz1 = Math.floor((c.z + c.radius) / cellSize);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = gridKey(cx, cz);
        let list = cylCells.get(key);
        if (!list) {
          list = [];
          cylCells.set(key, list);
        }
        list.push(i);
      }
    }
  }

  return { cellSize, boxes, cylinders, boxCells, cylCells };
}

export function createColliderQuery(grid: ColliderSpatialGrid): ColliderQueryFn {
  const seenBox = new Uint32Array(grid.boxes.length);
  const seenCyl = new Uint32Array(grid.cylinders.length);
  let stamp = 1;

  return (minX: number, maxX: number, minZ: number, maxZ: number) => {
    stamp += 1;
    if (stamp >= 0xffffff00) {
      seenBox.fill(0);
      seenCyl.fill(0);
      stamp = 1;
    }

    const outBoxes: BoxCollider[] = [];
    const outCyls: CylinderCollider[] = [];
    const cs = grid.cellSize;
    const cx0 = Math.floor(minX / cs);
    const cx1 = Math.floor(maxX / cs);
    const cz0 = Math.floor(minZ / cs);
    const cz1 = Math.floor(maxZ / cs);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = gridKey(cx, cz);
        const bList = grid.boxCells.get(key);
        if (bList) {
          for (let k = 0; k < bList.length; k++) {
            const idx = bList[k];
            if (seenBox[idx] !== stamp) {
              seenBox[idx] = stamp;
              outBoxes.push(grid.boxes[idx]);
            }
          }
        }
        const cList = grid.cylCells.get(key);
        if (cList) {
          for (let k = 0; k < cList.length; k++) {
            const idx = cList[k];
            if (seenCyl[idx] !== stamp) {
              seenCyl[idx] = stamp;
              outCyls.push(grid.cylinders[idx]);
            }
          }
        }
      }
    }

    return { boxes: outBoxes, cylinders: outCyls };
  };
}

// Legacy grid arrays kept empty (new map uses winding favela terrain roads & plazas)
export const ROADS: RoadRect[] = [];
export const SIDEWALKS: RoadRect[] = [];
export const DRIVEWAYS: RoadRect[] = [];
export const FAVELA_STAIRS: SlopedStairSpec[] = [];

// Lower Entry Plaza ("Largo da Entrada" - kite-flying plaza at base of community)
export const OPEN_KITE_AREA: RoadRect = {
  minX: -14.0,
  maxX: 16.0,
  minZ: 54.0,
  maxZ: 92.0,
};

// Mid-Hill Terrace ("Praça do Mirante" - in front of Pipas da Laje shop)
export const FAVELA_PLAZA_BOUNDS: RoadRect = {
  minX: -14.0,
  maxX: 11.0,
  minZ: -84.0,
  maxZ: -64.0,
};

// Upper Dirt Soccer Field ("Campinho do Alto")
export const CAMPINHO_BOUNDS: RoadRect = {
  minX: 8.0,
  maxX: 36.0,
  minZ: -182.0,
  maxZ: -154.0,
};

export const PARK_FIELDS: Array<
  RoadRect & { name: string; surface: 'grass' | 'dirt' | 'plaza' }
> = [];

export const MORRO_STAIR_BOUNDS: RoadRect = {
  minX: 0,
  maxX: 0,
  minZ: 0,
  maxZ: 0,
};

// Walkable concrete rooftops + leaning wooden construction ladders
export const WALKABLE_LAJES: WalkableLajeDeck[] = [];
export const WOODEN_LADDERS: WoodenLadderSpec[] = [];

// === LIVE ACTIVE WORLD MAP STATE ===
let activeWorldMap: WorldMapDocument | null = null;
let activeTerrainMods: TerrainModSpec[] = [];
let activeAsphaltRoads: RoadSegmentSpec[] = [];
let activeDirtRoads: RoadSegmentSpec[] = [];
let activeSidewalks: RoadSegmentSpec[] = [];

function getLadderSideOutwardDir(
  rotationY: number,
  side: LadderSide = 'front',
): { nx: number; nz: number } {
  const sin = Math.sin(rotationY);
  const cos = Math.cos(rotationY);
  switch (side) {
    case 'right':
      return { nx: cos, nz: -sin };
    case 'left':
      return { nx: -cos, nz: sin };
    case 'back':
      return { nx: -sin, nz: -cos };
    case 'front':
    default:
      return { nx: sin, nz: cos };
  }
}

export function syncWalkableLajesAndLadders(houses: HouseSpec[]): void {
  WALKABLE_LAJES.length = 0;
  WOODEN_LADDERS.length = 0;

  for (const h of houses) {
    if (!h.isWalkableLaje) continue;
    const isRotated90 = Math.abs(Math.sin(h.rotationY)) > 0.7;
    const halfX = (isRotated90 ? h.depth : h.width) / 2;
    const halfZ = (isRotated90 ? h.width : h.depth) / 2;
    const floorY = h.baseY + h.height * h.stories + 0.42;

    WALKABLE_LAJES.push({
      houseId: h.id,
      minX: h.x - halfX - 0.15,
      maxX: h.x + halfX + 0.15,
      minZ: h.z - halfZ - 0.15,
      maxZ: h.z + halfZ + 0.15,
      floorY,
      region: h.region ?? 'favela',
    });

    if (h.hasLadder !== false) {
      const side: LadderSide = h.ladderSide ?? 'front';
      const { nx, nz } = getLadderSideOutwardDir(h.rotationY, side);
      const isZWall = Math.abs(nz) >= Math.abs(nx);
      const wallReach = isZWall ? halfZ : halfX;
      const topX = h.x + nx * wallReach;
      const topZ = h.z + nz * wallReach;

      const approxGround = terrainHeightAt(topX + nx * 1.85, topZ + nz * 1.85);
      const climbSpan = Math.max(2.4, floorY - approxGround);
      const leanOut = Math.max(1.35, Math.min(2.45, climbSpan * 0.32));
      const footX = topX + nx * leanOut;
      const footZ = topZ + nz * leanOut;
      const bottomY = Math.max(terrainHeightAt(footX, footZ), approxGround);

      WOODEN_LADDERS.push({
        id: `ladder-${h.id}`,
        houseId: h.id,
        footX,
        footZ,
        bottomY,
        topX,
        topZ,
        topY: floorY,
        dirX: -nx,
        dirZ: -nz,
        width: 0.72,
      });
    }
  }
}

let defaultLajeCache: {
  lajes: WalkableLajeDeck[];
  ladders: WoodenLadderSpec[];
} | null = null;
let buildingDefaultMap = false;

function ensureDefaultLajesAndLadders(): void {
  if (buildingDefaultMap || activeWorldMap || WALKABLE_LAJES.length > 0) return;
  if (defaultLajeCache) {
    WALKABLE_LAJES.push(...defaultLajeCache.lajes);
    WOODEN_LADDERS.push(...defaultLajeCache.ladders);
    return;
  }
  buildDefaultWorldMap();
}

export function setActiveWorldMap(doc: WorldMapDocument | null): void {
  activeWorldMap = doc;
  if (doc) {
    activeTerrainMods = doc.terrainMods;
    activeAsphaltRoads = doc.asphaltRoads;
    activeDirtRoads = doc.dirtRoads;
    activeSidewalks = doc.sidewalks;
    syncWalkableLajesAndLadders(doc.houses);
  } else {
    activeTerrainMods = [];
    activeAsphaltRoads = [];
    activeDirtRoads = [];
    activeSidewalks = [];
    WALKABLE_LAJES.length = 0;
    WOODEN_LADDERS.length = 0;
    ensureDefaultLajesAndLadders();
  }
}

export function getActiveWorldMap(): WorldMapDocument | null {
  return activeWorldMap;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Main winding asphalt road ("Avenida da Comunidade") climbing smoothly
 * from Largo da Entrada (z = 54, x = 2.0) past Praça do Mirante (z = -74) up to Alto do Morro (z = -212).
 */
export function favelaRoadCenterX(z: number): number {
  if (z >= 52) return 2.0;
  const clampedZ = Math.max(-212, Math.min(52, z));
  const t = (52 - clampedZ) / 264;
  const startEase = smoothstep(0, 0.14, t);
  const swing = Math.sin(t * Math.PI * 2.05) * 18.0 * startEase;
  const miranteHug = Math.exp(-Math.pow((clampedZ + 74) / 26, 2)) * 12.5;
  const upperDrift = smoothstep(0.62, 1.0, t) * -12.0;
  return 2.0 + swing + miranteHug + upperDrift;
}

/**
 * Western community hillside street ("Rua da Encosta Oeste") winding through the West slope houses.
 */
export function favelaWestDirtTrailX(z: number): number {
  if (z >= 48) return -38.0;
  const clampedZ = Math.max(-208, Math.min(48, z));
  const t = (48 - clampedZ) / 256;
  return -38.0 - 28.0 * smoothstep(0, 0.55, t) + Math.sin(t * Math.PI * 1.8) * 9.5;
}

/**
 * Eastern community hillside street ("Rua da Caixa d'Água / Encosta Leste") winding up East flank.
 */
export function favelaEastDirtTrailX(z: number): number {
  if (z >= 48) return 42.0;
  const clampedZ = Math.max(-208, Math.min(48, z));
  const t = (48 - clampedZ) / 256;
  return 42.0 + 30.0 * smoothstep(0, 0.55, t) - Math.sin(t * Math.PI * 1.7) * 9.0;
}

/**
 * Outer Western forest-edge dirt loop ("Caminho da Pedra") climbing around West hillside flank.
 */
export function westDirtTrailCenterX(z: number): number {
  if (z >= 68) return -92.0;
  const clampedZ = Math.max(-214, Math.min(68, z));
  const t = (68 - clampedZ) / 282;
  return -92.0 - 24.0 * smoothstep(0, 0.7, t) + Math.sin(t * Math.PI * 1.5) * 10.0;
}

/**
 * Climbing road alias for shared helper references -> mirrors Avenida da Comunidade.
 */
export function climbingRoadCenterX(z: number): number {
  return favelaRoadCenterX(z);
}

/**
 * Transverse connector linking Western trail into Largo da Entrada.
 */
export function favelaWestLinkX(z: number): number {
  return favelaWestDirtTrailX(z);
}

/**
 * Base concave Brazilian hillside slope under the favela + towering Pedra Grande granite monolith.
 */
function communitySlopeY(z: number): number {
  if (z >= 48) return 2.0;
  const clampedZ = Math.max(-224, z);
  const u = (48 - clampedZ) / 272;
  return 2.0 + 66.0 * (0.28 * smoothstep(0, 1, u) + 0.72 * Math.pow(u, 1.85));
}

function rawHillsideHeight(x: number, z: number): number {
  let h = communitySlopeY(z);

  // Subtle natural hillside undulations where favela terraces nestle
  if (z < 46 && z >= -224) {
    const tFade = smoothstep(46, 10, z);
    const wave =
      Math.sin(x * 0.036 + 0.35) * 1.8 +
      Math.cos(x * 0.072 - z * 0.028) * 0.95;
    h += wave * tFade;
  }

  // Gentle amphitheater side slopes wrapping the community East & West
  if (Math.abs(x) > 88) {
    const flankT = smoothstep(88, 290, Math.abs(x));
    const northBoost = smoothstep(95, -220, z);
    const ripple = Math.sin(z * 0.042 + x * 0.025) * 3.8;
    h += flankT * (14.0 + northBoost * 42.0 + ripple);
  }

  // Southern overlook rim behind Largo da Entrada (keeps player inside sunlit bowl)
  if (z > 98) {
    const southT = smoothstep(98, 220, z);
    h += southT * (22.0 + Math.sin(x * 0.04) * 3.2);
  }

  // === COLOSSAL GRANITE MONOLITH ("PEDRA GRANDE") BEHIND FOREST SKIRT ===
  if (z < -220) {
    const tFace = smoothstep(-220, -305, z);
    const tSummit = smoothstep(-305, -455, z);

    // Broad flat-topped + rounded-shoulder granite dome (matches Reference Photo 5 massif)
    const domeSpan = Math.exp(-Math.pow((x - 18) / 215, 4));
    const flankShoulder = Math.exp(-Math.pow((x - 16) / 260, 2));
    // Secondary rocky granite pinnacle on far left behind ridge
    const leftPeak =
      Math.exp(-Math.pow((x + 195) / 52, 2)) * smoothstep(-234, -335, z) * 58.0;

    // Asymmetric rocky buttresses & weathered clefts (avoid uniform wavy cones)
    const buttressA = Math.sin(x * 0.021 + 0.85) * Math.cos(x * 0.053 - 0.4) * 7.2 * tFace;
    const buttressB = Math.cos(x * 0.087 + z * 0.032) * 3.1 * tFace;
    const cliffCrest = Math.sin(x * 0.014 + 0.3) * 4.5 * tSummit;

    const cliffRise =
      126.0 * Math.pow(tFace, 0.72) * (0.28 + 0.76 * Math.max(domeSpan * 0.92, flankShoulder));
    const backPlateau = 12.0 * Math.sin(tSummit * Math.PI * 0.5) * flankShoulder;

    h += cliffRise + leftPeak + buttressA + buttressB + cliffCrest + backPlateau;
  }

  return h;
}

function perpRoadDist(
  x: number,
  z: number,
  centerFn: (zVal: number) => number,
): number {
  const cx = centerFn(z);
  const slope = centerFn(z + 0.5) - centerFn(z - 0.5);
  return Math.abs(x - cx) / Math.sqrt(1 + slope * slope);
}

export function baseTerrainHeightAt(x: number, z: number): number {
  let h = rawHillsideHeight(x, z);

  // 1. Level Largo da Entrada Spawn & Shops Plaza at exact y = 2.0m
  if (z >= 44 && z <= 104 && x >= -38 && x <= 38) {
    const dxPad = x < -29 ? -29 - x : x > 30 ? x - 30 : 0;
    const dzPad = z < 52 ? 52 - z : z > 94 ? z - 94 : 0;
    const edgeDist = Math.hypot(dxPad, dzPad);
    if (edgeDist < 9.5) {
      const padBlend = 1 - smoothstep(0, 9.5, edgeDist);
      h = h + (2.0 - h) * padBlend;
    }
  }

  // 2. Level Praça do Mirante + Pipas da Laje Favela Shop Pad at exact y = 20.0m
  if (z >= -94 && z <= -54 && x >= -34 && x <= 24) {
    const dxPad = x < -25 ? -25 - x : x > 14 ? x - 14 : 0;
    const dzPad = z < -84 ? -84 - z : z > -64 ? z + 64 : 0;
    const edgeDist = Math.hypot(dxPad, dzPad);
    if (edgeDist < 10.0) {
      const padBlend = 1 - smoothstep(0, 10.0, edgeDist);
      h = h + (20.0 - h) * padBlend;
    }
  }

  // 3. Level Campinho do Alto Soccer Field at exact y = 48.0m
  if (z >= -192 && z <= -144 && x >= -4 && x <= 48) {
    const dxPad = x < 6 ? 6 - x : x > 38 ? x - 38 : 0;
    const dzPad = z < -184 ? -184 - z : z > -154 ? z + 154 : 0;
    const edgeDist = Math.hypot(dxPad, dzPad);
    if (edgeDist < 10.0) {
      const padBlend = 1 - smoothstep(0, 10.0, edgeDist);
      h = h + (48.0 - h) * padBlend;
    }
  }

  // 4. Level main serpentine Avenida da Comunidade + West/East flanking community streets
  if (z <= 54 && z >= -214) {
    const roadY = communitySlopeY(z);

    const dMain = perpRoadDist(x, z, favelaRoadCenterX);
    if (dMain < 8.8) {
      const blend = 1 - smoothstep(4.2, 8.8, dMain);
      // Smoothly transition past Mirante pad around z = -74
      const miranteEase = Math.exp(-Math.pow((z + 74) / 14, 2));
      const targetY = roadY + (20.0 - roadY) * miranteEase;
      h = h + (targetY - h) * blend;
    }

    if (z <= 48 && z >= -208) {
      const dWest = perpRoadDist(x, z, favelaWestDirtTrailX);
      if (dWest < 6.4) {
        const wBlend = 1 - smoothstep(2.6, 6.4, dWest);
        h = h + (roadY - h) * wBlend;
      }

      const dEast = perpRoadDist(x, z, favelaEastDirtTrailX);
      if (dEast < 6.4) {
        const eBlend = 1 - smoothstep(2.6, 6.4, dEast);
        h = h + (roadY - h) * eBlend;
      }
    }

    // Transverse contour alley connectors (z = -24, z = -124, z = -194)
    for (const cZ of [-24, -124, -194]) {
      if (x >= -64 && x <= 68) {
        const dz = Math.abs(z - cZ);
        if (dz < 5.0) {
          const cBlend = 1 - smoothstep(2.0, 5.0, dz);
          const cy = communitySlopeY(cZ);
          h = h + (cy - h) * cBlend;
        }
      }
    }
  }

  // Outer West forest path
  if (z <= 68 && z >= -214) {
    const dOuterW = perpRoadDist(x, z, westDirtTrailCenterX);
    if (dOuterW < 6.0) {
      const blend = 1 - smoothstep(2.5, 6.0, dOuterW);
      h = h + (communitySlopeY(z) - h) * blend;
    }
  }

  return h;
}

export function terrainHeightAt(x: number, z: number): number {
  const baseH = baseTerrainHeightAt(x, z);
  if (activeTerrainMods.length === 0) return baseH;
  return evaluateTerrainModsAt(x, z, baseH, activeTerrainMods);
}

export function surfaceHeightAt(x: number, z: number, hintY?: number): number {
  ensureDefaultLajesAndLadders();
  const h = terrainHeightAt(x, z);

  // Walkable laje rooftops (respect hintY so player walking on street isn't snapped to roof)
  for (let i = 0; i < WALKABLE_LAJES.length; i++) {
    const deck = WALKABLE_LAJES[i];
    if (x >= deck.minX && x <= deck.maxX && z >= deck.minZ && z <= deck.maxZ) {
      if (hintY === undefined || hintY >= deck.floorY - 1.1) {
        return deck.floorY;
      }
    }
  }

  // Largo da Entrada Kite Shop ("Seu Zé") interior + threshold ramp
  if (isInsideBairroShop(x, z)) {
    return KITE_SHOP_BOUNDS.floorY;
  }
  if (
    x >= KITE_SHOP_BOUNDS.maxX &&
    x <= KITE_SHOP_BOUNDS.maxX + 1.6 &&
    z >= KITE_SHOP_BOUNDS.doorMinZ - 0.2 &&
    z <= KITE_SHOP_BOUNDS.doorMaxZ + 0.2
  ) {
    return KITE_SHOP_BOUNDS.baseY + 0.14;
  }

  // Mirante Favela Shop ("Pipas da Laje") interior + threshold ramp
  if (isInsideFavelaShop(x, z)) {
    return FAVELA_SHOP_BOUNDS.floorY;
  }
  if (
    x >= FAVELA_SHOP_BOUNDS.maxX &&
    x <= FAVELA_SHOP_BOUNDS.maxX + 1.6 &&
    z >= FAVELA_SHOP_BOUNDS.doorMinZ - 0.2 &&
    z <= FAVELA_SHOP_BOUNDS.doorMaxZ + 0.2
  ) {
    return FAVELA_SHOP_BOUNDS.baseY + 0.14;
  }

  // Bike Shop ("Bicicletaria") interior + threshold ramp
  if (isInsideBikeShop(x, z)) {
    return BIKE_SHOP_BOUNDS.floorY;
  }
  if (
    x >= BIKE_SHOP_BOUNDS.doorMinX - 0.3 &&
    x <= BIKE_SHOP_BOUNDS.doorMaxX + 0.3 &&
    z >= BIKE_SHOP_BOUNDS.minZ - 1.2 &&
    z <= BIKE_SHOP_BOUNDS.minZ + 0.2
  ) {
    return BIKE_SHOP_BOUNDS.baseY + 0.14;
  }

  // Editor-added & plaza asphalt / dirt / sidewalk patches
  if (activeWorldMap) {
    for (let i = 0; i < activeAsphaltRoads.length; i++) {
      if (isPointInsideRoadSegment(x, z, activeAsphaltRoads[i])) {
        return Math.max(0, h);
      }
    }
    for (let i = 0; i < activeDirtRoads.length; i++) {
      if (isPointInsideRoadSegment(x, z, activeDirtRoads[i])) {
        return Math.max(0.02, h + 0.02);
      }
    }
    for (let i = 0; i < activeSidewalks.length; i++) {
      if (isPointInsideRoadSegment(x, z, activeSidewalks[i])) {
        return Math.max(0.14, h + 0.14);
      }
    }
  }

  return h;
}

export function getZoneName(x: number, z: number, y?: number): string {
  if (isInsideBikeShop(x, z, y)) {
    return 'Bicicletaria do Morro';
  }
  if (isInsideBairroShop(x, z, y)) {
    return 'Loja de Pipas do Seu Zé';
  }
  if (isInsideFavelaShop(x, z, y)) {
    return 'Loja Pipas da Laje';
  }
  if (isInsideKiteShop(x, z, y)) {
    return 'Loja de Pipas';
  }

  ensureDefaultLajesAndLadders();
  for (let i = 0; i < WALKABLE_LAJES.length; i++) {
    const d = WALKABLE_LAJES[i];
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      if (y === undefined || y >= d.floorY - 0.5) {
        return 'Laje da Comunidade';
      }
    }
  }

  if (z < -218) {
    return 'Paredão da Pedra Grande';
  }
  if (
    x >= CAMPINHO_BOUNDS.minX &&
    x <= CAMPINHO_BOUNDS.maxX &&
    z >= CAMPINHO_BOUNDS.minZ &&
    z <= CAMPINHO_BOUNDS.maxZ
  ) {
    return 'Campinho do Alto · Favela';
  }
  if (
    x >= FAVELA_PLAZA_BOUNDS.minX &&
    x <= FAVELA_PLAZA_BOUNDS.maxX &&
    z >= FAVELA_PLAZA_BOUNDS.minZ &&
    z <= FAVELA_PLAZA_BOUNDS.maxZ
  ) {
    return 'Praça do Mirante · Favela';
  }
  if (
    x >= OPEN_KITE_AREA.minX &&
    x <= OPEN_KITE_AREA.maxX &&
    z >= OPEN_KITE_AREA.minZ &&
    z <= OPEN_KITE_AREA.maxZ
  ) {
    return 'Largo da Entrada · Comunidade';
  }
  if (z <= 54 && z >= -214 && Math.abs(x - favelaRoadCenterX(z)) <= 5.8) {
    return 'Avenida da Comunidade';
  }
  if (
    z <= 48 &&
    z >= -208 &&
    (Math.abs(x - favelaWestDirtTrailX(z)) <= 3.6 ||
      Math.abs(x - favelaEastDirtTrailX(z)) <= 3.6)
  ) {
    return 'Rua da Encosta · Favela';
  }
  if (z < -130) {
    return 'Alto do Morro · Favela';
  }
  if (z < -20) {
    return 'Miolo da Favela';
  }
  return 'Comunidade Pedra Grande';
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Authentic colors sampled directly from the 5 Brazilian hillside favela reference photos
const FAVELA_PLASTER_PALETTE = [
  '#9da3ab', // Concreto / reboco cinza envelhecido
  '#b4b9bf', // Cimento claro desgastado
  '#63c7db', // Azul turquesa vibrante (foto 4 & 5)
  '#56afd4', // Azul céu fachada (foto 4)
  '#52d16b', // Verde menta vibrante (foto 5)
  '#7cc58a', // Verde folha suave
  '#e7ac3c', // Amarelo ocre mostarda (foto 5)
  '#df7356', // Salmão / terracota (foto 1 & 2)
  '#e8e2d6', // Branco cal / creme envelhecido
  '#d2c8b8', // Areia / palha
  '#cf6645', // Laranja queimado (foto 1)
  '#8c95a3', // Cinza azulado cimento
];

const TRIM_PALETTE = ['#e7e2d8', '#cbd5e1', '#94a3b8', '#dcd5c6'];
const ACCENT_PALETTE = ['#1f4e79', '#8f3026', '#2b6b4c', '#b45309', '#334155', '#0f766e'];

/**
 * Generates the completely reconstructed Brazilian Hillside Favela ("Morro da Pedra Grande").
 * Zero bots, zero old Bairro grid: lush open community plazas, winding hillside streets,
 * 360+ varied non-overlapping favela houses, overhead power wires, tropical forest skirt,
 * climbable wooden ladders onto lajes, and towering Pedra Grande granite cliff.
 */
export function buildDefaultWorldMap(): WorldMapDocument {
  const prevBuilding = buildingDefaultMap;
  buildingDefaultMap = true;
  try {
    FAVELA_STAIRS.length = 0;
    DRIVEWAYS.length = 0;
    WALKABLE_LAJES.length = 0;

    const rand = seededRandom(20261203);
    const houses: HouseSpec[] = [];
    const trees: TreeSpec[] = [];
    const poles: PoleSpec[] = [];
    const wireLinks: WireLinkSpec[] = [];
    const walls: WallSpec[] = [];
    const props: WorldPropSpec[] = [];

    const houseRects: Array<{
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    }> = [];

    const registerHouseBox = (
      cx: number,
      cz: number,
      hw: number,
      hd: number,
      extraFrontZ = 0,
    ) => {
      houseRects.push({
        minX: cx - hw,
        maxX: cx + hw,
        minZ: cz - hd,
        maxZ: cz + hd + extraFrontZ,
      });
    };

    const isSpotClear = (
      hx: number,
      hz: number,
      hw: number,
      hd: number,
      extraFrontZ = 0,
    ): boolean => {
      // Check against winding main road & hillside streets along full house depth
      for (const sz of [hz - hd - 1.2, hz, hz + hd + extraFrontZ + 1.2]) {
        if (sz <= 55 && sz >= -215) {
          if (Math.abs(hx - favelaRoadCenterX(sz)) < hw + 5.2) return false;
        }
        if (sz <= 49 && sz >= -210) {
          if (Math.abs(hx - favelaWestDirtTrailX(sz)) < hw + 3.4) return false;
          if (Math.abs(hx - favelaEastDirtTrailX(sz)) < hw + 3.4) return false;
        }
        if (sz <= 68 && sz >= -215) {
          if (Math.abs(hx - westDirtTrailCenterX(sz)) < hw + 3.6) return false;
        }
      }

      // Clear of transverse contour alleys (becos)
      for (const cZ of [-24, -124, -194]) {
        if (
          hx + hw > -66 &&
          hx - hw < 70 &&
          hz + hd + extraFrontZ > cZ - 2.9 &&
          hz - hd < cZ + 2.9
        ) {
          return false;
        }
      }

      // Clear of Largo da Entrada + Seu Zé + Bicicletaria
      if (
        hx + hw > -30.0 &&
        hx - hw < 31.5 &&
        hz + hd + extraFrontZ > 51.5 &&
        hz - hd < 96.0
      ) {
        return false;
      }

      // Clear of Praça do Mirante + Pipas da Laje shop
      if (
        hx + hw > FAVELA_SHOP_BOUNDS.minX - 3.5 &&
        hx - hw < FAVELA_PLAZA_BOUNDS.maxX + 3.5 &&
        hz + hd + extraFrontZ > FAVELA_PLAZA_BOUNDS.minZ - 3.0 &&
        hz - hd < FAVELA_PLAZA_BOUNDS.maxZ + 3.0
      ) {
        return false;
      }

      // Clear of Campinho do Alto soccer field
      if (
        hx + hw > CAMPINHO_BOUNDS.minX - 3.2 &&
        hx - hw < CAMPINHO_BOUNDS.maxX + 3.2 &&
        hz + hd + extraFrontZ > CAMPINHO_BOUNDS.minZ - 3.2 &&
        hz - hd < CAMPINHO_BOUNDS.maxZ + 3.2
      ) {
        return false;
      }

      // House-to-house tight authentic favela alley spacing (0.95m minimum clearance)
      const pad = 0.95;
      for (let i = 0; i < houseRects.length; i++) {
        const b = houseRects[i];
        if (
          hx + hw + pad > b.minX &&
          hx - hw - pad < b.maxX &&
          hz + hd + extraFrontZ + pad > b.minZ &&
          hz - hd - pad < b.maxZ
        ) {
          return false;
        }
      }

      return true;
    };

    const computeSlopeBaseY = (
      hx: number,
      hz: number,
      hw: number,
      hd: number,
      rotY: number,
    ) => {
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      let minH = Infinity;
      let maxH = -Infinity;
      for (const sx of [-hw, 0, hw]) {
        for (const sz of [-hd, 0, hd]) {
          const cx = hx + sx * cos + sz * sin;
          const cz = hz - sx * sin + sz * cos;
          const th = baseTerrainHeightAt(cx, cz);
          if (th < minH) minH = th;
          if (th > maxH) maxH = th;
        }
      }
      // Seat house base cleanly near low side so steep slope corners stay embedded via builders plinth
      return minH + Math.min(0.32, (maxH - minH) * 0.2);
    };

    // 1. Curated Walkable Lajes with Leaning Wooden Construction Ladders across all tiers
    const walkableLajeTargets: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      stories: 1 | 2 | 3;
      variant: HouseStyleVariant;
      brick: boolean;
      color: string;
      ladderSide?: LadderSide;
    }> = [
      // Near Largo da Entrada (immediately visible & climbable from spawn!)
      { x: -12.5, z: 44.0, w: 8.4, d: 7.2, stories: 2, variant: 'favela_mista', brick: false, color: '#63c7db', ladderSide: 'front' },
      { x: 18.0, z: 42.0, w: 8.6, d: 7.4, stories: 2, variant: 'favela', brick: true, color: '#b65b44', ladderSide: 'front' },
      { x: -34.0, z: 66.0, w: 8.2, d: 7.2, stories: 2, variant: 'favela_sobrado', brick: false, color: '#52d16b', ladderSide: 'front' },
      // Lower & Mid Community tiers
      { x: -18.0, z: 12.0, w: 8.8, d: 7.4, stories: 2, variant: 'favela_mista', brick: false, color: '#e7ac3c', ladderSide: 'front' },
      { x: 34.0, z: 6.0, w: 8.4, d: 7.2, stories: 2, variant: 'favela', brick: true, color: '#b65b44', ladderSide: 'front' },
      { x: -20.0, z: -34.0, w: 8.6, d: 7.4, stories: 2, variant: 'favela_sobrado', brick: false, color: '#9da3ab', ladderSide: 'front' },
      { x: 28.0, z: -38.0, w: 8.4, d: 7.2, stories: 2, variant: 'favela_mista', brick: false, color: '#df7356', ladderSide: 'front' },
      // Around Praça do Mirante
      { x: 22.5, z: -72.0, w: 8.8, d: 7.4, stories: 2, variant: 'favela_sobrado', brick: false, color: '#56afd4', ladderSide: 'front' },
      { x: -33.0, z: -96.0, w: 8.6, d: 7.4, stories: 2, variant: 'favela', brick: true, color: '#b65b44', ladderSide: 'front' },
      { x: 14.0, z: -108.0, w: 8.4, d: 7.2, stories: 2, variant: 'favela_mista', brick: false, color: '#52d16b', ladderSide: 'front' },
      // Upper Favela & Campinho do Alto overlooks
      { x: -30.0, z: -146.0, w: 8.8, d: 7.4, stories: 2, variant: 'favela_sobrado', brick: false, color: '#e8e2d6', ladderSide: 'front' },
      { x: -12.0, z: -168.0, w: 8.6, d: 7.4, stories: 2, variant: 'favela', brick: true, color: '#b65b44', ladderSide: 'front' },
      { x: 47.0, z: -168.0, w: 8.4, d: 7.2, stories: 2, variant: 'favela_mista', brick: false, color: '#e7ac3c', ladderSide: 'front' },
      { x: -4.0, z: -204.0, w: 9.0, d: 7.6, stories: 2, variant: 'favela_sobrado', brick: false, color: '#63c7db', ladderSide: 'front' },
    ];

    walkableLajeTargets.forEach((wl, idx) => {
      const baseY = computeSlopeBaseY(wl.x, wl.z, wl.w / 2, wl.d / 2, 0);
      houses.push({
        id: `favela-laje-${idx}`,
        x: wl.x,
        z: wl.z,
        baseY,
        width: wl.w,
        depth: wl.d,
        height: 3.05,
        rotationY: 0,
        wallColor: wl.color,
        trimColor: '#e7e2d8',
        accentColor: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
        roofStyle: 'laje',
        stories: wl.stories,
        hasWaterTank: false,
        hasBalcony: true,
        isBrickExposed: wl.brick,
        isWalkableLaje: true,
        hasLadder: true,
        ladderSide: wl.ladderSide ?? 'front',
        hasClothesline: idx % 3 === 1,
        hasAntenna: idx % 2 === 0,
        styleVariant: wl.variant,
        region: 'favela',
      });
      registerHouseBox(wl.x, wl.z, wl.w / 2, wl.d / 2, 2.8);
    });

    // 2. Dense Multi-Tier Hillside Community Houses (350+ varied buildings climbing toward Pedra Grande)
    let favIdx = 0;
    const rowZs: number[] = [];
    for (let z = 92; z >= -212; z -= 10.6) {
      rowZs.push(z);
    }

    for (const fz of rowZs) {
      // Amphitheater span: tight around Largo flanks (z>50), broad across hillside (z in [40..-205])
      const tBell = Math.sin(smoothstep(98, -214, fz) * Math.PI);
      const halfSpanX = 68 + tBell * 64;

      for (let fx = -halfSpanX; fx <= halfSpanX; fx += 9.4) {
        const hx = fx + (rand() - 0.5) * 2.2;
        const hz = fz + (rand() - 0.5) * 1.9;
        const w = 5.4 + rand() * 3.1;
        const d = 5.0 + rand() * 2.4;

        if (!isSpotClear(hx, hz, w / 2 + 0.35, d / 2 + 0.35)) continue;
        // Leave ~14% natural gaps for dense green trees & views between house clusters
        if (rand() < 0.14) continue;

        const rotY = (rand() - 0.5) * 0.22;
        const baseY = computeSlopeBaseY(hx, hz, w / 2, d / 2, rotY);
        const storyRoll = rand();
        const stories: 1 | 2 | 3 = storyRoll > 0.72 ? 3 : storyRoll > 0.26 ? 2 : 1;

        const varRoll = rand();
        const styleVariant: HouseStyleVariant =
          stories >= 2 && varRoll < 0.32
            ? 'favela_mista'
            : stories >= 2 && varRoll < 0.52
              ? 'favela_sobrado'
              : varRoll < 0.64
                ? 'puxadinho'
                : varRoll < 0.71
                  ? 'bar'
                  : varRoll < 0.76
                    ? 'comercio'
                    : 'favela';

        const isBrick =
          styleVariant === 'favela_mista'
            ? false
            : styleVariant === 'bar' || styleVariant === 'comercio'
              ? false
              : rand() > 0.44;
        const wallColor = isBrick
          ? '#b65b44'
          : FAVELA_PLASTER_PALETTE[Math.floor(rand() * FAVELA_PLASTER_PALETTE.length)];
        const trimColor = TRIM_PALETTE[Math.floor(rand() * TRIM_PALETTE.length)];
        const accentColor = ACCENT_PALETTE[Math.floor(rand() * ACCENT_PALETTE.length)];

        const roofRoll = rand();
        const roofStyle: RoofStyle =
          styleVariant === 'favela_sobrado'
            ? rand() > 0.28
              ? 'laje'
              : 'brasilit'
            : roofRoll > 0.46
              ? 'laje'
              : roofRoll > 0.16
                ? 'brasilit'
                : 'colonial';

        houses.push({
          id: `favela-h-${favIdx++}`,
          x: hx,
          z: hz,
          baseY,
          width: w,
          depth: d,
          height: 2.85 + rand() * 0.55,
          rotationY: rotY,
          wallColor,
          trimColor,
          accentColor,
          roofStyle,
          stories,
          hasWaterTank: roofStyle === 'laje' ? rand() > 0.22 : rand() > 0.65,
          hasBalcony: stories >= 2 && rand() > 0.46,
          hasAwning: styleVariant === 'bar' || styleVariant === 'comercio',
          isBrickExposed: isBrick,
          hasClothesline: roofStyle === 'laje' && rand() > 0.68,
          hasAntenna: rand() > 0.74,
          styleVariant,
          region: 'favela',
        });
        registerHouseBox(hx, hz, w / 2 + 0.35, d / 2 + 0.35);
      }
    }

    // 3. Roads (Winding Asphalt Community Avenue, Flanking Dirt/Concrete Sub-Roads & Alleys)
    const asphaltRoads: RoadSegmentSpec[] = [];
    const dirtRoads: RoadSegmentSpec[] = [];
    const sidewalks: RoadSegmentSpec[] = [];

    // Sample Avenida da Comunidade into smooth terrain-aligned segments
    let prevX = favelaRoadCenterX(54);
    let prevZ = 54;
    for (let z = 44; z >= -212; z -= 10) {
      const cx = favelaRoadCenterX(z);
      const dx = cx - prevX;
      const dz = z - prevZ;
      const segLen = Math.hypot(dx, dz) + 1.2;
      const rotY = Math.atan2(dx, dz);
      asphaltRoads.push({
        id: `av-com-${Math.abs(z)}`,
        name: 'Avenida da Comunidade',
        kind: 'asphalt',
        x: (cx + prevX) * 0.5,
        z: (z + prevZ) * 0.5,
        width: 7.4,
        length: segLen,
        rotationY: rotY,
        followTerrain: true,
      });
      prevX = cx;
      prevZ = z;
    }

    // Paved Plazas & Alleys ("Largo da Entrada" & "Praça do Mirante")
    sidewalks.push(
      {
        id: 'plaza-largo-entrada',
        name: 'Largo da Entrada',
        kind: 'sidewalk',
        x: 1.0,
        z: 73.0,
        width: 48.0,
        length: 40.0,
        rotationY: 0,
        baseY: 2.0,
      },
      {
        id: 'plaza-mirante',
        name: 'Praça do Mirante',
        kind: 'sidewalk',
        x: -1.5,
        z: -74.0,
        width: 26.0,
        length: 20.0,
        rotationY: 0,
        baseY: 20.0,
      },
    );

    // West & East Hillside Sub-Roads + Outer Forest Loop + Cross Alleys (Becos)
    for (const [prefix, fn, w] of [
      ['sub-west', favelaWestDirtTrailX, 4.4],
      ['sub-east', favelaEastDirtTrailX, 4.4],
      ['loop-pedra', westDirtTrailCenterX, 4.6],
    ] as const) {
      const startZ = prefix === 'loop-pedra' ? 66 : 46;
      const endZ = prefix === 'loop-pedra' ? -212 : -204;
      let px = fn(startZ);
      let pz = startZ;
      for (let z = startZ - 12; z >= endZ; z -= 12) {
        const cx = fn(z);
        const dx = cx - px;
        const dz = z - pz;
        dirtRoads.push({
          id: `${prefix}-${Math.abs(z)}`,
          kind: 'dirt',
          x: (cx + px) * 0.5,
          z: (z + pz) * 0.5,
          width: w,
          length: Math.hypot(dx, dz) + 1.0,
          rotationY: Math.atan2(dx, dz),
          followTerrain: true,
        });
        px = cx;
        pz = z;
      }
    }

    // Narrow concrete community alleys (becos / vielas) bridging across contours
    for (const [idx, cZ] of [-24, -124, -194].entries()) {
      dirtRoads.push({
        id: `beco-trans-${idx}`,
        name: `Beco da Vista ${idx + 1}`,
        kind: 'alley',
        x: 2.0,
        z: cZ,
        width: 126.0,
        length: 3.6,
        rotationY: 0,
        followTerrain: true,
      });
    }

    // 4. Utility Poles & Dense Crisscrossing Overhead Power Wires (Photos 1, 3, 4, 5)
    let poleSeq = 0;
    let wireSeq = 0;
    const pushWire = (a: string, b: string) => {
      wireLinks.push({ id: `wire-${wireSeq++}`, fromPoleId: a, toPoleId: b });
    };

    // Largo da Entrada perimeter poles framing the spawn vista
    const plazaPoles = [
      { id: 'pp-l1', x: -13.0, z: 86.0, rot: Math.PI / 2, tx: false },
      { id: 'pp-l2', x: -13.5, z: 60.0, rot: Math.PI / 2, tx: true },
      { id: 'pp-r1', x: 15.0, z: 86.0, rot: -Math.PI / 2, tx: false },
      { id: 'pp-r2', x: 14.5, z: 60.0, rot: -Math.PI / 2, tx: false },
    ];
    for (const p of plazaPoles) {
      poles.push({
        id: p.id,
        x: p.x,
        z: p.z,
        rotationY: p.rot,
        hasTransformer: p.tx,
        baseY: terrainHeightAt(p.x, p.z),
      });
    }
    pushWire('pp-l1', 'pp-l2');
    pushWire('pp-r1', 'pp-r2');
    pushWire('pp-l2', 'pp-r2');

    // Main winding street paired poles with crisscrossed overhead community wires
    let prevPoleL = 'pp-l2';
    let prevPoleR = 'pp-r2';
    for (let z = 44; z >= -208; z -= 18) {
      const cx = favelaRoadCenterX(z);
      const idL = `avp-l-${poleSeq}`;
      const idR = `avp-r-${poleSeq}`;
      poleSeq += 1;

      const xL = cx - 4.7;
      const xR = cx + 4.7;
      poles.push({
        id: idL,
        x: xL,
        z,
        rotationY: Math.PI / 2,
        hasTransformer: poleSeq % 4 === 1,
        baseY: terrainHeightAt(xL, z),
      });
      poles.push({
        id: idR,
        x: xR,
        z: z - 2.5,
        rotationY: -Math.PI / 2,
        hasTransformer: poleSeq % 5 === 2,
        baseY: terrainHeightAt(xR, z - 2.5),
      });

      pushWire(prevPoleL, idL);
      pushWire(prevPoleR, idR);
      pushWire(idL, idR);
      if (poleSeq % 2 === 0) {
        pushWire(prevPoleL, idR); // Iconic diagonal overhead wire bundles
      }
      prevPoleL = idL;
      prevPoleR = idR;
    }

    // Flanking West & East hillside poles wired across roofs to the main avenue
    let prevW: string | null = null;
    let prevE: string | null = null;
    let avIndex = 0;
    for (let z = 36; z >= -196; z -= 36) {
      const wx = favelaWestDirtTrailX(z) - 2.6;
      const ex = favelaEastDirtTrailX(z) + 2.6;
      const wId = `wp-${Math.abs(z)}`;
      const eId = `ep-${Math.abs(z)}`;
      poles.push({
        id: wId,
        x: wx,
        z,
        rotationY: Math.PI / 2,
        baseY: terrainHeightAt(wx, z),
      });
      poles.push({
        id: eId,
        x: ex,
        z,
        rotationY: -Math.PI / 2,
        baseY: terrainHeightAt(ex, z),
      });
      if (prevW) pushWire(prevW, wId);
      if (prevE) pushWire(prevE, eId);
      const midTargetL = `avp-l-${Math.min(poleSeq - 1, avIndex * 2)}`;
      const midTargetR = `avp-r-${Math.min(poleSeq - 1, avIndex * 2)}`;
      if (poles.some((p) => p.id === midTargetL)) pushWire(wId, midTargetL);
      if (poles.some((p) => p.id === midTargetR)) pushWire(eId, midTargetR);
      prevW = wId;
      prevE = eId;
      avIndex += 1;
    }

    // 5. Tropical Trees (Inside Community Courtyards + Lush Green Forest Skirt Under Pedra Grande!)
    // Curated trees framing Largo da Entrada & Mirante without blocking sightlines
    const curatedTrees: Array<{
      x: number;
      z: number;
      kind: TreeSpec['kind'];
      scale: number;
    }> = [
      { x: -16.5, z: 86.0, kind: 'mango', scale: 1.25 },
      { x: -24.5, z: 76.5, kind: 'ipe', scale: 1.1 },
      { x: 19.0, z: 84.5, kind: 'palm', scale: 1.3 },
      { x: 25.5, z: 75.5, kind: 'mango', scale: 1.15 },
      { x: -11.5, z: -64.0, kind: 'mango', scale: 1.15 },
      { x: -12.0, z: -83.5, kind: 'palm', scale: 1.2 },
    ];
    curatedTrees.forEach((ct, idx) => {
      trees.push({
        id: `t-cur-${idx}`,
        x: ct.x,
        z: ct.z,
        kind: ct.kind,
        scale: ct.scale,
        rotationY: rand() * Math.PI * 2,
        baseY: terrainHeightAt(ct.x, ct.z),
      });
    });

    // Organic tropical trees poking between favela house clusters & dense mountain forest skirt (Photo 2 & 5!)
    let treeSeq = 0;
    for (let i = 0; i < 420; i++) {
      const kindRoll = rand();
      const kind: TreeSpec['kind'] =
        kindRoll < 0.62 ? 'mango' : kindRoll < 0.84 ? 'ipe' : 'palm';
      let tx: number;
      let tz: number;
      let scale = 0.95 + rand() * 0.65;

      if (i < 130) {
        // Community pocket trees poking through alleys & hillside banks
        tx = (rand() - 0.5) * 230;
        tz = 90 - rand() * 300;
        if (!isSpotClear(tx, tz, 1.5, 1.5)) continue;
      } else if (i < 310) {
        // Lush emerald tropical forest skirt between top favela row & granite cliff base
        tx = (rand() - 0.5) * 340;
        tz = -194 - rand() * 32;
        const slopeNy = 1 / Math.hypot(
          (terrainHeightAt(tx + 2, tz) - terrainHeightAt(tx - 2, tz)) / 4,
          1,
          (terrainHeightAt(tx, tz + 2) - terrainHeightAt(tx, tz - 2)) / 4,
        );
        if (slopeNy < 0.66) continue;
        scale = 1.15 + rand() * 0.78;
      } else {
        // Green flanking amphitheater ridges East & West
        const side = i % 2 === 0 ? -1 : 1;
        tx = side * (112 + rand() * 145);
        tz = 85 - rand() * 295;
        scale = 1.1 + rand() * 0.72;
      }

      trees.push({
        id: `t-fav-${treeSeq++}`,
        x: tx,
        z: tz,
        kind,
        scale,
        rotationY: rand() * Math.PI * 2,
        baseY: terrainHeightAt(tx, tz),
      });
    }

    // 6. Retaining Walls, Benches, Soccer Goals & Granite Cliff Boulders
    // Retaining masonry walls edging the plazas
    walls.push(
      {
        id: 'wall-mirante-n',
        x: -1.5,
        z: -84.2,
        baseY: 20.0,
        length: 22.0,
        height: 1.05,
        thickness: 0.3,
        rotationY: 0,
        style: 'tijolo',
        color: '#b65b44',
        hasGate: true,
      },
      {
        id: 'wall-campinho-w',
        x: 7.4,
        z: -168.0,
        baseY: 48.0,
        length: 26.0,
        height: 1.35,
        thickness: 0.28,
        rotationY: Math.PI / 2,
        style: 'tijolo',
        color: '#b65b44',
        hasGate: true,
      },
    );

    // Props: benches, soccer goals at Campinho do Alto, crate stacks, boulders along forest/cliff base
    props.push(
      { id: 'prop-bench-largo-1', kind: 'bench', x: -8.5, z: 74.0, baseY: 2.0, rotationY: Math.PI / 2, scale: 1 },
      { id: 'prop-bench-largo-2', kind: 'bench', x: 10.5, z: 74.0, baseY: 2.0, rotationY: -Math.PI / 2, scale: 1 },
      { id: 'prop-bench-mirante-1', kind: 'bench', x: -8.0, z: -70.0, baseY: 20.0, rotationY: Math.PI / 2, scale: 1 },
      { id: 'prop-bench-mirante-2', kind: 'bench', x: 4.5, z: -79.5, baseY: 20.0, rotationY: 0, scale: 1 },
      { id: 'prop-goal-alto-l', kind: 'soccer_goal', x: 9.2, z: -168.0, baseY: 48.0, rotationY: 0, scale: 1 },
      { id: 'prop-goal-alto-r', kind: 'soccer_goal', x: 34.8, z: -168.0, baseY: 48.0, rotationY: Math.PI, scale: 1 },
      { id: 'prop-bench-alto', kind: 'bench', x: 22.0, z: -155.8, baseY: 48.0, rotationY: 0, scale: 1 },
      { id: 'prop-bus-entrada', kind: 'bus_stop', x: 16.5, z: 57.5, baseY: 2.0, rotationY: -Math.PI / 2, scale: 1 },
      { id: 'prop-tower-alto', kind: 'water_tower', x: -48.0, z: -158.0, baseY: terrainHeightAt(-48, -158), rotationY: 0, scale: 1.1 },
    );

    // Granite cliff boulders scattered at cliff base & green talus ledges
    for (let r = 0; r < 24; r++) {
      const rx = (rand() - 0.5) * 320;
      const rz = -194 - rand() * 28;
      props.push({
        id: `prop-cliff-rock-${r}`,
        kind: 'rock',
        x: rx,
        z: rz,
        baseY: terrainHeightAt(rx, rz),
        rotationY: rand() * Math.PI * 2,
        scale: 1.5 + rand() * 2.0,
      });
    }

    const doc: WorldMapDocument = {
      version: 1,
      savedAt: new Date().toISOString(),
      houses,
      trees,
      poles,
      wireLinks,
      asphaltRoads,
      dirtRoads,
      sidewalks,
      walls,
      props,
      terrainMods: [],
      bots: [],
      xepeiros: [],
    };

    syncWalkableLajesAndLadders(houses);
    defaultLajeCache = {
      lajes: WALKABLE_LAJES.map((d) => ({ ...d })),
      ladders: WOODEN_LADDERS.map((l) => ({ ...l })),
    };
    return doc;
  } finally {
    buildingDefaultMap = prevBuilding;
  }
}

export function buildCollidersFromWorldMap(doc: WorldMapDocument): {
  boxColliders: BoxCollider[];
  cylinderColliders: CylinderCollider[];
} {
  const boxColliders: BoxCollider[] = [];
  const cylinderColliders: CylinderCollider[] = [];

  for (const h of doc.houses) {
    const isRotated90 = Math.abs(Math.sin(h.rotationY)) > 0.7;
    const halfX = (isRotated90 ? h.depth : h.width) / 2;
    const halfZ = (isRotated90 ? h.width : h.depth) / 2;

    if (h.isWalkableLaje) {
      const deck = WALKABLE_LAJES.find((d) => d.houseId === h.id);
      const bodyTopY = deck ? deck.floorY : h.baseY + h.height * h.stories + 0.42;
      boxColliders.push({
        id: `col-${h.id}`,
        minX: h.x - halfX,
        maxX: h.x + halfX,
        minZ: h.z - halfZ,
        maxZ: h.z + halfZ,
        minY: h.baseY - 4.0,
        maxY: bodyTopY,
      });
      const pTop = bodyTopY + 0.62;
      const side: LadderSide = h.ladderSide ?? 'front';
      const outDir = getLadderSideOutwardDir(h.rotationY, side);
      const skipSide =
        Math.abs(outDir.nz) >= Math.abs(outDir.nx)
          ? outDir.nz > 0
            ? 'S'
            : 'N'
          : outDir.nx > 0
            ? 'E'
            : 'W';
      if (skipSide !== 'N') {
        boxColliders.push({
          id: `col-${h.id}-pN`,
          minX: h.x - halfX,
          maxX: h.x + halfX,
          minZ: h.z - halfZ,
          maxZ: h.z - halfZ + 0.22,
          minY: bodyTopY,
          maxY: pTop,
        });
      }
      if (skipSide !== 'W') {
        boxColliders.push({
          id: `col-${h.id}-pW`,
          minX: h.x - halfX,
          maxX: h.x - halfX + 0.22,
          minZ: h.z - halfZ,
          maxZ: h.z + halfZ,
          minY: bodyTopY,
          maxY: pTop,
        });
      }
      if (skipSide !== 'E') {
        boxColliders.push({
          id: `col-${h.id}-pE`,
          minX: h.x + halfX - 0.22,
          maxX: h.x + halfX,
          minZ: h.z - halfZ,
          maxZ: h.z + halfZ,
          minY: bodyTopY,
          maxY: pTop,
        });
      }
      if (skipSide !== 'S') {
        boxColliders.push({
          id: `col-${h.id}-pS`,
          minX: h.x - halfX,
          maxX: h.x + halfX,
          minZ: h.z + halfZ - 0.22,
          maxZ: h.z + halfZ,
          minY: bodyTopY,
          maxY: pTop,
        });
      }
      continue;
    }

    const totalH = h.height * h.stories + 1.2;
    boxColliders.push({
      id: `col-${h.id}`,
      minX: h.x - halfX,
      maxX: h.x + halfX,
      minZ: h.z - halfZ,
      maxZ: h.z + halfZ,
      minY: h.baseY - 3.0,
      maxY: h.baseY + totalH,
    });
  }

  // Relocated Walkable Kite Shops (Seu Zé + Pipas da Laje) & Bike Shop (Bicicletaria)
  boxColliders.push(...getShopColliders(), ...getBikeShopColliders());

  // Masonry & Retaining Walls (split around gates so players walk through)
  for (const w of doc.walls) {
    const baseY = w.baseY ?? terrainHeightAt(w.x, w.z);
    const cos = Math.cos(w.rotationY);
    const sin = Math.sin(w.rotationY);
    const addWallCollider = (cx: number, cz: number, segLen: number, suffix: string) => {
      const halfL = segLen / 2;
      const halfT = w.thickness / 2;
      const extX = Math.abs(cos) * halfL + Math.abs(sin) * halfT;
      const extZ = Math.abs(sin) * halfL + Math.abs(cos) * halfT;
      boxColliders.push({
        id: `col-${w.id}${suffix}`,
        minX: cx - extX,
        maxX: cx + extX,
        minZ: cz - extZ,
        maxZ: cz + extZ,
        minY: baseY - 1.5,
        maxY: baseY + w.height,
      });
    };

    if (w.hasGate && w.length >= 4.4) {
      const gateGap = 2.6;
      const sideLen = (w.length - gateGap) / 2;
      const shift = sideLen / 2 + gateGap / 2;
      addWallCollider(w.x - cos * shift, w.z + sin * shift, sideLen, '-a');
      addWallCollider(w.x + cos * shift, w.z - sin * shift, sideLen, '-b');
    } else {
      addWallCollider(w.x, w.z, w.length, '');
    }
  }

  // Props
  for (const pr of doc.props) {
    const py = pr.baseY ?? surfaceHeightAt(pr.x, pr.z);
    if (pr.kind === 'soccer_goal') {
      const cos = Math.cos(pr.rotationY);
      const sin = Math.sin(pr.rotationY);
      const hw = 2.6 * pr.scale;
      cylinderColliders.push(
        {
          id: `col-${pr.id}-g1`,
          x: pr.x - sin * hw,
          z: pr.z - cos * hw,
          radius: 0.16 * pr.scale,
          minY: py,
          maxY: py + 2.4 * pr.scale,
        },
        {
          id: `col-${pr.id}-g2`,
          x: pr.x + sin * hw,
          z: pr.z + cos * hw,
          radius: 0.16 * pr.scale,
          minY: py,
          maxY: py + 2.4 * pr.scale,
        },
      );
    } else if (pr.kind === 'bench') {
      const cos = Math.cos(pr.rotationY);
      const sin = Math.sin(pr.rotationY);
      const extX = (Math.abs(cos) * 1.75 + Math.abs(sin) * 0.45) * pr.scale;
      const extZ = (Math.abs(sin) * 1.75 + Math.abs(cos) * 0.45) * pr.scale;
      boxColliders.push({
        id: `col-${pr.id}`,
        minX: pr.x - extX,
        maxX: pr.x + extX,
        minZ: pr.z - extZ,
        maxZ: pr.z + extZ,
        minY: py,
        maxY: py + 0.9 * pr.scale,
      });
    } else if (pr.kind === 'water_tower') {
      cylinderColliders.push({
        id: `col-${pr.id}`,
        x: pr.x,
        z: pr.z,
        radius: 1.9 * pr.scale,
        minY: py,
        maxY: py + 11.0 * pr.scale,
      });
    } else if (pr.kind === 'rock') {
      cylinderColliders.push({
        id: `col-${pr.id}`,
        x: pr.x,
        z: pr.z,
        radius: 1.3 * pr.scale,
        minY: py,
        maxY: py + 1.8 * pr.scale,
      });
    } else if (pr.kind === 'bus_stop' || pr.kind === 'crate_stack') {
      const r = pr.kind === 'bus_stop' ? 1.1 : 0.7;
      boxColliders.push({
        id: `col-${pr.id}`,
        minX: pr.x - r * pr.scale,
        maxX: pr.x + r * pr.scale,
        minZ: pr.z - r * pr.scale,
        maxZ: pr.z + r * pr.scale,
        minY: py,
        maxY: py + 2.2 * pr.scale,
      });
    }
  }

  // Utility poles
  for (const p of doc.poles) {
    const py = p.baseY ?? surfaceHeightAt(p.x, p.z);
    cylinderColliders.push({
      id: `col-${p.id}`,
      x: p.x,
      z: p.z,
      radius: 0.24,
      minY: py,
      maxY: py + 9.0,
    });
  }

  // Tree trunks
  for (const t of doc.trees) {
    const ty = t.baseY ?? surfaceHeightAt(t.x, t.z);
    cylinderColliders.push({
      id: `col-${t.id}`,
      x: t.x,
      z: t.z,
      radius: (t.kind === 'palm' ? 0.28 : 0.42) * t.scale,
      minY: ty,
      maxY: ty + 4.5 * t.scale,
    });
  }

  // Manually placed Bots & Xepeiros (zero automatic spawns)
  for (const b of doc.bots ?? []) {
    const by = b.baseY ?? surfaceHeightAt(b.x, b.z);
    cylinderColliders.push({
      id: `col-${b.id}`,
      x: b.x,
      z: b.z,
      radius: 0.35,
      minY: by,
      maxY: by + 1.75,
    });
  }
  for (const xep of doc.xepeiros ?? []) {
    const xy = xep.baseY ?? surfaceHeightAt(xep.x, xep.z);
    cylinderColliders.push({
      id: `col-${xep.id}`,
      x: xep.x,
      z: xep.z,
      radius: xep.transport === 'bike' ? 0.48 : 0.35,
      minY: xy,
      maxY: xy + 1.75,
    });
  }

  return { boxColliders, cylinderColliders };
}

export function buildNeighborhoodData(mapDoc?: WorldMapDocument): {
  mapDoc: WorldMapDocument;
  houses: HouseSpec[];
  trees: TreeSpec[];
  poles: PoleSpec[];
  wireLinks: Array<[string, string]>;
  boxColliders: BoxCollider[];
  cylinderColliders: CylinderCollider[];
} {
  const doc = mapDoc ? cloneWorldMapDocument(mapDoc) : buildDefaultWorldMap();
  setActiveWorldMap(doc);
  const { boxColliders, cylinderColliders } = buildCollidersFromWorldMap(doc);
  return {
    mapDoc: doc,
    houses: doc.houses,
    trees: doc.trees,
    poles: doc.poles,
    wireLinks: doc.wireLinks.map((w) => [w.fromPoleId, w.toPoleId]),
    boxColliders,
    cylinderColliders,
  };
}
