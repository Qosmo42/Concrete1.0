import type { Metadata, Viewport } from "next";
import { Marcellus, Cormorant_Garamond, Playfair_Display } from "next/font/google";
import "./globals.css";

const display = Marcellus({ subsets: ["latin"], weight: "400", variable: "--font-marcellus" });
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], variable: "--font-cormorant" });
const numerals = Playfair_Display({ subsets: ["latin"], weight: "500", variable: "--font-numerals" });

export const metadata: Metadata = {
  title: "සාජ්ජේ with වාද බයිලා · You Are Invited",
  description: "An Evening of Music & Memories. 26 December 2026, 6:30 PM onwards, Wave Bolgoda.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#100905", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${serif.variable} ${numerals.variable}`}>
      <body>{children}</body>
    </html>
  );
}
