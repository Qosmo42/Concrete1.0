interface FooterProps {
  onGoHome: () => void;
  onScrollToStays: () => void;
  onOpenPanel: (panel: "contact" | "host" | "account") => void;
}

export default function Footer({ onGoHome, onScrollToStays, onOpenPanel }: FooterProps) {
  return (
    <footer
      className="w-full border-t border-[var(--ink)]/8 py-12"
      style={{ paddingInline: "clamp(20px, 9.5vw, 170px)" }}
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <button
            type="button"
            onClick={onGoHome}
            className="font-ui font-light text-[22px] text-[var(--ink)] tracking-[-0.015em]"
          >
            Modern Travel
          </button>
          <p className="mt-1 text-[13px] text-[var(--ink-light)]">
            Charoen Krung Rd, Bangkok, Thailand
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-[13.5px] text-[var(--ink-muted)]">
          <button type="button" onClick={onScrollToStays} className="hover:text-[var(--ink)] transition-colors">
            Apartments
          </button>
          <button type="button" onClick={() => onOpenPanel("host")} className="hover:text-[var(--ink)] transition-colors">
            Become a host
          </button>
          <button type="button" onClick={() => onOpenPanel("contact")} className="hover:text-[var(--ink)] transition-colors">
            Contact Us
          </button>
          <button type="button" onClick={() => onOpenPanel("account")} className="hover:text-[var(--ink)] transition-colors">
            Your Trips
          </button>
        </nav>

        <p className="text-[12.5px] text-[var(--ink-light)]">© 2026 Modern Travel</p>
      </div>
    </footer>
  );
}
