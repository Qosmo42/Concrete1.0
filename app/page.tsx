import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import About from "./components/About";
import Projects from "./components/Projects";
import Experience from "./components/Experience";
import Contact from "./components/Contact";
import { SITE_URL } from "./site";

// Structured data: tells Google this page is about a person, with both spellings of her name
// and links to her LinkedIn and GitHub. It is invisible on the page.
const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Alanood Alshunaishini",
  alternateName: ["Alanood Meshal Alshunaishini", "Alanood Meshal", "العنود مشعل الشنيشيني", "العنود مشعل", "العنود الشنيشيني"],
  url: SITE_URL,
  jobTitle: "Software Developer",
  alumniOf: { "@type": "CollegeOrUniversity", name: "University of Hail" },
  sameAs: ["https://www.linkedin.com/in/alanood-alshunaishni", "https://github.com/alanood-alshunaishni"],
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(person).replace(/</g, "\\u003c") }}
      />
      <Navbar />
      <main>
        <Hero />
        <About />
        <Projects />
        <Experience />
        <Contact />
      </main>
    </>
  );
}
