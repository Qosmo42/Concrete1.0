import Image from "next/image";
import CardDeckCarousel from "@/components/ui/card-deck-carousel";
import type { Photo } from "@/lib/content";

// Lanskap pengisi, agar tumpukan tetap punya latar selama foto yang diunggah masih sedikit.
const PLACEHOLDERS = ["mist", "alpine", "dawn"].map((name) => ({
  url: `/field-notes/${name}.webp`,
  alt: "",
  caption: "WATER · LAND · PEOPLE",
}));

export default function FieldNotes({ photos }: { photos: Photo[] }) {
  const cards = [
    ...photos.map(({ url, alt }) => ({ url, alt, caption: alt })),
    ...PLACEHOLDERS.slice(0, Math.max(0, PLACEHOLDERS.length - photos.length)),
  ];

  return (
    <div className="field-notes">
      <CardDeckCarousel ariaLabel="Field notes">
        {cards.map(({ url, alt, caption }, index) => (
          <article className="visual-card" key={url}>
            <div className="visual-top"><span>FIELD NOTES / {String(index + 1).padStart(2, "0")}</span><span>—</span></div>
            <div className="visual-photo">
              <Image src={url} alt={alt} fill preload={index === 0} draggable={false} sizes="(max-width: 650px) 70vw, 33vw" />
            </div>
            <div className="visual-bottom"><span>{caption}</span><span>2026</span></div>
          </article>
        ))}
      </CardDeckCarousel>
      <div className="floating-tag">GEOSPATIAL THINKING<br /><b>REAL-WORLD SOLUTIONS</b></div>
    </div>
  );
}
