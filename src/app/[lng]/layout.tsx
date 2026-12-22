import type { Metadata } from "next";
import { Geist } from "next/font/google";
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import { env } from "@/config/env";
import { siteConfig } from "@/config/site";
import { generateI18nStaticParams, getLanguage, getT } from "@/i18n/server";
import { TranslationsProvider } from "@/i18n/translations-provider";
import { ThemeProvider } from "@/providers/theme-provider";
import "../globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export function generateStaticParams() {
  return generateI18nStaticParams();
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();

  return {
    metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
    title: { default: siteConfig.name, template: `%s | ${siteConfig.name}` },
    description: t("siteDescription"),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/[lng]">) {
  const lng = await getLanguage();
  const { t } = await getT();

  return (
    // InitColorSchemeScript sets the theme class before React hydrates.
    <html lang={lng} className={geistSans.variable} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col antialiased">
        <InitColorSchemeScript attribute="class" />
        <ThemeProvider>
          <a
            href="#main"
            className="sr-only z-50 bg-background-paper p-3 text-text-primary focus:not-sr-only focus:absolute"
          >
            {t("skipToContent")}
          </a>
          <TranslationsProvider>{children}</TranslationsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
