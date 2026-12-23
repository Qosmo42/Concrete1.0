import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraStatus, HandInputState } from './types';

const mediaPipeMocks = vi.hoisted(() => ({
  forVisionTasks: vi.fn(),
  createFromOptions: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {
    forVisionTasks: mediaPipeMocks.forVisionTasks,
  },
  HandLandmarker: {
    createFromOptions: mediaPipeMocks.createFromOptions,
  },
}));

import { HandTracker } from './handTracker';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createFakeStream() {
  const stop = vi.fn();
  const track = {
    stop,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    kind: 'video',
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, track, stop };
}

function createFakeVideoElement() {
  return {
    srcObject: null as MediaStream | null,
    readyState: 0,
    currentTime: 0,
    play: vi.fn().mockResolvedValue(undefined),
  } as unknown as HTMLVideoElement;
}

describe('HandTracker initialization & lifecycle', () => {
  const originalMediaDevices = navigator.mediaDevices;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
    vi.unstubAllGlobals();
  });

  it('reports denied status cleanly when camera permission is rejected', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const statuses: Array<[CameraStatus, string]> = [];
    const tracker = new HandTracker({
      onStatus: (status, msg) => statuses.push([status, msg]),
    });

    await tracker.start();

    expect(tracker.getStatus()).toBe('denied');
    expect(statuses.at(-1)?.[0]).toBe('denied');
    expect(statuses.at(-1)?.[1]).toMatch(/Mouse controls are active/i);
    expect(mediaPipeMocks.forVisionTasks).not.toHaveBeenCalled();

    tracker.dispose();
  });

  it('prevents duplicate model loads and stale camera sessions when cancelled and immediately restarted', async () => {
    const stream1 = createFakeStream();
    const stream2 = createFakeStream();
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(stream1.stream)
      .mockResolvedValueOnce(stream2.stream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const modelDeferred = createDeferred<{
      detectForVideo: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }>();
    const fakeLandmarker = {
      detectForVideo: vi.fn(() => ({ landmarks: [] })),
      close: vi.fn(),
    };

    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions.mockReturnValue(modelDeferred.promise);

    const statusEvents: CameraStatus[] = [];
    const tracker = new HandTracker({
      onStatus: (status) => statusEvents.push(status),
    });
    const fakeVideo = createFakeVideoElement();
    tracker.attachElements(fakeVideo, null);

    // 1. Start first camera initialization and wait until MediaPipe is loading
    const firstStart = tracker.start();
    await vi.waitFor(() => {
      expect(tracker.getStatus()).toBe('loading_model');
    });

    // 2. Cancel during initialization
    tracker.stop();
    expect(stream1.stop).toHaveBeenCalledTimes(1);
    expect(tracker.getStatus()).toBe('idle');

    // 3. Immediately restart before the first MediaPipe promise settles
    const secondStart = tracker.start();
    await vi.waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(tracker.getStatus()).toBe('loading_model');
    });

    // Shared landmarkerPromise guarantees MediaPipe initializes only once
    expect(mediaPipeMocks.forVisionTasks).toHaveBeenCalledTimes(1);
    expect(mediaPipeMocks.createFromOptions).toHaveBeenCalledTimes(1);

    // 4. Now resolve the shared MediaPipe promise
    modelDeferred.resolve(fakeLandmarker);
    await Promise.all([firstStart, secondStart]);

    // First stream remains stopped; second stream is active on the video element
    expect(tracker.getStatus()).toBe('active');
    expect(fakeVideo.srcObject).toBe(stream2.stream);
    expect(stream2.stop).not.toHaveBeenCalled();
    expect(fakeLandmarker.close).not.toHaveBeenCalled();

    // Only one 'active' transition should ever occur (no stale session takeover)
    expect(statusEvents.filter((s) => s === 'active')).toHaveLength(1);

    tracker.dispose();
    expect(stream2.stop).toHaveBeenCalledTimes(1);
    expect(fakeLandmarker.close).toHaveBeenCalledTimes(1);
  });

  it('closes a late-resolving landmarker and resets gesture state when cancelled or disposed', async () => {
    const stream1 = createFakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream1.stream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const modelDeferred = createDeferred<{
      detectForVideo: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }>();
    const lateLandmarker = {
      detectForVideo: vi.fn(),
      close: vi.fn(),
    };

    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions.mockReturnValue(modelDeferred.promise);

    const hands: HandInputState[] = [];
    const tracker = new HandTracker({
      onHand: (state) => hands.push(state),
    });

    const startPromise = tracker.start();
    await vi.waitFor(() => {
      expect(tracker.getStatus()).toBe('loading_model');
    });

    tracker.dispose();
    modelDeferred.resolve(lateLandmarker);
    await startPromise;

    expect(stream1.stop).toHaveBeenCalled();
    expect(lateLandmarker.close).toHaveBeenCalledTimes(1);
    expect(hands.at(-1)?.hasHand).toBe(false);
    expect(hands.at(-1)?.gesture).toBe('none');
  });

  it('does not clobber idle state when a cancelled initialization rejects later', async () => {
    const stream1 = createFakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream1.stream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const modelDeferred = createDeferred<never>();
    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions.mockReturnValue(modelDeferred.promise);

    const tracker = new HandTracker({});
    const startPromise = tracker.start();

    await vi.waitFor(() => {
      expect(tracker.getStatus()).toBe('loading_model');
    });

    tracker.stop();
    expect(tracker.getStatus()).toBe('idle');

    modelDeferred.reject(new Error('network error'));
    await startPromise;

    expect(tracker.getStatus()).toBe('idle');
    tracker.dispose();
  });

  it('falls back to CPU when GPU fails, cleans up any partial GPU resource, and closes the CPU model only once', async () => {
    const stream1 = createFakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream1.stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const partialGpuClose = vi.fn();
    const partialGpuError = Object.assign(new Error('WebGL delegate failed'), {
      close: partialGpuClose,
    });
    const cpuLandmarker = {
      detectForVideo: vi.fn(() => ({ landmarks: [] })),
      close: vi.fn(),
    };

    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions
      .mockRejectedValueOnce(partialGpuError)
      .mockResolvedValueOnce(cpuLandmarker);

    const tracker = new HandTracker({});
    const fakeVideo = createFakeVideoElement();
    tracker.attachElements(fakeVideo, null);

    await tracker.start();

    expect(mediaPipeMocks.createFromOptions).toHaveBeenCalledTimes(2);
    expect(mediaPipeMocks.createFromOptions.mock.calls[0]?.[1]?.baseOptions?.delegate).toBe('GPU');
    expect(mediaPipeMocks.createFromOptions.mock.calls[1]?.[1]?.baseOptions?.delegate).toBe('CPU');
    expect(partialGpuClose).toHaveBeenCalledTimes(1);
    expect(tracker.getStatus()).toBe('active');

    // Repeated dispose calls must close the model exactly once
    tracker.dispose();
    tracker.dispose();
    expect(cpuLandmarker.close).toHaveBeenCalledTimes(1);
  });

  it('shares the in-flight GPU->CPU fallback across stop and immediate restart', async () => {
    const stream1 = createFakeStream();
    const stream2 = createFakeStream();
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(stream1.stream)
      .mockResolvedValueOnce(stream2.stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const gpuDeferred = createDeferred<{ detectForVideo: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }>();
    const cpuDeferred = createDeferred<{ detectForVideo: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }>();
    const cpuLandmarker = {
      detectForVideo: vi.fn(() => ({ landmarks: [] })),
      close: vi.fn(),
    };

    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions
      .mockReturnValueOnce(gpuDeferred.promise)
      .mockReturnValueOnce(cpuDeferred.promise);

    const statusEvents: CameraStatus[] = [];
    const tracker = new HandTracker({
      onStatus: (status) => statusEvents.push(status),
    });
    const fakeVideo = createFakeVideoElement();
    tracker.attachElements(fakeVideo, null);

    // 1. Start session 1 -> GPU init begins
    const firstStart = tracker.start();
    await vi.waitFor(() => {
      expect(tracker.getStatus()).toBe('loading_model');
    });

    // 2. Stop session 1 and immediately start session 2
    tracker.stop();
    const secondStart = tracker.start();
    await vi.waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(tracker.getStatus()).toBe('loading_model');
    });

    // 3. GPU fails -> CPU fallback runs on the same shared model load
    gpuDeferred.reject(new Error('GPU init failed'));
    await vi.waitFor(() => {
      expect(mediaPipeMocks.createFromOptions).toHaveBeenCalledTimes(2);
    });
    expect(mediaPipeMocks.forVisionTasks).toHaveBeenCalledTimes(1);

    // 4. CPU succeeds -> only session 2 activates
    cpuDeferred.resolve(cpuLandmarker);
    await Promise.all([firstStart, secondStart]);

    expect(stream1.stop).toHaveBeenCalledTimes(1);
    expect(stream2.stop).not.toHaveBeenCalled();
    expect(fakeVideo.srcObject).toBe(stream2.stream);
    expect(tracker.getStatus()).toBe('active');
    expect(statusEvents.filter((s) => s === 'active')).toHaveLength(1);

    tracker.dispose();
    expect(cpuLandmarker.close).toHaveBeenCalledTimes(1);
  });

  it('skips CPU fallback if disposed during GPU initialization', async () => {
    const stream1 = createFakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream1.stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const gpuDeferred = createDeferred<never>();
    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions.mockReturnValueOnce(gpuDeferred.promise);

    const tracker = new HandTracker({});
    const startPromise = tracker.start();

    await vi.waitFor(() => {
      expect(tracker.getStatus()).toBe('loading_model');
    });

    tracker.dispose();
    gpuDeferred.reject(new Error('GPU failed after dispose'));
    await startPromise;

    expect(mediaPipeMocks.createFromOptions).toHaveBeenCalledTimes(1);
    expect(stream1.stop).toHaveBeenCalled();
  });

  it('closes a late-resolving CPU fallback landmarker exactly once if disposed during CPU initialization', async () => {
    const stream1 = createFakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream1.stream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const cpuDeferred = createDeferred<{ detectForVideo: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }>();
    const lateCpuLandmarker = {
      detectForVideo: vi.fn(),
      close: vi.fn(),
    };

    mediaPipeMocks.forVisionTasks.mockResolvedValue({ wasm: true });
    mediaPipeMocks.createFromOptions
      .mockRejectedValueOnce(new Error('GPU unavailable'))
      .mockReturnValueOnce(cpuDeferred.promise);

    const tracker = new HandTracker({});
    const startPromise = tracker.start();

    await vi.waitFor(() => {
      expect(mediaPipeMocks.createFromOptions).toHaveBeenCalledTimes(2);
    });

    tracker.dispose();
    tracker.dispose();
    cpuDeferred.resolve(lateCpuLandmarker);
    await startPromise;

    expect(stream1.stop).toHaveBeenCalled();
    expect(lateCpuLandmarker.close).toHaveBeenCalledTimes(1);
    expect(tracker.getStatus()).toBe('idle');
  });
});
