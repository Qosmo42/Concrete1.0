import { catalogPages, type CatalogPage as CatalogPageData, type CatalogSection } from "../data/catalog";
import { site, whatsapp } from "../data/site";
import { Icon } from "./Icons";

function SectionCard({ section }: { section: CatalogSection }) {
  return (
    <div className="flex h-full flex-col justify-center rounded-lg border border-slate-200 bg-white p-6">
      <h3 className="text-[12px] font-bold uppercase tracking-[0.14em] text-gold-hover">{section.title}</h3>
      {section.text && <p className="mt-3 text-[15px] leading-7 text-ink">{section.text}</p>}
      <ul className="mt-4 grid gap-2.5">
        {section.items.map((item) => (
          <li key={item} className="flex items-start gap-3 text-[14px] leading-6 text-ink">
            <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-gold-hover" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CatalogPage({ page }: { page: CatalogPageData }) {
  const related = catalogPages
    .filter((item) => item.kind === page.kind && item.slug !== page.slug)
    .slice(0, 4);
  const hasSections = Boolean(page.sections?.length);
  const hasSectionImages = Boolean(page.sections?.every((section) => section.image));

  return (
    <div>
      <section className="bg-navy section-pad text-mist">
        <div className="site-container max-w-4xl">
          <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-gold hover:text-white">
            <Icon name="arrowRight" className="h-4 w-4 rotate-180" />
            Back to home
          </a>
          <p className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-gold">{page.kind}</p>
          <h1 className="heading-xl mt-3 text-mist">{page.title}</h1>
          <p className="mt-6 max-w-3xl text-[16px] leading-[28px] text-mist/90">{page.intro}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={whatsapp.href} target="_blank" rel="noreferrer" className="btn-gold">
              <Icon name="phone" className="h-4 w-4" />
              WhatsApp {whatsapp.label}
            </a>
            <a href={site.phoneHref} className="btn-outline border-white text-white hover:bg-white hover:text-navy">
              Call now
            </a>
          </div>
        </div>
      </section>

      <section className="section-pad">
        <div className="site-container max-w-5xl">
          <div className="flex items-start gap-4" data-reveal>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-mist text-navy">
              <Icon name={page.icon} className="h-7 w-7" />
            </div>
            <div>
              <h2 className="heading-md">What we provide</h2>
              <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink">
                {hasSections
                  ? "A practical breakdown of what we check, what we clean and how the work is carried out."
                  : "The core options and capabilities included in this service."}
              </p>
            </div>
          </div>

          {page.image && (
            <div
              className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-mist"
              data-reveal
            >
              <img
                src={page.image}
                alt={page.imageAlt ?? ""}
                loading="lazy"
                className="h-[220px] w-full object-cover sm:h-[300px] md:h-[360px]"
              />
            </div>
          )}

          {hasSections ? (
            hasSectionImages ? (
              <div className="mt-8 space-y-8 md:space-y-10">
                {page.sections!.map((section, index) => (
                  <div key={section.title} className="grid gap-5 md:grid-cols-2 md:items-stretch md:gap-6">
                    <div
                      className={`self-center overflow-hidden rounded-xl border border-slate-200 bg-mist md:h-[360px] ${
                        index % 2 === 1 ? "md:order-2" : ""
                      }`}
                      data-reveal
                    >
                      <img
                        src={section.image}
                        alt={section.imageAlt ?? ""}
                        loading="lazy"
                        className="h-auto w-full object-cover md:h-full"
                      />
                    </div>
                    <div data-reveal>
                      <SectionCard section={section} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                {page.sections!.map((section) => (
                  <div key={section.title} data-reveal>
                    <SectionCard section={section} />
                  </div>
                ))}
              </div>
            )
          ) : (
            <ul className="mt-8 grid gap-3 sm:grid-cols-2" data-reveal>
              {page.bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-3 text-[15px] leading-7 text-ink">
                  <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-gold-hover" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section className="section-pad bg-mist">
          <div className="site-container max-w-5xl">
            <h2 className="heading-md">Explore more</h2>
            <div className="mt-5 flex flex-wrap gap-3">
              {related.map((item) => (
                <a
                  key={item.slug}
                  href={`/catalog/${item.slug}`}
                  className="rounded border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-navy transition-colors hover:border-gold-hover hover:text-gold-hover"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
