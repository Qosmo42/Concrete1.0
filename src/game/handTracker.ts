import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { CameraStatus, GestureKind, HandInputState } from './types';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 21-point MediaPipe hand skeleton connections (used for crisp canvas preview)
const HAND_LINKS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const PINCH_GRAB_RATIO = 0.42; // relative to palm size — super robust across webcam distances
const PINCH_RELEASE_RATIO = 0.62; // hysteresis prevents flickering release while pulling
const OPEN_PALM_HOLD_MS = 480;

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function isFingerExtended(
  lm: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  wristIdx = 0,
): boolean {
  return dist2D(lm[tipIdx], lm[wristIdx]) > dist2D(lm[pipIdx], lm[wristIdx]) * 1.12;
}

/**
 * Adaptive exponential smoothing (One-Euro inspired) for jitter-free aiming.
 */
function smoothAdaptive(prev: number, next: number, minAlpha = 0.16, maxAlpha = 0.58): number {
  const delta = Math.abs(next - prev);
  const alpha = Math.min(maxAlpha, Math.max(minAlpha, minAlpha + delta * 3.8));
  return prev + (next - prev) * alpha;
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private overlay: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private rafId = 0;
  private lastVideoTime = -1;
  private running = false;

  // Camera-session lifecycle (tracks active webcam getUserMedia/stream/loop session)
  private initPromise: Promise<void> | null = null;
  private sessionId = 0;
  private releasedStreams = new WeakSet<MediaStream>();

  // Model lifecycle (explicitly decoupled from camera sessions; shared across restarts)
  private modelState: 'unloaded' | 'loading' | 'ready' | 'disposed' = 'unloaded';
  private modelGeneration = 0;
  private landmarkerPromise: Promise<HandLandmarker> | null = null;
  private closedLandmarkers = new WeakSet<HandLandmarker>();
  private disposed = false;

  // Smoothed state
  private sx = 0.5;
  private sy = 0.5;
  private sPinch = 1.0;
  private sScale = 0.2;
  private isPinching = false;
  private openPalmSince = 0;
  private openPalmFired = false;
  private lostHandFrames = 0;

  private status: CameraStatus = 'idle';
  private errorMessage = '';
  private showOverlay = true;

  private onStatus?: (status: CameraStatus, errorMessage: string) => void;
  private onHand?: (state: HandInputState) => void;

  constructor(callbacks: {
    onStatus?: (status: CameraStatus, errorMessage: string) => void;
    onHand?: (state: HandInputState) => void;
  }) {
    this.onStatus = callbacks.onStatus;
    this.onHand = callbacks.onHand;
  }

  public getStatus(): CameraStatus {
    return this.status;
  }

  public attachElements(video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null): void {
    this.video = video;
    this.overlay = overlay;
    if (this.video && this.stream && this.video.srcObject !== this.stream) {
      this.video.srcObject = this.stream;
      void this.video.play().catch(() => {});
    }
    if (!this.showOverlay) {
      this.clearOverlay();
    }
  }

  public setShowOverlay(show: boolean): void {
    this.showOverlay = show;
    if (!show) {
      this.clearOverlay();
    }
  }

  private setStatus(status: CameraStatus, msg = ''): void {
    this.status = status;
    this.errorMessage = msg;
    this.onStatus?.(status, msg);
  }

  private handleTrackEnded = (): void => {
    if (this.disposed) return;
    this.sessionId++;
    this.running = false;
    this.initPromise = null;
    this.stopLoop();
    this.releaseStream();
    this.clearOverlay();
    this.resetGestureState();
    this.emitNoHand();
    this.setStatus('unavailable', 'Camera disconnected. Mouse controls are active.');
  };

  private stopLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.lastVideoTime = -1;
  }

  private releaseStream(target?: MediaStream | null): void {
    const isCurrentStream = !target || target === this.stream;
    const stream = target ?? this.stream;
    if (stream && !this.releasedStreams.has(stream)) {
      this.releasedStreams.add(stream);
      for (const track of stream.getTracks()) {
        track.removeEventListener('ended', this.handleTrackEnded);
        track.stop();
      }
      if (isCurrentStream) {
        this.stream = null;
      }
    } else if (stream && isCurrentStream) {
      this.stream = null;
    }
    if (isCurrentStream && this.video) {
      this.video.srcObject = null;
    }
  }

  private resetGestureState(): void {
    this.isPinching = false;
    this.openPalmSince = 0;
    this.openPalmFired = false;
    this.lostHandFrames = 0;
    this.sPinch = 1.0;
    this.sx = 0.5;
    this.sy = 0.5;
    this.sScale = 0.2;
  }

  private emitNoHand(): void {
    this.onHand?.({
      hasHand: false,
      gesture: 'none',
      cursorX: this.sx,
      cursorY: this.sy,
      handScale: this.sScale,
      pinchDistance: 1,
      openPalmReset: false,
    });
  }

  public start(): Promise<void> {
    if (this.disposed || this.running) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    const currentSession = ++this.sessionId;
    const promise = this.initialize(currentSession).finally(() => {
      if (this.initPromise === promise) {
        this.initPromise = null;
      }
    });
    this.initPromise = promise;
    return promise;
  }

  private isModelGenerationActive(generation: number): boolean {
    return !this.disposed && this.modelState === 'loading' && this.modelGeneration === generation;
  }

  private closeLandmarkerOnce(target: HandLandmarker | null | undefined): void {
    if (!target || typeof target.close !== 'function') return;
    if (this.closedLandmarkers.has(target)) return;
    this.closedLandmarkers.add(target);
    try {
      target.close();
    } catch {
      // ignore close errors on already-torn-down or partially initialized delegates
    }
  }

  private closeIfLandmarkerLike(value: unknown): void {
    if (
      value &&
      typeof value === 'object' &&
      'close' in value &&
      typeof (value as { close?: unknown }).close === 'function'
    ) {
      this.closeLandmarkerOnce(value as HandLandmarker);
    }
  }

  private ensureLandmarker(): Promise<HandLandmarker> {
    if (this.disposed || this.modelState === 'disposed') {
      return Promise.reject(new Error('HandTracker model disposed'));
    }
    if (this.modelState === 'ready' && this.landmarker) {
      return Promise.resolve(this.landmarker);
    }
    if (this.landmarkerPromise) {
      return this.landmarkerPromise;
    }

    const generation = ++this.modelGeneration;
    this.modelState = 'loading';

    const loadPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      if (!this.isModelGenerationActive(generation)) {
        throw new Error('HandTracker model load aborted');
      }

      let created: HandLandmarker;
      try {
        created = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
      } catch (gpuErr) {
        // Ensure a failed GPU attempt cannot leak a partially initialized resource
        this.closeIfLandmarkerLike(gpuErr);
        if (!this.isModelGenerationActive(generation)) {
          throw new Error('HandTracker model load aborted');
        }

        // Graceful fallback to CPU delegate for laptops/VMs without WebGL delegate support
        try {
          created = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch (cpuErr) {
          this.closeIfLandmarkerLike(cpuErr);
          throw cpuErr;
        }
      }

      if (!this.isModelGenerationActive(generation)) {
        this.closeLandmarkerOnce(created);
        throw new Error('HandTracker model load aborted');
      }
      if (this.landmarker && this.landmarker !== created) {
        this.closeLandmarkerOnce(created);
        return this.landmarker;
      }

      this.landmarker = created;
      this.modelState = 'ready';
      return created;
    })()
      .catch((err: unknown) => {
        if (this.modelGeneration === generation && this.modelState === 'loading' && !this.disposed) {
          this.modelState = 'unloaded';
        }
        throw err;
      })
      .finally(() => {
        if (this.landmarkerPromise === loadPromise) {
          this.landmarkerPromise = null;
        }
      });

    this.landmarkerPromise = loadPromise;
    return loadPromise;
  }

  private async initialize(session: number): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setStatus('unavailable', 'Webcam API not available in this browser.');
      return;
    }

    this.releaseStream();
    this.resetGestureState();
    this.setStatus('requesting');

    let acquiredStream: MediaStream;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
    } catch (err) {
      if (session !== this.sessionId || this.disposed) return;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.setStatus('denied', 'Camera permission denied. Mouse controls are active.');
      } else {
        this.setStatus('unavailable', 'No webcam detected. Mouse controls are active.');
      }
      return;
    }

    // Abort cleanly if stop()/dispose()/restart happened while waiting for permission
    if (session !== this.sessionId || this.disposed) {
      this.releaseStream(acquiredStream);
      return;
    }

    this.releaseStream();
    this.stream = acquiredStream;
    for (const track of acquiredStream.getVideoTracks()) {
      track.addEventListener('ended', this.handleTrackEnded);
    }

    if (this.video) {
      this.video.srcObject = acquiredStream;
      try {
        await this.video.play();
      } catch {
        // autoplay may require interaction, which already happened on Start click
      }
    }

    if (session !== this.sessionId || this.disposed) {
      this.releaseStream(acquiredStream);
      return;
    }

    this.setStatus('loading_model');
    try {
      await this.ensureLandmarker();
    } catch {
      this.releaseStream(acquiredStream);
      if (session !== this.sessionId || this.disposed) {
        return;
      }
      this.clearOverlay();
      this.resetGestureState();
      this.emitNoHand();
      this.setStatus('error', 'Hand model could not load. Mouse controls are active.');
      return;
    }

    if (session !== this.sessionId || this.disposed) {
      this.releaseStream(acquiredStream);
      return;
    }

    this.lastVideoTime = -1;
    this.running = true;
    this.setStatus('active');
    this.loop();
  }

  public stop(): void {
    this.sessionId++;
    this.running = false;
    this.initPromise = null;
    this.stopLoop();
    this.releaseStream();
    this.clearOverlay();
    this.resetGestureState();
    this.emitNoHand();
    if (this.status === 'active' || this.status === 'loading_model' || this.status === 'requesting') {
      this.setStatus('idle');
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.modelState = 'disposed';
    this.modelGeneration++;
    this.landmarkerPromise = null;
    this.stop();
    const model = this.landmarker;
    this.landmarker = null;
    this.closeLandmarkerOnce(model);
  }

  private clearOverlay(): void {
    if (!this.overlay) return;
    const ctx = this.overlay.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    }
  }

  private loop = (): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const video = this.video;
    const landmarker = this.landmarker;
    if (!video || !landmarker || video.readyState < 2) return;
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;

    const nowMs = performance.now();
    let landmarks: NormalizedLandmark[] | null = null;
    try {
      const result = landmarker.detectForVideo(video, nowMs);
      if (result.landmarks && result.landmarks.length > 0) {
        landmarks = result.landmarks[0];
      }
    } catch {
      return;
    }

    if (!landmarks) {
      this.lostHandFrames++;
      this.clearOverlay();
      if (this.lostHandFrames > 8) {
        this.isPinching = false;
        this.openPalmSince = 0;
        this.openPalmFired = false;
        this.onHand?.({
          hasHand: false,
          gesture: 'none',
          cursorX: this.sx,
          cursorY: this.sy,
          handScale: this.sScale,
          pinchDistance: 1,
          openPalmReset: false,
        });
      }
      return;
    }

    this.lostHandFrames = 0;

    // Measure palm scale (wrist #0 to middle MCP #9) for distance-invariant pinch detection
    const palmSize = Math.max(0.08, dist2D(landmarks[0], landmarks[9]));
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const rawPinch = dist2D(thumbTip, indexTip) / palmSize;

    // Mirrored X so moving your hand right moves the cursor right!
    const rawX = this.isPinching
      ? 1 - (thumbTip.x + indexTip.x) * 0.5
      : 1 - indexTip.x;
    const rawY = this.isPinching
      ? (thumbTip.y + indexTip.y) * 0.5
      : indexTip.y;

    this.sx = smoothAdaptive(this.sx, rawX, 0.14, 0.52);
    this.sy = smoothAdaptive(this.sy, rawY, 0.14, 0.52);
    this.sPinch = smoothAdaptive(this.sPinch, rawPinch, 0.25, 0.65);
    this.sScale = smoothAdaptive(this.sScale, palmSize, 0.12, 0.4);

    // Pinch hysteresis
    if (!this.isPinching && this.sPinch < PINCH_GRAB_RATIO) {
      this.isPinching = true;
    } else if (this.isPinching && this.sPinch > PINCH_RELEASE_RATIO) {
      this.isPinching = false;
    }

    // Open palm detection (all 4 fingers + thumb spread out)
    const idxExt = isFingerExtended(landmarks, 8, 6);
    const midExt = isFingerExtended(landmarks, 12, 10);
    const rngExt = isFingerExtended(landmarks, 16, 14);
    const pnkExt = isFingerExtended(landmarks, 20, 18);
    const thmExt = dist2D(landmarks[4], landmarks[5]) > palmSize * 0.55;
    const isOpenPalm = !this.isPinching && idxExt && midExt && rngExt && pnkExt && thmExt;

    let openPalmReset = false;
    if (isOpenPalm) {
      if (this.openPalmSince === 0) {
        this.openPalmSince = nowMs;
      } else if (!this.openPalmFired && nowMs - this.openPalmSince > OPEN_PALM_HOLD_MS) {
        openPalmReset = true;
        this.openPalmFired = true;
      }
    } else {
      this.openPalmSince = 0;
      this.openPalmFired = false;
    }

    let gesture: GestureKind = 'point';
    if (this.isPinching) {
      gesture = 'pinch';
    } else if (isOpenPalm) {
      gesture = 'open_palm';
    }

    if (this.showOverlay) {
      this.drawOverlay(landmarks, gesture);
    }

    this.onHand?.({
      hasHand: true,
      gesture,
      cursorX: this.sx,
      cursorY: this.sy,
      handScale: this.sScale,
      pinchDistance: this.sPinch,
      openPalmReset,
    });
  };

  private drawOverlay(landmarks: NormalizedLandmark[], gesture: GestureKind): void {
    const canvas = this.overlay;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Draw mirrored skeleton to match mirrored preview video
    const lineColor =
      gesture === 'pinch'
        ? '#facc15'
        : gesture === 'open_palm'
          ? '#38bdf8'
          : '#4ade80';

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of HAND_LINKS) {
      const la = landmarks[a];
      const lb = landmarks[b];
      ctx.moveTo((1 - la.x) * w, la.y * h);
      ctx.lineTo((1 - lb.x) * w, lb.y * h);
    }
    ctx.stroke();

    // Draw landmark joints
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const x = (1 - lm.x) * w;
      const y = lm.y * h;
      const isTip = i === 4 || i === 8;
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 5 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? (gesture === 'pinch' ? '#facc15' : '#fb7185') : '#ffffff';
      ctx.fill();
      if (isTip) {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Pinch midpoint halo ring
    if (gesture === 'pinch') {
      const tx = (1 - (landmarks[4].x + landmarks[8].x) * 0.5) * w;
      const ty = ((landmarks[4].y + landmarks[8].y) * 0.5) * h;
      ctx.beginPath();
      ctx.arc(tx, ty, 13, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }
}
