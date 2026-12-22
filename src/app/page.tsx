import { Hero } from "@/components/Hero";
import {
  CtaBanner,
  FeaturedProjects,
  ProcessOverview,
  ServicesIntro,
  StatsBar,
  WhyChooseUs,
} from "@/components/HomeSections";
import { Testimonials } from "@/components/Testimonials";

export default function Home() {
  return (
    <>
      <Hero />
      <StatsBar />
      <ServicesIntro />
      <FeaturedProjects />
      <WhyChooseUs />
      <ProcessOverview />
      <Testimonials />
      <CtaBanner />
    </>
  );
}
