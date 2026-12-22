import { Resend } from "resend";

export interface SendReportEmailResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
}

export async function sendReportEmail(params: {
  to: string;
  reportUrl: string;
  monthlySavingsUsd: number;
  annualSavingsUsd: number;
  wantsMeterlineCall: boolean;
  wantsPriceAlerts: boolean;
}): Promise<SendReportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || "TokenPilot <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      sent: false,
      reason: "RESEND_NOT_CONFIGURED",
    };
  }

  const resend = new Resend(apiKey);
  const formattedMonthly = `$${Math.round(params.monthlySavingsUsd).toLocaleString("en-US")}`;
  const formattedAnnual = `$${Math.round(params.annualSavingsUsd).toLocaleString("en-US")}`;

  const subject =
    params.monthlySavingsUsd >= 50
      ? `Your TokenPilot LLM Cost Audit: Save ${formattedMonthly}/mo (${formattedAnnual}/yr)`
      : `Your TokenPilot LLM Cost Audit & Price-Drop Watchlist`;

  const meterlineNote = params.wantsMeterlineCall
    ? `<p style="margin:16px 0;padding:12px 16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;color:#065f46;"><strong>Meterline Call Requested:</strong> An infrastructure specialist will reach out regarding 20% committed-use capacity and automatic model routing.</p>`
    : "";

  const alertNote = params.wantsPriceAlerts
    ? `<p style="margin:12px 0;color:#475569;">You are subscribed to provider price-drop notifications for your stack.</p>`
    : "";

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <p style="font-size:13px;font-weight:600;color:#059669;letter-spacing:0.04em;text-transform:uppercase;margin:0 0 8px;">TokenPilot by Meterline</p>
      <h1 style="font-size:22px;margin:0 0 12px;">Your LLM Cost Optimization Report</h1>
      <p style="font-size:15px;line-height:1.6;color:#334155;">
        We analyzed your workloads deterministically against current published provider rates.
        Estimated self-serve savings: <strong>${formattedMonthly}/month</strong> (<strong>${formattedAnnual}/year</strong>).
      </p>
      ${meterlineNote}
      ${alertNote}
      <p style="margin:24px 0;">
        <a href="${params.reportUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;font-size:14px;">
          View &amp; Share Public Report
        </a>
      </p>
      <p style="font-size:12px;color:#64748b;line-height:1.5;">
        Privacy note: Your email and company name are never shown on the public report URL (${params.reportUrl}).
      </p>
    </div>
  `;

  try {
    const response = await resend.emails.send({
      from: fromEmail,
      to: params.to,
      subject,
      html,
    });

    if (response.error) {
      return {
        sent: false,
        reason: response.error.message,
      };
    }

    return {
      sent: true,
      messageId: response.data?.id,
    };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : "EMAIL_SEND_FAILED",
    };
  }
}

