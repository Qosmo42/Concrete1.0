import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { ShopCatalogClient } from "@/components/ShopCatalogClient";
import { Footer } from "@/components/Footer";
import { FloatingWhatsApp } from "@/components/FloatingWhatsApp";

export const metadata: Metadata = {
  title: "Hardware Catalog — Tech Tears Ltd.",
  description:
    "Browse enterprise laptops, printers, 4K displays, networking switches, IP CCTV systems, and UPS power units. Direct WhatsApp inquiry.",
};

export default function ShopPage() {
  return (
    <>
      <Navbar />
      <Suspense
        fallback={
          <div className="mx-auto max-w-[1320px] px-6 py-24 text-sm text-[var(--ink-muted)] lg:px-12">
            Loading catalog...
          </div>
        }
      >
        <ShopCatalogClient />
      </Suspense>
      <Footer />
      <FloatingWhatsApp />
    </>
  );
}
