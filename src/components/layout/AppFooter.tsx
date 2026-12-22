export function AppFooter() {
  return (
    <footer className="mt-10 border-t border-border pt-5 pb-2 text-xs text-text-muted">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="leading-relaxed">
          MySQL 8.4 (InnoDB) / PostgreSQL 17 公式ドキュメント準拠。ベンチマーク実測値は
          <code className="mx-1 rounded bg-surface-2 px-1 py-0.5 font-mono text-[11px] text-text">
            scripts/bench/
          </code>
          で再現可能です。
        </p>
        <div className="flex shrink-0 items-center gap-4">
          <a
            href="#/sources"
            className="font-medium text-primary hover:underline"
          >
            公式一次資料一覧
          </a>
          <a
            href="#/lab"
            className="font-medium text-primary hover:underline"
          >
            PGlite で試す
          </a>
        </div>
      </div>
    </footer>
  );
}
