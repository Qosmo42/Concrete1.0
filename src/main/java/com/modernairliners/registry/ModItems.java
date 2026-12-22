package com.modernairliners.registry;

import com.modernairliners.AirlinerSpec;
import com.modernairliners.ModernAirliners;
import com.modernairliners.entity.ModernAirlinerEntity;
import immersive_aircraft.item.DyeableAircraftItem;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.Item;

import java.util.EnumMap;
import java.util.Map;

public final class ModItems {
    public static final Item TURBOFAN_ENGINE = registerSimpleItem("turbofan_engine");
    public static final Item COMPOSITE_AIRFRAME = registerSimpleItem("composite_airframe");
    public static final Item AVIONICS_SUITE = registerSimpleItem("avionics_suite");

    private static final Map<AirlinerSpec, Item> AIRCRAFT_ITEMS = new EnumMap<>(AirlinerSpec.class);

    static {
        for (AirlinerSpec spec : AirlinerSpec.values()) {
            Item aircraftItem = Registry.register(
                    BuiltInRegistries.ITEM,
                    spec.resourceId(),
                    new DyeableAircraftItem(
                            new Item.Properties().stacksTo(1),
                            world -> new ModernAirlinerEntity(ModEntities.getEntityType(spec), world, spec)
                    )
            );
            AIRCRAFT_ITEMS.put(spec, aircraftItem);
        }
    }

    private ModItems() {
    }

    private static Item registerSimpleItem(String path) {
        return Registry.register(BuiltInRegistries.ITEM, ModernAirliners.id(path), new Item(new Item.Properties()));
    }

    public static Item getAircraftItem(AirlinerSpec spec) {
        return AIRCRAFT_ITEMS.get(spec);
    }

    public static void register() {
        // Triggers static initialization.
    }
}
