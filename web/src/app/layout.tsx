import "./globals.css"; // first: declares the cascade-layer order

import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Mono, Host_Grotesk } from "next/font/google";
import { Theme } from "@astryxdesign/core/theme";
import { defaultThemeSlug, themes } from "../astryx-themes";
import { LiveBackground } from "@/components/LiveBackground";
import { SnapshotBanner } from "@/components/SnapshotBanner";
import { TopBar } from "@/components/TopBar";

const host = Host_Grotesk({ variable: "--font-host", subsets: ["latin"], weight: ["400", "500"] });
const atkinson = Atkinson_Hyperlegible_Mono({ variable: "--font-atkinson", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Argus: real-time payment fraud detection",
  description:
    "A live, explainable fraud detection system: streaming features, LightGBM, conformal decisions, SHAP reason codes and drift monitoring.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${host.variable} ${atkinson.variable}`}>
      <body>
        <Theme theme={themes[defaultThemeSlug]} mode="dark">
          <LiveBackground />
          <TopBar />
          <main className="container relative z-10 flex flex-col gap-8 pb-16 pt-10"><SnapshotBanner />{children}</main>
          <footer className="container relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule/60 py-6 text-sm text-muted">
            <span>Behind every page: payments flowing through Argus. Blue passed, <span className="text-accent">amber</span> went to an analyst, <span className="text-bad">red</span> was blocked.</span>
            <a className="link" href="https://github.com/iamZaheer01/argus">Source on GitHub</a>
          </footer>
        </Theme>
      </body>
    </html>
  );
}
