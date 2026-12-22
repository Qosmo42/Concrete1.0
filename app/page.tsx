import Link from "next/link";
import FieldNotes from "@/components/FieldNotes";
import { ContactLinks, CredentialList, ExpertiseCard, HeroCopy, ProjectCard, TimelineItem } from "@/components/portfolio-items";
import ProjectMap from "@/components/ProjectMap";
import SiteHeader from "@/components/SiteHeader";
import ScrollTextMarquee from "@/components/ui/scroll-text-marquee";
import { getCachedContent } from "@/lib/content-store";

export default async function Home() {
  const { hero, strip, photos, expertise, projects, locations, experience, credentials, email, socials } = await getCachedContent();

  return (
    <>
      <SiteHeader />

      <main>
        <section className="hero section" id="home">
          <HeroCopy hero={hero} />
          <div className="hero-visual">
            <div className="visual-grid" />
            <FieldNotes photos={photos} />
          </div>
        </section>

        <section className="intro-strip" aria-label="Areas of work"><ScrollTextMarquee items={strip} /></section>

        <section className="section" id="about">
          <div className="section-label">01 / ABOUT</div>
          <div className="about-grid">
            <h2>Engineering perspective.<br /><em>Spatial intelligence.</em></h2>
            <div>
              <p className="large-copy">I work at the intersection of water resources engineering, geospatial technology, and environmental assessment.</p>
              <p>My experience spans infrastructure, energy, mining, and water resources projects in Indonesia and Southeast Asia. I use spatial data, technical analysis, and clear communication to support project planning, environmental decision-making, and monitoring.</p>
              <div className="fact-row"><div><b>5+</b><span>Years of experience</span></div><div><b>SEA</b><span>Regional project exposure</span></div><div><b>B.Eng</b><span>Water Resources Engineering</span></div></div>
            </div>
          </div>
        </section>

        <section className="section expertise-section" id="expertise">
          <div className="section-label">02 / EXPERTISE</div>
          <div className="section-heading"><h2>What I <em>bring</em></h2><p>Technical capabilities shaped by practical project delivery.</p></div>
          <div className="expertise-grid">{expertise.map((item, index) => <ExpertiseCard key={index} item={item} index={index} />)}</div>
        </section>

        <section className="section" id="projects">
          <div className="section-label">03 / SELECTED PROJECTS</div>
          <div className="section-heading"><h2>Selected <em>work</em></h2><p>A snapshot of project experience and technical contributions.</p></div>
          <div className="project-list">{projects.map((project, index) => <ProjectCard key={index} project={project} index={index} />)}</div>
          <p className="note">Project summaries are intentionally high-level. Detailed scope, role, dates, and deliverables can be added where disclosure is permitted.</p>
        </section>

        <section className="section map-section" id="project-map">
          <div className="section-label">04 / PROJECT LOCATIONS</div>
          <div className="section-heading"><h2>Work across <em>places</em></h2><p>Explore selected project locations across Indonesia. Select a project to view its information.</p></div>
          <ProjectMap locations={locations} />
        </section>

        <section className="section experience-section" id="experience">
          <div className="section-label">05 / EXPERIENCE &amp; EDUCATION</div>
          <div className="section-heading"><h2>The <em>journey</em></h2><p>Building technical depth through multidisciplinary project work.</p></div>
          <div className="timeline">{experience.map((item, index) => <TimelineItem key={index} item={item} />)}</div>
        </section>

        <section className="credential-band">
          <div><p className="eyebrow">CREDENTIALS</p><h2>Grounded in engineering.<br /><em>Driven by continuous learning.</em></h2></div>
          <CredentialList items={credentials} />
        </section>

        <section className="section contact-section" id="contact">
          <div className="section-label">06 / CONTACT</div>
          <div className="contact-content"><p className="eyebrow">HAVE A PROJECT IN MIND?</p><h2>Let&apos;s make a <em>real impact.</em></h2><p>For professional opportunities, project collaboration, or technical discussions, feel free to get in touch.</p><ContactLinks email={email} socials={socials} /></div>
        </section>
      </main>

      <footer>
        <a className="brand" href="#home">AF<span>.</span></a>
        <span>© 2026 Alfian Firdaus. Built with purpose.</span>
        <Link href="/admin" prefetch={false}>Admin</Link>
        <a href="#home">Back to top ↑</a>
      </footer>
    </>
  );
}
