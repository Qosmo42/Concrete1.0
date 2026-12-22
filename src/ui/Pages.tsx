"use client";
import { useState, type FormEvent } from "react";
import { allItems, COLLECTIONS, MAIL, SHIP_TO } from "@/lib/catalog";
import { money } from "@/lib/i18n";
import { subtotal, unit, useStore, isFree, type Order } from "@/lib/store";
import { check, CUSTOM, CUSTOM_IDS, defOf, dpi, encode, nearest, poster, producible, sizeText, visibleParts } from "@/lib/design";
import { Img, To, useGo, usePlatform, useT } from "./platform";
import { Card, Crumbs, LabBanner } from "./Shop";
import { LineView } from "./Shell";
import { labText } from "./labText";

export function Home() {
  const { t, nl, l } = useT(), items = allItems();
  const tiles: [string, string][] = [["boxing", "gloves-red"], ["apparel", "tracksuit-beige"], ["limited", "varsity-green"]];
  return (<>
    <section className="hero">
      <div className="hero-tx"><h1>Warriors Always Overcome A&nbsp;Mountain.</h1><p>{nl ? "Premium boxing en lifestyle uit Rotterdam. Sinds 2018." : "Premium boxing and lifestyle from Rotterdam. Since 2018."}</p>
        <p className="btns"><To className="btn" r={{ k: "col", id: "gloves" }}>{t.shopBoxing}</To><To className="btn ghost" r={{ k: "page", id: "lab" }}>{t.design}</To></p></div>
      <div className="hero-im"><Img name="hero" eager alt={nl ? "IIBXNG-team in The Tracksuit voor een muurschildering in Rotterdam" : "IIBXNG team wearing The Tracksuit in front of a mural in Rotterdam"} /></div>
    </section>
    <section className="make"><div className="wrap">
      <div className="make-h"><h2>{(nl ? ["Jouw kleuren. ", "Jouw naam. ", "Jouw gear."] : ["Your colours. ", "Your name. ", "Your gear."]).map((x) => <span key={x}>{x}</span>)}</h2><div><p>{nl ? "Ontwerp je eigen bokskleding en equipment in 3D. Kies elk onderdeel, zet je naam, vlag of clublogo erop en bestel precies wat jij wilt dragen." : "Design your own boxing apparel and equipment in 3D. Choose every part, add your name, flag or club logo, and order exactly what you want to wear."}</p><p className="btns"><To className="btn pink" r={{ k: "page", id: "lab" }}>{nl ? "Start met ontwerpen" : "Start designing"}</To><To className="btn ghost" r={{ k: "page", id: "mine" }}>{t.mine}</To></p></div></div>
      <Products />
    </div></section>
    <section className="wrap sec"><div className="sec-h"><h2>{nl ? "Uitgelicht" : "Featured"}</h2></div><div className="grid">{[items[0], items[3], items[5], items[1], items[4], items[6]].map((x) => <Card key={x.p.id + x.v.id} {...x} />)}</div></section>
    <section className="tiles">{tiles.map(([id, im]) => { const c = COLLECTIONS.find((x) => x.id === id)!; return <To key={id} r={{ k: "col", id }}><Img name={im} alt="" /><span><strong>{c.name[l]}</strong>{c.intro[l]}</span></To>; })}</section>
    <section className="wrap sec two"><Img name="tracksuit-campaign" alt={nl ? "The Tracksuit in beige en roze op de Erasmusbrug" : "The Tracksuit in beige and pink on the Erasmus Bridge"} />
      <div><h2>The Tracksuit</h2><p className="lead">{nl ? "Jack en broek, unisex, in twee kleuren. Geschoten op de Erasmusbrug." : "Jacket and trousers, unisex, in two colourways. Shot on the Erasmus Bridge."}</p><p className="lead">{money(12995, l)}</p><To className="btn" r={{ k: "product", id: "the-tracksuit", v: "beige-pink" }}>{nl ? "Bekijk de drop" : "View the drop"}</To></div></section>
    <section className="family"><div className="wrap two"><div><h2>{nl ? "Je bent geen klant. Je bent onderdeel van de IIBXNG Family." : "You are not a customer. You are part of the IIBXNG Family."}</h2><p>{nl ? "Iedereen krijgt in het leven zijn eigen berg om te beklimmen. De vraag is alleen: geef je op, of blijf je klimmen?" : "Everyone gets their own mountain to climb. The only question is: do you give up, or do you keep climbing?"}</p><To className="btn light" r={{ k: "page", id: "about" }}>{t.about}</To></div><Img name="fight-team" alt={nl ? "IIBXNG-bokser met hoofdbescherming en roze bandages in de ring" : "IIBXNG boxer with headgear and pink hand wraps in the ring"} /></div></section>
  </>);
}

/** De vijf producten die je zelf kunt ontwerpen. */
export function Products() {
  const { l, nl } = useT(), look: Record<string, string> = { gloves: "gold", shorts: "black", tracksuit: "beige", shirt: "red", varsity: "green" };
  return <ul className="prods">{CUSTOM_IDS.map((id) => <li key={id}><To r={{ k: "lab", id }}><Img name={poster(id, look[id])} alt="" /><strong>{CUSTOM[id].name[l]}</strong><span>{nl ? "Ontwerpen" : "Design"}</span></To></li>)}</ul>;
}

export function About() {
  const { t, nl } = useT();
  return <div className="wrap page"><Crumbs items={[{ label: t.about }]} /><div className="two top"><div className="prose"><h1>{nl ? "Meer dan een merk. Het is een mindset." : "More than a brand. It is a mindset."}</h1>
    {(nl ? ["IIBXNG staat voor Ismael Inge. Ismael is Nederlands kampioen en Zuid-Nederlands kampioen, en vertegenwoordigt het Surinaams boksteam.", "Vanuit zijn leven als bokser, en de tegenslagen binnen en buiten de ring, ontstond de visie achter het merk: iedereen krijgt zijn eigen berg om te beklimmen.", "Samen met zijn vrouw Melissa Rasmali Inge, en Moreno Adams, die vanuit Suriname betrokken is bij het ontwerp, richtte hij IIBXNG op.", "Sinds 2018 groeide het merk van mondkapjes in coronatijd naar T-shirts, hoodies, petten, trainingspakken, boksaccessoires en limited items."]
      : ["IIBXNG stands for Ismael Inge. Ismael is Dutch champion and South Netherlands champion, and represents the Surinamese boxing team.", "His life as a boxer, and the setbacks inside and outside the ring, shaped the vision behind the brand: everyone gets their own mountain to climb.", "He founded IIBXNG with his wife Melissa Rasmali Inge and Moreno Adams, who works on design from Suriname.", "Since 2018 the brand has grown from face masks during the pandemic to T-shirts, hoodies, caps, tracksuits, boxing accessories and limited items."]).map((x) => <p key={x}>{x}</p>)}
    <p><strong>Warriors Always Overcome A Mountain.</strong></p></div><Img name="tracksuit-campaign" alt="The Tracksuit, Rotterdam" /></div></div>;
}
export function Gyms() {
  const { t, nl } = useT();
  const body = encodeURIComponent(nl ? "Naam sportschool:\nContactpersoon:\nWat wil je laten maken:\nGeschat aantal:\nGewenste datum:\n" : "Gym name:\nContact person:\nWhat would you like made:\nEstimated quantity:\nPreferred date:\n");
  return <div className="wrap page"><Crumbs items={[{ label: t.gyms }]} /><div className="two top"><div className="prose"><h1>{nl ? "Jouw club, jouw tenue" : "Your club, your kit"}</h1><p className="lead">{nl ? "Trainingspakken, wedstrijdtenues en handschoenen met het logo van je sportschool, gecombineerd met IIBXNG." : "Tracksuits, competition kits and gloves with your gym's logo, combined with IIBXNG."}</p>
    <h2>{nl ? "Zo werkt het" : "How it works"}</h2><ol><li>{nl ? "Ontwerp een handschoen in clubkleuren in het Custom Lab en kopieer de ontwerpcode." : "Design a glove in club colours in the Custom Lab and copy the design code."}</li><li>{nl ? "Mail ons de code, je clublogo en het aantal dat je nodig hebt." : "Email us the code, your club logo and the quantity you need."}</li><li>{nl ? "Je krijgt een voorstel op maat." : "You receive a tailored proposal."}</li></ol>
    <p className="btns"><a className="btn" href={`mailto:${MAIL}?subject=${encodeURIComponent(nl ? "Aanvraag sportschool" : "Gym request")}&body=${body}`}>{nl ? "Vraag een voorstel aan" : "Request a proposal"}</a><To className="btn ghost" r={{ k: "page", id: "lab" }}>{t.design}</To></p><p className="small">{MAIL}</p></div><Img name="hero" alt={nl ? "Groep in bijpassende IIBXNG-trainingspakken" : "Group in matching IIBXNG tracksuits"} /></div></div>;
}
export function Team() {
  const { t, nl } = useT();
  return <div className="wrap page"><Crumbs items={[{ label: t.team }]} /><header className="title"><h1>Fight Team</h1><p>{nl ? "De vechters die IIBXNG in de ring dragen." : "The fighters who wear IIBXNG in the ring."}</p></header>
    <section className="two"><Img name="fight-team" alt={nl ? "IIBXNG-bokser in de ring" : "IIBXNG boxer in the ring"} /><div className="prose"><h2>Ismael Inge</h2><p>{nl ? "Bokser en oprichter van IIBXNG." : "Boxer and founder of IIBXNG."}</p><dl className="specs"><div><dt>{nl ? "Titels" : "Titles"}</dt><dd>{nl ? "Nederlands kampioen, Zuid-Nederlands kampioen" : "Dutch champion, South Netherlands champion"}</dd></div><div><dt>{nl ? "Komt uit voor" : "Represents"}</dt><dd>{nl ? "Surinaams boksteam" : "Surinamese boxing team"}</dd></div></dl><p>{nl ? "Andere profielen volgen zodra de atleten hun gegevens en toestemming hebben gegeven." : "Other profiles follow once the athletes have provided their details and consent."}</p></div></section>
    <section className="sec"><h2>{nl ? "Gedragen in en buiten de ring" : "Worn in and out of the ring"}</h2><div className="grid">{allItems().filter((x) => x.p.inStock).slice(1, 4).map((x) => <Card key={x.p.id + x.v.id} {...x} />)}</div></section></div>;
}
export function Contact() {
  const { t, nl } = useT();
  return <div className="wrap page narrow prose"><Crumbs items={[{ label: t.contact }]} /><h1>{t.contact}</h1><p className="lead">{nl ? "Vraag over een bestelling, maat of eigen ontwerp? Mail ons." : "Question about an order, size or your own design? Email us."}</p><p><a className="btn" href={`mailto:${MAIL}`}>{MAIL}</a></p><p>Instagram: <a href="https://instagram.com/iibxng_" rel="noopener">@iibxng_</a><br />TikTok: <a href="https://www.tiktok.com/@iibxng" rel="noopener">@iibxng</a></p></div>;
}
export const faq = (nl: boolean): [string, string][] => nl ? [
  ["Wanneer wordt mijn bestelling verzonden?", "Besteld voor 23:59, morgen verzonden. Dat geldt voor producten die op voorraad zijn."], ["Wat kost verzending?", "Verzending in Nederland en België is gratis vanaf € 75. Mail ons voor andere landen."], ["Kan ik retourneren?", "Ja, binnen 30 dagen en kosteloos."],
  ["Welk gewicht handschoen kies ik?", "12 OZ voor zakwerk, 14 OZ voor allround training en sparring, 16 OZ voor zware sparring. Twijfel je? Mail ons."], ["Hoe lang duurt een custom handschoen?", "Langer dan een standaardproduct, omdat hij speciaal voor jou wordt gemaakt. Je krijgt de verwachte leverdatum voordat de productie start."]]
  : [["When will my order ship?", "Ordered before 23:59, shipped tomorrow. This applies to products in stock."], ["What does shipping cost?", "Shipping in the Netherlands and Belgium is free from € 75. Email us for other countries."], ["Can I return my order?", "Yes, free of charge within 30 days."],
  ["Which glove weight should I choose?", "12 OZ for bag work, 14 OZ for all-round training and sparring, 16 OZ for heavy sparring. Not sure? Email us."], ["How long does a custom glove take?", "Longer than a standard product, because it is made especially for you. You get the expected delivery date before production starts."]];
export function Service() {
  const { t, nl } = useT();
  return <div className="wrap page narrow"><Crumbs items={[{ label: t.service }]} /><header className="title"><h1>{t.service}</h1></header>{faq(nl).map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}<p><a className="more" href={`mailto:${MAIL}`}>{MAIL}</a></p></div>;
}

const FIELDS = ["email", "name", "street", "zip", "city"] as const;
const ZIP = { NL: /^[1-9]\d{3}\s?[a-z]{2}$/i, BE: /^[1-9]\d{3}$/ };
const METHODS = ["iDEAL", "PayPal", "Klarna", "Creditcard"];
export function Checkout() {
  const s = useStore(), { t, l } = useT(), go = useGo(), sum = subtotal(s.cart);
  const [v, setV] = useState<Record<string, string>>({ email: "", name: "", street: "", zip: "", city: "", country: "NL" }), [err, setErr] = useState<Record<string, string>>({}), [m, setM] = useState(METHODS[0]), [sim, setSim] = useState(false), [fail, setFail] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    for (const f of FIELDS) if (!v[f].trim()) x[f] = t.required;
    if (!x.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) x.email = t.badMail;
    if (!x.zip && !ZIP[v.country as "NL" | "BE"].test(v.zip.trim())) x.zip = t.badZip;
    setErr(x); const bad = FIELDS.find((f) => x[f]);
    if (bad) document.getElementById("c-" + bad)?.focus(); else { setFail(false); setSim(true); scrollTo(0, 0); }
  };
  if (s.ready && !s.cart.length) return <div className="wrap page"><div className="soon"><h1>{t.checkout}</h1><p>{t.emptyCart}</p><To className="btn" r={{ k: "col", id: "gloves" }}>{t.toShop}</To></div></div>;
  if (sim) return <div className="wrap page"><div className="soon"><h1>{t.simT.replace("{x}", m)}</h1><p>{t.simP}</p><p className="lead">{money(sum, l)}</p><p className="btns"><button className="btn" onClick={() => go({ k: "order", id: s.place({ method: m, to: { name: v.name, city: v.city, country: v.country } }) })}>{t.simOk}</button><button className="btn ghost" onClick={() => { setSim(false); setFail(true); }}>{t.simNo}</button></p></div></div>;
  return (
    <div className="wrap page"><h1 className="h-page">{t.checkout}</h1><p className="note">{t.payNote}</p>{fail && <p className="err" role="alert">{t.payFail}</p>}
      <div className="co"><form onSubmit={submit} noValidate>
        <div className="row"><h2>{t.contactD}</h2><button type="button" className="link" onClick={() => { setV({ email: "test@example.com", name: "Test Bokser", street: "Teststraat 18", zip: "3011 AA", city: "Rotterdam", country: "NL" }); setErr({}); }}>{t.fill}</button></div>
        <div className="fields">{FIELDS.map((f) => <label key={f} className={f}>{t[f]}<input id={"c-" + f} type={f === "email" ? "email" : "text"} value={v[f]} aria-invalid={!!err[f]} aria-describedby={err[f] ? "e-" + f : undefined} onChange={(e) => { setV({ ...v, [f]: e.target.value }); if (err[f]) setErr({ ...err, [f]: "" }); }} />{err[f] && <span className="err" id={"e-" + f}>{err[f]}</span>}</label>)}
          <label className="country">{t.country}<select id="c-country" value={v.country} onChange={(e) => setV({ ...v, country: e.target.value })}>{SHIP_TO.map((c) => <option key={c} value={c}>{t[c]}</option>)}</select><span className="small">{t.otherC}</span></label></div>
        <fieldset><legend>{t.pay}</legend><div className="opts">{METHODS.map((x) => <label key={x} className="sz"><input type="radio" name="pay" checked={m === x} onChange={() => setM(x)} /><span>{x}</span></label>)}</div></fieldset>
        <button className="btn wide">{t.place}</button></form>
        <aside><ul className="lines">{s.cart.map((x) => <LineView key={x.key} line={x} />)}</ul><p className="row"><span>{t.subtotal}</span><span>{money(sum, l)}</span></p><p className="row"><span>{t.shipping}</span><span>{isFree(sum) ? t.free : MAIL}</span></p><p className="row total"><span>{t.total} <small>{t.vat}</small></span><span>{money(sum, l)}</span></p></aside></div></div>
  );
}

const STEPS = { nl: ["Bestelling ontvangen", "Betaling bevestigd", "Ontwerp gecontroleerd", "Goedgekeurd voor productie", "In productie", "Kwaliteitscontrole", "Gereed voor verzending", "Verzonden", "Geleverd"], en: ["Order received", "Payment confirmed", "Design checked", "Approved for production", "In production", "Quality control", "Ready to ship", "Shipped", "Delivered"] };
export function OrderPage({ id }: { id: string }) {
  const s = useStore(), { t, l, nl } = useT(), o = s.orders.find((x) => x.id === id);
  if (!o) return <div className="wrap page"><div className="soon"><p>{s.ready ? t.notFoundOrder : ""}</p></div></div>;
  const custom = o.lines.some((x) => x.kind === "custom"), steps = STEPS[l].filter((_, i) => custom || ![2, 3, 4, 5].includes(i));
  return <div className="wrap page"><header className="title"><h1>{t.orderT}</h1><p>{t.orderNo}: <strong>{o.id}</strong></p></header><div className="co"><section><h2>{t.status}</h2><ol className="track">{steps.map((x, i) => <li key={x} className={i <= o.step ? "done" : ""} aria-current={i === o.step ? "step" : undefined}>{x}{i === o.step && " (test)"}</li>)}</ol>
    {custom && <><p>{nl ? "Bij deze bestelling is automatisch een productiebon gemaakt. Hij is niet naar een fabrikant gestuurd." : "A production sheet was created automatically for this order. It has not been sent to a manufacturer."}</p><To className="btn" r={{ k: "sheet", id: o.id }}>{t.sheet}</To></>}</section>
    <aside><ul className="lines">{o.lines.map((x) => <LineView key={x.key} line={x} edit={false} />)}</ul><p className="row total"><span>{t.total} <small>{t.vat}</small></span><span>{money(o.total, l)}</span></p><p className="small">{o.method}, {o.to.name}, {o.to.city}</p></aside></div></div>;
}
export function ProductionSheet({ id }: { id: string }) {
  const s = useStore(), o: Order | undefined = s.orders.find((x) => x.id === id), { l, t, nl } = useT(), { canPrint } = usePlatform(), T = labText[l];
  if (!o) return <div className="wrap page"><div className="soon"><p>{s.ready ? t.notFoundOrder : ""}</p></div></div>;
  return <div className="wrap page bon"><div className="noprint row"><To className="more" r={{ k: "order", id }}>{nl ? "Terug naar bestelling" : "Back to order"}</To>{canPrint && <button className="btn ghost" onClick={() => print()}>{nl ? "Afdrukken" : "Print"}</button>}</div>
    {o.lines.flatMap((x, i) => x.kind !== "custom" ? [] : [x.design].map((d) => { const iss = check(d), def = defOf(d), glove = d.product === "gloves", VN = glove ? T.views : T.views2, cm = (n: number) => n.toFixed(1).replace(".", nl ? "," : "."); return <article key={x.key}>
      <header className="row"><h1>{nl ? "Productiebon" : "Production sheet"}</h1><p>{o.id}-{i + 1}<br />{new Date(o.at).toLocaleDateString(nl ? "nl-NL" : "en-GB")}</p></header>
      <p className="note">{nl ? "Testbon, niet verzonden. Kleuren, maten en drukposities zijn gebaseerd op een demomodel en moeten door de fabrikant worden bevestigd." : "Test sheet, not sent. Colours, dimensions and print positions are based on a demo model and must be confirmed by the manufacturer."}</p>
      <div className="views">{(["front", "thumb", "back"] as const).map((v) => x.views[v] && <figure key={v}><img src={x.views[v]} alt={VN[v]} />{/* eslint-disable-line @next/next/no-img-element */}<figcaption>{VN[v]}</figcaption></figure>)}</div>
      <dl className="specs cols"><div><dt>Product</dt><dd>{def.one[l]}: {d.name || "-"}</dd></div><div><dt>{nl ? "Aantal" : "Quantity"}</dt><dd>{x.qty}{glove ? (nl ? " paar" : x.qty === 1 ? " pair" : " pairs") : ""}</dd></div><div><dt>{glove ? t.weight : t.size}</dt><dd>{sizeText(d, l)}</dd></div>{glove && <div><dt>{T.closure}</dt><dd>{T[d.closure]}</dd></div>}<div><dt>{T.material}</dt><dd>{def.materials[d.material][l]}</dd></div><div><dt>{nl ? "Leverdatum" : "Delivery date"}</dt><dd>{nl ? "Nog te bepalen met fabrikant" : "To be agreed with manufacturer"}</dd></div></dl>
      <h2>{T.tabs.colors}</h2><div className="scroll"><table><thead><tr><th>{T.part}</th><th>HEX</th><th>{nl ? "Paletcode" : "Palette code"}</th><th>{T.finish}</th></tr></thead><tbody>{visibleParts(d).map((p) => { const q = d.parts[p], n = nearest(q.hex); return <tr key={p}><td>{def.parts[p][l]}</td><td><i className="dot" style={{ background: q.hex }} />{q.hex.toUpperCase()}</td><td>{producible(q.hex) ? n.code : (nl ? "Vrije kleur, dichtstbij " : "Free colour, closest ") + n.code}</td><td>{def.fin.includes(p) ? def.finName?.[q.finish]?.[l] ?? T.fin[q.finish] : "-"}</td></tr>; })}</tbody></table></div>
      <h2>{T.tabs.print}</h2>{d.els.length ? <div className="scroll"><table><thead><tr><th>Element</th><th>Zone</th><th>{nl ? "Breedte" : "Width"}</th><th>{nl ? "Uit midden (x, y)" : "From centre (x, y)"}</th><th>{nl ? "Rotatie" : "Rotation"}</th><th>{nl ? "Bestand of kleur" : "File or colour"}</th></tr></thead><tbody>{d.els.map((e) => { const zn = def.zones[e.zone], z = zn.cm; return <tr key={e.id}><td>{T.kinds[e.kind]}{e.text ? `: “${e.text}” (${e.font})` : e.flag ? `: ${e.flag.toUpperCase()}` : ""}</td><td>{zn.name[l]}</td><td>{cm(e.scale * z)} cm</td><td>{cm(e.x * z)}, {cm(e.y * z * (zn.aspect ?? 1))} cm</td><td>{Math.round(e.rot)}°</td><td>{e.image ? `${e.image.name}, ${e.image.w}×${e.image.h} px${isFinite(dpi(e, z)) ? `, ${dpi(e, z)} dpi` : ""}` : e.kind === "flag" ? "SVG" : e.color.toUpperCase()}</td></tr>; })}</tbody></table></div> : <p>-</p>}
      <h2>{nl ? "Instructies en controle" : "Instructions and checks"}</h2><p>{d.notes || (nl ? "Geen aanvullende instructies." : "No additional instructions.")}</p>{iss.length > 0 && <ul>{iss.map((q, k) => <li key={k}>{T.issue(q, def)}</li>)}</ul>}
      <p className="small code">{nl ? "Ontwerpcode" : "Design code"}: {encode(d)}</p><p className="small">{nl ? "Voorbeeldprijs per stuk of paar" : "Sample price per item or pair"}: {money(unit(x), l)}</p></article>; }))}</div>;
}
export function NotFound() { const { t } = useT(); return <div className="wrap page"><div className="soon"><h1>404</h1><p>{t.notFound}</p><To className="btn" r={{ k: "home" }}>{t.home}</To></div><LabBanner /></div>; }
