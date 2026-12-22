import type { HTMLAttributes, ReactNode } from "react";
import { AlertIcon, CallyMark } from "./icons.tsx";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "article" | "li";
  /** `final` is the inverted card, kept for the chosen date. */
  tone?: "plain" | "muted" | "final";
};

export function Card({ as: Tag = "div", tone = "plain", className = "", ...rest }: CardProps) {
  return <Tag {...rest} className={`card ${className}`} data-tone={tone} />;
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

type NoticeProps = { tone?: "polite" | "alert"; children?: ReactNode };

/**
 * Keep this mounted and pass nothing when there is nothing to say: screen readers only announce
 * changes inside a live region that was already on the page.
 */
export function Notice({ tone = "polite", children }: NoticeProps) {
  return (
    <div role={tone === "alert" ? "alert" : "status"}>
      {children && (
        <div className="notice" data-tone={tone}>
          {tone === "alert" && <AlertIcon />}
          <div>{children}</div>
        </div>
      )}
    </div>
  );
}

type PageProps = {
  /** `narrow` (680px) for forms and reading, `medium` (1024px) for the event, `wide` (1200px) otherwise. */
  width?: "narrow" | "medium" | "wide";
  headerAction?: ReactNode;
  children: ReactNode;
};

export function Page({ width = "wide", headerAction, children }: PageProps) {
  return (
    <div className="page" data-width={width}>
      <header className="page-header">
        <a className="wordmark" href="/">
          <CallyMark />
          Cally
        </a>
        {headerAction}
      </header>
      <main className="page-main">{children}</main>
      <footer className="page-footer">
        <p>Cally is free and open source. No accounts, cookies or analytics.</p>
      </footer>
    </div>
  );
}
