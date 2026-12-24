import { BoxBuilderSection } from "@/components/box-builder-section";
import { TempoArcDivider } from "@/components/brand-logo";
import { CartSheet } from "@/components/cart-sheet";
import { CheckoutDialog } from "@/components/checkout-dialog";
import { CraftBatchSection } from "@/components/craft-batch-section";
import { Footer } from "@/components/footer";
import { HeroSection } from "@/components/hero-section";
import { MenuSection } from "@/components/menu-section";
import { Navbar } from "@/components/navbar";
import { OutletFaqSection } from "@/components/outlet-faq-section";
import { TestimonialsSection } from "@/components/testimonials-section";

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <MenuSection />
        <TempoArcDivider />
        <BoxBuilderSection />
        <TempoArcDivider />
        <CraftBatchSection />
        <TestimonialsSection />
        <OutletFaqSection />
      </main>
      <Footer />
      <CartSheet />
      <CheckoutDialog />
    </div>
  );
}
