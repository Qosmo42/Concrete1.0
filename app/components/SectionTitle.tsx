// The same heading style for every section.
export default function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-4 text-2xl font-semibold md:text-3xl">
      {children}
      <span className="h-px flex-1 bg-brand-200 dark:bg-brand-800" />
    </h2>
  );
}
