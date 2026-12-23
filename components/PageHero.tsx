import type { ReactNode } from "react";

type PageHeroProps = {
  eyebrow: string;
  title: ReactNode;
  intro?: string;
  children?: ReactNode;
};

export default function PageHero({ eyebrow, title, intro, children }: PageHeroProps) {
  return (
    <section className="container-x pb-16 pt-40 md:pb-24 md:pt-52">
      <p className="eyebrow flex items-center gap-3 text-stone">
        <span className="h-px w-10 bg-clay" />
        {eyebrow}
      </p>
      <h1 className="display line-rise mt-8 max-w-5xl overflow-hidden text-6xl md:text-8xl lg:text-[8.5rem]">
        <span>{title}</span>
      </h1>
      <div className="mt-10 flex flex-col justify-between gap-8 md:flex-row md:items-end">
        {intro && <p className="max-w-lg text-lg leading-relaxed text-ink/70">{intro}</p>}
        {children}
      </div>
    </section>
  );
}
