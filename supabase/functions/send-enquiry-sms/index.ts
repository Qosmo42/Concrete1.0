// ============================================================
// Supabase Edge Function: send-enquiry-sms
// ============================================================
// Triggered in TWO ways:
//  1. Direct call from createPatientEnquiry() in services/supabase.ts
//  2. Supabase Database Webhook → INSERT on patient_enquiries
//
// Sends an SMS + WhatsApp confirmation to the patient with a
// full summary of everything they entered in the enquiry form.
// ============================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const TWILIO_ACCOUNT_SID  = Deno.env.get("TWILIO_ACCOUNT_SID")  ?? "";
const TWILIO_AUTH_TOKEN   = Deno.env.get("TWILIO_AUTH_TOKEN")    ?? "";
const TWILIO_PHONE_NUMBER = Deno.env.get("TWILIO_PHONE_NUMBER")  ?? ""; // SMS sender e.g. +14155552671
const TWILIO_WA_NUMBER    = Deno.env.get("TWILIO_WHATSAPP_NUMBER") ?? ""; // WhatsApp sender e.g. +14155238886

const corsHeaders = {
  "Access-Control-Allow-Origin" : "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ─── Type: the exact fields sent by waruwenjo.com enquiry form ───────────────
interface PatientEnquiry {
  id?                 : string;
  full_name           : string;
  email               : string;
  phone               : string;
  country?            : string;
  treatment_interest? : string;   // slug e.g. "cardiac_surgery"
  preferred_date?     : string;   // ISO date e.g. "2026-05-28"
  message?            : string;
  urgency?            : string;
  source?             : string;
  status?             : string;
}

// ─── Supabase Webhook envelope ────────────────────────────────────────────────
interface WebhookPayload {
  type    : "INSERT" | "UPDATE" | "DELETE";
  table   : string;
  schema  : string;
  record  : PatientEnquiry;
  old_record: PatientEnquiry | null;
}

// ─── Map treatment slug → human label ────────────────────────────────────────
const TREATMENT_LABELS: Record<string, string> = {
  cardiac_surgery      : "Cardiac Surgery",
  orthopedic_surgery   : "Orthopedic Surgery",
  cancer_treatment     : "Cancer Treatment",
  fertility_treatment  : "Fertility Treatment",
  neurology            : "Neurology",
  cosmetic_surgery     : "Cosmetic Surgery",
  kidney_transplant    : "Kidney Transplant",
  liver_transplant     : "Liver Transplant",
  spine_surgery        : "Spine Surgery",
  dental_treatment     : "Dental Treatment",
  eye_surgery          : "Eye Surgery",
  bariatric_surgery    : "Bariatric Surgery",
  general_consultation : "General Consultation",
};

function treatmentLabel(slug?: string): string {
  if (!slug) return "General Consultation";
  return TREATMENT_LABELS[slug] ?? slug.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

// ─── Format the SMS message body ─────────────────────────────────────────────
function buildSmsBody(e: PatientEnquiry): string {
  const refId = e.id ? e.id.slice(0, 8).toUpperCase() : "PENDING";

  const dateLabel = e.preferred_date
    ? new Date(e.preferred_date).toLocaleDateString("en-IN", {
        day: "2-digit", month: "long", year: "numeric",
      })
    : "Flexible";

  const treatment = treatmentLabel(e.treatment_interest);
  const notes     = e.message ? `\n• Notes    : ${e.message.slice(0, 100)}${e.message.length > 100 ? "…" : ""}` : "";

  return `🏥 WaruWenJo Medical Tourism

Hi ${e.full_name}! ✅ Enquiry received.

📋 SUMMARY
──────────────────
• Ref ID    : ${refId}
• Treatment : ${treatment}
• Country   : ${e.country ?? "Not specified"}
• Date Pref : ${dateLabel}
• Priority  : ${e.urgency ?? "Standard"}${notes}

📞 We will call you within 24 hours.

🌐 waruwenjo.com
📧 contact@waruwenjo.com
Thank you! 🙏`.trim();
}

// ─── Twilio sender helper ─────────────────────────────────────────────────────
async function twilioSend(
  to: string,
  body: string,
  from: string,
): Promise<{ success: boolean; sid?: string; error?: string }> {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
    return { success: false, error: "Twilio credentials not configured in Supabase secrets" };
  }

  const url    = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
  const creds  = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
  const params = new URLSearchParams({ To: to, From: from, Body: body });

  try {
    const res  = await fetch(url, {
      method : "POST",
      headers: { "Authorization": `Basic ${creds}`, "Content-Type": "application/x-www-form-urlencoded" },
      body   : params.toString(),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error("Twilio error:", data);
      return { success: false, error: data.message ?? "Twilio error" };
    }
    return { success: true, sid: data.sid };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

// ─── Normalise phone number ───────────────────────────────────────────────────
function normalisePhone(raw: string): string {
  let phone = raw.trim().replace(/\s+/g, "");
  if (!phone.startsWith("+")) {
    phone = `+91${phone.replace(/^0+/, "")}`; // Default country: India
  }
  return phone;
}

// ─── Main handler ─────────────────────────────────────────────────────────────
serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();

    // Support both direct calls and Supabase Webhook envelope
    let enquiry: PatientEnquiry;
    if (body?.type === "INSERT" && body?.record) {
      // ← Database Webhook trigger
      const webhook = body as WebhookPayload;
      if (webhook.table !== "patient_enquiries") {
        return new Response(JSON.stringify({ skipped: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      enquiry = webhook.record;
    } else {
      // ← Direct invocation from createPatientEnquiry()
      enquiry = body as PatientEnquiry;
    }

    if (!enquiry?.phone) {
      return new Response(
        JSON.stringify({ success: false, error: "No phone number in payload" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const phone   = normalisePhone(enquiry.phone);
    const message = buildSmsBody(enquiry);
    const results: Record<string, unknown> = {};

    // 1️⃣ SMS
    if (TWILIO_PHONE_NUMBER) {
      results.sms = await twilioSend(phone, message, TWILIO_PHONE_NUMBER);
      console.log("[SMS]", results.sms);
    } else {
      results.sms = { skipped: true, reason: "TWILIO_PHONE_NUMBER secret not set" };
    }

    // 2️⃣ WhatsApp
    if (TWILIO_WA_NUMBER) {
      const waTo   = phone.startsWith("whatsapp:") ? phone : `whatsapp:${phone}`;
      const waFrom = TWILIO_WA_NUMBER.startsWith("whatsapp:") ? TWILIO_WA_NUMBER : `whatsapp:${TWILIO_WA_NUMBER}`;
      results.whatsapp = await twilioSend(waTo, message, waFrom);
      console.log("[WhatsApp]", results.whatsapp);
    } else {
      results.whatsapp = { skipped: true, reason: "TWILIO_WHATSAPP_NUMBER secret not set" };
    }

    const ok = (results.sms as any)?.success || (results.whatsapp as any)?.success;

    return new Response(
      JSON.stringify({ success: ok, phone, results }),
      { status: ok ? 200 : 207, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err) {
    console.error("Edge function fatal error:", err);
    return new Response(
      JSON.stringify({ success: false, error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
