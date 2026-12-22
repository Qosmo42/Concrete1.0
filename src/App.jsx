import { useState } from 'react';
import AboutSection from './components/AboutSection';
import CodingProfilesSection from './components/CodingProfilesSection';
import ContactSection from './components/ContactSection';
import Footer from './components/Footer';
import HeroSection from './components/HeroSection';
import JourneySection from './components/JourneySection';
import Navbar from './components/Navbar';
import ProjectsSection from './components/ProjectsSection';
import ResumeModal from './components/ResumeModal';
import SkillsSection from './components/SkillsSection';

export default function App() {
  const [resumeOpen, setResumeOpen] = useState(false);

  return (
    <div className="page-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="ambient-backdrop" aria-hidden="true" />
      <div className="grid-overlay" aria-hidden="true" />

      <Navbar onOpenResume={() => setResumeOpen(true)} />

      <main id="main-content">
        <HeroSection />
        <AboutSection />
        <SkillsSection />
        <ProjectsSection />
        <JourneySection />
        <CodingProfilesSection />
        <ContactSection />
      </main>

      <Footer />

      <ResumeModal isOpen={resumeOpen} onClose={() => setResumeOpen(false)} />
    </div>
  );
}
