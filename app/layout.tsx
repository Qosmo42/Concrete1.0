import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
});

export const metadata: Metadata = {
  title: {
    default: "Gaius Digital Solutions | Technology, Data & Automation",
    template: "%s | Gaius Digital Solutions",
  },
  description:
    "Practical digital solutions for individuals, researchers and businesses. Explore data analytics, website development and business automation services.",
  applicationName: "Gaius Digital Solutions",
  keywords: [
    "Gaius Digital Solutions",
    "Data Analytics",
    "Statistical Analysis",
    "Website Development",
    "Business Automation",
    "Nigeria",
    "Ibadan",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={geist.variable}>
      <body>{children}</body>
    </html>
  );
}
