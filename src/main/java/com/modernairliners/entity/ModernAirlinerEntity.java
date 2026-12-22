package com.modernairliners.entity;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.registry.ModItems;
import com.modernairliners.registry.ModSounds;
import immersive_aircraft.entity.AircraftEntity;
import immersive_aircraft.entity.AirplaneEntity;
import immersive_aircraft.item.upgrade.VehicleStat;
import immersive_aircraft.util.InterpolatedFloat;
import net.minecraft.core.BlockPos;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class ModernAirlinerEntity extends AirplaneEntity {
    private static final double MAX_RENDER_DISTANCE = 512.0;
    private static final int AGL_SCAN_MAX_BLOCKS = 16;

    private final AirlinerSpec spec;

    private final InterpolatedFloat gearProgress = new InterpolatedFloat(3.0f);
    private final InterpolatedFloat droopNoseProgress = new InterpolatedFloat(4.0f);
    private final InterpolatedFloat reverserProgress = new InterpolatedFloat(3.0f);
    private final InterpolatedFloat afterburnerLevel = new InterpolatedFloat(3.0f);

    private boolean wasOnGround = true;
    private boolean reverserActive = false;
    private int reverserSoundCooldown = 0;
    private final Map<Integer, Integer> ramCooldowns = new HashMap<>();

    public ModernAirlinerEntity(EntityType<? extends AircraftEntity> entityType, Level world, AirlinerSpec spec) {
        super(entityType, world, false);
        this.spec = spec;
        this.gearProgress.reset(1.0f);
        this.droopNoseProgress.reset(spec.hasDroopNose() ? 1.0f : 0.0f);
        this.reverserProgress.reset(0.0f);
        this.afterburnerLevel.reset(0.0f);
    }

    public AirlinerSpec getSpec() {
        return spec;
    }

    @Override
    public Item asItem() {
        return ModItems.getAircraftItem(spec);
    }

    @Override
    public int getDefaultDyeColor() {
        return spec.defaultLiveryColor();
    }

    @Override
    public double getZoom() {
        return spec.cameraZoom();
    }

    @Override
    public AABB getBoundingBoxForCulling() {
        return super.getBoundingBoxForCulling().inflate(spec.cullingRadius());
    }

    @Override
    public boolean shouldRenderAtSqrDistance(double distance) {
        return distance < MAX_RENDER_DISTANCE * MAX_RENDER_DISTANCE;
    }

    @Override
    public boolean isWithinParticleRange() {
        return true;
    }

    @Override
    public boolean canCollideWith(Entity other) {
        // Animals and mobs must never block, halt, or crash-damage a heavy airliner.
        if (other instanceof LivingEntity) {
            return false;
        }
        return super.canCollideWith(other);
    }

    @Override
    public void push(Entity entity) {
        if (entity instanceof LivingEntity) {
            return;
        }
        super.push(entity);
    }

    @Override
    public AbstractContainerMenu createMenu(int syncId, Inventory playerInventory, Player player) {
        return new ModernAirlinerScreenHandler(syncId, playerInventory, this);
    }

    @Override
    protected SoundEvent getEngineStartSound() {
        return ModSounds.JET_START;
    }

    @Override
    protected SoundEvent getEngineSound() {
        return switch (spec.soundProfile()) {
            case BUSINESS_JET, TWIN_TURBOFAN -> ModSounds.TURBOFAN_TWIN;
            case QUAD_TURBOFAN -> ModSounds.TURBOFAN_QUAD;
            case SUPERSONIC_JET -> ModSounds.SUPERSONIC_JET;
        };
    }

    @Override
    protected float getEngineReactionSpeed() {
        // InterpolatedFloat.setSteps(reactionSpeed / acceleration) divides by steps; keep >= 2.0 ticks for stability.
        float minStableTicks = getProperties().get(VehicleStat.ACCELERATION) * 2.0f;
        return Math.max(spec.engineReactionSpeed(), minStableTicks);
    }

    @Override
    protected void updateController() {
        if (!hasControllingPassenger()) {
            return;
        }

        // Allow active Vr nose-up rotation on the runway when pulling back above rotation speed.
        if (onGround() && pressingInterpolatedZ.getSmooth() < -0.05f) {
            Vec3 vel = getDeltaMovement();
            double horizontalSpeed = Math.hypot(vel.x, vel.z);
            if (horizontalSpeed >= 0.45) {
                float pitchRate = getProperties().get(VehicleStat.PITCH_SPEED);
                float nextPitch = getXRot() + pitchRate * pressingInterpolatedZ.getSmooth() * 0.7f;
                setXRot(Math.max(-10.0f, nextPitch));
            }
        }

        Vec3 velBefore = getDeltaMovement();
        float brakeInput = Math.max(0.0f, -movementY);
        float brakeScale = brakeInput > 0.0f ? Mth.lerp(brakeInput, 1.0f, getBrakeFactor()) : 1.0f;

        super.updateController();

        // Decouple acceleration time from top speed: vanilla AirplaneEntity couples thrust directly to engineSpeed,
        // causing 1-2s rocket acceleration. Damp only active engine thrust (leave ground push & braking intact).
        boolean groundPushMode = onGround() && getEngineTarget() < 1.0f;
        if (!groundPushMode && spec.thrustAccelerationScale() < 1.0f) {
            Vec3 expectedPreThrust = velBefore.scale(brakeScale);
            Vec3 velAfter = getDeltaMovement();
            Vec3 forward = toVec3d(getForwardDirection());
            double addedForwardThrust = Math.max(0.0, velAfter.subtract(expectedPreThrust).dot(forward));
            if (addedForwardThrust > 0.0) {
                double remove = addedForwardThrust * (1.0 - spec.thrustAccelerationScale());
                setDeltaMovement(velAfter.subtract(forward.scale(remove)));
            }
        }
    }

    @Override
    protected float getEnginePitch() {
        float base = switch (spec.soundProfile()) {
            case BUSINESS_JET -> 1.12f;
            case TWIN_TURBOFAN -> 0.96f;
            case QUAD_TURBOFAN -> 0.86f;
            case SUPERSONIC_JET -> 1.04f;
        };
        float powerBoost = getEnginePower() * 0.34f;
        float afterburnerBoost = afterburnerLevel.getValue() * 0.18f;
        return base + powerBoost + afterburnerBoost;
    }

    @Override
    protected float getEngineVolume() {
        float base = super.getEngineVolume();
        float boost = 1.0f + afterburnerLevel.getValue() * 0.25f + reverserProgress.getValue() * 0.20f;
        return Math.min(1.5f, base * boost);
    }

    @Override
    protected float getBrakeFactor() {
        if (reverserActive) {
            return spec.reverserBrakeFactor();
        }
        return super.getBrakeFactor();
    }

    @Override
    public void tick() {
        super.tick();

        Vec3 vel = getDeltaMovement();
        double horizontalSpeed = Math.hypot(vel.x, vel.z);
        boolean grounded = onGround();
        double agl = grounded ? 0.0 : estimateAltitudeAboveGround();

        reverserActive = AirlinerSimulationMath.isThrustReverserActive(
                grounded,
                movementY,
                horizontalSpeed,
                spec.reverserMinSpeed()
        );

        float nextGear = AirlinerSimulationMath.stepGear(gearProgress.getValue(), grounded, agl, horizontalSpeed);
        gearProgress.update(nextGear);

        float nextDroop = AirlinerSimulationMath.stepDroopNose(
                droopNoseProgress.getValue(),
                spec.hasDroopNose(),
                grounded,
                horizontalSpeed,
                agl
        );
        droopNoseProgress.update(nextDroop);

        float nextReverser = AirlinerSimulationMath.stepReverser(reverserProgress.getValue(), reverserActive);
        reverserProgress.update(nextReverser);

        float nextAfterburner = AirlinerSimulationMath.stepAfterburner(
                afterburnerLevel.getValue(),
                spec.hasAfterburner(),
                getEnginePower(),
                reverserActive
        );
        afterburnerLevel.update(nextAfterburner);

        if (level().isClientSide()) {
            tickClientEffects(grounded, horizontalSpeed);
        } else {
            tickEntityRamming(vel);
        }

        wasOnGround = grounded;
    }

    private void tickEntityRamming(Vec3 vel) {
        if (!ramCooldowns.isEmpty() && tickCount % 20 == 0) {
            ramCooldowns.values().removeIf(untilTick -> untilTick <= tickCount);
        }

        double speed = vel.length();
        if (speed < AirlinerSimulationMath.RAM_MIN_SPEED) {
            return;
        }

        List<AABB> shapes = getShapes();
        if (shapes.isEmpty()) {
            return;
        }

        double minX = Double.POSITIVE_INFINITY, minY = Double.POSITIVE_INFINITY, minZ = Double.POSITIVE_INFINITY;
        double maxX = Double.NEGATIVE_INFINITY, maxY = Double.NEGATIVE_INFINITY, maxZ = Double.NEGATIVE_INFINITY;
        for (AABB box : shapes) {
            minX = Math.min(minX, box.minX);
            minY = Math.min(minY, box.minY);
            minZ = Math.min(minZ, box.minZ);
            maxX = Math.max(maxX, box.maxX);
            maxY = Math.max(maxY, box.maxY);
            maxZ = Math.max(maxZ, box.maxZ);
        }
        AABB enclosing = new AABB(minX, minY, minZ, maxX, maxY, maxZ).inflate(0.35, 0.25, 0.35);

        List<LivingEntity> candidates = level().getEntitiesOfClass(
                LivingEntity.class,
                enclosing,
                target -> target.isAlive()
                        && !target.isSpectator()
                        && !hasPassenger(target)
                        && !(target instanceof Player player && player.getAbilities().invulnerable)
        );
        if (candidates.isEmpty()) {
            return;
        }

        float damage = AirlinerSimulationMath.computeRamDamage(speed);
        for (LivingEntity target : candidates) {
            if (ramCooldowns.getOrDefault(target.getId(), 0) > tickCount) {
                continue;
            }
            AABB targetBox = target.getBoundingBox().inflate(0.25);
            boolean hit = false;
            for (AABB shape : shapes) {
                if (shape.intersects(targetBox)) {
                    hit = true;
                    break;
                }
            }
            if (!hit) {
                continue;
            }

            ramCooldowns.put(target.getId(), tickCount + 6);
            double[] launch = AirlinerSimulationMath.computeRamLaunchVelocity(
                    vel.x, vel.z, target.getX() - getX(), target.getZ() - getZ()
            );
            if (damage > 0.0f) {
                target.hurt(damageSources().flyIntoWall(), damage);
            }
            // Apply launch after hurt() so vanilla hurt knockback does not overwrite the ram impulse.
            target.setDeltaMovement(launch[0], launch[1], launch[2]);
            target.hurtMarked = true;
        }
    }

    private void tickClientEffects(boolean grounded, double horizontalSpeed) {
        // Touchdown tire smoke burst when main gear contacts runway at landing speed.
        if (!wasOnGround && grounded && horizontalSpeed > spec.touchdownSmokeSpeed()) {
            spawnTouchdownSmoke();
        }

        // Reverse thrust spray & acoustic roar while braking on the ground.
        if (reverserSoundCooldown > 0) {
            reverserSoundCooldown--;
        }
        if (reverserActive) {
            spawnReverserParticles();
            if (reverserSoundCooldown == 0) {
                level().playLocalSound(
                        getX(), getY() + 2.0, getZ(),
                        ModSounds.THRUST_REVERSER,
                        SoundSource.NEUTRAL,
                        0.75f,
                        0.95f + level().random.nextFloat() * 0.1f,
                        false
                );
                reverserSoundCooldown = 14;
            }
        }

        // Concorde high-throttle afterburner heat & spark plume.
        if (spec.hasAfterburner() && afterburnerLevel.getValue() > 0.15f && tickCount % 2 == 0) {
            spawnAfterburnerParticles();
        }
    }

    private void spawnTouchdownSmoke() {
        Vec3 vel = getDeltaMovement();
        for (double[] gearOffset : spec.mainGearOffsets()) {
            double[] worldDelta = AirlinerSimulationMath.localToWorldDelta(
                    gearOffset[0], gearOffset[1], gearOffset[2],
                    getYRot(), getXRot(), roll
            );
            double px = getX() + worldDelta[0];
            double py = getY() + worldDelta[1];
            double pz = getZ() + worldDelta[2];
            for (int i = 0; i < 6; i++) {
                double spreadX = (level().random.nextDouble() - 0.5) * 0.35;
                double spreadZ = (level().random.nextDouble() - 0.5) * 0.35;
                level().addParticle(
                        ParticleTypes.CLOUD,
                        px + spreadX, py + 0.1, pz + spreadZ,
                        vel.x * 0.15 + spreadX * 0.2,
                        0.08 + level().random.nextDouble() * 0.08,
                        vel.z * 0.15 + spreadZ * 0.2
                );
            }
        }
    }

    private void spawnReverserParticles() {
        double[] fwd = AirlinerSimulationMath.localToWorldDelta(0.0, 0.0, 1.0, getYRot(), getXRot(), roll);
        for (double[] engineOffset : spec.engineExhaustOffsets()) {
            double[] worldDelta = AirlinerSimulationMath.localToWorldDelta(
                    engineOffset[0], engineOffset[1], engineOffset[2],
                    getYRot(), getXRot(), roll
            );
            double sideSign = engineOffset[0] >= 0.0 ? 1.0 : -1.0;
            double[] side = AirlinerSimulationMath.localToWorldDelta(sideSign, 0.0, 0.0, getYRot(), getXRot(), roll);
            double px = getX() + worldDelta[0];
            double py = getY() + worldDelta[1];
            double pz = getZ() + worldDelta[2];
            level().addParticle(
                    ParticleTypes.CLOUD,
                    px, py, pz,
                    fwd[0] * 0.45 + side[0] * 0.18 + (level().random.nextDouble() - 0.5) * 0.08,
                    0.04,
                    fwd[2] * 0.45 + side[2] * 0.18 + (level().random.nextDouble() - 0.5) * 0.08
            );
        }
    }

    private void spawnAfterburnerParticles() {
        double[] aft = AirlinerSimulationMath.localToWorldDelta(0.0, 0.0, -1.0, getYRot(), getXRot(), roll);
        for (double[] engineOffset : spec.engineExhaustOffsets()) {
            double[] worldDelta = AirlinerSimulationMath.localToWorldDelta(
                    engineOffset[0], engineOffset[1], engineOffset[2] - 2.0,
                    getYRot(), getXRot(), roll
            );
            level().addParticle(
                    ParticleTypes.FLAME,
                    getX() + worldDelta[0], getY() + worldDelta[1], getZ() + worldDelta[2],
                    aft[0] * 0.35, aft[1] * 0.35, aft[2] * 0.35
            );
        }
    }

    private double estimateAltitudeAboveGround() {
        BlockPos.MutableBlockPos cursor = new BlockPos.MutableBlockPos();
        int bx = (int) Math.floor(getX());
        int bz = (int) Math.floor(getZ());
        int startY = (int) Math.floor(getY());
        for (int dy = 0; dy <= AGL_SCAN_MAX_BLOCKS; dy++) {
            cursor.set(bx, startY - dy, bz);
            if (!level().getBlockState(cursor).getCollisionShape(level(), cursor).isEmpty()) {
                return dy;
            }
        }
        return AGL_SCAN_MAX_BLOCKS + 1;
    }

    public float getSmoothGearProgress(float tickDelta) {
        return gearProgress.getSmooth(tickDelta);
    }

    public float getSmoothDroopNose(float tickDelta) {
        return droopNoseProgress.getSmooth(tickDelta);
    }

    public float getSmoothAfterburner(float tickDelta) {
        return afterburnerLevel.getSmooth(tickDelta);
    }

    public float getSmoothReverser(float tickDelta) {
        return reverserProgress.getSmooth(tickDelta);
    }
}
