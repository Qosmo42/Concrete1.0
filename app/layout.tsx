import type { Metadata, Viewport } from "next";
import { Anek_Latin, Baloo_2, Kalam, Rozha_One } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import { Header } from "@/components/header";
import { StoreProvider } from "@/components/store";
import { buildTheme, themeVars } from "@/lib/theme";
import "./globals.css";

const rozha = Rozha_One({ weight: "400", subsets: ["latin"], variable: "--font-rozha", display: "swap" });
const anek = Anek_Latin({ subsets: ["latin", "latin-ext"], variable: "--font-anek", display: "swap", axes: ["wdth"] });
const baloo = Baloo_2({ subsets: ["latin"], variable: "--font-baloo", display: "swap", preload: false });
const kalam = Kalam({ weight: "400", subsets: ["latin"], variable: "--font-kalam", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "My Glowup Guru", template: "%s | My Glowup Guru" },
  description: "Discover a personal skincare routine shaped around your skin, habits, lifestyle and budget.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Puts the saved theme on the page before the first paint, so it never flashes.
const early = `try{var c=JSON.parse(localStorage.getItem("mgg:css"));if(c){var e=document.documentElement;for(var k in c.vars)e.style.setProperty(k,c.vars[k]);for(var d in c.data)e.dataset[d]=c.data[d]}}catch(e){}`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={[rozha, anek, baloo, kalam].map((f) => f.variable).join(" ")} style={themeVars(buildTheme()) as CSSProperties} data-style="editorial" data-look="neutral" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: early }} />
        <a href="#main" className="skip">Skip to content</a>
        <StoreProvider><Header /><main id="main">{children}</main>
          <footer className="foot"><p className="logo">My Glowup Guru</p><p>General skincare guidance, not medical advice. See a dermatologist for anything painful, sudden or worrying.</p><p>Your answers are saved only in this browser. We use them to build your routine and don't keep a copy.</p></footer>
        </StoreProvider>
      </body>
    </html>
  );
}
