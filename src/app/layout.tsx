import type { Metadata } from "next";
import "./globals.css";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "TokenPilot — LLM Cost Optimizer by Meterline",
    template: "%s | TokenPilot",
  },
  description:
    "Audit your monthly LLM API spend across OpenAI, Anthropic, Gemini, Mistral, DeepSeek, and Llama. Get deterministic model downgrade, caching, batch, and routing savings in seconds.",
  openGraph: {
    title: "TokenPilot — LLM Cost Optimizer by Meterline",
    description:
      "Cut monthly LLM API bills by 40–80% with deterministic model tiering, prompt caching, batch APIs, and intelligent routing.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TokenPilot — LLM Cost Optimizer",
    description:
      "Deterministic LLM spend audit across 6 providers. No login required.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 text-zinc-950 antialiased selection:bg-emerald-100 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
