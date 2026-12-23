import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Crescent & Co. | Complex Legal Challenges Understood",
    template: "%s | Crescent & Co.",
  },
  description:
    "Crescent & Co. is a modern commercial and private-client law firm delivering strategic counsel, regulatory insight, and resolute representation.",
  openGraph: {
    type: "website",
    locale: "en_GB",
    siteName: "Crescent & Co.",
    title: "Crescent & Co. | Complex Legal Challenges Understood",
    description:
      "Strategic corporate, commercial, real estate, technology, and dispute resolution counsel.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${playfair.variable} ${jakarta.variable}`}>
      <body className="min-h-screen flex flex-col bg-white text-[#001C48]">
        {children}
      </body>
    </html>
  );
}
