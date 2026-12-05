import type { BoxCollider, CylinderCollider, PlayerState } from './types';
import {
  buildColliderSpatialGrid,
  createColliderQuery,
  SPAWN_POINT,
  surfaceHeightAt,
  WOODEN_LADDERS,
  WORLD_BOUNDS,
  type ColliderQueryFn,
} from './worldLayout';

export const PLAYER_EYE_HEIGHT = 1.68;
export const PLAYER_RADIUS = 0.42;
export const PLAYER_HEIGHT = 1.82;
export const WALK_SPEED = 6.2;
export const SPRINT_SPEED = 9.4;
export const JUMP_VELOCITY = 7.6;
export const GRAVITY = 21.5;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER_TIME = 0.12;
export const MAX_STEP_UP = 0.36;

const spatialQueryCache = new WeakMap<
  BoxCollider[],
  { cyls: CylinderCollider[]; query: ColliderQueryFn }
>();

function getSpatialQuery(
  boxes: BoxCollider[],
  cyls: CylinderCollider[],
): ColliderQueryFn {
  const cached = spatialQueryCache.get(boxes);
  if (cached && cached.cyls === cyls) {
    return cached.query;
  }
  const grid = buildColliderSpatialGrid(boxes, cyls, 12);
  const query = createColliderQuery(grid);
  spatialQueryCache.set(boxes, { cyls, query });
  return query;
}

export interface MovementInput {
  forward: number; // -1..1
  strafe: number;  // -1..1
  sprint: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export function createInitialPlayerState(): PlayerState {
  const groundY = surfaceHeightAt(SPAWN_POINT.x, SPAWN_POINT.z);
  return {
    x: SPAWN_POINT.x,
    y: groundY,
    z: SPAWN_POINT.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: SPAWN_POINT.yaw,
    pitch: SPAWN_POINT.pitch,
    isGrounded: true,
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    walkDistance: 0,
    isSprinting: false,
  };
}

export function applyLookDelta(
  player: PlayerState,
  deltaX: number,
  deltaY: number,
  sensitivity: number,
): void {
  const sens = 0.0022 * sensitivity;
  player.yaw -= deltaX * sens;
  // Keep yaw normalized to [0, 2*PI) cleanly without precision loss
  const twoPi = Math.PI * 2;
  player.yaw = ((player.yaw % twoPi) + twoPi) % twoPi;

  const maxPitch = Math.PI * 0.46; // ~82.8 degrees up/down
  player.pitch = Math.max(-maxPitch, Math.min(maxPitch, player.pitch - deltaY * sens));
}

export type SurfaceHeightFn = (x: number, z: number, hintY?: number) => number;

function resolveHorizontalCollisions(
  x: number,
  z: number,
  playerY: number,
  boxColliders: BoxCollider[],
  cylinderColliders: CylinderCollider[],
  radius: number = PLAYER_RADIUS,
  height: number = PLAYER_HEIGHT,
): { x: number; z: number } {
  let rx = x;
  let rz = z;
  const r = radius;
  const query = getSpatialQuery(boxColliders, cylinderColliders);

  // Two passes ensure clean corner sliding against adjacent buildings
  for (let pass = 0; pass < 2; pass++) {
    const nearby = query(rx - r - 0.5, rx + r + 0.5, rz - r - 0.5, rz + r + 0.5);
    const boxes = nearby.boxes;
    const cylinders = nearby.cylinders;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      // Vertical overlap check (allow walking over low obstacles if stepped above)
      if (playerY + MAX_STEP_UP >= b.maxY || playerY + height <= b.minY) {
        continue;
      }
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < r * r) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = r - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Inside box fallback: push out along shallowest axis
          const penLeft = Math.abs(rx - b.minX);
          const penRight = Math.abs(b.maxX - rx);
          const penTop = Math.abs(rz - b.minZ);
          const penBottom = Math.abs(b.maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = b.minX - r;
          else if (minPen === penRight) rx = b.maxX + r;
          else if (minPen === penTop) rz = b.minZ - r;
          else rz = b.maxZ + r;
        }
      }
    }

    for (let i = 0; i < cylinders.length; i++) {
      const c = cylinders[i];
      if (playerY + MAX_STEP_UP >= c.maxY || playerY + height <= c.minY) {
        continue;
      }
      const dx = rx - c.x;
      const dz = rz - c.z;
      const minDist = r + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 0.001;
        const push = minDist - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      }
    }

    // Clamp to playable neighborhood perimeter
    rx = Math.max(WORLD_BOUNDS.minX + r, Math.min(WORLD_BOUNDS.maxX - r, rx));
    rz = Math.max(WORLD_BOUNDS.minZ + r, Math.min(WORLD_BOUNDS.maxZ - r, rz));
  }

  return { x: rx, z: rz };
}

export function resolvePlayerCollision(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  boxColliders: BoxCollider[],
  cylinderColliders: CylinderCollider[],
): { x: number; z: number } {
  return resolveHorizontalCollisions(x, z, y, boxColliders, cylinderColliders, radius, height);
}

export interface StepResult {
  justJumped: boolean;
  justLanded: boolean;
  stepTrigger: boolean;
}

export function stepPlayer(
  player: PlayerState,
  input: MovementInput,
  dt: number,
  boxColliders: BoxCollider[],
  cylinderColliders: CylinderCollider[],
): StepResult {
  const clampedDt = Math.min(dt, 0.05);
  let justJumped = false;
  let justLanded = false;
  let stepTrigger = false;

  // Input normalization
  let fwd = input.forward;
  let str = input.strafe;
  const len = Math.hypot(fwd, str);
  if (len > 1) {
    fwd /= len;
    str /= len;
  }

  const isMoving = len > 0.05;
  player.isSprinting = isMoving && input.sprint;
  const targetSpeed = player.isSprinting ? SPRINT_SPEED : WALK_SPEED;

  // Forward direction in Three.js camera space when rotation.order === 'YXZ' and rotation.y === yaw:
  // forward = (-sin(yaw), 0, -cos(yaw)), right = (cos(yaw), 0, -sin(yaw))
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);

  const wishX = (-sinY * fwd + cosY * str) * targetSpeed;
  const wishZ = (-cosY * fwd - sinY * str) * targetSpeed;

  const accel = player.isGrounded ? 16 : 6;
  const blend = 1 - Math.exp(-accel * clampedDt);
  player.vx += (wishX - player.vx) * blend;
  player.vz += (wishZ - player.vz) * blend;

  if (!isMoving && Math.hypot(player.vx, player.vz) < 0.02) {
    player.vx = 0;
    player.vz = 0;
  }

  // Coyote & jump buffer timers
  if (player.isGrounded) {
    player.coyoteTimer = COYOTE_TIME;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - clampedDt);
  }

  if (input.jumpPressed) {
    player.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - clampedDt);
  }

  if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
    player.vy = JUMP_VELOCITY;
    player.isGrounded = false;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    justJumped = true;
  }

  // Variable jump height if Space released early while rising
  if (!input.jumpHeld && player.vy > 2.5) {
    player.vy *= Math.pow(0.45, clampedDt * 12);
  }

  // Gravity
  if (!player.isGrounded) {
    player.vy -= GRAVITY * clampedDt;
  }

  // Check if player is engaging a leaning wooden construction ladder (subir / descer laje)
  for (let i = 0; i < WOODEN_LADDERS.length; i++) {
    const lad = WOODEN_LADDERS[i];
    const horizLen = Math.max(0.4, Math.hypot(lad.topX - lad.footX, lad.topZ - lad.footZ));
    const dx = player.x - lad.footX;
    const dz = player.z - lad.footZ;
    const s = dx * lad.dirX + dz * lad.dirZ;
    const signedLat = -dx * lad.dirZ + dz * lad.dirX;
    const lat = Math.abs(signedLat);

    if (
      lat <= lad.width * 0.85 + 0.3 &&
      s >= -0.75 &&
      s <= horizLen + 0.85 &&
      player.y >= lad.bottomY - 0.55 &&
      player.y <= lad.topY + 0.45
    ) {
      const wishAlong = wishX * lad.dirX + wishZ * lad.dirZ;
      const alreadyOnLadder =
        player.y > lad.bottomY + 0.25 && player.y < lad.topY - 0.08 && s <= horizLen + 0.2;
      const startClimbUp =
        player.y <= lad.bottomY + 0.45 &&
        s <= horizLen + 0.15 &&
        (wishAlong > 0.35 || (input.jumpPressed && s >= -0.35));
      const startClimbDown =
        player.y >= lad.topY - 0.35 &&
        s >= horizLen - 0.4 &&
        wishAlong < -0.35;

      if (alreadyOnLadder || startClimbUp || startClimbDown) {
        if (input.jumpPressed && alreadyOnLadder && player.y < lad.topY - 0.4) {
          // Jump off ladder
          player.vy = JUMP_VELOCITY * 0.85;
          player.isGrounded = false;
          break;
        }

        const climbRate = (player.isSprinting ? 5.2 : 3.9) * clampedDt;
        let climbDir = 0;
        if (wishAlong > 0.2 || (startClimbUp && input.jumpPressed)) {
          climbDir = 1;
        } else if (wishAlong < -0.2) {
          climbDir = -1;
        }

        const prevY = player.y;
        player.y = Math.max(
          lad.bottomY,
          Math.min(lad.topY + 0.04, player.y + climbDir * climbRate),
        );
        const spanY = Math.max(0.5, lad.topY - lad.bottomY);
        const u = Math.max(0, Math.min(1, (player.y - lad.bottomY) / spanY));

        // Gently center laterally onto ladder rails and track ladder slope along S
        const targetLat = signedLat * Math.exp(-8 * clampedDt);
        const nextS =
          climbDir > 0 && player.y >= lad.topY - 0.08
            ? horizLen + 0.65 // Step cleanly forward onto laje rooftop
            : climbDir < 0 && player.y <= lad.bottomY + 0.06
              ? Math.max(-0.3, u * horizLen - 0.35) // Step cleanly back onto ground
              : u * horizLen * 0.96;

        const targetX = lad.footX + lad.dirX * nextS - lad.dirZ * targetLat;
        const targetZ = lad.footZ + lad.dirZ * nextS + lad.dirX * targetLat;
        const climbStep = Math.hypot(targetX - player.x, targetZ - player.z, player.y - prevY);

        player.x = targetX;
        player.z = targetZ;
        player.vx = 0;
        player.vz = 0;
        player.vy = 0;
        player.isGrounded = true;
        player.coyoteTimer = COYOTE_TIME;

        if (climbStep > 0.001) {
          const prevStride = Math.floor(player.walkDistance / 1.15);
          player.walkDistance += climbStep;
          if (Math.floor(player.walkDistance / 1.15) > prevStride) {
            stepTrigger = true;
          }
        }
        return { justJumped: false, justLanded: false, stepTrigger };
      }
    }
  }

  // Horizontal integration + sliding collision resolution
  const nextX = player.x + player.vx * clampedDt;
  const nextZ = player.z + player.vz * clampedDt;
  const resolved = resolveHorizontalCollisions(
    nextX,
    nextZ,
    player.y,
    boxColliders,
    cylinderColliders,
  );

  const movedDist = Math.hypot(resolved.x - player.x, resolved.z - player.z);
  player.x = resolved.x;
  player.z = resolved.z;

  // Vertical integration + ground clamping / step-up
  const groundY = surfaceHeightAt(player.x, player.z, player.y);
  const nextY = player.y + player.vy * clampedDt;

  if (nextY <= groundY) {
    if (!player.isGrounded && player.vy < -3.2) {
      justLanded = true;
    }
    player.y = groundY;
    player.vy = 0;
    player.isGrounded = true;
  } else if (player.isGrounded && nextY - groundY <= MAX_STEP_UP && player.vy <= 0) {
    // Smoothly stick to downhill slopes & gentle stairs
    player.y = groundY;
    player.vy = 0;
    player.isGrounded = true;
  } else {
    player.y = nextY;
    player.isGrounded = false;
  }

  // Footstep stride distance tracking (synced to real distance traveled)
  if (player.isGrounded && movedDist > 0.001) {
    const prevStride = Math.floor(player.walkDistance / 1.75);
    player.walkDistance += movedDist;
    const nextStride = Math.floor(player.walkDistance / 1.75);
    if (nextStride > prevStride) {
      stepTrigger = true;
    }
  }

  return { justJumped, justLanded, stepTrigger };
}

export function getCompassInfo(yaw: number): { deg: number; label: string } {
  // yaw = 0 faces -Z (North, 0°). Turning right (negative deltaX -> negative yaw) faces East (90°).
  const rawDeg = ((-yaw * 180) / Math.PI) % 360;
  const deg = Math.round((rawDeg + 360) % 360);
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  const idx = Math.round(deg / 45) % 8;
  return { deg, label: dirs[idx] };
}
