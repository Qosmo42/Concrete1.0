import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { profilePreferencesInput } from "./profile";
export const saveProfile = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(profilePreferencesInput)
  .handler(async ({ data, context }) => {
    const { saveProfilePreferences } = await import("./profile.server");
    await saveProfilePreferences(context.supabase, context.userId, data);
    return { ok: true };
  });
