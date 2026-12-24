import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { connectorJson } from "./content-sources.server";
export function forwardingSecret(key: string) {
  return createHash("sha256").update(`mickeyradio-forwarding:${key}`).digest("base64url");
}
export function acceptsForwarding(actual: string, key: string) {
  const a = Buffer.from(actual);
  const b = Buffer.from(forwardingSecret(key));
  return a.length === b.length && timingSafeEqual(a, b);
}
export const telegramUpdate = z.object({
  update_id: z.number().int().nonnegative(),
  message: z
    .object({
      text: z.string().max(4096).optional(),
      chat: z.object({ id: z.number().int(), type: z.string() }),
      from: z.object({ id: z.number().int(), is_bot: z.boolean().optional() }).optional(),
    })
    .optional(),
});
export async function receiveForwardedUpdate(raw: unknown) {
  const update = telegramUpdate.parse(raw);
  const msg = update.message;
  if (!msg?.text || msg.chat.type !== "private" || msg.from?.is_bot || msg.from?.id !== msg.chat.id)
    return { ignored: true };
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const pairing = /^\/radio ([a-f0-9]{32})$/.exec(msg.text);
  if (pairing?.[1]) {
    const link = await db
      .from("telegram_links")
      .update({ chat_id: msg.chat.id, pairing_code: null, pairing_expires_at: null })
      .eq("pairing_code", pairing[1])
      .gt("pairing_expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();
    if (link.error) throw link.error;
    return { paired: !!link.data };
  }
  const link = await db
    .from("telegram_links")
    .select("user_id")
    .eq("chat_id", msg.chat.id)
    .maybeSingle();
  if (link.error) throw link.error;
  if (!link.data) return { ignored: true };
  const saved = await db
    .from("telegram_messages")
    .upsert(
      {
        update_id: update.update_id,
        user_id: link.data.user_id,
        chat_id: msg.chat.id,
        text: msg.text,
      },
      { onConflict: "update_id", ignoreDuplicates: true },
    );
  if (saved.error) throw saved.error;
  return { received: true };
}
export async function sendTelegram(chatId: number, text: string) {
  return connectorJson("telegram", "TELEGRAM_API_KEY", "sendMessage", { chat_id: chatId, text });
}
