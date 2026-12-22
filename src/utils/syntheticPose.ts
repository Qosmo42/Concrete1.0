import { DatasetSample, GestureClassId, HandLandmark, HandUsed } from '../types/caregesture';
import { normalizeLandmarksCanonical } from '../ml/landmarks';

/**
 * Generates geometrically plausible 21-landmark hand poses ONLY when the user
 * explicitly triggers pipeline smoke-testing without a physical webcam.
 *
 * Every sample is tagged origin: 'demo_synthetic' and flagged clearly across
 * the UI so synthetic smoke-test results are never mistaken for real evaluation.
 */
function buildHandPose(
  curl: [number, number, number, number, number],
  spread: number,
  tiltX: number,
  tiltY: number,
  jitter: () => number,
  mirrorLeft = false
): HandLandmark[] {
  const pts: HandLandmark[] = new Array(21);
  pts[0] = { x: 0.5, y: 0.85, z: 0 };

  const bases = [
    { x: 0.41, y: 0.72, z: -0.02, angle: -0.75 * spread },
    { x: 0.43, y: 0.55, z: 0, angle: -0.22 * spread },
    { x: 0.50, y: 0.52, z: 0, angle: 0 },
    { x: 0.57, y: 0.54, z: 0, angle: 0.22 * spread },
    { x: 0.63, y: 0.59, z: 0.01, angle: 0.42 * spread },
  ];

  const lengths = [
    [0.08, 0.07, 0.06],
    [0.10, 0.08, 0.06],
    [0.11, 0.09, 0.065],
    [0.10, 0.08, 0.06],
    [0.08, 0.065, 0.05],
  ];

  for (let f = 0; f < 5; f++) {
    const startIdx = 1 + f * 4;
    const base = bases[f];
    const c = curl[f];
    let currX = base.x;
    let currY = base.y;
    let currZ = base.z;

    pts[startIdx] = {
      x: currX + jitter() * 0.012,
      y: currY + jitter() * 0.012,
      z: currZ + jitter() * 0.01,
    };

    for (let seg = 0; seg < 3; seg++) {
      const len = lengths[f][seg];
      const extFactor = Math.cos(c * Math.PI * 0.55 + seg * c * 0.25);
      const dx = Math.sin(base.angle + tiltX) * len * (1 - c * 0.45);
      const dy = -extFactor * len * (1 - c * 0.2) + tiltY * len * 0.25;
      const dz = -Math.sin(c * Math.PI * 0.5) * len * (0.65 + seg * 0.12);

      currX += dx;
      currY += dy;
      currZ += dz;

      pts[startIdx + seg + 1] = {
        x: currX + jitter() * 0.015,
        y: currY + jitter() * 0.015,
        z: currZ + jitter() * 0.013,
      };
    }
  }

  if (mirrorLeft) {
    return pts.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
  }
  return pts;
}

const POSE_TEMPLATES: Record<
  GestureClassId,
  { curl: [number, number, number, number, number]; spread: number }
> = {
  assistance: { curl: [0.05, 0.05, 0.04, 0.06, 0.08], spread: 1.15 },
  water:      { curl: [0.08, 0.85, 0.88, 0.86, 0.08], spread: 1.05 },
  food:       { curl: [0.48, 0.52, 0.54, 0.56, 0.58], spread: 0.35 },
  comfort:    { curl: [0.78, 0.06, 0.05, 0.88, 0.90], spread: 0.95 },
  discomfort: { curl: [0.85, 0.95, 0.96, 0.95, 0.94], spread: 0.45 },
  neutral:    { curl: [0.35, 0.25, 0.32, 0.38, 0.42], spread: 0.65 },
};

export function generateDemonstrationDataset(samplesPerClassPerParticipant = 8): DatasetSample[] {
  let seed = 20261219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gaussian = () => {
    const u1 = Math.max(1e-6, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const participants = ['P01', 'P02', 'P03', 'P04'];
  const sessions = ['S01', 'S02'];
  const angles: DatasetSample['cameraAngle'][] = ['front', 'left', 'right', 'elevated'];
  const lights: DatasetSample['lightingCondition'][] = ['bright', 'normal', 'dim'];
  const distances: DatasetSample['distance'][] = ['near', 'medium', 'far'];
  const backgrounds: DatasetSample['backgroundCondition'][] = ['plain', 'cluttered', 'varied'];
  const hands: HandUsed[] = ['right', 'left'];
  const samples: DatasetSample[] = [];
  const classes = Object.keys(POSE_TEMPLATES) as GestureClassId[];

  let idx = 0;
  for (const participantId of participants) {
    const personOffset = (rand() - 0.5) * 0.14;
    const personTilt = (rand() - 0.5) * 0.28;

    for (const cls of classes) {
      const base = POSE_TEMPLATES[cls];
      for (let s = 0; s < samplesPerClassPerParticipant; s++) {
        idx += 1;
        const sessionId = sessions[s % sessions.length];
        const cameraAngle = angles[Math.floor(rand() * angles.length)];
        const lightingCondition = lights[Math.floor(rand() * lights.length)];
        const distance = distances[Math.floor(rand() * distances.length)];
        const backgroundCondition = backgrounds[Math.floor(rand() * backgrounds.length)];
        const handUsed = hands[s % 2];
        const angleTilt = cameraAngle === 'left' ? -0.18 : cameraAngle === 'right' ? 0.18 : 0;

        const curl: [number, number, number, number, number] = [
          Math.max(0, Math.min(1, base.curl[0] + personOffset + gaussian() * 0.11)),
          Math.max(0, Math.min(1, base.curl[1] + personOffset + gaussian() * 0.11)),
          Math.max(0, Math.min(1, base.curl[2] + personOffset + gaussian() * 0.11)),
          Math.max(0, Math.min(1, base.curl[3] + personOffset + gaussian() * 0.11)),
          Math.max(0, Math.min(1, base.curl[4] + personOffset + gaussian() * 0.11)),
        ];

        const landmarks = buildHandPose(
          curl,
          base.spread + gaussian() * 0.12,
          personTilt + angleTilt + gaussian() * 0.12,
          gaussian() * 0.15,
          () => gaussian() * (lightingCondition === 'dim' ? 1.45 : 0.85),
          handUsed === 'left'
        );

        const norm = normalizeLandmarksCanonical(landmarks, handUsed);
        const flags: string[] = [];
        if (norm.degenerateScale) flags.push('degenerate_scale');
        if (lightingCondition === 'dim') flags.push('low_light');
        if (flags.length === 0) flags.push('ok');

        samples.push({
          id: `demo_${idx}_${cls}_${participantId}`,
          label: cls,
          participantId,
          sessionId,
          cameraAngle,
          lightingCondition,
          distance,
          handUsed,
          backgroundCondition,
          frameIndex: s + 1,
          timestamp: new Date(Date.now() - (240 - idx) * 60000).toISOString(),
          features: norm.features63,
          qualityFlags: flags,
          origin: 'demo_synthetic',
        });
      }
    }
  }

  return samples;
}
