export default function Loading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Memuat halaman"
      className="flex flex-1 flex-col items-center justify-center bg-background px-6 py-24"
    >
      <span className="sr-only">Memuat...</span>
      <div className="w-full max-w-3xl space-y-6">
        <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
        <div className="space-y-3">
          <div className="h-5 w-full animate-pulse rounded-md bg-muted" />
          <div className="h-5 w-5/6 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2">
          <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
          <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
        </div>
      </div>
    </main>
  );
}
