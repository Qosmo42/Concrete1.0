import { assets, footerBakery, footerContact, footerMaintenance, footerManufacturing, quickLinks, site, whatsapp } from "../data/site";
import { Icon } from "./Icons";

function FooterLinkList({ links }: { links: { label: string; href: string }[] }) {
  return (
    <ul className="mt-5 space-y-3">
      {links.map((link) => (
        <li key={link.label}>
          <a href={link.href} className="group flex items-center gap-2 text-sm text-white/80 hover:text-gold">
            <Icon name="arrowRight" className="h-3.5 w-3.5 text-gold transition-transform group-hover:translate-x-1" />
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Footer() {
  return (
    <footer id="contact" className="bg-navy text-white">
      <div className="site-container py-14">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <h3 className="font-display text-lg font-medium text-white">Quick links</h3>
            <FooterLinkList links={quickLinks} />
          </div>
          <div>
            <h3 className="font-display text-lg font-medium text-white">Bakery Products</h3>
            <FooterLinkList links={footerBakery} />
          </div>
          <div>
            <h3 className="font-display text-lg font-medium text-white">Manufacturing Services</h3>
            <FooterLinkList links={footerManufacturing} />
          </div>
          <div>
            <h3 className="font-display text-lg font-medium text-white">Annual Maintenance Checklist</h3>
            <FooterLinkList links={footerMaintenance} />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold leading-snug text-white md:text-lg">
              {footerContact.company}
            </h3>
            <ul className="mt-5 space-y-3">
              <li>
                <a
                  href={site.mapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-start gap-3 text-sm text-white/80 transition-colors hover:text-gold"
                  aria-label="View our address on Google Maps"
                >
                  <Icon name="mapPin" className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span>
                    {footerContact.addressLines.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-gold group-hover:text-white">
                      View on Google Maps
                      <Icon name="arrowRight" className="h-3 w-3" />
                    </span>
                  </span>
                </a>
              </li>
              {footerContact.phones.map((phone) => (
                <li key={phone.href} className="flex items-center gap-3 text-sm text-white/80">
                  <Icon name="phone" className="h-4 w-4 shrink-0 text-gold" />
                  <a href={phone.href} className="transition-colors hover:text-gold">
                    {phone.label}
                  </a>
                </li>
              ))}
              <li className="flex items-center gap-3 text-sm text-white/80">
                <img src={assets.whatsapp} alt="" className="h-4 w-4 shrink-0 object-contain" />
                <a
                  href={whatsapp.href}
                  target="_blank"
                  rel="noreferrer"
                  className="transition-colors hover:text-gold"
                >
                  {whatsapp.label}
                </a>
              </li>
              <li className="flex items-start gap-3 text-sm text-white/80">
                <Icon name="email" className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <a href={`mailto:${footerContact.email}`} className="break-all transition-colors hover:text-gold">
                  {footerContact.email}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t border-white/15 pt-7">
          <p className="text-center text-sm leading-6 text-white/70">
            Copyright © {new Date().getFullYear()}{" "}
            <strong className="font-semibold text-white">{footerContact.company}.</strong> Designed by{" "}
            <a
              href={footerContact.designCredit.href}
              target="_blank"
              rel="noreferrer"
              className="text-gold hover:text-white"
            >
              {footerContact.designCredit.label}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
