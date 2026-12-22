import assert from 'node:assert/strict';
import test from 'node:test';
import { cycleCameraMode, normalizeAngle, stepCameraYaw } from './camera';
import { getLiveryById } from './liveries';
import { createCarState, FIXED_DT, stepCarPhysics, TIER_1_CHARGE } from './physics';
import { parseSavedRecord } from './storage';
import { TRACKS } from './tracks';
import type { CarInput } from './types';

test('All 3 3D tracks are closed, unit-normal, non-self-intersecting, and props respect barrier margins', () => {
  for (const track of TRACKS) {
    assert.ok(track.samples.length >= 120, `${track.id} has enough samples`);
    assert.ok(track.totalLength > 600, `${track.id} has realistic metre length`);

    // Check unit tangents and right normals perpendicular to tangents
    for (const s of track.samples) {
      const tLen = Math.hypot(s.tx, s.tz);
      const rLen = Math.hypot(s.rx, s.rz);
      const dot = s.tx * s.rx + s.tz * s.rz;
      assert.ok(Math.abs(tLen - 1) < 1e-4, `${track.id} unit tangent`);
      assert.ok(Math.abs(rLen - 1) < 1e-4, `${track.id} unit right normal`);
      assert.ok(Math.abs(dot) < 1e-4, `${track.id} orthogonal basis`);
    }

    // Check non-self-intersection between non-adjacent spline segments
    const n = track.samples.length;
    const minSkip = Math.ceil(track.samples[0].barrierHalfWidth * 2.5 / track.sampleSpacing);
    let minClearance = Infinity;
    for (let i = 0; i < n; i += 2) {
      const a = track.samples[i];
      for (let j = i + minSkip; j < n; j += 2) {
        const wrapDist = n - (j - i);
        if (wrapDist < minSkip) continue;
        const b = track.samples[j];
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        const clearance = d - (a.barrierHalfWidth + b.barrierHalfWidth);
        if (clearance < minClearance) minClearance = clearance;
      }
    }
    assert.ok(minClearance > 0, `${track.id} self-intersection check failed: minClearance=${minClearance.toFixed(2)}`);

    // Check scenery props stay outside barrierHalfWidth
    for (const p of track.props) {
      if (p.kind === 'tirestack' || p.kind === 'sailboat') continue;
      let bestDist = Infinity;
      for (let i = 0; i < n; i += 2) {
        const s = track.samples[i];
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d < bestDist) bestDist = d;
      }
      assert.ok(
        bestDist >= track.samples[0].barrierHalfWidth + 0.9,
        `${track.id} prop ${p.kind} too close to road (${bestDist.toFixed(2)})`
      );
    }
  }
});

test('Exact 3D steering polarity: LEFT increases heading (+X), RIGHT decreases heading (-X)', () => {
  const track = TRACKS[0];
  const makeCar = () => {
    const c = createCarState(track, { id: 'p', name: 'P', isPlayer: true, livery: getLiveryById('signal-red'), gridSlot: 0 });
    c.x = track.samples[0].x;
    c.z = track.samples[0].z;
    c.heading = 0; // facing +Z
    c.vx = 0;
    c.vz = 30;
    c.forwardSpeed = 30;
    return c;
  };

  const leftCar = makeCar();
  const rightCar = makeCar();

  const leftInput: CarInput = { throttle: 0.6, brake: 0, steer: -1, drift: false, boostRelease: false };
  const rightInput: CarInput = { throttle: 0.6, brake: 0, steer: 1, drift: false, boostRelease: false };

  for (let i = 0; i < 20; i++) {
    stepCarPhysics(leftCar, leftInput, track, i * FIXED_DT, []);
    stepCarPhysics(rightCar, rightInput, track, i * FIXED_DT, []);
  }

  assert.ok(leftCar.heading > 0.15, `LEFT should increase heading, got ${leftCar.heading}`);
  assert.ok(leftCar.x > track.samples[0].x + 0.5, `LEFT from +Z should steer toward +X, got dx=${leftCar.x - track.samples[0].x}`);
  assert.ok(rightCar.heading < -0.15, `RIGHT should decrease heading, got ${rightCar.heading}`);
  assert.ok(rightCar.x < track.samples[0].x - 0.5, `RIGHT from +Z should steer toward -X, got dx=${rightCar.x - track.samples[0].x}`);
});

test('Barrier deflection keeps car inside barrierHalfWidth and retains tangential speed', () => {
  const track = TRACKS[0];
  const s = track.samples[0];
  const car = createCarState(track, { id: 'p', name: 'P', isPlayer: true, livery: getLiveryById('signal-red'), gridSlot: 0 });
  car.x = s.x + s.rx * (s.barrierHalfWidth - 1.2);
  car.z = s.z + s.rz * (s.barrierHalfWidth - 1.2);
  car.heading = Math.atan2(s.tx, s.tz);
  // Push diagonally into barrier wall
  car.vx = s.tx * 40 + s.rx * 25;
  car.vz = s.tz * 40 + s.rz * 25;

  const ev = stepCarPhysics(car, { throttle: 0, brake: 0, steer: 0, drift: false, boostRelease: false }, track, 0.1, []);
  assert.ok(ev.wallHitSpeed > 5, `expected wall hit speed, got ${ev.wallHitSpeed}`);
  assert.ok(Math.abs(car.signedOffset) <= s.barrierHalfWidth - 1.8, 'car clamped cleanly inside barrier');
  assert.ok(car.speed > 20, `expected retained tangential speed, got ${car.speed}`);
});

test('Drift charges boost past Tier 1 and releasing ignites boost', () => {
  const track = TRACKS[0];
  // Start inside a sweeping right-hand corner so drifting stays on asphalt
  const apexIdx = track.samples.findIndex((s) => s.curvature > 0.015);
  const startIdx = apexIdx >= 0 ? apexIdx : 20;
  const sp = track.samples[startIdx];
  const car = createCarState(track, { id: 'p', name: 'P', isPlayer: true, livery: getLiveryById('signal-red'), gridSlot: 0 });
  car.x = sp.x;
  car.z = sp.z;
  car.sampleIndex = startIdx;
  car.heading = Math.atan2(sp.tx, sp.tz);
  car.vx = Math.sin(car.heading) * 38;
  car.vz = Math.cos(car.heading) * 38;

  for (let i = 0; i < 42; i++) {
    stepCarPhysics(
      car,
      { throttle: 0.9, brake: 0, steer: 0.45, drift: true, boostRelease: false },
      track,
      i * FIXED_DT,
      []
    );
  }
  assert.ok(car.drifting, `car should be drifting (surface=${car.surface}, speed=${car.speed.toFixed(1)}, offset=${car.signedOffset.toFixed(1)})`);
  assert.ok(car.driftCharge >= TIER_1_CHARGE, `expected charge >= ${TIER_1_CHARGE}, got ${car.driftCharge}`);
  assert.ok(car.driftTier >= 1, `expected tier >= 1, got ${car.driftTier}`);

  const releaseEv = stepCarPhysics(
    car,
    { throttle: 1, brake: 0, steer: 0, drift: false, boostRelease: false },
    track,
    1.2,
    []
  );
  assert.ok(releaseEv.boostStartedTier >= 1, 'releasing drift should ignite boost');
  assert.ok(car.boostTimer > 0.3, 'boost timer should be active');
});

test('Anti-cheat prevents reversing over finish line to increment laps, valid 4-sector loop increments lap', () => {
  const track = TRACKS[0];
  const car = createCarState(track, { id: 'p', name: 'P', isPlayer: true, livery: getLiveryById('signal-red'), gridSlot: 0 });
  // Place just ahead of finish line, marked on lap 1
  car.sampleIndex = 3;
  car.x = track.samples[3].x;
  car.z = track.samples[3].z;
  car.heading = Math.atan2(track.samples[3].tx, track.samples[3].tz);
  car.lap = 1;
  car.totalProgress = 0.01;
  car.sectorsPassedMask = 0;

  // Reverse across finish line -> back to end of track
  const backIdx = track.samples.length - 4;
  car.x = track.samples[backIdx].x;
  car.z = track.samples[backIdx].z;
  stepCarPhysics(car, { throttle: 0, brake: 1, steer: 0, drift: false, boostRelease: false }, track, 1.0, []);
  assert.equal(car.lap, 1, 'reversing must NOT increment lap');

  // Step forward cleanly across all 4 sequential sectors
  car.lapStartTime = 2.0;
  car.sectorsPassedMask = 0;
  car.totalProgress = 0.02;
  car.sampleIndex = 4;
  let completedLap: number | null = null;
  const totalSamples = track.samples.length;
  for (let i = 4; i <= totalSamples + 4; i += 4) {
    const sp = track.samples[i % totalSamples];
    car.x = sp.x;
    car.z = sp.z;
    car.heading = Math.atan2(sp.tx, sp.tz);
    car.vx = sp.tx * 20;
    car.vz = sp.tz * 20;
    const ev = stepCarPhysics(car, { throttle: 0.5, brake: 0, steer: 0, drift: false, boostRelease: false }, track, 2.0 + i * 0.05, []);
    if (ev.lapCompleted !== null) completedLap = ev.lapCompleted;
  }
  assert.equal(completedLap, 1, 'valid 4-sector lap should complete Lap 1');
  assert.equal(car.lap, 2, 'car should advance to Lap 2');
});

test('Camera yaw smoothing wraps shortest angle across +-PI seam and cycles CHASE->RALLY->TOP', () => {
  assert.ok(Math.abs(normalizeAngle(Math.PI + 0.5) - (-Math.PI + 0.5)) < 1e-6);
  const smoothed = stepCameraYaw(Math.PI - 0.1, -Math.PI + 0.1, 1 / 60, false);
  // Should move slightly clockwise past PI toward -PI, NOT back across 0!
  assert.ok(Math.abs(Math.abs(smoothed) - Math.PI) < 0.15, `expected near +-PI, got ${smoothed}`);

  assert.equal(cycleCameraMode('chase'), 'rally');
  assert.equal(cycleCameraMode('rally'), 'top');
  assert.equal(cycleCameraMode('top'), 'chase');
});

test('Saved track record parser handles corrupt JSON safely and preserves valid 3D ghost frames', () => {
  const empty = parseSavedRecord('{not json');
  assert.equal(empty.bestLapTime, null);
  assert.equal(empty.ghostFrames.length, 0);

  const valid = parseSavedRecord(
    JSON.stringify({
      bestRaceTime: 92.4,
      bestLapTime: 29.8,
      bestSectorSplits: [7.1, 14.2, 22.0],
      ghostLiveryId: 'marigold',
      ghostFrames: [{ t: 0.1, x: 10, z: -20, heading: 0.5, steerAngle: -0.2, drifting: true, boosting: false }],
    })
  );
  assert.equal(valid.bestRaceTime, 92.4);
  assert.equal(valid.bestLapTime, 29.8);
  assert.equal(valid.ghostLiveryId, 'marigold');
  assert.equal(valid.ghostFrames.length, 1);
  assert.equal(valid.ghostFrames[0].z, -20);
  assert.equal(valid.ghostFrames[0].heading, 0.5);
});
