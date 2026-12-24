import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cheat Sheet N5 Jepang & Latihan",
  description:
    "Materi lengkap hiragana dan kosakata N5 Jepang, dilengkapi latihan huruf, kosakata, dan soal AI.",
};

export const viewport: Viewport = {
  themeColor: "#263f73",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
