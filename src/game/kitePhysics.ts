import type { PlayerState } from './types';

export type KiteFlightMode = 'flying' | 'stowed' | 'lost';

export interface KitePhysicsState {
  mode: KiteFlightMode;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  lineLength: number;
  targetLineLength: number;
  letOutSlack: number;
  reelVelocity: number; // + = reeling in (m/s), - = letting out (m/s)
  tension: number; // 0..1 normalized line tension
  wingFlex: number; // 0..1 bamboo & silk flex during puxão
  windX: number;
  windY: number;
  windZ: number;
  windSpeedKmh: number;

  // Bico orientation & angular physics (0 = upright, +/- = diagonal, +/-PI = nose down)
  bicoAngle: number;
  bicoAngVel: number;
  bicoDirX: number;
  bicoDirY: number;
  bicoDirZ: number;

  // Desbique state (LMB released: slack line) & Spin state (RMB click toggle)
  desbiqueActive: boolean;
  isSpinning: boolean;
  desbiqueSlack: number; // meters of line folga when released
  desbiqueSide: number; // -1 or +1 spin direction
  desbiquePulse: number; // 0..1 decaying wave feedback for rabiola

  // Puxão state (LMB pressed: bico locked + taut line + acceleration along bico)
  isPulling: boolean;
  lockedBicoAngle: number;
  lockedTrimYaw: number;
  diagonalTrimYaw: number;

  // Lost-kite drift timer
  lostTimer: number;

  // Optional per-kite line bounds (used when flying a cut kite by its remaining trailing piece)
  maxLineLength?: number | null;
  minLineLength?: number | null;
}

export interface KiteControlInput {
  isPulling: boolean; // LMB held / mobile PUXAR held (false = Desbique when in playing)
  isSpinning?: boolean; // RMB 1-click toggle: true = spin bico, false = stop & smoothly return upright
  reelInSteps: number; // mouse wheel down / mobile -LINHA
  letOutSteps: number; // mouse wheel up
  titleTour?: boolean; // calm upright hover during title screen tour
}

export const KITE_PHYSICS_CONSTANTS = {
  minLineLength: 3.5,
  maxLineLength: 1000.0,
  initialLineLength: 15.5,
  collectMaxDistance: 10.5,
  gravity: 5.8,
  mass: 0.35,
  airDrag: 1.24,
  reelStepMeters: 2.05,
  reelRateMetersPerSec: 18.0,
  letOutRateMetersPerSec: 15.0,
  reelDistanceBoostSlope: 1.55,
  reelDistanceBoostThreshold: 3.2,
  reelMaxDistanceBoost: 72.0,
  reelPullGain: 2.35,
  reelPullMaxAccel: 30.0,
  desbiqueSlackMeters: 0.68,
  desbiqueSpinSpeedRad: 5.75, // ~330 deg/s crisp agile bico rotation for duel maneuvers
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Computes the world-space unit vector of the kite's bico (local +Y axis)
 * under Three.js Euler(pitch, yaw, roll, 'YXZ').
 */
export function computeBicoWorldDir(
  yaw: number,
  pitch: number,
  roll: number,
): { x: number; y: number; z: number } {
  const sinR = Math.sin(roll);
  const cosR = Math.cos(roll);
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  const lx = -sinR;
  const ly = cosR * cosP;
  const lz = cosR * sinP;

  const x = lx * cosY + lz * sinY;
  const y = ly;
  const z = -lx * sinY + lz * cosY;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

export function getPlayerHandPosition(player: PlayerState): { x: number; y: number; z: number } {
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  return {
    x: player.x - sinY * 0.45 + cosY * 0.28,
    y: player.y + 1.32,
    z: player.z - cosY * 0.45 - sinY * 0.28,
  };
}

export function createInitialKiteState(player: PlayerState): KitePhysicsState {
  const hand = getPlayerHandPosition(player);
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  const dist = KITE_PHYSICS_CONSTANTS.initialLineLength;
  const horizDist = dist * 0.82;
  const heightOffset = dist * 0.52;

  const initYaw = player.yaw + 0.14;
  const initPitch = 0.28;
  const initBicoAngle = 0.05;
  const initRoll = -initBicoAngle;
  const bicoDir = computeBicoWorldDir(initYaw, initPitch, initRoll);

  return {
    mode: 'flying',
    x: hand.x - sinY * horizDist,
    y: hand.y + heightOffset,
    z: hand.z - cosY * horizDist,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: initYaw,
    pitch: initPitch,
    roll: initRoll,
    lineLength: dist,
    targetLineLength: dist,
    letOutSlack: 0,
    reelVelocity: 0,
    tension: 0.22,
    wingFlex: 0,
    windX: 1.2,
    windY: 0.4,
    windZ: 7.2,
    windSpeedKmh: 26,
    bicoAngle: initBicoAngle,
    bicoAngVel: 0,
    bicoDirX: bicoDir.x,
    bicoDirY: bicoDir.y,
    bicoDirZ: bicoDir.z,
    desbiqueActive: false,
    isSpinning: false,
    desbiqueSlack: 0,
    desbiqueSide: 1,
    desbiquePulse: 0,
    isPulling: false,
    lockedBicoAngle: initBicoAngle,
    lockedTrimYaw: 0.14,
    diagonalTrimYaw: 0.14,
    lostTimer: 0,
    maxLineLength: null,
    minLineLength: null,
  };
}

export function canCollectKite(kite: KitePhysicsState, player: PlayerState): boolean {
  if (kite.mode !== 'flying') return false;
  const hand = getPlayerHandPosition(player);
  const dist = Math.hypot(kite.x - hand.x, kite.y - hand.y, kite.z - hand.z);
  if (kite.maxLineLength != null && kite.maxLineLength > 0) {
    const closeThresh = Math.min(KITE_PHYSICS_CONSTANTS.collectMaxDistance, Math.max(4.5, kite.maxLineLength * 0.55));
    return dist <= closeThresh || kite.lineLength <= Math.min(4.0, kite.maxLineLength * 0.55);
  }
  return dist <= KITE_PHYSICS_CONSTANTS.collectMaxDistance || kite.lineLength <= 9.0;
}

export function collectKite(kite: KitePhysicsState, player: PlayerState): boolean {
  if (!canCollectKite(kite, player)) return false;
  kite.mode = 'stowed';
  kite.vx = 0;
  kite.vy = 0;
  kite.vz = 0;
  kite.tension = 0;
  kite.wingFlex = 0;
  kite.letOutSlack = 0;
  kite.reelVelocity = 0;
  kite.desbiqueActive = false;
  kite.isSpinning = false;
  kite.desbiqueSlack = 0;
  kite.desbiquePulse = 0;
  kite.isPulling = false;
  kite.bicoAngVel = 0;
  kite.lostTimer = 0;
  kite.maxLineLength = null;
  kite.minLineLength = null;
  return true;
}

export function loseKite(kite: KitePhysicsState): boolean {
  if (kite.mode !== 'flying') return false;
  kite.mode = 'lost';
  kite.isPulling = false;
  kite.desbiqueActive = false;
  kite.isSpinning = false;
  kite.tension = 0;
  kite.wingFlex = 0;
  kite.letOutSlack = 0;
  kite.reelVelocity = 0;
  kite.desbiqueSlack = 0;
  kite.desbiquePulse = 0.85;
  kite.lostTimer = 0;
  kite.maxLineLength = null;
  kite.minLineLength = null;
  kite.bicoAngVel = (kite.desbiqueSide >= 0 ? 1 : -1) * 2.8;
  // Detached kite loses tether restraint and begins drifting downwind
  kite.vx += kite.windX * 0.25;
  kite.vz += kite.windZ * 0.25;
  return true;
}

export function launchKite(kite: KitePhysicsState, player: PlayerState): boolean {
  if (kite.mode === 'flying') return false;
  const hand = getPlayerHandPosition(player);
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);

  kite.mode = 'flying';
  kite.maxLineLength = null;
  kite.minLineLength = null;
  const nextLen = Math.max(8.5, Math.min(13.0, kite.lineLength || 10.5));
  kite.lineLength = nextLen;
  kite.targetLineLength = nextLen;
  kite.letOutSlack = 0;
  kite.reelVelocity = 0;
  kite.lostTimer = 0;
  kite.x = hand.x - sinY * 3.8;
  kite.y = hand.y + 2.4;
  kite.z = hand.z - cosY * 3.8;
  kite.vx = -sinY * 3.2;
  kite.vy = 5.4;
  kite.vz = -cosY * 3.2;
  kite.yaw = player.yaw + 0.14;
  kite.pitch = 0.28;
  kite.bicoAngle = 0.05;
  kite.bicoAngVel = 0;
  kite.roll = -kite.bicoAngle;
  const dir = computeBicoWorldDir(kite.yaw, kite.pitch, kite.roll);
  kite.bicoDirX = dir.x;
  kite.bicoDirY = dir.y;
  kite.bicoDirZ = dir.z;
  kite.tension = 0.22;
  kite.wingFlex = 0;
  kite.desbiqueActive = true;
  kite.isSpinning = false;
  kite.desbiqueSlack = 0.25;
  kite.desbiquePulse = 0.5;
  kite.isPulling = false;
  kite.diagonalTrimYaw = 0.14;
  kite.lockedBicoAngle = kite.bicoAngle;
  kite.lockedTrimYaw = 0.14;
  return true;
}

export interface KiteStepResult {
  enteredDesbique: boolean;
  enteredPuxao: boolean;
  retractedToGround: boolean;
}

export function stepKitePhysics(
  kite: KitePhysicsState,
  player: PlayerState,
  input: KiteControlInput,
  elapsedTime: number,
  rawDt: number,
  groundHeightFn: (x: number, z: number) => number,
): KiteStepResult {
  const dt = Math.min(rawDt, 0.05);
  let enteredDesbique = false;
  let enteredPuxao = false;

  // Dynamic afternoon wind field (prevailing Favela -> Bairro N->S breeze across entire map + natural turbulent gusts)
  const gustA =
    Math.sin(elapsedTime * 0.45) * 1.45 +
    Math.cos(elapsedTime * 1.15) * 0.65 +
    Math.sin(elapsedTime * 2.15 + 0.8) * 0.34;
  const gustCross =
    Math.sin(elapsedTime * 0.32 + 1.2) * 1.35 +
    Math.cos(elapsedTime * 0.88 - 0.5) * 0.48;
  const thermalUp =
    0.72 + Math.sin(elapsedTime * 0.6) * 0.38 + Math.cos(elapsedTime * 1.42) * 0.18;
  kite.windX = 1.15 + gustCross;
  kite.windY = thermalUp;
  kite.windZ = 7.45 + gustA;
  const windMag = Math.hypot(kite.windX, kite.windY, kite.windZ);
  kite.windSpeedKmh = Math.round(windMag * 3.6);

  if (kite.mode === 'stowed') {
    const hand = getPlayerHandPosition(player);
    kite.x = hand.x;
    kite.y = hand.y;
    kite.z = hand.z;
    kite.reelVelocity = 0;
    kite.letOutSlack = 0;
    return { enteredDesbique: false, enteredPuxao: false, retractedToGround: false };
  }

  if (kite.mode === 'lost') {
    kite.lostTimer += dt;
    kite.tension = 0;
    kite.wingFlex = 0;
    kite.reelVelocity = 0;
    kite.letOutSlack = 0;
    kite.isPulling = false;
    kite.desbiqueActive = false;

    // Detached kite tumbles and drifts away downwind under gravity & air drag
    const relVx = kite.windX - kite.vx;
    const relVy = kite.windY - kite.vy;
    const relVz = kite.windZ - kite.vz;
    const ax = relVx * 1.15;
    const ay = -KITE_PHYSICS_CONSTANTS.gravity * 0.72 + relVy * 0.55;
    const az = relVz * 1.15;
    kite.vx += ax * dt;
    kite.vy += ay * dt;
    kite.vz += az * dt;
    kite.x += kite.vx * dt;
    kite.y += kite.vy * dt;
    kite.z += kite.vz * dt;

    kite.bicoAngle = wrapAngle(kite.bicoAngle + kite.bicoAngVel * dt);
    kite.roll = -kite.bicoAngle;
    kite.pitch += (0.85 - kite.pitch) * (1 - Math.exp(-2.2 * dt));
    const bicoDir = computeBicoWorldDir(kite.yaw, kite.pitch, kite.roll);
    kite.bicoDirX = bicoDir.x;
    kite.bicoDirY = bicoDir.y;
    kite.bicoDirZ = bicoDir.z;

    const minFloor = groundHeightFn(kite.x, kite.z) + 0.35;
    if (kite.y < minFloor) {
      kite.y = minFloor;
      kite.vy = 0;
      kite.vx *= 0.85;
      kite.vz *= 0.85;
      kite.bicoAngVel *= 0.85;
    }

    return { enteredDesbique: false, enteredPuxao: false, retractedToGround: false };
  }

  const hand = getPlayerHandPosition(player);

  // 1. Progressive line length adjustments (Scroll Down = reel in, Scroll Up = let out)
  const effectiveMaxLine =
    kite.maxLineLength != null && kite.maxLineLength > 0
      ? kite.maxLineLength
      : KITE_PHYSICS_CONSTANTS.maxLineLength;
  const effectiveMinLine =
    kite.minLineLength != null && kite.minLineLength > 0
      ? Math.min(kite.minLineLength, effectiveMaxLine)
      : Math.min(KITE_PHYSICS_CONSTANTS.minLineLength, effectiveMaxLine);

  // Scale wheel step smoothly as line reaches longer distances so 1000m feels responsive without losing short-range precision
  const longLineScale =
    kite.lineLength > 380
      ? 6.5
      : kite.lineLength > 140
      ? 3.2
      : kite.lineLength > 45
      ? 2.0
      : 1.0;
  const wheelStep = KITE_PHYSICS_CONSTANTS.reelStepMeters * longLineScale;

  if (input.reelInSteps > 0) {
    const baseTarget = Math.min(kite.targetLineLength, kite.lineLength);
    kite.targetLineLength = Math.max(
      effectiveMinLine,
      baseTarget - input.reelInSteps * wheelStep,
    );
  }
  if (input.letOutSteps > 0) {
    const baseTarget = Math.max(kite.targetLineLength, kite.lineLength);
    kite.targetLineLength = Math.min(
      effectiveMaxLine,
      baseTarget + input.letOutSteps * wheelStep,
    );
  }
  kite.targetLineLength = clamp(kite.targetLineLength, effectiveMinLine, effectiveMaxLine);

  const prevLen = kite.lineLength;
  const lenDiff = kite.targetLineLength - kite.lineLength;
  if (Math.abs(lenDiff) > 0.002) {
    const baseRate =
      lenDiff < 0
        ? KITE_PHYSICS_CONSTANTS.reelRateMetersPerSec
        : KITE_PHYSICS_CONSTANTS.letOutRateMetersPerSec;
    const boostThresh = KITE_PHYSICS_CONSTANTS.reelDistanceBoostThreshold;
    const distanceBoost =
      Math.abs(lenDiff) > boostThresh
        ? Math.min(
            KITE_PHYSICS_CONSTANTS.reelMaxDistanceBoost,
            (Math.abs(lenDiff) - boostThresh) * KITE_PHYSICS_CONSTANTS.reelDistanceBoostSlope,
          )
        : 0;
    const rate = baseRate + distanceBoost;
    const stepLen = Math.min(Math.abs(lenDiff), rate * dt);
    kite.lineLength += Math.sign(lenDiff) * stepLen;
  } else {
    kite.lineLength = kite.targetLineLength;
  }
  kite.lineLength = clamp(kite.lineLength, effectiveMinLine, effectiveMaxLine);

  const reeledDelta = Math.max(0, prevLen - kite.lineLength);
  const letOutDelta = Math.max(0, kite.lineLength - prevLen);
  kite.reelVelocity = dt > 1e-5 ? (prevLen - kite.lineLength) / dt : 0;

  if (letOutDelta > 0) {
    kite.letOutSlack = Math.min(0.75, kite.letOutSlack + letOutDelta * 1.15);
  } else {
    kite.letOutSlack = Math.max(0, kite.letOutSlack - dt * 1.45);
  }

  kite.desbiquePulse = Math.max(0, kite.desbiquePulse - dt * 2.0);

  // 2. Local Orthonormal Basis Around Player's Line
  let toKiteX = kite.x - hand.x;
  let toKiteY = kite.y - hand.y;
  let toKiteZ = kite.z - hand.z;
  let dist = Math.hypot(toKiteX, toKiteY, toKiteZ) || 0.001;
  const dirX = toKiteX / dist;
  const dirY = toKiteY / dist;
  const dirZ = toKiteZ / dist;

  let rightX = -dirZ;
  let rightZ = dirX;
  const rightLen = Math.hypot(rightX, rightZ) || 1;
  rightX /= rightLen;
  rightZ /= rightLen;

  // 3. Relative Wind & Crosswind
  const relVx = kite.windX - kite.vx;
  const relVy = kite.windY - kite.vy;
  const relVz = kite.windZ - kite.vz;
  const relSpeed = Math.hypot(relVx, relVy, relVz);
  const crossWind = relVx * rightX + relVz * rightZ;

  // 4. Direct State Machine:
  //    LMB PRESSED  => PUXÃO (lock bico immediately, stretch line, accelerate along bico)
  //    LMB RELEASED => DESBIQUE (slack line; bico spins ONLY when RMB spin toggle is ON,
  //                    otherwise returns smoothly to normal upright position)
  if (input.titleTour) {
    kite.isPulling = false;
    kite.desbiqueActive = false;
    kite.isSpinning = false;
    kite.desbiqueSlack = 0;
    const naturalWindTrim = clamp(crossWind * 0.045, -0.22, 0.22);
    const angleErr = wrapAngle(naturalWindTrim - kite.bicoAngle);
    kite.bicoAngVel += (angleErr * 7.2 - kite.bicoAngVel * 4.1) * dt;
    kite.bicoAngle = wrapAngle(kite.bicoAngle + kite.bicoAngVel * dt);
  } else if (input.isPulling) {
    if (!kite.isPulling) {
      // Transition into PUXÃO: freeze bico rotation immediately & snap line taut
      kite.lockedBicoAngle = kite.bicoAngle;
      kite.lockedTrimYaw = kite.diagonalTrimYaw;
      kite.bicoAngVel = 0;
      kite.desbiqueActive = false;
      kite.desbiqueSlack = 0;
      enteredPuxao = true;
    }
    kite.isPulling = true;
    kite.isSpinning = Boolean(input.isSpinning);
    kite.desbiqueActive = false;
    kite.bicoAngle = kite.lockedBicoAngle;
    kite.bicoAngVel = 0;
  } else {
    // Left Button is RELEASED => DESBIQUE active (preserves slack line & low tension)
    if (kite.isPulling) {
      // Released after Puxão: alternate spin side so player can steer both directions fast
      kite.desbiqueSide = kite.desbiqueSide >= 0 ? -1 : 1;
      kite.desbiquePulse = 1.0;
      enteredDesbique = true;
    } else if (!kite.desbiqueActive) {
      kite.desbiquePulse = 0.65;
      enteredDesbique = true;
    }
    kite.isPulling = false;
    kite.desbiqueActive = true;
    const wantsSpin = Boolean(input.isSpinning);
    kite.isSpinning = wantsSpin;

    if (wantsSpin) {
      // Snappy bico rotation physics for rapid curve changes and duel feints
      const targetSpin = kite.desbiqueSide * KITE_PHYSICS_CONSTANTS.desbiqueSpinSpeedRad;
      const gravityAssist = Math.sin(kite.bicoAngle) * 0.85;
      const windInfluence = crossWind * 0.16;
      const desiredVel = targetSpin + gravityAssist + windInfluence;
      const spinAccel = (desiredVel - kite.bicoAngVel) * 11.5;
      kite.bicoAngVel += spinAccel * dt;
      kite.bicoAngle = wrapAngle(kite.bicoAngle + kite.bicoAngVel * dt);
    } else {
      // Idle / stopped spinning: return smoothly ("bem suave") to natural wind-trimmed upright stance
      const microSway = Math.sin(elapsedTime * 1.95) * 0.042;
      const naturalRestAngle = clamp(crossWind * 0.056 + microSway, -0.18, 0.18);
      const angleErr = wrapAngle(naturalRestAngle - kite.bicoAngle);
      kite.bicoAngVel += (angleErr * 8.2 - kite.bicoAngVel * 5.6) * dt;
      kite.bicoAngle = wrapAngle(kite.bicoAngle + kite.bicoAngVel * dt);
    }
  }

  // 5. Update Kite 3D Orientation & Compute World Bico Vector
  const lineYaw = Math.atan2(hand.x - kite.x, hand.z - kite.z);
  const speedHoriz = Math.hypot(kite.vx, kite.vz);
  const prevSpeed = Math.hypot(kite.vx, kite.vy, kite.vz);
  const lateralVel = kite.vx * rightX + kite.vz * rightZ;

  if (kite.isPulling) {
    // Strictly lock bico orientation while Puxão is held; front face angled toward player/line (+pitch)
    kite.diagonalTrimYaw = kite.lockedTrimYaw;
    kite.yaw = lineYaw + kite.lockedTrimYaw;
    kite.roll = -kite.lockedBicoAngle;
    const targetPitch = clamp(0.36 + Math.min(0.2, prevSpeed * 0.011), 0.24, 0.56);
    kite.pitch += (targetPitch - kite.pitch) * (1 - Math.exp(-16.0 * dt));
  } else {
    const turnBankYaw = clamp(lateralVel * 0.038, -0.24, 0.24);
    const desiredTrimYaw = kite.desbiqueActive
      ? clamp(Math.sin(kite.bicoAngle) * 0.34 + crossWind * 0.055 + turnBankYaw, -0.55, 0.55)
      : clamp(crossWind * 0.055 + turnBankYaw, -0.42, 0.42);
    kite.diagonalTrimYaw +=
      (desiredTrimYaw - kite.diagonalTrimYaw) * (1 - Math.exp(-11.0 * dt));

    const targetYaw = lineYaw + kite.diagonalTrimYaw;
    const yawDiff = wrapAngle(targetYaw - kite.yaw);
    const rotBlend = 1 - Math.exp(-12.5 * dt);
    kite.yaw += yawDiff * rotBlend;

    // During Desbique, gentle pitch drop while staying clearly visible in 3D
    const targetPitch = kite.desbiqueActive
      ? clamp((kite.isSpinning ? 0.18 : 0.24) + Math.sin(elapsedTime * 3.1) * 0.045, 0.12, 0.34)
      : clamp(0.26 + Math.min(0.14, speedHoriz * 0.014), 0.16, 0.48);
    kite.pitch += (targetPitch - kite.pitch) * rotBlend;

    // Immediate crisp roll tracking bicoAngle so visual rotation matches aim timing 1:1
    kite.roll = -kite.bicoAngle;
  }

  const bicoWorld = computeBicoWorldDir(kite.yaw, kite.pitch, kite.roll);
  kite.bicoDirX = bicoWorld.x;
  kite.bicoDirY = bicoWorld.y;
  kite.bicoDirZ = bicoWorld.z;

  // Aerodynamic sail-face normal & angle-of-attack wind pressure
  const faceNx = Math.sin(kite.yaw) * Math.cos(kite.pitch);
  const faceNy = -Math.sin(kite.pitch);
  const faceNz = Math.cos(kite.yaw) * Math.cos(kite.pitch);
  const sailAlignment =
    relSpeed > 0.05
      ? Math.abs((relVx * faceNx + relVy * faceNy + relVz * faceNz) / relSpeed)
      : 0.72;
  const sailPressure = clamp(0.58 + sailAlignment * 0.66, 0.5, 1.24);

  // 6. Linear Forces (Gravity, Lift, Air Drag, Wind, Tension Coupling, Tenteio Carve, Puxão Thrust)
  // Tension on the bridle/line actively stabilizes & lifts the kite against the wind;
  // slack line during Desbique lowers bridle lift slightly while enabling fast banked carving.
  const lowAltBuoyancy = kite.y < hand.y + 4.5 ? 3.2 : 0;
  const tensionInfluence = clamp(kite.tension, 0, 1);
  const liftFactor =
    ((kite.desbiqueActive ? 0.92 : kite.isPulling ? 1.24 : 1.12) +
      (tensionInfluence - 0.25) * 0.16) *
    (0.9 + sailPressure * 0.18);
  const liftAccel = (3.65 + relSpeed * 1.28) * liftFactor + lowAltBuoyancy;
  const windPushScale = (kite.desbiqueActive ? 1.16 : 1.38) * (0.92 + sailPressure * 0.16);

  let ax = relVx * windPushScale;
  let ay = -KITE_PHYSICS_CONSTANTS.gravity + liftAccel + relVy * 0.96;
  let az = relVz * windPushScale;

  // Lateral aerodynamic carve & crisp tenteio response when tilted or flicking during Desbique
  if (kite.desbiqueActive && !input.titleTour) {
    const bankSin = Math.sin(kite.bicoAngle);
    const carveDrive =
      Math.abs(bankSin) > 0.08
        ? bankSin * (5.2 + Math.min(8.5, relSpeed * 0.95))
        : 0;
    const tenteioPulseDrive =
      kite.desbiquePulse > 0.04
        ? kite.desbiqueSide * kite.desbiquePulse * 7.2
        : 0;
    const lateralDrive = carveDrive + tenteioPulseDrive;
    ax += rightX * lateralDrive;
    az += rightZ * lateralDrive;

    // Speed recovery boost when snapping out of a sharp maneuver
    if (prevSpeed < 7.5 && Math.abs(bankSin) > 0.18) {
      const recoveryPush = (7.5 - prevSpeed) * 0.85;
      ax += kite.bicoDirX * recoveryPush;
      ay += kite.bicoDirY * recoveryPush * 0.5;
      az += kite.bicoDirZ * recoveryPush;
    }
  }

  // Air resistance (reduced subtly on active carving/pulling so momentum flows cleanly)
  const effectiveDrag = KITE_PHYSICS_CONSTANTS.airDrag * (kite.isPulling ? 0.88 : 1.0);
  ax -= kite.vx * effectiveDrag;
  ay -= kite.vy * effectiveDrag;
  az -= kite.vz * effectiveDrag;

  // Organic wind eddy turbulence & gentle buoyant sway
  ax += Math.sin(elapsedTime * 1.55) * 0.82 + Math.cos(elapsedTime * 3.2 + kite.x * 0.14) * 0.32;
  ay += Math.cos(elapsedTime * 1.95) * 0.38 + Math.sin(elapsedTime * 2.85) * 0.16;

  // Progressive reeling pulls the kite smoothly along the line toward the player (no teleport)
  if (kite.reelVelocity > 0.05) {
    const reelPull = Math.min(
      KITE_PHYSICS_CONSTANTS.reelPullMaxAccel,
      kite.reelVelocity * KITE_PHYSICS_CONSTANTS.reelPullGain,
    );
    ax -= dirX * reelPull;
    ay -= dirY * reelPull * 0.55;
    az -= dirZ * reelPull;
  }

  // Line tension gently resists lateral drift when taut
  if (tensionInfluence > 0.2 && dist > kite.lineLength * 0.92) {
    const radialStiffness = tensionInfluence * 4.2;
    ax -= dirX * radialStiffness;
    ay -= dirY * (radialStiffness * 0.35);
    az -= dirZ * radialStiffness;
  }

  let activePullScale = 0;
  let targetSlack = 0;

  if (kite.isPulling) {
    // PUXÃO: Stretch line taut & accelerate powerfully straight along the locked bico direction
    if (enteredPuxao) {
      // Immediate crisp impulse when clicking/pressing LMB
      const clickImpulse = 8.4;
      kite.vx += kite.bicoDirX * clickImpulse;
      kite.vy += kite.bicoDirY * clickImpulse;
      kite.vz += kite.bicoDirZ * clickImpulse;
    }

    const puxaoThrust = 64.0;
    const tautLinePull = kite.bicoDirY < -0.2 ? 5.2 : 9.8;

    ax += kite.bicoDirX * puxaoThrust - dirX * tautLinePull;
    ay += kite.bicoDirY * puxaoThrust - dirY * (tautLinePull * 0.45);
    az += kite.bicoDirZ * puxaoThrust - dirZ * tautLinePull;

    activePullScale = 0.88;
    targetSlack = 0;
  } else if (kite.desbiqueActive) {
    // DESBIQUE: Line loses tension (folga), no forward pull impulse
    activePullScale = 0;
    targetSlack = Math.min(
      KITE_PHYSICS_CONSTANTS.desbiqueSlackMeters,
      effectiveMaxLine * 0.14,
    );
  }

  // Smoothly blend slack (instant tightening when Puxão engages, smooth slack on release)
  if (kite.isPulling) {
    kite.desbiqueSlack = 0;
  } else {
    const slackBlend = targetSlack > kite.desbiqueSlack ? 20.0 : 14.0;
    kite.desbiqueSlack += (targetSlack - kite.desbiqueSlack) * (1 - Math.exp(-slackBlend * dt));
  }

  // Integrate velocity & position
  kite.vx += ax * dt;
  kite.vy += ay * dt;
  kite.vz += az * dt;

  const speed = Math.hypot(kite.vx, kite.vy, kite.vz);
  const maxSpeed = kite.isPulling ? 39.0 : 19.0;
  if (speed > maxSpeed) {
    const inv = maxSpeed / speed;
    kite.vx *= inv;
    kite.vy *= inv;
    kite.vz *= inv;
  }

  kite.x += kite.vx * dt;
  kite.y += kite.vy * dt;
  kite.z += kite.vz * dt;

  // 7. Tether Constraint & Line Tension
  toKiteX = kite.x - hand.x;
  toKiteY = kite.y - hand.y;
  toKiteZ = kite.z - hand.z;
  dist = Math.hypot(toKiteX, toKiteY, toKiteZ) || 0.001;

  const effectiveLimit = kite.lineLength + kite.desbiqueSlack + kite.letOutSlack;
  let geometricTension = 0;

  if (dist > effectiveLimit) {
    const nx = toKiteX / dist;
    const ny = toKiteY / dist;
    const nz = toKiteZ / dist;
    const stretch = dist - effectiveLimit;

    const corr = Math.min(stretch, stretch * (1 - Math.exp(-24 * dt)));
    kite.x -= nx * corr;
    kite.y -= ny * corr;
    kite.z -= nz * corr;

    const vRad = kite.vx * nx + kite.vy * ny + kite.vz * nz;
    if (vRad > 0) {
      kite.vx -= nx * vRad * 0.92;
      kite.vy -= ny * vRad * 0.92;
      kite.vz -= nz * vRad * 0.92;
    }
    geometricTension = Math.min(1, 0.28 + stretch * 0.65 + Math.max(0, vRad) * 0.08);
  } else {
    geometricTension = Math.max(0.03, (dist / effectiveLimit) * 0.16);
  }

  // During Desbique (button released), line loses tension noticeably ("zero tensão / folga")
  const slackTensionRelief = kite.desbiqueActive ? 0.22 : 1.0;
  const reelTensionBoost =
    reeledDelta > 0 || kite.reelVelocity > 0.2
      ? Math.min(0.45, Math.max(reeledDelta * 0.8, kite.reelVelocity * 0.045) + 0.16)
      : 0;

  const targetTension = clamp(
    geometricTension * slackTensionRelief + activePullScale * 0.62 + reelTensionBoost,
    0.03,
    1.0,
  );
  const tensionLerp = kite.isPulling ? 18.0 : 12.0;
  kite.tension += (targetTension - kite.tension) * (1 - Math.exp(-tensionLerp * dt));

  // 8. Wing Flex / Armação Deformation (strong during Puxão, subtle wind-gust breathing when idle)
  const windGustFlex = clamp((relSpeed * sailPressure - 5.2) * 0.015 + kite.tension * 0.14, 0, 0.18);
  const targetFlex = kite.isPulling ? clamp(0.65 + kite.tension * 0.35, 0, 1) : windGustFlex;
  const flexSpeed = kite.isPulling ? 14.0 : 7.0;
  kite.wingFlex += (targetFlex - kite.wingFlex) * (1 - Math.exp(-flexSpeed * dt));

  // 9. Ground clearance safeguard
  const groundY = groundHeightFn(kite.x, kite.z) + 0.75;
  if (kite.y < groundY) {
    kite.y = groundY;
    if (kite.vy < 0) kite.vy = 0;
  }

  return { enteredDesbique, enteredPuxao, retractedToGround: false };
}
