"use client";
import Image from "next/image";
import { MousePointer2 } from "lucide-react";
import type { CSSProperties } from "react";
import { useExplorer } from "@/hooks/use-explorer";
import { ornamentDestinations } from "@/lib/countries";
import type { Country } from "@/lib/types";

const rows = [[[72.9,22]],[[69.9,31.5],[75.7,32.7]],[[67.6,40.5],[78.1,41.8]],[[65.4,51.9],[72,51.4],[80.4,53.4]],[[64.5,62.5],[81.6,63.5]],[[62.4,73.3],[77.6,72.2]],[[60.6,83.6],[83.5,81.6]]];
const colors = ["gold","ruby","ice","emerald","ruby","ice","gold","emerald","ruby","ice","gold","emerald","ruby","gold"];
export function ChristmasToggleTree({ lit, onOrnamentSelect }: { lit: boolean; onOrnamentSelect?: (country: Country) => void }) {
  const { open, visited } = useExplorer();
  return <div className="tree-viewport">
    <div className="tree-stage" data-lit={lit}>
      <Image src="/images/winter-atlas.webp" alt="" fill preload sizes="(max-width: 700px) 900px, 100vw" className="winter-scene" />
      <span className="tree-topper" aria-hidden="true" />
      {rows.flat().map(([x, y], index) => {
        const country = ornamentDestinations[index];
        const stamped = visited.includes(country.slug);
        return <button key={country.slug} aria-label={`Discover ${country.name}${stamped ? " (stamped)" : ""}`}
          className={`ornament ornament-${colors[index]}`} data-visited={stamped}
          style={{ left: `${x}%`, top: `${y}%`, "--order": index } as CSSProperties}
          onClick={() => (onOrnamentSelect ?? open)(country)}>
          <span className="bauble" aria-hidden="true"/><span className="tooltip" aria-hidden="true">{country.name}</span>
        </button>;
      })}
      <span className="tree-hint"><MousePointer2 size={13} /> Pick an ornament</span>
    </div>
  </div>;
}
