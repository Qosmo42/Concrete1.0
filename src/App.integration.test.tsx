import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { FeatherFling2DEngine } from './game/engine2d';
import { isLevelUnlocked, loadProgress } from './game/levels';
import type { BirdType, GameHudSnapshot } from './game/types';
import { createMockCanvas2DContext } from './test/canvasMock';

const trackerMock = vi.hoisted(() => {
  let onStatus: ((status: string, msg: string) => void) | undefined;
  let onHand: ((state: unknown) => void) | undefined;
  let currentStatus = 'idle';
  return {
    start: vi.fn(async () => {
      currentStatus = 'active';
      onStatus?.('active', '');
    }),
    stop: vi.fn(() => {
      currentStatus = 'idle';
      onStatus?.('idle', '');
    }),
    dispose: vi.fn(),
    attachElements: vi.fn(),
    setShowOverlay: vi.fn(),
    getStatus: vi.fn(() => currentStatus),
    emitStatus(status: string, msg = '') {
      currentStatus = status;
      onStatus?.(status, msg);
    },
    emitHand(state: unknown) {
      onHand?.(state);
    },
    setCallbacks(cb: { onStatus?: (status: string, msg: string) => void; onHand?: (state: unknown) => void }) {
      onStatus = cb.onStatus;
      onHand = cb.onHand;
    },
    reset() {
      currentStatus = 'idle';
      onStatus = undefined;
      onHand = undefined;
      this.start.mockClear();
      this.stop.mockClear();
      this.dispose.mockClear();
      this.attachElements.mockClear();
      this.setShowOverlay.mockClear();
      this.getStatus.mockClear();
    },
  };
});

vi.mock('./game/handTracker', () => ({
  HandTracker: class {
    constructor(callbacks: {
      onStatus?: (status: string, msg: string) => void;
      onHand?: (state: unknown) => void;
    }) {
      trackerMock.setCallbacks(callbacks);
    }
    start = trackerMock.start;
    stop = trackerMock.stop;
    dispose = trackerMock.dispose;
    attachElements = trackerMock.attachElements;
    setShowOverlay = trackerMock.setShowOverlay;
    getStatus = trackerMock.getStatus;
  },
}));

describe('App multi-component integration journeys', () => {
  let capturedEngine: FeatherFling2DEngine | null = null;
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId = 1;
  let nowMs = 1000;

  beforeEach(() => {
    window.localStorage.clear();
    trackerMock.reset();
    capturedEngine = null;
    rafQueue = new Map();
    nextRafId = 1;
    nowMs = 1000;

    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() =>
      createMockCanvas2DContext(),
    );

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafQueue.set(id, cb);
        return id;
      }),
    );
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        rafQueue.delete(id);
      }),
    );

    // Capture the real FeatherFling2DEngine instance constructed by App
    const origStartGame = FeatherFling2DEngine.prototype.startGame;
    vi.spyOn(FeatherFling2DEngine.prototype, 'startGame').mockImplementation(function (
      this: FeatherFling2DEngine,
      levelId?: number,
      customBirds?: BirdType[],
    ) {
      capturedEngine = this;
      return origStartGame.call(this, levelId, customBirds);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function flushFrame(dtMs = 60) {
    const entry = Array.from(rafQueue.values())[0];
    if (!entry) return;
    rafQueue.clear();
    nowMs += dtMs;
    entry(nowMs);
  }

  function forceVictory(score = 14500) {
    const internal = capturedEngine as unknown as {
      score: number;
      birdsQueue: string[];
      loadedBirdType: string | null;
      finishVictory: () => void;
    };
    internal.score = score;
    internal.birdsQueue = [];
    internal.loadedBirdType = null;
    internal.finishVictory();
  }

  function forceAiming() {
    const internal = capturedEngine as unknown as {
      state: { phase: string };
      pushHud: (force?: boolean) => void;
      worldToScreenX: (wx: number) => number;
      worldToScreenY: (wy: number) => number;
    };
    internal.state.phase = 'aiming';
    internal.pushHud(true);
    return internal;
  }

  it('customizes the flock and launches level 1 with the selected squad order', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /flock/i }));
    expect(screen.getByRole('heading', { name: /choose your flock/i })).toBeInTheDocument();

    // Select Bomb and assign it into Slot #1
    await user.click(screen.getByRole('button', { name: /Bomb Demolitionist/i }));
    await user.click(screen.getByRole('button', { name: /assign bomb to slot #1/i }));
    expect(screen.getByRole('button', { name: /select slot 1: bomb/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /launch level/i }));

    expect(screen.getByText(/Lv 1/)).toBeInTheDocument();
    // Advance past the brief intro pan so the flock dock appears
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText('Bomb', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Shockwave blast')).toBeInTheDocument();
  });

  it('completes level 1, saves progress, returns to menu, and reflects unlocked progress', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(capturedEngine).not.toBeNull();

    forceVictory(14500);

    expect(await screen.findByRole('heading', { name: /level cleared!/i })).toBeInTheDocument();
    const progress = loadProgress();
    expect(progress[1]).toEqual({
      stars: 2,
      bestScore: 14500,
      completed: true,
    });
    expect(isLevelUnlocked(2, progress)).toBe(true);

    // Return to level select and verify saved score & unlocked Level 2
    await user.click(screen.getByRole('button', { name: /^levels$/i }));
    expect(screen.getByRole('heading', { name: /select level/i })).toBeInTheDocument();
    expect(screen.getByText('14,500')).toBeInTheDocument();
    const level2Card = screen.getByRole('button', { name: /sky island perch/i });
    expect(level2Card).not.toBeDisabled();

    // Return to main menu and verify Continue CTA + total stars
    await user.click(screen.getByRole('button', { name: /^back$/i }));
    expect(screen.getByRole('button', { name: /continue · lv 2/i })).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 30/)).toBeInTheDocument();
  });

  it('advances from victory modal to next level with freshly initialized state', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    forceVictory(12000);

    expect(await screen.findByRole('heading', { name: /level cleared!/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next level/i }));

    expect(screen.getByText(/Lv 2/)).toBeInTheDocument();
    expect(screen.getByText(/Sky Island Perch/)).toBeInTheDocument();
    expect(screen.getByText(/4\/4/)).toBeInTheDocument();
    expect(screen.getByText('Score').parentElement).toHaveTextContent(/Score\s*0/);
  });

  it('resets score, ability state, and bird queue when restarting after activating an ability', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /flock/i }));
    await user.click(screen.getByRole('button', { name: /Chuck Speedster/i }));
    await user.click(screen.getByRole('button', { name: /swap chuck/i }));
    await user.click(screen.getByRole('button', { name: /launch level/i }));

    const internal = capturedEngine as unknown as {
      state: { phase: string };
      input: {
        isAiming: boolean;
        pouchX: number;
        pouchY: number;
        launchVx: number;
        launchVy: number;
      };
      score: number;
      launchBird: () => void;
      emitHud: () => void;
    };

    internal.state.phase = 'aiming';
    internal.input.isAiming = true;
    internal.input.pouchX = 180;
    internal.input.pouchY = 510;
    internal.input.launchVx = 12;
    internal.input.launchVy = -6;
    internal.launchBird();

    const abilityBtn = await screen.findByRole('button', { name: /superspeed dash/i });
    await user.click(abilityBtn);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /superspeed dash/i })).not.toBeInTheDocument();
    });
    expect(internal.score).toBe(200);

    // Restart cleanly clears score and restores full flock
    await user.click(screen.getByRole('button', { name: /restart level/i }));
    expect(internal.score).toBe(0);
    expect(screen.getByText('Chuck', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/3\/3/)).toBeInTheDocument();
  });

  it('keeps mouse slingshot aiming working after enabling then disabling the camera', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(trackerMock.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/no hand seen/i)).toBeInTheDocument();

    // Turn off active camera
    await user.click(screen.getByRole('button', { name: /turn off camera/i }));
    expect(trackerMock.stop).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/^camera off$/i)).toBeInTheDocument();

    // Verify mouse drag still aims the slingshot on canvas
    const internal = forceAiming();
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();
    const sling = {
      x: internal.worldToScreenX(250),
      y: internal.worldToScreenY(486),
    };

    canvas!.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: sling.x, clientY: sling.y, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent('pointermove', {
        clientX: sling.x - 80,
        clientY: sling.y + 30,
        bubbles: true,
      }),
    );
    flushFrame(60);

    expect(await screen.findByText(/Power \d+%/i)).toBeInTheDocument();

    // Navigating back and starting again should respect the user's choice to keep camera off
    await user.click(screen.getByRole('button', { name: /level select/i }));
    await user.click(screen.getByRole('button', { name: /^back$/i }));
    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(trackerMock.start).toHaveBeenCalledTimes(1);
  });

  it('handles browser resize events during active gameplay without losing canvas or HUD', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();

    // Simulate landscape mobile resize
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
    window.dispatchEvent(new Event('resize'));

    expect(document.querySelector('canvas')).toBe(canvas);
    expect(screen.getByText(/Lv 1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /restart level/i })).toBeVisible();

    // Simulate portrait mobile resize and back to desktop
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
    window.dispatchEvent(new Event('resize'));
    expect(document.querySelector('canvas')).toBe(canvas);
    expect(screen.getByText(/Lv 1/)).toBeVisible();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 720 });
    window.dispatchEvent(new Event('resize'));
  });

  it('enters and exits fullscreen cleanly from menu and gameplay', async () => {
    const user = userEvent.setup();
    let activeFullscreen: Element | null = null;
    const requestFullscreen = vi.fn(async () => {
      activeFullscreen = document.documentElement;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const exitFullscreen = vi.fn(async () => {
      activeFullscreen = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });

    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => activeFullscreen,
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });

    render(<App />);

    // Enter fullscreen on main menu
    await user.click(screen.getByRole('button', { name: /enter fullscreen/i }));
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: /exit fullscreen/i })).toBeInTheDocument();

    // Start gameplay while fullscreen and confirm HUD reflects active fullscreen state
    await user.click(screen.getByRole('button', { name: /start game/i }));
    const exitBtn = screen.getByRole('button', { name: /exit fullscreen/i });
    expect(exitBtn).toBeInTheDocument();

    // Exit fullscreen during gameplay
    await user.click(exitBtn);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: /enter fullscreen/i })).toBeInTheDocument();

    // Silence unused type import warning if lint checks strictly
    const _check: Partial<GameHudSnapshot> = {};
    expect(_check).toBeDefined();
  });
});
