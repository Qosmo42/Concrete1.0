import type { Metadata } from "next";
import { Inter, IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { SiteProvider } from "./SiteProvider";
import { SITE_URL } from "./site";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
});

// What search engines and link previews (LinkedIn, WhatsApp) show.
// Both spellings of the name are here, so a search in English or Arabic can find the site.
const siteTitle = "Alanood Meshal Alshunaishini | العنود مشعل الشنيشيني – Software Developer";
const siteDescription =
  "Portfolio of Alanood Meshal Alshunaishini (Alanood Meshal, العنود مشعل الشنيشيني), software engineering student at the University of Hail and front-end developer (Next.js, React, TypeScript). الموقع الشخصي للعنود مشعل الشنيشيني، طالبة هندسة برمجيات ومطوّرة واجهات أمامية.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: siteTitle,
  description: siteDescription,
  alternates: { canonical: "/" },
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    url: "/",
    siteName: "Alanood Meshal Alshunaishini",
    type: "profile",
    locale: "en_US",
    alternateLocale: ["ar_SA"],
  },
};

// Runs before the page is painted: applies the saved dark mode, so the page never flashes white.
const themeScript = `(function(){try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${inter.variable} ${plexArabic.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-white text-brand-900 transition-colors dark:bg-brand-950 dark:text-brand-50">
        <SiteProvider>{children}</SiteProvider>
      </body>
    </html>
  );
}
