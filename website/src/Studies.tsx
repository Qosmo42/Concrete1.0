import { useState } from "react";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";
import { ArrowDownToLine, ArrowUpRight } from "lucide-react";
import holdout from "../../test/holdout-usage.json";
import repeat from "../../test/behavior-usage.json";
import previous from "../../test/blind-usage.json";
import holdoutURL from "../../test/holdout-usage.json?url";
import repeatURL from "../../test/behavior-usage.json?url";
import previousURL from "../../test/blind-usage.json?url";
import { Metrics } from "./Metrics";
const studies = [
  {
    label: "0.5.0 · New tasks",
    data: holdout.report,
    href: holdoutURL,
    projects: ["Memos", "Outline"],
    details:
      "Memos (745 files) and Outline (929 files). The CLI was frozen before task selection.",
  },
  {
    label: "0.5.0 · Repeat",
    data: repeat.report,
    href: repeatURL,
    projects: ["Shadcn Admin", "Jira Clone"],
    details:
      "Shadcn Admin (224 files) and Jira Clone (134 files). Earlier misses informed this version.",
  },
  {
    label: "0.4.0 · Preview",
    data: previous.report,
    href: previousURL,
    projects: ["Shadcn Admin", "Jira Clone"],
    details:
      "Shadcn Admin and Jira Clone before tuning for these tasks. Compare with the repeat run.",
  },
];
const metrics = ["Tokens", "Uncached", "Session", "Index"];
const names = ["CodeAtlas", "CodeGraph", "GitNexus"];
export function Studies({ full = false }: { full?: boolean }) {
  const [selection, set] = useState(studies[0].label);
  const study = studies.find((s) => s.label === selection)!;
  const [project, select] = useState("Both");
  const [metric, measure] = useState("Tokens");
  const fresh = study === studies[0];
  const projects = ["Both", ...study.projects];
  const rows = names.map((name) => {
    const rs = study.data.filter(
      (r) =>
        r.tool === name.toLowerCase() &&
        (project === "Both" ||
          Math.ceil(r.n / 3) === projects.indexOf(project)),
    );
    const sum = (f: (r: (typeof rs)[number]) => number) =>
      rs.reduce((total, r) => total + f(r), 0);
    const stages = rs.flatMap((r) => r.stages);
    const total = sum((r) => r.usage.input_tokens + r.usage.output_tokens);
    return {
      name,
      values: [
        total,
        total - sum((r) => r.usage.cached_input_tokens),
        sum((r) => r.editMs) / 1000,
        sum((r) => r.indexMs) / 1000,
      ],
      passed: stages.filter((s) => s.behavior).length,
      scope: stages.filter((s) => s.scope).length,
      count: stages.length,
      paths: sum((r) => r.stages.reduce((s, t) => s + t.paths, 0)),
      targets: sum((r) => r.stages.reduce((s, t) => s + t.expected, 0)),
    };
  });
  const valid = fresh ? rows.slice(0, 2) : rows;
  return (
    <>
      <section id="benchmarks" className="split study">
        <div>
          <div className="kicker">Benchmarks / Codex CLI</div>
          <h2>Inside the sessions</h2>
          <p>
            Four consecutive changes per project and tool. Each agent worked on
            its own copy, without file paths or function names in the prompt.
          </p>
          <Tabs
            className="setup switcher"
            value={selection}
            onValueChange={(v) => {
              if (v) {
                set(v);
                select("Both");
              }
            }}
          >
            <TabsList aria-label="Benchmark study">
              {studies.map((s) => (
                <TabsTab key={s.label} value={s.label}>
                  {s.label}
                </TabsTab>
              ))}
            </TabsList>
            {studies.map((s) => (
              <TabsPanel key={s.label} value={s.label}>
                <p>{s.details}</p>
              </TabsPanel>
            ))}
          </Tabs>
          <a className="inline" href={study.href} download="sessions.json">
            <ArrowDownToLine /> Download session data
          </a>
        </div>
        <div className="chart">
          <Tabs
            className="setup"
            value={project}
            onValueChange={(x) => x && select(x)}
          >
            <TabsList aria-label="Application">
              {projects.map((p) => (
                <TabsTab key={p} value={p}>
                  {p}
                </TabsTab>
              ))}
            </TabsList>
            {projects.map((p) => (
              <TabsPanel value={p} key={p}>
                <Tabs
                  className="measure"
                  value={metric}
                  onValueChange={(x) => x && measure(x)}
                >
                  <TabsList aria-label="Measure">
                    {metrics.map((m) => (
                      <TabsTab value={m} key={m}>
                        {m}
                      </TabsTab>
                    ))}
                  </TabsList>
                  {metrics.map((m, i) => (
                    <TabsPanel key={m} value={m}>
                      {valid.map((r) => (
                        <div key={r.name} className="series">
                          <strong>{r.name}</strong>
                          <svg aria-hidden="true">
                            <rect
                              y="2"
                              width={
                                (100 * r.values[i]) /
                                  Math.max(...valid.map((k) => k.values[i])) +
                                "%"
                              }
                              height="9"
                              rx="2"
                              fill={
                                r.name === "CodeAtlas"
                                  ? "var(--orange)"
                                  : "var(--muted)"
                              }
                            />
                          </svg>
                          <span>
                            {i < 2
                              ? r.values[i].toLocaleString("en-US")
                              : r.values[i].toFixed(2) + " s"}
                          </span>
                        </div>
                      ))}
                      <p className="caption">
                        {
                          [
                            "Input plus output across all selected sessions.",
                            "Input plus output, minus cached input. This measures tokens, not cost.",
                            "Includes model time, edits, lookups and refreshes.",
                            "Initial indexing before any agent edits.",
                          ][i]
                        }
                      </p>
                    </TabsPanel>
                  ))}
                </Tabs>
                <table>
                  <thead>
                    <tr>
                      <th>Agent tool</th>
                      <th>Behavior</th>
                      <th>Scope</th>
                      <th>Paths</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valid.map((r) => (
                      <tr key={r.name}>
                        <th>{r.name}</th>
                        <td>
                          {r.passed}/{r.count}
                        </td>
                        <td>
                          {r.scope}/{r.count}
                        </td>
                        <td>
                          {r.paths}/{r.targets}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="caption">
                  Scope requires exactly the expected files. Paths shows
                  expected file names in the tool output.
                </p>
              </TabsPanel>
            ))}
          </Tabs>
          <p className="caption">
            {fresh
              ? "GitNexus returned no results in eight queries. Its agents completed all changes using shell tools. We excluded this configuration from the chart."
              : "GitNexus used exact scanning without full-text search. Refresh policy affects timing."}{" "}
            <a href="/comparisons/codeatlas-vs-gitnexus/">See diagnostics ↗</a>
          </p>
        </div>
        <div className="protocol">
          <strong>One run per tool and project</strong>
          <span>
            Results vary by task, model and cache.{" "}
            {full ? (
              "See the methods below."
            ) : (
              <a href="/benchmarks/">
                Explore the methodology and previous runs <ArrowUpRight />
              </a>
            )}
          </span>
        </div>
      </section>
      {full && (
        <>
          <section className="methods">
            <h2>How we measured</h2>
            <p>
              Codex CLI 0.179.0 ran gpt-6-astra at low effort. Six sessions per
              study produced 24 snapshots. The runner masked tool names, rotated
              the execution order and supplied one indexed lookup per request.
              Output format and latency could still reveal identity.
            </p>
            <p>
              Fixtures checked new and previous behavior after each edit. On
              Memos and Outline all six final patches passed TypeScript.
              CodeAtlas refreshed automatically, CodeGraph used sync and
              GitNexus forced CPU reindexing after edits. Setup and verification
              time are excluded.
            </p>
            <p>
              <a href="/comparisons/codeatlas-vs-codegraph/">
                Compare CodeGraph
              </a>{" "}
              ·{" "}
              <a href="/comparisons/codeatlas-vs-gitnexus/">Compare GitNexus</a>
            </p>
          </section>
          <Metrics />
        </>
      )}
    </>
  );
}
