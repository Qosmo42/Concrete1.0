"use client";

import * as React from "react";
import { MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { CartProvider } from "@/context/cart-context";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider
        attribute="class"
        defaultTheme="light"
        enableSystem={false}
        disableTransitionOnChange
      >
        <CartProvider>
          {children}
          <Toaster position="bottom-left" duration={3000} />
        </CartProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
