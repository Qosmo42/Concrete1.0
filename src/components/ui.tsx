import Link from "next/link";
import type { ReactNode, ElementType } from "react";
import { href, isExternal } from "@/lib/links";
import { ArrowDown, ArrowUpRight, ArrowRight } from "./icons";

type Arrow = "up" | "down" | "right" | "none";

function ArrowIcon({ kind }: { kind: Arrow }) {
  if (kind === "none") return null;
  if (kind === "down") return <ArrowDown className="arrow arrow-down" size={17} />;
  if (kind === "right") return <ArrowRight className="arrow" size={17} />;
  return <ArrowUpRight className="arrow" size={17} />;
}

/** Smart link: local routes use next/link, everything else opens the live page. */
export function A({
  to,
  className,
  children,
  ...rest
}: { to: string; className?: string; children: ReactNode } & Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
>) {
  const h = href(to);
  if (isExternal(to)) {
    return (
      <a href={h} className={className} target="_blank" rel="noopener" {...rest}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (h.startsWith("#")) {
    return (
      <a href={h} className={className} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={h} className={className} {...rest}>
      {children}
    </Link>
  );
}

export function Btn({
  to,
  children,
  variant = "primary",
  arrow,
  className = "",
}: {
  to: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
  arrow?: Arrow;
  className?: string;
}) {
  const a: Arrow = arrow ?? (isExternal(to) ? "up" : to.startsWith("#") ? "down" : "right");
  return (
    <A to={to} className={`btn btn-${variant} ${className}`}>
      <span>{children}</span>
      <ArrowIcon kind={a} />
    </A>
  );
}

export function TextLink({ to, children, className = "" }: { to: string; children: ReactNode; className?: string }) {
  return (
    <A to={to} className={`textlink ${className}`}>
      {children}
      {isExternal(to) ? <ArrowUpRight size={15} /> : null}
    </A>
  );
}

/** Headline whose lines rise from a mask, once, when it enters view. */
export function Kinetic({
  as: Tag = "h2",
  lines,
  accent,
  className = "",
  id,
}: {
  as?: ElementType;
  lines: ReactNode[];
  accent?: number[];
  className?: string;
  id?: string;
}) {
  return (
    <Tag className={`kin ${className}`} data-kinetic id={id}>
      {lines.map((l, i) => (
        <span className="ln" key={i}>
          <span className={accent?.includes(i) ? "accent-ink" : undefined}>{l}</span>
        </span>
      ))}
    </Tag>
  );
}

/** A price on a swing tag. */
export function Tag({
  label,
  price,
  note,
  tilt = -2.5,
  className = "",
}: {
  label?: ReactNode;
  price: ReactNode;
  note?: ReactNode;
  tilt?: number;
  className?: string;
}) {
  return (
    <span className={`tag ${className}`} style={{ ["--tilt" as string]: `${tilt}deg` }} data-swing>
      {label && <span className="text-[0.8rem] font-semibold text-ink-3">{label}</span>}
      <span className="tabular font-display text-[1.35rem] font-bold leading-tight tracking-tight text-ink">{price}</span>
      {note && <span className="text-[0.8rem] text-ink-3">{note}</span>}
    </span>
  );
}

export function Bullets({ items, className = "" }: { items: ReactNode[]; className?: string }) {
  return (
    <ul className={`space-y-2.5 ${className}`}>
      {items.map((it, i) => (
        <li key={i} className="flex gap-3 text-ink-2">
          <span className="node mt-[0.55em]" aria-hidden />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

export function SectionHead({
  title,
  lead,
  className = "",
  as = "h2",
  size = "display-lg",
}: {
  title: ReactNode[];
  lead?: ReactNode;
  className?: string;
  as?: ElementType;
  size?: string;
}) {
  return (
    <div className={`max-w-3xl ${className}`}>
      <Kinetic as={as} lines={title} accent={title.length > 1 ? [title.length - 1] : []} className={size} />
      {lead && (
        <p className="lede mt-6" data-reveal>
          {lead}
        </p>
      )}
    </div>
  );
}
