import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { describe, expect, it, vi } from 'vitest';
import {
  RIGHT_CLICK_MAX_DRAG_PX,
  WHEEL_PAN_DISTANCE_SCALE,
  WORKBENCH_TARGET_BOUNDS,
  clampOrbitTargetWithCamera,
  classifyWheelPanGesture,
  configureWorkbenchOrbitControls,
  isEditableKeyboardTarget,
  panCameraAndTargetOnBenchPlane,
} from '../src/engine3d/cameraNavigation';
import { StudioEngine } from '../src/engine3d/StudioEngine';

function createStubOrbitDomElement(): HTMLElement {
  const noop = () => {};
  const ownerDoc = {
    addEventListener: noop,
    removeEventListener: noop,
    pointerLockElement: null,
  };
  return {
    style: { touchAction: '', cursor: '' },
    clientWidth: 1280,
    clientHeight: 720,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      right: 1280,
      bottom: 720,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
    getRootNode: () => ownerDoc,
    ownerDocument: ownerDoc,
    addEventListener: noop,
    removeEventListener: noop,
    setPointerCapture: noop,
    releasePointerCapture: noop,
  } as unknown as HTMLElement;
}

describe('Phase 23 — Effortless CAD-Grade 3D Camera Navigation & Mouse-Button + Scroll Panning', () => {
  it('configures OrbitControls with planar XZ panning, Middle+Right pan, zoomToCursor, and extended bench reach', () => {
    const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.004, 15);
    camera.position.set(0, 0.34, 0.38);
    const controls = new OrbitControls(camera, createStubOrbitDomElement());

    configureWorkbenchOrbitControls(controls);

    expect(controls.screenSpacePanning).toBe(false);
    expect(controls.zoomToCursor).toBe(true);
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.ROTATE);
    expect(controls.mouseButtons.MIDDLE).toBe(THREE.MOUSE.PAN);
    expect(controls.mouseButtons.RIGHT).toBe(THREE.MOUSE.PAN);
    expect(controls.enableDamping).toBe(true);
    expect(controls.dampingFactor).toBeCloseTo(0.085, 5);
    expect(controls.panSpeed).toBeCloseTo(1.25, 5);
    expect(controls.rotateSpeed).toBeCloseTo(0.88, 5);
    expect(controls.zoomSpeed).toBeCloseTo(1.08, 5);
    expect(controls.minDistance).toBeCloseTo(0.032, 5);
    expect(controls.maxDistance).toBeCloseTo(3.0, 5);
    expect(controls.maxPolarAngle).toBeCloseTo(Math.PI * 0.488, 5);

    controls.dispose();
  });

  it('pans camera and target strictly parallel to the XZ workbench plane across home, rotated yaw, and nadir views', () => {
    // 1. Standard home view looking toward -Z
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.004, 15);
    const target = new THREE.Vector3(0, 0.012, -0.02);
    cam.position.set(0, 0.34, 0.38);
    cam.lookAt(target);
    const initOffset = cam.position.clone().sub(target);

    const res = panCameraAndTargetOnBenchPlane(cam, target, 0.12, 0.08);
    expect(res.moved).toBe(true);
    expect(target.x).toBeCloseTo(0.12, 5);
    expect(target.y).toBeCloseTo(0.012, 5);
    expect(target.z).toBeCloseTo(-0.10, 5);
    expect(cam.position.y).toBeCloseTo(0.34, 5);
    // Exact camera-to-target vector preserved (zero unintended tilt!)
    expect(cam.position.clone().sub(target).distanceTo(initOffset)).toBeLessThan(1e-7);

    // 2. Rotated 90° view (camera sits on +X looking toward -X)
    target.set(0, 0.02, 0);
    cam.position.set(0.4, 0.3, 0);
    cam.lookAt(target);
    const resRot = panCameraAndTargetOnBenchPlane(cam, target, 0.1, 0.05);
    expect(resRot.moved).toBe(true);
    // Facing -X: Right is -Z, Forward is -X
    expect(target.x).toBeCloseTo(-0.05, 5);
    expect(target.z).toBeCloseTo(-0.1, 5);
    expect(cam.position.y).toBeCloseTo(0.3, 5);

    // 3. Pure top-down nadir view (safe fallback without NaN)
    target.set(0, 0.01, 0);
    cam.position.set(0, 0.5, 0);
    cam.lookAt(target);
    const resNadir = panCameraAndTargetOnBenchPlane(cam, target, 0.05, 0.04);
    expect(resNadir.moved).toBe(true);
    expect(Number.isFinite(target.x)).toBe(true);
    expect(Number.isFinite(target.z)).toBe(true);
    expect(cam.position.y).toBeCloseTo(0.5, 5);
  });

  it('softly clamps OrbitControls target inside extended workbench bounds without changing camera angle', () => {
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.004, 15);
    const target = new THREE.Vector3(1.05, 0.02, 0.65);
    cam.position.set(1.05, 0.32, 1.0);
    cam.lookAt(target);
    const initOffset = cam.position.clone().sub(target);

    // Pan beyond +X and -Z bounds
    panCameraAndTargetOnBenchPlane(cam, target, 0.4, 0.5);
    expect(target.x).toBeCloseTo(WORKBENCH_TARGET_BOUNDS.maxX, 5);
    expect(cam.position.clone().sub(target).distanceTo(initOffset)).toBeLessThan(1e-7);

    // Soft clamp also enforces Y ∈ [0.0, 0.38] and Z ∈ [-0.76, 0.76] while translating camera identically
    target.set(-1.6, 0.55, -1.05);
    cam.position.copy(target).add(initOffset);
    const clamped = clampOrbitTargetWithCamera(cam, target);
    expect(clamped).toBe(true);
    expect(target.x).toBe(WORKBENCH_TARGET_BOUNDS.minX);
    expect(target.y).toBe(WORKBENCH_TARGET_BOUNDS.maxY);
    expect(target.z).toBe(WORKBENCH_TARGET_BOUNDS.minZ);
    expect(cam.position.clone().sub(target).distanceTo(initOffset)).toBeLessThan(1e-7);
  });

  it('classifies all 5 mouse-button/modifier/trackpad scroll-panning gestures and preserves normal/Ctrl zoom', () => {
    const dist = 0.5;
    const scale = dist * WHEEL_PAN_DISTANCE_SCALE;

    // 1. Hold Left Mouse Button + Wheel -> deltaY pans Left/Right, deltaX pans Forward/Backward, suppresses click
    const leftHold = classifyWheelPanGesture(
      { deltaX: 20, deltaY: 100, buttons: 1, shiftKey: false, altKey: false, ctrlKey: false },
      dist
    );
    expect(leftHold.kind).toBe('pan');
    expect(leftHold.rightDeltaM).toBeCloseTo(100 * scale, 6);
    expect(leftHold.forwardDeltaM).toBeCloseTo(-20 * scale, 6);
    expect(leftHold.suppressPointerClick).toBe(true);
    expect(leftHold.interceptWheel).toBe(true);

    // 2. Hold Right OR Middle Mouse Button + Wheel -> deltaY pans Forward/Backward, deltaX pans Left/Right
    for (const btn of [2, 4]) {
      const btnHold = classifyWheelPanGesture(
        { deltaX: 30, deltaY: 120, buttons: btn, shiftKey: false, altKey: false, ctrlKey: false },
        dist
      );
      expect(btnHold.kind).toBe('pan');
      expect(btnHold.forwardDeltaM).toBeCloseTo(-120 * scale, 6);
      expect(btnHold.rightDeltaM).toBeCloseTo(30 * scale, 6);
      expect(btnHold.suppressPointerClick).toBe(true);
      expect(btnHold.interceptWheel).toBe(true);
    }

    // 3. Shift + Wheel -> horizontal Left/Right pan (both standard deltaY and OS-swapped deltaX)
    const shiftY = classifyWheelPanGesture(
      { deltaX: 0, deltaY: -100, buttons: 0, shiftKey: true, altKey: false, ctrlKey: false },
      dist
    );
    expect(shiftY.kind).toBe('pan');
    expect(shiftY.rightDeltaM).toBeCloseTo(-100 * scale, 6);
    expect(shiftY.forwardDeltaM).toBe(0);

    const shiftSwappedX = classifyWheelPanGesture(
      { deltaX: 100, deltaY: 0, buttons: 0, shiftKey: true, altKey: false, ctrlKey: false },
      dist
    );
    expect(shiftSwappedX.kind).toBe('pan');
    expect(shiftSwappedX.rightDeltaM).toBeCloseTo(100 * scale, 6);

    // 4. Alt + Wheel -> Forward/Backward pan
    const altWheel = classifyWheelPanGesture(
      { deltaX: 0, deltaY: -100, buttons: 0, shiftKey: false, altKey: true, ctrlKey: false },
      dist
    );
    expect(altWheel.kind).toBe('pan');
    expect(altWheel.forwardDeltaM).toBeCloseTo(100 * scale, 6);
    expect(altWheel.rightDeltaM).toBe(0);

    // 5. Laptop 2-finger horizontal trackpad scroll -> Left/Right pan
    const trackpadH = classifyWheelPanGesture(
      { deltaX: 40, deltaY: 0, buttons: 0, shiftKey: false, altKey: false, ctrlKey: false },
      dist
    );
    expect(trackpadH.kind).toBe('pan');
    expect(trackpadH.rightDeltaM).toBeCloseTo(40 * scale, 6);

    // Plain vertical scroll & Ctrl+Wheel stay zoom
    expect(
      classifyWheelPanGesture(
        { deltaX: 0, deltaY: 120, buttons: 0, shiftKey: false, altKey: false, ctrlKey: false },
        dist
      ).kind
    ).toBe('zoom');
    expect(
      classifyWheelPanGesture(
        { deltaX: 40, deltaY: 120, buttons: 0, shiftKey: false, altKey: false, ctrlKey: true },
        dist
      ).kind
    ).toBe('zoom');
  });

  it('StudioEngine handles Hold-Left+Wheel panning without firing click, enforces <5px right-click drag guard, and supports Space hand-pan', () => {
    const engine = new StudioEngine();
    const dom = createStubOrbitDomElement();
    const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.004, 15);
    camera.position.set(0, 0.34, 0.38);
    const controls = new OrbitControls(camera, dom);
    configureWorkbenchOrbitControls(controls);
    controls.target.set(0, 0.012, -0.02);
    controls.update();

    const eng = engine as unknown as {
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      renderer: { domElement: HTMLElement };
      canvasRect: DOMRect;
      onPointerDown: (e: PointerEvent) => void;
      onWheel: (e: WheelEvent) => void;
      onPointerUp: (e: PointerEvent) => void;
      onKeyDown: (e: KeyboardEvent) => void;
      onKeyUp: (e: KeyboardEvent) => void;
      onWindowBlur: () => void;
      handleLeftClick: () => void;
      handleRightClick: () => void;
    };
    eng.camera = camera;
    eng.controls = controls;
    eng.renderer = { domElement: dom };
    eng.canvasRect = dom.getBoundingClientRect();

    const leftClickSpy = vi.spyOn(eng, 'handleLeftClick').mockImplementation(() => {});
    const rightClickSpy = vi.spyOn(eng, 'handleRightClick').mockImplementation(() => {});

    // 1. Hold Left Mouse Button + Scroll Wheel pans horizontally & suppresses click on pointerup!
    const startTargetX = controls.target.x;
    eng.onPointerDown({ clientX: 640, clientY: 360, button: 0, buttons: 1 } as PointerEvent);
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    eng.onWheel({
      clientX: 640,
      clientY: 360,
      deltaX: 0,
      deltaY: 120,
      deltaMode: 0,
      buttons: 1,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      preventDefault,
      stopPropagation,
    } as unknown as WheelEvent);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(controls.target.x).toBeGreaterThan(startTargetX + 0.05);
    expect(controls.target.y).toBeCloseTo(0.012, 5);
    eng.onPointerUp({ clientX: 640, clientY: 360, button: 0, buttons: 0 } as PointerEvent);
    expect(leftClickSpy).not.toHaveBeenCalled();

    // 2. Right-Click Drag >= 5px does NOT trigger handleRightClick, while quick < 5px right-click DOES!
    eng.onPointerDown({ clientX: 400, clientY: 300, button: 2, buttons: 2 } as PointerEvent);
    eng.onPointerUp({
      clientX: 400 + RIGHT_CLICK_MAX_DRAG_PX,
      clientY: 300,
      button: 2,
      buttons: 0,
    } as PointerEvent);
    expect(rightClickSpy).not.toHaveBeenCalled();

    eng.onPointerDown({ clientX: 400, clientY: 300, button: 2, buttons: 2 } as PointerEvent);
    eng.onPointerUp({ clientX: 402, clientY: 301, button: 2, buttons: 0 } as PointerEvent);
    expect(rightClickSpy).toHaveBeenCalledTimes(1);

    // 3. Space key switches LEFT to PAN (with grab cursor) and restores ROTATE on keyup/blur, ignoring <input>
    const spacePrevent = vi.fn();
    eng.onKeyDown({
      code: 'Space',
      key: ' ',
      target: dom,
      preventDefault: spacePrevent,
    } as unknown as KeyboardEvent);
    expect(spacePrevent).toHaveBeenCalledTimes(1);
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.PAN);
    expect(dom.style.cursor).toBe('grab');

    eng.onKeyUp({ code: 'Space', key: ' ', shiftKey: false } as KeyboardEvent);
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.ROTATE);
    expect(dom.style.cursor).toBe('default');

    // Editable <input> target is NEVER hijacked by Space or Arrow keys
    const fakeInput = { tagName: 'INPUT', isContentEditable: false };
    expect(isEditableKeyboardTarget(fakeInput as unknown as EventTarget)).toBe(true);
    const inputPrevent = vi.fn();
    eng.onKeyDown({
      code: 'Space',
      key: ' ',
      target: fakeInput,
      preventDefault: inputPrevent,
    } as unknown as KeyboardEvent);
    expect(inputPrevent).not.toHaveBeenCalled();
    expect(controls.mouseButtons.LEFT).toBe(THREE.MOUSE.ROTATE);

    // 4. Arrow keys queue smooth panning and clear on keyup/blur; W/A/S/D remain untouched for tools
    const arrowPrevent = vi.fn();
    eng.onKeyDown({
      code: 'ArrowRight',
      key: 'ArrowRight',
      shiftKey: true,
      target: dom,
      preventDefault: arrowPrevent,
    } as unknown as KeyboardEvent);
    expect(arrowPrevent).toHaveBeenCalledTimes(1);
    const heldArrows = (engine as unknown as { heldArrowKeys: Set<string>; arrowShiftHeld: boolean });
    expect(heldArrows.heldArrowKeys.has('ArrowRight')).toBe(true);
    expect(heldArrows.arrowShiftHeld).toBe(true);

    eng.onWindowBlur();
    expect(heldArrows.heldArrowKeys.size).toBe(0);
    expect(heldArrows.arrowShiftHeld).toBe(false);

    const wPrevent = vi.fn();
    eng.onKeyDown({
      code: 'KeyW',
      key: 'w',
      target: dom,
      preventDefault: wPrevent,
    } as unknown as KeyboardEvent);
    expect(wPrevent).not.toHaveBeenCalled();

    controls.dispose();
  });
});
