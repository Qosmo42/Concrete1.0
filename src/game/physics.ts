import { findNearestSampleIndex, isOnBoostPad } from './tracks';
import type { BoostTier, CarInput, CarLivery, CarState, SurfaceType, Track } from './types';

export const FIXED_DT = 1 / 60;
export const CAR_COLLISION_RADIUS = 1.85;
export const MAX_SPEED = 62.0; // units/s (~223 km/h display)
export const REVERSE_MAX_SPEED = 18.0;
export const OFFROAD_MAX_SPEED = 36.0;
export const ENGINE_ACCEL = 66.0;
export const BRAKE_DECEL = 82.0;
export const BASE_DRAG = 0.34;
export const OFFROAD_DRAG = 1.45;
export const WHEEL_RADIUS = 0.42;

export const TIER_1_CHARGE = 0.55;
export const TIER_2_CHARGE = 1.35;
export const TIER_3_CHARGE = 2.35;

export interface CarStepEvents {
  wallHitSpeed: number;
  boostStartedTier: BoostTier;
  sectorCompleted: number | null;
  sectorDelta: number | null;
  lapCompleted: number | null;
  newBestLap: boolean;
  finished: boolean;
}

export function createCarState(
  track: Track,
  opts: {
    id: string;
    name: string;
    isPlayer: boolean;
    livery: CarLivery;
    gridSlot: number; // 0 = pole, 1..3 behind
    aiSkill?: number;
  }
): CarState {
  const n = track.samples.length;
  const rowsBehind = Math.floor(opts.gridSlot / 2);
  const lateralSide = opts.gridSlot % 2 === 0 ? -1 : 1;
  const startOffsetSamples = Math.round((7.5 + rowsBehind * 8.2) / track.sampleSpacing);
  const sampleIdx = (n - startOffsetSamples) % n;
  const s = track.samples[sampleIdx];
  const lateralDist = opts.gridSlot === 0 && opts.isPlayer ? 0 : lateralSide * 3.2;

  const heading = Math.atan2(s.tx, s.tz);
  const x = s.x + s.rx * lateralDist;
  const z = s.z + s.rz * lateralDist;

  return {
    id: opts.id,
    name: opts.name,
    isPlayer: opts.isPlayer,
    livery: opts.livery,
    x,
    z,
    vx: 0,
    vz: 0,
    heading,
    yawVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    speed: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    slipAngle: 0,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    storedBoostTier: 0,
    boostTimer: 0,
    boostStrength: 0,
    boostActiveTier: 0,
    surface: 'asphalt',
    wallScraping: false,
    lastImpactSpeed: 0,
    braking: false,
    gear: 1,
    bodyRoll: 0,
    bodyPitch: 0,
    bodyBounce: 0,
    sampleIndex: sampleIdx,
    lapProgress: s.s / track.totalLength,
    distanceFromCenter: Math.abs(lateralDist),
    signedOffset: lateralDist,
    lap: 1,
    highestSector: 0,
    sectorsPassedMask: 0,
    sectorTimes: [],
    lastSectorDelta: null,
    lastSectorFlashTimer: 0,
    lapStartTime: 0,
    bestLapTime: null,
    lastLapTime: null,
    finished: false,
    finishTime: null,
    totalProgress: (s.s / track.totalLength) - 1, // behind line before start
    aiSkill: opts.aiSkill ?? 0.95,
    aiPreferredOffset: lateralSide * 1.4,
    aiLaneTimer: 1.5 + opts.gridSlot * 0.7,
    hitFlash: 0,
    prevRearLeft: null,
    prevRearRight: null,
  };
}

function getTierForCharge(charge: number): BoostTier {
  if (charge >= TIER_3_CHARGE) return 3;
  if (charge >= TIER_2_CHARGE) return 2;
  if (charge >= TIER_1_CHARGE) return 1;
  return 0;
}

function triggerBoost(car: CarState, tier: BoostTier): void {
  if (tier <= 0) return;
  const duration = tier === 3 ? 1.5 : tier === 2 ? 1.05 : 0.65;
  const strength = tier === 3 ? 21.5 : tier === 2 ? 16.5 : 12.0;
  if (strength >= car.boostStrength || car.boostTimer < 0.25) {
    car.boostTimer = Math.max(car.boostTimer, duration);
    car.boostStrength = Math.max(car.boostStrength, strength);
    car.boostActiveTier = tier > car.boostActiveTier ? tier : car.boostActiveTier;
  }
}

export function stepCarPhysics(
  car: CarState,
  input: CarInput,
  track: Track,
  raceTime: number,
  bestSectorSplits: number[],
  dt: number = FIXED_DT
): CarStepEvents {
  const events: CarStepEvents = {
    wallHitSpeed: 0,
    boostStartedTier: 0,
    sectorCompleted: null,
    sectorDelta: null,
    lapCompleted: null,
    newBestLap: false,
    finished: false,
  };

  const prevSectorProgress = car.lapProgress;
  const prevSampleIdx = car.sampleIndex;

  // 1. Exact 3D planar basis: forward = (sin h, cos h), right = (-cos h, sin h)
  const fx = Math.sin(car.heading);
  const fz = Math.cos(car.heading);
  const rx = -Math.cos(car.heading);
  const rz = Math.sin(car.heading);

  let forwardSpeed = car.vx * fx + car.vz * fz;
  let lateralSpeed = car.vx * rx + car.vz * rz;

  const prevForwardSpeed = forwardSpeed;

  // Clamp inputs
  const throttle = Math.max(0, Math.min(1, input.throttle));
  const brake = Math.max(0, Math.min(1, input.brake));
  const steer = Math.max(-1, Math.min(1, input.steer));

  // Surface detection from previous spline sample
  const curSample = track.samples[car.sampleIndex];
  const absOffset = Math.abs(car.signedOffset);
  let surface: SurfaceType = 'asphalt';
  if (isOnBoostPad(track, curSample.s, car.signedOffset)) {
    surface = 'boost';
  } else if (absOffset <= curSample.roadHalfWidth - 0.15) {
    surface = 'asphalt';
  } else if (absOffset <= curSample.roadHalfWidth + 1.45) {
    surface = 'kerb';
  } else {
    surface = 'offroad';
  }
  car.surface = surface;

  // Boost pad ignition
  if (surface === 'boost' && car.boostTimer < 0.55) {
    triggerBoost(car, 2);
    events.boostStartedTier = 2;
  }

  // Update active boost timer
  if (car.boostTimer > 0) {
    car.boostTimer = Math.max(0, car.boostTimer - dt);
    if (car.boostTimer === 0) {
      car.boostStrength = 0;
      car.boostActiveTier = 0;
    }
  }

  // Manual stored turbo release (Shift)
  if (input.boostRelease && car.storedBoostTier > 0) {
    triggerBoost(car, car.storedBoostTier);
    events.boostStartedTier = car.storedBoostTier;
    car.storedBoostTier = 0;
  }

  const boosting = car.boostTimer > 0;
  const maxAllowedSpeed =
    (surface === 'offroad' && !boosting ? OFFROAD_MAX_SPEED : MAX_SPEED) + car.boostStrength * 0.85;

  // Visual steering wheel angle (positive = turning LEFT)
  const targetSteerAngle = -steer * 0.52;
  car.steerAngle += (targetSteerAngle - car.steerAngle) * (1 - Math.exp(-14 * dt));

  // Drift engagement & release logic
  const absFwd = Math.abs(forwardSpeed);
  const canDrift = forwardSpeed > 18.0 && surface !== 'offroad';
  if (input.drift && canDrift && (car.drifting || Math.abs(steer) > 0.14)) {
    if (!car.drifting) {
      car.drifting = true;
      car.driftDir = steer >= 0 ? 1 : -1;
      // Kick tail out slightly for crisp drift entry
      lateralSpeed -= car.driftDir * 4.5;
    }
  } else if (car.drifting) {
    // Releasing drift ignites accumulated boost tier immediately
    const tier = getTierForCharge(car.driftCharge);
    if (tier > 0) {
      triggerBoost(car, tier);
      if (tier > events.boostStartedTier) events.boostStartedTier = tier;
      if (tier === 3) {
        car.storedBoostTier = Math.max(car.storedBoostTier, 1) as BoostTier;
      }
    }
    car.drifting = false;
    car.driftDir = 0;
    car.driftCharge = 0;
    car.driftTier = 0;
  }

  // Steering & yaw dynamics: LEFT (steer = -1) INCREASES heading; RIGHT (steer = +1) DECREASES heading
  const speedFactor = Math.min(1, absFwd / 12.0);
  const reverseSign = forwardSpeed >= -1.0 ? 1 : -1;
  let targetYawRate = 0;

  if (car.drifting) {
    // In drift, base turn goes with driftDir; counter-steering widens line, same-steering tightens it
    const steerMod = 1.0 + steer * car.driftDir * 0.52;
    const clampedMod = Math.max(0.28, Math.min(1.62, steerMod));
    targetYawRate = -car.driftDir * 2.15 * clampedMod * speedFactor;

    // Accumulate drift charge based on slip & angle
    const chargeRate = (0.85 + Math.abs(steer * car.driftDir) * 0.38) * Math.min(1.15, absFwd / 36.0);
    car.driftCharge = Math.min(TIER_3_CHARGE + 0.5, car.driftCharge + chargeRate * dt);
    car.driftTier = getTierForCharge(car.driftCharge);
  } else {
    const highSpeedTighten = 1.0 - Math.min(0.28, absFwd / 160);
    targetYawRate = -steer * 2.55 * speedFactor * highSpeedTighten * reverseSign;
  }

  car.yawVel += (targetYawRate - car.yawVel) * (1 - Math.exp(-(car.drifting ? 9.5 : 13.5) * dt));

  // Longitudinal forces in CURRENT heading basis
  let accel = 0;
  car.braking = false;
  if (throttle > 0) {
    accel += ENGINE_ACCEL * throttle;
  }
  if (boosting) {
    accel += car.boostStrength * 1.65;
  }
  if (brake > 0) {
    if (forwardSpeed > 2.2) {
      accel -= BRAKE_DECEL * brake;
      car.braking = true;
    } else {
      accel -= ENGINE_ACCEL * 0.52 * brake;
    }
  }

  // Slight drift friction drag unless boosting
  if (car.drifting && !boosting) {
    forwardSpeed *= Math.exp(-0.22 * dt);
  }

  const drag = surface === 'offroad' && !boosting ? OFFROAD_DRAG : BASE_DRAG;
  forwardSpeed += (accel - forwardSpeed * drag) * dt;

  // Clamp top speed smoothly
  if (forwardSpeed > maxAllowedSpeed) {
    forwardSpeed += (maxAllowedSpeed - forwardSpeed) * (1 - Math.exp(-5.0 * dt));
  }
  if (forwardSpeed < -REVERSE_MAX_SPEED) {
    forwardSpeed = -REVERSE_MAX_SPEED;
  }

  // Lateral grip damping (preserve tail-out slide during drift)
  const lateralGrip = car.drifting ? 2.1 : surface === 'offroad' ? 4.4 : 8.6;
  lateralSpeed *= Math.exp(-lateralGrip * dt);

  // CRITICAL: Apply thrust into WORLD velocity BEFORE rotating heading so inertia builds true slip angle!
  const worldVx = fx * forwardSpeed + rx * lateralSpeed;
  const worldVz = fz * forwardSpeed + rz * lateralSpeed;

  car.heading += car.yawVel * dt;

  // Re-project world velocity into NEW rotated heading basis
  const nfx = Math.sin(car.heading);
  const nfz = Math.cos(car.heading);
  const nrx = -Math.cos(car.heading);
  const nrz = Math.sin(car.heading);

  const projFwd = worldVx * nfx + worldVz * nfz;
  const projLat = worldVx * nrx + worldVz * nrz;
  const inertiaBlend = car.drifting ? 1.0 : surface === 'offroad' ? 0.84 : 0.48;

  forwardSpeed = forwardSpeed + (projFwd - forwardSpeed) * inertiaBlend;
  lateralSpeed = lateralSpeed + (projLat - lateralSpeed) * inertiaBlend;

  car.vx = nfx * forwardSpeed + nrx * lateralSpeed;
  car.vz = nfz * forwardSpeed + nrz * lateralSpeed;

  // Integrate planar position
  car.x += car.vx * dt;
  car.z += car.vz * dt;

  // Update spline projection & barrier collision
  const nextSampleIdx = findNearestSampleIndex(track, car.x, car.z, car.sampleIndex);
  const sample = track.samples[nextSampleIdx];
  const dx = car.x - sample.x;
  const dz = car.z - sample.z;
  let signedOffset = dx * sample.rx + dz * sample.rz;

  const barrierLimit = sample.barrierHalfWidth - CAR_COLLISION_RADIUS;
  car.wallScraping = false;
  car.lastImpactSpeed = 0;

  if (Math.abs(signedOffset) > barrierLimit) {
    const side = signedOffset >= 0 ? 1 : -1;
    const penetration = Math.abs(signedOffset) - barrierLimit;
    // Push car smoothly back inside the barrier wall
    car.x -= sample.rx * side * penetration;
    car.z -= sample.rz * side * penetration;
    signedOffset = side * barrierLimit;

    // Velocity along barrier normal & tangent
    const vNorm = car.vx * sample.rx * side + car.vz * sample.rz * side;
    const vTang = car.vx * sample.tx + car.vz * sample.tz;
    if (vNorm > 0) {
      const restitution = 0.35;
      const retainedTang = 0.78;
      car.vx = sample.tx * (vTang * retainedTang) - sample.rx * side * (vNorm * restitution);
      car.vz = sample.tz * (vTang * retainedTang) - sample.rz * side * (vNorm * restitution);
      car.lastImpactSpeed = vNorm;
      events.wallHitSpeed = vNorm;
      if (vNorm > 5.0) {
        car.hitFlash = 1.0;
      }
      // End active drift only on heavy frontal impact
      if (vNorm > 16.0 && car.drifting) {
        car.drifting = false;
        car.driftDir = 0;
        car.driftCharge = 0;
        car.driftTier = 0;
      }
    }
    car.wallScraping = Math.hypot(car.vx, car.vz) > 4.0;
  }

  // Recompute telemetry after potential barrier deflection
  car.forwardSpeed = car.vx * nfx + car.vz * nfz;
  car.lateralSpeed = car.vx * nrx + car.vz * nrz;
  car.speed = Math.hypot(car.vx, car.vz);
  car.slipAngle = Math.atan2(car.lateralSpeed, Math.max(4.0, Math.abs(car.forwardSpeed)));
  car.wheelSpin += (car.forwardSpeed / WHEEL_RADIUS) * dt;
  car.gear = Math.max(1, Math.min(6, Math.floor((car.speed / MAX_SPEED) * 5.6) + 1));

  // Reactive visual suspension targets for bodyGroup
  const longAccel = (car.forwardSpeed - prevForwardSpeed) / dt;
  // Positive roll tilts roof right (-X) when turning LEFT (yawVel > 0)
  const targetRoll = Math.max(-0.14, Math.min(0.14, car.yawVel * 0.042 + car.lateralSpeed * 0.0042));
  // Negative pitch squats rear down on accel/boost; positive pitch dives nose on brake
  const boostPitch = boosting ? -0.05 : 0;
  const targetPitch = Math.max(-0.1, Math.min(0.1, -longAccel * 0.00095 + boostPitch));
  const kerbBump =
    surface === 'kerb' && car.speed > 10 ? Math.sin(raceTime * 42 + car.wheelSpin * 2.1) * 0.055 : 0;
  const offroadBump =
    surface === 'offroad' && car.speed > 6 ? Math.sin(raceTime * 31 + car.x * 0.7) * 0.045 : 0;

  const suspAlpha = 1 - Math.exp(-13 * dt);
  car.bodyRoll += (targetRoll - car.bodyRoll) * suspAlpha;
  car.bodyPitch += (targetPitch - car.bodyPitch) * suspAlpha;
  car.bodyBounce += (kerbBump + offroadBump - car.bodyBounce) * (1 - Math.exp(-20 * dt));

  car.hitFlash = Math.max(0, car.hitFlash - dt * 4.5);
  car.lastSectorFlashTimer = Math.max(0, car.lastSectorFlashTimer - dt);

  car.sampleIndex = nextSampleIdx;
  car.signedOffset = signedOffset;
  car.distanceFromCenter = Math.abs(signedOffset);
  const newProgress = sample.s / track.totalLength;
  car.lapProgress = newProgress;

  // Anti-cheat sequential 4-sector lap tracking
  const nSamples = track.samples.length;
  const crossedFinishForward = prevSampleIdx > nSamples * 0.75 && nextSampleIdx < nSamples * 0.25;
  const crossedFinishBackward = prevSampleIdx < nSamples * 0.25 && nextSampleIdx > nSamples * 0.75;

  if (car.totalProgress < 0 && crossedFinishForward) {
    // Initial grid launch across start line: begin Lap 1 cleanly
    car.lap = 1;
    car.sectorsPassedMask = 0;
    car.highestSector = 0;
    car.lapStartTime = raceTime;
    car.totalProgress = newProgress;
  } else if (car.totalProgress >= 0) {
    const sectorIdx = Math.min(track.sectorCount - 1, Math.floor(newProgress * track.sectorCount));
    if (sectorIdx > 0) {
      const prevSector = sectorIdx - 1;
      // Only unlock sector sequentially
      const prevPassed = prevSector === 0 || (car.sectorsPassedMask & (1 << prevSector)) !== 0;
      if (prevPassed && (car.sectorsPassedMask & (1 << sectorIdx)) === 0 && !crossedFinishBackward) {
        car.sectorsPassedMask |= 1 << sectorIdx;
        if (sectorIdx > car.highestSector) car.highestSector = sectorIdx;
        const elapsed = raceTime - car.lapStartTime;
        car.sectorTimes[sectorIdx - 1] = elapsed;
        events.sectorCompleted = sectorIdx;
        const bestSplit = bestSectorSplits[sectorIdx - 1];
        if (typeof bestSplit === 'number' && bestSplit > 0) {
          const delta = elapsed - bestSplit;
          car.lastSectorDelta = delta;
          car.lastSectorFlashTimer = 2.6;
          events.sectorDelta = delta;
        }
      }
    }

    // Valid lap increment requires ALL intermediate sectors passed in sequence
    const requiredMask = ((1 << track.sectorCount) - 1) ^ 1; // bits 1, 2, 3
    if (crossedFinishForward && (car.sectorsPassedMask & requiredMask) === requiredMask && !car.finished) {
      const lapTime = Math.max(0.01, raceTime - car.lapStartTime);
      car.lastLapTime = lapTime;
      if (car.bestLapTime === null || lapTime < car.bestLapTime) {
        car.bestLapTime = lapTime;
        events.newBestLap = true;
      }
      events.lapCompleted = car.lap;
      car.lap += 1;
      car.lapStartTime = raceTime;
      car.sectorsPassedMask = 0;
      car.highestSector = 0;
      car.sectorTimes = [];
      if (car.lap > track.laps) {
        car.finished = true;
        car.finishTime = raceTime;
        car.lap = track.laps;
        events.finished = true;
      }
    }

    // Smooth monotonic total progress for live race rankings
    if (car.finished) {
      car.totalProgress = track.laps + 1 - (car.finishTime ?? raceTime) * 0.00001;
    } else {
      const effectiveLapBase =
        crossedFinishBackward && car.sectorsPassedMask === 0 ? car.lap - 2 : car.lap - 1;
      const clampedProg =
        prevSectorProgress < 0.25 && newProgress > 0.75 && car.sectorsPassedMask === 0
          ? newProgress - 1
          : newProgress;
      car.totalProgress = Math.max(0, effectiveLapBase + clampedProg);
    }
  } else {
    // Still slightly behind the start line after launch
    car.totalProgress = newProgress - 1;
  }

  return events;
}

export function resolveCarCollisions(cars: CarState[]): Array<{ a: CarState; b: CarState; impact: number }> {
  const hits: Array<{ a: CarState; b: CarState; impact: number }> = [];
  const minDist = CAR_COLLISION_RADIUS * 2.0;

  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0001 && dist < minDist) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const relAlong = rvx * nx + rvz * nz;
        if (relAlong < 0) {
          const impulse = -relAlong * 0.68;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;
          const impact = Math.abs(relAlong);
          if (impact > 4.0) {
            a.hitFlash = Math.max(a.hitFlash, 0.75);
            b.hitFlash = Math.max(b.hitFlash, 0.75);
          }
          hits.push({ a, b, impact });
        }
      }
    }
  }
  return hits;
}
