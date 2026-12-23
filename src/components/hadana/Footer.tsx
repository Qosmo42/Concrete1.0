import Link from "next/link";
import { shopHref } from "@/lib/hadana";
import { ArrowUpRight } from "./icons";

export function Wave({ top, bottom, flip, over }: { top: string; bottom: string; flip?: boolean; over?: boolean }) {
  if (over)
    return (
      <div className="hd-wave over" aria-hidden>
        <svg viewBox="0 0 2880 56" preserveAspectRatio="none">
          <path d="M0 56H2880V26C2640 50 2400 50 2160 34S1680 4 1440 26C1200 50 960 50 720 34S240 4 0 26Z" fill={bottom} />
        </svg>
      </div>
    );
  return (
    <div className="hd-wave" aria-hidden style={{ background: bottom, transform: flip ? "scaleX(-1)" : undefined }}>
      {/* two periods of a low swell; the svg slides one period on the compositor (no repaint) */}
      <svg viewBox="0 0 2880 56" preserveAspectRatio="none">
        <path d="M0 0H2880V26C2640 50 2400 50 2160 34S1680 4 1440 26C1200 50 960 50 720 34S240 4 0 26Z" fill={top} />
      </svg>
    </div>
  );
}

export default function Footer() {
  return (
    <footer className="hd-foot">
      <Wave top="var(--hd-cream)" bottom="var(--hd-sage)" />
      <div className="hd-wrap">
        <div className="top">
          <h2>If you like it, buy it.<br /><em>Before someone else does.</em></h2>
          <Link href={shopHref(["fragrances", "men"])} className="hd-btn big">
            Discover our collections <ArrowUpRight />
          </Link>
        </div>
        <div className="cols">
          <div>
            <h3>Collections</h3>
            <ul>
              <li><Link href={shopHref(["fragrances", "men"])}>Fragrances</Link></li>
              <li><Link href={shopHref(["purses"])}>Purses</Link></li>
              <li><Link href={shopHref(["accessories", "men"])}>Accessories</Link></li>
            </ul>
          </div>
          <div>
            <h3>Information</h3>
            <ul>
              <li><Link href="/hadana/contact">Contact us</Link></li>
              <li>Cash on delivery</li>
              <li>Delivery from 20 MAD</li>
            </ul>
          </div>
          <div>
            <h3>Get in touch</h3>
            <ul>
              <li><a href="mailto:hamzahadana96@gmail.com">hamzahadana96@gmail.com</a></li>
              <li><a href="tel:+212641243693">+212 641 243 693</a></li>
              <li><a href="https://www.instagram.com/hadana.store0/" target="_blank" rel="noreferrer">Instagram ↗</a></li>
            </ul>
          </div>
        </div>
        <div className="hd-giant" aria-hidden data-rise>{"Hadana".split("").map((c, i) => <span key={i} style={{ ["--i" as string]: i }}>{c}</span>)}</div>
      </div>
    </footer>
  );
}
