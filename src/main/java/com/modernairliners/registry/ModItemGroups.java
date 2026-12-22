package com.modernairliners.registry;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.ModernAirliners;
import net.fabricmc.fabric.api.itemgroup.v1.FabricItemGroup;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.world.item.CreativeModeTab;
import net.minecraft.world.item.ItemStack;

public final class ModItemGroups {
    public static final ResourceKey<CreativeModeTab> MAIN_TAB_KEY = ResourceKey.create(
            Registries.CREATIVE_MODE_TAB,
            ModernAirliners.id("main")
    );

    public static final CreativeModeTab MAIN_TAB = FabricItemGroup.builder()
            .title(Component.translatable("itemGroup.modern_airliners.main"))
            .icon(() -> new ItemStack(ModItems.getAircraftItem(AirlinerSpec.COMAC_C919)))
            .displayItems((parameters, output) -> {
                output.accept(ModItems.TURBOFAN_ENGINE);
                output.accept(ModItems.COMPOSITE_AIRFRAME);
                output.accept(ModItems.AVIONICS_SUITE);
                for (AirlinerSpec spec : AirlinerSpec.values()) {
                    output.accept(ModItems.getAircraftItem(spec));
                }
            })
            .build();

    private ModItemGroups() {
    }

    public static void register() {
        Registry.register(BuiltInRegistries.CREATIVE_MODE_TAB, MAIN_TAB_KEY, MAIN_TAB);
    }
}
