import { normalizeAngle } from './camera';
import type { CarInput, CarState, Track } from './types';

export function computeAiInput(
  car: CarState,
  allCars: CarState[],
  track: Track,
  playerCar: CarState | null,
  dt: number,
  isDemoMode: boolean
): CarInput {
  const n = track.samples.length;

  // Occasionally change preferred racing line lane offset
  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 2.4 + Math.random() * 2.2;
    const roadLimit = track.samples[car.sampleIndex].roadHalfWidth * 0.45;
    car.aiPreferredOffset = (Math.random() * 2 - 1) * roadLimit;
  }

  // Dynamic look-ahead distance scaled by current speed
  const lookAheadDist = Math.max(18, Math.min(44, 16 + car.speed * 0.44));
  const lookSteps = Math.max(4, Math.round(lookAheadDist / track.sampleSpacing));
  const targetSample = track.samples[(car.sampleIndex + lookSteps) % n];

  // Car-to-car avoidance offset
  let avoidOffset = 0;
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.1 && dist < 14.0) {
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      const ahead = dx * fx + dz * fz;
      if (ahead > 1.5 && ahead < 13.0) {
        const rx = -Math.cos(car.heading);
        const rz = Math.sin(car.heading);
        const lat = dx * rx + dz * rz;
        if (Math.abs(lat) < 4.8) {
          avoidOffset += lat >= 0 ? -4.2 : 4.2;
        }
      }
    }
  }

  const maxOffset = targetSample.roadHalfWidth * 0.65;
  const desiredOffset = Math.max(-maxOffset, Math.min(maxOffset, car.aiPreferredOffset + avoidOffset));

  const tx = targetSample.x + targetSample.rx * desiredOffset;
  const tz = targetSample.z + targetSample.rz * desiredOffset;

  // Desired heading uses exact 3D basis: atan2(dx, dz) matches forward = (sin h, cos h)
  const desiredHeading = Math.atan2(tx - car.x, tz - car.z);
  const headingErr = normalizeAngle(desiredHeading - car.heading);

  // LEFT (steer = -1) increases heading -> positive headingErr requires negative steer!
  const steer = Math.max(-1, Math.min(1, -headingErr * 2.15));

  // Scan ahead curvature for speed modulation & corner drift initiation
  let maxAbsCurv = 0;
  for (let k = 2; k <= 16; k += 2) {
    const sc = track.samples[(car.sampleIndex + k) % n];
    const ac = Math.abs(sc.curvature);
    if (ac > maxAbsCurv) maxAbsCurv = ac;
  }

  // Gentle capped rubber-banding during active races (disabled in title demo)
  let rubberBand = 1.0;
  if (!isDemoMode && playerCar && !car.isPlayer) {
    const progressGap = car.totalProgress - playerCar.totalProgress;
    if (progressGap > 0.22) rubberBand = Math.max(0.88, 1.0 - (progressGap - 0.22) * 0.32);
    else if (progressGap < -0.18) rubberBand = Math.min(1.11, 1.0 + (-progressGap - 0.18) * 0.28);
  }

  const basePace = isDemoMode ? 0.90 : car.aiSkill * rubberBand;
  const targetCornerSpeed = Math.max(29, 60 - maxAbsCurv * 920) * basePace;

  let throttle = 1.0;
  let brake = 0.0;
  if (car.speed > targetCornerSpeed + 8.5) {
    throttle = 0.22;
    brake = 0.65;
  } else if (car.speed > targetCornerSpeed + 3.0) {
    throttle = 0.58;
  }

  // Trigger stylish arcade drift around tight corners
  const shouldDrift =
    maxAbsCurv > 0.017 && Math.abs(headingErr) > 0.16 && car.speed > 26 && car.surface !== 'offroad';

  const boostRelease = car.storedBoostTier > 0 && maxAbsCurv < 0.011 && Math.abs(headingErr) < 0.12;

  return {
    throttle,
    brake,
    steer,
    drift: shouldDrift,
    boostRelease,
  };
}
