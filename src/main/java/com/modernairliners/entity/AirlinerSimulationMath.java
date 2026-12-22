package com.modernairliners.entity;

/**
 * Pure deterministic simulation math for modern jetliners (unit-tested without a Minecraft world).
 */
public final class AirlinerSimulationMath {
    private static final float GEAR_STEP_PER_TICK = 0.045f;
    private static final float DROOP_NOSE_STEP_PER_TICK = 0.035f;
    private static final float REVERSER_STEP_PER_TICK = 0.12f;
    private static final float AFTERBURNER_STEP_PER_TICK = 0.10f;

    public static final double RAM_MIN_SPEED = 0.18;
    public static final double RAM_DAMAGE_MIN_SPEED = 0.35;

    private AirlinerSimulationMath() {
    }

    /**
     * Moves current toward target by at most maxStep per tick, clamped to [0, 1].
     */
    public static float approach(float current, float target, float maxStep) {
        float clampedTarget = Math.clamp(target, 0.0f, 1.0f);
        if (current < clampedTarget) {
            return Math.min(clampedTarget, current + maxStep);
        }
        if (current > clampedTarget) {
            return Math.max(clampedTarget, current - maxStep);
        }
        return clampedTarget;
    }

    /**
     * Landing gear deploys on the ground or during low-altitude approach (<= 10 blocks AGL)
     * below cruise speed, and retracts once climbing cleanly into flight.
     */
    public static float computeGearTarget(boolean onGround, double altitudeAboveGround, double horizontalSpeed) {
        if (onGround) {
            return 1.0f;
        }
        if (altitudeAboveGround <= 10.0 && horizontalSpeed < 1.15) {
            return 1.0f;
        }
        return 0.0f;
    }

    public static float stepGear(float current, boolean onGround, double altitudeAboveGround, double horizontalSpeed) {
        return approach(current, computeGearTarget(onGround, altitudeAboveGround, horizontalSpeed), GEAR_STEP_PER_TICK);
    }

    /**
     * Concorde droop nose lowers (1.0 -> 12.5 deg) on ground and during slow approach/climb,
     * then streamlines smoothly to 0.0 as airspeed rises.
     */
    public static float computeDroopNoseTarget(boolean hasDroopNose, boolean onGround, double horizontalSpeed, double altitudeAboveGround) {
        if (!hasDroopNose) {
            return 0.0f;
        }
        if (onGround) {
            return 1.0f;
        }
        if (altitudeAboveGround <= 14.0 && horizontalSpeed < 0.70) {
            return 1.0f;
        }
        if (horizontalSpeed <= 0.45) {
            return 1.0f;
        }
        if (horizontalSpeed >= 0.95) {
            return 0.0f;
        }
        return (float) ((0.95 - horizontalSpeed) / 0.50);
    }

    public static float stepDroopNose(float current, boolean hasDroopNose, boolean onGround, double horizontalSpeed, double altitudeAboveGround) {
        return approach(current, computeDroopNoseTarget(hasDroopNose, onGround, horizontalSpeed, altitudeAboveGround), DROOP_NOSE_STEP_PER_TICK);
    }

    /**
     * Thrust reversers engage on ground when pilot commands braking (movementY < -0.05) above taxi speed.
     */
    public static boolean isThrustReverserActive(boolean onGround, float movementY, double horizontalSpeed, double minSpeed) {
        return onGround && movementY < -0.05f && horizontalSpeed > minSpeed;
    }

    public static float stepReverser(float current, boolean active) {
        return approach(current, active ? 1.0f : 0.0f, REVERSER_STEP_PER_TICK);
    }

    /**
     * Concorde afterburner engages smoothly above 78% engine power when not reversing.
     */
    public static float computeAfterburnerTarget(boolean hasAfterburner, float enginePower, boolean reversing) {
        if (!hasAfterburner || reversing || enginePower <= 0.78f) {
            return 0.0f;
        }
        return Math.clamp((enginePower - 0.78f) / 0.22f, 0.0f, 1.0f);
    }

    public static float stepAfterburner(float current, boolean hasAfterburner, float enginePower, boolean reversing) {
        return approach(current, computeAfterburnerTarget(hasAfterburner, enginePower, reversing), AFTERBURNER_STEP_PER_TICK);
    }

    /**
     * Aviation double-flash strobe cadence on a 1.5-second cycle: two crisp 70ms flashes.
     */
    public static boolean isStrobeLit(double timeSeconds) {
        double phase = ((timeSeconds % 1.5) + 1.5) % 1.5;
        return (phase >= 0.0 && phase < 0.07) || (phase >= 0.16 && phase < 0.23);
    }

    /**
     * Transforms a local aircraft offset (Blockbench/IA axes: +Z forward, +Y up, +X port)
     * into world-space delta coordinates using yaw, pitch, and roll in degrees.
     * Matches VehicleEntityRenderer rotation order: Ry(-yaw) * Rx(pitch) * Rz(roll).
     */
    public static double[] localToWorldDelta(double lx, double ly, double lz, float yawDeg, float pitchDeg, float rollDeg) {
        double rollRad = Math.toRadians(rollDeg);
        double cr = Math.cos(rollRad);
        double sr = Math.sin(rollRad);
        double x1 = lx * cr - ly * sr;
        double y1 = lx * sr + ly * cr;
        double z1 = lz;

        double pitchRad = Math.toRadians(pitchDeg);
        double cp = Math.cos(pitchRad);
        double sp = Math.sin(pitchRad);
        double x2 = x1;
        double y2 = y1 * cp - z1 * sp;
        double z2 = y1 * sp + z1 * cp;

        double yawRad = Math.toRadians(-yawDeg);
        double cy = Math.cos(yawRad);
        double sy = Math.sin(yawRad);
        double x3 = x2 * cy + z2 * sy;
        double y3 = y2;
        double z3 = -x2 * sy + z2 * cy;

        return new double[]{x3, y3, z3};
    }

    /**
     * Computes kinetic impact damage dealt to a mob struck by a moving airliner.
     * Low taxi speed gently shoves entities out of the way without damaging them.
     */
    public static float computeRamDamage(double speed) {
        if (speed < RAM_DAMAGE_MIN_SPEED) {
            return 0.0f;
        }
        return (float) Math.clamp((speed - 0.25) * 14.0, 2.0, 40.0);
    }

    /**
     * Computes launch velocity (vx, vy, vz) to knock a struck entity forward and outward
     * away from the aircraft centerline so it clears the fuselage and wings cleanly.
     */
    public static double[] computeRamLaunchVelocity(double aircraftVx, double aircraftVz, double relX, double relZ) {
        double horizSpeed = Math.hypot(aircraftVx, aircraftVz);
        double fx;
        double fz;
        if (horizSpeed > 1e-4) {
            fx = aircraftVx / horizSpeed;
            fz = aircraftVz / horizSpeed;
        } else {
            double relDist = Math.hypot(relX, relZ);
            fx = relDist > 1e-4 ? relX / relDist : 1.0;
            fz = relDist > 1e-4 ? relZ / relDist : 0.0;
        }

        // Perpendicular lateral axis (right-hand side of travel) to deflect mobs outward from the nose
        double rightX = -fz;
        double rightZ = fx;
        double side = relX * rightX + relZ * rightZ;
        double sideSign = side >= 0.0 ? 1.0 : -1.0;

        double dirX = fx * 0.85 + rightX * sideSign * 0.52;
        double dirZ = fz * 0.85 + rightZ * sideSign * 0.52;
        double dirLen = Math.hypot(dirX, dirZ);
        if (dirLen > 1e-4) {
            dirX /= dirLen;
            dirZ /= dirLen;
        }

        double launchHoriz = Math.clamp(horizSpeed * 1.45, 0.55, 3.2);
        double launchY = Math.clamp(0.35 + horizSpeed * 0.45, 0.35, 1.35);
        return new double[]{dirX * launchHoriz, launchY, dirZ * launchHoriz};
    }
}
