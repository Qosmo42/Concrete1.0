import { FeatureSetId, HandLandmark, HandUsed } from '../types/caregesture';

/**
 * Standard 21-landmark MediaPipe Hands skeletal connection pairs.
 */
export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],         // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],         // Index
  [5, 9], [9, 10], [10, 11], [11, 12],    // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],  // Ring
  [13, 17], [17, 18], [18, 19], [19, 20], // Pinky
  [0, 17],                                // Palm base
];

export interface NormalizationResult {
  features63: number[]; // Canonical FS-A: 63-D wrist-origin, wrist->MCP(9) scaled, mirrored
  scaleValue: number;
  degenerateScale: boolean;
}

/**
 * Converts 21 raw 3D hand landmarks into a canonical 63-D normalized vector
 * matching the Phase 2 technical specification:
 *
 * 1. Translate so wrist landmark 0 becomes the origin (0, 0, 0).
 * 2. Scale by Euclidean distance between wrist (0) and middle-finger MCP (9).
 * 3. Flag and gracefully handle degenerate/invalid scale (< 1e-6).
 * 4. Consistently mirror left-hand x-coordinates so left and right hands share
 *    the same canonical orientation space.
 */
export function normalizeLandmarksCanonical(
  landmarks: HandLandmark[],
  handUsed: HandUsed = 'right'
): NormalizationResult {
  if (!landmarks || landmarks.length !== 21) {
    return {
      features63: new Array(63).fill(0),
      scaleValue: 0,
      degenerateScale: true,
    };
  }

  const wrist = landmarks[0];
  const mirrorSign = handUsed === 'left' ? -1 : 1;

  const translated: HandLandmark[] = landmarks.map((pt) => ({
    x: (pt.x - wrist.x) * mirrorSign,
    y: pt.y - wrist.y,
    z: pt.z - wrist.z,
  }));

  // Scale using distance between wrist landmark 0 and middle-finger MCP landmark 9
  const mcp9 = translated[9];
  const palmScale = Math.hypot(mcp9.x, mcp9.y, mcp9.z);

  if (!Number.isFinite(palmScale) || palmScale < 1e-6) {
    return {
      features63: new Array(63).fill(0),
      scaleValue: 0,
      degenerateScale: true,
    };
  }

  const features63: number[] = [];
  for (let i = 0; i < 21; i++) {
    features63.push(
      Number((translated[i].x / palmScale).toFixed(6)),
      Number((translated[i].y / palmScale).toFixed(6)),
      Number((translated[i].z / palmScale).toFixed(6))
    );
  }

  return {
    features63,
    scaleValue: palmScale,
    degenerateScale: false,
  };
}

/**
 * Convenience wrapper returning only the canonical 63-D FS-A vector.
 */
export function extractNormalizedFeatures(
  landmarks: HandLandmark[],
  handUsed: HandUsed = 'right'
): number[] {
  return normalizeLandmarksCanonical(landmarks, handUsed).features63;
}

function getPt(features63: number[], idx: number): HandLandmark {
  const base = idx * 3;
  return {
    x: features63[base] ?? 0,
    y: features63[base + 1] ?? 0,
    z: features63[base + 2] ?? 0,
  };
}

function dist3(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Computes joint flexion angle in radians at vertex B for points A-B-C.
 * Returns 0 when straight/degenerate, up to PI when sharply folded.
 */
function jointFlexionAngle(a: HandLandmark, b: HandLandmark, c: HandLandmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = a.z - b.z;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = c.z - b.z;

  const n1 = Math.hypot(v1x, v1y, v1z);
  const n2 = Math.hypot(v2x, v2y, v2z);
  if (n1 < 1e-6 || n2 < 1e-6) return 0;

  const dot = v1x * v2x + v1y * v2y + v1z * v2z;
  const cosAngle = Math.max(-1, Math.min(1, dot / (n1 * n2)));
  return Number(Math.acos(cosAngle).toFixed(6));
}

/**
 * Shared feature-set transformation used identically during training and live inference.
 *
 * - FS-A: 63-D normalized (x, y, z)
 * - FS-B: 42-D normalized (x, y)
 * - FS-C: 77-D FS-A + 5 tip-to-wrist dists + 4 adjacent inter-tip dists + 5 flexion angles
 */
export function buildFeatureVector(
  canonicalFeatures63: number[],
  featureSet: FeatureSetId
): number[] {
  if (canonicalFeatures63.length !== 63) {
    throw new Error(`Expected 63 canonical landmark features, got ${canonicalFeatures63.length}`);
  }

  if (featureSet === 'FS-A') {
    return canonicalFeatures63;
  }

  if (featureSet === 'FS-B') {
    const out: number[] = [];
    for (let i = 0; i < 21; i++) {
      out.push(canonicalFeatures63[i * 3], canonicalFeatures63[i * 3 + 1]);
    }
    return out;
  }

  // FS-C: FS-A (63) + 14 derived geometric descriptors = 77
  const wrist = getPt(canonicalFeatures63, 0);
  const tips = [4, 8, 12, 16, 20].map((idx) => getPt(canonicalFeatures63, idx));

  const tipToWrist = tips.map((t) => Number(dist3(t, wrist).toFixed(6)));
  const interTip = [
    Number(dist3(tips[0], tips[1]).toFixed(6)),
    Number(dist3(tips[1], tips[2]).toFixed(6)),
    Number(dist3(tips[2], tips[3]).toFixed(6)),
    Number(dist3(tips[3], tips[4]).toFixed(6)),
  ];

  // Finger flexion angles at MCP/PIP/IP joints (thumb: 1-2-4, index: 5-6-8, middle: 9-10-12, ring: 13-14-16, pinky: 17-18-20)
  const flexionAngles = [
    jointFlexionAngle(getPt(canonicalFeatures63, 1), getPt(canonicalFeatures63, 2), getPt(canonicalFeatures63, 4)),
    jointFlexionAngle(getPt(canonicalFeatures63, 5), getPt(canonicalFeatures63, 6), getPt(canonicalFeatures63, 8)),
    jointFlexionAngle(getPt(canonicalFeatures63, 9), getPt(canonicalFeatures63, 10), getPt(canonicalFeatures63, 12)),
    jointFlexionAngle(getPt(canonicalFeatures63, 13), getPt(canonicalFeatures63, 14), getPt(canonicalFeatures63, 16)),
    jointFlexionAngle(getPt(canonicalFeatures63, 17), getPt(canonicalFeatures63, 18), getPt(canonicalFeatures63, 20)),
  ];

  return [...canonicalFeatures63, ...tipToWrist, ...interTip, ...flexionAngles];
}

export function getFeatureDimension(featureSet: FeatureSetId): number {
  if (featureSet === 'FS-B') return 42;
  if (featureSet === 'FS-C') return 77;
  return 63;
}

/**
 * Renders the MediaPipe 21-landmark skeleton overlay on a canvas context.
 */
export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: HandLandmark[],
  width: number,
  height: number,
  options?: {
    mirror?: boolean;
    lineColor?: string;
    jointColor?: string;
    highlightColor?: string;
  }
): void {
  const mirror = options?.mirror ?? true;
  const lineColor = options?.lineColor ?? '#0D7A75';
  const jointColor = options?.jointColor ?? '#FFFFFF';
  const highlightColor = options?.highlightColor ?? '#1D6FA5';

  const toCanvas = (lm: HandLandmark) => ({
    x: (mirror ? 1 - lm.x : lm.x) * width,
    y: lm.y * height,
  });

  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = lineColor;

  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const start = toCanvas(landmarks[startIdx]);
    const end = toCanvas(landmarks[endIdx]);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }

  const tips = new Set([4, 8, 12, 16, 20]);
  for (let i = 0; i < landmarks.length; i++) {
    const p = toCanvas(landmarks[i]);
    const isTip = tips.has(i);
    const isWrist = i === 0;
    const isMcp9 = i === 9;
    const radius = isWrist ? 5.5 : isMcp9 ? 5.0 : isTip ? 4.8 : 3.4;

    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? highlightColor : isWrist || isMcp9 ? lineColor : jointColor;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = isTip || isWrist || isMcp9 ? '#FFFFFF' : lineColor;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Computes average perceptual luminance (0 - 255) from a video element frame
 * downsampled onto an offscreen canvas for fast poor-lighting detection.
 */
export function measureFrameBrightness(
  video: HTMLVideoElement,
  sampleCanvas: HTMLCanvasElement
): number {
  const w = 64;
  const h = 48;
  sampleCanvas.width = w;
  sampleCanvas.height = h;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 128;

  try {
    ctx.drawImage(video, 0, 0, w, h);
    const frame = ctx.getImageData(0, 0, w, h).data;
    let total = 0;
    const pixelCount = frame.length / 4;
    for (let i = 0; i < frame.length; i += 4) {
      total += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2];
    }
    return Math.round(total / pixelCount);
  } catch {
    return 128;
  }
}
