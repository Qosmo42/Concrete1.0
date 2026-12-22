import type { ReactNode } from "react";
import "@/ui/fonts";
import "@/ui/styles.css";
import { LOCALES } from "@/lib/i18n";
import { NextHost } from "@/ui/NextHost";
export const generateStaticParams = () => LOCALES.map((locale) => ({ locale }));
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <html lang={locale === "en" ? "en" : "nl"} data-scroll-behavior="smooth"><body>{children}<NextHost /></body></html>;
}
