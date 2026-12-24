import "@fontsource-variable/inter/index.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "./globals.css";
import Script from "next/script";
import { PreferencesProvider } from "@/context/preferences-context";
import { CartProvider } from "@/context/cart-context";
import AppShell from "@/components/layout/app-shell";
import { preferenceStoragePrefix } from "@/config/preferences";

export const metadata = {
  title: "Noqta POS | نقطة",
  description: "Simple sales. Smarter business. | مبيعات أسهل، وإدارة أذكى.",
  applicationName: "Noqta POS",
  icons: { icon: "/icon.svg" },
};

const themeInitialization = `(()=>{let mode;try{mode=localStorage.getItem('${preferenceStoragePrefix}theme')}catch{}const dark=mode==='dark'||(mode!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light';if(dark)document.documentElement.classList.add('dark')})()`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <Script id="noqta-theme-init" strategy="beforeInteractive">
          {themeInitialization}
        </Script>
      </head>
      <body className="min-h-dvh bg-background font-sans antialiased">
        <PreferencesProvider>
          <CartProvider>
            <AppShell>{children}</AppShell>
          </CartProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}
