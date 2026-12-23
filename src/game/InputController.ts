import { soundEngine } from './audio';
import { WORLD_2D, type GamePhase, type HandInputState } from './types';

export interface AimState {
  isAiming: boolean;
  aimSource: 'none' | 'mouse' | 'hand';
  pouchX: number;
  pouchY: number;
  launchVx: number;
  launchVy: number;
  powerPct: number;
  pitchDeg: number;
  handCursor: { x: number; y: number; visible: boolean; pinching: boolean };
}

export interface InputControllerHost {
  canvas: HTMLCanvasElement;
  getPhase: () => GamePhase;
  hasLoadedBird: () => boolean;
  isPrecisionAim: () => boolean;
  getViewportWidth: () => number;
  screenToWorld: (sx: number, sy: number) => { x: number; y: number };
  onTriggerAbility: () => void;
  onLaunchBird: () => void;
  onAimResetHint: (msg: string) => void;
  onResize: () => void;
  onVisibilityChange: (hidden: boolean) => void;
}

/**
 * Coordinates mouse, multi-touch mobile, pointercancel, webcam hand gestures,
 * resize, and visibility events for FeatherFling2DEngine.
 */
export class InputController {
  public isAiming = false;
  public aimSource: 'none' | 'mouse' | 'hand' = 'none';
  public pouchX = WORLD_2D.SLING_X;
  public pouchY = WORLD_2D.POUCH_Y;
  public launchVx = 0;
  public launchVy = 0;
  public powerPct = 0;
  public pitchDeg = 0;
  public handCursor = { x: 0.5, y: 0.5, visible: false, pinching: false };

  private activePointerId: number | null = null;
  private pointerDown = false;
  private pointerStartX = 0;
  private pointerStartY = 0;

  private handWasPinching = false;
  private handGrabX = 0;
  private handGrabY = 0;
  private handGrabScale = 0.2;

  private cleanup: (() => void) | null = null;

  constructor(private readonly host: InputControllerHost) {}

  public bind(): void {
    if (this.cleanup) return;
    const { canvas } = this.host;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2) {
        this.resetAim();
        return;
      }
      // Prevent a second stray finger from hijacking an active mobile slingshot pull
      if (this.pointerDown && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
        return;
      }
      soundEngine.unlock();

      const phase = this.host.getPhase();
      if (phase === 'launched') {
        this.host.onTriggerAbility();
        return;
      }
      if (phase !== 'aiming' || !this.host.hasLoadedBird()) return;

      this.pointerDown = true;
      this.activePointerId = e.pointerId;
      this.isAiming = true;
      this.aimSource = 'mouse';
      this.pointerStartX = e.clientX;
      this.pointerStartY = e.clientY;
      soundEngine.playGrab();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer is not actively tracked (e.g., synthetic pointer events)
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        !this.pointerDown ||
        (this.activePointerId !== null && e.pointerId !== this.activePointerId) ||
        this.aimSource !== 'mouse' ||
        this.host.getPhase() !== 'aiming'
      ) {
        return;
      }
      const wStart = this.host.screenToWorld(this.pointerStartX, this.pointerStartY);
      const wCur = this.host.screenToWorld(e.clientX, e.clientY);

      // On compact portrait screens, slightly amplify drag so full power feels effortless with a thumb
      const isCompactTouch = e.pointerType === 'touch' && this.host.getViewportWidth() < 640;
      const baseScale = isCompactTouch ? 1.25 : 1;
      const dragScale = (this.host.isPrecisionAim() ? 0.48 : 1) * baseScale;

      let dx = (wCur.x - wStart.x) * dragScale;
      let dy = (wCur.y - wStart.y) * dragScale;
      const len = Math.hypot(dx, dy);
      if (len > WORLD_2D.MAX_PULL) {
        dx = (dx / len) * WORLD_2D.MAX_PULL;
        dy = (dy / len) * WORLD_2D.MAX_PULL;
      }
      this.pouchX = Math.min(WORLD_2D.SLING_X - 6, WORLD_2D.SLING_X + dx);
      this.pouchY = Math.min(WORLD_2D.GROUND_Y - 26, Math.max(250, WORLD_2D.POUCH_Y + dy));
      this.updateLaunchVector();
      soundEngine.playStretch(this.powerPct / 100);
    };

    const releasePointer = (e: PointerEvent, cancel: boolean) => {
      if (!this.pointerDown) return;
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

      const pointerId = this.activePointerId;
      this.pointerDown = false;
      this.activePointerId = null;
      if (pointerId !== null) {
        try {
          canvas.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }

      if (cancel) {
        this.resetAim();
        return;
      }
      if (this.aimSource === 'mouse' && this.isAiming && this.host.getPhase() === 'aiming') {
        this.host.onLaunchBird();
      }
    };

    const onPointerUp = (e: PointerEvent) => releasePointer(e, false);
    const onPointerCancel = (e: PointerEvent) => releasePointer(e, true);
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onResize = () => this.host.onResize();
    const onVisibilityChange = () => this.host.onVisibilityChange(document.hidden);

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanup = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.pointerDown = false;
      this.activePointerId = null;
    };
  }

  public dispose(): void {
    if (this.cleanup) {
      this.cleanup();
      this.cleanup = null;
    }
  }

  public isBound(): boolean {
    return this.cleanup !== null;
  }

  public resetAim(): void {
    if (this.isAiming) {
      soundEngine.playCancel();
    }
    this.isAiming = false;
    this.aimSource = 'none';
    this.pointerDown = false;
    this.activePointerId = null;
    this.powerPct = 0;
    this.pitchDeg = 0;
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
    this.launchVx = 0;
    this.launchVy = 0;
  }

  public resetAfterLaunch(): void {
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
    this.isAiming = false;
    this.aimSource = 'none';
    this.powerPct = 0;
  }

  public centerPouch(): void {
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
  }

  public updateLaunchVector(): void {
    const dx = WORLD_2D.SLING_X - this.pouchX;
    const dy = WORLD_2D.POUCH_Y - this.pouchY;
    const pull = Math.hypot(dx, dy);
    this.powerPct = Math.round(Math.min(100, (pull / WORLD_2D.MAX_PULL) * 100));
    this.launchVx = dx * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.launchVy = dy * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.pitchDeg = Math.round(
      (Math.atan2(-this.launchVy, Math.max(0.01, this.launchVx)) * 180) / Math.PI,
    );
  }

  public applyHandInput(input: HandInputState): void {
    this.handCursor = {
      x: input.cursorX,
      y: input.cursorY,
      visible: input.hasHand,
      pinching: input.gesture === 'pinch',
    };

    const phase = this.host.getPhase();

    if (!input.hasHand) {
      if (this.handWasPinching && this.aimSource === 'hand' && this.isAiming) {
        this.host.onLaunchBird();
      }
      this.handWasPinching = false;
      return;
    }

    if (input.openPalmReset && phase === 'aiming' && this.isAiming) {
      this.resetAim();
      this.handWasPinching = false;
      this.host.onAimResetHint('Aim reset');
      return;
    }

    if (phase === 'launched' && input.gesture === 'pinch' && !this.handWasPinching) {
      this.host.onTriggerAbility();
      this.handWasPinching = true;
      return;
    }

    if (phase !== 'aiming' || !this.host.hasLoadedBird()) {
      this.handWasPinching = input.gesture === 'pinch';
      return;
    }

    const pinching = input.gesture === 'pinch';

    if (pinching && !this.handWasPinching && !this.pointerDown) {
      this.isAiming = true;
      this.aimSource = 'hand';
      this.handGrabX = input.cursorX;
      this.handGrabY = input.cursorY;
      this.handGrabScale = input.handScale;
      soundEngine.playGrab();
    }

    if (pinching && this.aimSource === 'hand' && this.isAiming) {
      const dx = (input.cursorX - this.handGrabX) * 440;
      const dy = (input.cursorY - this.handGrabY) * 380;
      const depthPull = (this.handGrabScale - input.handScale) * 520;

      let pullX = dx - depthPull;
      let pullY = dy;
      const len = Math.hypot(pullX, pullY);
      if (len > WORLD_2D.MAX_PULL) {
        pullX = (pullX / len) * WORLD_2D.MAX_PULL;
        pullY = (pullY / len) * WORLD_2D.MAX_PULL;
      }

      const tx = Math.min(WORLD_2D.SLING_X - 8, WORLD_2D.SLING_X + pullX);
      const ty = Math.min(WORLD_2D.GROUND_Y - 26, Math.max(260, WORLD_2D.POUCH_Y + pullY));
      this.pouchX += (tx - this.pouchX) * 0.35;
      this.pouchY += (ty - this.pouchY) * 0.35;

      this.updateLaunchVector();
      soundEngine.playStretch(this.powerPct / 100);
    }

    if (!pinching && this.handWasPinching && this.aimSource === 'hand' && this.isAiming) {
      this.host.onLaunchBird();
    }

    this.handWasPinching = pinching;
  }
}
