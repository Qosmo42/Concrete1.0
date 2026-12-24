// supabase/functions/send-whatsapp/index.ts
// Supabase Edge Function — Outbound WhatsApp Message Dispatcher
// Called by the CRM Shared Inbox to send replies via Meta Graph API

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ACCESS_TOKEN  = Deno.env.get('WHATSAPP_ACCESS_TOKEN')  ?? '';
const PHONE_ID      = Deno.env.get('WHATSAPP_PHONE_ID')      ?? '';
const SUPABASE_URL  = Deno.env.get('SUPABASE_URL')           ?? '';
const SERVICE_KEY   = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

const META_API_URL = `https://graph.facebook.com/v20.0/${PHONE_ID}/messages`;

const corsHeaders = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  // ── Parse & validate request payload ──────────────────────
  let payload: {
    conversation_id: string;
    to_phone:        string;
    message:         string;
    message_type?:   'text' | 'template';
    template_name?:  string;
    template_lang?:  string;
  };

  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { conversation_id, to_phone, message, message_type = 'text', template_name, template_lang } = payload;

  if (!conversation_id || !to_phone || !message) {
    return new Response(JSON.stringify({ error: 'Missing required fields: conversation_id, to_phone, message.' }), {
      status: 422,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // ── Build Meta Graph API request body ─────────────────────
  let metaBody: any;

  if (message_type === 'template' && template_name) {
    metaBody = {
      messaging_product: 'whatsapp',
      to: to_phone,
      type: 'template',
      template: {
        name: template_name,
        language: { code: template_lang ?? 'en' },
      },
    };
  } else {
    metaBody = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: to_phone,
      type: 'text',
      text: { preview_url: false, body: message },
    };
  }

  // ── POST to Meta Graph API ─────────────────────────────────
  let metaMsgId: string | null = null;
  let sendSuccess = false;

  try {
    const metaRes = await fetch(META_API_URL, {
      method:  'POST',
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify(metaBody),
    });

    const metaData = await metaRes.json();

    if (!metaRes.ok) {
      console.error('[send-whatsapp] Meta API error:', metaData);
      return new Response(JSON.stringify({ error: 'Meta API error', details: metaData }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    metaMsgId   = metaData?.messages?.[0]?.id ?? null;
    sendSuccess = true;

    console.log('[send-whatsapp] Message sent successfully. Meta ID:', metaMsgId);
  } catch (err) {
    console.error('[send-whatsapp] Network error calling Meta API:', err);
    return new Response(JSON.stringify({ error: 'Failed to reach Meta API.' }), {
      status: 503,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // ── Log the outbound message in wa_messages ────────────────
  if (sendSuccess) {
    const { error: dbErr } = await supabase.from('wa_messages').insert({
      conversation_id,
      direction:       'outbound',
      content:         message,
      message_type:    message_type === 'template' ? 'template' : 'text',
      status:          'sent',
      meta_message_id: metaMsgId,
    });

    if (dbErr) {
      console.error('[send-whatsapp] DB insert error:', dbErr);
      // Still return success since Meta delivery succeeded
    }

    // Update conversation updated_at
    await supabase
      .from('wa_conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', conversation_id);
  }

  return new Response(JSON.stringify({ success: true, meta_message_id: metaMsgId }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
