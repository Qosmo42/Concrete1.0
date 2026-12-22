import React from "react";
import { HomePreloader } from "@/components/HomePreloader";
import { Navbar } from "@/components/Navbar";
import { HeroSection } from "@/components/HeroSection";
import { PartnerStrip } from "@/components/PartnerStrip";
import { CategoryStrip } from "@/components/CategoryStrip";
import { FeaturedSection } from "@/components/FeaturedSection";
import { DepartmentShowcases } from "@/components/DepartmentShowcases";
import { SolutionsSection } from "@/components/SolutionsSection";
import { TrustAndInquirySection } from "@/components/TrustAndInquirySection";
import { Footer } from "@/components/Footer";
import { FloatingWhatsApp } from "@/components/FloatingWhatsApp";

export default function HomePage() {
  return (
    <>
      <HomePreloader />
      <Navbar />
      <main>
        <HeroSection />
        <PartnerStrip />
        <CategoryStrip />
        <FeaturedSection />
        <DepartmentShowcases />
        <SolutionsSection />
        <TrustAndInquirySection />
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  );
}
