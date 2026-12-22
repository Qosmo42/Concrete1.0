import type { TFunction } from "i18next";
import { z } from "zod";

const NAME_MAX = 100;
const MESSAGE_MAX = 2000;

/** Takes `t` so validation messages are in the visitor's language. */
export function createContactSchema(t: TFunction<"contact">) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t("errors.nameRequired"))
      .max(NAME_MAX, t("errors.tooLong", { max: NAME_MAX })),
    email: z.email(t("errors.emailInvalid")),
    message: z
      .string()
      .trim()
      .min(1, t("errors.messageRequired"))
      .max(MESSAGE_MAX, t("errors.tooLong", { max: MESSAGE_MAX })),
  });
}

export type ContactMessage = z.infer<ReturnType<typeof createContactSchema>>;
