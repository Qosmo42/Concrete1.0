package com.modernairliners.registry;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.entity.ModernAirlinerEntity;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;

import java.util.EnumMap;
import java.util.Map;

public final class ModEntities {
    private static final Map<AirlinerSpec, EntityType<ModernAirlinerEntity>> AIRLINERS = new EnumMap<>(AirlinerSpec.class);

    static {
        for (AirlinerSpec spec : AirlinerSpec.values()) {
            EntityType<ModernAirlinerEntity> type = Registry.register(
                    BuiltInRegistries.ENTITY_TYPE,
                    spec.resourceId(),
                    EntityType.Builder.<ModernAirlinerEntity>of(
                                    (entityType, level) -> new ModernAirlinerEntity(entityType, level, spec),
                                    MobCategory.MISC
                            )
                            .sized(spec.baseHitboxWidth(), spec.baseHitboxHeight())
                            .clientTrackingRange(24)
                            .updateInterval(2)
                            .fireImmune()
                            .build(spec.id())
            );
            AIRLINERS.put(spec, type);
        }
    }

    private ModEntities() {
    }

    public static EntityType<ModernAirlinerEntity> getEntityType(AirlinerSpec spec) {
        return AIRLINERS.get(spec);
    }

    public static void register() {
        // Triggers static initialization.
    }
}
