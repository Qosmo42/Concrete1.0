
type UserRole = "BUYER" | "VENDOR" | "ADMIN";

export function getDashboardPath(
  role: UserRole
): string {
  switch (role) {
    case "ADMIN":
      return "/admin";

    case "VENDOR":
      return "/vendor/dashboard";

    case "BUYER":
    default:
      return "/account";
  }
}

export function getSafeRedirect(
  next: unknown,
  fallback: string
): string {
  if (typeof next !== "string" || !next) {
    return fallback;
  }

  if (
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(next)
  ) {
    return fallback;
  }

  try {
    const decoded = decodeURIComponent(next);

    if (
      decoded.startsWith("//") ||
      decoded.includes("\\") ||
      /[\u0000-\u001F\u007F]/.test(decoded)
    ) {
      return fallback;
    }

    const base = "https://campusmart.invalid";
    const target = new URL(next, base);

    if (target.origin !== base) {
      return fallback;
    }

    if (
      target.pathname === "/login" ||
      target.pathname === "/register"
    ) {
      return fallback;
    }

    return (
      target.pathname +
      target.search +
      target.hash
    );
  } catch {
    return fallback;
  }
}
