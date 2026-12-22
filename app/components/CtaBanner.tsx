// components/CtaBanner.tsx
export default function CtaBanner() {
  return (
    <section className="px-4 py-16 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-linear-to-l from-zing-300 via-zing-200 to-brand-200 px-6 py-14 text-center shadow-2xl sm:px-12 ring-1 ring-zing-400/40">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-white/40 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-brand-500/25 blur-2xl"
        />
        <h2 className="relative text-2xl font-extrabold text-brand-900 sm:text-3xl">
          امروز به محله‌ات بپیوند
        </h2>
        <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-800/80">
          هزاران همسایه همین حالا در حال گفتگو، معامله و کمک به یکدیگرند.
        </p>
        <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button className="h-12 w-full rounded-xl bg-ink-900 px-8 text-sm font-bold text-zing-200 shadow-lg transition hover:bg-ink-800 sm:w-auto">
            ثبت‌نام رایگان
          </button>
          <button className="h-12 w-full rounded-xl border-2 border-brand-900/30 px-8 text-sm font-semibold text-brand-900 transition hover:bg-brand-900/10 sm:w-auto">
            اطلاعات بیشتر
          </button>
        </div>
      </div>
    </section>
  );
}