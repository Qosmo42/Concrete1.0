import React from "react";
import { MapPin, Phone, Mail, Clock } from "lucide-react";
import {
  LinkedInIcon,
  InstagramIcon,
  XTwitterIcon,
  YouTubeIcon,
} from "@/components/ui/SocialIcons";
import { PublicShell } from "@/components/layout/PublicShell";
import {
  EditorialEyebrow,
  IsometricCubePattern,
} from "@/components/ui/GeometricMotifs";
import { ContactForm } from "@/components/contact/ContactForm";
import { getPublishedPracticeAreas, getWebsiteSettings } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Contact & Consultation",
  description:
    "Contact Crescent & Co. for legal enquiries, consultations, and office location details.",
};

export default async function ContactPage({ searchParams }) {
  const params = await searchParams;
  const [settings, practiceAreas] = await Promise.all([
    getWebsiteSettings(),
    getPublishedPracticeAreas(),
  ]);

  const selectedOfficeQuery = (params.office || "").toLowerCase();
  const activeOffice =
    settings.offices.find((o) => o.city.toLowerCase() === selectedOfficeQuery) ||
    settings.offices[0] ||
    null;

  const mapQuery = encodeURIComponent(
    activeOffice?.mapQuery || activeOffice?.address || settings.primaryAddress
  );

  const socialItems = [
    { label: "LinkedIn", href: settings.socialLinks.linkedin || "https://www.linkedin.com", icon: LinkedInIcon },
    { label: "Instagram", href: settings.socialLinks.instagram || "https://www.instagram.com", icon: InstagramIcon },
    { label: "X", href: settings.socialLinks.twitter || "https://x.com", icon: XTwitterIcon },
    { label: "YouTube", href: settings.socialLinks.youtube || "https://www.youtube.com", icon: YouTubeIcon },
  ];

  return (
    <PublicShell>
      {/* Header */}
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <EditorialEyebrow label="Contact" tone="light" />
          <h1 className="mt-5 font-serif text-4xl sm:text-5xl lg:text-6xl font-normal max-w-3xl">
            How can we help?
          </h1>
          <p className="mt-5 max-w-2xl text-base text-white/80">
            Reach our offices or submit a consultation enquiry. Our team responds promptly
            to all prospective client instructions.
          </p>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>

      {/* Contact Details + Enquiry Form */}
      <section className="bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-6 xl:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          {/* Left: Editable Chambers Details & Offices */}
          <div className="lg:col-span-5 space-y-8">
            <div className="p-7 bg-[#F7FAFC] border border-[#D7E5EE] space-y-5">
              <h2 className="font-serif text-2xl text-[#001C48] font-medium">
                Chambers &amp; General Desk
              </h2>

              <div className="flex items-start gap-3 text-sm text-[#384860]">
                <MapPin className="w-5 h-5 text-[#00C2D1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#001C48]">Primary Address</p>
                  <p className="mt-0.5">{settings.primaryAddress}</p>
                </div>
              </div>

              <div className="flex items-start gap-3 text-sm text-[#384860]">
                <Phone className="w-5 h-5 text-[#00C2D1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#001C48]">Telephone</p>
                  <a
                    href={`tel:${settings.primaryPhone.replace(/\s+/g, "")}`}
                    className="mt-0.5 block hover:text-[#00337A]"
                  >
                    {settings.primaryPhone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3 text-sm text-[#384860]">
                <Mail className="w-5 h-5 text-[#00C2D1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#001C48]">Email</p>
                  <a
                    href={`mailto:${settings.primaryEmail}`}
                    className="mt-0.5 block hover:text-[#00337A]"
                  >
                    {settings.primaryEmail}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3 text-sm text-[#384860]">
                <Clock className="w-5 h-5 text-[#00C2D1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#001C48]">Office Hours</p>
                  <p className="mt-0.5">{settings.officeHours}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E2EDF4] flex items-center gap-3">
                {socialItems.map(({ label, href, icon: Icon }) => (
                  <a
                    key={label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="w-9 h-9 bg-[#9AF4EE] text-[#001C48] flex items-center justify-center hover:bg-[#7CEBE4]"
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </div>

            {settings.offices.length > 0 && (
              <div className="space-y-4">
                <h3 className="font-serif text-xl text-[#001C48] font-medium">
                  Office Locations
                </h3>
                {settings.offices.map((office) => (
                  <div
                    key={office.city}
                    className="p-5 border border-[#D7E5EE] bg-white"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#00C2D1]">
                      {office.country}
                    </p>
                    <h4 className="font-serif text-lg text-[#001C48] mt-0.5">
                      {office.city}
                    </h4>
                    <p className="mt-2 text-sm text-[#4B5B73]">{office.address}</p>
                    <p className="mt-1 text-xs text-[#4B5B73]">
                      {office.phone} &bull; {office.email}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Consultation Form */}
          <div className="lg:col-span-7">
            <div className="bg-[#F7FAFC] border border-[#D7E5EE] p-7 sm:p-10">
              <EditorialEyebrow label="Consultation Enquiry" />
              <h2 className="mt-3 font-serif text-3xl text-[#001C48] font-medium">
                Send a Confidential Message
              </h2>
              <p className="mt-2 mb-8 text-sm text-[#4B5B73]">
                Complete the form below and our client intake desk will coordinate a
                response with the appropriate practice group.
              </p>

              <ContactForm
                practiceAreas={practiceAreas.map((p) => ({
                  id: p.id,
                  name: p.name,
                  slug: p.slug,
                }))}
                initialPracticeSlug={params.practice || ""}
              />
            </div>

            {/* Interactive Location Map */}
            <div className="mt-8 border border-[#D7E5EE] overflow-hidden bg-[#F7FAFC]">
              <div className="px-5 py-3 bg-[#001C48] text-white flex items-center justify-between text-xs uppercase tracking-wider">
                <span>
                  Location Map: {activeOffice?.city || "Chambers"}
                </span>
                <a
                  href={`https://maps.google.com/?q=${mapQuery}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#9AF4EE] hover:underline"
                >
                  Open in Maps
                </a>
              </div>
              <iframe
                title={`Map of ${activeOffice?.city || "Crescent & Co."}`}
                src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=13&ie=UTF8&iwloc=&output=embed`}
                className="w-full h-64 border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
