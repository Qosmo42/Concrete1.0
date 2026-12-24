import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
export const pairTelegram = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    const { requireSourceOwner } = await import("./content-sources.server");
    await requireSourceOwner(context.supabase, context.userId);
    const { randomBytes } = await import("node:crypto");
    const code = randomBytes(16).toString("hex");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const saved = await supabaseAdmin
      .from("telegram_links")
      .upsert({
        user_id: context.userId,
        pairing_code: code,
        pairing_expires_at: new Date(Date.now() + 600000).toISOString(),
      });
    if (saved.error) throw saved.error;
    return { command: `/radio ${code}` };
  });
export const telegramInbox = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    const link = await context.supabase
      .from("telegram_links")
      .select("chat_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    const messages = await context.supabase
      .from("telegram_messages")
      .select("update_id,text,created_at")
      .order("created_at", { ascending: false })
      .limit(10);
    if (link.error || messages.error) throw new Error("Telegram inbox could not be loaded.");
    return { paired: !!link.data?.chat_id, messages: messages.data ?? [] };
  });
export const sendRadioTelegram = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator(z.object({ text: z.string().trim().min(1).max(4096) }))
  .handler(async ({ data, context }) => {
    const { requireSourceOwner } = await import("./content-sources.server");
    await requireSourceOwner(context.supabase, context.userId);
    const link = await context.supabase
      .from("telegram_links")
      .select("chat_id")
      .eq("user_id", context.userId)
      .single();
    if (link.error || !link.data.chat_id) throw new Error("Pair your private Telegram chat first.");
    const { sendTelegram } = await import("./telegram.server");
    await sendTelegram(link.data.chat_id, data.text);
    return { message: "Message sent to your paired Telegram chat." };
  });
