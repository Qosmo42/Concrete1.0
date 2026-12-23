import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import Script from "next/script";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import DeferredStyles from "@/components/DeferredStyles";
import ScrollToTopWrapper from "@/components/ScrollToTopWrapper";
import StickyActions from "@/components/StickyActions";
import WebVitalsTracker from "@/components/WebVitalsTracker";
import { BRAND_NAME, LOGO_PATH, SITE_URL, SUPPORT_EMAIL } from "@/lib/constants";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-poppins",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: "#f3f4f6",
  viewportFit: "cover",
  interactiveWidget: "resizes-visual",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "VH777 APK Download Pakistan 2026",
    template: "%s | VH777",
  },
  description:
    "VH777 Game APK download for Pakistan. Register, login, deposit with EasyPaisa, JazzCash and PK wallet, and withdraw in PKR. Guide on vh777.org.pk. 18+ only.",
  keywords: [
    "vh777",
    "VH777",
    "VH777 game",
    "VH777 APK",
    "VH777 download",
    "VH777 Pakistan",
    "VH777 login",
    "VH777 register",
    "vh777.org.pk",
  ],
  authors: [{ name: "VH777 Guide" }],
  creator: BRAND_NAME,
  publisher: BRAND_NAME,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
      { url: LOGO_PATH, type: "image/webp", sizes: "512x512" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: "/favicon.ico",
  },
  verification: {
    google: "8a7c21f6e90a89ef",
  },
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: "VH777 APK Download Pakistan 2026",
    description:
      "Download VH777, register or log in, and follow EasyPaisa, JazzCash and PK wallet deposit and withdraw steps.",
    url: SITE_URL,
    siteName: BRAND_NAME,
    locale: "en_PK",
    type: "website",
    images: [
      {
        url: `${SITE_URL}/feature/og-image.webp`,
        width: 1200,
        height: 630,
        alt: "VH777 APK Download Pakistan",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "VH777 APK Download Pakistan 2026",
    description: "VH777 Game guide for Pakistan: download, login, deposit and withdraw.",
    images: [`${SITE_URL}/feature/twitter-card.webp`],
  },
  applicationName: BRAND_NAME,
  category: "Gaming",
  classification: "VH777 Game Guide Pakistan",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={poppins.variable} suppressHydrationWarning>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="geo.region" content="PK" />
        <meta name="geo.placename" content="Pakistan" />
        <link rel="icon" href="/favicon.svg?v=9" type="image/svg+xml" />
        <link rel="icon" href="/favicon.ico?v=9" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=9" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=9" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=9" sizes="180x180" />
        <link rel="shortcut icon" href="/favicon.ico?v=9" />

        <link rel="preconnect" href="https://www.googletagmanager.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />

        <Script id="deferred-manifest" strategy="lazyOnload">
          {`(function(){var l=document.createElement('link');l.rel='manifest';l.href='/manifest.json';document.head.appendChild(l);})();`}
        </Script>
        {typeof process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID === "string" &&
          process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID &&
          !/^G-XXXXXXXXXX$/i.test(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID) && (
            <>
              <Script
                src={`https://www.googletagmanager.com/gtag/js?id=${process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}`}
                strategy="lazyOnload"
              />
              <Script id="google-analytics" strategy="lazyOnload">
                {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}', {
                  page_path: window.location.pathname,
                  send_page_view: false,
                  transport_type: 'beacon'
                });
              `}
              </Script>
            </>
          )}
      </head>
      <body
        className={`${poppins.className} antialiased bg-primary text-ink min-h-screen flex flex-col pb-[calc(6.75rem+env(safe-area-inset-bottom))]`}
        style={{
          minHeight: "100vh",
          backgroundColor: "#f3f4f6",
        }}
        suppressHydrationWarning
      >
        <div className="stars-bg fixed inset-0 z-0 opacity-20"></div>
        <Header />
        <main className="flex-grow relative z-10">{children}</main>
        <DeferredStyles />
        <Footer />
        <StickyActions />
        <ScrollToTopWrapper />
        <WebVitalsTracker />

        <Script
          id="organization-schema"
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              "@id": `${SITE_URL}/#organization`,
              name: BRAND_NAME,
              url: SITE_URL,
              logo: {
                "@type": "ImageObject",
                url: `${SITE_URL}${LOGO_PATH}`,
                width: 512,
                height: 512,
              },
              description:
                "VH777 Pakistan guide for APK download, register, login, EasyPaisa and JazzCash deposits, and PKR withdrawals. Adults 18+.",
              areaServed: { "@type": "Country", name: "Pakistan", alternateName: "PK" },
              contactPoint: {
                "@type": "ContactPoint",
                contactType: "Customer Support",
                email: SUPPORT_EMAIL,
                url: `${SITE_URL}/contact-us`,
                areaServed: "PK",
                availableLanguage: ["English", "Urdu"],
              },
            }),
          }}
        />
      </body>
    </html>
  );
}
