"use client";
import { Check, ChevronDown, MapPin, Sparkle } from "lucide-react";
import { useState } from "react";
import { alphabeticalCountries, continents } from "@/lib/countries";
import type { Continent, Country } from "@/lib/types";
import { useExplorer } from "@/hooks/use-explorer";
import paths from "@/lib/map-paths.json";

const x = (lon: number) => (lon + 180) * 2.68 + 18;
const y = (lat: number) => (86 - lat) * 3.12 + 12;
const world = { left: 0, top: 0, width: 1000, height: 480 };
const worldWrap = 360 * 2.68;
type MapRegion = Continent | "World";

function project(country: Country, region: MapRegion) {
  const [lon, lat] = country.coordinates;
  return [x(region === "Oceania" && lon < 0 ? lon + 360 : lon), y(lat)] as const;
}

function viewFor(points: readonly (readonly [number, number])[], region: MapRegion) {
  if (region === "World") return world;
  const longitudes = points.map(([lon]) => lon);
  const latitudes = points.map(([, lat]) => lat);
  const left = Math.min(...longitudes);
  const right = Math.max(...longitudes);
  const top = Math.min(...latitudes);
  const bottom = Math.max(...latitudes);
  const ratio = world.width / world.height;
  const width = Math.max(right - left + 52, (bottom - top + 42) * ratio, 180);
  const height = width / ratio;
  return { left: (left + right - width) / 2, top: (top + bottom - height) / 2, width, height };
}

export function WorldMap() {
  const { visited, open } = useExplorer();
  const [region, setRegion] = useState<MapRegion>("World");
  const destinations = alphabeticalCountries.filter(country => region === "World" || country.continent === region);
  const points = destinations.map(country => project(country, region));
  const view = viewFor(points, region);
  return <section className="map-section" id="world-map" aria-labelledby="map-title"><div className="content-width">
    <div className="intro"><p className="eyebrow"><MapPin size={14}/> The world map</p><h2 id="map-title">A world <em>illuminated.</em></h2><p>Follow the lights to find a Christmas story somewhere new.</p></div>
    <div className="world-frame">
      <div className="map-tools">
        <label>Map region <select value={region} onChange={event => setRegion(event.target.value as MapRegion)}>
          {(["World", ...continents] as const).map(option => <option key={option}>{option}</option>)}
        </select></label>
        <span aria-live="polite">{destinations.length} destinations</span>
      </div>
      <div className="world" data-view={region === "World" ? "world" : "region"}>
        <svg viewBox={`${view.left} ${view.top} ${view.width} ${view.height}`} aria-hidden="true">
          <defs><path id="world-outline" d={paths}/></defs>
          <g className="map-grid">
            {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M ${x(i * 30 - 180)} 0 V 480`}/>)}
            {[-45,-15,0,15,45,75].map(lat => <path key={lat} d={`M 0 ${y(lat)} H 1500`}/>)}
          </g>
          <use href="#world-outline" className="land"/>
          {region === "Oceania" && <use href="#world-outline" className="land" transform={`translate(${worldWrap}, 0)`}/>}
        </svg>
        {region === "World" && <span className="compass" aria-hidden="true">N<Sparkle size={38} strokeWidth={.8}/>S</span>}
        {destinations.map((country, index) => {
          const [projectedX, projectedY] = points[index];
          const left = (projectedX - view.left) / view.width * 100;
          const top = (projectedY - view.top) / view.height * 100;
          const stamped = visited.includes(country.slug);
          return <button key={country.slug} aria-label={`Map: ${country.name}${stamped ? " (stamped)" : ""}`} className="pin"
            data-stamped={stamped} data-edge={left > 83 ? "right" : left < 17 ? "left" : undefined}
            style={{ left: `${left}%`, top: `${top}%` }} onClick={() => open(country)}>
            <i>{stamped && <Check size={10}/>}</i>
            <span className="tooltip" aria-hidden="true">{country.name}</span>
          </button>;
        })}
      </div>
      <div className="map-key"><span><i/> Destination</span><span><i><Check size={10}/></i> Stamped</span></div>
    </div>
    <details className="map-list"><summary>Browse destinations as a list <ChevronDown size={15}/></summary><ul>{destinations.map(c => <li key={c.slug}><button onClick={() => open(c)}>{c.name}{visited.includes(c.slug) && <Check size={13} aria-label="Stamped"/>}</button></li>)}</ul></details>
  </div></section>;
}
