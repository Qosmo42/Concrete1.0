import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Hanken_Grotesk, JetBrains_Mono } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";

const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], display: "swap", axes: ["wdth", "opsz"] });
const body = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["500"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://boyddigitalstudios.com"),
  title: {
    default: "Web Design & Business Apps in Northern Ireland | Boyd Digital Studios",
    template: "%s | Boyd Digital Studios",
  },
  description:
    "Bespoke website design, mobile apps and business management tools for businesses across Northern Ireland.",
  icons: { icon: "/brand/bds-mark.png", apple: "/brand/bds-apple-touch-icon-180.png" },
};

export const viewport: Viewport = { themeColor: "#f7f4fc" };

const motionFlag = `try{if(matchMedia('(prefers-reduced-motion: no-preference)').matches)document.documentElement.classList.add('motion')}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable} ${mono.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: motionFlag }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        {children}
      </body>
    </html>
  );
}
