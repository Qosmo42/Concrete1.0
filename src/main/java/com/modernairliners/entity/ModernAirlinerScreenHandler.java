package com.modernairliners.entity;

import com.modernairliners.AirlinerSpec;
import immersive_aircraft.screen.VehicleScreenHandler;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;

/**
 * Custom screen handler for large multi-engine airliners.
 * <p>
 * {@link VehicleScreenHandler#stillValid(Player)} hardcodes an 8-block distance check from the
 * entity origin, which immediately closes the E-key management GUI when piloting from the nose
 * cockpit or interacting near wings/tail. This handler keeps the GUI open for seated passengers
 * and extends ground interaction range to match the airliner's physical envelope.
 */
public class ModernAirlinerScreenHandler extends VehicleScreenHandler {
    private final ModernAirlinerEntity airliner;
    private final Container inventory;

    public ModernAirlinerScreenHandler(int syncId, Inventory playerInventory, ModernAirlinerEntity airliner) {
        super(syncId, playerInventory, airliner);
        this.airliner = airliner;
        this.inventory = airliner.getInventory();
    }

    public static boolean isWithinInteractionRange(boolean isPassenger, double distance, double cullingRadius) {
        return AirlinerSpec.isWithinInteractionRange(isPassenger, distance, cullingRadius);
    }

    @Override
    public boolean stillValid(Player player) {
        return airliner.getInventory() == this.inventory
                && this.inventory.stillValid(player)
                && airliner.isAlive()
                && isWithinInteractionRange(
                        airliner.hasPassenger(player),
                        airliner.distanceTo(player),
                        airliner.getSpec().cullingRadius()
                );
    }
}
