import Link from "next/link";
import { images } from "@/lib/data";
import Frame from "./Frame";
import Arrow from "./Arrow";
import Reveal from "./Reveal";

const steps = [
  { title: "Site visit & brief", icon: <PinIcon /> },
  { title: "3D visualisation", icon: <CubeIcon /> },
  { title: "Turnkey delivery", icon: <KeyIcon /> },
];

/** Dark call-to-action band, echoing the "bespoke project" banner. */
export default function BespokeBand() {
  return (
    <section className="container-x">
      <Reveal>
        <div className="relative overflow-hidden rounded-[28px] bg-espresso text-sand">
          <Frame
            src={images.bespoke}
            alt="Sketches and material samples on a studio table"
            sizes="100vw"
            className="!absolute inset-0 opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-espresso via-espresso/85 to-espresso/30" />

          <div className="relative grid gap-12 p-8 md:p-14 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="eyebrow text-clay">Bespoke commissions</p>
              <h2 className="display mt-5 text-5xl md:text-6xl">
                A room designed <span className="accent">only</span> for you
              </h2>
              <p className="mt-6 max-w-md text-sand/70">
                Every project begins with a blank page. We draw around your routines, your
                collections and the light you wake up to — then take care of everything from
                first sketch to final install.
              </p>
              <Link href="/contact" className="btn btn-clay mt-9">
                Commission a project <Arrow />
              </Link>
            </div>

            <ul className="grid grid-cols-3 gap-4 lg:justify-self-end">
              {steps.map((s, i) => (
                <li key={s.title} className="flex flex-col items-center gap-4 text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full border border-sand/20 text-clay">
                    {s.icon}
                  </span>
                  <span className="text-xs leading-snug text-sand/80">
                    <span className="block text-clay">0{i + 1}</span>
                    {s.title}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  className: "h-6 w-6",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.2,
  "aria-hidden": true,
} as const;

function PinIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
function CubeIcon() {
  return (
    <svg {...iconProps}>
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </svg>
  );
}
function KeyIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 8-8M16 7l2 2M14 9l2 2" />
    </svg>
  );
}
