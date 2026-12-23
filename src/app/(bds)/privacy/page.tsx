import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { TextLink } from "@/components/ui";
import { EMAIL } from "@/lib/links";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <LegalPage
      kicker="Website privacy"
      title={["Privacy", "information."]}
      lead="How this portfolio website handles business enquiries, demo activity and Early Access testing interest."
      overview={{
        title: "Privacy overview.",
        text: "This portfolio does not use buyer accounts, a real checkout or its own analytics scripts. Business enquiries are used to respond to your request. Separate demo systems are clearly marked. Further information will be published before any direct tester registration or production customer portal is enabled.",
      }}
      sections={[
        {
          id: "collect",
          title: "What we collect",
          body: (
            <p>
              Simply browsing this static portfolio does not submit buyer enquiries to our own application database.
              Interactive fictional business demos may retain sample activity in your browser or, for a paired takeaway
              demo, a temporary shared demo session. Never use real personal, health, payment or customer data in a
              demo. Hosting services may process IP addresses and technical logs to serve and protect the website.
            </p>
          ),
        },
        {
          id: "emails",
          title: "Emails and early access",
          body: (
            <p>
              The enquiry form offers direct delivery when the first-party enquiry service is available. If you choose
              Send enquiry, your submitted details are processed by our Cloudflare-hosted service and sent to the
              studio’s email inbox; basic abuse controls use short-lived rate limits. A delivery reference means the mail
              service accepted the request, not that the studio has read it. If online delivery is unavailable, the form
              prepares a draft on your device and you can open or copy it. Contact and tester-request links also open
              email drafts. No draft is automatically sent. Whether you send through the form or your email provider, we
              receive the email address and any business details, name, interests or other information you choose to
              send. We use these to respond about your enquiry or potentially invite you to app testing; a request is not
              a Google Play opt-in or an invitation guarantee.
            </p>
          ),
        },
        {
          id: "control",
          title: "Control over your information",
          body: (
            <p>
              You can ask us to correct or delete personal details sent by email. Contact{" "}
              <TextLink to={`mailto:${EMAIL}`}>{EMAIL}</TextLink>. We do not sell tester email addresses or post your
              details publicly.
            </p>
          ),
        },
        {
          id: "atelier",
          title: "Atelier Élan Android demonstrations",
          body: (
            <p>
              The optional Atelier Élan Customer and Studio Android APK showcases are separate, offline demonstration
              apps. They need no account and request no Internet permission. Fictional bookings, notes, preferences and
              other sample changes are stored locally in that particular app on your Android device, not sent to the
              salon or the other demo app. Clearing app data or uninstalling the APK removes its local demo records.
              Please do not enter real personal, health or payment information into a demonstration.
            </p>
          ),
        },
        {
          id: "separate",
          title: "Separate products",
          body: (
            <p>
              Disclosure Desk, Our Cinema and other applications may have their own privacy policies and services. Their
              privacy terms are separate from this public studio portfolio.
            </p>
          ),
        },
        {
          id: "further",
          title: "Further information",
          body: (
            <p>
              Before operating a direct tester registration database, we will publish fuller retention, safeguarding,
              controller and hosting information and provide a reliable withdrawal mechanism.
            </p>
          ),
        },
      ]}
    />
  );
}
