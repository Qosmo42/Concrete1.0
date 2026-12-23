
export default function ReviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading customer reviews"
      className="space-y-4 motion-safe:animate-pulse"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="h-10 w-24 rounded bg-slate-200" />

        <div className="mt-4 h-4 w-40 rounded bg-slate-200" />
      </div>

      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-slate-200" />

            <div className="space-y-2">
              <div className="h-4 w-28 rounded bg-slate-200" />

              <div className="h-3 w-20 rounded bg-slate-200" />
            </div>
          </div>

          <div className="h-4 w-24 rounded bg-slate-200" />

          <div className="h-4 w-full rounded bg-slate-200" />

          <div className="h-4 w-3/4 rounded bg-slate-200" />
        </div>
      ))}

      <span className="sr-only">
        Loading customer reviews...
      </span>
    </div>
  );
}
