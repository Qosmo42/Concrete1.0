import { useState } from "react";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";
import { ArrowDownToLine } from "lucide-react";
import previous from "../../test/cross-usage.json";
import current from "../../test/sandbox-usage.json";
import currentRaw from "../../test/sandbox-usage.json?url";
import currentTimings from "../../test/sandbox-latency.json";
import previousRaw from "../../test/cross-usage.json?url";

import previousTimings from "../../test/cross-latency.json";

function median(ms: number[]) {
  ms.sort((a, b) => a - b);
  return (
    (ms[Math.floor((ms.length - 1) / 2)] + ms[Math.floor(ms.length / 2)]) / 2
  );
}

const tools = {
  codeatlas: "CodeAtlas",
  codegraph: "CodeGraph",
  gitnexus: "GitNexus",
};
const groups = [
  {
    label: "Both projects",
    tasks: ["tags", "pages", "forms", "reactions"],
    text: "Editing tags, paging through articles, validating post forms and limiting reactions.",
  },
  {
    label: "Conduit",
    tasks: ["tags", "pages"],
    text: "Prevent duplicate tags in the article editor and align pagination with the feed API.",
  },
  {
    label: "Redux Essentials",
    tasks: ["forms", "reactions"],
    text: "Validate new and edited posts, then enforce reaction limits in the buttons and Redux state.",
  },
];
const metrics = [
  {
    label: "Tokens",
    key: "total",
    help: "Input plus output across every turn, including cached input.",
  },
  {
    label: "Excl. cache",
    key: "uncached",
    help: "Input minus cached input, plus output. This count does not represent a price.",
  },
  {
    label: "Edit time",
    key: "edit",
    help: "Elapsed Codex time, including the first lookup, further reads and changes.",
  },
  {
    label: "Index time",
    key: "index",
    help: "Fresh index builds, including GitNexus CPU embeddings. Downloads and installation excluded.",
  },
] as const;
const format = (v: number, time: boolean) =>
  time ? (v / 1000).toFixed(2) + " s" : v.toLocaleString("en-US");
export function Metrics() {
  const [study, setStudy] = useState("sandbox");
  const latest = study === "sandbox";
  const runs = latest ? current : previous;
  const raw = latest ? currentRaw : previousRaw;
  const timings = latest ? currentTimings : previousTimings;
  const pairs = timings.flatMap((t) => t.pairs);
  const local = median(pairs.map((p) => p.cliMs)),
    warm = median(pairs.map((p) => p.autoMs));
  const [metric, setMetric] = useState("total");
  return (
    <section id="archive" className="split study">
      <div>
        <div className="study-label">CODEX CLI / {runs.length} SESSIONS</div>
        <h2>0.4.0 archive</h2>
        <p>
          Three tools, two React projects. Each agent got the same task
          description without function names or file paths.
        </p>
        <Tabs
          value={study}
          className="setup study-switch"
          onValueChange={(v) => {
            if (v) setStudy(v);
          }}
        >
          <TabsList aria-label="Benchmark run">
            <TabsTab value="sandbox">Sandbox fix</TabsTab>
            <TabsTab value="original">Previous run</TabsTab>
          </TabsList>
          <TabsPanel value="sandbox">
            <p>
              Fresh daemons handled each CodeAtlas lookup through private files
              in the sandbox.
            </p>
          </TabsPanel>
          <TabsPanel value="original">
            <p>
              CodeAtlas used the standalone CLI when the sandbox blocked its
              Unix socket.
            </p>
          </TabsPanel>
        </Tabs>
        <a className="inline" href={raw} download="codeatlas-runs.json">
          <ArrowDownToLine /> Download results
        </a>
      </div>
      <div className="chart">
        <Tabs defaultValue={groups[0].label} className="setup">
          <TabsList aria-label="Benchmark project">
            {groups.map((g) => (
              <TabsTab key={g.label} value={g.label}>
                {g.label}
              </TabsTab>
            ))}
          </TabsList>
          {groups.map((g) => {
            const rows = Object.entries(tools).map(([id, name]) => {
              const samples = runs.filter(
                (r) => r.tool === id && g.tasks.includes(r.task),
              );
              const sum = (f: (r: (typeof runs)[number]) => number) =>
                samples.reduce((s, r) => s + f(r), 0);
              const total = sum(
                (r) => r.usage.input_tokens + r.usage.output_tokens,
              );
              return {
                id,
                name,
                total,
                uncached: total - sum((r) => r.usage.cached_input_tokens),
                edit: sum((r) => r.editMs),
                index: sum((r) => r.indexMs),
                behavior: samples.filter((r) => r.checks.behavior).length,
                passed: samples.filter((r) =>
                  Object.values(r.checks).every(Boolean),
                ).length,
                paths: sum((r) => r.targetPaths),
              };
            });
            return (
              <TabsPanel key={g.label} value={g.label}>
                <p>{g.text}</p>
                <Tabs
                  value={metric}
                  onValueChange={(v) => {
                    if (v) setMetric(v);
                  }}
                  className="measure"
                >
                  <TabsList aria-label={g.label + " metric"}>
                    {metrics.map((m) => (
                      <TabsTab key={m.key} value={m.key}>
                        {m.label}
                      </TabsTab>
                    ))}
                  </TabsList>
                  {metrics.map((m) => {
                    const max = Math.max(...rows.map((r) => r[m.key]), 1);
                    return (
                      <TabsPanel key={m.key} value={m.key}>
                        {rows.map((r) => (
                          <div key={r.id} className="series">
                            <strong>{r.name}</strong>
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 300 12"
                              preserveAspectRatio="none"
                            >
                              <rect
                                width="300"
                                height="12"
                                fill="var(--surface)"
                              />
                              <rect
                                width={(300 * r[m.key]) / max}
                                height="12"
                                fill={
                                  r.id === "codeatlas"
                                    ? "var(--hot)"
                                    : "var(--muted)"
                                }
                              />
                            </svg>
                            <span>
                              {format(
                                r[m.key],
                                m.key === "edit" || m.key === "index",
                              )}
                            </span>
                          </div>
                        ))}
                        <p className="caption">{m.help} Lower is better.</p>
                      </TabsPanel>
                    );
                  })}
                </Tabs>
                <table>
                  <thead>
                    <tr>
                      <th>Tool</th>
                      <th>Paths¹</th>
                      <th>Behavior</th>
                      <th>All checks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <th scope="row">{r.name}</th>
                        <td>
                          {r.paths}/{g.tasks.length * 2}
                        </td>
                        <td>
                          {r.behavior}/{g.tasks.length}
                        </td>
                        <td>
                          {r.passed}/{g.tasks.length}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="caption">
                  ¹ Expected paths in the first response. All checks include
                  behavior, exact file scope, whitespace and session validation.
                  {g.tasks.includes("pages") &&
                    " CodeAtlas also corrected a page prop in the profile view, outside the two expected files."}
                </p>
              </TabsPanel>
            );
          })}
        </Tabs>
      </div>
      <div className="protocol">
        <strong>Local daemon</strong>
        <span>
          <b className="latency">
            {local} ms → {warm} ms
          </b>{" "}
          Median lookup time across {pairs.length} paired queries on the same
          projects. Warm daemon responses were identical to the CLI. The first
          request took {timings.map((t) => t.firstMs).join(" and ")} ms on the
          two projects.{" "}
          {latest
            ? "Measured in the Codex sandbox without model calls."
            : "Measured outside the sandbox without model calls."}
        </span>
      </div>
      <div className="protocol">
        <strong>Test conditions</strong>
        <span>
          One run per task and tool with gpt-6-astra at low effort. CodeAtlas{" "}
          {runs.find((r) => r.tool === "codeatlas")?.version} used standalone
          fallback in{" "}
          {
            runs.filter((r) =>
              r.lookups.some(
                (l) => "transport" in l && l.transport === "local",
              ),
            ).length
          }{" "}
          of {runs.filter((r) => r.tool === "codeatlas").length} sessions.
          CodeGraph 1.6.7 used task context. GitNexus 1.6.12 used local
          embeddings and exact scanning because full-text search was
          unavailable. Cache hits and model latency vary.
        </span>
      </div>
    </section>
  );
}
