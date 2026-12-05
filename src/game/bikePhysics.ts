import type { BikeModelSpec } from './bikeCatalog';
import { resolvePlayerCollision, type SurfaceHeightFn } from './physics';
import type { BoxCollider, CylinderCollider } from './types';

export interface BikeRideState {
  isRiding: boolean;
  speedMps: number; // + forward, - gentle reverse foot-push
  steerAngle: number; // handlebar yaw angle in radians (+ left, - right)
  leanRoll: number; // body lean roll in radians
  pedalPhase: number; // continuous crank angle in radians
  cameraBobY: number; // subtle vertical pedal bob offset (meters)
  cameraTiltRoll: number; // subtle roll camera offset (radians)
  isBraking: boolean;
  isPedaling: boolean;
  groundSlope: number; // + uphill, - downhill
}

export interface BikeControlInput {
  throttle: number; // -1 (brake/reverse) .. +1 (accelerate)
  steerInput: number; // -1 (right) .. +1 (left)
  sprint: boolean; // Shift boost
}

export interface BikeStepParams {
  x: number;
  y: number;
  z: number;
  yaw: number;
  dt: number;
  input: BikeControlInput;
  spec: BikeModelSpec;
  surfaceHeightAt: SurfaceHeightFn;
  boxColliders: BoxCollider[];
  cylinderColliders: CylinderCollider[];
  worldBounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface BikeStepResult {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
}

const BIKE_RADIUS = 0.44;
const BIKE_HEIGHT = 1.65;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialBikeRideState(): BikeRideState {
  return {
    isRiding: false,
    speedMps: 0,
    steerAngle: 0,
    leanRoll: 0,
    pedalPhase: 0,
    cameraBobY: 0,
    cameraTiltRoll: 0,
    isBraking: false,
    isPedaling: false,
    groundSlope: 0,
  };
}

export function stepFirstPersonBike(
  ride: BikeRideState,
  params: BikeStepParams,
): BikeStepResult {
  const dt = Math.min(Math.max(params.dt, 0.001), 0.05);
  const { spec, input, surfaceHeightAt, boxColliders, cylinderColliders } = params;

  const forwardX = -Math.sin(params.yaw);
  const forwardZ = -Math.cos(params.yaw);

  // Sample ground slope ahead of the front tire so uphill climbing feels authentic
  const hHere = surfaceHeightAt(params.x, params.z, params.y);
  const hAhead = surfaceHeightAt(params.x + forwardX * 1.1, params.z + forwardZ * 1.1, params.y);
  const rawSlope = clamp((hAhead - hHere) / 1.1, -0.45, 0.45);
  ride.groundSlope += (rawSlope - ride.groundSlope) * (1 - Math.exp(-8 * dt));

  const sprintMult = input.sprint ? 1.18 : 1.0;
  // Uphill slightly reduces top speed according to bike climbPower; downhill gives slight gravity push
  const slopeTopFactor =
    ride.groundSlope > 0.02
      ? clamp(1 - ride.groundSlope * (1.28 - spec.climbPower * 0.65), 0.56, 1.0)
      : 1 + Math.max(0, -ride.groundSlope) * 0.24;
  const maxForwardSpeed = spec.maxSpeedMps * sprintMult * slopeTopFactor;
  const maxReverseSpeed = -2.1; // slow walking push backwards with feet

  ride.isBraking = false;
  ride.isPedaling = false;

  if (input.throttle > 0.05) {
    // Pedaling forward
    ride.isPedaling = true;
    const uphillPenalty =
      ride.groundSlope > 0.02
        ? clamp(1 - ride.groundSlope * (1.05 - spec.climbPower * 0.55), 0.55, 1.0)
        : 1.0;
    const target = maxForwardSpeed * clamp(input.throttle, 0, 1);
    const accel = spec.accelMps2 * (input.sprint ? 1.18 : 1.0) * uphillPenalty;
    if (ride.speedMps < target) {
      ride.speedMps = Math.min(target, ride.speedMps + accel * dt);
    } else {
      ride.speedMps += (target - ride.speedMps) * (1 - Math.exp(-2.2 * dt));
    }
  } else if (input.throttle < -0.05) {
    // Braking if moving forward, else gentle reverse foot-push
    if (ride.speedMps > 0.25) {
      ride.isBraking = true;
      ride.speedMps = Math.max(0, ride.speedMps - spec.brakeDecelMps2 * Math.abs(input.throttle) * dt);
    } else {
      const targetRev = maxReverseSpeed * Math.abs(input.throttle);
      ride.speedMps = Math.max(targetRev, ride.speedMps - 4.4 * dt);
    }
  } else {
    // Natural coasting + rolling resistance + subtle gravity slope drift
    const gravityPush = -ride.groundSlope * 4.2;
    ride.speedMps += gravityPush * dt;
    const drag = Math.exp(-1.18 * dt);
    ride.speedMps *= drag;
    if (Math.abs(ride.speedMps) < 0.06 && Math.abs(ride.groundSlope) < 0.02) {
      ride.speedMps = 0;
    }
  }

  // Handlebar visual & steering dynamics
  const targetSteer = clamp(input.steerInput, -1, 1) * 0.44;
  ride.steerAngle += (targetSteer - ride.steerAngle) * (1 - Math.exp(-12 * dt));

  // Bike turns naturally according to forward/backward speed; minimal slow pivot when stationary
  const speedRatio = clamp(Math.abs(ride.speedMps) / spec.maxSpeedMps, 0, 1.2);
  const turnAuthority = 0.14 + 0.86 * Math.min(1, Math.abs(ride.speedMps) / 3.4);
  const reverseSign = ride.speedMps < -0.15 ? -1 : 1;
  const yawDelta = input.steerInput * spec.turnRateRad * turnAuthority * reverseSign * dt;
  const nextYaw = params.yaw + yawDelta;

  // Body & handlebar subtle bank/lean into turns
  const targetLean = -input.steerInput * clamp(ride.speedMps / 7.5, 0, 1) * 0.11;
  ride.leanRoll += (targetLean - ride.leanRoll) * (1 - Math.exp(-8.5 * dt));

  // Integrate horizontal motion along new heading
  const moveDirX = -Math.sin(nextYaw);
  const moveDirZ = -Math.cos(nextYaw);
  let nextX = params.x + moveDirX * ride.speedMps * dt;
  let nextZ = params.z + moveDirZ * ride.speedMps * dt;

  if (params.worldBounds) {
    nextX = clamp(nextX, params.worldBounds.minX, params.worldBounds.maxX);
    nextZ = clamp(nextZ, params.worldBounds.minZ, params.worldBounds.maxZ);
  }

  // Resolve obstacle collisions cleanly and dampen speed on impact
  const preResolveX = nextX;
  const preResolveZ = nextZ;
  const resolved = resolvePlayerCollision(
    nextX,
    params.y,
    nextZ,
    BIKE_RADIUS,
    BIKE_HEIGHT,
    boxColliders,
    cylinderColliders,
  );
  nextX = resolved.x;
  nextZ = resolved.z;

  const pushDist = Math.hypot(nextX - preResolveX, nextZ - preResolveZ);
  if (pushDist > 0.03) {
    ride.speedMps *= 0.45;
  }

  const nextGroundY = surfaceHeightAt(nextX, nextZ, params.y);
  const nextY = params.y + (nextGroundY - params.y) * (1 - Math.exp(-18 * dt));

  // Pedal cycle + realistic 1st-person head bob & sway
  if (ride.speedMps > 0.2 || ride.isPedaling) {
    const cadence = 2.6 + Math.abs(ride.speedMps) * 1.12;
    ride.pedalPhase = (ride.pedalPhase + cadence * dt) % (Math.PI * 2);
  }

  const bobIntensity = clamp(Math.abs(ride.speedMps) / 6.0, 0, 1) * (ride.isPedaling ? 1.0 : 0.35);
  const targetBobY = Math.sin(ride.pedalPhase * 2) * 0.022 * bobIntensity;
  const targetPedalSway = Math.cos(ride.pedalPhase) * 0.016 * bobIntensity;
  ride.cameraBobY += (targetBobY - ride.cameraBobY) * (1 - Math.exp(-14 * dt));
  ride.cameraTiltRoll += (ride.leanRoll + targetPedalSway - ride.cameraTiltRoll) * (1 - Math.exp(-10 * dt));

  return {
    x: nextX,
    y: nextY,
    z: nextZ,
    yaw: nextYaw,
    speedKmh: Math.round(Math.abs(ride.speedMps) * 3.6 * 10) / 10,
  };
}
