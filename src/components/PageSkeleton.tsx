export default function PageSkeleton() {
  return (
    <section
      className="mx-auto w-full max-w-7xl animate-pulse px-6 py-8"
      role="status"
      aria-label="Loading page"
    >
      <div className="h-9 w-48 rounded-lg bg-slate-200" />

      <div className="mt-4 h-4 w-3/4 max-w-96 rounded bg-slate-200" />

      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white"
          >
            <div className="h-44 bg-slate-200" />

            <div className="space-y-4 p-5">
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-6 w-3/4 rounded bg-slate-200" />
              <div className="h-4 w-1/2 rounded bg-slate-200" />
              <div className="h-8 w-24 rounded bg-slate-200" />
              <div className="h-10 w-full rounded-lg bg-slate-200" />
            </div>
          </div>
        ))}
      </div>

      <span className="sr-only">Loading content...</span>
    </section>
  );
}