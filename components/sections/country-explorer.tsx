"use client";
import Image from "next/image";
import { ArrowDown, ArrowUpRight, Check, Search, Shuffle, Sparkle } from "lucide-react";
import { useState } from "react";
import { continents, editorialCountries } from "@/lib/countries";
import { photoBySlug } from "@/lib/photos";
import { useExplorer } from "@/hooks/use-explorer";

const allRegions = "All destinations";
const regions = [allRegions, ...continents];
const pageSize = 12;

function searchable(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function CountryExplorer() {
  const [region, setRegion] = useState(allRegions);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const { open, surprise, visited } = useExplorer();
  const search = searchable(query.trim());
  const results = editorialCountries.filter(c => (
    (region === allRegions || c.continent === region)
    && [c.name, c.place ?? "", c.continent, c.greeting, c.headline].some(label => searchable(label).includes(search))
  ));
  const visible = results.slice(0, limit);
  return <section id="explore" className="paper explore-section" aria-labelledby="explore-title"><div className="content-width">
    <div className="intro"><p className="eyebrow"><Sparkle size={13} fill="currentColor"/> The postcard collection</p><h2 id="explore-title">Christmas, <em>beyond borders.</em></h2><p>Explore festive traditions from every corner of the world.</p></div>
    <div className="filters">
      <div className="region-filters" aria-label="Filter by continent">{regions.map(name => <button key={name} aria-pressed={region === name} onClick={() => { setRegion(name); setLimit(pageSize); }}>{name}</button>)}</div>
      <div className="search-tools"><label className="search"><Search size={17}/><span className="sr-only">Search destinations</span><input type="search" placeholder="Search places or countries" value={query} onChange={e => { setQuery(e.target.value); setLimit(pageSize); }}/></label><button aria-label="Random destination" title="Random destination" onClick={surprise}><Shuffle size={17}/></button></div>
    </div>
    <p className="result-count" aria-live="polite">{visible.length} of {results.length} destinations</p>
    {visible.length > 0 ? <div className="postcards">{visible.map(c => <article className="postcard" key={c.slug}>
      <button onClick={() => open(c)} aria-label={`Explore ${c.name}`}>
        <div className="postcard-image"><Image alt={photoBySlug[c.slug].alt} src={`/images/${c.slug}.webp`} fill sizes="(max-width: 500px) 95vw, (max-width: 860px) 48vw, 33vw"/>{visited.includes(c.slug) && <span className="stamp-badge"><Check size={13}/> Stamped</span>}</div>
        <div className="postcard-copy"><div><p className="eyebrow"><Image src={`/flags/${c.countryCode.toLowerCase()}.svg`} width={20} height={15} alt=""/>{c.continent}</p><h3>{c.name}</h3><p>{c.headline}</p></div><span className="postcard-arrow"><ArrowUpRight size={20}/></span></div>
      </button>
    </article>)}</div> : <div className="empty"><h3>No destinations found</h3><p>Try another search or choose a different region.</p><button className="button paper-button" onClick={() => { setRegion(allRegions); setQuery(""); setLimit(pageSize); }}>Reset filters</button></div>}
    {visible.length < results.length && <div className="more"><button className="button paper-button" onClick={() => setLimit(count => count + pageSize)}>Show {Math.min(pageSize, results.length - visible.length)} more destinations <ArrowDown size={16}/></button></div>}
  </div></section>;
}
