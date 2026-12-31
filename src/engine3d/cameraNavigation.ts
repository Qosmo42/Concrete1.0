/**
 * CircuitLoft — Phase 23 CAD-Grade 3D Camera Navigation & Bench-Plane Panning
 *
 * Pure, zero-allocation Three.js camera navigation utilities powering StudioEngine:
 * - Planar ESD-workbench OrbitControls configuration (`screenSpacePanning = false`, `zoomToCursor = true`,
 *   Middle & Right drag pan, generous extended-workbench target bounds)
 * - Exact camera-basis projection onto the horizontal XZ workbench plane (`panCameraAndTargetOnBenchPlane`)
 * - Mouse-Button + Scroll Wheel, Shift/Alt + Wheel, and 2-finger horizontal trackpad gesture classifier
 */

import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface WorkbenchTargetBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Generous extended engineering workbench bounds covering central ESD mat + outer-desk instrument wings */
export const WORKBENCH_TARGET_BOUNDS: Readonly<WorkbenchTargetBounds> = {
  minX: -1.16,
  maxX: 1.16,
  minY: 0.0,
  maxY: 0.38,
  minZ: -0.76,
  maxZ: 0.76,
};

/** Distance-proportional scroll-pan sensitivity (`meters per normalized wheel pixel * cameraDist`) */
export const WHEEL_PAN_DISTANCE_SCALE = 0.0014;

/** Maximum pointer movement (CSS px) for a right-click to fire quick context/cancel/waypoint actions */
export const RIGHT_CLICK_MAX_DRAG_PX = 5;

const _colX = new THREE.Vector3();
const _colY = new THREE.Vector3();
const _colZ = new THREE.Vector3();
const _panRight = new THREE.Vector3();
const _panForward = new THREE.Vector3();

/**
 * Configure OrbitControls for effortless CAD-grade planar workbench navigation:
 * - Strict XZ bench-plane panning (`screenSpacePanning = false`)
 * - Both Middle-Click Drag & Right-Click Drag pan across the entire workbench
 * - Cursor-targeted zooming (`zoomToCursor = true`)
 * - Responsive damping, closer macro zoom (`32 mm`), and wide full-bench reach (`2.4 m`)
 */
export function configureWorkbenchOrbitControls(controls: OrbitControls): void {
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.panSpeed = 1.25;
  controls.rotateSpeed = 0.88;
  controls.zoomSpeed = 1.08;
  controls.minDistance = 0.032;
  controls.maxDistance = 3.0;
  controls.maxPolarAngle = Math.PI * 0.488;
}

/**
 * Project the camera's local Right (`+X_cam`) and Forward (`-Z_cam`) basis vectors onto the
 * horizontal XZ workbench plane (`y = 0`), with a safe nadir/top-down fallback to `+Y_cam`.
 */
export function computeBenchPlanePanVectors(
  camera: THREE.Camera,
  outRight: THREE.Vector3,
  outForward: THREE.Vector3
): void {
  camera.updateMatrixWorld();
  camera.matrixWorld.extractBasis(_colX, _colY, _colZ);

  // Forward = -Z_cam projected onto XZ; if looking straight down, fall back to +Y_cam projected onto XZ
  outForward.set(-_colZ.x, 0, -_colZ.z);
  if (outForward.lengthSq() < 1e-6) {
    outForward.set(_colY.x, 0, _colY.z);
  }
  if (outForward.lengthSq() < 1e-6) {
    outForward.set(0, 0, -1);
  } else {
    outForward.normalize();
  }

  // Right = +X_cam projected onto XZ; fallback perpendicular to outForward on XZ
  outRight.set(_colX.x, 0, _colX.z);
  if (outRight.lengthSq() < 1e-6) {
    outRight.set(-outForward.z, 0, outForward.x);
  } else {
    outRight.normalize();
  }
}

/**
 * Softly clamp `target` inside the extended workbench bounds while applying the exact same
 * offset correction to `camera.position` so hitting the bench edge never tilts or orbits the view.
 */
export function clampOrbitTargetWithCamera(
  camera: THREE.Camera,
  target: THREE.Vector3,
  bounds: Readonly<WorkbenchTargetBounds> = WORKBENCH_TARGET_BOUNDS
): boolean {
  const cx = THREE.MathUtils.clamp(target.x, bounds.minX, bounds.maxX);
  const cy = THREE.MathUtils.clamp(target.y, bounds.minY, bounds.maxY);
  const cz = THREE.MathUtils.clamp(target.z, bounds.minZ, bounds.maxZ);
  const dx = cx - target.x;
  const dy = cy - target.y;
  const dz = cz - target.z;
  if (dx === 0 && dy === 0 && dz === 0) {
    return false;
  }
  target.set(cx, cy, cz);
  camera.position.x += dx;
  camera.position.y += dy;
  camera.position.z += dz;
  return true;
}

export interface BenchPlanePanResult {
  appliedDx: number;
  appliedDz: number;
  moved: boolean;
}

/**
 * Translate BOTH `camera.position` and `target` strictly parallel to the ESD workbench plane (XZ),
 * clamped softly inside `bounds` without changing camera altitude or viewing angle.
 */
export function panCameraAndTargetOnBenchPlane(
  camera: THREE.Camera,
  target: THREE.Vector3,
  rightDeltaM: number,
  forwardDeltaM: number,
  bounds: Readonly<WorkbenchTargetBounds> = WORKBENCH_TARGET_BOUNDS
): BenchPlanePanResult {
  if (
    !Number.isFinite(rightDeltaM) ||
    !Number.isFinite(forwardDeltaM) ||
    (Math.abs(rightDeltaM) < 1e-9 && Math.abs(forwardDeltaM) < 1e-9)
  ) {
    return { appliedDx: 0, appliedDz: 0, moved: false };
  }

  computeBenchPlanePanVectors(camera, _panRight, _panForward);
  const rawDx = _panRight.x * rightDeltaM + _panForward.x * forwardDeltaM;
  const rawDz = _panRight.z * rightDeltaM + _panForward.z * forwardDeltaM;

  const clampedX = THREE.MathUtils.clamp(target.x + rawDx, bounds.minX, bounds.maxX);
  const clampedZ = THREE.MathUtils.clamp(target.z + rawDz, bounds.minZ, bounds.maxZ);
  const appliedDx = clampedX - target.x;
  const appliedDz = clampedZ - target.z;

  if (Math.abs(appliedDx) < 1e-9 && Math.abs(appliedDz) < 1e-9) {
    return { appliedDx: 0, appliedDz: 0, moved: false };
  }

  target.x = clampedX;
  target.z = clampedZ;
  camera.position.x += appliedDx;
  camera.position.z += appliedDz;
  return { appliedDx, appliedDz, moved: true };
}

export interface WheelPanGestureInput {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  /** Bitmask of currently pressed mouse buttons (`1 = Left`, `2 = Right`, `4 = Middle`) */
  buttons: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
}

export interface WheelPanGestureResult {
  kind: 'zoom' | 'pan';
  rightDeltaM: number;
  forwardDeltaM: number;
  /** True when wheel panning occurred while a mouse button was held (suppress subsequent mouse-up click!) */
  suppressPointerClick: boolean;
  /** True when the wheel event should be intercepted (`preventDefault` + `stopPropagation`) */
  interceptWheel: boolean;
}

function normalizeWheelDeltaPx(delta: number, deltaMode: number | undefined): number {
  if (!Number.isFinite(delta) || delta === 0) return 0;
  const mult = deltaMode === 1 ? 32 : deltaMode === 2 ? 240 : 1;
  return THREE.MathUtils.clamp(delta * mult, -400, 400);
}

/**
 * Classify mouse-wheel / trackpad gestures into planar bench panning vs standard OrbitControls zoom:
 * 1. Hold Left Mouse Button + Wheel -> `deltaY` pans Left/Right, `deltaX` pans Forward/Backward (+ suppress click)
 * 2. Hold Right OR Middle Button + Wheel -> `deltaY` pans Forward/Backward, `deltaX` pans Left/Right (+ suppress click)
 * 3. `Shift + Wheel` -> pans Left/Right (`deltaY || deltaX`)
 * 4. `Alt + Wheel` -> pans Forward/Backward (`-deltaY`)
 * 5. Laptop 2-finger horizontal trackpad scroll (`|deltaX| > 2 && !ctrlKey`) -> pans Left/Right (`deltaX`)
 */
export function classifyWheelPanGesture(
  input: WheelPanGestureInput,
  cameraDistanceM: number
): WheelPanGestureResult {
  const noPan: WheelPanGestureResult = {
    kind: 'zoom',
    rightDeltaM: 0,
    forwardDeltaM: 0,
    suppressPointerClick: false,
    interceptWheel: false,
  };

  if (input.ctrlKey) return noPan;

  const dx = normalizeWheelDeltaPx(input.deltaX, input.deltaMode);
  const dy = normalizeWheelDeltaPx(input.deltaY, input.deltaMode);
  const scale = Math.max(0.032, cameraDistanceM) * WHEEL_PAN_DISTANCE_SCALE;

  // 1. Hold Left Mouse Button + Scroll Wheel
  if ((input.buttons & 1) !== 0) {
    return {
      kind: 'pan',
      rightDeltaM: dy * scale,
      forwardDeltaM: -dx * scale,
      suppressPointerClick: true,
      interceptWheel: true,
    };
  }

  // 2. Hold Right Mouse Button OR Middle Mouse Button + Scroll Wheel
  if ((input.buttons & 2) !== 0 || (input.buttons & 4) !== 0) {
    return {
      kind: 'pan',
      rightDeltaM: dx * scale,
      forwardDeltaM: -dy * scale,
      suppressPointerClick: true,
      interceptWheel: true,
    };
  }

  // 3. Shift + Wheel -> horizontal Left/Right pan (supports browsers that swap Shift+Wheel into deltaX)
  if (input.shiftKey) {
    const primary = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    return {
      kind: 'pan',
      rightDeltaM: primary * scale,
      forwardDeltaM: 0,
      suppressPointerClick: false,
      interceptWheel: true,
    };
  }

  // 4. Alt + Wheel -> Forward/Backward pan
  if (input.altKey) {
    return {
      kind: 'pan',
      rightDeltaM: 0,
      forwardDeltaM: -dy * scale,
      suppressPointerClick: false,
      interceptWheel: true,
    };
  }

  // 5. Laptop 2-finger horizontal trackpad scroll (`|deltaX| > 2 && !ctrlKey`, dominant horizontal intent)
  if (Math.abs(input.deltaX) > 2 && Math.abs(input.deltaX) >= Math.abs(input.deltaY) * 0.5) {
    return {
      kind: 'pan',
      rightDeltaM: dx * scale,
      forwardDeltaM: 0,
      suppressPointerClick: false,
      interceptWheel: true,
    };
  }

  return noPan;
}

/** True when a keyboard event originates from (or focus sits inside) an editable text input */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
