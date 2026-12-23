import type { Metadata } from "next";
import { Caveat, Instrument_Serif, Plus_Jakarta_Sans } from "next/font/google";
import "./hadana.css";
import { CartProvider } from "@/components/hadana/cart";
import Header from "@/components/hadana/Header";
import Footer from "@/components/hadana/Footer";
import Motion from "@/components/hadana/Motion";

// One modern family for everything: Plus Jakarta Sans — open, wide x-height, reads well large and small.
const sans = Plus_Jakarta_Sans({ variable: "--hd-sans", subsets: ["latin"], display: "swap" });
// Handwritten accent, used sparingly (one hero line).
// Magazine-cover italic for one display word ("collection").
const mag = Instrument_Serif({ variable: "--hd-mag", subsets: ["latin"], weight: "400", style: "normal", display: "swap", preload: false });
const hand = Caveat({ variable: "--hd-hand", subsets: ["latin"], weight: ["600"], display: "swap", preload: false });

export const metadata: Metadata = {
  title: { absolute: "Hadana Store — Fragrances, Purses & Accessories", template: "%s | Hadana Store" },
  description: "The art of essence. Premium fragrances, purses and watches with cash on delivery in Morocco.",
  icons: { icon: "/hadana/site/icon.png" },
};

export default function HadanaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`hd ${sans.variable} ${hand.variable} ${mag.variable}`}>
      <Motion />
      <CartProvider>
        <Header />
        <main>{children}</main>
        <Footer />
      </CartProvider>
    </div>
  );
}
