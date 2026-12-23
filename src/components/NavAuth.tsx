
import Link from "next/link";
import { LayoutDashboard, LogOut } from "lucide-react";

import { getCurrentUser } from "@/lib/auth";
import { getDashboardPath } from "@/lib/auth-redirect";
import { logoutAction } from "@/actions/auth";

export default async function NavAuth() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <Link
          href="/login"
          className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Login
        </Link>

        <Link
          href="/register"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Register
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="hidden max-w-40 truncate text-sm font-medium text-slate-600 lg:block">
        Hi, {user.name}
      </span>

      <Link
        href={getDashboardPath(user.role)}
        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
      >
        <LayoutDashboard size={16} />
        Dashboard
      </Link>

      <form action={logoutAction}>
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </form>
    </div>
  );
}
