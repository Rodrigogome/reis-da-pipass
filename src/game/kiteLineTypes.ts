export interface LineTypeSpec {
  id: string;
  name: string;
  cutPower: number; // Cutting power during cruzo (higher = cuts opponent faster)
  durability: number; // Resistance against being cut (higher = takes longer to sever)
  frictionGrip: number; // Line-on-line bite / snag friction in cruzo
  colorHex: number;
}

/**
 * Extensible line registry prepared for future line upgrades/shop.
 * Note: Line shop UI is intentionally omitted until a future update.
 */
export const LINE_TYPE_CATALOG: Record<string, LineTypeSpec> = {
  'linha-comum': {
    id: 'linha-comum',
    name: 'Linha Comum Fio 10',
    cutPower: 0.72,
    durability: 0.85,
    frictionGrip: 0.88,
    colorHex: 0xf8fafc,
  },
  'linha-pura-55': {
    id: 'linha-pura-55',
    name: 'Linha Pura Branca 55m',
    cutPower: 1.05,
    durability: 1.08,
    frictionGrip: 1.0,
    colorHex: 0xffffff,
  },
  'linha-encerada': {
    id: 'linha-encerada',
    name: 'Linha Encerada',
    cutPower: 1.25,
    durability: 1.25,
    frictionGrip: 1.15,
    colorHex: 0xfef3c7,
  },
  'linha-chilena': {
    id: 'linha-chilena',
    name: 'Linha Chilena',
    cutPower: 1.7,
    durability: 1.55,
    frictionGrip: 1.4,
    colorHex: 0xe0f2fe,
  },
  'linha-indiana': {
    id: 'linha-indiana',
    name: 'Linha Indiana',
    cutPower: 1.95,
    durability: 1.8,
    frictionGrip: 1.5,
    colorHex: 0xfde68a,
  },
};

export function getLineTypeSpec(lineId?: string | null): LineTypeSpec {
  if (lineId && LINE_TYPE_CATALOG[lineId]) {
    return LINE_TYPE_CATALOG[lineId];
  }
  return LINE_TYPE_CATALOG['linha-pura-55'];
}

export interface LineDuelRateInput {
  playerLineId: string;
  botLineId: string;
  playerTension: number; // 0..1
  botTension: number; // 0..1
  playerPulling: boolean;
  botPulling: boolean;
  relativeSlideSpeed: number; // m/s at crossing point
  botDurabilityMult?: number; // <1 when bot rabiola is snagged (easier cut), 1.0 normal
}

export interface LineDuelRates {
  botDamagePerSec: number;
  playerDamagePerSec: number;
}

/**
 * Computes abrasion / cutting rates (damage per second, 1.0 = severed)
 * for both crossed lines based on line types, tension, pull state, and sawing speed.
 */
export function computeLineDuelRates(input: LineDuelRateInput): LineDuelRates {
  const pSpec = getLineTypeSpec(input.playerLineId);
  const bSpec = getLineTypeSpec(input.botLineId);

  const slideFactor = 0.65 + Math.min(2.2, input.relativeSlideSpeed * 0.24);
  const tensionClampP = Math.max(0.1, Math.min(1, input.playerTension));
  const tensionClampB = Math.max(0.1, Math.min(1, input.botTension));

  // Pulling saws faster against the opposing line; an over-taut stationary target stretches thinner
  const playerAttack =
    (input.playerPulling ? 1.48 : 0.78) * (0.72 + tensionClampP * 0.55) * slideFactor;
  const botAttack =
    (input.botPulling ? 1.25 : 0.65) * (0.7 + tensionClampB * 0.48) * slideFactor;

  const baseRate = 0.34; // ~1.4s - 3.2s depending on line type & maneuvers
  const botDurability = Math.max(
    0.25,
    bSpec.durability * (input.botDurabilityMult ?? 1.0),
  );
  const botDamagePerSec =
    (baseRate * pSpec.cutPower * pSpec.frictionGrip * playerAttack) /
    botDurability;
  const playerDamagePerSec =
    (baseRate * 0.78 * bSpec.cutPower * bSpec.frictionGrip * botAttack) /
    Math.max(0.35, pSpec.durability);

  return {
    botDamagePerSec,
    playerDamagePerSec,
  };
}
