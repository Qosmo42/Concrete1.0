import type { CameraMode } from './types';

export function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

/**
 * Shortest-angle exponential smoothing around +Y yaw so crossing +-PI never spins 360 deg.
 */
export function stepCameraYaw(
  currentYaw: number,
  targetYaw: number,
  dt: number,
  isDrifting: boolean
): number {
  const stiffness = isDrifting ? 5.0 : 7.5;
  const diff = normalizeAngle(targetYaw - currentYaw);
  const alpha = 1 - Math.exp(-stiffness * dt);
  return normalizeAngle(currentYaw + diff * alpha);
}

export interface CameraRigParams {
  distance: number;
  height: number;
  lookAhead: number;
  targetY: number;
  posDamp: number;
}

export function getCameraRigParams(mode: CameraMode): CameraRigParams {
  switch (mode) {
    case 'rally':
      return { distance: 18.0, height: 14.0, lookAhead: 10.0, targetY: 0.8, posDamp: 7.5 };
    case 'top':
      return { distance: 8.5, height: 34.0, lookAhead: 8.0, targetY: 0.0, posDamp: 8.5 };
    case 'chase':
    default:
      return { distance: 11.5, height: 5.2, lookAhead: 7.5, targetY: 1.2, posDamp: 10.0 };
  }
}

export function cycleCameraMode(current: CameraMode): CameraMode {
  if (current === 'chase') return 'rally';
  if (current === 'rally') return 'top';
  return 'chase';
}
