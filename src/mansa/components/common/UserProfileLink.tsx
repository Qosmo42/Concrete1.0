import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

export function UserProfileLink({
  userId,
  children,
  className = "",
  onClick,
}: {
  userId?: string | null;
  children: ReactNode;
  className?: string;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  if (!userId) return <span className={className}>{children}</span>;
  return (
    <Link
      to="/profile/$userId"
      params={{ userId }}
      onClick={onClick}
      className={`underline-offset-2 hover:text-[#00C805] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C805] ${className}`}
    >
      {children}
    </Link>
  );
}
