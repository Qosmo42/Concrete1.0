import { Footer, Navbar } from '@/components/layout';
import {
  ArchitectureSection,
  FeaturesSection,
  HeroSection,
  HowItWorksSection,
  PreviewShowcaseSection,
  StatusCtaSection,
} from '@/components/landing';

export function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream-100 text-ink-900">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <PreviewShowcaseSection />
        <ArchitectureSection />
        <StatusCtaSection />
      </main>
      <Footer />
    </div>
  );
}
