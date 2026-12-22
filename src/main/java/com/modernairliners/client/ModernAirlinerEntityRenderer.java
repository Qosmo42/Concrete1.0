package com.modernairliners.client;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.entity.AirlinerSimulationMath;
import com.modernairliners.entity.ModernAirlinerEntity;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import immersive_aircraft.client.render.entity.renderer.AircraftEntityRenderer;
import immersive_aircraft.client.render.entity.renderer.utils.BBModelRenderer;
import immersive_aircraft.client.render.entity.renderer.utils.ModelPartRenderHandler;
import immersive_aircraft.entity.AircraftEntity;
import immersive_aircraft.resources.bbmodel.BBBone;
import immersive_aircraft.resources.bbmodel.BBFaceContainer;
import immersive_aircraft.resources.bbmodel.BBObject;
import immersive_aircraft.util.Utils;
import net.minecraft.client.renderer.LightTexture;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.resources.ResourceLocation;
import org.joml.Quaternionf;

public class ModernAirlinerEntityRenderer extends AircraftEntityRenderer<ModernAirlinerEntity> {
    private static final BBModelRenderer.VertexConsumerProvider TRANSLUCENT_PROVIDER =
            (buffers, faceContainer, face) -> buffers.getBuffer(RenderType.entityTranslucent(face.texture.location));

    private final AirlinerSpec spec;
    private final ModelPartRenderHandler<ModernAirlinerEntity> model;

    public ModernAirlinerEntityRenderer(EntityRendererProvider.Context context, AirlinerSpec spec) {
        super(context);
        this.spec = spec;
        this.shadowRadius = Math.min(8.0f, (float) (spec.wingspanMeters() * 0.14));

        ModelPartRenderHandler<ModernAirlinerEntity> handler = new ModelPartRenderHandler<ModernAirlinerEntity>()
                // Translucent cockpit & cabin glazing (supports both direct meshes and grouped bones)
                .add("glass", (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) ->
                        renderTranslucent(obj, buffers, poseStack, light))

                // Fullbright cockpit avionics displays & instrument glow
                .add("cockpit_glow", (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) ->
                        BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, LightTexture.FULL_BRIGHT, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f))

                // Retractable landing gear (folds cleanly into wheel wells and hides once retracted)
                .add("gear_nose",
                        (entity, yaw, tickDelta, poseStack) -> {
                            float retract = 1.0f - entity.getSmoothGearProgress(tickDelta);
                            poseStack.mulPose(Axis.XP.rotationDegrees(-85.0f * retract));
                        },
                        (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) -> {
                            if (entity.getSmoothGearProgress(tickDelta) > 0.02f) {
                                BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, light, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f);
                            }
                        })
                .add("gear_left",
                        (entity, yaw, tickDelta, poseStack) -> {
                            float retract = 1.0f - entity.getSmoothGearProgress(tickDelta);
                            poseStack.mulPose(Axis.ZP.rotationDegrees(82.0f * retract));
                        },
                        (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) -> {
                            if (entity.getSmoothGearProgress(tickDelta) > 0.02f) {
                                BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, light, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f);
                            }
                        })
                .add("gear_right",
                        (entity, yaw, tickDelta, poseStack) -> {
                            float retract = 1.0f - entity.getSmoothGearProgress(tickDelta);
                            poseStack.mulPose(Axis.ZP.rotationDegrees(-82.0f * retract));
                        },
                        (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) -> {
                            if (entity.getSmoothGearProgress(tickDelta) > 0.02f) {
                                BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, light, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f);
                            }
                        })

                // Control surfaces: rotate strictly around each surface's swept & dihedral 3D hinge axis
                .add("rudder", (entity, yaw, tickDelta, poseStack) ->
                        rotateAroundAxis(poseStack, spec.rudderHingeAxis(), -entity.pressingInterpolatedX.getSmooth(tickDelta) * 22.0f))
                .add("elevator_left", (entity, yaw, tickDelta, poseStack) ->
                        rotateAroundAxis(poseStack, spec.elevatorLeftHingeAxis(), -entity.pressingInterpolatedZ.getSmooth(tickDelta) * 18.0f))
                .add("elevator_right", (entity, yaw, tickDelta, poseStack) ->
                        rotateAroundAxis(poseStack, spec.elevatorRightHingeAxis(), -entity.pressingInterpolatedZ.getSmooth(tickDelta) * 18.0f))
                .add("aileron_left", (entity, yaw, tickDelta, poseStack) ->
                        rotateAroundAxis(poseStack, spec.aileronLeftHingeAxis(), entity.pressingInterpolatedX.getSmooth(tickDelta) * 16.0f))
                .add("aileron_right", (entity, yaw, tickDelta, poseStack) ->
                        rotateAroundAxis(poseStack, spec.aileronRightHingeAxis(), -entity.pressingInterpolatedX.getSmooth(tickDelta) * 16.0f))

                // Emissive aviation navigation lights (port red, starboard green, aft white)
                .add("nav_lights", (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) ->
                        BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, LightTexture.FULL_BRIGHT, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f))

                // Emissive rhythmic double-flash strobe lights & anti-collision beacons
                .add("strobe_lights", (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) -> {
                    double timeSeconds = (entity.level().getGameTime() + tickDelta) / 20.0;
                    if (AirlinerSimulationMath.isStrobeLit(timeSeconds)) {
                        BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, LightTexture.FULL_BRIGHT, tickDelta, entity, partHandler, 1f, 1f, 1f, 1f);
                    }
                });

        // Spinning turbofan fan blades (up to 4 engines)
        for (int i = 0; i < 4; i++) {
            final float spinDirection = (i % 2 == 0) ? 1.0f : -1.0f;
            handler.add("fan_" + i, (entity, yaw, tickDelta, poseStack) -> {
                float angle = entity.engineRotation.getSmooth(tickDelta) * 28.0f * spinDirection;
                poseStack.mulPose(Axis.ZP.rotationDegrees(angle));
            });
        }

        // Concorde exclusive animated droop nose (pitches down up to 12.5 deg on ground/approach)
        if (spec.hasDroopNose()) {
            handler.add("droop_nose", (entity, yaw, tickDelta, poseStack) -> {
                float droop = entity.getSmoothDroopNose(tickDelta);
                poseStack.mulPose(Axis.XP.rotationDegrees(12.5f * droop));
            });
        }

        // Concorde exclusive fullbright flickering afterburner cones at high throttle
        if (spec.hasAfterburner()) {
            handler.add("afterburner",
                    (entity, yaw, tickDelta, poseStack) -> {
                        float level = entity.getSmoothAfterburner(tickDelta);
                        double t = (entity.level().getGameTime() + tickDelta) * 0.45;
                        float flicker = 1.0f + 0.08f * (float) Math.sin(t * 9.0);
                        poseStack.scale(1.0f, 1.0f, Math.max(0.1f, (0.6f + 0.55f * level) * flicker));
                    },
                    (bbModel, obj, buffers, entity, poseStack, light, tickDelta, partHandler) -> {
                        if (entity.getSmoothAfterburner(tickDelta) > 0.02f) {
                            BBModelRenderer.renderObjectInner(bbModel, obj, poseStack, buffers, LightTexture.FULL_BRIGHT, tickDelta, entity, partHandler, 1f, 1f, 1f, 0.92f);
                        }
                    });
        }

        this.model = handler;
    }

    @Override
    protected ResourceLocation getModelId() {
        return spec.resourceId();
    }

    @Override
    protected double getCullingBoundingBoxInflation() {
        return spec.cullingRadius();
    }

    @Override
    protected ModelPartRenderHandler<ModernAirlinerEntity> getModel(AircraftEntity entity) {
        return this.model;
    }

    private static void rotateAroundAxis(PoseStack poseStack, float[] axis, float degrees) {
        poseStack.mulPose(new Quaternionf().fromAxisAngleDeg(axis[0], axis[1], axis[2], degrees));
    }

    private static void renderTranslucent(BBObject obj, MultiBufferSource buffers, PoseStack poseStack, int light) {
        if (obj instanceof BBFaceContainer faceContainer) {
            BBModelRenderer.renderFaces(faceContainer, poseStack, buffers, light, 1f, 1f, 1f, 1f, TRANSLUCENT_PROVIDER);
        } else if (obj instanceof BBBone bone && bone.visibility) {
            for (BBObject child : bone.children) {
                poseStack.pushPose();
                poseStack.translate(child.origin.x(), child.origin.y(), child.origin.z());
                poseStack.mulPose(Utils.fromXYZ(child.rotation));
                if (child instanceof BBBone) {
                    poseStack.translate(-child.origin.x(), -child.origin.y(), -child.origin.z());
                }
                renderTranslucent(child, buffers, poseStack, light);
                poseStack.popPose();
            }
        }
    }
}
