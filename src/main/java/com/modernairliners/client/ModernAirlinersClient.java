package com.modernairliners.client;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.registry.ModEntities;
import com.modernairliners.registry.ModItems;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.rendering.v1.ColorProviderRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.EntityRendererRegistry;
import net.minecraft.world.item.component.DyedItemColor;

public final class ModernAirlinersClient implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        for (AirlinerSpec spec : AirlinerSpec.values()) {
            EntityRendererRegistry.register(
                    ModEntities.getEntityType(spec),
                    context -> new ModernAirlinerEntityRenderer(context, spec)
            );

            int defaultRgb = 0xFF000000 | spec.defaultLiveryColor();
            ColorProviderRegistry.ITEM.register(
                    (stack, tintIndex) -> tintIndex == 1
                            ? DyedItemColor.getOrDefault(stack, defaultRgb)
                            : 0xFFFFFFFF,
                    ModItems.getAircraftItem(spec)
            );
        }
    }
}
