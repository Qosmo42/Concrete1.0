import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasRadioOwnerAccess } from "./radio-access";

export const requireRadioOwner = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    if (!await hasRadioOwnerAccess(context.supabase)) {
      throw new Error("MickeyRadio is restricted to its owner’s Google account.");
    }
    return next();
  });