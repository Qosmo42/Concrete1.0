import { catalogPages, type CatalogPage } from "../data/catalog";
import { assets, site, whatsapp } from "../data/site";
import { Icon } from "./Icons";

const groups: { title: string; kind: CatalogPage["kind"] }[] = [
  { title: "Bakery Products", kind: "Product" },
  { title: "Manufacturing Services", kind: "Service" },
  { title: "Annual Maintenance Checklist", kind: "Maintenance" },
];

export function ProductsPage() {
  return (
    <div>
      <section
        className="relative overflow-hidden bg-navy bg-cover bg-center text-mist"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(27, 31, 75, 0.96), rgba(35, 40, 94, 0.78)), url(${assets.heroOg})`,
        }}
      >
        <div className="site-container py-12 lg:py-16">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-mist/70">
            <a href="/" className="transition-colors hover:text-gold">
              Home
            </a>
            <span aria-hidden="true">/</span>
            <span className="text-gold">Products</span>
          </nav>

          <div className="mt-7 max-w-4xl">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold">PRODUCTS AND SERVICES</p>
            <h1 className="heading-xl mt-3 leading-none text-mist">Bakery trays and technical fabrication</h1>
            <p className="mt-5 max-w-3xl text-[16px] leading-[28px] text-mist/90">
              Explore our aluminium and stainless steel bakery products alongside the in house manufacturing services
              that support every stage of production.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <a href={whatsapp.href} target="_blank" rel="noreferrer" className="btn-gold">
              <img src={assets.whatsapp} alt="" className="h-4 w-4 object-contain" />
              WhatsApp {whatsapp.label}
            </a>
            <a href={site.phoneHref} className="btn-outline border-white text-white hover:bg-white hover:text-navy">
              <Icon name="phone" className="h-4 w-4" />
              Call now
            </a>
          </div>
        </div>
      </section>

      <section className="section-pad bg-white">
        <div className="site-container">
          <div className="rounded-xl border border-slate-200 bg-mist/50 p-6 sm:p-8">
            <p className="text-sm font-bold uppercase tracking-[3px] text-gold-hover">OVERVIEW</p>
            <h2 className="heading-lg mt-2 leading-tight text-navy">One partner for products and fabrication</h2>
            <p className="mt-4 max-w-4xl text-[15px] leading-[27px] text-ink">
              From individual baking trays to complete fabrication runs, we combine skilled workmanship with practical
              project coordination. Each product page explains the options, materials and processes we use.
            </p>
            <a
              href="/catalog/products-services"
              className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-link hover:text-navy"
            >
              Read the full overview
              <Icon name="arrowRight" className="h-4 w-4" />
            </a>
          </div>

          {groups.map((group) => (
            <div key={group.kind} className="mt-12">
              <div className="flex items-center justify-between gap-4">
                <h2 className="heading-lg leading-tight text-navy">{group.title}</h2>
                <span className="hidden text-xs font-bold uppercase tracking-[0.16em] text-gold-hover sm:block">
                  {catalogPages.filter((page) => page.kind === group.kind).length} options
                </span>
              </div>

              <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalogPages
                  .filter((page) => page.kind === group.kind)
                  .map((page) => (
                    <a
                      key={page.slug}
                      href={`/catalog/${page.slug}`}
                      className="card-hover flex flex-col rounded-xl border border-slate-200 bg-white p-6"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-navy text-gold">
                        <Icon name={page.icon} className="h-5 w-5" />
                      </span>
                      <h3 className="mt-4 text-[17px] font-bold leading-snug text-navy">{page.label}</h3>
                      <p className="mt-2 line-clamp-3 text-[13px] leading-[23px] text-ink">{page.intro}</p>
                      <span className="mt-4 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-link">
                        View details
                        <Icon name="arrowRight" className="h-3.5 w-3.5" />
                      </span>
                    </a>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section-pad bg-navy-deep text-white">
        <div className="site-container text-center">
          <p className="text-sm font-bold uppercase tracking-[3px] text-gold">REQUEST A QUOTATION</p>
          <h2 className="heading-lg mt-3 leading-tight text-mist">Tell us what you need and we will recommend the right option.</h2>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href={site.bookingUrl} className="btn-gold">
              <Icon name="calendar" className="h-4 w-4" />
              Booking now
            </a>
            <a href={whatsapp.href} target="_blank" rel="noreferrer" className="btn-outline border-white text-white hover:bg-white hover:text-navy">
              <img src={assets.whatsapp} alt="" className="h-4 w-4 object-contain" />
              WhatsApp
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
