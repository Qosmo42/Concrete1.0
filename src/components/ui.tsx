import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import type { ReactNode } from "react";

export function SectionHeading({
  eyebrow,
  title,
  children,
  center = false,
  light = false,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  center?: boolean;
  light?: boolean;
}) {
  return (
    <div className={center ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      {eyebrow && (
        <p className={`${center ? "eyebrow-center mb-5!" : "eyebrow"} ${light ? "text-accent!" : ""}`}>{eyebrow}</p>
      )}
      <h2 className={`h2 ${center ? "text-balance leading-snug" : ""} ${light ? "text-white!" : ""}`}>{title}</h2>
      {children && (
        <p className={`lead ${center ? "mx-auto mt-6 max-w-2xl leading-8" : ""} ${light ? "text-white/80!" : ""}`}>
          {children}
        </p>
      )}
    </div>
  );
}

export function ArrowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-navy"
    >
      {children}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
    </Link>
  );
}

/** Small notice marking content as sample/demo content. */
export function DemoNotice({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={`flex items-start gap-2 rounded-md border border-accent/60 bg-accent/15 px-3.5 py-2.5 text-sm text-navy ${className}`}
      role="note"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="relative overflow-hidden bg-navy text-white">
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(#5aa4d6 1px, transparent 1px), linear-gradient(90deg, #5aa4d6 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />
      <div className="container-x relative py-14 sm:py-20">
        <p className="eyebrow text-accent!">{eyebrow}</p>
        <h1 className="max-w-4xl text-4xl font-extrabold leading-tight text-white! sm:text-5xl">{title}</h1>
        {children && <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/80 sm:text-lg">{children}</p>}
      </div>
    </header>
  );
}
