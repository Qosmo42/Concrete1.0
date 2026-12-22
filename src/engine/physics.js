import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './world.js';

export function createVehiclePhysics(world, spec) {
  const start = world.sampleTrack(0);
  const startYaw = Math.atan2(start.tangent.x, start.tangent.z);

  const state = {
    pos: start.pos.clone().addScaledVector(start.right, -1.6),
    vel: new THREE.Vector3(),
    heading: startYaw,
    speedMs: 0,
    steerAngle: 0,
    throttle: 0,
    braking: false,
    handbrake: false,
    drifting: false,
    headlights: true,
    gear: 1, // -1 = Reverse, 0 = Neutral, 1..gears = Forward
    manualMode: false,
    rpm: spec.idleRpm,
    pitch: 0,
    roll: 0,
    lateralSlip: 0,
    damage: 0, // 0..100, >30 triggers "Wheel damage — Press R to repair"
    hitCooldown: 0,
    trackDist: 0,
    lap: 1,
    forward: start.tangent.clone(),
    right: start.right.clone(),
    up: new THREE.Vector3(0, 1, 0),
    spec
  };

  function setSpec(newSpec) {
    state.spec = newSpec;
  }

  function resetToStart(lateralOffset = -1.6) {
    const s = world.sampleTrack(0);
    state.pos.copy(s.pos).addScaledVector(s.right, lateralOffset);
    state.pos.y = s.pos.y;
    state.vel.set(0, 0, 0);
    state.heading = Math.atan2(s.tangent.x, s.tangent.z);
    state.speedMs = 0;
    state.steerAngle = 0;
    state.gear = 1;
    state.rpm = state.spec.idleRpm;
    state.pitch = 0;
    state.roll = 0;
    state.damage = 0;
    state.trackDist = 0;
    state.lap = 1;
    state.forward.copy(s.tangent);
    state.right.copy(s.right);
  }

  function repairAndRecover() {
    const closest = world.findClosestTrackPoint(state.pos, state.trackDist);
    state.pos.copy(closest.pos).addScaledVector(closest.right, Math.max(-2.0, Math.min(2.0, closest.lateralOffset * 0.4)));
    state.pos.y = closest.pos.y;
    state.heading = Math.atan2(closest.tangent.x, closest.tangent.z);
    state.vel.multiplyScalar(0.35);
    state.damage = 0;
    state.steerAngle = 0;
  }

  function shiftUp() {
    if (state.gear < state.spec.gears) {
      state.gear++;
      return state.gear;
    }
    return state.gear;
  }

  function shiftDown() {
    if (state.gear > -1) {
      state.gear--;
      return state.gear;
    }
    return state.gear;
  }

  function setManualMode(enabled) {
    state.manualMode = !!enabled;
    if (!state.manualMode && state.gear <= 0) state.gear = 1;
  }

  function step(dt, input, { onImpact, onCheckpoint }) {
    const sp = state.spec;
    const prevDist = state.trackDist;
    const topSpeedMs = sp.topSpeedMph / 2.23694;
    const damageMult = state.damage > 30 ? 0.88 : 1.0;

    // Input smoothing
    const targetThrottle = input.up ? 1 : 0;
    state.throttle = THREE.MathUtils.lerp(state.throttle, targetThrottle, Math.min(1, dt * 8));
    state.braking = input.down && state.speedMs > 1.5;
    state.handbrake = !!input.handbrake;

    // Steering with speed-sensitive curve for stable real-game feel
    const rawSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const speedNorm = Math.min(1, Math.abs(state.speedMs) / 48);
    const maxSteer = THREE.MathUtils.lerp(0.56, 0.24, speedNorm);
    const targetSteer = rawSteer * maxSteer;
    state.steerAngle = THREE.MathUtils.lerp(state.steerAngle, targetSteer, Math.min(1, dt * 8.5));

    // Forward/Right unit vectors
    state.forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    state.right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

    // Decompose current velocity into local car frame
    let vFwd = state.vel.dot(state.forward);
    let vLat = state.vel.dot(state.right);

    const gearSpeeds = sp.gears === 7
      ? [0, 42, 74, 110, 145, 175, 200, 232]
      : [0, 38, 68, 98, 130, 160, 195];

    // Longitudinal acceleration / braking / reverse (respects MANUAL gear ratios & rev limiter!)
    if (state.manualMode) {
      if (state.gear === -1) {
        // Reverse gear
        if (input.up) vFwd = Math.max(-18, vFwd - 11.5 * dt);
        if (input.down && vFwd < 0) vFwd += sp.brakeForce * dt;
      } else if (state.gear === 0) {
        // Neutral — coast smoothly!
        if (input.down) {
          if (vFwd > 0.5) vFwd = Math.max(0, vFwd - sp.brakeForce * dt);
          else if (vFwd < -0.5) vFwd = Math.min(0, vFwd + sp.brakeForce * dt);
        }
      } else {
        const gTopMs = (gearSpeeds[state.gear] / 2.23694) * damageMult;
        // Shorter gears pull harder, tall gears climb smoothly!
        const gearTorqueBoost = THREE.MathUtils.lerp(1.22, 0.72, (state.gear - 1) / Math.max(1, sp.gears - 1));
        if (input.up) {
          if (vFwd < gTopMs) {
            const revLimitFade = Math.max(0.08, 1 - Math.pow(Math.max(0, vFwd) / gTopMs, 3.0));
            vFwd += sp.accel * gearTorqueBoost * revLimitFade * dt;
          } else {
            // Rev limiter bounce gently caps speed in current gear
            vFwd = Math.max(gTopMs * 0.99, vFwd - 4.0 * dt);
          }
        }
        if (input.down) {
          if (vFwd > 0.6) vFwd -= sp.brakeForce * dt;
          else vFwd = Math.max(0, vFwd - sp.brakeForce * dt);
        }
      }
    } else {
      // Automatic gearbox
      if (input.up) {
        const powerFade = Math.max(0.18, 1 - Math.pow(Math.max(0, vFwd) / (topSpeedMs * damageMult), 1.65));
        vFwd += sp.accel * powerFade * dt * (state.damage > 30 ? 0.92 : 1.0);
      }
      if (input.down) {
        if (vFwd > 0.6) vFwd -= sp.brakeForce * dt;
        else vFwd = Math.max(-14, vFwd - 9.5 * dt);
      }
    }
    if (state.handbrake) {
      vFwd *= Math.max(0, 1 - dt * 2.1);
    }

    // Aerodynamic drag & rolling resistance
    const drag = 0.00048 * vFwd * Math.abs(vFwd) + 0.36 * vFwd;
    vFwd -= drag * dt;

    // Steering yaw rate (proportional to forward speed & grip)
    const dirSign = vFwd >= -0.2 ? 1 : -1;
    const turnFactor = Math.min(1, Math.abs(vFwd) / 5.5);
    const driftBoost = state.handbrake ? 1.48 : 1.0;
    const yawRate = state.steerAngle * sp.handling * turnFactor * driftBoost * dirSign;
    state.heading += yawRate * dt;

    // Recompute basis after yaw update
    state.forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    state.right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

    // Lateral tire grip (lower during handbrake or high speed corners for juicy controlled drifting!)
    const lateralGrip = state.handbrake ? 2.4 : sp.grip * (0.78 + 0.22 * (1 - speedNorm));
    vLat *= Math.exp(-lateralGrip * dt);
    state.lateralSlip = Math.abs(vLat);
    state.drifting = Math.abs(vLat) > 3.2 && Math.abs(vFwd) > 10;

    // Reconstruct world velocity
    state.vel.set(
      state.forward.x * vFwd + state.right.x * vLat,
      0,
      state.forward.z * vFwd + state.right.z * vLat
    );
    state.speedMs = vFwd;

    // Advance world position
    state.pos.addScaledVector(state.vel, dt);

    // Track projection, road surface height & guardrail collision!
    const closest = world.findClosestTrackPoint(state.pos, state.trackDist);
    state.pos.y = THREE.MathUtils.lerp(state.pos.y, closest.pos.y, Math.min(1, dt * 18));
    state.trackDist = closest.dist;

    const maxLat = ROAD_HALF_WIDTH - 0.65;
    if (state.hitCooldown > 0) state.hitCooldown -= dt;

    if (Math.abs(closest.lateralOffset) > maxLat) {
      const side = Math.sign(closest.lateralOffset);
      const excess = Math.abs(closest.lateralOffset) - maxLat;
      // Push car cleanly back inside guardrail
      state.pos.addScaledVector(closest.right, -side * excess);

      // Reflect outward velocity component with gentle scrape damping
      const outVel = state.vel.dot(closest.right) * side;
      if (outVel > 0) {
        state.vel.addScaledVector(closest.right, -side * outVel * 1.28);
        state.vel.multiplyScalar(0.84);
        state.heading = THREE.MathUtils.lerp(
          state.heading,
          Math.atan2(closest.tangent.x, closest.tangent.z),
          Math.min(1, dt * 4.5)
        );
        if (state.hitCooldown <= 0 && Math.abs(vFwd) > 8) {
          const hitStrength = Math.min(1, (Math.abs(outVel) + Math.abs(vFwd) * 0.25) / 18);
          state.damage = Math.min(100, state.damage + 16 + hitStrength * 28);
          state.hitCooldown = 0.45;
          if (onImpact) onImpact(state.pos.clone().addScaledVector(closest.right, side * 0.85), hitStrength);
        }
      }
    }

    // Gearbox & RPM simulation (holds exact gear in Manual mode!)
    const mph = Math.abs(vFwd) * 2.23694;
    if (!state.manualMode) {
      if (vFwd < -0.5) {
        state.gear = -1;
      } else {
        let newGear = 1;
        for (let g = 1; g < sp.gears; g++) {
          if (mph > gearSpeeds[g]) newGear = g + 1;
        }
        state.gear = newGear;
      }
    }
    let targetRpm;
    if (state.gear === 0) {
      // Neutral free-rev!
      targetRpm = input.up ? sp.redlineRpm * 0.96 : sp.idleRpm;
    } else if (state.gear === -1) {
      targetRpm = sp.idleRpm + Math.min(1, mph / 40) * (sp.redlineRpm - sp.idleRpm) * 0.72;
    } else {
      const gMin = gearSpeeds[state.gear - 1] * 0.68;
      const gMax = gearSpeeds[state.gear];
      const gFrac = THREE.MathUtils.clamp((mph - gMin) / Math.max(10, gMax - gMin), 0, 1.04);
      targetRpm = sp.idleRpm + gFrac * (sp.redlineRpm - sp.idleRpm) * 0.96 + (state.throttle * 340);
    }
    state.rpm = THREE.MathUtils.lerp(state.rpm, Math.min(sp.redlineRpm, targetRpm), Math.min(1, dt * 11));

    // Weight transfer body pitch & roll
    const targetPitch = (state.braking ? 0.032 : state.throttle > 0.3 ? -0.022 : 0) * Math.min(1, Math.abs(vFwd) / 10 + 0.3);
    const targetRoll = -state.steerAngle * Math.min(1, Math.abs(vFwd) / 18) * 0.14;
    state.pitch = THREE.MathUtils.lerp(state.pitch, targetPitch, Math.min(1, dt * 7));
    state.roll = THREE.MathUtils.lerp(state.roll, targetRoll, Math.min(1, dt * 7));

    // Checkpoints & Lap wrap detection
    if (onCheckpoint) {
      const prevFrac = prevDist / world.trackLength;
      const curFrac = state.trackDist / world.trackLength;
      if (prevFrac > 0.85 && curFrac < 0.15) {
        state.lap++;
        onCheckpoint(0, true);
      } else {
        world.checkpoints.forEach((cp) => {
          if (cp.s > 0 && prevFrac < cp.s && curFrac >= cp.s) {
            onCheckpoint(cp.sector, false);
          }
        });
      }
    }
  }

  return { state, setSpec, shiftUp, shiftDown, setManualMode, resetToStart, repairAndRecover, step };
}

export function createAIRival(world, spec, laneOffset, baseSpeedFactor = 0.86) {
  let trackDist = 6;
  let speedMs = 0;

  function reset(dist = 8, lane = laneOffset) {
    trackDist = dist;
    speedMs = 0;
    laneOffset = lane;
  }

  function step(dt, playerDist) {
    const sample = world.sampleTrack(trackDist);
    // Slow naturally for sharp alpine bends
    const curvSlow = Math.max(0.56, 1 - Math.abs(sample.curv) * 14.0);
    // Subtle rubber-banding so Road Race stays thrilling!
    let diff = playerDist - trackDist;
    if (diff > world.trackLength * 0.5) diff -= world.trackLength;
    if (diff < -world.trackLength * 0.5) diff += world.trackLength;
    const rubber = THREE.MathUtils.clamp(1 + diff * 0.0022, 0.84, 1.18);

    const targetSpeed = (spec.topSpeedMph / 2.23694) * baseSpeedFactor * curvSlow * rubber * 0.72;
    speedMs = THREE.MathUtils.lerp(speedMs, targetSpeed, Math.min(1, dt * 2.2));
    trackDist = (trackDist + speedMs * dt) % world.trackLength;

    const s = world.sampleTrack(trackDist);
    const pos = s.pos.clone().addScaledVector(s.right, laneOffset);
    const heading = Math.atan2(s.tangent.x, s.tangent.z);
    return { pos, heading, speedMs, trackDist, forward: s.tangent };
  }

  return { reset, step, getDist: () => trackDist };
}
