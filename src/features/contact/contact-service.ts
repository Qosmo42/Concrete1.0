import "server-only";
import type { ContactMessage } from "./contact-schema";

/**
 * TODO: deliver the message with your email provider, CRM or database.
 *
 * Until then it only logs in development and fails in production, so a
 * deployed form never tells visitors that a lost message was sent.
 */
export async function sendContactMessage(message: ContactMessage) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("sendContactMessage is not implemented");
  }
  console.info("Contact message (not delivered):", message);
}
