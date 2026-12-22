// app/(app)/layout.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authApi } from "@/app/lib/auth";
import { AppHeader } from "./app-header";
import { ACCESS_COOKIE } from "@/app/utils/config";
import type { UserResponse } from "@/app/types/auth";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;

  if (!accessToken) {
    redirect("/login");
  }

  let user: UserResponse;
  try {
    const me = await authApi.me(accessToken);
    user = {
      phone: me.phone,
      username: me.username,
      email: me.email ?? "",
      role: me.role as UserResponse["role"],
      is_staff: me.is_staff,
      first_name: me.first_name,
      last_name: me.last_name,
      is_verified: me.is_verified,
    };
  } catch (error) {
    console.log(error);

    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-ink-50">
      <AppHeader initialUser={user} />
      <main className="max-w-6xl mx-auto p-4 sm:p-6">{children}</main>
    </div>
  );
}
