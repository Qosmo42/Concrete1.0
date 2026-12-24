import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireRadioOwner } from "./radio-access-middleware";
export const getRadioPreparation = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./radio-preparation.server")).readPreparation(
      context.supabase,
      context.userId,
    );
  });
