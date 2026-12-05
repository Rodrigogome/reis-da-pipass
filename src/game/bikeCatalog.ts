export type BikeId = 'bmx-bairro' | 'barra-forte' | 'mtb-morro' | 'speed-10';

export interface BikeModelSpec {
  id: BikeId;
  name: string;
  subtitle: string;
  priceCoins: number;
  maxSpeedMps: number;
  accelMps2: number;
  brakeDecelMps2: number;
  turnRateRad: number;
  climbPower: number; // 0.7..1.15 uphill retention
  frameColor: string;
  accentColor: string;
  gripColor: string;
  stemColor: string;
  speedRating: number; // 1..5
  climbRating: number; // 1..5
  agilityRating: number; // 1..5
}

export const BIKE_CATALOG: Record<BikeId, BikeModelSpec> = {
  'bmx-bairro': {
    id: 'bmx-bairro',
    name: 'Caloi Cross BMX',
    subtitle: 'Ágil nas esquinas, perfeita pra correr atrás de pipa voada no bairro.',
    priceCoins: 120,
    maxSpeedMps: 9.2, // ~33 km/h
    accelMps2: 7.4,
    brakeDecelMps2: 14.5,
    turnRateRad: 2.35,
    climbPower: 0.85,
    frameColor: '#2563EB',
    accentColor: '#FACC15',
    gripColor: '#1E293B',
    stemColor: '#CBD5E1',
    speedRating: 3,
    climbRating: 3,
    agilityRating: 5,
  },
  'barra-forte': {
    id: 'barra-forte',
    name: 'Monark Barra Forte',
    subtitle: 'Clássica de ferro, guidão cromado largo e estabilidade de sobra.',
    priceCoins: 240,
    maxSpeedMps: 10.2, // ~37 km/h
    accelMps2: 6.4,
    brakeDecelMps2: 13.5,
    turnRateRad: 1.95,
    climbPower: 0.82,
    frameColor: '#DC2626',
    accentColor: '#F8FAFC',
    gripColor: '#292524',
    stemColor: '#E2E8F0',
    speedRating: 4,
    climbRating: 3,
    agilityRating: 3,
  },
  'mtb-morro': {
    id: 'mtb-morro',
    name: 'MTB Morro Aro 29',
    subtitle: 'Suspensão forte e marcha leve pra subir a ladeira da favela sem cansar.',
    priceCoins: 390,
    maxSpeedMps: 11.4, // ~41 km/h
    accelMps2: 7.9,
    brakeDecelMps2: 16.0,
    turnRateRad: 2.15,
    climbPower: 1.12,
    frameColor: '#16A34A',
    accentColor: '#38BDF8',
    gripColor: '#111827',
    stemColor: '#334155',
    speedRating: 4,
    climbRating: 5,
    agilityRating: 4,
  },
  'speed-10': {
    id: 'speed-10',
    name: 'Speed Relâmpago 10',
    subtitle: 'Quadro leve de alumínio com a maior velocidade final de todo o mapa.',
    priceCoins: 560,
    maxSpeedMps: 12.8, // ~46 km/h
    accelMps2: 8.6,
    brakeDecelMps2: 16.5,
    turnRateRad: 2.05,
    climbPower: 0.96,
    frameColor: '#EAB308',
    accentColor: '#0F172A',
    gripColor: '#0F172A',
    stemColor: '#94A3B8',
    speedRating: 5,
    climbRating: 4,
    agilityRating: 4,
  },
};

export const BIKE_SHOP_ORDER: BikeId[] = [
  'bmx-bairro',
  'barra-forte',
  'mtb-morro',
  'speed-10',
];

export function isValidBikeId(id: string | null | undefined): id is BikeId {
  return Boolean(id && id in BIKE_CATALOG);
}

export function getBikeSpec(id: string | null | undefined): BikeModelSpec {
  if (id && isValidBikeId(id)) {
    return BIKE_CATALOG[id];
  }
  return BIKE_CATALOG['bmx-bairro'];
}

export function getBikeShopList(): BikeModelSpec[] {
  return BIKE_SHOP_ORDER.map((id) => BIKE_CATALOG[id]);
}
