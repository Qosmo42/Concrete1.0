import type { Metadata } from "next";
import { getCurrentLocale } from "@/lib/i18n-server";
import { generatePageSeo } from "@/lib/seo";
import { PricingClient } from "./pricing-client";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCurrentLocale();
  return generatePageSeo({
    title: "Paket Langganan Membership",
    description:
      "Bandingkan paket Member Gratis, Pro Bulanan, dan Pro Tahunan hemat 20% di LingkarKarya Club.",
    locale,
    pathname: "/langganan",
  });
}

export default function LanggananPage() {
  return <PricingClient />;
}
