import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";

export const buildDailyMix = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
    .handler(async ({ context }) => {
    const { prepareDailyMix } = await import("./daily-mix.server");
    return prepareDailyMix(context.supabase, context.userId);
  });