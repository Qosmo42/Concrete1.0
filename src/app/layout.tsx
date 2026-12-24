import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://ayox.my.id"),
  title: "Ayodele David | Independent Developer",
  description: "Ayodele Ayokunle David builds software, tools and digital experiences. Based in Delta State, Nigeria.",
  applicationName: "Ayodele David Portfolio",
  openGraph: {
    title: "Ayodele David | Independent Developer",
    description: "Software, experiments and things built on the internet.",
    type: "website",
    locale: "en_NG",
    url: "https://ayox.my.id"
  },
  twitter: {
    card: "summary_large_image",
    title: "Ayodele David | Independent Developer",
    description: "Software, experiments and things built on the internet."
  },
  robots: { index: true, follow: true }
};

export const viewport: Viewport = {
  themeColor: "#10110f",
  colorScheme: "dark"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}