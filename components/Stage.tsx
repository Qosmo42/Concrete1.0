export const LIGHTS = ["amb", "l0", "l1", "l2", "l3", "mic", "inst"] as const;

/**
 * The concert stage. Each image is the same camera lit by a single source, so stacking them
 * with a screen blend and fading them in relights the scene the way real lamps would.
 */
export default function Stage({ lit = false, lazy = false }: { lit?: boolean; lazy?: boolean }) {
  return (
    <div className="stage" aria-hidden>
      {LIGHTS.map((l) => (
        <picture key={l}>
          <source media="(min-aspect-ratio: 1/1)" srcSet={`/stage/stage-l-${l}.webp`} />
          <img
            src={`/stage/stage-p-${l}.webp`}
            alt=""
            data-light={l}
            draggable={false}
            loading={lazy ? "lazy" : "eager"}
            decoding="async"
            style={{ opacity: lit ? 1 : l === "amb" ? 0.8 : 0 }}
          />
        </picture>
      ))}
    </div>
  );
}
