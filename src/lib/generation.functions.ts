import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { createEpisodeInput } from "./generation";
export const generateEpisode = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(createEpisodeInput)
  .handler(async ({ data, context }) => {
    const { createNarration } = await import("./generation.server");
    return createNarration(context.supabase, context.userId, data);
  });
