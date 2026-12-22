import Link from "next/link";
import { ArrowLeft, Check, MapPin } from "lucide-react";
import { getProject, type Project } from "@/data/projects";
import { SafeImage } from "./SafeImage";
import { ProjectCard } from "./HomeSections";

export function ProjectDetail({ p }: { p: Project }) {
  const related = p.related.map((s) => getProject(s)).filter((x): x is Project => Boolean(x));
  const [hero, ...rest] = p.gallery;
  return (
    <>
      <div className="container-x py-12">
        <Link href="/portfolio" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:text-navy">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Portfolio
        </Link>

        <div className="grid gap-12 lg:grid-cols-[7fr_5fr]">
          <div>
            <div
              className={`relative overflow-hidden rounded-2xl shadow-xl ${
                p.portrait ? "mx-auto max-w-sm lg:mx-0" : "aspect-[16/10]"
              }`}
              style={p.portrait ? { aspectRatio: p.photoAspect ?? "501 / 890" } : undefined}
            >
              <SafeImage src={hero} alt={`${p.title} – main photo`} fill priority sizes="(min-width:1024px) 58vw, 100vw" className="object-cover" />
            </div>
            {rest.length > 0 && (
              <div className={`mt-4 grid gap-4 ${rest.length === 1 ? "grid-cols-1" : rest.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                {rest.map((g, i) => (
                  <div key={i} className="group relative aspect-[4/3] overflow-hidden rounded-xl">
                    <SafeImage src={g} alt={`${p.title} – gallery photo ${i + 2}`} fill sizes="(min-width:1024px) 20vw, 33vw" className="object-cover transition-transform duration-500 group-hover:scale-110" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="text-2xl font-extrabold">Project Overview</h2>
            <p className="mt-3 leading-relaxed text-ink/85">{p.overview}</p>

            <h2 className="mt-8 text-2xl font-extrabold">Scope of Consultancy</h2>
            <ul className="mt-3 space-y-2">
              {p.scope.map((s) => (
                <li key={s} className="flex gap-2.5 font-medium">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden /> {s}
                </li>
              ))}
            </ul>

            <h2 className="mt-8 text-2xl font-extrabold">Main Activities</h2>
            <ul className="mt-3 space-y-2 text-[15px] text-ink/85">
              {p.activities.map((a) => (
                <li key={a} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> {a}
                </li>
              ))}
            </ul>

            <div className="card mt-8 p-6">
              <h2 className="text-lg font-bold">Project Information</h2>
              <dl className="mt-3 divide-y divide-slate-200 text-sm">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="font-semibold text-ink/70">Category</dt>
                  <dd className="text-right font-semibold text-navy">{p.category}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="font-semibold text-ink/70">Location</dt>
                  <dd className="flex items-center gap-1 text-right font-semibold text-navy">
                    <MapPin className="h-4 w-4" aria-hidden /> {p.location}
                  </dd>
                </div>
                {p.info.map((i) => (
                  <div key={i.label} className="flex justify-between gap-4 py-2.5">
                    <dt className="font-semibold text-ink/70">{i.label}</dt>
                    <dd className="text-right font-semibold text-navy">{i.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <Link href="/inquiry" className="btn-primary mt-8 w-full">
              Discuss a Similar Project
            </Link>
          </div>
        </div>
      </div>

      <section className="section bg-mist" aria-label="Related projects">
        <div className="container-x">
          <h2 className="text-2xl font-extrabold sm:text-3xl">Related Projects</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => (
              <ProjectCard key={r.slug} p={r} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
