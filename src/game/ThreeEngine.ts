import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ProceduralAudio, type SurfaceType } from './audio';
import {
  buildInstancedNeighborhoodHouses,
  buildInstancedTrees,
  buildInstancedUtilityPoles,
  buildInstancedWalls,
  buildRoadSegmentsLayer,
  buildWoodenLadders,
  buildWorldProps,
  createSharedResources,
  type SharedBuilderResources,
} from './builders';
import {
  buildBrazilianKite,
  type BrazilianKiteInstance,
} from './kiteModel';
import {
  cloneCustomization,
  createDefaultCustomization,
  type KiteCustomizationConfig,
  type KiteModelId,
} from './kiteCustomization';
import { getBikeSpec, type BikeId } from './bikeCatalog';
import {
  createInitialBikeRideState,
  stepFirstPersonBike,
  type BikeRideState,
} from './bikePhysics';
import {
  buildBikeShopBuilding,
  isNearBikeShopCounter,
} from './bikeShopWorld';
import {
  addCapturedKiteToInventory,
  addRabiolaMeter,
  buyBikeFromShop,
  buyKiteFromShop,
  cloneInventoryState,
  equipBike,
  equipGearItem,
  equipKite,
  getEffectiveRabiolaMeters,
  getEquippedBikeSpec,
  getEquippedKite,
  KITE_CATALOG,
  kiteHasRabiola,
  loadSavedInventory,
  saveInventoryToStorage,
  unequipKite,
  updateOwnedKiteCustomization,
  type AddRabiolaResult,
  type BuyBikeResult,
  type BuyKiteResult,
  type InventoryState,
} from './kiteInventory';
import { computeReelWoundFillRatio } from './botCarretilha';
import { KiteBotWorldManager } from './kiteBots';
import { KiteHunterWorldManager } from './kiteHunters';
import type { CruzoStepResult, RabiolaSnagResult } from './kiteCruzo';
import {
  buildFavelaKiteShopBuilding,
  buildKiteShopBuilding,
  isNearShopCounter,
} from './kiteShopWorld';
import {
  canCollectKite,
  collectKite,
  createInitialKiteState,
  KITE_PHYSICS_CONSTANTS,
  launchKite,
  loseKite,
  stepKitePhysics,
  type KitePhysicsState,
} from './kitePhysics';
import {
  checkKitePowerWireContact,
  computeLocalBridleKnot,
  createDelicateThreadMaterial,
  getPlayerReelExitPosition,
  KitePhysicalLine,
  type LineCruzoPin,
  type PowerWireSpan,
  type ReelAnchorInfo,
} from './kiteLine';
import {
  FirstPersonRig,
} from './firstPersonRig';
import {
  BASE_CAMERA_FOV_DEG,
  computeZoomSensitivityMultiplier,
  createInitialCameraZoomState,
  nudgeCameraZoom,
  stepCameraZoom,
  ZOOM_TAP_STEP,
  zoomMultiplierToFovDeg,
  zoomMultiplierToNormalizedLevel,
  type CameraZoomState,
} from './cameraZoom';
import { KiteRabiola, type RabiolaSnagPin } from './kiteRabiola';
import { buildWireKiteDecorationsLayer } from './wireDecorations';
import {
  applyTerrainTriplanarRockDetail,
  createOutdoorEnvironmentTexture,
} from './materialShaders';
import {
  createLeafClusterGeo,
  createSculptedRockGeo,
} from './organicMeshes';
import {
  applyLookDelta,
  createInitialPlayerState,
  getCompassInfo,
  PLAYER_EYE_HEIGHT,
  stepPlayer,
} from './physics';
import { createSunnyBlueSkyDome, SUN_SKY_CONSTANTS } from './skyAndEnvironment';
import { createProceduralTextures } from './textures';
import type {
  GamePhase,
  GameSettings,
  HudSnapshot,
  PlayerState,
  WorldMapDocument,
} from './types';
import {
  createBotFromPreset,
  createHouseFromPreset,
  createPoleFromPreset,
  createPropFromPreset,
  createRoadFromPreset,
  createTreeFromPreset,
  createWallFromPreset,
  createXepeiroFromPreset,
  type EditorEntityKind,
  type EditorSelection,
} from './mapEditor';
import {
  buildManualBotActor,
  buildManualXepeiroActor,
  type ManualBotActor,
  type ManualXepeiroActor,
} from './manualNpcVisuals';
import {
  cloneWorldMapDocument,
  isPointInsideRoadSegment,
  loadWorldMapLocalCache,
  saveWorldMapLocalCache,
  validateWorldMapDocument,
} from './worldMapData';
import {
  buildColliderSpatialGrid,
  buildCollidersFromWorldMap,
  buildNeighborhoodData,
  CAMPINHO_BOUNDS,
  type ColliderQueryFn,
  createColliderQuery,
  FAVELA_PLAZA_BOUNDS,
  favelaEastDirtTrailX,
  favelaRoadCenterX,
  favelaWestDirtTrailX,
  getActiveWorldMap,
  getZoneName,
  setActiveWorldMap,
  surfaceHeightAt,
  terrainHeightAt,
  WALKABLE_LAJES,
  westDirtTrailCenterX,
  WOODEN_LADDERS,
  WORLD_BOUNDS,
} from './worldLayout';

// Scratch objects pre-allocated outside the render loop (zero GC in tick)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface EditorCursorConfig {
  active: boolean;
  kind: EditorEntityKind | 'select';
  presetKey: string;
  rotationY: number;
  brushRadius: number;
  brushHeight: number;
  selected: EditorSelection | null;
  wireFromPoleId: string | null;
}

export interface ThreeEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPauseRequested: () => void;
  onToggleMute: () => void;
  onOpenShop: () => void;
  onOpenBikeShop: () => void;
  onOpenInventory: () => void;
  onInventoryChanged?: (inv: InventoryState) => void;
  onToggleEditorRequested?: () => void;
  onEditorWorldClick?: (hit: { x: number; y: number; z: number; shiftKey: boolean }) => void;
  onEditorRotateDelta?: (deltaRad: number) => void;
}

export class ThreeEngine {
  private container: HTMLElement;
  private callbacks: ThreeEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private gtaoPass: GTAOPass | null = null;
  private smaaPass: SMAAPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio: ProceduralAudio;

  private phase: GamePhase = 'title';
  private settings: GameSettings = { sensitivity: 1.0, muted: false, showHelp: false };
  private player: PlayerState;
  private bikeRideState: BikeRideState = createInitialBikeRideState();
  private worldData = buildNeighborhoodData();
  private colliderGrid = buildColliderSpatialGrid(
    this.worldData.boxColliders,
    this.worldData.cylinderColliders,
    14,
  );
  private colliderQuery: ColliderQueryFn = createColliderQuery(this.colliderGrid);
  private maxAnisotropy = 4;
  private castShadows = false;
  private inventoryState: InventoryState = loadSavedInventory();
  private kiteCustomization: KiteCustomizationConfig = createDefaultCustomization();
  private sharedRes: SharedBuilderResources | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainGeo: THREE.BufferGeometry | null = null;
  private editableWorldGroup: THREE.Group | null = null;
  private editableDisposables: Array<{ dispose: () => void }> = [];
  private raycaster = new THREE.Raycaster();
  private adminAuthorized = false;

  // F10 Editor camera & 3D preview gizmos
  private editorCam = { x: 2, y: 24, z: 42, yaw: 0.08, pitch: -0.45 };
  private editorRotating = false;
  private editorLastX = 0;
  private editorLastY = 0;
  private editorMouseDownPos = { x: 0, y: 0 };
  private editorCursor: EditorCursorConfig = {
    active: false,
    kind: 'select',
    presetKey: '',
    rotationY: 0,
    brushRadius: 36,
    brushHeight: 16,
    selected: null,
    wireFromPoleId: null,
  };
  private editorLastHit: { x: number; y: number; z: number } | null = null;
  private editorPreviewGroup: THREE.Group | null = null;
  private editorPreviewDisposables: Array<{ dispose: () => void }> = [];
  private editorSelectMesh: THREE.Mesh | null = null;
  private editorBrushRing: THREE.Mesh | null = null;
  private editorWireRing: THREE.Mesh | null = null;

  private palmCrowns: Array<{ obj: THREE.Object3D; phaseOffset: number }> = [];
  private vendorHeadRefs: THREE.Object3D[] = [];
  private manualBotActors: ManualBotActor[] = [];
  private manualXepeiroActors: ManualXepeiroActor[] = [];
  private botManager: KiteBotWorldManager | null = null;
  private hunterManager: KiteHunterWorldManager | null = null;
  private npcPlacementSig = '';
  private latestPlayerLinePin: LineCruzoPin | null = null;
  private latestPlayerRabiolaPin: RabiolaSnagPin | null = null;
  private latestCruzoResult: CruzoStepResult | null = null;
  private latestRabiolaSnagResult: RabiolaSnagResult | null = null;
  private nearbyCutKiteName: string | null = null;
  private nearbyGrabbableLineKiteName: string | null = null;
  private dustPoints: THREE.Points | null = null;
  private dustPositions: Float32Array | null = null;
  private kite: BrazilianKiteInstance | null = null;
  private kitePhysics: KitePhysicsState;
  private rabiola: KiteRabiola | null = null;
  private physicalLine: KitePhysicalLine | null = null;
  private firstPersonRig: FirstPersonRig | null = null;
  private powerWireSpans: PowerWireSpan[] = [];
  private customReelExitOverride: { x: number; y: number; z: number } | null = null;
  private cabrestoGeo: THREE.BufferGeometry | null = null;
  private cabrestoPositions: Float32Array | null = null;
  private cabrestoMesh: THREE.Line | null = null;

  // Input state (separate held vs edge-triggered)
  private heldKeys = new Set<string>();
  private jumpQueued = false;
  private pointerLocked = false;
  private skipNextLockedMove = false;
  private isMiddleDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Kite desktop controls (LMB pressed = Puxão, LMB released = Desbique, RMB click = Girar/Parar, Q/X = Zoom 1x..3x, Wheel = line)
  private lmbDown = false;
  private rmbDown = false;
  private spinToggled = false;
  private cameraZoom: CameraZoomState = createInitialCameraZoomState();
  private reelInAccum = 0;
  private reelInHoldTimer = 0;
  private letOutAccum = 0;
  private kiteHintText: string | null = null;
  private kiteHintTimer = 0;

  // Mobile / virtual touch input
  private touchMoveX = 0; // -1..1
  private touchMoveY = 0; // -1..1 (positive = forward)
  private touchJumpQueued = false;
  private touchJumpHeld = false;
  private touchPullHeld = false;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTickMs = 0;
  private tourTime = 0;
  private hudTimer = 0;
  private lastHudKey = '';
  private skyDomeMat: THREE.ShaderMaterial | null = null;
  private skyDomeDispose: (() => void) | null = null;
  private outdoorEnvTex: THREE.Texture | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private sunDir = new THREE.Vector3();
  private readonly shadowOrthoRadius = 95;
  private disposeSceneAssets: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: ThreeEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.audio = new ProceduralAudio();
    this.player = createInitialPlayerState();
    if (typeof window !== 'undefined') {
      const atParam = new URLSearchParams(window.location.search).get('at');
      if (atParam === 'shopdoor') {
        this.player.x = -13.5;
        this.player.z = 68.0;
        this.player.yaw = Math.PI / 2;
        this.player.y = surfaceHeightAt(-13.5, 68.0);
      } else if (atParam === 'bikeshop') {
        this.player.x = 23.0;
        this.player.z = 59.5;
        this.player.yaw = Math.PI;
        this.player.y = surfaceHeightAt(23.0, 59.5);
      } else if (atParam === 'favela') {
        const fx = favelaRoadCenterX(-56.0);
        this.player.x = fx;
        this.player.z = -56.0;
        this.player.yaw = 0.04;
        this.player.pitch = 0.08;
        this.player.y = surfaceHeightAt(fx, -56.0);
      } else if (atParam === 'favelashop') {
        this.player.x = -10.5;
        this.player.z = -75.0;
        this.player.yaw = Math.PI / 2;
        this.player.y = surfaceHeightAt(-10.5, -75.0);
      } else if (atParam === 'laje') {
        this.player.x = -12.5;
        this.player.z = 51.0;
        this.player.yaw = 0;
        this.player.pitch = 0.14;
        this.player.y = surfaceHeightAt(-12.5, 51.0);
      } else if (atParam === 'mirante') {
        this.player.x = 2.0;
        this.player.z = -72.0;
        this.player.yaw = 0.02;
        this.player.pitch = 0.1;
        this.player.y = surfaceHeightAt(2.0, -72.0);
      } else if (atParam === 'alto') {
        this.player.x = 20.0;
        this.player.z = -158.0;
        this.player.yaw = 0.02;
        this.player.pitch = 0.1;
        this.player.y = surfaceHeightAt(20.0, -158.0);
      }
    }
    this.kitePhysics = createInitialKiteState(this.player);
    // Start stowed unless an equipped kite is present (player spawns on map without flying)
    if (!getEquippedKite(this.inventoryState)) {
      this.kitePhysics.mode = 'stowed';
    }

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Camera (vivid sunny blue sky + matching horizon fog so 1000m lines & distant Favela stay crisp)
    this.scene = new THREE.Scene();
    const horizonColor = SUN_SKY_CONSTANTS.horizonHex;
    this.scene.background = new THREE.Color(horizonColor);
    this.scene.fog = new THREE.FogExp2(horizonColor, SUN_SKY_CONSTANTS.fogDensity);
    this.scene.environmentIntensity = 0.62;

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 2600);
    this.camera.rotation.order = 'YXZ';

    // 3. Outdoor Sky + Sun + Earth Bounce PBR Environment Map
    const sunPhi = THREE.MathUtils.degToRad(90 - 44);
    const sunTheta = THREE.MathUtils.degToRad(138);
    this.sunDir.setFromSphericalCoords(1, sunPhi, sunTheta).normalize();
    this.outdoorEnvTex = createOutdoorEnvironmentTexture(this.renderer, this.sunDir);
    this.scene.environment = this.outdoorEnvTex;

    // 4. Sky & Lighting Rig
    const useComposer = !this.isSoftwareGl;
    this.setupSkyAndLights(!useComposer);

    // 5. Build Brazilian Neighborhood Scene
    this.buildWorldGeometry();

    // 6. GPU Post-Processing Pipeline (GTAO ambient occlusion + SMAA antialiasing + OutputPass tone mapping)
    if (useComposer) {
      const pr = Math.min(window.devicePixelRatio || 1, 2);
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(pr);
      composer.setSize(width, height);

      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      const gtaoPass = new GTAOPass(this.scene, this.camera, width, height);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.54;
      gtaoPass.updateGtaoMaterial({
        radius: 0.90,
        distanceExponent: 1.5,
        thickness: 1.35,
        scale: 1.0,
        samples: 12,
        distanceFallOff: 1.0,
      });
      gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 4,
        radiusExponent: 1,
        rings: 2,
        samples: 8,
      });
      composer.addPass(gtaoPass);
      this.gtaoPass = gtaoPass;

      const smaaPass = new SMAAPass();
      composer.addPass(smaaPass);
      this.smaaPass = smaaPass;

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      this.composer = composer;
    }

    // 7. Pre-warm shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 8. Listeners
    this.bindEvents();

    // 9. Immediate initial frame on GPU + async start loop + load persistent map from server
    this.lastTickMs = performance.now();
    this.syncCameraForPhase();
    if (!this.isSoftwareGl) {
      this.renderFrame();
    }
    this.scheduleNextTick();
    void this.loadSavedWorldFromServer();
  }

  private renderFrame(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private setupSkyAndLights(applyInlineOutput: boolean): void {
    // Sunny blue sky dome with dual-layer volumetric cumulus & cirrus clouds
    const skyDome = createSunnyBlueSkyDome(this.sunDir, applyInlineOutput);
    this.scene.add(skyDome.mesh);
    this.skyDomeMat = skyDome.material;
    this.skyDomeDispose = skyDome.dispose;

    // Warm Crisp Sun Key Light with player-following shadow frustum
    const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.52);
    sunLight.position.copy(this.sunDir).multiplyScalar(155);
    sunLight.castShadow = !this.isSoftwareGl;
    sunLight.shadow.mapSize.width = this.isSoftwareGl ? 1024 : 2048;
    sunLight.shadow.mapSize.height = this.isSoftwareGl ? 1024 : 2048;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 380;
    const d = this.shadowOrthoRadius;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.00045;
    sunLight.shadow.normalBias = 0.024;
    sunLight.shadow.radius = 2.2;
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);
    this.sunLight = sunLight;

    // Opposite sky-fill rim light so shadowed facades retain crisp architectural volume
    const skyFillLight = new THREE.DirectionalLight(0xa8d0ff, 0.44);
    skyFillLight.position.set(-this.sunDir.x * 80, 58, -this.sunDir.z * 80);
    this.scene.add(skyFillLight);

    // Rich Sky Blue / Earth Bounce Hemisphere Fill
    const hemi = new THREE.HemisphereLight(0x7cbcf5, 0x6f5a44, 0.88);
    this.scene.add(hemi);
  }

  private syncShadowFocus(fx: number, fy: number, fz: number): void {
    if (!this.sunLight || !this.sunLight.castShadow) return;
    const mapSize = this.sunLight.shadow.mapSize.width || 2048;
    const texelWorld = (this.shadowOrthoRadius * 2) / mapSize;
    const sx = Math.round(fx / texelWorld) * texelWorld;
    const sy = Math.round(fy / texelWorld) * texelWorld;
    const sz = Math.round(fz / texelWorld) * texelWorld;
    this.sunLight.target.position.set(sx, sy, sz);
    this.sunLight.position.set(
      sx + this.sunDir.x * 155,
      sy + this.sunDir.y * 155,
      sz + this.sunDir.z * 155,
    );
    this.sunLight.target.updateMatrixWorld();
  }

  private buildWorldGeometry(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAnisotropy = maxAniso;
    const textures = createProceduralTextures(maxAniso);
    const res = createSharedResources(textures);
    this.sharedRes = res;
    const castShadows = !this.isSoftwareGl;
    this.castShadows = castShadows;
    const disposables: Array<{ dispose: () => void }> = [];

    // 1. Giant Continuous Terrain Mesh (1450m x 1450m centered at z = -120, crisp Favela streets & Pedra Grande monolith)
    const terrainSegs = this.isSoftwareGl ? 176 : 304;
    const terrainGeo = new THREE.PlaneGeometry(1450, 1450, terrainSegs, terrainSegs);
    terrainGeo.rotateX(-Math.PI / 2);
    terrainGeo.translate(0, 0, -120);
    this.terrainGeo = terrainGeo;
    this.updateTerrainGeometryVerticesAndColors();

    textures.terrainDetailMap.repeat.set(120, 120);
    textures.terrainBumpMap.repeat.set(120, 120);

    const terrainMat = applyTerrainTriplanarRockDetail(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.terrainDetailMap,
        bumpMap: textures.terrainBumpMap,
        bumpScale: 0.08,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
      }),
      textures.rockMap,
      textures.rockNormal,
      textures.rockRoughness,
    );
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.terrainMesh = terrainMesh;
    this.scene.add(terrainMesh);
    disposables.push(terrainGeo, terrainMat);

    // 2. Fixed Structural Landmark Roads (Estrada da Subida + Avenida da Comunidade + Caminhos de Terra da Favela)
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphaltMap,
      normalMap: textures.asphaltNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      roughnessMap: textures.asphaltRoughness,
      metalness: 0.03,
    });
    const dirtRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dirtRoadMap,
      normalMap: textures.dirtRoadNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.96,
      roughnessMap: textures.dirtRoadRoughness,
      metalness: 0.0,
    });
    disposables.push(roadMat, dirtRibbonMat);

    const buildSlopedRoadRibbon = (
      zStart: number,
      zEnd: number,
      segs: number,
      halfWidth: number,
      centerFn: (z: number) => number,
      mat: THREE.Material,
      withCurbs = true,
    ) => {
      const verts: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const skirtVerts: number[] = [];
      const skirtIndices: number[] = [];
      const curbVerts: number[] = [];
      const curbIndices: number[] = [];

      let distAccum = 0;
      let prevCx = centerFn(zStart);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const z = zStart + (zEnd - zStart) * t;
        const cx = centerFn(z);
        const slope = centerFn(z + 0.4) - centerFn(z - 0.4);
        const invNorm = 1 / Math.hypot(1, slope);
        const perpX = invNorm;
        const perpZ = -slope * invNorm;

        const lx = cx - perpX * halfWidth;
        const lz = z - perpZ * halfWidth;
        const rx = cx + perpX * halfWidth;
        const rz = z + perpZ * halfWidth;

        const yC = terrainHeightAt(cx, z) + 0.055;
        const yL = Math.max(yC - 0.04, terrainHeightAt(lx, lz) + 0.055);
        const yR = Math.max(yC - 0.04, terrainHeightAt(rx, rz) + 0.055);

        if (i > 0) {
          distAccum += Math.hypot(cx - prevCx, (zEnd - zStart) / segs);
        }
        prevCx = cx;

        verts.push(lx, yL, lz, rx, yR, rz);
        uvs.push(0, distAccum * 0.14, 1, distAccum * 0.14);

        // Downward edge skirts (-0.55m) eliminate side gaps / floating edges on steep hillsides
        skirtVerts.push(
          lx, yL, lz,
          lx - perpX * 0.25, yL - 0.55, lz - perpZ * 0.25,
          rx, yR, rz,
          rx + perpX * 0.25, yR - 0.55, rz + perpZ * 0.25,
        );

        if (withCurbs) {
          const clx = cx - perpX * (halfWidth + 0.36);
          const clz = z - perpZ * (halfWidth + 0.36);
          const crx = cx + perpX * (halfWidth + 0.36);
          const crz = z + perpZ * (halfWidth + 0.36);
          curbVerts.push(
            clx, yL + 0.09, clz,
            lx, yL + 0.09, lz,
            rx, yR + 0.09, rz,
            crx, yR + 0.09, crz,
          );
        }

        if (i < segs) {
          const r0 = i * 2;
          const r1 = (i + 1) * 2;
          indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);

          const s0 = i * 4;
          const s1 = (i + 1) * 4;
          skirtIndices.push(s0, s1, s0 + 1, s0 + 1, s1, s1 + 1);
          skirtIndices.push(s0 + 2, s0 + 3, s1 + 2, s0 + 3, s1 + 3, s1 + 2);

          if (withCurbs) {
            const c0 = i * 4;
            const c1 = (i + 1) * 4;
            curbIndices.push(c0, c0 + 1, c1, c0 + 1, c1 + 1, c1);
            curbIndices.push(c0 + 2, c0 + 3, c1 + 2, c0 + 3, c1 + 3, c1 + 2);
          }
        }
      }

      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      rGeo.setIndex(indices);
      rGeo.computeVertexNormals();
      const rMesh = new THREE.Mesh(rGeo, mat);
      rMesh.receiveShadow = true;
      this.scene.add(rMesh);
      disposables.push(rGeo);

      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
      sGeo.setIndex(skirtIndices);
      sGeo.computeVertexNormals();
      const sMesh = new THREE.Mesh(sGeo, res.concreteMat);
      sMesh.receiveShadow = true;
      this.scene.add(sMesh);
      disposables.push(sGeo);

      if (withCurbs) {
        const cGeo = new THREE.BufferGeometry();
        cGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
        cGeo.setIndex(curbIndices);
        cGeo.computeVertexNormals();
        const cMesh = new THREE.Mesh(cGeo, res.concreteMat);
        cMesh.receiveShadow = true;
        this.scene.add(cMesh);
        disposables.push(cGeo);
      }
    };

    // Avenida da Comunidade climbing straight from Largo da Entrada (z = 54) up to Alto do Morro (z = -212)
    buildSlopedRoadRibbon(54.0, -212.0, 88, 4.1, favelaRoadCenterX, roadMat, true);
    // Flanking Favela hillside dirt/concrete streets (Encosta Oeste, Encosta Leste, Caminho da Pedra)
    buildSlopedRoadRibbon(48.0, -208.0, 64, 2.6, favelaWestDirtTrailX, dirtRibbonMat, false);
    buildSlopedRoadRibbon(48.0, -208.0, 64, 2.6, favelaEastDirtTrailX, dirtRibbonMat, false);
    buildSlopedRoadRibbon(68.0, -214.0, 64, 2.7, westDirtTrailCenterX, dirtRibbonMat, false);

    // Cross-hillside Favela contour becos connecting West Street <-> Avenida <-> East Street
    for (const contourZ of [-24, -124, -194]) {
      const segs = 32;
      const xStart = -64;
      const xEnd = 66;
      const verts: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const cx = xStart + (xEnd - xStart) * t;
        const y = terrainHeightAt(cx, contourZ) + 0.055;
        verts.push(cx, y, contourZ - 1.85, cx, y, contourZ + 1.85);
        uvs.push(0, t * 7, 1, t * 7);
        if (i < segs) {
          const r0 = i * 2;
          const r1 = (i + 1) * 2;
          idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        }
      }
      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      cGeo.setIndex(idx);
      cGeo.computeVertexNormals();
      const cMesh = new THREE.Mesh(cGeo, dirtRibbonMat);
      cMesh.receiveShadow = true;
      this.scene.add(cMesh);
      disposables.push(cGeo);
    }

    // Largo da Entrada Community Plaza Surface (exact y = 2.0m pad)
    const largoGeo = new THREE.BoxGeometry(60.0, 0.16, 44.0);
    const largoMesh = new THREE.Mesh(largoGeo, res.concreteMat);
    largoMesh.position.set(1.0, 1.94, 72.0);
    largoMesh.receiveShadow = true;
    this.scene.add(largoMesh);
    disposables.push(largoGeo);

    // Praça do Mirante Terrace (exact y = 20.0m mid-hill terrace)
    const favPlazaW = FAVELA_PLAZA_BOUNDS.maxX - FAVELA_PLAZA_BOUNDS.minX + 12.0;
    const favPlazaD = FAVELA_PLAZA_BOUNDS.maxZ - FAVELA_PLAZA_BOUNDS.minZ;
    const favPlazaGeo = new THREE.BoxGeometry(favPlazaW, 0.24, favPlazaD);
    const favPlazaMesh = new THREE.Mesh(favPlazaGeo, res.concreteMat);
    favPlazaMesh.position.set(
      (FAVELA_PLAZA_BOUNDS.minX + FAVELA_PLAZA_BOUNDS.maxX) / 2 - 5.0,
      19.9,
      (FAVELA_PLAZA_BOUNDS.minZ + FAVELA_PLAZA_BOUNDS.maxZ) / 2,
    );
    favPlazaMesh.receiveShadow = true;
    this.scene.add(favPlazaMesh);
    disposables.push(favPlazaGeo);

    // Zebra Crosswalk at Largo da Entrada exit onto Avenida da Comunidade
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 });
    const stripeGeo = new THREE.PlaneGeometry(0.62, 2.6);
    stripeGeo.rotateX(-Math.PI / 2);
    for (let s = 0; s < 5; s++) {
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(-0.3 + s * 1.15, 2.05, 51.2);
      this.scene.add(stripe);
    }
    disposables.push(stripeGeo, stripeMat);

    // Campinho do Alto Dirt Soccer Field (y = 48.0m — goals come from editable doc.props!)
    const campW = CAMPINHO_BOUNDS.maxX - CAMPINHO_BOUNDS.minX;
    const campD = CAMPINHO_BOUNDS.maxZ - CAMPINHO_BOUNDS.minZ;
    const campGeo = new THREE.PlaneGeometry(campW, campD);
    campGeo.rotateX(-Math.PI / 2);
    const campMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dirtPitchMap,
      normalMap: textures.dirtPitchNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.96,
      metalness: 0.0,
    });
    const campMesh = new THREE.Mesh(campGeo, campMat);
    campMesh.position.set(
      (CAMPINHO_BOUNDS.minX + CAMPINHO_BOUNDS.maxX) / 2,
      48.03,
      (CAMPINHO_BOUNDS.minZ + CAMPINHO_BOUNDS.maxZ) / 2,
    );
    campMesh.receiveShadow = true;
    this.scene.add(campMesh);
    disposables.push(campGeo, campMat);

    // 8. Fixed Shops (Bairro Kite Shop, Favela Kite Shop, Bike Shop)
    const bairroShop = buildKiteShopBuilding(res, castShadows);
    this.scene.add(bairroShop.group);
    this.vendorHeadRefs.push(...bairroShop.vendorHeads);
    disposables.push(bairroShop);

    const favelaShop = buildFavelaKiteShopBuilding(res, castShadows);
    this.scene.add(favelaShop.group);
    this.vendorHeadRefs.push(...favelaShop.vendorHeads);
    disposables.push(favelaShop);

    const bikeShopGroup = buildBikeShopBuilding(castShadows, res);
    this.scene.add(bikeShopGroup);

    // 9. Editable Open-World Layer (Roads, Dirt Roads, Sidewalks, Houses, Walls, Props, Poles, Wires, Trees)
    this.editableWorldGroup = new THREE.Group();
    this.scene.add(this.editableWorldGroup);
    this.rebuildEditableWorldLayers();

    // 10. Editor 3D Preview & Selection Gizmos (only visible when phase === 'editor')
    const selectGeo = new THREE.BoxGeometry(1, 1, 1);
    const selectMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    this.editorSelectMesh = new THREE.Mesh(selectGeo, selectMat);
    this.editorSelectMesh.visible = false;
    this.scene.add(this.editorSelectMesh);
    disposables.push(selectGeo, selectMat);

    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.editorBrushRing = new THREE.Mesh(ringGeo, ringMat);
    this.editorBrushRing.visible = false;
    this.scene.add(this.editorBrushRing);
    disposables.push(ringGeo, ringMat);

    const poleRingGeo = new THREE.RingGeometry(0.9, 1.35, 24);
    poleRingGeo.rotateX(-Math.PI / 2);
    const poleRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.editorWireRing = new THREE.Mesh(poleRingGeo, poleRingMat);
    this.editorWireRing.visible = false;
    this.scene.add(this.editorWireRing);
    disposables.push(poleRingGeo, poleRingMat);

    this.editorPreviewGroup = new THREE.Group();
    this.editorPreviewGroup.visible = false;
    this.scene.add(this.editorPreviewGroup);

    // 10b. Organic Tropical Forest Skirt Below Pedra Grande + Atlantic Forest Flanks + Granite Cliff Boulders
    const terrainNormalY = (tx: number, tz: number): number => {
      const dx = (terrainHeightAt(tx + 2, tz) - terrainHeightAt(tx - 2, tz)) / 4;
      const dz = (terrainHeightAt(tx, tz + 2) - terrainHeightAt(tx, tz - 2)) / 4;
      return 1 / Math.hypot(dx, 1, dz);
    };

    const hillTreePoints: Array<{ x: number; z: number; scale: number; hue: number }> = [];
    const hillTreeTarget = this.isSoftwareGl ? 220 : 420;
    const hillBaseSplit = Math.round(hillTreeTarget * 0.62);
    for (let i = 0; i < hillTreeTarget * 2 && hillTreePoints.length < hillTreeTarget; i++) {
      let hx: number;
      let hz: number;
      let sc = 2.0 + ((i * 37) % 10) * 0.14;
      if (i < hillBaseSplit * 1.6) {
        const jitterX = Math.sin(i * 1.73) * 14;
        hx = (((i * 73) % 440) - 220) + jitterX;
        hz = -182 - ((i * 29) % 38) - Math.cos(hx * 0.04) * 5;
        sc = 2.1 + ((i * 17) % 8) * 0.18;
      } else {
        const side = i % 2 === 0 ? -1 : 1;
        hx = side * (98 + ((i * 41) % 175));
        hz = 86 - ((i * 31) % 290);
        sc = 1.95 + ((i * 19) % 7) * 0.16;
      }
      const ny = terrainNormalY(hx, hz);
      const hy = terrainHeightAt(hx, hz);
      if (ny < 0.66 || hy > 74) continue;
      hillTreePoints.push({
        x: hx,
        z: hz,
        scale: sc,
        hue: 0.27 + ((i % 7) - 3) * 0.01,
      });
    }

    if (hillTreePoints.length > 0) {
      const hillCanopyGeo = createLeafClusterGeo(1.85);
      const hillCanopyMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.foliageMap,
        normalMap: textures.foliageNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.22,
      });
      const hillTrees = new THREE.InstancedMesh(hillCanopyGeo, hillCanopyMat, hillTreePoints.length);
      const dummy = new THREE.Object3D();
      const treeColor = new THREE.Color();
      for (let i = 0; i < hillTreePoints.length; i++) {
        const pt = hillTreePoints[i];
        const hy = terrainHeightAt(pt.x, pt.z) + pt.scale * 0.32;
        dummy.position.set(pt.x, hy, pt.z);
        dummy.scale.set(
          pt.scale * (1.16 + ((i * 13) % 5) * 0.05),
          pt.scale * (0.86 + ((i * 7) % 5) * 0.04),
          pt.scale * (1.14 + ((i * 11) % 5) * 0.05),
        );
        dummy.rotation.set(
          Math.sin(i * 1.9) * 0.12,
          i * 1.17,
          Math.cos(i * 2.3) * 0.12,
        );
        dummy.updateMatrix();
        hillTrees.setMatrixAt(i, dummy.matrix);
        treeColor.setHSL(pt.hue, 0.38 + (i % 3) * 0.05, 0.15 + (i % 5) * 0.02);
        hillTrees.setColorAt(i, treeColor);
      }
      hillTrees.computeBoundingSphere();
      this.scene.add(hillTrees);
      disposables.push(hillCanopyGeo, hillCanopyMat);
    }

    // Granite cliff boulders grounded firmly along Pedra Grande rocky base talus & ledges
    const cliffRockGeo = createSculptedRockGeo(1.85, 37);
    const cliffRockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rockMap,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.92,
      roughnessMap: textures.rockRoughness,
      metalness: 0.02,
    });
    const cliffRockPlacements: Array<{ x: number; y: number; z: number; s: number; idx: number }> = [];
    const cliffRockTarget = this.isSoftwareGl ? 48 : 96;
    for (let i = 0; i < cliffRockTarget * 3 && cliffRockPlacements.length < cliffRockTarget; i++) {
      const rx = ((i * 89) % 360) - 180 + Math.sin(i * 2.1) * 9;
      const rz = -194 - ((i * 37) % 32);
      const ny = terrainNormalY(rx, rz);
      const ry = terrainHeightAt(rx, rz);
      if (ny < 0.56 || ry > 74) continue;
      const rs = 0.85 + ((i * 17) % 7) * 0.2;
      cliffRockPlacements.push({ x: rx, y: ry - rs * 0.56, z: rz, s: rs, idx: i });
    }
    if (cliffRockPlacements.length > 0) {
      const cliffRocks = new THREE.InstancedMesh(cliffRockGeo, cliffRockMat, cliffRockPlacements.length);
      const rockDummy = new THREE.Object3D();
      const rockTint = new THREE.Color();
      for (let i = 0; i < cliffRockPlacements.length; i++) {
        const rp = cliffRockPlacements[i];
        rockDummy.position.set(rp.x, rp.y, rp.z);
        rockDummy.rotation.set((rp.idx * 0.7) % 0.8, (rp.idx * 1.9) % 6.28, (rp.idx * 0.5) % 0.7);
        rockDummy.scale.set(rp.s * 1.45, rp.s * 0.78, rp.s * 1.25);
        rockDummy.updateMatrix();
        cliffRocks.setMatrixAt(i, rockDummy.matrix);
        rockTint.setHSL(0.08 + (i % 4) * 0.01, 0.08 + (i % 3) * 0.025, 0.38 + (i % 6) * 0.045);
        cliffRocks.setColorAt(i, rockTint);
      }
      cliffRocks.computeBoundingSphere();
      this.scene.add(cliffRocks);
      disposables.push(cliffRockGeo, cliffRockMat);
    } else {
      cliffRockGeo.dispose();
      cliffRockMat.dispose();
    }

    // 11. Subtle Floating Afternoon Dust / Breeze Particles
    const moteCount = 120;
    const positions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 240;
      positions[i * 3 + 1] = 2.0 + Math.random() * 28;
      positions[i * 3 + 2] = -320 + Math.random() * 440;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xfff5d6,
      size: 0.16,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.dustPositions = positions;
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);
    disposables.push(dustGeo, dustMat);

    const equippedAtInit = getEquippedKite(this.inventoryState);
    this.kiteCustomization = equippedAtInit
      ? cloneCustomization(equippedAtInit.customization)
      : createDefaultCustomization();

    // 12. Brazilian 3D Pipa (scale 2.2) + Long Rabiola + 37-node Physical Line (supports 1000m) + Cabresto
    this.kite = buildBrazilianKite({
      scale: 2.2,
      maxAnisotropy: maxAniso,
      castShadow: castShadows,
      customization: this.kiteCustomization,
    });
    this.scene.add(this.kite.group);

    this.rabiola = new KiteRabiola(
      equippedAtInit && kiteHasRabiola(equippedAtInit.modelId)
        ? { totalLengthMeters: getEffectiveRabiolaMeters(equippedAtInit) }
        : undefined,
    );
    this.scene.add(this.rabiola.group);

    this.firstPersonRig = new FirstPersonRig(maxAniso);
    this.firstPersonRig.rootGroup.visible = this.phase === 'playing';
    this.scene.add(this.firstPersonRig.rootGroup);

    this.physicalLine = new KitePhysicalLine(37);
    this.scene.add(this.physicalLine.lineMesh);

    this.cabrestoPositions = new Float32Array(3 * 3);
    this.cabrestoGeo = new THREE.BufferGeometry();
    this.cabrestoGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.cabrestoPositions, 3),
    );
    const cabrestoMat = createDelicateThreadMaterial({
      color: 0xe8eff7,
      nearAlpha: 0.21,
      farAlpha: 0.15,
      attenRate: 0.06,
    });
    this.cabrestoMesh = new THREE.Line(this.cabrestoGeo, cabrestoMat);
    this.cabrestoMesh.frustumCulled = false;
    this.scene.add(this.cabrestoMesh);

    this.syncKiteVisuals(0.016, true);

    this.disposeSceneAssets = () => {
      disposables.forEach((d) => d.dispose());
      this.editableDisposables.forEach((d) => d.dispose());
      this.editableDisposables = [];
      this.editorPreviewDisposables.forEach((d) => d.dispose());
      this.editorPreviewDisposables = [];
      this.manualBotActors = [];
      this.manualXepeiroActors = [];
      this.disposeLiveNpcManagers();
      this.skyDomeDispose?.();
      this.outdoorEnvTex?.dispose();
      this.kite?.dispose();
      this.rabiola?.dispose();
      this.firstPersonRig?.dispose();
      this.physicalLine?.dispose();
      this.cabrestoGeo?.dispose();
      cabrestoMat.dispose();
      res.dispose();
      textures.dispose();
    };
  }

  private updateTerrainGeometryVerticesAndColors(): void {
    const terrainGeo = this.terrainGeo;
    if (!terrainGeo) return;
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      posAttr.setY(i, terrainHeightAt(x, z));
    }
    posAttr.needsUpdate = true;
    terrainGeo.computeVertexNormals();

    const normAttr = terrainGeo.attributes.normal;
    let colorAttr = terrainGeo.getAttribute('color') as THREE.BufferAttribute | undefined;
    const colorArr = colorAttr ? (colorAttr.array as Float32Array) : new Float32Array(posAttr.count * 3);

    const cPlazaEarth = new THREE.Color('#6a655c');
    const cForestLush = new THREE.Color('#24431e');
    const cForestBright = new THREE.Color('#325424');
    const cFavEarth = new THREE.Color('#6c5b4b');
    const cFavConcrete = new THREE.Color('#5a5752');
    const cRockLight = new THREE.Color('#8a7f71');
    const cRockDark = new THREE.Color('#2e2c2a');
    const cRockWarm = new THREE.Color('#746150');
    const cWork = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const ny = normAttr.getY(i);
      const patch = 0.5 + 0.5 * Math.sin(x * 0.045 + z * 0.038);

      if (z < -226 || y > 72 || (z < -180 && ny < 0.72) || (y > 22 && ny < 0.72)) {
        // Pedra Grande towering granite monolith with bold dark vertical rain streaks & mossy ledges (Photo 5)
        const streakWave = Math.sin(x * 0.14 + Math.sin(z * 0.04) * 1.5);
        const fineStreak = Math.cos(x * 0.37 + Math.sin(z * 0.07) * 0.9);
        const streakMask = THREE.MathUtils.clamp(0.42 + streakWave * 0.38 + fineStreak * 0.22, 0, 1);
        const strata = THREE.MathUtils.clamp(0.5 + Math.sin(y * 0.08 + x * 0.03) * 0.35, 0, 1);
        cWork.copy(cRockLight).lerp(cRockWarm, strata * 0.52).lerp(cRockDark, streakMask * 0.78);
        if (ny > 0.78) {
          const mossT = THREE.MathUtils.clamp((ny - 0.78) * 4.2, 0, 1);
          cWork.lerp(cForestLush, mossT * 0.78);
        }
      } else if (z < -194 || Math.abs(x) > 84) {
        cWork.copy(cForestLush).lerp(cForestBright, patch * 0.52);
      } else if (z < 52) {
        const slopeMix = Math.min(1, Math.max(0, 1 - ny * 0.6 + patch * 0.45));
        cWork.copy(cFavConcrete).lerp(cFavEarth, slopeMix * 0.62).lerp(cForestLush, patch * 0.22);
      } else {
        cWork.copy(cPlazaEarth).lerp(cFavEarth, patch * 0.28);
      }
      colorArr[i * 3] = cWork.r;
      colorArr[i * 3 + 1] = cWork.g;
      colorArr[i * 3 + 2] = cWork.b;
    }

    if (!colorAttr) {
      colorAttr = new THREE.BufferAttribute(colorArr, 3);
      terrainGeo.setAttribute('color', colorAttr);
    } else {
      colorAttr.needsUpdate = true;
    }
    terrainGeo.computeBoundingBox();
    terrainGeo.computeBoundingSphere();
  }

  private rebuildEditableWorldLayers(): void {
    const group = this.editableWorldGroup;
    const res = this.sharedRes;
    if (!group || !res) return;

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    this.editableDisposables.forEach((d) => d.dispose());
    this.editableDisposables = [];
    this.manualBotActors = [];
    this.manualXepeiroActors = [];

    const doc = this.worldData.mapDoc;

    // 1. Editable Asphalt Roads, Dirt Roads, Alleys, and Sidewalks
    const roadLayer = buildRoadSegmentsLayer(
      doc.asphaltRoads,
      doc.dirtRoads,
      doc.sidewalks,
      res,
    );
    group.add(roadLayer.group);
    this.editableDisposables.push(roadLayer);

    // 2. Instanced Houses (Bairro + Favela)
    const housesLayer = buildInstancedNeighborhoodHouses(
      doc.houses,
      res,
      this.castShadows,
    );
    group.add(housesLayer.group);
    this.editableDisposables.push(housesLayer);

    // 3. Instanced Yard & Perimeter Walls (Muros & Portões)
    const wallsLayer = buildInstancedWalls(doc.walls, res, this.castShadows);
    group.add(wallsLayer.group);
    this.editableDisposables.push(wallsLayer);

    // 4. Instanced Tropical Trees (Mangueira, Ipê, Coqueiro)
    const treesLayer = buildInstancedTrees(doc.trees, res, this.castShadows);
    group.add(treesLayer.group);
    this.editableDisposables.push(treesLayer);

    // 5. Instanced Utility Poles & Power Wire Spans
    const polesLayer = buildInstancedUtilityPoles(doc.poles, res, this.castShadows);
    group.add(polesLayer.group);
    this.editableDisposables.push(polesLayer);

    const poleMap = new Map<string, THREE.Vector3>();
    for (const p of doc.poles) {
      poleMap.set(
        p.id,
        new THREE.Vector3(p.x, p.baseY ?? surfaceHeightAt(p.x, p.z), p.z),
      );
    }

    const wireMat = new THREE.LineBasicMaterial({ color: 0x262b33 });
    this.editableDisposables.push(wireMat);
    this.powerWireSpans = [];
    const wireSegVerts: number[] = [];

    for (const link of doc.wireLinks) {
      const posA = poleMap.get(link.fromPoleId);
      const posB = poleMap.get(link.toPoleId);
      if (!posA || !posB) continue;
      if (posA.distanceTo(posB) > 75) continue;

      [-0.55, 0.55].forEach((offset) => {
        const start = new THREE.Vector3(
          posA.x + offset * 0.35,
          posA.y + 8.15,
          posA.z + offset * 0.35,
        );
        const end = new THREE.Vector3(
          posB.x + offset * 0.35,
          posB.y + 8.15,
          posB.z + offset * 0.35,
        );
        const mid = start.clone().lerp(end, 0.5);
        mid.y -= 0.56 + Math.abs(offset) * 0.12;
        this.powerWireSpans.push({
          ax: start.x,
          ay: start.y,
          az: start.z,
          mx: mid.x,
          my: mid.y,
          mz: mid.z,
          bx: end.x,
          by: end.y,
          bz: end.z,
        });
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const pts = curve.getPoints(10);
        for (let k = 0; k < pts.length - 1; k++) {
          wireSegVerts.push(
            pts[k].x,
            pts[k].y,
            pts[k].z,
            pts[k + 1].x,
            pts[k + 1].y,
            pts[k + 1].z,
          );
        }
      });
    }

    if (wireSegVerts.length > 0) {
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(wireSegVerts, 3),
      );
      const wireLines = new THREE.LineSegments(wireGeo, wireMat);
      group.add(wireLines);
      this.editableDisposables.push(wireGeo);
    }

    const wireDecorLayer = buildWireKiteDecorationsLayer(
      this.powerWireSpans,
      doc.poles,
      { maxAnisotropy: this.maxAnisotropy, castShadows: this.castShadows },
    );
    group.add(wireDecorLayer.group);
    this.editableDisposables.push(wireDecorLayer);

    // 6. World Props (Benches, Soccer Goals, Extra Fields, Bus Stops, Water Towers, Rocks, Crates, Bins)
    const propsLayer = buildWorldProps(doc.props, res, this.castShadows);
    group.add(propsLayer.group);
    this.editableDisposables.push(propsLayer);

    // 7. Leaning Wooden Construction Ladders for climbing up to walkable lajes
    const laddersLayer = buildWoodenLadders(WOODEN_LADDERS, res, this.castShadows);
    group.add(laddersLayer.group);
    this.editableDisposables.push(laddersLayer);

    // 8 & 9. Static editor actors when in F10 Editor; live autonomous kite-flying & chasing NPCs during gameplay/title
    if (this.phase === 'editor') {
      for (const botSpec of doc.bots ?? []) {
        const actor = buildManualBotActor(botSpec, { castShadow: this.castShadows });
        actor.group.position.set(
          botSpec.x,
          botSpec.baseY ?? surfaceHeightAt(botSpec.x, botSpec.z),
          botSpec.z,
        );
        actor.group.rotation.y = botSpec.rotationY;
        group.add(actor.group);
        this.manualBotActors.push(actor);
        this.editableDisposables.push(actor);
      }

      for (const xpSpec of doc.xepeiros ?? []) {
        const actor = buildManualXepeiroActor(xpSpec, { castShadow: this.castShadows });
        actor.group.position.set(
          xpSpec.x,
          xpSpec.baseY ?? surfaceHeightAt(xpSpec.x, xpSpec.z),
          xpSpec.z,
        );
        actor.group.rotation.y = xpSpec.rotationY;
        group.add(actor.group);
        this.manualXepeiroActors.push(actor);
        this.editableDisposables.push(actor);
      }
      this.disposeLiveNpcManagers();
    } else {
      this.syncLiveNpcManagers(false);
    }
  }

  private computeNpcPlacementSignature(doc: WorldMapDocument): string {
    const bots = (doc.bots ?? []).map(
      (b) =>
        `${b.id}:${b.x.toFixed(2)},${(b.baseY ?? 0).toFixed(2)},${b.z.toFixed(2)},${b.rotationY.toFixed(2)},${b.modelId},${b.targetLineLength ?? ''},${b.carretilhaVariantId ?? ''},${b.randomModel ?? ''},${b.randomCustomization ?? ''},${b.randomRods ?? ''},${b.randomPattern ?? ''},${b.randomColors ?? ''},${b.randomRabiola ?? ''},${b.fixedPatternId ?? ''},${b.fixedPaletteId ?? ''},${b.fixedRodFinish ?? ''},${b.fixedRabiolaMeters ?? ''},${b.customization?.silkBaseColor ?? ''}`,
    );
    const xps = (doc.xepeiros ?? []).map(
      (x) =>
        `${x.id}:${x.x.toFixed(2)},${(x.baseY ?? 0).toFixed(2)},${x.z.toFixed(2)},${x.rotationY.toFixed(2)},${x.transport},${x.role ?? ''},${x.modelId ?? ''},${x.targetLineLength ?? ''}`,
    );
    return `${bots.join(';')}||${xps.join(';')}`;
  }

  private disposeLiveNpcManagers(): void {
    this.botManager?.dispose();
    this.botManager = null;
    this.hunterManager?.dispose();
    this.hunterManager = null;
    this.npcPlacementSig = '';
    this.latestPlayerLinePin = null;
    this.latestPlayerRabiolaPin = null;
    this.latestCruzoResult = null;
    this.latestRabiolaSnagResult = null;
    this.nearbyCutKiteName = null;
    this.nearbyGrabbableLineKiteName = null;
  }

  private syncLiveNpcManagers(forceRebuild = false): void {
    if (this.phase === 'editor') {
      this.disposeLiveNpcManagers();
      return;
    }
    const doc = this.worldData.mapDoc;
    const nextSig = this.computeNpcPlacementSignature(doc);
    if (
      !forceRebuild &&
      this.botManager &&
      this.hunterManager &&
      nextSig === this.npcPlacementSig
    ) {
      return;
    }
    this.disposeLiveNpcManagers();
    this.npcPlacementSig = nextSig;
    this.botManager = new KiteBotWorldManager(
      this.scene,
      this.maxAnisotropy,
      this.castShadows,
      { manualPlacements: doc.bots ?? [] },
    );
    this.hunterManager = new KiteHunterWorldManager(
      this.scene,
      this.castShadows,
      {
        manualPlacements: doc.xepeiros ?? [],
        maxAnisotropy: this.maxAnisotropy,
      },
    );
  }

  private async loadSavedWorldFromServer(): Promise<void> {
    try {
      const resp = await fetch('/api/map');
      if (this.disposed) return;
      if (resp.ok) {
        const data = (await resp.json()) as {
          map?: unknown;
          source?: string;
        };
        const validated = data.map ? validateWorldMapDocument(data.map) : null;
        if (validated) {
          saveWorldMapLocalCache(validated);
          this.applyWorldMapDocument(validated, true);
          return;
        }
      }
    } catch {
      // Offline / network fallback to local cache below
    }
    if (this.disposed) return;
    const cached = loadWorldMapLocalCache();
    if (cached) {
      this.applyWorldMapDocument(cached, true);
    }
  }

  public setAdminAuthorized(authorized: boolean): void {
    this.adminAuthorized = authorized;
  }

  public getWorldMapDocument(): WorldMapDocument {
    return cloneWorldMapDocument(this.worldData.mapDoc);
  }

  public applyWorldMapDocument(
    nextDoc: WorldMapDocument,
    rebuildTerrain = true,
  ): void {
    const cloned = cloneWorldMapDocument(nextDoc);
    setActiveWorldMap(cloned);
    const { boxColliders, cylinderColliders } = buildCollidersFromWorldMap(cloned);
    this.worldData = {
      mapDoc: cloned,
      houses: cloned.houses,
      trees: cloned.trees,
      poles: cloned.poles,
      wireLinks: cloned.wireLinks.map((w) => [w.fromPoleId, w.toPoleId]),
      boxColliders,
      cylinderColliders,
    };
    this.colliderGrid = buildColliderSpatialGrid(boxColliders, cylinderColliders, 14);
    this.colliderQuery = createColliderQuery(this.colliderGrid);
    if (rebuildTerrain) {
      this.updateTerrainGeometryVerticesAndColors();
    }
    this.rebuildEditableWorldLayers();
    this.updateEditorGizmos();
    this.pushHudSnapshot(true);
  }

  public setEditorCursorConfig(cfg: EditorCursorConfig): void {
    this.editorCursor = { ...cfg };
    if (this.phase === 'editor' && this.editorLastHit === null) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.editorLastHit = this.raycastEditorGround(
          rect.left + rect.width * 0.5,
          rect.top + rect.height * 0.56,
        );
      }
    }
    this.refreshEditorPreviewVisual();
    this.updateEditorGizmos();
    if (this.phase === 'editor') {
      this.renderFrame();
    }
  }

  public teleportEditorTo(target: 'bairro' | 'favela' | 'player' | 'serra'): void {
    if (target === 'bairro') {
      this.editorCam = { x: 2, y: 26, z: 98, yaw: 0.03, pitch: -0.32 };
    } else if (target === 'favela') {
      this.editorCam = { x: 2, y: 54, z: -30, yaw: 0.04, pitch: -0.36 };
    } else if (target === 'serra') {
      this.editorCam = { x: 0, y: 120, z: -135, yaw: 0.02, pitch: -0.45 };
    } else {
      this.editorCam = {
        x: this.player.x,
        y: this.player.y + 18,
        z: this.player.z + 22,
        yaw: this.player.yaw,
        pitch: -0.46,
      };
    }
    this.syncCameraForPhase();
    this.camera.updateMatrixWorld(true);
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.editorLastHit = this.raycastEditorGround(
        rect.left + rect.width * 0.5,
        rect.top + rect.height * 0.56,
      );
      this.updateEditorGizmos();
    }
    if (this.isSoftwareGl) {
      this.renderFrame();
    }
  }

  private raycastEditorGround(clientX: number, clientY: number): { x: number; y: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.camera.updateMatrixWorld(true);
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    if (this.terrainMesh) {
      this.terrainMesh.updateMatrixWorld(true);
      const hits = this.raycaster.intersectObject(this.terrainMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const cx = Math.max(-620, Math.min(620, pt.x));
        const cz = Math.max(-620, Math.min(620, pt.z));
        return {
          x: cx,
          y: Math.max(pt.y, surfaceHeightAt(cx, cz)),
          z: cz,
        };
      }
    }
    return null;
  }

  private refreshEditorPreviewVisual(): void {
    const grp = this.editorPreviewGroup;
    const res = this.sharedRes;
    if (!grp || !res) return;

    while (grp.children.length > 0) {
      const ch = grp.children.pop()!;
      grp.remove(ch);
    }
    this.editorPreviewDisposables.forEach((d) => d.dispose());
    this.editorPreviewDisposables = [];

    if (
      this.phase !== 'editor' ||
      !this.editorCursor.active ||
      this.editorCursor.kind === 'select' ||
      this.editorCursor.kind === 'wire' ||
      this.editorCursor.kind === 'terrain'
    ) {
      grp.visible = false;
      return;
    }

    const kind = this.editorCursor.kind;
    const preset = this.editorCursor.presetKey;

    if (kind === 'bot') {
      const spec = createBotFromPreset(preset, 0, 0, 0, 0);
      const actor = buildManualBotActor(spec, { isPreview: true });
      grp.add(actor.group);
      this.editorPreviewDisposables.push(actor);
      return;
    }

    if (kind === 'xepeiro') {
      const spec = createXepeiroFromPreset(preset, 0, 0, 0, 0);
      const actor = buildManualXepeiroActor(spec, { isPreview: true });
      grp.add(actor.group);
      this.editorPreviewDisposables.push(actor);
      return;
    }

    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      wireframe: false,
      depthWrite: false,
    });
    const wireOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      wireframe: true,
    });
    this.editorPreviewDisposables.push(previewMat, wireOverlayMat);

    let w = 4;
    let h = 3;
    let d = 4;
    let yOffset = 1.5;

    if (kind === 'house') {
      const spec = createHouseFromPreset(preset, 0, 0, 0, 0);
      w = spec.width;
      d = spec.depth;
      h = spec.height * spec.stories;
      yOffset = h * 0.5;
    } else if (kind === 'tree') {
      const spec = createTreeFromPreset(preset, 0, 0, 0, 0);
      w = spec.kind === 'palm' ? 2.4 : 3.2;
      d = w;
      h = spec.kind === 'palm' ? 6.5 : 4.8;
      yOffset = h * 0.5;
    } else if (kind === 'pole') {
      createPoleFromPreset(preset, 0, 0, 0, 0);
      w = 1.4;
      d = 1.4;
      h = 8.4;
      yOffset = 4.2;
    } else if (kind === 'asphalt' || kind === 'dirt' || kind === 'sidewalk') {
      const { spec } = createRoadFromPreset(preset, 0, 0, 0, 0);
      w = spec.width;
      d = spec.length;
      h = 0.25;
      yOffset = 0.14;
    } else if (kind === 'wall') {
      const spec = createWallFromPreset(preset, 0, 0, 0, 0);
      w = spec.length;
      d = spec.thickness + 0.2;
      h = spec.height;
      yOffset = h * 0.5;
    } else if (kind === 'prop') {
      const spec = createPropFromPreset(preset, 0, 0, 0, 0);
      w = spec.width ?? (spec.kind === 'soccer_goal' ? 5.2 : spec.kind === 'water_tower' ? 3.2 : 3.0);
      d = spec.length ?? (spec.kind === 'soccer_goal' ? 1.8 : 2.2);
      h = spec.kind === 'water_tower' ? 9.5 : spec.kind === 'soccer_field' ? 0.25 : 2.2;
      yOffset = h * 0.5;
    }

    const box = new THREE.Mesh(res.unitBoxGeo, previewMat);
    box.scale.set(w, h, d);
    box.position.y = yOffset;
    grp.add(box);

    const frame = new THREE.Mesh(res.unitBoxGeo, wireOverlayMat);
    frame.scale.set(w + 0.08, h + 0.08, d + 0.08);
    frame.position.y = yOffset;
    grp.add(frame);
  }

  private updateEditorGizmos(): void {
    const inEd = this.phase === 'editor';
    if (this.editorPreviewGroup) {
      const showPreview =
        inEd &&
        this.editorCursor.active &&
        this.editorLastHit !== null &&
        this.editorCursor.kind !== 'select' &&
        this.editorCursor.kind !== 'wire' &&
        this.editorCursor.kind !== 'terrain';
      this.editorPreviewGroup.visible = showPreview;
      if (showPreview && this.editorLastHit) {
        const previewY = Math.max(
          this.editorLastHit.y,
          surfaceHeightAt(this.editorLastHit.x, this.editorLastHit.z),
        );
        this.editorPreviewGroup.position.set(
          this.editorLastHit.x,
          previewY,
          this.editorLastHit.z,
        );
        this.editorPreviewGroup.rotation.y = this.editorCursor.rotationY;
      }
    }

    if (this.editorBrushRing) {
      const showBrush =
        inEd &&
        this.editorCursor.active &&
        this.editorLastHit !== null &&
        this.editorCursor.kind === 'terrain';
      this.editorBrushRing.visible = showBrush;
      if (showBrush && this.editorLastHit) {
        const r = Math.max(2, this.editorCursor.brushRadius);
        this.editorBrushRing.position.set(
          this.editorLastHit.x,
          this.editorLastHit.y + 0.35,
          this.editorLastHit.z,
        );
        this.editorBrushRing.scale.set(r, 1, r);
      }
    }

    if (this.editorWireRing) {
      const fromPole =
        inEd && this.editorCursor.wireFromPoleId
          ? this.worldData.mapDoc.poles.find(
              (p) => p.id === this.editorCursor.wireFromPoleId,
            )
          : undefined;
      this.editorWireRing.visible = Boolean(fromPole);
      if (fromPole) {
        this.editorWireRing.position.set(
          fromPole.x,
          (fromPole.baseY ?? surfaceHeightAt(fromPole.x, fromPole.z)) + 0.45,
          fromPole.z,
        );
      }
    }

    if (this.editorSelectMesh) {
      const sel = inEd ? this.editorCursor.selected : null;
      if (!sel) {
        this.editorSelectMesh.visible = false;
        return;
      }
      const doc = this.worldData.mapDoc;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let sw = 2;
      let sh = 2;
      let sd = 2;
      let srot = 0;
      let found = false;

      if (sel.kind === 'house') {
        const h = doc.houses.find((item) => item.id === sel.id);
        if (h) {
          found = true;
          sx = h.x;
          sz = h.z;
          sw = h.width + 0.8;
          sh = h.height * h.stories + 1.0;
          sd = h.depth + 0.8;
          sy = h.baseY + sh * 0.5;
          srot = h.rotationY;
        }
      } else if (sel.kind === 'tree') {
        const t = doc.trees.find((item) => item.id === sel.id);
        if (t) {
          found = true;
          sx = t.x;
          sz = t.z;
          sw = 3.2 * t.scale;
          sh = 5.4 * t.scale;
          sd = 3.2 * t.scale;
          sy = (t.baseY ?? surfaceHeightAt(t.x, t.z)) + sh * 0.5;
          srot = t.rotationY;
        }
      } else if (sel.kind === 'pole') {
        const p = doc.poles.find((item) => item.id === sel.id);
        if (p) {
          found = true;
          sx = p.x;
          sz = p.z;
          sw = 2.0;
          sh = 8.8;
          sd = 2.0;
          sy = (p.baseY ?? surfaceHeightAt(p.x, p.z)) + sh * 0.5;
          srot = p.rotationY;
        }
      } else if (sel.kind === 'asphalt' || sel.kind === 'dirt' || sel.kind === 'sidewalk') {
        const list =
          sel.kind === 'asphalt'
            ? doc.asphaltRoads
            : sel.kind === 'dirt'
              ? doc.dirtRoads
              : doc.sidewalks;
        const r = list.find((item) => item.id === sel.id);
        if (r) {
          found = true;
          sx = r.x;
          sz = r.z;
          sw = r.width;
          sh = 0.7;
          sd = r.length;
          sy = (r.baseY ?? terrainHeightAt(r.x, r.z)) + 0.35;
          srot = r.rotationY;
        }
      } else if (sel.kind === 'wall') {
        const w = doc.walls.find((item) => item.id === sel.id);
        if (w) {
          found = true;
          sx = w.x;
          sz = w.z;
          sw = w.length + 0.4;
          sh = w.height + 0.4;
          sd = w.thickness + 0.6;
          sy = (w.baseY ?? terrainHeightAt(w.x, w.z)) + sh * 0.5;
          srot = w.rotationY;
        }
      } else if (sel.kind === 'prop') {
        const pr = doc.props.find((item) => item.id === sel.id);
        if (pr) {
          found = true;
          sx = pr.x;
          sz = pr.z;
          sw = pr.width ?? 3.6 * pr.scale;
          sd = pr.length ?? 3.6 * pr.scale;
          sh = pr.kind === 'water_tower' ? 10.5 * pr.scale : 2.6 * pr.scale;
          sy = (pr.baseY ?? surfaceHeightAt(pr.x, pr.z)) + sh * 0.5;
          srot = pr.rotationY;
        }
      } else if (sel.kind === 'bot') {
        const b = (doc.bots ?? []).find((item) => item.id === sel.id);
        if (b) {
          found = true;
          sx = b.x;
          sz = b.z;
          sw = 0.9;
          sh = 1.9;
          sd = 0.9;
          sy = (b.baseY ?? surfaceHeightAt(b.x, b.z)) + sh * 0.5;
          srot = b.rotationY;
        }
      } else if (sel.kind === 'xepeiro') {
        const xp = (doc.xepeiros ?? []).find((item) => item.id === sel.id);
        if (xp) {
          found = true;
          const isBike = xp.transport === 'bike';
          sx = xp.x;
          sz = xp.z;
          sw = isBike ? 1.15 : 0.9;
          sh = 1.95;
          sd = isBike ? 1.85 : 0.9;
          sy = (xp.baseY ?? surfaceHeightAt(xp.x, xp.z)) + sh * 0.5;
          srot = xp.rotationY;
        }
      } else if (sel.kind === 'terrain') {
        const m = doc.terrainMods.find((item) => item.id === sel.id);
        if (m) {
          found = true;
          sx = m.x;
          sz = m.z;
          sw = m.radius * 0.45;
          sd = m.radius * 0.45;
          sh = 6;
          sy = terrainHeightAt(m.x, m.z) + 2.5;
        }
      }

      this.editorSelectMesh.visible = found;
      if (found) {
        this.editorSelectMesh.position.set(sx, sy, sz);
        this.editorSelectMesh.scale.set(sw, sh, sd);
        this.editorSelectMesh.rotation.y = srot;
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('contextmenu', this.onWindowContextMenu);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.onMouseDown);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.syncCameraForPhase();
    this.renderFrame();
  }

  private setKiteHint(msg: string, durationSec = 2.4): void {
    this.kiteHintText = msg;
    this.kiteHintTimer = durationSec;
  }

  private handleCollectNearbyCutKite(): boolean {
    if (!this.botManager) return false;
    const nearbyCut = this.botManager.findNearestCollectibleCutKite(this.player);
    if (!nearbyCut) return false;
    const baseRab = KITE_CATALOG[nearbyCut.modelId]?.baseRabiolaMeters ?? 0;
    const extraRab = Math.max(0, Math.round(nearbyCut.rabiolaMeters - baseRab));
    const addRes = addCapturedKiteToInventory(this.inventoryState, {
      cutId: nearbyCut.cutId,
      modelId: nearbyCut.modelId,
      name: nearbyCut.kiteName,
      extraRabiolaMeters: extraRab,
      customization: nearbyCut.customization,
    });
    if (addRes.error) {
      this.setKiteHint(addRes.error, 2.4);
      this.pushHudSnapshot(true);
      return true;
    }
    this.inventoryState = addRes.state;
    saveInventoryToStorage(this.inventoryState);
    this.botManager.markCutKiteCollected(nearbyCut.cutId);
    this.nearbyCutKiteName = null;
    this.audio.playKiteCollect();
    this.setKiteHint(`Pipa "${nearbyCut.kiteName}" xepada e guardada!`, 2.6);
    this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    this.pushHudSnapshot(true);
    return true;
  }

  private handleCollectKite(): void {
    if (this.kitePhysics.mode !== 'flying' && this.handleCollectNearbyCutKite()) {
      return;
    }
    if (this.kitePhysics.mode === 'stowed') {
      this.setKiteHint('Pipa já guardada · [E] Lançar', 2.0);
      this.pushHudSnapshot(true);
      return;
    }
    if (collectKite(this.kitePhysics, this.player)) {
      this.spinToggled = false;
      this.audio.playKiteCollect();
      this.setKiteHint('Pipa guardada · Pressione [E] para lançar', 2.8);
      this.syncKiteVisuals(0.016, false);
      this.pushHudSnapshot(true);
    } else {
      this.setKiteHint('Recolha mais linha (Scroll ↓) ou aproxime-se para guardar [R]', 2.5);
      this.pushHudSnapshot(true);
    }
  }

  private handleLaunchKite(): void {
    if (this.kitePhysics.mode !== 'flying' && this.handleCollectNearbyCutKite()) {
      return;
    }
    const equipped = getEquippedKite(this.inventoryState);
    if (!equipped) {
      this.setKiteHint('Nenhuma pipa equipada! Aperte [I] para equipar no inventário.', 3.2);
      this.pushHudSnapshot(true);
      return;
    }
    if (this.kitePhysics.mode === 'lost' && this.physicalLine?.sim.isRetracting) {
      this.setKiteHint('Aguarde recolher a linha restante...', 1.8);
      this.pushHudSnapshot(true);
      return;
    }
    if (this.bikeRideState.isRiding) {
      this.bikeRideState.isRiding = false;
      this.bikeRideState.speedMps = 0;
    }
    // Sync 3D model and rabiola length to the equipped kite before launch
    this.rebuildKiteMeshFromConfig(equipped.customization);
    if (this.rabiola && kiteHasRabiola(equipped.modelId)) {
      this.rabiola.setTotalLengthMeters(getEffectiveRabiolaMeters(equipped));
    }
    if (launchKite(this.kitePhysics, this.player)) {
      this.spinToggled = false;
      this.reelInHoldTimer = 0;
      this.audio.playKiteLaunch();
      this.syncKiteVisuals(0.016, true);
      this.setKiteHint(`${equipped.name} no alto!`, 1.8);
      this.pushHudSnapshot(true);
    }
  }

  private handleLoseKite(reason: 'wire' | 'manual'): void {
    if (this.kitePhysics.mode !== 'flying') return;

    if (loseKite(this.kitePhysics)) {
      this.lmbDown = false;
      this.spinToggled = false;
      this.reelInHoldTimer = 0;
      this.touchPullHeld = false;
      this.latestPlayerRabiolaPin = null;
      this.physicalLine?.beginRetract(this.kitePhysics.lineLength);
      this.setKiteHint(
        reason === 'wire'
          ? 'Linha cortada na fiação! Recolhendo linha...'
          : 'Pipa solta! Recolhendo linha restante...',
        3.0,
      );
      this.pushHudSnapshot(true);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const targetEl = e.target as HTMLElement | null;
    const isTypingInInput =
      targetEl instanceof HTMLInputElement ||
      targetEl instanceof HTMLTextAreaElement ||
      targetEl instanceof HTMLSelectElement;

    if (e.code === 'F10' && !e.repeat) {
      e.preventDefault();
      this.callbacks.onToggleEditorRequested?.();
      return;
    }

    if (isTypingInInput) {
      return;
    }

    if (e.code === 'KeyM' && !e.repeat) {
      this.callbacks.onToggleMute();
      return;
    }

    if (this.phase === 'editor') {
      this.heldKeys.add(e.code);
      return;
    }

    if (this.phase === 'playing') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) {
          this.exitPointerLock();
          this.callbacks.onPauseRequested();
        }
        return;
      }
      if (e.code === 'KeyI' && !e.repeat) {
        this.exitPointerLock();
        this.callbacks.onOpenInventory();
        return;
      }
      if (e.code === 'KeyG' && !e.repeat) {
        if (isNearBikeShopCounter(this.player)) {
          this.bikeRideState.isRiding = false;
          this.bikeRideState.speedMps = 0;
          this.exitPointerLock();
          this.callbacks.onOpenBikeShop();
        } else if (isNearShopCounter(this.player)) {
          this.bikeRideState.isRiding = false;
          this.bikeRideState.speedMps = 0;
          this.exitPointerLock();
          this.callbacks.onOpenShop();
        }
        return;
      }
      if (e.code === 'KeyB' && !e.repeat) {
        this.toggleBikeMount();
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) {
        this.handleCollectKite();
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        this.handleLaunchKite();
        return;
      }
      if (e.code === 'KeyK' && !e.repeat) {
        this.handleLoseKite('manual');
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat) {
        nudgeCameraZoom(this.cameraZoom, ZOOM_TAP_STEP);
      }
      if (e.code === 'KeyX' && !e.repeat) {
        nudgeCameraZoom(this.cameraZoom, -ZOOM_TAP_STEP);
      }
      if (e.code === 'Space' && !e.repeat) {
        this.jumpQueued = true;
      }
      this.heldKeys.add(e.code);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.clearInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked && !this.pointerLocked) {
      this.skipNextLockedMove = true;
    }
    this.pointerLocked = locked;
    this.pushHudSnapshot(true);
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing' || this.phase === 'editor') {
      e.preventDefault();
    }
  };

  private onWindowContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing' || this.phase === 'editor') {
      e.preventDefault();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase === 'editor') {
      if (e.target === this.renderer.domElement) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? Math.PI / 12 : -Math.PI / 12;
        this.callbacks.onEditorRotateDelta?.(delta);
      }
      return;
    }
    if (this.phase !== 'playing') return;
    e.preventDefault();
    if (this.kitePhysics.mode !== 'flying') return;
    const steps = Math.max(0.65, Math.min(4.5, Math.abs(e.deltaY) / 88));
    if (e.deltaY > 0) {
      this.reelInAccum += steps;
      this.reelInHoldTimer = 0.28;
    } else if (e.deltaY < 0) {
      this.letOutAccum += steps;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase === 'editor') {
      if (e.button === 0) {
        this.editorMouseDownPos = { x: e.clientX, y: e.clientY };
        this.editorLastHit = this.raycastEditorGround(e.clientX, e.clientY);
        this.updateEditorGizmos();
      } else if (e.button === 1 || e.button === 2) {
        e.preventDefault();
        this.editorRotating = true;
        this.editorLastX = e.clientX;
        this.editorLastY = e.clientY;
      }
      return;
    }

    if (this.phase !== 'playing') return;
    this.audio.unlock();

    if (e.button === 0) {
      // Left mouse button pressed -> Puxão immediately (locks bico & accelerates)
      this.lmbDown = true;

      // Request Pointer Lock on desktop clicks when not yet locked
      if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
        try {
          const res = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          if (res && typeof res.catch === 'function') {
            res.catch(() => {
              // Ignore if blocked by iframe/browser policy
            });
          }
        } catch {
          // Ignore
        }
      }
    } else if (e.button === 1) {
      e.preventDefault();
      this.isMiddleDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      // Right mouse button (1 click): toggle kite spin ON / OFF (returns smoothly upright when stopped)
      e.preventDefault();
      this.rmbDown = true;
      if (this.kitePhysics.mode === 'flying') {
        this.spinToggled = !this.spinToggled;
        this.pushHudSnapshot(true);
      }
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase === 'editor') {
      if (this.editorRotating) {
        const dx = Math.max(-60, Math.min(60, e.clientX - this.editorLastX));
        const dy = Math.max(-60, Math.min(60, e.clientY - this.editorLastY));
        this.editorLastX = e.clientX;
        this.editorLastY = e.clientY;
        const twoPi = Math.PI * 2;
        this.editorCam.yaw = (((this.editorCam.yaw - dx * 0.0042) % twoPi) + twoPi) % twoPi;
        this.editorCam.pitch = Math.max(-1.42, Math.min(1.15, this.editorCam.pitch - dy * 0.0042));
        this.syncCameraForPhase();
      }
      if (e.target === this.renderer.domElement) {
        this.editorLastHit = this.raycastEditorGround(e.clientX, e.clientY);
        this.updateEditorGizmos();
        if (this.isSoftwareGl) {
          this.renderFrame();
        }
      }
      return;
    }

    if (this.phase !== 'playing') return;
    const zoomSens = computeZoomSensitivityMultiplier(this.cameraZoom.currentZoom);

    if (this.pointerLocked) {
      if (this.skipNextLockedMove) {
        this.skipNextLockedMove = false;
        return;
      }
      const mx = Math.max(-55, Math.min(55, e.movementX));
      const my = Math.max(-55, Math.min(55, e.movementY));
      applyLookDelta(this.player, mx, my, this.settings.sensitivity * zoomSens);
    } else if (this.isMiddleDragging) {
      const dx = Math.max(-55, Math.min(55, e.clientX - this.lastMouseX));
      const dy = Math.max(-55, Math.min(55, e.clientY - this.lastMouseY));
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      applyLookDelta(this.player, dx * 1.4, dy * 1.4, this.settings.sensitivity * zoomSens);
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (this.phase === 'editor') {
      if (e.button === 1 || e.button === 2) {
        this.editorRotating = false;
      } else if (e.button === 0 && e.target === this.renderer.domElement) {
        const dragDist = Math.hypot(
          e.clientX - this.editorMouseDownPos.x,
          e.clientY - this.editorMouseDownPos.y,
        );
        if (dragDist < 6 && this.adminAuthorized) {
          const hit = this.raycastEditorGround(e.clientX, e.clientY);
          if (hit) {
            this.editorLastHit = hit;
            this.updateEditorGizmos();
            this.callbacks.onEditorWorldClick?.({
              ...hit,
              shiftKey: e.shiftKey,
            });
          }
        }
      }
      return;
    }

    if (e.button === 0) {
      this.lmbDown = false;
    } else if (e.button === 1) {
      this.isMiddleDragging = false;
    } else if (e.button === 2) {
      this.rmbDown = false;
    }
  };

  public clearInputs(): void {
    this.heldKeys.clear();
    this.jumpQueued = false;
    this.isMiddleDragging = false;
    this.editorRotating = false;
    this.lmbDown = false;
    this.rmbDown = false;
    this.cameraZoom = createInitialCameraZoomState();
    this.reelInAccum = 0;
    this.reelInHoldTimer = 0;
    this.letOutAccum = 0;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchJumpQueued = false;
    this.touchJumpHeld = false;
    this.touchPullHeld = false;
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
    this.pointerLocked = false;
  }

  public setPhase(nextPhase: GamePhase): void {
    const prevPhase = this.phase;
    this.phase = nextPhase;
    if (nextPhase === 'playing') {
      this.clearInputs();
      this.audio.unlock();
      if (prevPhase === 'editor') {
        this.rebuildEditableWorldLayers();
      } else {
        this.syncLiveNpcManagers(false);
      }
      // Entering play from title must not auto-fly a kite when none is equipped
      if (prevPhase === 'title' && !getEquippedKite(this.inventoryState)) {
        this.kitePhysics.mode = 'stowed';
      }
      this.updateEditorGizmos();
      this.syncCameraForPhase();
      this.syncKiteVisuals(0.016, false);
      this.renderFrame();
      this.pushHudSnapshot(true);
    } else if (nextPhase === 'editor') {
      this.exitPointerLock();
      this.clearInputs();
      this.audio.pauseAmbience();
      if (prevPhase !== 'editor') {
        this.disposeLiveNpcManagers();
        this.rebuildEditableWorldLayers();
        const groundAtPlayer = terrainHeightAt(this.player.x, this.player.z);
        this.editorCam = {
          x: this.player.x,
          y: Math.max(this.player.y + 18, groundAtPlayer + 18),
          z: this.player.z + 20,
          yaw: this.player.yaw,
          pitch: -0.45,
        };
      }
      if (Math.abs(this.camera.fov - 72) > 0.05) {
        this.camera.fov = 72;
        this.camera.updateProjectionMatrix();
      }
      if (this.firstPersonRig) {
        this.firstPersonRig.rootGroup.visible = false;
      }
      this.syncCameraForPhase();
      this.camera.updateMatrixWorld(true);
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.editorLastHit = this.raycastEditorGround(
          rect.left + rect.width * 0.5,
          rect.top + rect.height * 0.56,
        );
      }
      this.refreshEditorPreviewVisual();
      this.updateEditorGizmos();
      this.renderFrame();
    } else {
      if (prevPhase === 'editor') {
        this.rebuildEditableWorldLayers();
      } else {
        this.syncLiveNpcManagers(false);
      }
      if (nextPhase === 'title' && !getEquippedKite(this.inventoryState)) {
        // Show decorative demo kite in sky during Title Tour
        this.spinToggled = false;
        this.kitePhysics = createInitialKiteState(this.player);
        this.rebuildKiteMeshFromConfig(createDefaultCustomization());
        this.rabiola?.setTotalLengthMeters(10);
      }
      this.exitPointerLock();
      this.clearInputs();
      this.audio.pauseAmbience();
      this.updateEditorGizmos();
      this.syncCameraForPhase();
      this.renderFrame();
    }
  }

  private syncCameraForPhase(): void {
    if (this.phase === 'title') {
      const t = this.tourTime * 0.14;
      const camX = Math.sin(t) * 26 + 2;
      const camZ = 76 + Math.cos(t * 0.75) * 14;
      const camY = 21.0 + Math.sin(t * 1.1) * 3.5;
      _vecA.set(camX, camY, camZ);
      _vecB.set(0, 32.0, -145);
      this.camera.position.copy(_vecA);
      this.camera.lookAt(_vecB);
    } else if (this.phase === 'editor') {
      this.camera.position.set(this.editorCam.x, this.editorCam.y, this.editorCam.z);
      this.camera.rotation.set(this.editorCam.pitch, this.editorCam.yaw, 0, 'YXZ');
    } else {
      this.camera.position.set(
        this.player.x,
        this.player.y + PLAYER_EYE_HEIGHT,
        this.player.z,
      );
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
    }
  }

  public resetPlayerPosition(): void {
    this.player = createInitialPlayerState();
    this.kitePhysics = createInitialKiteState(this.player);
    // Player spawns on map with kite stowed (never flying automatically)
    this.kitePhysics.mode = 'stowed';
    this.spinToggled = false;
    this.kiteHintText = null;
    this.kiteHintTimer = 0;
    this.clearInputs();
    this.syncKiteVisuals(0.016, true);
    this.pushHudSnapshot(true);
  }

  public updateSettings(next: GameSettings): void {
    this.settings = next;
    this.audio.setMuted(next.muted);
  }

  // Mobile touch control hooks
  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  public triggerTouchJump(held: boolean): void {
    if (held && !this.touchJumpHeld) {
      this.touchJumpQueued = true;
      this.audio.unlock();
    }
    this.touchJumpHeld = held;
  }

  public applyTouchLook(dx: number, dy: number): void {
    if (this.phase !== 'playing') return;
    applyLookDelta(this.player, dx * 1.5, dy * 1.5, this.settings.sensitivity);
  }

  public setTouchPull(held: boolean): void {
    if (held) this.audio.unlock();
    this.touchPullHeld = held;
  }

  public triggerTouchSpinToggle(): void {
    if (this.phase !== 'playing' || this.kitePhysics.mode !== 'flying') return;
    this.audio.unlock();
    this.spinToggled = !this.spinToggled;
    this.pushHudSnapshot(true);
  }

  public triggerTouchReelIn(): void {
    if (this.phase !== 'playing' || this.kitePhysics.mode !== 'flying') return;
    this.audio.unlock();
    this.reelInAccum += 1.0;
    this.reelInHoldTimer = 0.28;
  }

  public triggerTouchCollectOrLaunch(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (this.kitePhysics.mode === 'flying') {
      this.handleCollectKite();
    } else {
      this.handleLaunchKite();
    }
  }

  public triggerTouchGrabLine(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
  }

  private getSurfaceAtPlayer(): SurfaceType {
    const { x, y, z } = this.player;
    for (const lad of WOODEN_LADDERS) {
      const horizLen = Math.max(0.4, Math.hypot(lad.topX - lad.footX, lad.topZ - lad.footZ));
      const dx = x - lad.footX;
      const dz = z - lad.footZ;
      const s = dx * lad.dirX + dz * lad.dirZ;
      const lat = Math.abs(-dx * lad.dirZ + dz * lad.dirX);
      if (lat <= lad.width && s >= -0.4 && s <= horizLen + 0.4 && y >= lad.bottomY + 0.1 && y <= lad.topY + 0.1) {
        return 'wood';
      }
    }
    for (const wl of WALKABLE_LAJES) {
      if (
        y >= wl.floorY - 0.6 &&
        x >= wl.minX &&
        x <= wl.maxX &&
        z >= wl.minZ &&
        z <= wl.maxZ
      ) {
        return 'concrete';
      }
    }
    if (
      x >= CAMPINHO_BOUNDS.minX &&
      x <= CAMPINHO_BOUNDS.maxX &&
      z >= CAMPINHO_BOUNDS.minZ &&
      z <= CAMPINHO_BOUNDS.maxZ
    ) {
      return 'dirt';
    }
    const activeMap = getActiveWorldMap();
    if (activeMap) {
      for (const d of activeMap.dirtRoads) {
        if (isPointInsideRoadSegment(x, z, d, 0.25)) {
          return 'dirt';
        }
      }
    }
    if (
      (z <= 68 && z >= -214 && Math.abs(x - westDirtTrailCenterX(z)) <= 2.8) ||
      (z <= 48 && z >= -208 && Math.abs(x - favelaWestDirtTrailX(z)) <= 2.7) ||
      (z <= 48 && z >= -208 && Math.abs(x - favelaEastDirtTrailX(z)) <= 2.7) ||
      (x >= -64 && x <= 66 && (Math.abs(z + 24) <= 2.0 || Math.abs(z + 124) <= 2.0 || Math.abs(z + 194) <= 2.0))
    ) {
      return 'dirt';
    }
    if (z <= 54 && z >= -212 && Math.abs(x - favelaRoadCenterX(z)) <= 4.3) {
      return 'asphalt';
    }
    if (activeMap) {
      for (const a of activeMap.asphaltRoads) {
        if (isPointInsideRoadSegment(x, z, a, 0.2)) {
          return 'asphalt';
        }
      }
      for (const sw of activeMap.sidewalks) {
        if (isPointInsideRoadSegment(x, z, sw, 0.15)) {
          return 'concrete';
        }
      }
    }
    if (
      (x >= -29 && x <= 31 && z >= 50 && z <= 96) ||
      (x >= FAVELA_PLAZA_BOUNDS.minX &&
        x <= FAVELA_PLAZA_BOUNDS.maxX &&
        z >= FAVELA_PLAZA_BOUNDS.minZ &&
        z <= FAVELA_PLAZA_BOUNDS.maxZ)
    ) {
      return 'concrete';
    }
    return 'grass';
  }

  private rebuildKiteMeshFromConfig(nextConfig: KiteCustomizationConfig): void {
    this.kiteCustomization = cloneCustomization(nextConfig);
    if (this.kite) {
      this.scene.remove(this.kite.group);
      this.kite.dispose();
    }
    this.kite = buildBrazilianKite({
      scale: 2.2,
      maxAnisotropy: this.maxAnisotropy,
      castShadow: this.castShadows,
      customization: this.kiteCustomization,
    });
    this.scene.add(this.kite.group);
  }

  public getKiteCustomization(): KiteCustomizationConfig {
    const equipped = getEquippedKite(this.inventoryState);
    if (equipped) return cloneCustomization(equipped.customization);
    return cloneCustomization(this.kiteCustomization);
  }

  public getInventoryState(): InventoryState {
    return cloneInventoryState(this.inventoryState);
  }

  public buyKite(modelId: KiteModelId): BuyKiteResult {
    const res = buyKiteFromShop(this.inventoryState, modelId);
    if (!res.error && res.boughtItem) {
      this.inventoryState = res.state;
      saveInventoryToStorage(this.inventoryState);
      this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
      this.pushHudSnapshot(true);
    }
    return res;
  }

  public equipKiteById(instanceId: string): void {
    this.inventoryState = equipKite(this.inventoryState, instanceId);
    saveInventoryToStorage(this.inventoryState);
    const equipped = getEquippedKite(this.inventoryState);
    if (equipped) {
      this.rebuildKiteMeshFromConfig(equipped.customization);
      if (this.rabiola && kiteHasRabiola(equipped.modelId)) {
        this.rabiola.setTotalLengthMeters(getEffectiveRabiolaMeters(equipped));
      }
      // Keep stowed until player presses [E] to launch
      this.kitePhysics.mode = 'stowed';
      this.spinToggled = false;
      this.setKiteHint(`${equipped.name} equipada! Pressione [E] para empinar.`, 3.0);
    }
    this.syncKiteVisuals(0.016, false);
    this.renderFrame();
    this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    this.pushHudSnapshot(true);
  }

  public unequipCurrentKite(): void {
    this.inventoryState = unequipKite(this.inventoryState);
    saveInventoryToStorage(this.inventoryState);
    this.kitePhysics.mode = 'stowed';
    this.spinToggled = false;
    this.setKiteHint('Pipa guardada no inventário.', 2.2);
    this.syncKiteVisuals(0.016, false);
    this.renderFrame();
    this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    this.pushHudSnapshot(true);
  }

  public equipGearById(gearId: string): void {
    this.inventoryState = equipGearItem(this.inventoryState, gearId);
    saveInventoryToStorage(this.inventoryState);
    this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    this.pushHudSnapshot(true);
  }

  public addRabiolaMeterToItem(instanceId: string): AddRabiolaResult {
    const res = addRabiolaMeter(this.inventoryState, instanceId);
    if (res.added) {
      this.inventoryState = res.state;
      saveInventoryToStorage(this.inventoryState);
      const equipped = getEquippedKite(this.inventoryState);
      if (equipped && equipped.instanceId === instanceId && this.rabiola && kiteHasRabiola(equipped.modelId)) {
        this.rabiola.setTotalLengthMeters(res.newTotalMeters);
        this.syncKiteVisuals(0.016, true);
        this.renderFrame();
      }
      this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
      this.pushHudSnapshot(true);
    }
    return res;
  }

  public applyKiteCustomization(
    nextConfig: KiteCustomizationConfig,
    targetInstanceId?: string | null,
  ): void {
    const equipped = getEquippedKite(this.inventoryState);
    const idToUpdate = targetInstanceId ?? equipped?.instanceId ?? this.inventoryState.kites[0]?.instanceId;
    if (idToUpdate) {
      this.inventoryState = updateOwnedKiteCustomization(
        this.inventoryState,
        idToUpdate,
        nextConfig,
      );
      saveInventoryToStorage(this.inventoryState);
      this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    }

    const updatedEquipped = getEquippedKite(this.inventoryState);
    if (!idToUpdate || (updatedEquipped && updatedEquipped.instanceId === idToUpdate)) {
      this.rebuildKiteMeshFromConfig(updatedEquipped ? updatedEquipped.customization : nextConfig);
      this.syncKiteVisuals(0.016, false);
      this.renderFrame();
    }
    this.pushHudSnapshot(true);
  }

  public setReelExitOverride(pos: { x: number; y: number; z: number } | null): void {
    this.customReelExitOverride = pos ? { ...pos } : null;
  }

  public getReelAnchorInfo(): ReelAnchorInfo | null {
    return this.physicalLine?.getReelAnchorInfo() ?? null;
  }

  public buyBike(bikeId: BikeId): BuyBikeResult {
    const res = buyBikeFromShop(this.inventoryState, bikeId);
    if (!res.error && res.boughtBikeId) {
      this.inventoryState = res.state;
      saveInventoryToStorage(this.inventoryState);
      this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
      this.setKiteHint(
        `${getBikeSpec(res.boughtBikeId).name} comprada! Aperte [B] para pedalar.`,
        3.4,
      );
      this.pushHudSnapshot(true);
    }
    return res;
  }

  public equipBikeById(bikeId: BikeId): void {
    this.inventoryState = equipBike(this.inventoryState, bikeId);
    saveInventoryToStorage(this.inventoryState);
    this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
    this.pushHudSnapshot(true);
  }

  public toggleBikeMount(): void {
    if (this.phase !== 'playing') return;
    if (this.bikeRideState.isRiding) {
      this.bikeRideState.isRiding = false;
      this.bikeRideState.speedMps = 0;
      this.bikeRideState.steerAngle = 0;
      this.bikeRideState.leanRoll = 0;
      this.setKiteHint('Desceu da bicicleta.', 1.8);
      this.syncKiteVisuals(0.016, false);
      this.renderFrame();
      this.pushHudSnapshot(true);
      return;
    }

    const bikeSpec = getEquippedBikeSpec(this.inventoryState);
    if (!bikeSpec) {
      this.setKiteHint('Compre uma bicicleta na Bicicletaria do Bairro primeiro ([G])!', 3.0);
      this.pushHudSnapshot(true);
      return;
    }
    if (this.kitePhysics.mode === 'flying') {
      this.setKiteHint('Recolha sua pipa [R] antes de subir na bicicleta.', 2.6);
      this.pushHudSnapshot(true);
      return;
    }
    this.bikeRideState.isRiding = true;
    this.bikeRideState.speedMps = 0;
    this.bikeRideState.steerAngle = 0;
    this.bikeRideState.leanRoll = 0;
    this.setKiteHint(
      `${bikeSpec.name}: [W] acelerar · [S] frear · [A/D] virar · [B] descer`,
      3.5,
    );
    this.syncKiteVisuals(0.016, false);
    this.renderFrame();
    this.pushHudSnapshot(true);
  }

  public triggerTouchShopInteract(): void {
    if (this.phase !== 'playing') return;
    if (isNearBikeShopCounter(this.player)) {
      this.bikeRideState.isRiding = false;
      this.bikeRideState.speedMps = 0;
      this.exitPointerLock();
      this.callbacks.onOpenBikeShop();
      return;
    }
    if (isNearShopCounter(this.player)) {
      this.bikeRideState.isRiding = false;
      this.bikeRideState.speedMps = 0;
      this.exitPointerLock();
      this.callbacks.onOpenShop();
    }
  }

  public triggerTouchInventory(): void {
    if (this.phase === 'playing') {
      this.exitPointerLock();
      this.callbacks.onOpenInventory();
    }
  }

  private pushHudSnapshot(force = false): void {
    const zone = getZoneName(this.player.x, this.player.z, this.player.y);
    const compass = getCompassInfo(this.player.yaw);
    const alt = Math.round(this.player.y);
    const rawLineLen =
      this.kitePhysics.mode === 'lost' && this.physicalLine?.sim.isRetracting
        ? this.physicalLine.sim.retractRemainingLength
        : this.kitePhysics.lineLength;
    const lineLen = Math.round(rawLineLen * 10) / 10;
    const tensionPct = Math.round(this.kitePhysics.tension * 100);
    const kiteAlt = Math.max(0, Math.round(this.kitePhysics.y));
    const canCollect = canCollectKite(this.kitePhysics, this.player);
    const hint = this.kiteHintText ?? '';
    const bicoAngleDeg = Math.round((this.kitePhysics.bicoAngle * 180) / Math.PI);
    const lineSlackM = Math.round(this.kitePhysics.desbiqueSlack * 100) / 100;
    const nearShopCounter = isNearShopCounter(this.player);
    const zoomMultiplier = Math.round(this.cameraZoom.currentZoom * 100) / 100;
    const isZooming = zoomMultiplier > 1.02;
    const rigSnap = this.firstPersonRig?.getSnapshot();
    const rigPalmRollDeg = rigSnap?.rightPalmRollDeg ?? -6;
    const rigCupped = rigSnap?.cuppedAmount ?? 0;
    const rigZoomDropY = rigSnap?.zoomDropY ?? 0;
    const rigReelBlend = rigSnap?.reelInBlend ?? 0;

    const equipped = getEquippedKite(this.inventoryState);
    const equippedKiteName = equipped?.name ?? null;
    const equippedKiteModelId = equipped?.modelId ?? null;
    const equippedHasRabiola = equipped ? kiteHasRabiola(equipped.modelId) : false;
    const equippedRabiolaMeters = equipped ? getEffectiveRabiolaMeters(equipped) : 0;
    const isHoldingRecoveredLine = false;
    const maxLineLength =
      Math.round(
        (this.kitePhysics.maxLineLength ?? KITE_PHYSICS_CONSTANTS.maxLineLength) * 10,
      ) / 10;

    const coins = this.inventoryState.coins;
    const cruzoRes = this.latestCruzoResult;
    const cruzoActive = Boolean(cruzoRes?.active);
    const cruzoProgressPct = cruzoActive
      ? Math.round(
          Math.max(cruzoRes?.botCutProgress ?? 0, cruzoRes?.playerCutProgress ?? 0) *
            100,
        )
      : 0;
    const engagedBotEntry =
      cruzoActive && cruzoRes?.engagedBotId
        ? this.botManager?.bots.find((b) => b.sim.id === cruzoRes.engagedBotId)
        : undefined;
    const cruzoBotName = engagedBotEntry?.sim.name ?? null;

    const snagRes = this.latestRabiolaSnagResult;
    const rabiolaSnagActive = Boolean(snagRes?.active);
    const rabiolaSnagMode = snagRes?.mode ?? null;
    const rabiolaSnagTargetName = snagRes?.targetName ?? null;
    const rabiolaSnagProgressPct = rabiolaSnagActive
      ? Math.round((snagRes?.aparoProgress ?? 0) * 100)
      : 0;
    const rabiolaSnagRemainingSec = rabiolaSnagActive
      ? Math.round((snagRes?.remainingSec ?? 0) * 10) / 10
      : 0;

    const nearbyCutKiteName = this.nearbyCutKiteName;
    const nearbyGrabbableLineKiteName = this.nearbyGrabbableLineKiteName;
    const botsFlyingCount =
      (this.botManager?.getFlyingBotsCount() ?? 0) +
      (this.hunterManager?.getFlyingCount() ?? 0);
    const cutKitesCount = this.botManager?.cutKites.length ?? 0;
    const nearBikeShopCounter = isNearBikeShopCounter(this.player);
    const ownedBikesCount = this.inventoryState.ownedBikes.length;
    const equippedBike = getEquippedBikeSpec(this.inventoryState);
    const equippedBikeName = equippedBike?.name ?? null;
    const isRidingBike = this.bikeRideState.isRiding;
    const bikeSpeedKmh = isRidingBike
      ? Math.round(Math.abs(this.bikeRideState.speedMps) * 3.6 * 10) / 10
      : 0;
    const hunterCounts = this.hunterManager?.getCountsSnapshot() ?? {
      bairroTarget: 0,
      bairroActive: 0,
      favelaTarget: 0,
      favelaActive: 0,
    };
    const activeBairroHunters = hunterCounts.bairroActive;
    const activeFavelaHunters = hunterCounts.favelaActive;
    const botRange = this.botManager?.getBotMaxLineRange() ?? { min: 300, max: 500 };

    const key = `${zone}|${compass.deg}|${alt}|${this.player.isGrounded}|${this.player.isSprinting}|${this.pointerLocked}|${this.kitePhysics.mode}|${lineLen}|${maxLineLength}|${tensionPct}|${this.kitePhysics.windSpeedKmh}|${kiteAlt}|${canCollect}|${hint}|${this.kitePhysics.isPulling}|${this.spinToggled}|${this.kitePhysics.desbiqueActive}|${bicoAngleDeg}|${lineSlackM}|${nearShopCounter}|${nearBikeShopCounter}|${isZooming}|${zoomMultiplier}|${rigPalmRollDeg}|${rigCupped}|${rigZoomDropY}|${rigReelBlend}|${equippedKiteName}|${equippedKiteModelId}|${equippedHasRabiola}|${equippedRabiolaMeters}|${coins}|${ownedBikesCount}|${equippedBikeName}|${isRidingBike}|${bikeSpeedKmh}|${botsFlyingCount}|${cutKitesCount}|${cruzoActive}|${cruzoProgressPct}|${cruzoBotName}|${rabiolaSnagActive}|${rabiolaSnagProgressPct}|${nearbyCutKiteName}|${nearbyGrabbableLineKiteName}|${activeBairroHunters}|${activeFavelaHunters}`;
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;

    this.callbacks.onHudUpdate({
      zone,
      compassDeg: compass.deg,
      compassLabel: compass.label,
      altitude: alt,
      isGrounded: this.player.isGrounded,
      isSprinting: this.player.isSprinting,
      pointerLocked: this.pointerLocked,
      kiteMode: this.kitePhysics.mode,
      lineLength: lineLen,
      tensionPct,
      windSpeedKmh: this.kitePhysics.windSpeedKmh,
      kiteAltitude: kiteAlt,
      canCollect,
      kiteHint: this.kiteHintText,
      isPulling: this.kitePhysics.isPulling,
      isSpinning: this.spinToggled,
      desbiqueActive: this.kitePhysics.desbiqueActive,
      bicoAngleDeg,
      lineSlackM,
      nearShopCounter,
      isZooming,
      zoomMultiplier,
      rigPalmRollDeg,
      rigCupped,
      rigZoomDropY,
      rigReelBlend,
      equippedKiteName,
      equippedKiteModelId,
      equippedHasRabiola,
      equippedRabiolaMeters,
      coins,
      cruzoActive,
      cruzoProgressPct,
      cruzoBotName,
      rabiolaSnagActive,
      rabiolaSnagMode,
      rabiolaSnagTargetName,
      rabiolaSnagProgressPct,
      rabiolaSnagRemainingSec,
      nearbyCutKiteName,
      nearbyGrabbableLineKiteName,
      isHoldingRecoveredLine,
      maxLineLength,
      botsFlyingCount,
      cutKitesCount,
      nearBikeShopCounter,
      ownedBikesCount,
      equippedBikeName,
      isRidingBike,
      bikeSpeedKmh,
      activeBairroHunters,
      activeFavelaHunters,
      botMaxLineMin: botRange.min,
      botMaxLineMax: botRange.max,
    });
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const pauseMs = this.phase === 'title' ? 750 : 650;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, pauseMs);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 8);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, pauseMs);
      }
    };
    this.frameId = window.setTimeout(poll, 8);
  }

  private syncKiteVisuals(dt: number, resetRabiola = false): void {
    if (!this.kite || !this.rabiola) return;
    const kp = this.kitePhysics;
    const equipped = getEquippedKite(this.inventoryState);
    const inTitle = this.phase === 'title';
    const hasEquippedOrTitle = inTitle || Boolean(equipped);
    const showKite = hasEquippedOrTitle && (kp.mode === 'flying' || kp.mode === 'lost');
    const activeModelId = equipped?.modelId ?? null;
    const showRabiola =
      showKite && (inTitle || (activeModelId !== null && kiteHasRabiola(activeModelId)));

    this.kite.group.visible = showKite;
    this.rabiola.setVisible(showRabiola);
    if (this.cabrestoMesh) this.cabrestoMesh.visible = showKite;

    // Update first-person hands/arms/carretilha rig whenever playing (even if kite is stowed)
    const isPlaying = this.phase === 'playing';
    const zoomLevel = isPlaying
      ? zoomMultiplierToNormalizedLevel(this.cameraZoom.currentZoom)
      : 0;
    const isZooming = isPlaying && this.cameraZoom.currentZoom > 1.02;
    const prevAnchor = this.physicalLine?.getReelAnchorInfo() ?? null;
    const activeBikeSpec = this.bikeRideState.isRiding
      ? getEquippedBikeSpec(this.inventoryState)
      : null;
    const playerWoundFill = computeReelWoundFillRatio({
      connected: kp.mode === 'flying',
      lineLength: kp.lineLength,
      maxLineLength: kp.maxLineLength ?? 1000,
      isRetracting: Boolean(prevAnchor?.isRetracting),
      retractProgress: this.physicalLine?.sim.retractProgress ?? 0,
      baseFillAtCut: 0.45,
    });
    const rigSnap = this.firstPersonRig?.update(
      this.player,
      this.kitePhysics,
      prevAnchor,
      isZooming,
      isPlaying,
      this.tourTime,
      dt,
      false,
      activeBikeSpec ? { ride: this.bikeRideState, spec: activeBikeSpec } : null,
      playerWoundFill,
      zoomLevel,
    );

    if (!showKite) {
      this.physicalLine?.setVisible(false);
      return;
    }

    this.kite.group.position.set(kp.x, kp.y, kp.z);
    this.kite.group.rotation.order = 'YXZ';
    this.kite.group.rotation.set(kp.pitch, kp.yaw, kp.roll, 'YXZ');
    this.kite.setWingFlex(kp.wingFlex);
    this.kite.updateFlightVisuals?.({
      elapsedTime: this.tourTime,
      windSpeed: Math.hypot(kp.windX, kp.windY, kp.windZ),
      airSpeed: Math.hypot(kp.windX - kp.vx, kp.windY - kp.vy, kp.windZ - kp.vz),
      tension: kp.tension,
      sunDir: this.sunDir,
    });
    this.kite.group.updateMatrixWorld(true);

    // Tail anchor -> Rabiola simulation (completely skipped when model has no rabiola, e.g. Raia)
    if (showRabiola) {
      _vecC.copy(this.kite.anchors.tailAnchor).applyMatrix4(this.kite.group.matrixWorld);
      if (resetRabiola) {
        _vecD.set(kp.windX, Math.min(-0.18, kp.windY * 0.35 - 0.18), kp.windZ);
        this.rabiola.resetAt(_vecC, _vecD);
      } else {
        _vecA.copy(this.kite.anchors.topTip).applyMatrix4(this.kite.group.matrixWorld);
        const faceNx = Math.sin(kp.yaw) * Math.cos(kp.pitch);
        const faceNy = -Math.sin(kp.pitch);
        const faceNz = Math.cos(kp.yaw) * Math.cos(kp.pitch);
        this.rabiola.update(
          _vecC,
          {
            windX: kp.windX,
            windY: kp.windY,
            windZ: kp.windZ,
            kiteVx: kp.vx,
            kiteVy: kp.vy,
            kiteVz: kp.vz,
            desbiquePulse: kp.desbiquePulse,
            isPulling: kp.isPulling,
            desbiqueActive: kp.desbiqueActive,
            kiteBicoAngVel: kp.bicoAngVel,
            tension: kp.tension,
            kiteCenterWorld: { x: kp.x, y: kp.y, z: kp.z },
            kiteTopWorld: { x: _vecA.x, y: _vecA.y, z: _vecA.z },
            kiteFaceNormal: { x: faceNx, y: faceNy, z: faceNz },
            kiteClearanceRadius: 0.58,
            cameraPos: {
              x: this.camera.position.x,
              y: this.camera.position.y,
              z: this.camera.position.z,
            },
          },
          this.tourTime,
          dt,
          terrainHeightAt,
          this.latestPlayerRabiolaPin,
        );
      }
    } else {
      this.latestPlayerRabiolaPin = null;
    }

    // Cabresto (2-leg bridle) + single continuous Physical Line from reel exit to bridle knot
    _vecA.copy(this.kite.anchors.bridleTop).applyMatrix4(this.kite.group.matrixWorld);
    _vecB.copy(this.kite.anchors.bridleBottom).applyMatrix4(this.kite.group.matrixWorld);
    computeLocalBridleKnot(
      this.kite.anchors.bridleTop,
      this.kite.anchors.bridleBottom,
      this.kite.scale,
      _vecD,
    ).applyMatrix4(this.kite.group.matrixWorld);

    if (this.cabrestoPositions && this.cabrestoGeo) {
      this.cabrestoPositions[0] = _vecA.x;
      this.cabrestoPositions[1] = _vecA.y;
      this.cabrestoPositions[2] = _vecA.z;
      this.cabrestoPositions[3] = _vecD.x;
      this.cabrestoPositions[4] = _vecD.y;
      this.cabrestoPositions[5] = _vecD.z;
      this.cabrestoPositions[6] = _vecB.x;
      this.cabrestoPositions[7] = _vecB.y;
      this.cabrestoPositions[8] = _vecB.z;
      (this.cabrestoGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    if (this.physicalLine) {
      const usingRigAnchors = Boolean(rigSnap && isPlaying && !this.customReelExitOverride);
      const releasedBlend = rigSnap?.lineReleasedToSpool ?? 0;
      const reelExit = usingRigAnchors
        ? {
            x:
              rigSnap!.rightHandLineWorld.x +
              (rigSnap!.cupLipWorld.x - rigSnap!.rightHandLineWorld.x) * releasedBlend,
            y:
              rigSnap!.rightHandLineWorld.y +
              (rigSnap!.cupLipWorld.y - rigSnap!.rightHandLineWorld.y) * releasedBlend,
            z:
              rigSnap!.rightHandLineWorld.z +
              (rigSnap!.cupLipWorld.z - rigSnap!.rightHandLineWorld.z) * releasedBlend,
          }
        : getPlayerReelExitPosition(this.player, this.customReelExitOverride);
      const guidePoints = usingRigAnchors
        ? releasedBlend > 0.75
          ? [rigSnap!.spoolWorld]
          : [rigSnap!.spoolWorld, rigSnap!.cupLipWorld]
        : [];
      const lineAttachTarget = _vecD;

      if (resetRabiola) {
        this.physicalLine.resetAt(reelExit, lineAttachTarget, guidePoints);
      } else {
        this.physicalLine.update({
          reelExit,
          guidePoints,
          kiteAttach: lineAttachTarget,
          connectedToKite: kp.mode === 'flying',
          lineLength: kp.lineLength,
          tension: kp.tension,
          desbiqueActive: kp.desbiqueActive,
          desbiqueSlack: kp.desbiqueSlack,
          desbiquePulse: kp.desbiquePulse,
          isPulling: kp.isPulling,
          letOutSlack: kp.letOutSlack,
          reelVelocity: kp.reelVelocity,
          windX: kp.windX,
          windY: kp.windY,
          windZ: kp.windZ,
          kiteVx: kp.vx,
          kiteVy: kp.vy,
          kiteVz: kp.vz,
          elapsedTime: this.tourTime,
          dt,
          groundHeightFn: surfaceHeightAt,
          boxColliders: this.worldData.boxColliders,
          cylinderColliders: this.worldData.cylinderColliders,
          cruzoPin: this.latestPlayerLinePin,
          colliderQuery: this.colliderQuery,
          slowRetract: false,
        });

        // Once progressive retraction completes on a lost kite, ready next kite launch
        if (kp.mode === 'lost' && !this.physicalLine.sim.isRetracting) {
          kp.mode = 'stowed';
          kp.lineLength = 10.5;
          kp.targetLineLength = 10.5;
          this.setKiteHint(
            getEquippedKite(this.inventoryState)
              ? 'Linha recolhida · Pressione [E] para lançar nova pipa'
              : 'Linha recolhida · Equipe uma pipa no inventário [I]',
            3.0,
          );
          this.pushHudSnapshot(true);
        }
      }
    }
  }

  private processBotManagerStepResult(
    botRes: ReturnType<KiteBotWorldManager['update']>,
  ): void {
    if (!this.botManager) return;
    this.latestCruzoResult = botRes.cruzoResult;
    this.latestRabiolaSnagResult = botRes.rabiolaSnagResult;
    this.latestPlayerLinePin = botRes.playerPin;
    this.latestPlayerRabiolaPin = botRes.playerRabiolaPin;

    if (botRes.cruzoResult.playerCut && this.kitePhysics.mode === 'flying') {
      const equipped = getEquippedKite(this.inventoryState);
      if (equipped) {
        this.botManager.spawnCutKiteFromPlayer({
          playerKite: this.kitePhysics,
          playerLine: this.physicalLine,
          playerRabiola: this.rabiola,
          modelId: equipped.modelId,
          kiteName: equipped.name,
          customization: equipped.customization,
          rabiolaMeters: getEffectiveRabiolaMeters(equipped),
          cutParamPlayer: botRes.cruzoResult.cutParamPlayer ?? 0.5,
        });
      }
      if (loseKite(this.kitePhysics)) {
        this.lmbDown = false;
        this.spinToggled = false;
        this.reelInHoldTimer = 0;
        this.touchPullHeld = false;
        this.latestPlayerRabiolaPin = null;
        this.physicalLine?.beginRetract(this.kitePhysics.lineLength);
        this.setKiteHint('Linha cortada no cruzo! Recolhendo linha...', 3.2);
        this.pushHudSnapshot(true);
      }
    } else if (botRes.justCutBotName) {
      this.setKiteHint(
        `Você cortou ${botRes.justCutBotName}! (${botRes.justCutKiteName ?? 'Pipa'})`,
        3.2,
      );
      this.pushHudSnapshot(true);
    }

    if (botRes.justPicotadaBotName) {
      this.setKiteHint(`Picotou a rabiola de ${botRes.justPicotadaBotName}!`, 2.6);
      this.pushHudSnapshot(true);
    } else if (botRes.playerRabiolaPicotadaByBotName) {
      this.setKiteHint(
        `Sua rabiola foi picotada por ${botRes.playerRabiolaPicotadaByBotName}!`,
        2.8,
      );
      this.pushHudSnapshot(true);
    }

    if (botRes.aparoCapturedCut) {
      const captured = botRes.aparoCapturedCut;
      const baseRab = KITE_CATALOG[captured.modelId]?.baseRabiolaMeters ?? 0;
      const extraRab = Math.max(0, Math.round(captured.rabiolaMeters - baseRab));
      const addRes = addCapturedKiteToInventory(this.inventoryState, {
        cutId: captured.cutId,
        modelId: captured.modelId,
        name: captured.kiteName,
        extraRabiolaMeters: extraRab,
        customization: captured.customization,
      });
      if (!addRes.error) {
        this.inventoryState = addRes.state;
        saveInventoryToStorage(this.inventoryState);
        this.callbacks.onInventoryChanged?.(cloneInventoryState(this.inventoryState));
      }
      this.botManager.markCutKiteCollected(captured.cutId);
      this.audio.playKiteCollect();
      this.setKiteHint(`Aparo perfeito! "${captured.kiteName}" capturada!`, 3.0);
      this.pushHudSnapshot(true);
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const nowMs = performance.now();
    const rawDt = Math.max(0, (nowMs - this.lastTickMs) / 1000);
    this.lastTickMs = nowMs;
    const dt = Math.min(rawDt, 0.05);

    // Ambient world motion (runs gently in title, playing & editor, pauses in paused/shops)
    if (
      this.phase === 'title' ||
      this.phase === 'playing' ||
      this.phase === 'editor'
    ) {
      this.tourTime += dt;
      if (this.skyDomeMat) {
        this.skyDomeMat.uniforms.uTime.value = this.tourTime;
      }
      for (let i = 0; i < this.palmCrowns.length; i++) {
        const pc = this.palmCrowns[i];
        pc.obj.rotation.z = Math.sin(this.tourTime * 1.3 + pc.phaseOffset) * 0.045;
        pc.obj.rotation.x = Math.cos(this.tourTime * 1.0 + pc.phaseOffset) * 0.03;
      }
      for (let i = 0; i < this.vendorHeadRefs.length; i++) {
        const head = this.vendorHeadRefs[i];
        head.rotation.y = Math.sin(this.tourTime * 0.85 + i * 2.1) * 0.24;
        head.rotation.x = Math.sin(this.tourTime * 1.3 + i * 1.4) * 0.05;
      }
      for (let i = 0; i < this.manualBotActors.length; i++) {
        const bot = this.manualBotActors[i];
        bot.animPhase = this.tourTime + i * 1.35;
        bot.headGroup.rotation.y = Math.sin(bot.animPhase * 0.72) * 0.22;
        bot.headGroup.rotation.x = 0.22 + Math.sin(bot.animPhase * 1.15) * 0.06;
        bot.rightArm.rotation.x = Math.sin(bot.animPhase * 1.9) * 0.08;
      }
      for (let i = 0; i < this.manualXepeiroActors.length; i++) {
        const xp = this.manualXepeiroActors[i];
        xp.animPhase = this.tourTime + i * 1.75;
        xp.headGroup.rotation.y = Math.sin(xp.animPhase * 0.95) * 0.34;
        xp.headGroup.rotation.x = Math.sin(xp.animPhase * 1.2) * 0.08;
      }
      if (this.dustPoints && this.dustPositions) {
        for (let i = 0; i < this.dustPositions.length; i += 3) {
          this.dustPositions[i] += dt * 0.65;
          this.dustPositions[i + 2] += dt * 3.8;
          if (this.dustPositions[i] > 120) this.dustPositions[i] = -120;
          if (this.dustPositions[i + 2] > 160) this.dustPositions[i + 2] = -340;
        }
        this.dustPoints.geometry.attributes.position.needsUpdate = true;
      }
    }

    if (this.phase === 'title') {
      // Gentle airborne kite simulation during Title Tour
      stepKitePhysics(
        this.kitePhysics,
        this.player,
        {
          isPulling: false,
          reelInSteps: 0,
          letOutSteps: 0,
          titleTour: true,
        },
        this.tourTime,
        dt,
        surfaceHeightAt,
      );
      const npcSubsteps = this.isSoftwareGl ? 6 : 1;
      for (let sub = 0; sub < npcSubsteps; sub++) {
        if (sub > 0) this.tourTime += dt;
        if (this.botManager) {
          this.botManager.update(
            this.tourTime,
            dt,
            this.kitePhysics,
            this.physicalLine,
            'linha-comum',
            false,
            this.worldData.boxColliders,
            this.worldData.cylinderColliders,
            this.player,
            false,
            this.colliderQuery,
          );
        }
        this.hunterManager?.update(
          this.botManager?.getCutKiteStates() ?? [],
          dt,
          {
            elapsedTime: this.tourTime,
            boxColliders: this.worldData.boxColliders,
            cylinderColliders: this.worldData.cylinderColliders,
            colliderQuery: this.colliderQuery,
            onCutKiteCollected: (cutId) => {
              this.botManager?.markCutKiteCollected(cutId);
            },
          },
        );
      }
      this.syncKiteVisuals(dt, false);

      if (this.firstPersonRig) {
        this.firstPersonRig.rootGroup.visible = false;
      }
      if (Math.abs(this.camera.fov - 72) > 0.05) {
        this.camera.fov = 72;
        this.camera.updateProjectionMatrix();
      }
      // Smooth Live World Camera Tour framing Largo da Entrada, Favela hillside & Pedra Grande
      this.syncCameraForPhase();
    } else if (this.phase === 'playing') {
      // Keyboard + touch movement input
      const kFwd =
        (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
        (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
      const kStr =
        (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
        (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);

      const fwd = Math.max(-1, Math.min(1, kFwd + this.touchMoveY));
      const str = Math.max(-1, Math.min(1, kStr + this.touchMoveX));
      const sprint =
        this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
      const jumpPressed = this.jumpQueued || this.touchJumpQueued;
      const jumpHeld = this.heldKeys.has('Space') || this.touchJumpHeld;

      this.jumpQueued = false;
      this.touchJumpQueued = false;

      const equippedBikeSpec = this.bikeRideState.isRiding
        ? getEquippedBikeSpec(this.inventoryState)
        : null;

      if (this.bikeRideState.isRiding && equippedBikeSpec) {
        const bikeRes = stepFirstPersonBike(this.bikeRideState, {
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          yaw: this.player.yaw,
          dt,
          input: {
            throttle: fwd,
            steerInput: -str,
            sprint,
          },
          spec: equippedBikeSpec,
          surfaceHeightAt,
          boxColliders: this.worldData.boxColliders,
          cylinderColliders: this.worldData.cylinderColliders,
          worldBounds: WORLD_BOUNDS,
        });
        this.player.x = bikeRes.x;
        this.player.y = bikeRes.y;
        this.player.z = bikeRes.z;
        this.player.yaw = bikeRes.yaw;
        this.player.vx = -Math.sin(bikeRes.yaw) * this.bikeRideState.speedMps;
        this.player.vz = -Math.cos(bikeRes.yaw) * this.bikeRideState.speedMps;
        this.player.vy = 0;
        this.player.isGrounded = true;
        this.player.isSprinting = sprint;

        this.camera.position.set(
          this.player.x,
          this.player.y + PLAYER_EYE_HEIGHT + this.bikeRideState.cameraBobY,
          this.player.z,
        );
        this.camera.rotation.set(
          this.player.pitch,
          this.player.yaw,
          this.bikeRideState.cameraTiltRoll,
          'YXZ',
        );
      } else {
        if (this.bikeRideState.isRiding) {
          this.bikeRideState.isRiding = false;
        }
        const stepRes = stepPlayer(
          this.player,
          {
            forward: fwd,
            strafe: str,
            sprint,
            jumpPressed,
            jumpHeld,
          },
          dt,
          this.worldData.boxColliders,
          this.worldData.cylinderColliders,
        );

        if (stepRes.justJumped) this.audio.playJump();
        if (stepRes.justLanded) this.audio.playLand();
        if (stepRes.stepTrigger) {
          this.audio.playFootstep(this.getSurfaceAtPlayer(), this.player.isSprinting);
        }

        // First-person camera with subtle distance-synced walk bob
        const speedMag = Math.hypot(this.player.vx, this.player.vz);
        const bobAmp = this.player.isGrounded ? Math.min(1, speedMag / 5) * 0.042 : 0;
        const bobY = Math.sin(this.player.walkDistance * 3.6) * bobAmp;
        const bobX = Math.cos(this.player.walkDistance * 1.8) * bobAmp * 0.45;

        this.camera.position.set(
          this.player.x + Math.cos(this.player.yaw) * bobX,
          this.player.y + PLAYER_EYE_HEIGHT + bobY,
          this.player.z - Math.sin(this.player.yaw) * bobX,
        );
        this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
      }

      // Direct control: LMB/PUXAR pressed = Puxão, released = Desbique
      const isPulling = this.lmbDown || this.touchPullHeld;

      const wasPulling = this.kitePhysics.isPulling;
      const wasSpinning = this.kitePhysics.isSpinning;
      const wasDesbique = this.kitePhysics.desbiqueActive;

      this.reelInHoldTimer = Math.max(0, this.reelInHoldTimer - dt);

      const kiteRes = stepKitePhysics(
        this.kitePhysics,
        this.player,
        {
          isPulling,
          isSpinning: this.spinToggled,
          reelInSteps: this.reelInAccum,
          letOutSteps: this.letOutAccum,
        },
        this.tourTime,
        dt,
        surfaceHeightAt,
      );

      this.reelInAccum = 0;
      this.letOutAccum = 0;

      if (kiteRes.enteredDesbique) {
        this.audio.playDesbique();
      }

      // Check overhead power-wire contact while flying fast or pulling
      if (this.kitePhysics.mode === 'flying') {
        const kSpeed = Math.hypot(
          this.kitePhysics.vx,
          this.kitePhysics.vy,
          this.kitePhysics.vz,
        );
        if (
          (kSpeed > 4.5 || this.kitePhysics.isPulling) &&
          checkKitePowerWireContact(
            this.kitePhysics.x,
            this.kitePhysics.y,
            this.kitePhysics.z,
            this.powerWireSpans,
            0.5,
          )
        ) {
          this.handleLoseKite('wire');
        }
      }

      if (this.botManager) {
        const playerLineId = this.inventoryState.equippedLinhaId ?? 'linha-comum';
        const botRes = this.botManager.update(
          this.tourTime,
          dt,
          this.kitePhysics,
          this.physicalLine,
          playerLineId,
          true,
          this.worldData.boxColliders,
          this.worldData.cylinderColliders,
          this.player,
          this.reelInHoldTimer > 0,
          this.colliderQuery,
          this.rabiola,
        );
        this.processBotManagerStepResult(botRes);

        this.nearbyCutKiteName =
          this.botManager.findNearestCollectibleCutKite(this.player)?.kiteName ?? null;
        this.nearbyGrabbableLineKiteName =
          this.botManager.findNearestGrabbableTrailingLine(this.player)?.cutState.kiteName ?? null;
      }

      this.hunterManager?.update(
        this.botManager?.getCutKiteStates() ?? [],
        dt,
        {
          elapsedTime: this.tourTime,
          boxColliders: this.worldData.boxColliders,
          cylinderColliders: this.worldData.cylinderColliders,
          colliderQuery: this.colliderQuery,
          onCutKiteCollected: (cutId) => {
            this.botManager?.markCutKiteCollected(cutId);
          },
        },
      );

      const npcExtraSubsteps = this.isSoftwareGl ? 5 : 0;
      for (let sub = 0; sub < npcExtraSubsteps; sub++) {
        this.tourTime += dt;
        if (this.botManager) {
          const playerLineId = this.inventoryState.equippedLinhaId ?? 'linha-comum';
          const subRes = this.botManager.update(
            this.tourTime,
            dt,
            this.kitePhysics,
            this.physicalLine,
            playerLineId,
            true,
            this.worldData.boxColliders,
            this.worldData.cylinderColliders,
            this.player,
            this.reelInHoldTimer > 0,
            this.colliderQuery,
            this.rabiola,
          );
          this.processBotManagerStepResult(subRes);
        }
        this.hunterManager?.update(
          this.botManager?.getCutKiteStates() ?? [],
          dt,
          {
            elapsedTime: this.tourTime,
            boxColliders: this.worldData.boxColliders,
            cylinderColliders: this.worldData.cylinderColliders,
            colliderQuery: this.colliderQuery,
            onCutKiteCollected: (cutId) => {
              this.botManager?.markCutKiteCollected(cutId);
            },
          },
        );
      }

      const prevZoom = this.cameraZoom.currentZoom;
      stepCameraZoom(
        this.cameraZoom,
        {
          zoomInHeld: this.heldKeys.has('KeyQ'),
          zoomOutHeld: this.heldKeys.has('KeyX'),
        },
        Math.min(rawDt, 0.35),
      );

      this.syncKiteVisuals(dt, false);

      this.audio.updateReelAudio(
        this.kitePhysics.mode === 'flying' ? this.kitePhysics.reelVelocity : 0,
        Boolean(this.physicalLine?.sim.isRetracting),
        dt,
      );

      // Smooth Zoom camera FOV transition (1x = 72° up to 3x = ~27.1°)
      const targetFov = zoomMultiplierToFovDeg(
        this.cameraZoom.currentZoom,
        BASE_CAMERA_FOV_DEG,
      );
      if (Math.abs(targetFov - this.camera.fov) > 0.02) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
      if (Math.abs(this.cameraZoom.currentZoom - prevZoom) > 0.01) {
        this.pushHudSnapshot();
      }

      if (
        kiteRes.enteredDesbique ||
        kiteRes.enteredPuxao ||
        wasPulling !== this.kitePhysics.isPulling ||
        wasSpinning !== this.kitePhysics.isSpinning ||
        wasDesbique !== this.kitePhysics.desbiqueActive
      ) {
        this.pushHudSnapshot(true);
      }

      if (this.kiteHintTimer > 0) {
        this.kiteHintTimer -= dt;
        if (this.kiteHintTimer <= 0) {
          this.kiteHintText = null;
          this.kiteHintTimer = 0;
        }
      }

      // Throttle HUD updates to <= 8Hz and only on value changes
      this.hudTimer += dt * (1 + npcExtraSubsteps);
      if (this.hudTimer >= 0.12) {
        this.hudTimer = 0;
        this.pushHudSnapshot();
      }
    } else if (this.phase === 'editor') {
      // Free-fly camera movement for F10 Map Editor
      const kFwd =
        (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
        (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
      const kStr =
        (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0) -
        (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0);
      const kVert =
        (this.heldKeys.has('Space') || this.heldKeys.has('KeyE') ? 1 : 0) -
        (this.heldKeys.has('KeyC') || this.heldKeys.has('KeyQ') ? 1 : 0);
      const sprint =
        this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');
      const speed = sprint ? 52 : 20;

      if (kFwd !== 0 || kStr !== 0 || kVert !== 0) {
        const sinY = Math.sin(this.editorCam.yaw);
        const cosY = Math.cos(this.editorCam.yaw);
        const cosP = Math.cos(this.editorCam.pitch);
        const sinP = Math.sin(this.editorCam.pitch);
        // Include pitch in forward flight so looking down/up flies smoothly toward target
        const fx = -sinY * cosP;
        const fy = sinP;
        const fz = -cosY * cosP;
        const rx = cosY;
        const rz = -sinY;

        this.editorCam.x = Math.max(
          -620,
          Math.min(620, this.editorCam.x + (fx * kFwd + rx * kStr) * speed * dt),
        );
        this.editorCam.z = Math.max(
          -620,
          Math.min(620, this.editorCam.z + (fz * kFwd + rz * kStr) * speed * dt),
        );
        const minY = terrainHeightAt(this.editorCam.x, this.editorCam.z) + 1.4;
        this.editorCam.y = Math.max(
          minY,
          Math.min(260, this.editorCam.y + (fy * kFwd + kVert) * speed * dt),
        );
      }

      if (this.firstPersonRig) {
        this.firstPersonRig.rootGroup.visible = false;
      }
      this.syncCameraForPhase();
    }

    if (this.phase === 'playing') {
      this.syncShadowFocus(this.player.x, this.player.y + 4, this.player.z - 8);
    } else if (this.phase === 'editor') {
      this.syncShadowFocus(this.editorCam.x, Math.max(0, this.editorCam.y - 18), this.editorCam.z - 16);
    } else {
      this.syncShadowFocus(0, 18, -32);
    }

    this.renderFrame();
    this.scheduleNextTick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('contextmenu', this.onWindowContextMenu);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);

    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.resizeObserver?.disconnect();

    this.exitPointerLock();
    this.audio.dispose();
    this.disposeSceneAssets?.();
    this.gtaoPass?.dispose();
    this.smaaPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
