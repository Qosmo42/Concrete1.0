const whatsapp = "https://wa.me/2348104344584";

const services = [
  {
    number: "01",
    title: "Data & Statistical Analytics",
    description:
      "Turn raw data into meaningful insights. From data cleaning and statistical analysis to visualisation and reporting.",
    tags: ["Data analysis", "Statistical analysis", "Research support"],
  },
  {
    number: "02",
    title: "Website & Software Development",
    description:
      "Build a stronger digital presence with responsive websites and practical software tailored to your needs.",
    tags: ["Business websites", "Web applications", "Custom software"],
  },
  {
    number: "03",
    title: "Business Intelligence & Automation",
    description:
      "Understand your business better, simplify repetitive tasks and make informed decisions with useful digital tools.",
    tags: ["Business dashboards", "Excel automation", "Reporting systems"],
  },
];

const projects = [
  {
    category: "DATA ANALYTICS",
    title: "Statistical Analysis & Reporting",
    description:
      "A demonstration of how raw datasets can be transformed into structured analysis, visualisations and actionable findings.",
    type: "Analytics",
  },
  {
    category: "WEB DEVELOPMENT",
    title: "Small Business Website",
    description:
      "A sample digital storefront designed to help a small business showcase its products and receive customer enquiries.",
    type: "Website",
  },
  {
    category: "BUSINESS INTELLIGENCE",
    title: "Sales & Inventory Dashboard",
    description:
      "A sample dashboard for tracking sales performance, inventory movement and outstanding customer payments.",
    type: "Dashboard",
  },
];

export default function Home() {
  return (
    <>
      <header className="site-header">
        <nav className="nav container" aria-label="Main navigation">
          <a href="#" className="brand" aria-label="Gaius Digital Solutions home">
            <span className="brand-mark">G</span>
            <span>
              <strong>GAIUS</strong>
              <small>DIGITAL SOLUTIONS</small>
            </span>
          </a>

          <div className="nav-links">
            <a href="#services">Services</a>
            <a href="#work">Our Work</a>
            <a href="#about">About</a>
          </div>

          <a className="button button-dark nav-cta" href="#contact">
            Let's talk <span aria-hidden="true">↗</span>
          </a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div className="hero-content">
              <div className="eyebrow">
                <span className="status-dot" />
                TECHNOLOGY · DATA · AUTOMATION
              </div>

              <h1>
                Turning ideas into
                <span className="accent-text"> practical solutions.</span>
              </h1>

              <p className="hero-description">
                We help individuals, researchers and businesses solve
                practical problems through technology, data analytics and
                intelligent automation.
              </p>

              <div className="hero-actions">
                <a
                  className="button button-primary"
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Start a project <span aria-hidden="true">↗</span>
                </a>

                <a className="text-link" href="#services">
                  Explore our services <span aria-hidden="true">↓</span>
                </a>
              </div>

              <div className="hero-note">
                <span className="note-line" />
                Practical thinking. Thoughtful execution. Useful results.
              </div>
            </div>

            <div className="hero-visual" aria-label="Our three areas of focus">
              <div className="visual-topline">
                <span>WHAT WE DO</span>
                <span>01 — 03</span>
              </div>

              <div className="visual-main">
                <div className="visual-orbit orbit-one" />
                <div className="visual-orbit orbit-two" />
                <div className="visual-center">
                  <span>G</span>
                </div>

                <div className="visual-label label-one">
                  <span className="label-icon">D</span>
                  <span>
                    <strong>DATA</strong>
                    <small>Insights that matter</small>
                  </span>
                </div>

                <div className="visual-label label-two">
                  <span className="label-icon">W</span>
                  <span>
                    <strong>DEVELOPMENT</strong>
                    <small>Digital experiences</small>
                  </span>
                </div>

                <div className="visual-label label-three">
                  <span className="label-icon">A</span>
                  <span>
                    <strong>AUTOMATION</strong>
                    <small>Smarter workflows</small>
                  </span>
                </div>
              </div>

              <div className="visual-footer">
                <span>THINK · BUILD · IMPROVE</span>
                <span className="visual-cross">✳</span>
              </div>
            </div>
          </div>

          <div className="hero-bottom container">
            <span>BUILT AROUND YOUR NEEDS</span>
            <span>FROM PROBLEM TO PRACTICAL SOLUTION</span>
          </div>
        </section>

        <section className="intro-section" id="about">
          <div className="container intro-grid">
            <p className="section-kicker">A PRACTICAL APPROACH</p>
            <div>
              <h2>
                Technology should solve problems, not create more of them.
              </h2>
              <p className="intro-copy">
                Whether you need to understand your data, establish your
                online presence or improve how your business operates, we
                focus on building solutions that are useful, accessible and
                suited to your goals.
              </p>
            </div>
          </div>
        </section>

        <section className="services-section section-padding" id="services">
          <div className="container">
            <div className="section-heading">
              <div>
                <p className="section-kicker">WHAT WE OFFER</p>
                <h2>Solutions for real-world needs.</h2>
              </div>
              <p>
                Three connected service areas. One goal: helping you work
                smarter and achieve more.
              </p>
            </div>

            <div className="services-grid">
              {services.map((service) => (
                <article className="service-card" key={service.number}>
                  <div className="card-top">
                    <span className="card-number">{service.number}</span>
                    <span className="card-arrow" aria-hidden="true">↗</span>
                  </div>

                  <h3>{service.title}</h3>
                  <p>{service.description}</p>

                  <div className="tag-list">
                    {service.tags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>

                  <a
                    className="card-link"
                    href={`${whatsapp}?text=${encodeURIComponent(
                      `Hello, I'm interested in your ${service.title} services.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Discuss this service <span aria-hidden="true">→</span>
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="approach-section section-padding">
          <div className="container approach-grid">
            <div>
              <p className="section-kicker">HOW WE WORK</p>
              <h2>
                Clear thinking.
                <br />
                Structured execution.
              </h2>
              <p className="approach-copy">
                Good solutions start with understanding the problem. We
                work with you to define what you need before deciding how
                best to deliver it.
              </p>
            </div>

            <div className="process-list">
              <div className="process-item">
                <span>01</span>
                <div>
                  <h3>Understand</h3>
                  <p>We discuss your goals, challenges and requirements.</p>
                </div>
              </div>

              <div className="process-item">
                <span>02</span>
                <div>
                  <h3>Plan</h3>
                  <p>We agree on the scope, approach and expected outcome.</p>
                </div>
              </div>

              <div className="process-item">
                <span>03</span>
                <div>
                  <h3>Build & analyse</h3>
                  <p>We develop the solution and keep you informed.</p>
                </div>
              </div>

              <div className="process-item">
                <span>04</span>
                <div>
                  <h3>Deliver</h3>
                  <p>We review the result and hand over the completed work.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="work-section section-padding" id="work">
          <div className="container">
            <div className="section-heading">
              <div>
                <p className="section-kicker">SELECTED WORK</p>
                <h2>What practical solutions look like.</h2>
              </div>
              <p>
                A preview of the kinds of projects and tools we are
                developing.
              </p>
            </div>

            <div className="work-grid">
              {projects.map((project, index) => (
                <article className="work-card" key={project.title}>
                  <div className={`work-art work-art-${index + 1}`}>
                    <span className="work-art-label">{project.type}</span>
                    <span className="work-art-symbol" aria-hidden="true">
                      {["◫", "⌘", "▥"][index]}
                    </span>
                    <span className="work-art-index">
                      0{index + 1}
                    </span>
                  </div>

                  <div className="work-info">
                    <p className="section-kicker">{project.category}</p>
                    <h3>{project.title}</h3>
                    <p>{project.description}</p>
                    <span className="demo-label">
                      Demonstration concept
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="contact-section" id="contact">
          <div className="container contact-inner">
            <p className="section-kicker">HAVE A PROJECT IN MIND?</p>
            <h2>
              Let's work on
              <span> something useful.</span>
            </h2>
            <p>
              Tell us what you are trying to achieve. Let's explore how we
              can help.
            </p>
            <a
              className="button button-light"
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
            >
              Chat with us on WhatsApp <span aria-hidden="true">↗</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-main">
          <a href="#" className="brand footer-brand">
            <span className="brand-mark">G</span>
            <span>
              <strong>GAIUS</strong>
              <small>DIGITAL SOLUTIONS</small>
            </span>
          </a>

          <p>Turning ideas into practical solutions.</p>

          <a href={whatsapp} target="_blank" rel="noopener noreferrer">
            Get in touch ↗
          </a>
        </div>

        <div className="container footer-bottom">
          <span>© 2026 Gaius Digital Solutions.</span>
          <span>Technology · Data · Automation</span>
        </div>
      </footer>
    </>
  );
}
