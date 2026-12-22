import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Loader2, MapPin, SlidersHorizontal } from "lucide-react";
import type { Attributes, Comparison } from "../../../shared/bintruth";
import { compareCities } from "../lib/bintruth";
import { ITEMS, itemFor } from "../lib/catalog";
import { CitationView } from "../pages/Home";

type Props = { item: string; setItem: (item: string) => void; attributes: Attributes; setAttributes: (attributes: Attributes) => void; onBack: () => void };
export function CompareView({ item, setItem, attributes, setAttributes, onBack }: Props) {
  const [results, setResults] = useState<Comparison[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const definition = itemFor(item);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError("");
    compareCities(item, attributes).then(data => {
      if (!controller.signal.aborted) { setResults(data); setLoading(false); }
    }).catch(reason => { if (!controller.signal.aborted) { setError((reason as Error).message); setLoading(false); } });
    return () => controller.abort();
  }, [item, JSON.stringify(attributes)]);
  function update(key: string, value: string) {
    const next: Record<string, boolean | string | undefined> = { ...attributes };
    if (value === "unknown") delete next[key as keyof Attributes];
    else if (key === "glass_color") next.glass_color = value as Attributes["glass_color"];
    else next[key] = value === "true";
    setAttributes(next as Attributes);
  }
  return <div className="screen compare-screen">
    <button className="text-button back-button" onClick={onBack}><ArrowLeft size={16} /> Back to your answer</button>
    <div className="eyebrow"><span>02</span> ONE OBJECT · THREE CITIES</div>
    <h1>The same box.<br /><em>A different answer.</em></h1>
    <p className="lede">Compare how local rules change the bin. Same item. Same question. Different evidence.</p>
    <section className="compare-filters"><div className="filter-heading"><SlidersHorizontal size={17} /><strong>Set the item details</strong><span>Leave a detail unknown to see what’s needed.</span></div><div className="filter-row"><label className="field-group"><span>Item</span><select value={item} onChange={event => { setItem(event.target.value); setAttributes({}); }}>{ITEMS.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>{definition?.attributes.map(attribute => <label className="field-group" key={attribute}><span>{attribute === "soiled" ? "Dirty or greasy?" : attribute === "has_cap_or_lid" ? "Cap or lid?" : "Glass colour"}</span><select value={String(attributes[attribute] ?? "unknown")} onChange={event => update(attribute, event.target.value)}>{attribute === "glass_color" ? <><option value="unknown">Unknown</option><option value="clear">Clear</option><option value="green">Green</option><option value="brown">Brown</option></> : <><option value="unknown">Unknown</option><option value="true">Yes</option><option value="false">No</option></>}</select></label>)}</div></section>
    <div className="compare-heading"><span className="eyebrow">LOCAL RULE CHECK</span><span>{loading ? "Checking…" : `${results.length} cities compared`}</span></div>
    {loading && <div className="compare-loading" aria-live="polite"><Loader2 size={23} className="spin" /><span>Reading the local rules…</span></div>}
    {error && <div className="compare-error" role="alert"><p>{error}</p><button className="text-button" onClick={() => setAttributes({ ...attributes })}>Try again</button></div>}
    {!loading && !error && <div className="compare-grid">{results.map(city => <article key={city.slug} className="compare-card" style={{ "--bin": city.bin?.color ?? "#64756A" } as React.CSSProperties}><div className="compare-city"><MapPin size={14} /><h2>{city.name}</h2><span className="sample-label">{city.verified ? "Local rules" : "Sample city"}</span></div>{city.status === "ok" && city.bin ? <><div className="compare-bin"><span>{city.bin.label_en}</span><small>{city.bin.label_local}</small></div><p className="compare-instruction">{city.instruction_en}</p><CitationView decision={city} /></> : city.status === "need_info" ? <div className="compare-pending"><span className="question-number">More detail needed</span><strong>{city.ask[0]?.question_en}</strong><p>Set this detail above to get the local answer.</p></div> : <div className="compare-pending"><strong>No checked rule yet</strong><p>This city’s rule book does not cover the item.</p></div>}</article>)}</div>}
    <div className="compare-cta"><span>Not the same everywhere.</span><button onClick={onBack}>Back to my item <ArrowRight size={17} /></button></div>
    <p className="small-copy">Example cities use illustrative wording. Replace their YAML files with verified municipal sources before showing this as official advice.</p>
  </div>;
}
