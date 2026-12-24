import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const OPENROUTER_KEY = Deno.env.get('OPENROUTER_API_KEY') || Deno.env.get('VITE_OPENROUTER_API_KEY');
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const text = body.text;
    const targetLanguage = body.targetLanguage || 'English';

    if (!text) {
      return new Response(JSON.stringify({ success: false, error: 'Missing text' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!OPENROUTER_KEY) {
      return new Response(JSON.stringify({ success: false, error: 'OPENROUTER_API_KEY not configured in function secrets' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENROUTER_KEY}`,
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          {
            role: 'user',
            content: `Translate the following medical content into ${targetLanguage}.\nPreserve placeholders like {{recipient_name}}, {{doctor_name}}, {{patient_name}}, {{opinion_text}}, {{case_id}} and keep formatting.\n\nContent:\n"${text}"`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return new Response(JSON.stringify({ success: false, error: 'OpenRouter error: ' + errText }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const json = await response.json();
    const translatedText = json.choices?.[0]?.message?.content || json.choices?.[0]?.text || null;

    return new Response(JSON.stringify({ success: true, translatedText }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error('translate-openrouter error:', err);
    return new Response(JSON.stringify({ success: false, error: String(err) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
