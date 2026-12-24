import type { Metadata } from "next";
import { ExplorerProvider } from "@/hooks/use-explorer";
import "@fontsource-variable/geist";
import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/bodoni-moda/wght-italic.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Noël Atlas | A world of Christmas traditions", template: "%s | Noël Atlas" },
  description: "Discover Christmas traditions in 100 destinations across six continents and collect stamps in your personal Christmas passport.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div id="top" />
        <a href="#main-content" className="skip-link">Skip to content</a>
        <ExplorerProvider>{children}</ExplorerProvider>
      </body>
    </html>
  );
}
