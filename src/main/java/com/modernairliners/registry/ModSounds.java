package com.modernairliners.registry;

import com.modernairliners.ModernAirliners;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.sounds.SoundEvent;

public final class ModSounds {
    public static final SoundEvent JET_START = registerSound("jet_start");
    public static final SoundEvent TURBOFAN_TWIN = registerSound("turbofan_twin");
    public static final SoundEvent TURBOFAN_QUAD = registerSound("turbofan_quad");
    public static final SoundEvent SUPERSONIC_JET = registerSound("supersonic_jet");
    public static final SoundEvent THRUST_REVERSER = registerSound("thrust_reverser");

    private ModSounds() {
    }

    private static SoundEvent registerSound(String path) {
        ResourceLocation id = ModernAirliners.id(path);
        return Registry.register(BuiltInRegistries.SOUND_EVENT, id, SoundEvent.createVariableRangeEvent(id));
    }

    public static void register() {
        // Triggers static initialization of all sound events.
    }
}
