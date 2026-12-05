import {
  BIKE_CATALOG,
  getBikeSpec,
  isValidBikeId,
  type BikeId,
  type BikeModelSpec,
} from './bikeCatalog';
import {
  cloneCustomization,
  createDefaultCustomizationForModel,
  isFrameEditableModel,
  type KiteCustomizationConfig,
  type KiteModelId,
} from './kiteCustomization';
import { WHITE_LINE_TUBE_IMAGE_URL } from './kiteThumbnail';

export type InventoryTabId = 'pipas' | 'raias' | 'carretilhas' | 'linhas' | 'rabiolas';

export interface KiteCatalogSpec {
  modelId: KiteModelId;
  name: string;
  category: 'pipas' | 'raias';
  price: number;
  imageUrl: string;
  description: string;
  hasRabiola: boolean;
  baseRabiolaMeters: number;
  maxExtraRabiolaMeters: number;
  frameEditable: boolean;
}

export const KITE_CATALOG: Record<KiteModelId, KiteCatalogSpec> = {
  peixinho: {
    modelId: 'peixinho',
    name: 'Peixinho Azul',
    category: 'pipas',
    price: 15,
    imageUrl: '/assets/aistudio/PEIXINHO_d691152d.webp',
    description:
      'Peixinho clássico azul com corte ágil e rabiola. Varetas fixas na parte de trás e frente só no papel.',
    hasRabiola: true,
    baseRabiolaMeters: 5,
    maxExtraRabiolaMeters: 10,
    frameEditable: false,
  },
  raia: {
    modelId: 'raia',
    name: 'Raia Verde',
    category: 'raias',
    price: 30,
    imageUrl: '/assets/aistudio/raia_verde_c219ed18.webp',
    description:
      'Raia verde de porte maior, rápida e sem rabiola. Varetas traseiras fixas e visual liso na frente.',
    hasRabiola: false,
    baseRabiolaMeters: 0,
    maxExtraRabiolaMeters: 0,
    frameEditable: false,
  },
  flechinha: {
    modelId: 'flechinha',
    name: 'Flechinha',
    category: 'pipas',
    price: 25,
    imageUrl: '/assets/aistudio/FLEXINHA_9da1cc45.webp',
    description:
      'Modelo flechinha em formato afilado com rabiola. Varetas somente atrás e frente limpa para personalizar.',
    hasRabiola: true,
    baseRabiolaMeters: 6,
    maxExtraRabiolaMeters: 10,
    frameEditable: false,
  },
  tradicional: {
    modelId: 'tradicional',
    name: 'Pipa Tradicional 60×40',
    category: 'pipas',
    price: 20,
    imageUrl: '/assets/aistudio/pipa_3b13964b.webp',
    description:
      'Pipa brasileira clássica de 3 varetas. Permite modificar varetas, bico e seda na oficina.',
    hasRabiola: true,
    baseRabiolaMeters: 10,
    maxExtraRabiolaMeters: 10,
    frameEditable: true,
  },
};

export const SHOP_CATALOG_ORDER: KiteModelId[] = [
  'raia',
  'peixinho',
  'flechinha',
  'tradicional',
];

export interface OwnedKiteItem {
  instanceId: string;
  modelId: KiteModelId;
  name: string;
  extraRabiolaMeters: number;
  customization: KiteCustomizationConfig;
  capturedCutId?: string;
}

export interface OwnedGearItem {
  id: string;
  category: 'carretilhas' | 'linhas';
  name: string;
  subtitle: string;
  imageUrl: string;
}

export interface InventoryState {
  coins: number;
  kites: OwnedKiteItem[];
  gear: OwnedGearItem[];
  ownedBikes: BikeId[];
  equippedBikeId: BikeId | null;
  equippedKiteInstanceId: string | null;
  equippedCarretilhaId: string;
  equippedLinhaId: string;
  maxSlots: number;
}

let itemSeq = 1;

export function createInitialInventoryState(): InventoryState {
  return {
    coins: 150,
    kites: [
      {
        instanceId: 'starter-peixinho-1',
        modelId: 'peixinho',
        name: KITE_CATALOG.peixinho.name,
        extraRabiolaMeters: 0,
        customization: createDefaultCustomizationForModel('peixinho'),
      },
    ],
    gear: [
      {
        id: 'carretilha-vermelha',
        category: 'carretilhas',
        name: 'Carretilha Vermelha 5 Furos',
        subtitle: 'Giro suave com freio de polegar',
        imageUrl: '/assets/aistudio/CARRETEL_9a91b836.webp',
      },
      {
        id: 'linha-pura-55',
        category: 'linhas',
        name: 'Linha Pura Branca 55m',
        subtitle: 'Tubinho fio 10 equilibrado para desbique',
        imageUrl: WHITE_LINE_TUBE_IMAGE_URL,
      },
    ],
    ownedBikes: [],
    equippedBikeId: null,
    // Player always starts without an equipped kite and without flying automatically
    equippedKiteInstanceId: null,
    equippedCarretilhaId: 'carretilha-vermelha',
    equippedLinhaId: 'linha-pura-55',
    maxSlots: 100,
  };
}

export function cloneInventoryState(state: InventoryState): InventoryState {
  return {
    coins: state.coins,
    kites: state.kites.map((k) => ({
      ...k,
      customization: cloneCustomization(k.customization),
    })),
    gear: state.gear.map((g) => ({ ...g })),
    ownedBikes: [...state.ownedBikes],
    equippedBikeId: state.equippedBikeId,
    equippedKiteInstanceId: state.equippedKiteInstanceId,
    equippedCarretilhaId: state.equippedCarretilhaId,
    equippedLinhaId: state.equippedLinhaId,
    maxSlots: state.maxSlots,
  };
}

export function getInventoryTotalCount(state: InventoryState): number {
  return state.kites.length + state.gear.length;
}

export function getEquippedBikeSpec(state: InventoryState): BikeModelSpec | null {
  if (!state.equippedBikeId || !state.ownedBikes.includes(state.equippedBikeId)) {
    return null;
  }
  return getBikeSpec(state.equippedBikeId);
}

export interface BuyBikeResult {
  state: InventoryState;
  boughtBikeId: BikeId | null;
  error: string | null;
}

export function buyBikeFromShop(state: InventoryState, bikeId: BikeId): BuyBikeResult {
  const spec = BIKE_CATALOG[bikeId];
  if (!spec) {
    return { state, boughtBikeId: null, error: 'Bicicleta inválida.' };
  }
  if (state.ownedBikes.includes(bikeId)) {
    return {
      state: { ...state, equippedBikeId: bikeId },
      boughtBikeId: bikeId,
      error: null,
    };
  }
  if (state.coins < spec.priceCoins) {
    return { state, boughtBikeId: null, error: 'Moedas insuficientes.' };
  }
  return {
    state: {
      ...state,
      coins: state.coins - spec.priceCoins,
      ownedBikes: [...state.ownedBikes, bikeId],
      equippedBikeId: bikeId,
    },
    boughtBikeId: bikeId,
    error: null,
  };
}

export function equipBike(state: InventoryState, bikeId: BikeId): InventoryState {
  if (!state.ownedBikes.includes(bikeId)) return state;
  return {
    ...state,
    equippedBikeId: bikeId,
  };
}

export function getEquippedKite(state: InventoryState): OwnedKiteItem | null {
  if (!state.equippedKiteInstanceId) return null;
  return state.kites.find((k) => k.instanceId === state.equippedKiteInstanceId) ?? null;
}

export function kiteHasRabiola(modelId: KiteModelId): boolean {
  return KITE_CATALOG[modelId].hasRabiola;
}

export function getBaseRabiolaMeters(modelId: KiteModelId): number {
  return KITE_CATALOG[modelId].baseRabiolaMeters;
}

export function getEffectiveRabiolaMeters(item: OwnedKiteItem): number {
  const spec = KITE_CATALOG[item.modelId];
  if (!spec.hasRabiola) return 0;
  return spec.baseRabiolaMeters + Math.max(0, item.extraRabiolaMeters);
}

export function getNextRabiolaMeters(item: OwnedKiteItem): number | null {
  const spec = KITE_CATALOG[item.modelId];
  if (!spec.hasRabiola) return null;
  if (item.extraRabiolaMeters >= spec.maxExtraRabiolaMeters) return null;
  return getEffectiveRabiolaMeters(item) + 1;
}

export function equipKite(state: InventoryState, instanceId: string): InventoryState {
  const exists = state.kites.some((k) => k.instanceId === instanceId);
  if (!exists) return state;
  return {
    ...state,
    equippedKiteInstanceId: instanceId,
  };
}

export function unequipKite(state: InventoryState): InventoryState {
  if (state.equippedKiteInstanceId === null) return state;
  return {
    ...state,
    equippedKiteInstanceId: null,
  };
}

export function detachLostKiteFromInventory(
  state: InventoryState,
  instanceId: string,
): InventoryState {
  const exists = state.kites.some((k) => k.instanceId === instanceId);
  if (!exists) return state;
  return {
    ...state,
    kites: state.kites.filter((k) => k.instanceId !== instanceId),
    equippedKiteInstanceId:
      state.equippedKiteInstanceId === instanceId ? null : state.equippedKiteInstanceId,
  };
}

export function equipGearItem(state: InventoryState, gearId: string): InventoryState {
  const item = state.gear.find((g) => g.id === gearId);
  if (!item) return state;
  if (item.category === 'carretilhas') {
    return { ...state, equippedCarretilhaId: item.id };
  }
  return { ...state, equippedLinhaId: item.id };
}

export interface BuyKiteResult {
  state: InventoryState;
  boughtItem: OwnedKiteItem | null;
  error: string | null;
}

export function buyKiteFromShop(
  state: InventoryState,
  modelId: KiteModelId,
  customInstanceId?: string,
): BuyKiteResult {
  const spec = KITE_CATALOG[modelId];
  if (!spec) {
    return { state, boughtItem: null, error: 'Modelo inválido.' };
  }
  if (getInventoryTotalCount(state) >= state.maxSlots) {
    return { state, boughtItem: null, error: 'Inventário cheio.' };
  }
  if (state.coins < spec.price) {
    return { state, boughtItem: null, error: 'Moedas insuficientes.' };
  }

  const instanceId = customInstanceId ?? `${modelId}-${Date.now()}-${itemSeq++}`;
  const boughtItem: OwnedKiteItem = {
    instanceId,
    modelId,
    name: spec.name,
    extraRabiolaMeters: 0,
    customization: createDefaultCustomizationForModel(modelId),
  };

  return {
    state: {
      ...state,
      coins: state.coins - spec.price,
      kites: [...state.kites, boughtItem],
    },
    boughtItem,
    error: null,
  };
}

export interface AddCapturedKiteInput {
  cutId: string;
  modelId: KiteModelId;
  name?: string;
  extraRabiolaMeters?: number;
  customization: KiteCustomizationConfig;
}

export interface AddCapturedKiteResult {
  state: InventoryState;
  addedItem: OwnedKiteItem | null;
  alreadyCollected: boolean;
  error: string | null;
}

/**
 * Adds a cut bot kite recovered from the map directly into the player's inventory.
 * Guarantees the exact same cutId can never be collected more than once.
 */
export function addCapturedKiteToInventory(
  state: InventoryState,
  captured: AddCapturedKiteInput,
): AddCapturedKiteResult {
  if (!captured.cutId) {
    return {
      state,
      addedItem: null,
      alreadyCollected: false,
      error: 'ID de pipa inválido.',
    };
  }
  if (state.kites.some((k) => k.capturedCutId === captured.cutId)) {
    return {
      state,
      addedItem: null,
      alreadyCollected: true,
      error: 'Esta pipa já foi coletada.',
    };
  }
  if (getInventoryTotalCount(state) >= state.maxSlots) {
    return {
      state,
      addedItem: null,
      alreadyCollected: false,
      error: 'Inventário cheio.',
    };
  }

  const spec = KITE_CATALOG[captured.modelId];
  const cloned = cloneCustomization(captured.customization);
  cloned.modelId = captured.modelId;

  const addedItem: OwnedKiteItem = {
    instanceId: `captured-${captured.modelId}-${Date.now()}-${itemSeq++}`,
    modelId: captured.modelId,
    name: captured.name || spec.name,
    extraRabiolaMeters: spec.hasRabiola
      ? Math.max(0, Math.min(spec.maxExtraRabiolaMeters, Math.floor(captured.extraRabiolaMeters ?? 0)))
      : 0,
    customization: cloned,
    capturedCutId: captured.cutId,
  };

  return {
    state: {
      ...state,
      kites: [...state.kites, addedItem],
    },
    addedItem,
    alreadyCollected: false,
    error: null,
  };
}

export interface AddRabiolaResult {
  state: InventoryState;
  added: boolean;
  newTotalMeters: number;
}

export function addRabiolaMeter(
  state: InventoryState,
  instanceId: string,
): AddRabiolaResult {
  const idx = state.kites.findIndex((k) => k.instanceId === instanceId);
  if (idx < 0) {
    return { state, added: false, newTotalMeters: 0 };
  }
  const target = state.kites[idx];
  const spec = KITE_CATALOG[target.modelId];

  // Raia has NO rabiola and must never receive rabiola length
  if (!spec.hasRabiola) {
    return { state, added: false, newTotalMeters: 0 };
  }

  if (target.extraRabiolaMeters >= spec.maxExtraRabiolaMeters) {
    return { state, added: false, newTotalMeters: getEffectiveRabiolaMeters(target) };
  }

  const updated: OwnedKiteItem = {
    ...target,
    extraRabiolaMeters: target.extraRabiolaMeters + 1,
  };
  const nextKites = [...state.kites];
  nextKites[idx] = updated;

  return {
    state: {
      ...state,
      kites: nextKites,
    },
    added: true,
    newTotalMeters: getEffectiveRabiolaMeters(updated),
  };
}

export function updateOwnedKiteCustomization(
  state: InventoryState,
  instanceId: string,
  nextConfig: KiteCustomizationConfig,
): InventoryState {
  const idx = state.kites.findIndex((k) => k.instanceId === instanceId);
  if (idx < 0) return state;

  const target = state.kites[idx];
  const cloned = cloneCustomization(nextConfig);
  cloned.modelId = target.modelId;

  // Enforce fixed stick structure & position on Peixinho, Raia, and Flechinha
  if (!isFrameEditableModel(target.modelId)) {
    cloned.frame = cloneCustomization(target.customization).frame;
  }

  const nextKites = [...state.kites];
  nextKites[idx] = {
    ...target,
    customization: cloned,
  };

  return {
    ...state,
    kites: nextKites,
  };
}

const INVENTORY_STORAGE_KEY = 'rei_da_pipa_inventory_v2';

export function loadSavedInventory(): InventoryState {
  const def = createInitialInventoryState();
  if (typeof window === 'undefined' || !window.localStorage) {
    return def;
  }
  try {
    const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<InventoryState>;
    if (!parsed || !Array.isArray(parsed.kites) || parsed.kites.length === 0) {
      return def;
    }

    const kites: OwnedKiteItem[] = parsed.kites
      .filter((k) => k && typeof k.instanceId === 'string' && k.modelId in KITE_CATALOG)
      .map((k) => {
        const spec = KITE_CATALOG[k.modelId];
        const baseCustom = createDefaultCustomizationForModel(k.modelId);
        const rawCustom = k.customization;
        const customization: KiteCustomizationConfig = rawCustom
          ? {
              modelId: k.modelId,
              useClassicSilk: rawCustom.useClassicSilk ?? true,
              silkBaseColor:
                typeof rawCustom.silkBaseColor === 'string'
                  ? rawCustom.silkBaseColor
                  : baseCustom.silkBaseColor,
              frame: isFrameEditableModel(k.modelId) && rawCustom.frame
                ? {
                    presetId: rawCustom.frame.presetId || baseCustom.frame.presetId,
                    bicoSizeCm: Number(rawCustom.frame.bicoSizeCm ?? baseCustom.frame.bicoSizeCm),
                    spine: { ...baseCustom.frame.spine, ...(rawCustom.frame.spine || {}) },
                    upper: { ...baseCustom.frame.upper, ...(rawCustom.frame.upper || {}) },
                    lower: { ...baseCustom.frame.lower, ...(rawCustom.frame.lower || {}) },
                  }
                : baseCustom.frame,
              shapes: Array.isArray(rawCustom.shapes)
                ? rawCustom.shapes.map((s, i) => ({
                    id: typeof s.id === 'string' ? s.id : `shape-${i}`,
                    kind: s.kind || 'band',
                    color: typeof s.color === 'string' ? s.color : '#ef4444',
                    x: Number(s.x ?? 0),
                    y: Number(s.y ?? 0),
                    scale: Number(s.scale ?? 1),
                    width: Number(s.width ?? 0.6),
                    height: Number(s.height ?? 0.3),
                    rotationDeg: Number(s.rotationDeg ?? 0),
                  }))
                : [],
            }
          : baseCustom;

        return {
          instanceId: k.instanceId,
          modelId: k.modelId,
          name: typeof k.name === 'string' ? k.name : spec.name,
          extraRabiolaMeters: spec.hasRabiola
            ? Math.max(0, Math.min(spec.maxExtraRabiolaMeters, Math.floor(Number(k.extraRabiolaMeters ?? 0))))
            : 0,
          customization,
          ...(typeof k.capturedCutId === 'string' ? { capturedCutId: k.capturedCutId } : {}),
        };
      });

    if (kites.length === 0) return def;

    const ownedBikes: BikeId[] = Array.isArray(parsed.ownedBikes)
      ? Array.from(new Set(parsed.ownedBikes.filter((id): id is BikeId => isValidBikeId(id))))
      : [];
    const equippedBikeId: BikeId | null =
      isValidBikeId(parsed.equippedBikeId) && ownedBikes.includes(parsed.equippedBikeId)
        ? parsed.equippedBikeId
        : ownedBikes[0] ?? null;

    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : def.coins,
      kites,
      gear: def.gear,
      ownedBikes,
      equippedBikeId,
      // Requirement: Player spawns on the map without any equipped/flying kite
      equippedKiteInstanceId: null,
      equippedCarretilhaId:
        typeof parsed.equippedCarretilhaId === 'string'
          ? parsed.equippedCarretilhaId
          : def.equippedCarretilhaId,
      equippedLinhaId:
        typeof parsed.equippedLinhaId === 'string'
          ? parsed.equippedLinhaId
          : def.equippedLinhaId,
      maxSlots: def.maxSlots,
    };
  } catch {
    return def;
  }
}

export function saveInventoryToStorage(state: InventoryState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
