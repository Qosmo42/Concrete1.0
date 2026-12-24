import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";

export const buildStationProgram = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(z.object({ station: z.enum(["brain", "curiosity", "spanish", "people", "technology"]) }))
  .handler(async ({ data, context }) => {
    const { prepareStationProgram } = await import("./station-programs.server");
    try {
      return await prepareStationProgram(context.supabase, context.userId, data.station);
    } catch (error) {
      console.error("Station program failed", {
        station: data.station,
        code: error instanceof Error ? error.name : "unknown",
      });
      return {
        episodeId: null,
        reason: "Today's edition could not be prepared. Try again shortly.",
      };
    }
  });

export const preloadStations = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    const { preloadExistingStationAudio } = await import("./station-programs.server");
    try {
      return await preloadExistingStationAudio(context.supabase, context.userId);
    } catch {
      console.error("Station preload failed");
      return { filled: [] as string[] };
    }
  });
