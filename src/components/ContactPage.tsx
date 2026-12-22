import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { assets, services, site, whatsapp } from "../data/site";
import { Icon } from "./Icons";

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches,
  );

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsDesktop(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

const inputClass =
  "h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-base text-navy outline-none transition focus:border-gold-hover focus:ring-2 focus:ring-gold/30 sm:text-sm";

const labelClass = "mb-1.5 block text-[11px] font-bold uppercase tracking-[0.16em] text-navy";

export function ContactPage() {
  const isDesktop = useIsDesktop();
  const logoFrameRef = useRef<HTMLIFrameElement>(null);

  const handlePointerMove = (event: MouseEvent<HTMLDivElement>) => {
    const frame = logoFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    frame.contentWindow?.postMessage(
      {
        type: "gear-pointer",
        active: true,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      },
      window.location.origin,
    );
  };

  const handlePointerLeave = () => {
    logoFrameRef.current?.contentWindow?.postMessage(
      { type: "gear-pointer", active: false },
      window.location.origin,
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const message = [
      "New enquiry from the website",
      `Name: ${data.get("name") ?? ""}`,
      `Phone: ${data.get("phone") ?? ""}`,
      `Email: ${data.get("email") ?? ""}`,
      `Service: ${data.get("service") ?? ""}`,
      `Details: ${data.get("message") ?? ""}`,
    ].join("\n");

    window.open(`${whatsapp.href}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className="relative overflow-hidden bg-white"
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
    >
      {isDesktop ? (
        <iframe
          ref={logoFrameRef}
          src="/assets/gear-logo-particle-hover.html"
          title="Interactive particle gear logo background"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-screen w-screen border-0 opacity-[0.12]"
        />
      ) : (
        <img
          src="/assets/gear-logo-static.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-screen w-screen object-contain opacity-[0.08]"
        />
      )}

      <div className="relative z-10">
        <section className="pt-10 pb-4 lg:pt-14">
          <div className="site-container">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-ink/70">
              <a href="/" className="transition-colors hover:text-gold-hover">
                Home
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-gold-hover">Contact Us</span>
            </nav>

            <div className="mt-7 max-w-3xl">
              <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">CONTACT US</p>
              <h1 className="heading-xl mt-3 leading-none text-navy">Speak with our technical team</h1>
              <p className="mt-5 max-w-2xl text-[16px] leading-[28px] text-ink">
                Share your site details, scope and timeline. We will review the requirements and recommend the right
                technical solution for your property or facility.
              </p>
              {isDesktop && (
                <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-gold-hover/80">
                  Move your pointer across the page and the mark will respond
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="pb-12 pt-6 lg:pb-16">
          <div className="site-container">
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <div>
                <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">GET IN TOUCH</p>
                <h2 className="heading-lg mt-2 leading-tight text-navy">Contact details</h2>

                <div className="mt-7 grid gap-4 sm:grid-cols-2">
                  <a href={site.phoneHref} className="card-hover rounded-xl border border-slate-200 bg-white/90 p-5 backdrop-blur-sm">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy text-gold">
                      <Icon name="phone" className="h-5 w-5" />
                    </span>
                    <span className="mt-4 block text-[11px] font-bold uppercase tracking-[0.16em] text-gold-hover">
                      Call us
                    </span>
                    <span className="mt-1 block text-[15px] font-bold text-navy">{site.phoneLabel}</span>
                    <span className="mt-1 block text-xs text-ink">Speak to our team directly</span>
                  </a>

                  <a
                    href={whatsapp.href}
                    target="_blank"
                    rel="noreferrer"
                    className="card-hover rounded-xl border border-slate-200 bg-white/90 p-5 backdrop-blur-sm"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy">
                      <img src={assets.whatsapp} alt="" className="h-5 w-5 object-contain" />
                    </span>
                    <span className="mt-4 block text-[11px] font-bold uppercase tracking-[0.16em] text-gold-hover">
                      WhatsApp
                    </span>
                    <span className="mt-1 block text-[15px] font-bold text-navy">{whatsapp.label}</span>
                    <span className="mt-1 block text-xs text-ink">Send photos of the work needed</span>
                  </a>

                  <a
                    href={`mailto:${site.email}`}
                    className="card-hover rounded-xl border border-slate-200 bg-white/90 p-5 backdrop-blur-sm"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy text-gold">
                      <Icon name="email" className="h-5 w-5" />
                    </span>
                    <span className="mt-4 block text-[11px] font-bold uppercase tracking-[0.16em] text-gold-hover">
                      Email
                    </span>
                    <span className="mt-1 block break-all text-[15px] font-bold text-navy">{site.email}</span>
                    <span className="mt-1 block text-xs text-ink">Share drawings and specifications</span>
                  </a>

                  <a
                    href={site.mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="card-hover rounded-xl border border-slate-200 bg-white/90 p-5 backdrop-blur-sm"
                    aria-label="View our office on Google Maps"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-navy text-gold">
                      <Icon name="mapPin" className="h-5 w-5" />
                    </span>
                    <span className="mt-4 block text-[11px] font-bold uppercase tracking-[0.16em] text-gold-hover">
                      Office
                    </span>
                    <span className="mt-1 block text-[15px] font-bold leading-6 text-navy">{site.address}</span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-gold-hover">
                      View on Google Maps
                      <Icon name="arrowRight" className="h-3 w-3" />
                    </span>
                  </a>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-navy/95 p-5 text-white backdrop-blur-sm">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-gold">
                      <Icon name="clock" className="h-4.5 w-4.5" />
                    </span>
                    <p className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-gold">Working hours</p>
                    <p className="mt-1 text-sm font-semibold text-white">Open 24 hours</p>
                    <p className="mt-1 text-xs leading-5 text-white/70">Emergency support every day of the week</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-mist/80 p-5 backdrop-blur-sm">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-navy">
                      <Icon name="shield" className="h-4.5 w-4.5" />
                    </span>
                    <p className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-gold-hover">Licensed company</p>
                    <p className="mt-1 text-sm font-semibold text-navy">10+ activities</p>
                    <p className="mt-1 text-xs leading-5 text-ink">Skilled engineers and technicians</p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-sm backdrop-blur-sm sm:p-7">
                <h2 className="text-xl font-bold text-navy">Request a quotation</h2>
                <p className="mt-1.5 text-sm leading-6 text-ink">
                  Fill in the details and send them straight to our WhatsApp.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className={labelClass}>Full name <span className="text-red-500">*</span></span>
                    <input name="name" type="text" required autoComplete="name" placeholder="Your name" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className={labelClass}>Phone number <span className="text-red-500">*</span></span>
                    <input name="phone" type="tel" required autoComplete="tel" placeholder="+971 00 000 0000" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className={labelClass}>Email address</span>
                    <input name="email" type="email" autoComplete="email" placeholder="you@example.com" className={inputClass} />
                  </label>
                  <label className="block">
                    <span className={labelClass}>Service needed <span className="text-red-500">*</span></span>
                    <select name="service" required className={inputClass} defaultValue={services[0]?.title ?? ""}>
                      {services.map((service) => (
                        <option key={service.title} value={service.title}>
                          {service.title}
                        </option>
                      ))}
                      <option value="Other">Other requirement</option>
                    </select>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className={labelClass}>Project details</span>
                    <textarea
                      name="message"
                      rows={4}
                      required
                      placeholder="Tell us about the site, the work needed and your timeline."
                      className={`${inputClass} h-auto min-h-[112px] py-2.5`}
                    />
                  </label>
                </div>

                <div className="mt-5">
                  <button type="submit" className="btn-gold">
                    Send request
                    <Icon name="arrowRight" className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-3 text-xs leading-5 text-ink/80">
                  Send on{" "}
                  <a
                    href={whatsapp.href}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-link underline underline-offset-2 hover:text-navy"
                  >
                    WhatsApp
                  </a>{" "}
                  or{" "}
                  <a
                    href={site.phoneHref}
                    className="font-bold text-link underline underline-offset-2 hover:text-navy"
                  >
                    contact us directly
                  </a>
                  .
                </p>
              </form>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
