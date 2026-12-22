import type { Content, Credential, Experience, Expertise, Project, Social } from "@/lib/content";

// Dipakai halaman utama dan pratinjau di dashboard admin, agar keduanya selalu sama.

const pad2 = (index: number) => String(index + 1).padStart(2, "0");

function Tags({ items }: { items: string[] }) {
  return <div className="tags">{items.map((tag, index) => <span key={index}>{tag}</span>)}</div>;
}

export function HeroCopy({ hero }: { hero: Content["hero"] }) {
  return (
    <div className="hero-copy">
      <p className="eyebrow"><span className="status-dot" /> OPEN TO PROFESSIONAL CONNECTIONS</p>
      <h1>{hero.title} <em>{hero.titleEmphasis}</em></h1>
      <p className="hero-lead">{hero.lead}</p>
      <div className="hero-actions"><a className="button button-dark" href="#projects">Explore my work <span>↗</span></a><a className="text-link" href="#contact">Let&apos;s connect <span>→</span></a></div>
      <div className="hero-meta">{hero.meta.map((item, index) => <span key={index}>{item}</span>)}</div>
    </div>
  );
}

export function ExpertiseCard({ item, index }: { item: Expertise; index: number }) {
  return (
    <article className="expertise-card">
      <span className="card-number">{pad2(index)}</span>
      <div className="card-icon">{item.icon}</div>
      <h3>{item.title}</h3>
      <p>{item.description}</p>
      <Tags items={item.tags} />
    </article>
  );
}

export function ProjectCard({ project, index }: { project: Project; index: number }) {
  return (
    <article className="project-card">
      <div className="project-index">{pad2(index)}</div>
      <div className="project-main">
        <p className="project-type">{project.type}</p>
        <h3>{project.title}</h3>
        <p>{project.description}</p>
        <Tags items={project.tags} />
      </div>
      <div className="project-arrow">↗</div>
    </article>
  );
}

export function TimelineItem({ item }: { item: Experience }) {
  return (
    <div className="timeline-item">
      <span className="timeline-date">{item.date}</span>
      <div><h3>{item.title}</h3><p className="role">{item.role}</p><p>{item.description}</p></div>
    </div>
  );
}

export function CredentialList({ items }: { items: Credential[] }) {
  return <div className="credential-list">{items.map((item, index) => <div key={index}><span>{pad2(index)}</span><b>{item.title}</b><small>{item.detail}</small></div>)}</div>;
}

export function ContactLinks({ email, socials }: { email: string; socials: Social[] }) {
  return <div className="contact-links"><a href={`mailto:${email}`}>{email} ↗</a>{socials.map((social, index) => <a key={index} href={social.url} target="_blank" rel="noreferrer">{social.title} ↗</a>)}</div>;
}
