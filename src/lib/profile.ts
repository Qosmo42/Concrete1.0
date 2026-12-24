// Client-safe rules for "Your profile" in Settings, shared by the web and the phone.
import { z } from "zod";
import { spanishLevels } from "./station-programs";
export const profileLimits = { displayName: 120, interests: 4000 } as const;
const spanishLevelIds = spanishLevels.map(l => l.id) as [(typeof spanishLevels)[number]["id"], ...(typeof spanishLevels)[number]["id"][]];
export const profilePreferencesInput = z.object({
  display_name: z.string().max(profileLimits.displayName),
  interests: z.string().max(profileLimits.interests),
  spanish_level: z.enum(spanishLevelIds),
}).strict();
export const profilePreferencesPatch = profilePreferencesInput.partial().refine(v => Object.keys(v).length > 0);
export type ProfilePreferencesPatch = z.infer<typeof profilePreferencesPatch>;
export const spanishLevelChoices = () => spanishLevels.map(l => ({ value: l.id, label: l.label }));
