"use client";

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUpRight, Github, Linkedin, MoveUpRight } from "lucide-react";

const HeroScene = dynamic(() => import("@/components/hero-scene"), {
  ssr: false,
  loading: () => <div className="scene-fallback" aria-hidden="true" />
});

const projects = [
  {
    number: "01",
    name: "Lintel",
    type: "Debate infrastructure",
    description: "A tournament management and tabulation platform built to make running debates less dependent on spreadsheets and manual admin.",
    stack: ["Next.js", "TypeScript", "PostgreSQL", "Paystack"],
    href: "https://github.com/ayoistooslick/lintel",
    featured: true
  },
  {
    number: "02",
    name: "PlainScript",
    type: "Programming language",
    description: "A small language and learning ecosystem, with its own syntax, documentation and playground.",
    stack: ["Language design", "JavaScript", "Tooling"],
    href: "https://github.com/ayoistooslick/plainscript"
  },
  {
    number: "03",
    name: "PALIM",
    type: "Learning experience",
    description: "A Nigerian exam-preparation app shaped like a game, turning topic practice into a world of levels, characters and progress.",
    stack: ["Godot", "Android", "Supabase"]
  },
  {
    number: "04",
    name: "Deyra",
    type: "Discovery platform",
    description: "A lightweight way to discover people and services, with public profiles and a focus on useful local connections.",
    stack: ["Web", "Product design"]
  },
  {
    number: "05",
    name: "Oru",
    type: "Android project",
    description: "An Android-first product experiment in the wider collection of tools and ideas being built.",
    stack: ["Android", "Product development"]
  }
];

const socials = [
  { label: "GitHub", href: "https://github.com/ayoistooslick", icon: Github },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/ayodele-david-206828445", icon: Linkedin },
  { label: "X", href: "https://x.com/ayoistooslick", icon: MoveUpRight }
];

export default function Home() {
  return (
    <main>
      <div className="grain" aria-hidden="true" />
      <nav className="nav shell">
        <a className="wordmark" href="#top" aria-label="Ayodele David home">ayox<span>.</span></a>
        <div className="nav-links">
          <a href="#work">work</a>
          <a href="#about">about</a>
          <a href="#contact">contact</a>
        </div>
        <a className="availability" href="#contact"><span /> building things</a>
      </nav>

      <section className="hero shell" id="top">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> independent developer <span className="eyebrow-muted">/ warri, nigeria</span></p>
          <h1>i make<br /><span>software</span><br />that does things.</h1>
          <p className="hero-description">i&apos;m ayodele. i build products, developer tools and digital experiences. mostly curious, occasionally stubborn, always shipping.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#work">explore my work <ArrowDown size={16} /></a>
            <a className="text-link" href="https://github.com/ayoistooslick" target="_blank" rel="noreferrer">github profile <ArrowUpRight size={15} /></a>
          </div>
        </div>
        <HeroScene />
        <div className="hero-index"><span>01 / 05</span><span>selected work below</span></div>
      </section>

      <section className="work-section shell section" id="work">
        <div className="section-heading">
          <div><p className="eyebrow">01 — selected work</p><h2>things i&apos;ve<br /><span>put into the world.</span></h2></div>
          <p className="section-note">A few ongoing builds and experiments. Not everything is finished, and that is kind of the point.</p>
        </div>
        <div className="project-list">
          {projects.map((project) => (
            <article className="project" key={project.number}>
              <span className="project-number">{project.number}</span>
              <div className="project-main">
                <div className="project-meta">{project.type}</div>
                <h3>{project.name}</h3>
                <p>{project.description}</p>
                <div className="tags">{project.stack.map((tag) => <span key={tag}>{tag}</span>)}</div>
              </div>
              <div className="project-link">
                {project.href ? <a href={project.href} target="_blank" rel="noreferrer" aria-label={project.name + " on GitHub"}><ArrowUpRight size={22} /></a> : <span className="in-progress">in progress</span>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="about-section section" id="about">
        <div className="shell about-grid">
          <div><p className="eyebrow">02 — a little context</p><h2>curiosity<br />is the <span>runtime.</span></h2></div>
          <div className="about-copy">
            <p>i&apos;m Ayodele Ayokunle David, an independent developer from Warri, Delta State. i like taking messy problems and turning them into software people can actually use.</p>
            <p>my work moves between product engineering, language tooling, education and the occasional experiment that probably started as a late-night idea.</p>
            <div className="toolkit"><span>currently working with</span><div>TypeScript <i /> React <i /> Next.js <i /> Node.js <i /> PostgreSQL <i /> Supabase <i /> Godot <i /> Three.js</div></div>
          </div>
        </div>
      </section>

      <section className="contact-section shell section" id="contact">
        <p className="eyebrow">03 — elsewhere on the internet</p>
        <div className="contact-heading"><h2>have a good<br /><span>one to build?</span></h2><a href="https://github.com/ayoistooslick" className="contact-cta" target="_blank" rel="noreferrer">let&apos;s connect <ArrowUpRight size={19} /></a></div>
        <div className="social-row">{socials.map(({ label, href, icon: Icon }) => <a key={label} href={href} target="_blank" rel="noreferrer"><Icon size={17} /> {label} <ArrowUpRight size={13} /></a>)}</div>
      </section>

      <footer className="footer shell"><span>© {new Date().getFullYear()} ayodele david</span><span>made somewhere in delta state <span className="footer-dot">●</span></span><a href="#top">back to top ↑</a></footer>
    </main>
  );
}