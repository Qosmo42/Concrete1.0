import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "Website Terms" };

export default function Terms() {
  return (
    <LegalPage
      kicker="Studio information"
      title={["Website", "terms."]}
      lead="Information on our project showcase and demos."
      sections={[
        {
          id: "purpose",
          title: "Portfolio purpose",
          body: (
            <p>
              This website presents creative work, prototypes, testing programmes and fictional business showcase
              concepts by Boyd Digital Studios. Product capabilities, availability and pricing may change during
              development. Published starting prices are indicative and do not form a purchase contract; agreed scope,
              applicable VAT, third-party costs, delivery, support and commercial terms are confirmed in a written
              agreement before any paid engagement.
            </p>
          ),
        },
        {
          id: "fictional",
          title: "Fictional demo businesses",
          body: (
            <p>
              Atelier Élan, Edenpurls, Forge & Field, Hearth & Slice, Watchmaker Signature, Harbour Lane Grocer, Harbour
              Lane Advisory and Home from Home Pets are fictional brands created to demonstrate software experiences. The
              portfolio does not offer real appointments, trade services, food orders or payments through them.
            </p>
          ),
        },
        {
          id: "android",
          title: "Android demo installation",
          body: (
            <p>
              Any Atelier Élan APK downloads are optional, fictional software demonstrations for Android, not real salon
              booking services. The release-signed v0.1.7 APKs are supplied directly from this BDS website; their hashes
              and certificate fingerprint are published on the{" "}
              <TextLink to="/downloads/atelier-elan/">official download page</TextLink>. If you choose to install a
              downloadable APK from our site rather than an app store, Android may require you to allow installs from
              your browser or files app. The Customer and Studio demos operate separately and do not synchronise
              appointments.
            </p>
          ),
        },
        {
          id: "links",
          title: "Third-party links",
          body: (
            <p>
              Links to separately hosted applications and services may have different terms, content and privacy
              practices. External links open their own sites.
            </p>
          ),
        },
        {
          id: "ip",
          title: "Content and intellectual property",
          body: (
            <p>
              Original Boyd Digital Studios content is provided for viewing and evaluation. Third-party material and
              embedded services remain the property of their respective owners.
            </p>
          ),
        },
        {
          id: "contact",
          title: "Contact",
          body: (
            <p>
              Questions? <TextLink to="/contact">Get in touch</TextLink>. These showcase terms cover website evaluation,
              not a contract to purchase services. A separate written agreement covering the agreed service, payment,
              ownership, support and data responsibilities is required before paid work begins.
            </p>
          ),
        },
      ]}
    />
  );
}
