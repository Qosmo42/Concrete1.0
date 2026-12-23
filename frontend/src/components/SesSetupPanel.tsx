import { useState } from "react";
import { api, useData } from "../api/client";
import Card, { Notice } from "./NeonCard";
import { Ses } from "../types";
export default function SesSetupPanel() {
  const { data: s, error, refresh } = useData<Ses>("ses/status"),
    [message, set] = useState(""),
    [busy, wait] = useState(false);
  async function action(test: boolean) {
    if (!s) return;
    wait(true);
    try {
      const x = await api(
        "ses/" + (test ? "test-email" : "verify-email"),
        "POST",
        test ? { recipient_email: s.user_email } : { email: s.user_email },
      );
      set((test ? "Test alert" : "Verification") + " · " + x.status);
      refresh();
      window.dispatchEvent(new Event("seschange"));
    } catch (e: any) {
      set(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <Card title="SES setup & authentication">
      <Notice text={error} />
      <button
        className="ghost"
        onClick={() => {
          refresh();
          window.dispatchEvent(new Event("seschange"));
        }}
      >
        Refresh status
      </button>
      {s && (
        <>
          <p className="yellow">
            {s.simulation ? "Local simulation · no email sent" : "Amazon SES"} ·{" "}
            {s.region} · {s.sandbox_mode ? "Sandbox" : "Production"} · Sending{" "}
            {s.sending_enabled ? "enabled" : "paused"}
          </p>
          {[
            [s.sender_email, s.sender_status],
            [s.user_email, s.user_email_status],
          ].map(([mail, status], i) => (
            <div key={i} className="listrow">
              {i ? "2 · Your email" : "1 · Sender"}
              <span>{mail}</span>
              <b className={status === "Success" ? "lime" : "yellow"}>
                {status === "Success" ? "Verified" : status}
              </b>
            </div>
          ))}
          <p>
            Signing in does not verify an email identity. Ask the owner to
            verify the sender. Request your verification link, follow it in your
            inbox and refresh. This project requires both addresses verified
            even after leaving the sandbox.
          </p>
          <div className="row">
            <button
              disabled={busy || s.user_email_status === "Success"}
              onClick={() => action(false)}
            >
              Send Verification Email
            </button>
            <button
              disabled={
                busy ||
                !s.sending_enabled ||
                s.user_email_status !== "Success" ||
                s.sender_status !== "Success"
              }
              onClick={() => action(true)}
            >
              Send Test Alert
            </button>
          </div>
        </>
      )}
      <p role="status">{message}</p>
      <details>
        <summary>Sandbox, production and DNS</summary>
        <p>
          In Mumbai, sandbox recipients must be verified. For wider sending the
          account owner can open the SES account dashboard, request production
          access and explain consent and bounce handling. Domain owners can
          publish SPF for authorized senders, DKIM for signed mail and DMARC for
          alignment and reporting.
        </p>
      </details>
    </Card>
  );
}
