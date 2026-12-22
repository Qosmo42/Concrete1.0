import Link from "next/link";
import { INVARIANT_FOOTER, SITE_AFFILIATION, SITE_DISCLAIMER } from "@/lib/site";

/**
 * Global footer (server component): disclaimer, the exact invariant footer,
 * attribution + non-affiliation disclaimer, and crawlable internal links.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <p className="footer-disclaimer">{SITE_DISCLAIMER}</p>
        <p className="footer-invariants">{INVARIANT_FOOTER}</p>
        <p className="footer-credits">
          Data by RailRadar · Weather data by Open-Meteo.com (CC BY 4.0) · railgrid-india (MIT) · © OpenStreetMap
          contributors (ODbL) ·{" "}
          <Link className="footer-link" href="/honesty/">
            Honesty, sources &amp; licences
          </Link>
        </p>
        <p className="footer-credits">{SITE_AFFILIATION}</p>
        <nav className="footer-nav" aria-label="Footer">
          <Link href="/">Home</Link>
          <Link href="/demo/">Demo</Link>
          <Link href="/scenarios/">Scenarios</Link>
          <Link href="/how-it-works/">How it works</Link>
          <Link href="/honesty/">Honesty</Link>
        </nav>
      </div>
    </footer>
  );
}
