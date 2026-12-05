export const MIN_CAMERA_ZOOM = 1.0;
export const MAX_CAMERA_ZOOM = 3.0;
export const BASE_CAMERA_FOV_DEG = 72;
export const ZOOM_HOLD_RATE_PER_SEC = 1.35;
export const ZOOM_TAP_STEP = 0.14;
export const ZOOM_SMOOTH_RATE = 11.0;

export interface CameraZoomState {
  targetZoom: number;
  currentZoom: number;
}

export interface CameraZoomInput {
  zoomInHeld: boolean;
  zoomOutHeld: boolean;
}

function clampZoom(v: number): number {
  if (!Number.isFinite(v)) return MIN_CAMERA_ZOOM;
  return Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, v));
}

export function createInitialCameraZoomState(): CameraZoomState {
  return {
    targetZoom: MIN_CAMERA_ZOOM,
    currentZoom: MIN_CAMERA_ZOOM,
  };
}

export function nudgeCameraZoom(state: CameraZoomState, delta: number): void {
  state.targetZoom = clampZoom(state.targetZoom + delta);
}

export function stepCameraZoom(
  state: CameraZoomState,
  input: CameraZoomInput,
  rawDt: number,
): CameraZoomState {
  const dt = Math.max(0, Math.min(0.4, rawDt));
  const dir = (input.zoomInHeld ? 1 : 0) - (input.zoomOutHeld ? 1 : 0);

  if (dir !== 0 && dt > 0) {
    state.targetZoom = clampZoom(state.targetZoom + dir * ZOOM_HOLD_RATE_PER_SEC * dt);
  }

  state.targetZoom = clampZoom(state.targetZoom);
  const blend = dt > 0 ? 1 - Math.exp(-ZOOM_SMOOTH_RATE * dt) : 0;
  state.currentZoom = clampZoom(
    state.currentZoom + (state.targetZoom - state.currentZoom) * blend,
  );

  if (Math.abs(state.targetZoom - state.currentZoom) < 0.0005) {
    state.currentZoom = state.targetZoom;
  }

  return state;
}

export function zoomMultiplierToNormalizedLevel(zoomMultiplier: number): number {
  const z = clampZoom(zoomMultiplier);
  return (z - MIN_CAMERA_ZOOM) / (MAX_CAMERA_ZOOM - MIN_CAMERA_ZOOM);
}

/**
 * Computes exact vertical FOV (deg) corresponding to optical magnification zoomMultiplier (1x..3x).
 * Formula: fov = 2 * atan(tan(baseFov / 2) / zoomMultiplier).
 */
export function zoomMultiplierToFovDeg(
  zoomMultiplier: number,
  baseFovDeg = BASE_CAMERA_FOV_DEG,
): number {
  const z = clampZoom(zoomMultiplier);
  const halfBaseRad = ((baseFovDeg * Math.PI) / 180) * 0.5;
  const zoomedHalfRad = Math.atan(Math.tan(halfBaseRad) / z);
  return (zoomedHalfRad * 2 * 180) / Math.PI;
}

export function computeZoomSensitivityMultiplier(zoomMultiplier: number): number {
  const z = clampZoom(zoomMultiplier);
  return 1 / z;
}
