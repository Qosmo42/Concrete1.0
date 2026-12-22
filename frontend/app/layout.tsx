import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MiniLLM — a language model built from scratch",
  description: "Educational Transformer language model with tool calling, trained locally.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
