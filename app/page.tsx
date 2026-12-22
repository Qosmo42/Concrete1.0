// app/page.tsx
import { cookies } from "next/headers";
import { Hero } from "@/app/components/sections/hero";
import { StatsBar } from "@/app/components/sections/stats-bar";
import { Features } from "@/app/components/sections/features";
import { HowItWorks } from "@/app/components/sections/how-it-works";
import { Testimonials } from "@/app/components/sections/testimonials";
import { FinalCta } from "@/app/components/sections/final-cta";
import SiteHeader from "./components/sections/site-header";
import { SiteFooter } from "./components/sections/site-footer";
import { authApi } from "@/app/lib/auth";
import { ACCESS_COOKIE } from "@/app/utils/config";
import type { UserResponse } from "@/app/types/auth";

export default async function HomePage() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;

  let user: UserResponse | null = null;

  // اگر توکن وجود داشت، اطلاعات کاربر را واکشی می‌کنیم
  if (accessToken) {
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
      console.error("Failed to fetch user in HomePage:", error);
      user = null;
    }
  }

  return (
    <>
      <SiteHeader user={user} />
      <main>
        <Hero />
        <StatsBar />
        <Features />
        <HowItWorks />
        <Testimonials />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
