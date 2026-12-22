import About from "@/components/About";
import Contact from "@/components/Contact";
import Header from "@/components/Header";
import Home from "@/components/Home";
import Projects from "@/components/Projects";
import Skills from "@/components/Skills";
import Stars from "@/components/Stars";

export default function Page() {
  return (
    <main className="relative min-h-screen overflow-clip bg-black">
      <Stars />
      <Header />
      <Home />
      <About />
      <Projects />
      <Skills />
      <Contact />
    </main>
  );
}
