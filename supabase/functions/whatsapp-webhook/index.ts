// supabase/functions/whatsapp-webhook/index.ts
// Supabase Edge Function — Meta WhatsApp Cloud API Webhook Handler
// Handles: GET (verification challenge) + POST (inbound message events)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const VERIFY_TOKEN = Deno.env.get('WHATSAPP_VERIFY_TOKEN') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

serve(async (req: Request) => {
  const url = new URL(req.url);

  // ─────────────────────────────────────────────────────────
  // GET — Meta Webhook Verification Handshake
  // ─────────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const mode      = url.searchParams.get('hub.mode');
    const token     = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');

    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
      console.log('[whatsapp-webhook] Webhook verified successfully.');
      return new Response(challenge, { status: 200 });
    }

    return new Response('Verification failed: token mismatch.', { status: 403 });
  }

  // ─────────────────────────────────────────────────────────
  // POST — Inbound Message / Status Update Events
  // ─────────────────────────────────────────────────────────
  if (req.method === 'POST') {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response('Bad JSON', { status: 400 });
    }

    const entry   = body?.entry?.[0];
    const changes = entry?.changes?.[0];
    const value   = changes?.value;

    if (!value) {
      // Silently ACK non-message events (read receipts, etc.)
      return new Response('ok', { status: 200 });
    }

    // ── Handle status update events (delivered / read) ────
    if (value.statuses) {
      for (const status of value.statuses) {
        await supabase
          .from('wa_messages')
          .update({ status: status.status })
          .eq('meta_message_id', status.id);
      }
      return new Response('ok', { status: 200 });
    }

    // ── Handle inbound messages ───────────────────────────
    const messages: any[] = value.messages ?? [];
    const contacts: any[] = value.contacts ?? [];

    for (const msg of messages) {
      const senderPhone = msg.from; // e.g. "971501234567"
      const metaMsgId   = msg.id;
      const messageType = msg.type as string; // 'text' | 'image' | 'document' | 'audio' | ...

      let content  = '';
      let mediaUrl = '';

      if (messageType === 'text') {
        content = msg.text?.body ?? '';
      } else if (['image', 'document', 'audio', 'video'].includes(messageType)) {
        content  = `[${messageType.toUpperCase()}]`;
        mediaUrl = msg[messageType]?.id ?? ''; // Media ID — fetch separately if needed
      } else {
        content = `[${messageType}]`;
      }

      // ── 1. Find or create wa_conversation for this phone ─
      let conversationId: string | null = null;

      const { data: existingConv } = await supabase
        .from('wa_conversations')
        .select('id')
        .eq('phone', senderPhone)
        .maybeSingle();

      if (existingConv) {
        conversationId = existingConv.id;
      } else {
        // Try to match a patient/enquiry profile by phone
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('whatsapp_phone', senderPhone)
          .maybeSingle();

        const { data: enquiry } = await supabase
          .from('patient_enquiries')
          .select('id')
          .eq('whatsapp_phone', senderPhone)
          .maybeSingle();

        const { data: newConv, error: convErr } = await supabase
          .from('wa_conversations')
          .insert({
            phone:      senderPhone,
            patient_id: profile?.id ?? null,
            enquiry_id: enquiry?.id ?? null,
            status:     'open',
          })
          .select('id')
          .single();

        if (convErr) {
          console.error('[whatsapp-webhook] Failed to create conversation:', convErr);
          continue;
        }
        conversationId = newConv.id;
      }

      // ── 2. Deduplication check — skip already-logged messages ─
      const { data: duplicate } = await supabase
        .from('wa_messages')
        .select('id')
        .eq('meta_message_id', metaMsgId)
        .maybeSingle();

      if (duplicate) continue;

      // ── 3. Insert the inbound message ─────────────────────
      const { error: msgErr } = await supabase.from('wa_messages').insert({
        conversation_id: conversationId,
        direction:       'inbound',
        content,
        message_type:    messageType === 'text' ? 'text' : messageType as any,
        media_url:       mediaUrl || null,
        status:          'delivered',
        meta_message_id: metaMsgId,
      });

      if (msgErr) {
        console.error('[whatsapp-webhook] Failed to insert message:', msgErr);
        continue;
      }

      // ── 4. Bump unread_count on the conversation ──────────
      await supabase.rpc('increment_unread', { conv_id: conversationId });

      // ── 5. Update conversation updated_at timestamp ───────
      await supabase
        .from('wa_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId);
    }

    return new Response('ok', { status: 200 });
  }

  return new Response('Method Not Allowed', { status: 405 });
});
