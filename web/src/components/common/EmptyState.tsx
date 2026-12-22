import type { ReactNode } from "react";

export function EmptyState({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon}
      {title && <h3>{title}</h3>}
      {children}
    </div>
  );
}
