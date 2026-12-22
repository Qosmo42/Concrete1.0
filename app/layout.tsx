// app/layout.tsx
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const dana = localFont({
  src: [
    {
      path: "../public/font/DanaFaNum-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/font/DanaFaNum-DemiBold.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-dana",
  display: "swap",
});

export const metadata: Metadata = {
  title: "کوی یار — محله‌ات، آشنا تر از همیشه",
  description:
    "پلتفرمی امن برای همسایگان جهت معامله، مشاوره محلی و اطلاع از اخبار محله و خرید از محله",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl" className={dana.variable}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
