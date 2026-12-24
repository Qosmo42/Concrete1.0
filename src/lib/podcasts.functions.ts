import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { z } from "zod";
export const importPlanetMoney = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(z.object({ readerResponse: z.string().max(3000000).optional() }).optional())
  .handler(async ({ context, data }) => {
    const { importPodcast } = await import("./podcasts.server");
    return importPodcast(context.supabase, context.userId, data?.readerResponse);
  });
