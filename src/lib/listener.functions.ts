import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
export const createListenerLinkCode = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "private, no-store");
  const { mintListenerCode, listenerHash } = await import("./listener.server"); const code = mintListenerCode();
  const result = await context.supabase.rpc("listener_issue_code", { p_hash: listenerHash(code) });
  if (result.error) throw new Error("A connection code could not be created. Try again.");
  return { code };
});
export const listListenerDevices = createServerFn({ method: "GET" }).middleware([requireRadioOwner]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "private, no-store");
  const devices = await context.supabase.from("listener_devices").select("id,name,created_at,last_used_at").eq("user_id", context.userId).is("revoked_at", null).order("created_at", { ascending: false }).limit(100);
  if (devices.error) throw new Error("Linked devices could not be loaded.");
  return { devices: devices.data, captureKeySet: !!(process.env["MICKEYNOTES_CAPTURE_KEY"] || process.env["MICKEYNOTES_VOICE_NOTE_KEY"]) };
});
export const unlinkListenerDevice = createServerFn({ method: "POST" }).middleware([requireRadioOwner]).inputValidator(z.object({ id: z.string().uuid() })).handler(async ({ data, context }) => {
  const result = await context.supabase.from("listener_devices").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("user_id", context.userId);
  if (result.error) throw new Error("The device could not be unlinked."); return { ok: true };
});
