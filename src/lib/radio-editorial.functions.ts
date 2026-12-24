import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import {
  feedbackDimension,
  feedbackInput,
  preparationInput,
  remakeInput,
} from "./radio-editorial";
export const saveContentFeedback = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(feedbackInput)
  .handler(async ({ data, context }) => {
    const { saveEpisodeFeedback } = await import("./radio-editorial.server");
    const saved = await saveEpisodeFeedback(
      context.supabase,
      context.userId,
      data.episodeId,
      feedbackDimension(data.value),
      data.value,
    );
    if (!saved) throw new Error("This recording cannot receive feedback.");
    return { ok: true };
  });
export const savePreparationPreferences = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(preparationInput)
  .handler(async ({ data, context }) => {
    const result = await context.supabase
      .from("radio_preparation_preferences")
      .upsert({
        user_id: context.userId,
        minutes: [...new Set(data.minutes)].sort((a, b) => a - b),
        updated_at: new Date().toISOString(),
      });
    if (result.error) throw new Error("Preparation choices could not be saved.");
    return { ok: true };
  });
export const remakeStationEdition = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(remakeInput)
  .handler(async ({ data, context }) => {
    const { remakeStationEpisode } = await import("./station-programs.server");
    const remade = await remakeStationEpisode(
      context.supabase,
      context.userId,
      data.episodeId,
      data.requestId,
    );
    if (!remade)
      throw new Error(
        "Only generated station editions can be rewritten. Chapter Walk keeps its original recordings.",
      );
    return remade.result;
  });
