import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { deliverVoiceNote } from "./mickeynotes-capture.server";
import { deliveryBackoff } from "./listener";
import { voiceDeliveryMessage } from "./voice-notes";
const claimed = z.object({ id: z.string().uuid(), transcript: z.string(), created_at: z.string(), captured_at: z.string(), delivery_attempts: z.number(), delivery_started_at: z.string(), delivery_lease_id: z.string().uuid() });
export async function deliverStoredVoiceNote(db: SupabaseClient<Database>, userId: string, id: string, manual = false) {
  const claim = await db.rpc("voice_note_delivery_claim", { p_id: id, p_user: userId, p_manual: manual });
  if (claim.error) throw new Error("Your note is kept, but delivery is temporarily unavailable.");
  if (claim.data) {
    const note = claimed.parse(claim.data); const result = await deliverVoiceNote(note);
    const now = Date.now(), expired = now - Date.parse(note.delivery_started_at) >= 86400000;
    const status = result.delivery === "pending" && expired ? "failed" : result.delivery;
    const updated = await db.from("voice_note_drafts").update({ delivery_status: status, last_delivery_error: expired && result.delivery === "pending" ? "retry_window_expired" : result.errorCode, delivered_at: result.delivered ? new Date(now).toISOString() : null, mickeynotes_note_id: result.noteId, next_delivery_at: new Date(now + deliveryBackoff(note.delivery_attempts) * 1000).toISOString(), delivery_lease_id: null, delivery_lease_until: null }).eq("id", id).eq("user_id", userId).eq("delivery_lease_id", note.delivery_lease_id);
    if (updated.error) throw new Error("Delivery could not be recorded. Retry this same capture safely.");
  }
  const stored = await db.from("voice_note_drafts").select("transcript,delivery_status,last_delivery_error").eq("id", id).eq("user_id", userId).single();
  if (stored.error || !stored.data) throw new Error("Your captured note is unavailable.");
  const delivery = z.enum(["sent", "pending", "failed"]).parse(stored.data.delivery_status);
  const message = voiceDeliveryMessage(delivery, stored.data.last_delivery_error);
  return { transcript: stored.data.transcript, delivery, delivered: delivery === "sent", message };
}
export async function retryPendingVoiceNotes() {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const notes = await db.from("voice_note_drafts").select("id,user_id").eq("delivery_status", "pending").lte("next_delivery_at", new Date().toISOString()).order("next_delivery_at").limit(10);
  if (notes.error) throw new Error("Retry batch unavailable.");
  let processed = 0;
  for (const note of notes.data) {
    const owner = await db.from("user_roles").select("user_id").eq("user_id", note.user_id).eq("role", "source_owner").maybeSingle();
    if (owner.error) throw new Error("Owner verification unavailable.");
    if (!owner.data) continue;
    try { await deliverStoredVoiceNote(db, note.user_id, note.id); processed++; } catch { console.error("Voice delivery retry failed", { code: "delivery_unavailable" }); }
  }
  return { ok: true, processed };
}
