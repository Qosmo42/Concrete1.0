import { BUSINESS } from '../data/salonData';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#111111] text-white pt-14 pb-24 md:pb-12">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-white/15">
          {/* Logo always kept on a crisp pure white surface per brand.md */}
          <div className="md:col-span-4 flex flex-col items-start gap-4">
            <a
              href="#top"
              className="inline-block bg-white rounded-[10px] px-4 py-2.5"
              aria-label={`${BUSINESS.name} back to top`}
            >
              <img
                src={BUSINESS.logoSrc}
                alt={BUSINESS.logoAlt}
                className="h-11 w-auto object-contain block"
                loading="lazy"
              />
            </a>
            <p className="text-[14px] leading-[1.6] text-white/75 max-w-[30ch]">
              {BUSINESS.serviceArea}.
            </p>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-white/65 mb-4">
              Explore
            </h3>
            <ul className="space-y-2.5 text-[14px]">
              {[
                { label: 'Services', href: '#services' },
                { label: 'Nail Team', href: '#team' },
                { label: 'Gallery', href: '#gallery' },
                { label: 'Specials', href: '#specials' },
                { label: 'Reviews', href: '#reviews' },
                { label: 'Visit & Hours', href: '#visit' },
              ].map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-white/85 hover:text-white underline-offset-4 hover:underline"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-white/65 mb-4">
              Contact &amp; Location
            </h3>
            <address className="not-italic space-y-2 text-[14px] text-white/85 leading-[1.55]">
              <p>{BUSINESS.addressLine1}</p>
              <p>{BUSINESS.addressLine2}</p>
              <p className="pt-1">
                <a href={BUSINESS.phoneHref} className="hover:underline underline-offset-4">
                  {BUSINESS.phoneDisplay}
                </a>
              </p>
              <p>
                <a
                  href={BUSINESS.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline underline-offset-4"
                >
                  Instagram: {BUSINESS.instagramHandle}
                </a>
              </p>
              <p>
                <a
                  href={BUSINESS.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline underline-offset-4"
                >
                  {BUSINESS.websiteLabel}
                </a>
              </p>
            </address>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[13px] text-white/65">
          <p>© {year} {BUSINESS.name}. All rights reserved.</p>
          <p>Opens 8:00 AM Tuesday · Public holiday hours may differ</p>
        </div>
      </div>
    </footer>
  );
}
