"use client";
import { StoreProvider } from "@/lib/store";
import { Lab } from "@/lab/Lab";
import { About, Checkout, Contact, Gyms, Home, NotFound, OrderPage, ProductionSheet, Service, Team } from "./Pages";
import { Crumbs, Listing, ProductPage } from "./Shop";
import { Mine } from "./Mine";
import { CUSTOM, type CustomId } from "@/lib/design";
import { Shell } from "./Shell";
import { PlatformProvider, useT, type Platform } from "./platform";
import { labText } from "./labText";
import type { Route } from "@/lib/routes";

function LabPage({ id }: { id: CustomId }) {
  const { t, l, nl } = useT(), T = labText[l], def = CUSTOM[id], glove = id === "gloves", parts = Object.values(def.parts).map((p) => p[l].toLowerCase()).join(", ");
  return <><div className="labtop"><div className="wrap"><Crumbs items={glove ? [{ label: t.lab }] : [{ label: t.lab, r: { k: "page", id: "lab" } }, { label: def.name[l] }]} /><h1>{T.h1.replace("{x}", def.one[l].replace("Custom ", ""))}</h1><p>{T.intro}</p></div></div><Lab key={id} product={id} />
    <section className="wrap sec cols3"><div><h2>{nl ? "Wat kun je aanpassen?" : "What can you change?"}</h2><p>{nl ? `Elk onderdeel krijgt zijn eigen kleur: ${parts}. Voor de grote vlakken kies je ook de afwerking.` : `Every part gets its own colour: ${parts}. For the large panels you also choose the finish.`}</p></div>
      <div><h2>{nl ? "Naam, vlag en clublogo" : "Name, flag and club logo"}</h2><p>{(nl ? "Plaats naam, vlag, sponsors en clublogo op: " : "Place your name, flag, sponsors and club logo on: ") + Object.values(def.zones).map((z) => z.name[l].toLowerCase()).join(", ") + (nl ? ". We controleren de resolutie voordat je bestelt." : ". We check the resolution before you order.")}</p></div>
      <div><h2>{nl ? "Van ontwerp naar productie" : "From design to production"}</h2><p>{nl ? "Bij je bestelling hoort een productiebon met kleurcodes, materialen en de positie van elk logo. Gepersonaliseerde producten hebben een langere levertijd dan standaardmodellen." : "Your order comes with a production sheet listing colour codes, materials and the position of every logo. Custom products take longer to deliver than standard models."}</p></div></section></>;
}
function View({ r }: { r: Route }) {
  switch (r.k) {
    case "home": return <Home />;
    case "col": return <Listing id={r.id} />;
    case "lab": return <LabPage id={r.id} />;
    case "product": return <ProductPage id={r.id} v={r.v} />;
    case "order": return <OrderPage id={r.id} />;
    case "sheet": return <ProductionSheet id={r.id} />;
    case "page": return { shop: <Listing id="all" />, lab: <LabPage id="gloves" />, about: <About />, gyms: <Gyms />, team: <Team />, contact: <Contact />, service: <Service />, checkout: <Checkout />, mine: <Mine /> }[r.id];
    default: return <NotFound />;
  }
}
export const App = ({ platform }: { platform: Platform }) => <PlatformProvider value={platform}><StoreProvider><Shell><View r={platform.route} /></Shell></StoreProvider></PlatformProvider>;
