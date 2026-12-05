import type { KiteCustomizationConfig, KiteModelId, RodFinishId } from './kiteCustomization';

export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'shop'
  | 'bike_shop'
  | 'inventory'
  | 'editor';

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface CylinderCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
}

export type RoofStyle = 'laje' | 'colonial' | 'brasilit' | 'platibanda';
export type HouseStyleVariant =
  | 'terrea'
  | 'sobrado'
  | 'sobrado_varanda'
  | 'geminada'
  | 'puxadinho'
  | 'vila'
  | 'casarao'
  | 'comercio'
  | 'mercadinho'
  | 'bar'
  | 'galpao'
  | 'favela'
  | 'favela_mista'
  | 'favela_sobrado';

export type LadderSide = 'front' | 'back' | 'left' | 'right';

export interface WoodenLadderSpec {
  id: string;
  houseId: string;
  footX: number;
  footZ: number;
  bottomY: number;
  topX: number;
  topZ: number;
  topY: number;
  dirX: number;
  dirZ: number;
  width: number;
}

export interface HouseSpec {
  id: string;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  height: number;
  rotationY: number;
  wallColor: string;
  trimColor: string;
  accentColor: string;
  roofStyle: RoofStyle;
  stories: 1 | 2 | 3;
  hasWaterTank: boolean;
  hasAwning?: boolean;
  isShop?: boolean;
  hasBalcony?: boolean;
  isBrickExposed?: boolean;
  isWalkableLaje?: boolean;
  hasLadder?: boolean;
  ladderSide?: LadderSide;
  styleVariant?: HouseStyleVariant;
  hasGarage?: boolean;
  hasVeranda?: boolean;
  hasClothesline?: boolean;
  hasAntenna?: boolean;
  region?: 'bairro' | 'favela' | 'valley';
}

export interface TreeSpec {
  id: string;
  x: number;
  z: number;
  kind: 'mango' | 'palm' | 'ipe';
  scale: number;
  rotationY: number;
  baseY?: number;
}

export interface PoleSpec {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  hasTransformer?: boolean;
  baseY?: number;
}

export interface WireLinkSpec {
  id: string;
  fromPoleId: string;
  toPoleId: string;
}

export interface RoadSegmentSpec {
  id: string;
  name?: string;
  kind: 'asphalt' | 'dirt' | 'sidewalk' | 'alley';
  x: number;
  z: number;
  width: number;
  length: number;
  rotationY: number;
  baseY?: number;
  followTerrain?: boolean;
}

export type WallStyle = 'alvenaria' | 'tijolo' | 'grade' | 'madeira';

export interface WallSpec {
  id: string;
  x: number;
  z: number;
  baseY?: number;
  length: number;
  height: number;
  thickness: number;
  rotationY: number;
  style: WallStyle;
  color: string;
  hasGate?: boolean;
}

export type WorldPropKind =
  | 'bench'
  | 'soccer_goal'
  | 'soccer_field'
  | 'bus_stop'
  | 'trash_bin'
  | 'crate_stack'
  | 'rock'
  | 'water_tower';

export interface WorldPropSpec {
  id: string;
  kind: WorldPropKind;
  x: number;
  z: number;
  baseY?: number;
  rotationY: number;
  scale: number;
  color?: string;
  width?: number;
  length?: number;
}

export type TerrainModKind = 'mountain' | 'hill' | 'raise' | 'lower' | 'flatten';

export interface TerrainModSpec {
  id: string;
  kind: TerrainModKind;
  x: number;
  z: number;
  radius: number;
  heightDelta: number;
  targetY?: number;
  falloff?: 'smooth' | 'ridge';
  seed?: number;
}

export interface BotPlacementSpec {
  id: string;
  name: string;
  presetKey: string;
  x: number;
  z: number;
  baseY?: number;
  rotationY: number;
  shirtHex: string;
  shortsHex: string;
  capHex: string;
  skinHex: string;
  modelId: KiteModelId;
  kiteName: string;
  targetLineLength?: number;
  carretilhaVariantId?: string;
  randomModel?: boolean;
  randomCustomization?: boolean;
  randomRods?: boolean;
  randomPattern?: boolean;
  randomColors?: boolean;
  randomRabiola?: boolean;
  fixedPatternId?: string;
  fixedPaletteId?: string;
  fixedRodFinish?: RodFinishId;
  fixedRabiolaMeters?: number;
  customization?: KiteCustomizationConfig;
}

export type XepeiroRole = 'xepeiro' | 'empinar' | 'hibrido';

export interface XepeiroPlacementSpec {
  id: string;
  name: string;
  presetKey: string;
  transport: 'foot' | 'bike';
  role?: XepeiroRole;
  x: number;
  z: number;
  baseY?: number;
  rotationY: number;
  shirtHex: string;
  shortsHex: string;
  capHex: string;
  skinHex: string;
  bikeColor?: string;
  bikeAccent?: string;
  modelId?: KiteModelId;
  targetLineLength?: number;
  carretilhaVariantId?: string;
}

export interface WorldMapDocument {
  version: 1;
  savedAt: string;
  houses: HouseSpec[];
  trees: TreeSpec[];
  poles: PoleSpec[];
  wireLinks: WireLinkSpec[];
  asphaltRoads: RoadSegmentSpec[];
  dirtRoads: RoadSegmentSpec[];
  sidewalks: RoadSegmentSpec[];
  walls: WallSpec[];
  props: WorldPropSpec[];
  terrainMods: TerrainModSpec[];
  bots?: BotPlacementSpec[];
  xepeiros?: XepeiroPlacementSpec[];
}


export interface PlayerState {
  x: number;
  y: number; // feet height
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;   // radians, 0 = looking -Z (North)
  pitch: number; // radians, clamped [-1.42, 1.42]
  isGrounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  walkDistance: number;
  isSprinting: boolean;
}

export interface HudSnapshot {
  zone: string;
  compassDeg: number;
  compassLabel: string;
  altitude: number;
  isGrounded: boolean;
  isSprinting: boolean;
  pointerLocked: boolean;
  kiteMode: 'flying' | 'stowed' | 'lost';
  lineLength: number;
  tensionPct: number;
  windSpeedKmh: number;
  kiteAltitude: number;
  canCollect: boolean;
  kiteHint: string | null;
  isPulling: boolean;
  isSpinning: boolean;
  desbiqueActive: boolean;
  bicoAngleDeg: number;
  lineSlackM: number;
  nearShopCounter: boolean;
  isZooming: boolean;
  zoomMultiplier?: number;
  rigPalmRollDeg: number;
  rigCupped: number;
  rigZoomDropY: number;
  rigReelBlend: number;
  equippedKiteName: string | null;
  equippedKiteModelId: KiteModelId | null;
  equippedHasRabiola: boolean;
  equippedRabiolaMeters: number;
  coins: number;
  cruzoActive: boolean;
  cruzoProgressPct: number;
  cruzoBotName: string | null;
  rabiolaSnagActive: boolean;
  rabiolaSnagMode: 'bot_flying' | 'cut_voada' | null;
  rabiolaSnagTargetName: string | null;
  rabiolaSnagProgressPct: number;
  rabiolaSnagRemainingSec: number;
  nearbyCutKiteName: string | null;
  nearbyGrabbableLineKiteName: string | null;
  isHoldingRecoveredLine: boolean;
  maxLineLength: number;
  botsFlyingCount: number;
  cutKitesCount: number;
  nearBikeShopCounter: boolean;
  ownedBikesCount: number;
  equippedBikeName: string | null;
  isRidingBike: boolean;
  bikeSpeedKmh: number;
  activeBairroHunters: number;
  activeFavelaHunters: number;
  botMaxLineMin: number;
  botMaxLineMax: number;
}

export interface GameSettings {
  sensitivity: number;
  muted: boolean;
  showHelp: boolean;
}
