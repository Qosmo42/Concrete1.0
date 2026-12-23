import type { ReactNode } from "react";
export default function NeonCard({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="card backdrop-blur-md">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}
export function Notice({ text }: { text?: string }) {
  return text ? (
    <p className="notice" role="alert">
      {text}
    </p>
  ) : null;
}
export function Metric({
  label,
  value,
  tone = "cyan",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className={"metric " + tone}>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
