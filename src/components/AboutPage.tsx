import { about, aboutGallery, aboutPage, assets, site, whatsapp } from "../data/site";
import { Icon } from "./Icons";
import { Advantages, Clients, Process, Services } from "./Sections";

export function AboutPage() {
  return (
    <div>
      <section
        className="relative overflow-hidden bg-navy bg-cover bg-center text-mist"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(27, 31, 75, 0.96), rgba(35, 40, 94, 0.78)), url(${assets.heroOg})`,
        }}
      >
        <div className="site-container py-16 lg:py-20">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-mist/70">
            <a href="/" className="transition-colors hover:text-gold">
              Home
            </a>
            <span aria-hidden="true">/</span>
            <span className="text-gold">About Us</span>
          </nav>

          <div className="mt-9 max-w-4xl">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold">{aboutPage.kicker}</p>
            <h1 className="heading-xl mt-3 leading-none text-mist">{aboutPage.title}</h1>
            <p className="mt-6 max-w-3xl text-[16px] leading-[28px] text-mist/90">{aboutPage.text}</p>
          </div>

          <div className="mt-9 flex flex-wrap gap-3">
            <a href={whatsapp.href} target="_blank" rel="noreferrer" className="btn-gold">
              <img src={assets.whatsapp} alt="" className="h-4 w-4 object-contain" />
              WhatsApp {whatsapp.label}
            </a>
            <a href={site.phoneHref} className="btn-outline border-white text-white hover:bg-white hover:text-navy">
              Call now
            </a>
          </div>

          <dl className="mt-12 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {aboutPage.stats.map((stat) => (
              <div key={stat.label} className="rounded-lg border border-white/15 bg-white/[0.07] p-5 backdrop-blur-sm">
                <dt className="text-2xl font-extrabold leading-none text-gold">{stat.value}</dt>
                <dd className="mt-2 text-xs font-semibold leading-5 text-mist/80">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="section-pad bg-white">
        <div className="site-container grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
          <div className="lg:sticky lg:top-44 lg:self-start">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">{about.whoTitle}</p>
            <h2 className="heading-xl mt-3 leading-none text-navy">About Us</h2>
            <div className="mt-5 h-[2px] w-[70px] bg-gold" />
            <div className="mt-8 rounded-xl bg-navy p-6 text-white">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">{about.philosophyLead}</p>
              <p className="mt-3 text-lg font-semibold leading-8 text-mist">“{about.philosophy}”</p>
            </div>
          </div>

          <div>
            {about.whoParagraphs.map((paragraph, index) => (
              <p
                key={paragraph}
                className={`text-[15px] leading-[28px] text-ink ${
                  index === 0 ? "text-[17px] font-semibold leading-[30px] text-navy" : "mt-5"
                }`}
              >
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </section>

      <section className="section-pad bg-mist">
        <div className="site-container">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">FROM OUR WORK</p>
            <h2 className="heading-md mt-3 leading-none text-navy">Skill shown on every project</h2>
            <div className="divider-gold mt-4" />
            <p className="mt-5 text-[15px] leading-[27px] text-ink">
              A look at the fabrication, cladding and technical work our team delivers across Dubai and the UAE.
            </p>
          </div>

          <div className="mt-12 flex flex-wrap justify-center gap-4">
            {aboutGallery.map((item) => (
              <figure
                key={item.title}
                className="w-[calc((100%-1rem)/2)] text-center sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-4rem)/5)]"
              >
                <div className="mx-auto aspect-square overflow-hidden rounded-full border-4 border-white bg-white shadow-md ring-1 ring-slate-200">
                  <img
                    src={item.image}
                    alt={item.title}
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.04]"
                  />
                </div>
                <figcaption className="mt-4 text-sm font-bold leading-5 text-navy">{item.title}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <Services />

      <section className="section-pad bg-navy text-white">
        <div className="site-container">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold">VISION AND MISSION</p>
            <h2 className="heading-xl mt-3 leading-none text-mist">What drives our work</h2>
            <div className="divider-gold mt-5" />
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <article className="rounded-xl border border-white/10 bg-white/[0.04] p-7">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gold/10 text-gold">
                <Icon name="wind" className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-xl font-bold text-white">{about.visionTitle}</h3>
              {about.visionParagraphs.map((paragraph) => (
                <p key={paragraph} className="mt-4 text-[15px] leading-[27px] text-white/80">
                  {paragraph}
                </p>
              ))}
            </article>

            <article className="rounded-xl border border-white/10 bg-white/[0.04] p-7">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gold/10 text-gold">
                <Icon name="shield" className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-xl font-bold text-white">{about.missionTitle}</h3>
              {about.missionParagraphs.map((paragraph) => (
                <p key={paragraph} className="mt-4 text-[15px] leading-[27px] text-white/80">
                  {paragraph}
                </p>
              ))}
            </article>
          </div>
        </div>
      </section>

      <Process />
      <Advantages />
      <Clients />

      <section className="section-pad bg-navy-deep text-white">
        <div className="site-container">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold">CONTACT US</p>
            <h2 className="heading-xl mt-3 leading-none text-mist">{aboutPage.contactTitle}</h2>
            <div className="divider-gold mt-5" />
            <p className="mx-auto mt-5 max-w-3xl text-[15px] leading-[27px] text-white/80">{aboutPage.contactText}</p>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href={whatsapp.href} target="_blank" rel="noreferrer" className="btn-gold">
                <img src={assets.whatsapp} alt="" className="h-4 w-4 object-contain" />
                WhatsApp
              </a>
              <a href={site.phoneHref} className="btn-outline border-white text-white hover:bg-white hover:text-navy">
                <Icon name="phone" className="h-4 w-4" />
                {site.phoneLabel}
              </a>
              <a href={`mailto:${site.email}`} className="btn-outline border-white text-white hover:bg-white hover:text-navy">
                <Icon name="email" className="h-4 w-4" />
                Email us
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
