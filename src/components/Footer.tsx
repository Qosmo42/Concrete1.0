import { A } from "./ui";
import { Wordmark } from "./Header";
import { NAV, EMAIL } from "@/lib/links";

const STUDIO = [
  { label: "Studio projects", path: "/apps" },
  { label: "Games", path: "/games" },
  { label: "The Unknown", path: "/projects/the-unknown" },
  { label: "Starter shop", path: "/starter-shop" },
];
const SMALL = [
  { label: "Privacy", path: "/privacy" },
  { label: "Terms", path: "/terms" },
  { label: "Install", path: "/install" },
  { label: "Contact", path: "/contact" },
];

export default function Footer() {
  return (
    <footer className="relative z-[1] border-t border-iron bg-panel">
      <div className="hall grid gap-12 py-16 md:grid-cols-6">
        <div className="md:col-span-2">
          <Wordmark />
          <p className="mt-5 max-w-xs text-ink-2">
            We make the tools that work your way, not ours.
          </p>
          <a href={`mailto:${EMAIL}`} className="textlink mt-5 break-all">
            {EMAIL}
          </a>
        </div>
        <nav aria-label="Footer" className="md:col-span-2 md:col-start-4">
          <p className="mb-3 text-sm font-semibold text-ink-3">Studio</p>
          <ul className="space-y-2">
            {[...NAV, ...STUDIO].map((n) => (
              <li key={n.label}>
                <A to={n.path} className="text-ink-2 hover:text-ink">
                  {n.label}
                </A>
              </li>
            ))}
          </ul>
        </nav>
        <div className="md:col-span-1">
          <p className="mb-3 text-sm font-semibold text-ink-3">Information</p>
          <ul className="space-y-2">
            {SMALL.map((n) => (
              <li key={n.label}>
                <A to={n.path} className="text-ink-2 hover:text-ink">
                  {n.label}
                </A>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-iron">
        <p className="hall py-6 text-sm text-ink-3">© 2026 Boyd Digital Studios · Made in Northern Ireland</p>
      </div>
    </footer>
  );
}
