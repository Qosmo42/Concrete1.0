const words = [
  "Travertine",
  "White oak",
  "Limewash",
  "Undyed linen",
  "Aged brass",
  "Walnut",
  "Bouclé",
  "Tadelakt",
  "Hand-thrown clay",
];

export default function Marquee() {
  const row = [...words, ...words];
  return (
    <div className="overflow-hidden border-y border-ink/10 bg-linen py-6">
      <div className="animate-marquee flex w-max items-center gap-10 whitespace-nowrap">
        {row.map((w, i) => (
          <span key={i} className="flex items-center gap-10">
            <span className="font-display text-3xl font-light italic text-bark md:text-4xl">
              {w}
            </span>
            <span aria-hidden className="text-clay">
              ✦
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
