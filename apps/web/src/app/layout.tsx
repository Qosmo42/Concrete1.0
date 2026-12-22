import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Noto_Sans_TC, JetBrains_Mono } from "next/font/google";
import { AuthProvider } from "@/components/AuthContext";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["400", "500", "600", "700"],
});

const notoSansTC = Noto_Sans_TC({
  subsets: ["latin"],
  variable: "--font-noto-sans-tc",
  weight: ["400", "500", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "港力 HKBarbell | 香港健力選手專屬訓練與比賽平台",
  description:
    "專為香港健力社群而設：SBD 訓練日誌、IPF GL & DOTS 計算器、校準槓片配重、比賽試舉規劃、香港鐵館場地指南、HKWPA 賽事日曆及香港紀錄庫。",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#0d0f12",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-HK"
      className={`${spaceGrotesk.variable} ${notoSansTC.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen antialiased selection:bg-red-600/30 selection:text-white">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
