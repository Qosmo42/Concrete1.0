import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { generatePageSeo } from "@/lib/seo";
import { LoginClient } from "./login-client";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: "Masuk & Switcher Akun Demo",
    description:
      "Masuk sebagai Tamu, Member Gratis, Pro Bulanan, atau Pro Tahunan untuk mencoba LingkarKarya Club.",
    locale,
    pathname: "/login",
  });
}

export default function LoginPage() {
  return <LoginClient />;
}
