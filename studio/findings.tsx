type Issue = { page: number | null; code: string; expected: unknown; actual: unknown };
export type Audit = {
  status: "pass" | "issues" | "incomplete";
  issues: Issue[];
  unmeasured: number[];
  page_count?: number;
  pages: unknown[];
};
export function Findings({
  report,
  t,
  jump,
}: {
  report: Audit;
  t: (en: string, zh: string) => string;
  jump: (page: number) => void;
}) {
  const page = t("Page", "第");
  return (
    <section className="findings" aria-live="polite">
      <p>
        <strong>
          {report.status === "pass"
            ? t("Selected checks passed", "所选检查通过")
            : t("Review required", "需要复核")}
        </strong>{" "}
        · {report.pages.length} {t("pages", "页")}
      </p>
      {report.issues.map((issue, i) => (
        <button key={i} disabled={issue.page === null} onClick={() => issue.page && jump(issue.page)}>
          <strong>
            {issue.page ? page + " " + issue.page + " · " : ""}
            {issue.code}
          </strong>
          <small>
            {t("Expected", "要求")} {JSON.stringify(issue.expected)}
          </small>
          <small>
            {t("Measured", "实测")} {JSON.stringify(issue.actual)}
          </small>
        </button>
      ))}
      {report.unmeasured.map((n) => (
        <button key={n} onClick={() => jump(n)}>
          {page} {n} · {t("No extractable text", "无可提取文字")}
        </button>
      ))}
    </section>
  );
}
