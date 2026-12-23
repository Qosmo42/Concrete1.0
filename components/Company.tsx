import { LEAD, TROUPES } from "@/lib/artists";

/** Everyone together, layered in depth as on the event poster. */
export default function Company({ lazy = false }: { lazy?: boolean }) {
  const load = lazy ? "lazy" : "eager";
  return (
    <div className="company" role="img" aria-label="The artists of the evening">
      <div className="co co-lead">
        <img src={LEAD.src} alt="" loading={load} draggable={false} />
      </div>
      {TROUPES.map((t) => (
        <div key={t.id} className={`co co-${t.id}`}>
          <img src={t.src} alt="" loading={load} draggable={false} />
        </div>
      ))}
    </div>
  );
}
