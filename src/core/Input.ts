import { damp } from './math';

const AIM_KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
};

/** Mouse (pointer-locked) and keyboard state, reduced to aim deltas, trigger and zoom. */
export class Input {
  onLockLost: () => void = () => {};
  onKey: (code: string) => void = () => {};
  enabled = false;
  private dx = 0;
  private dy = 0;
  private mouseFire = false;
  private mouseZoom = false;
  private keys = new Set<string>();
  private releasing = false;
  private kx = 0;
  private ky = 0;

  constructor(private el: HTMLElement) {
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      // Some browsers report one huge delta when the lock engages.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) this.mouseFire = true;
      if (e.button === 2) this.mouseZoom = true;
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false;
      if (e.button === 2) this.mouseZoom = false;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (this.enabled && (e.code in AIM_KEYS || e.code === 'Space')) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.reset(); this.onLockLost(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.onLockLost(); } });
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) return;
      // The event for our own unlock() arrives late and must not pause a mission started since.
      if (this.releasing) this.releasing = false;
      else this.onLockLost();
    });
    document.addEventListener('pointerlockerror', () => {});
  }

  get locked(): boolean { return document.pointerLockElement === this.el; }
  get firing(): boolean { return this.enabled && (this.mouseFire || this.keys.has('Space')); }
  get zoom(): boolean { return this.enabled && (this.mouseZoom || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')); }

  /**
   * Browsers refuse to re-lock for about a second after Esc, so retry briefly.
   * If locking is impossible the game still plays with the free cursor.
   */
  async lock(stillWanted: () => boolean): Promise<void> {
    for (let i = 0; i < 8 && stillWanted() && !this.locked; i++) {
      try {
        await this.el.requestPointerLock();
        return;
      } catch { await new Promise((r) => setTimeout(r, 250)); }
    }
  }
  unlock(): void {
    if (!this.locked) return;
    this.releasing = true;
    document.exitPointerLock();
  }
  reset(): void { this.dx = this.dy = 0; this.mouseFire = this.mouseZoom = false; this.keys.clear(); }

  /** Radians to turn this frame. */
  consume(dt: number, radPerPx: number, keyRate: number): { yaw: number; pitch: number } {
    let wx = 0, wy = 0;
    if (this.enabled) for (const k of this.keys) { const a = AIM_KEYS[k]; if (a) { wx += a[0]; wy += a[1]; } }
    this.kx = damp(this.kx, Math.sign(wx), wx ? 7 : 18, dt);
    this.ky = damp(this.ky, Math.sign(wy), wy ? 7 : 18, dt);
    const out = { yaw: this.dx * radPerPx + this.kx * keyRate * dt, pitch: -this.dy * radPerPx + this.ky * keyRate * 0.7 * dt };
    this.dx = this.dy = 0;
    return out;
  }
}
