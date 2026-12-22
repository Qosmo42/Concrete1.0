import { createRoot } from "react-dom/client";
import { useEffect, useState, type AnchorHTMLAttributes } from "react";
import "@/ui/fonts";
import "@/ui/styles.css";
import { App } from "@/ui/App";
import { meta } from "@/lib/seo";
import { LOCALES, type Locale } from "@/lib/i18n";
import { parse } from "@/lib/routes";
const SEP = "--";
const read = () => { const [l, ...p] = decodeURIComponent(location.hash.slice(1)).split(SEP), ok = (LOCALES as readonly string[]).includes(l); return { locale: (ok ? l : "nl") as Locale, route: !l || ok ? parse(ok ? p : [], (ok ? l : "nl") as Locale) : { k: "404" as const } }; };
const href = (p: string[], l: Locale) => "#" + [l, ...p].join(SEP);
const Link = (p: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a {...p} />;
type Dl = { save: (o: { filename: string; data: Blob }) => Promise<void> };
function Host() {
  const [s, set] = useState(read), [dl, setDl] = useState<Dl | null>(null);
  useEffect(() => { const f = () => set(read()); addEventListener("hashchange", f); void (window as unknown as { claude?: { use: (n: string) => Promise<Dl | null> } }).claude?.use("downloads").then((d) => d && setDl(() => d)).catch(() => {}); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => { document.documentElement.lang = s.locale; document.title = meta(s.route, s.locale).title; }, [s]);
  return <App platform={{ ...s, href, Link, go: (p, l) => { location.hash = href(p, l); }, asset: (p) => p.replace(/\.glb$/, ".json"), shareUrl: null, canPrint: false, save: dl ? async (filename, data) => { await dl.save({ filename, data }).catch(() => {}); } : null }} />;
}
createRoot(document.getElementById("root")!).render(<Host />);
