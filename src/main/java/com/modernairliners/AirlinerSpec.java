package com.modernairliners;

import net.minecraft.resources.ResourceLocation;

/**
 * Single source of truth for all 5 compact tactical scale modern commercial airliners and business jets.
 * Coordinates follow Immersive Aircraft / Blockbench conventions:
 * +Z = nose (forward), -Z = tail (aft), +Y = up (0 = ground), +X = port/left, -X = starboard/right.
 */
public enum AirlinerSpec {
    GULFSTREAM_G650(
            "gulfstream_g650",
            0x1B365D, // Deep executive navy
            14.0, 14.0, 3.8,
            20.5, 16.0,
            2.2f, 2.2f,
            85.0f, 0.082f,
            false, false,
            0.91f, 0.12, 0.30,
            SoundProfile.BUSINESS_JET,
            new double[][]{
                    {1.15, 1.85, -4.3},
                    {-1.15, 1.85, -4.3}
            },
            new double[][]{
                    {1.25, 0.12, -0.6},
                    {-1.25, 0.12, -0.6}
            },
            new float[]{0.00000f, 0.87141f, -0.49056f},
            new float[]{0.97608f, -0.03562f, -0.21445f},
            new float[]{0.95144f, 0.09514f, -0.29275f}
    ),
    COMAC_C919(
            "comac_c919",
            0x0072CE, // COMAC sky blue
            17.5, 16.1, 5.3,
            24.0, 19.0,
            2.6f, 2.6f,
            105.0f, 0.072f,
            false, false,
            0.90f, 0.12, 0.32,
            SoundProfile.TWIN_TURBOFAN,
            new double[][]{
                    {2.7, 1.15, 0.5},
                    {-2.7, 1.15, 0.5}
            },
            new double[][]{
                    {1.85, 0.12, -0.9},
                    {-1.85, 0.12, -0.9}
            },
            new float[]{0.00000f, 0.94584f, -0.32464f},
            new float[]{0.94822f, 0.13231f, -0.28873f},
            new float[]{0.96599f, 0.09561f, -0.24026f}
    ),
    AIRBUS_A350_900(
            "airbus_a350_900",
            0x00205B, // Airbus cobalt blue
            26.0, 25.2, 6.7,
            33.0, 28.0,
            3.4f, 3.4f,
            125.0f, 0.064f,
            false, false,
            0.895f, 0.13, 0.34,
            SoundProfile.TWIN_TURBOFAN,
            new double[][]{
                    {4.2, 1.45, 1.2},
                    {-4.2, 1.45, 1.2}
            },
            new double[][]{
                    {2.5, 0.12, -1.3},
                    {-2.5, 0.12, -1.3}
            },
            new float[]{0.00000f, 0.90165f, -0.43247f},
            new float[]{0.94778f, 0.10223f, -0.30210f},
            new float[]{0.93791f, 0.17394f, -0.30013f}
    ),
    BOEING_747_8(
            "boeing_747_8",
            0x0A4DA2, // Royal sunrise blue
            30.0, 26.9, 7.8,
            36.0, 32.0,
            3.8f, 3.8f,
            145.0f, 0.056f,
            false, false,
            0.89f, 0.14, 0.35,
            SoundProfile.QUAD_TURBOFAN,
            new double[][]{
                    {4.6, 1.4, 1.2},
                    {-4.6, 1.4, 1.2},
                    {8.2, 1.65, -1.5},
                    {-8.2, 1.65, -1.5}
            },
            new double[][]{
                    {2.6, 0.12, -1.8},
                    {-2.6, 0.12, -1.8}
            },
            new float[]{0.00000f, 0.85596f, -0.51704f},
            new float[]{0.92101f, 0.11370f, -0.37259f},
            new float[]{0.90783f, 0.10970f, -0.40474f}
    ),
    CONCORDE(
            "concorde",
            0xC8102E, // Classic supersonic crimson
            25.0, 10.4, 5.0,
            30.0, 26.0,
            2.4f, 2.4f,
            95.0f, 0.068f,
            true, true,
            0.90f, 0.15, 0.40,
            SoundProfile.SUPERSONIC_JET,
            new double[][]{
                    {1.85, 1.25, -7.4},
                    {2.45, 1.25, -7.4},
                    {-1.85, 1.25, -7.4},
                    {-2.45, 1.25, -7.4}
            },
            new double[][]{
                    {1.65, 0.12, -2.1},
                    {-1.65, 0.12, -2.1}
            },
            new float[]{0.00000f, 0.85026f, -0.52637f},
            new float[]{0.99921f, -0.01533f, -0.03678f},
            new float[]{0.91294f, -0.11211f, -0.39240f}
    );

    public enum SoundProfile {
        BUSINESS_JET,
        TWIN_TURBOFAN,
        QUAD_TURBOFAN,
        SUPERSONIC_JET
    }

    private final String id;
    private final int defaultLiveryColor;
    private final double lengthMeters;
    private final double wingspanMeters;
    private final double heightMeters;
    private final double cameraZoom;
    private final double cullingRadius;
    private final float baseHitboxWidth;
    private final float baseHitboxHeight;
    private final float engineReactionSpeed;
    private final float thrustAccelerationScale;
    private final boolean hasDroopNose;
    private final boolean hasAfterburner;
    private final float reverserBrakeFactor;
    private final double reverserMinSpeed;
    private final double touchdownSmokeSpeed;
    private final SoundProfile soundProfile;
    private final double[][] engineExhaustOffsets;
    private final double[][] mainGearOffsets;
    private final float[] rudderHingeAxis;
    private final float[] elevatorLeftHingeAxis;
    private final float[] aileronLeftHingeAxis;

    AirlinerSpec(
            String id,
            int defaultLiveryColor,
            double lengthMeters,
            double wingspanMeters,
            double heightMeters,
            double cameraZoom,
            double cullingRadius,
            float baseHitboxWidth,
            float baseHitboxHeight,
            float engineReactionSpeed,
            float thrustAccelerationScale,
            boolean hasDroopNose,
            boolean hasAfterburner,
            float reverserBrakeFactor,
            double reverserMinSpeed,
            double touchdownSmokeSpeed,
            SoundProfile soundProfile,
            double[][] engineExhaustOffsets,
            double[][] mainGearOffsets,
            float[] rudderHingeAxis,
            float[] elevatorLeftHingeAxis,
            float[] aileronLeftHingeAxis
    ) {
        this.id = id;
        this.defaultLiveryColor = defaultLiveryColor;
        this.lengthMeters = lengthMeters;
        this.wingspanMeters = wingspanMeters;
        this.heightMeters = heightMeters;
        this.cameraZoom = cameraZoom;
        this.cullingRadius = cullingRadius;
        this.baseHitboxWidth = baseHitboxWidth;
        this.baseHitboxHeight = baseHitboxHeight;
        if (engineReactionSpeed < 5.0f) {
            // InterpolatedFloat.setSteps(s) computes factor = 1/s; values < 1 diverge exponentially!
            throw new IllegalArgumentException("engineReactionSpeed must be in ticks (>= 5.0), got " + engineReactionSpeed + " for " + id);
        }
        if (thrustAccelerationScale <= 0.0f || thrustAccelerationScale > 1.0f) {
            throw new IllegalArgumentException("thrustAccelerationScale must be in (0, 1], got " + thrustAccelerationScale + " for " + id);
        }
        this.engineReactionSpeed = engineReactionSpeed;
        this.thrustAccelerationScale = thrustAccelerationScale;
        this.hasDroopNose = hasDroopNose;
        this.hasAfterburner = hasAfterburner;
        this.reverserBrakeFactor = reverserBrakeFactor;
        this.reverserMinSpeed = reverserMinSpeed;
        this.touchdownSmokeSpeed = touchdownSmokeSpeed;
        this.soundProfile = soundProfile;
        this.engineExhaustOffsets = engineExhaustOffsets;
        this.mainGearOffsets = mainGearOffsets;
        this.rudderHingeAxis = rudderHingeAxis;
        this.elevatorLeftHingeAxis = elevatorLeftHingeAxis;
        this.aileronLeftHingeAxis = aileronLeftHingeAxis;
    }

    public String id() {
        return id;
    }

    public ResourceLocation resourceId() {
        return ModernAirliners.id(id);
    }

    public int defaultLiveryColor() {
        return defaultLiveryColor;
    }

    public double lengthMeters() {
        return lengthMeters;
    }

    public double wingspanMeters() {
        return wingspanMeters;
    }

    public double heightMeters() {
        return heightMeters;
    }

    public double cameraZoom() {
        return cameraZoom;
    }

    public double cullingRadius() {
        return cullingRadius;
    }

    public float baseHitboxWidth() {
        return baseHitboxWidth;
    }

    public float baseHitboxHeight() {
        return baseHitboxHeight;
    }

    public float engineReactionSpeed() {
        return engineReactionSpeed;
    }

    public float thrustAccelerationScale() {
        return thrustAccelerationScale;
    }

    public boolean hasDroopNose() {
        return hasDroopNose;
    }

    public boolean hasAfterburner() {
        return hasAfterburner;
    }

    public float reverserBrakeFactor() {
        return reverserBrakeFactor;
    }

    public double reverserMinSpeed() {
        return reverserMinSpeed;
    }

    public double touchdownSmokeSpeed() {
        return touchdownSmokeSpeed;
    }

    public SoundProfile soundProfile() {
        return soundProfile;
    }

    public double[][] engineExhaustOffsets() {
        return engineExhaustOffsets;
    }

    public double[][] mainGearOffsets() {
        return mainGearOffsets;
    }

    public int engineCount() {
        return engineExhaustOffsets.length;
    }

    public float[] rudderHingeAxis() {
        return rudderHingeAxis;
    }

    public float[] elevatorLeftHingeAxis() {
        return elevatorLeftHingeAxis;
    }

    public float[] elevatorRightHingeAxis() {
        // Mirror across X=0 while keeping +X direction so +deg deflects trailing edge UP on both sides
        return new float[]{elevatorLeftHingeAxis[0], -elevatorLeftHingeAxis[1], -elevatorLeftHingeAxis[2]};
    }

    public float[] aileronLeftHingeAxis() {
        return aileronLeftHingeAxis;
    }

    public float[] aileronRightHingeAxis() {
        return new float[]{aileronLeftHingeAxis[0], -aileronLeftHingeAxis[1], -aileronLeftHingeAxis[2]};
    }

    /**
     * Checks whether a player remains within valid screen interaction range for an airliner.
     * Kept here so pure unit tests can verify the exact logic used by {@code ModernAirlinerScreenHandler}
     * without loading {@code modCompileOnly} Immersive Aircraft screen classes.
     */
    public static boolean isWithinInteractionRange(boolean isPassenger, double distance, double cullingRadius) {
        return isPassenger || distance < Math.max(12.0, cullingRadius);
    }
}
