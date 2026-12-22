import type { Metadata } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import "./globals.css";
// Urutannya penting: aturan layar kecil harus terakhir.
import "@/styles/open-maps.css";
import "@/styles/forest.css";
import "@/styles/climate.css";
import "@/styles/open-maps-responsive.css";

const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Alfian Firdaus — Hydrologist & GIS Specialist",
  description:
    "Portfolio of Alfian Firdaus, a Hydrologist and GIS Specialist working across water resources, geospatial analysis, and environmental & social assessment.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${dmSans.variable} ${manrope.variable}`}>
      <body>{children}</body>
    </html>
  );
}
