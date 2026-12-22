import { COLLECTIONS, inCollection, product } from "./catalog";
import type { Locale } from "./i18n";
import { path, type Route } from "./routes";
import { CUSTOM, poster } from "./design";
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
/** Alleen indexeren als dit uitdrukkelijk aan staat: een demo mag niet met de echte winkel concurreren. */
export const INDEX = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";
export const url = (r: Route, l: Locale) => [SITE, l, ...path(r, l)].join("/");
export function meta(r: Route, l: Locale): { title: string; description: string; image: string } {
  const nl = l === "nl";
  if (r.k === "col") { const c = COLLECTIONS.find((x) => x.id === r.id)!; return { title: `${c.seo[l]} | IIBXNG`, description: `${c.intro[l]} ${nl ? "Bekijk de collectie van IIBXNG, premium boxing uit Rotterdam." : "View the collection by IIBXNG, premium boxing from Rotterdam."}`, image: inCollection(c.id)[0]?.v.image ?? "hero" }; }
  if (r.k === "product") { const p = product(r.id)!, v = p.variants.find((x) => x.id === r.v); return { title: `${p.name}${v ? ` ${v.color[l]}` : ""}, ${p.type[l].toLowerCase()} | IIBXNG`, description: p.blurb[l], image: (v ?? p.variants[0]).image }; }
  if (r.k === "lab") { const c = CUSTOM[r.id], one = c.one[l].replace("Custom ", ""); return nl ? { title: `${c.one.nl} ontwerpen in 3D | IIBXNG`, description: `Ontwerp je eigen ${one}. Kies per onderdeel de kleur, voeg naam, vlag en logo toe en bekijk alles rondom in 3D.`, image: poster(r.id, "black") } : { title: `${c.one.en}, designed by you in 3D | IIBXNG`, description: `Design your own ${one}. Pick colours per part, add a name, flag and logo, and view everything in 3D.`, image: poster(r.id, "black") }; }
  const M: Partial<Record<string, [string, string, string]>> = nl ? {
    shop: ["Shop boksmateriaal en bokskleding | IIBXNG", "Bokshandschoenen, trainingspakken, varsity jackets en T-shirts van IIBXNG uit Rotterdam.", "gloves-gold"], mine: ["Mijn ontwerpen | IIBXNG", "Bekijk, bewerk en bestel je eigen 3D-ontwerpen.", "lab-gold"],
    lab: ["Custom bokshandschoenen ontwerpen in 3D | IIBXNG", "Ontwerp je eigen gepersonaliseerde bokshandschoenen. Kies per onderdeel kleur en afwerking, voeg naam, vlag en logo toe en bekijk alles in 3D.", "lab-gold"], about: ["Over IIBXNG | Warriors Always Overcome A Mountain", "Het verhaal van Ismael Inge en IIBXNG: premium boxing en lifestyle uit Rotterdam, sinds 2018.", "fight-team"],
    gyms: ["Bokstenues en clubkleding voor sportscholen | IIBXNG", "Trainingspakken, wedstrijdtenues en handschoenen met het logo van je sportschool.", "hero"], team: ["Fight Team | IIBXNG", "De vechters die IIBXNG in de ring dragen.", "fight-team"], contact: ["Contact | IIBXNG", "Neem contact op met IIBXNG over bestellingen, maten en eigen ontwerpen.", "hero"], service: ["Klantenservice | IIBXNG", "Antwoord op vragen over verzending, retour, handschoengewicht en custom bestellingen.", "hero"],
  } : {
    shop: ["Shop boxing gear and apparel | IIBXNG", "Boxing gloves, tracksuits, varsity jackets and T-shirts by IIBXNG from Rotterdam.", "gloves-gold"], mine: ["My designs | IIBXNG", "View, edit and order your own 3D designs.", "lab-gold"],
    lab: ["Design custom boxing gloves in 3D | IIBXNG", "Design your own personalised boxing gloves. Pick colour and finish per part, add a name, flag and logo, and view everything in 3D.", "lab-gold"], about: ["About IIBXNG | Warriors Always Overcome A Mountain", "The story of Ismael Inge and IIBXNG: premium boxing and lifestyle from Rotterdam, since 2018.", "fight-team"],
    gyms: ["Boxing teamwear and club kits for gyms | IIBXNG", "Tracksuits, competition kits and gloves with your gym's logo.", "hero"], team: ["Fight Team | IIBXNG", "The fighters who wear IIBXNG in the ring.", "fight-team"], contact: ["Contact | IIBXNG", "Contact IIBXNG about orders, sizes and custom designs.", "hero"], service: ["Customer service | IIBXNG", "Answers about shipping, returns, glove weight and custom orders.", "hero"],
  };
  const m = r.k === "page" ? M[r.id] : undefined;
  return m ? { title: m[0], description: m[1], image: m[2] } : { title: "IIBXNG | Premium boxing & lifestyle", description: nl ? "Bokshandschoenen, trainingspakken en varsity jackets uit Rotterdam. Of ontwerp je eigen handschoen in 3D." : "Boxing gloves, tracksuits and varsity jackets from Rotterdam. Or design your own glove in 3D.", image: "hero" };
}
export function jsonLd(r: Route, l: Locale): object[] {
  const home = { "@type": "ListItem", position: 1, name: "Home", item: url({ k: "home" }, l) }, crumb = (items: { name: string; r: Route }[]) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [home, ...items.map((x, i) => ({ "@type": "ListItem", position: i + 2, name: x.name, item: url(x.r, l) }))] });
  if (r.k === "home") return [{ "@context": "https://schema.org", "@type": "Organization", name: "IIBXNG", url: SITE, slogan: "Warriors Always Overcome A Mountain", foundingDate: "2018", founder: { "@type": "Person", name: "Ismael Inge" }, sameAs: ["https://instagram.com/iibxng_", "https://www.tiktok.com/@iibxng"] }];
  if (r.k === "col") { const c = COLLECTIONS.find((x) => x.id === r.id)!; return [crumb([{ name: c.name[l], r }])]; }
  if (r.k === "product") {
    const p = product(r.id)!, main = COLLECTIONS.find((c) => p.collections.includes(c.id) && c.group !== "main")!;
    return [crumb([{ name: main.name[l], r: { k: "col", id: main.id } }, { name: p.name, r: { k: "product", id: p.id } }]), {
      "@context": "https://schema.org", "@type": "ProductGroup", name: p.name, description: p.blurb[l], brand: { "@type": "Brand", name: "IIBXNG" }, productGroupID: p.id, variesBy: ["https://schema.org/color"],
      hasVariant: p.variants.map((v) => ({ "@type": "Product", sku: `${p.id}-${v.id}`, name: `${p.name}, ${v.color[l]}`, color: v.color[l], image: `${SITE}/img/${v.image}.webp`, offers: { "@type": "Offer", price: (p.cents / 100).toFixed(2), priceCurrency: "EUR", availability: `https://schema.org/${p.inStock ? "InStock" : "OutOfStock"}`, url: url({ k: "product", id: p.id, v: v.id }, l) } })),
    }];
  }
  return r.k === "page" ? [crumb([{ name: meta(r, l).title.split(" | ")[0], r }])] : [];
}
