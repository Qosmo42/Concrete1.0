package com.modernairliners.entity;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class AirlinerSimulationMathTest {

    @Test
    void landingGearDeploysOnGroundAndLowApproachAndRetractsInCruise() {
        assertEquals(1.0f, AirlinerSimulationMath.computeGearTarget(true, 0.0, 0.8), 1e-5f);
        assertEquals(1.0f, AirlinerSimulationMath.computeGearTarget(false, 6.0, 0.7), 1e-5f);
        assertEquals(0.0f, AirlinerSimulationMath.computeGearTarget(false, 20.0, 0.9), 1e-5f);
        assertEquals(0.0f, AirlinerSimulationMath.computeGearTarget(false, 5.0, 1.5), 1e-5f);

        float gear = 1.0f;
        for (int i = 0; i < 30; i++) {
            gear = AirlinerSimulationMath.stepGear(gear, false, 30.0, 1.2);
        }
        assertEquals(0.0f, gear, 1e-5f);
    }

    @Test
    void concordeDroopNoseLowersOnGroundAndStreamlinesAtCruiseSpeed() {
        assertEquals(0.0f, AirlinerSimulationMath.computeDroopNoseTarget(false, true, 0.0, 0.0), 1e-5f);
        assertEquals(1.0f, AirlinerSimulationMath.computeDroopNoseTarget(true, true, 0.2, 0.0), 1e-5f);
        assertEquals(1.0f, AirlinerSimulationMath.computeDroopNoseTarget(true, false, 0.4, 25.0), 1e-5f);
        assertEquals(0.5f, AirlinerSimulationMath.computeDroopNoseTarget(true, false, 0.70, 25.0), 1e-4f);
        assertEquals(0.0f, AirlinerSimulationMath.computeDroopNoseTarget(true, false, 1.1, 40.0), 1e-5f);
    }

    @Test
    void thrustReverserEngagesOnlyWhenBrakingOnGroundAboveMinSpeed() {
        assertTrue(AirlinerSimulationMath.isThrustReverserActive(true, -0.5f, 0.45, 0.12));
        assertFalse(AirlinerSimulationMath.isThrustReverserActive(false, -0.5f, 0.45, 0.12));
        assertFalse(AirlinerSimulationMath.isThrustReverserActive(true, 0.2f, 0.45, 0.12));
        assertFalse(AirlinerSimulationMath.isThrustReverserActive(true, -0.5f, 0.05, 0.12));
    }

    @Test
    void concordeAfterburnerActivatesOnlyAboveHighThrottleAndNotReversing() {
        assertEquals(0.0f, AirlinerSimulationMath.computeAfterburnerTarget(false, 1.0f, false), 1e-5f);
        assertEquals(0.0f, AirlinerSimulationMath.computeAfterburnerTarget(true, 0.70f, false), 1e-5f);
        assertEquals(0.0f, AirlinerSimulationMath.computeAfterburnerTarget(true, 1.0f, true), 1e-5f);
        assertEquals(1.0f, AirlinerSimulationMath.computeAfterburnerTarget(true, 1.0f, false), 1e-5f);
        assertTrue(AirlinerSimulationMath.computeAfterburnerTarget(true, 0.89f, false) > 0.45f);
    }

    @Test
    void strobeLightFollowsDoubleFlashCadence() {
        assertTrue(AirlinerSimulationMath.isStrobeLit(0.02));
        assertFalse(AirlinerSimulationMath.isStrobeLit(0.11));
        assertTrue(AirlinerSimulationMath.isStrobeLit(0.19));
        assertFalse(AirlinerSimulationMath.isStrobeLit(0.80));
        assertTrue(AirlinerSimulationMath.isStrobeLit(1.52));
    }

    @Test
    void localToWorldDeltaPreservesForwardAndPortAxes() {
        // Yaw=0 faces +Z in Minecraft; +X is port (left/east), +Y is up.
        double[] forward = AirlinerSimulationMath.localToWorldDelta(0.0, 0.0, 10.0, 0.0f, 0.0f, 0.0f);
        assertEquals(0.0, forward[0], 1e-6);
        assertEquals(0.0, forward[1], 1e-6);
        assertEquals(10.0, forward[2], 1e-6);

        // Yaw=90 faces -X (west) in Minecraft: Ry(-90) maps (0,0,10) -> (-10,0,0).
        double[] west = AirlinerSimulationMath.localToWorldDelta(0.0, 0.0, 10.0, 90.0f, 0.0f, 0.0f);
        assertEquals(-10.0, west[0], 1e-6);
        assertEquals(0.0, west[1], 1e-6);
        assertEquals(0.0, west[2], 1e-6);
    }

    @Test
    void rammingShovesSlowlyWithoutDamageAndLaunchesHardAtSpeed() {
        assertEquals(0.0f, AirlinerSimulationMath.computeRamDamage(0.20), 1e-5f);
        assertTrue(AirlinerSimulationMath.computeRamDamage(0.60) >= 4.0f);
        assertEquals(40.0f, AirlinerSimulationMath.computeRamDamage(5.0), 1e-5f);

        // Aircraft moving +Z at 1.2 blocks/tick; mob slightly to the left (+X) gets launched forward, outward, and upward.
        double[] launchLeft = AirlinerSimulationMath.computeRamLaunchVelocity(0.0, 1.2, 1.0, 2.0);
        assertTrue(launchLeft[2] > 1.2, "Mob should be thrown faster than the aircraft nose");
        assertTrue(launchLeft[0] > 0.3, "Mob on +X side should deflect outward toward +X");
        assertTrue(launchLeft[1] > 0.7, "Mob should be launched upward");

        // Mob slightly to the right (-X) deflects outward toward -X.
        double[] launchRight = AirlinerSimulationMath.computeRamLaunchVelocity(0.0, 1.2, -1.0, 2.0);
        assertTrue(launchRight[0] < -0.3, "Mob on -X side should deflect outward toward -X");
    }
}
