"use server";

import { z } from "zod";
import { getT } from "@/i18n/server";
import { createContactSchema, type ContactMessage } from "./contact-schema";
import { sendContactMessage } from "./contact-service";

export type ContactFormState = {
  status: "idle" | "invalid" | "failed" | "sent";
  /** What the visitor typed, to fill the form again after an error. */
  values?: ContactMessage;
  errors?: Partial<Record<keyof ContactMessage, string[]>>;
};

export async function submitContactForm(
  _previousState: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const { t } = await getT("contact");
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? "").trim(),
    message: String(formData.get("message") ?? ""),
  };

  const result = createContactSchema(t).safeParse(values);
  if (!result.success) {
    return {
      status: "invalid",
      values,
      errors: z.flattenError(result.error).fieldErrors,
    };
  }

  try {
    await sendContactMessage(result.data);
  } catch (error) {
    console.error(error);
    return { status: "failed", values };
  }

  return { status: "sent" };
}
