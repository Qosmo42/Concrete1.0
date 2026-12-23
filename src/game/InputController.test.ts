import { describe, expect, it, vi } from 'vitest';
import { InputController, type InputControllerHost } from './InputController';
import { WORLD_2D, type GamePhase } from './types';

function makeHost(phase: GamePhase = 'aiming', viewportWidth = 1280) {
  const canvas = document.createElement('canvas');
  const host: InputControllerHost = {
    canvas,
    getPhase: () => phase,
    hasLoadedBird: () => true,
    isPrecisionAim: () => false,
    getViewportWidth: () => viewportWidth,
    screenToWorld: (sx, sy) => ({ x: sx, y: sy }),
    onTriggerAbility: vi.fn(),
    onLaunchBird: vi.fn(),
    onAimResetHint: vi.fn(),
    onResize: vi.fn(),
    onVisibilityChange: vi.fn(),
  };
  return {
    canvas,
    host,
    setPhase(next: GamePhase) {
      phase = next;
    },
  };
}

describe('InputController', () => {
  it('isolates multi-touch pointers and resets aim safely on pointercancel', () => {
    const { canvas, host } = makeHost('aiming', 390);
    const controller = new InputController(host);
    controller.bind();
    expect(controller.isBound()).toBe(true);

    // Primary finger starts aiming
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 200, clientY: 400, bubbles: true }),
    );
    expect(controller.isAiming).toBe(true);

    // Stray second finger must not hijack or release the primary pull
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 20, clientY: 400 }));
    expect(controller.powerPct).toBe(0);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientX: 20, clientY: 400 }));
    expect(controller.isAiming).toBe(true);
    expect(host.onLaunchBird).not.toHaveBeenCalled();

    // Primary pointer move pulls the pouch back and computes launch power
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 120, clientY: 420 }));
    expect(controller.powerPct).toBeGreaterThan(0);

    // OS touch interruption (pointercancel) resets aim without launching
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
    expect(controller.isAiming).toBe(false);
    expect(controller.powerPct).toBe(0);
    expect(controller.pouchX).toBe(WORLD_2D.SLING_X);
    expect(host.onLaunchBird).not.toHaveBeenCalled();

    controller.dispose();
    expect(controller.isBound()).toBe(false);
  });

  it('amplifies touch drag responsiveness on compact portrait screens', () => {
    const desktop = makeHost('aiming', 1280);
    const dCtrl = new InputController(desktop.host);
    dCtrl.bind();
    desktop.canvas.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 200, clientY: 400, pointerType: 'touch' }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 400, pointerType: 'touch' }),
    );

    const mobile = makeHost('aiming', 390);
    const mCtrl = new InputController(mobile.host);
    mCtrl.bind();
    mobile.canvas.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 200, clientY: 400, pointerType: 'touch' }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 150, clientY: 400, pointerType: 'touch' }),
    );

    expect(mCtrl.powerPct).toBeGreaterThan(dCtrl.powerPct);

    dCtrl.dispose();
    mCtrl.dispose();
  });

  it('handles hand pinch grab, release launch, open-palm reset, and mid-air ability trigger', () => {
    const { host, setPhase } = makeHost('aiming');
    const controller = new InputController(host);

    controller.applyHandInput({
      hasHand: true,
      gesture: 'pinch',
      cursorX: 0.5,
      cursorY: 0.5,
      pinchDistance: 0.02,
      handScale: 0.25,
      openPalmReset: false,
    });
    expect(controller.isAiming).toBe(true);
    expect(controller.aimSource).toBe('hand');

    controller.applyHandInput({
      hasHand: true,
      gesture: 'pinch',
      cursorX: 0.3,
      cursorY: 0.55,
      pinchDistance: 0.02,
      handScale: 0.25,
      openPalmReset: false,
    });
    expect(controller.powerPct).toBeGreaterThan(0);

    // Open palm cancels aim and notifies host
    controller.applyHandInput({
      hasHand: true,
      gesture: 'open_palm',
      cursorX: 0.3,
      cursorY: 0.55,
      pinchDistance: 0.14,
      handScale: 0.25,
      openPalmReset: true,
    });
    expect(controller.isAiming).toBe(false);
    expect(host.onAimResetHint).toHaveBeenCalledWith('Aim reset');

    // Re-pinch and release launches
    controller.applyHandInput({
      hasHand: true,
      gesture: 'pinch',
      cursorX: 0.5,
      cursorY: 0.5,
      pinchDistance: 0.02,
      handScale: 0.25,
      openPalmReset: false,
    });
    controller.applyHandInput({
      hasHand: true,
      gesture: 'point',
      cursorX: 0.35,
      cursorY: 0.55,
      pinchDistance: 0.11,
      handScale: 0.25,
      openPalmReset: false,
    });
    expect(host.onLaunchBird).toHaveBeenCalledTimes(1);

    // Pinch while launched triggers ability
    setPhase('launched');
    controller.applyHandInput({
      hasHand: true,
      gesture: 'pinch',
      cursorX: 0.5,
      cursorY: 0.5,
      pinchDistance: 0.02,
      handScale: 0.25,
      openPalmReset: false,
    });
    expect(host.onTriggerAbility).toHaveBeenCalledTimes(1);
  });

  it('detaches window and document listeners cleanly on dispose', () => {
    const { host } = makeHost('aiming');
    const controller = new InputController(host);
    controller.bind();

    window.dispatchEvent(new Event('resize'));
    expect(host.onResize).toHaveBeenCalledTimes(1);

    controller.dispose();
    window.dispatchEvent(new Event('resize'));
    expect(host.onResize).toHaveBeenCalledTimes(1);
  });
});
