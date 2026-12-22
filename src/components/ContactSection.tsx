import { Clock, Mail, MapPin, Phone, User } from "lucide-react";
import { site, whatsappUrl } from "@/data/site";
import { WhatsAppIcon } from "./BrandIcons";
import { ContactForm } from "./Forms";

export function ContactSection() {
  const c = site.contact;
  const row = "flex items-start gap-4";
  const ico = "grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-sky text-brand";
  return (
    <section className="section" aria-label="Contact details">
      <div className="container-x">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <p className="eyebrow">Contact Us</p>
            <h2 className="h2">Let&apos;s Connect and Discuss Your Project</h2>
            <p className="lead">
              We welcome inquiries from homeowners, property developers, contractors, and organizations seeking
              professional engineering and building consultancy services.
            </p>

            <ul className="mt-8 space-y-5">
              <li className={row}>
                <span className={ico}><User className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">Business &amp; Contact Person</p>
                  <p className="font-semibold text-navy">{site.name}</p>
                  <p className="text-sm text-ink/80">{c.person}</p>
                </div>
              </li>
              <li className={row}>
                <span className={ico}><Phone className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">Telephone</p>
                  <a href={c.phoneHref} className="font-semibold text-brand hover:underline">{c.phoneDisplay}</a>
                </div>
              </li>
              <li className={row}>
                <span className={ico}><WhatsAppIcon className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">WhatsApp</p>
                  <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">
                    {c.whatsappDisplay}
                  </a>
                </div>
              </li>
              <li className={row}>
                <span className={ico}><Mail className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">Email</p>
                  <a href={`mailto:${c.email}`} className="font-semibold text-brand hover:underline">{c.email}</a>
                </div>
              </li>
              <li className={row}>
                <span className={ico}><MapPin className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">Location</p>
                  <p className="font-semibold text-navy">{c.city}</p>
                </div>
              </li>
              <li className={row}>
                <span className={ico}><Clock className="h-5 w-5" aria-hidden /></span>
                <div>
                  <p className="text-sm font-semibold text-ink/70">Operating Hours</p>
                  <p className="font-semibold text-navy">{c.hours}</p>
                </div>
              </li>
            </ul>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <a href={c.phoneHref} className="btn-primary"><Phone className="h-4 w-4" aria-hidden /> Call</a>
              <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="btn bg-wa text-navy hover:bg-navy hover:text-white">
                <WhatsAppIcon className="h-4 w-4" /> WhatsApp
              </a>
              <a href={`mailto:${c.email}`} className="btn-outline"><Mail className="h-4 w-4" aria-hidden /> Email</a>
            </div>
          </div>

          <div className="card h-fit p-6 sm:p-8">
            <h3 className="text-xl font-bold">Send Us a Message</h3>
            <p className="mb-6 mt-1 text-sm text-ink/70">We will get back to you as soon as possible.</p>
            <ContactForm />
          </div>
        </div>

        <div className="mt-16">
          <h3 className="text-xl font-bold">Our Location</h3>
          <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
            <iframe
              title="Map showing our location in Kandy, Sri Lanka"
              src={site.mapEmbed}
              className="h-95 w-full"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
