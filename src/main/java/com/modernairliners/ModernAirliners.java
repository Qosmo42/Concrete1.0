package com.modernairliners;

import net.minecraft.resources.ResourceLocation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import net.fabricmc.api.ModInitializer;

import com.modernairliners.registry.ModEntities;
import com.modernairliners.registry.ModItemGroups;
import com.modernairliners.registry.ModItems;
import com.modernairliners.registry.ModSounds;

public final class ModernAirliners implements ModInitializer {
    public static final String MOD_ID = "modern_airliners";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    public static ResourceLocation id(String path) {
        return ResourceLocation.fromNamespaceAndPath(MOD_ID, path);
    }

    @Override
    public void onInitialize() {
        ModSounds.register();
        ModEntities.register();
        ModItems.register();
        ModItemGroups.register();
        LOGGER.info("Modern Airliners initialized with {} aircraft models.", AirlinerSpec.values().length);
    }
}
