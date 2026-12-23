import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, useData, date } from "../api/client";
import { Rule } from "../types";
import Card, { Notice } from "../components/NeonCard";
import Modal from "../components/RuleBuilderModal";
export default function RuleStudioPage() {
  const { d, r } = useParams(),
    path = "datasets/" + d + "/",
    nav = useNavigate();
  const { data, error, refresh } = useData(path + "rules"),
    schema = useData(path + "schema"),
    [rules, set] = useState<Rule[]>([]),
    [modal, open] = useState(false),
    [saved, mark] = useState(false),
    [err, msg] = useState(""),
    [ideas, suggest] = useState<Rule[]>([]),
    [preview, showPreview] = useState<any>(),
    [previewing, setPreviewing] = useState(false);
  useEffect(() => {
    if (data) {
      set(data.rules);
      mark(!!data.rule_version);
      api(path + "rules/suggestions", "POST", {})
        .then((x) => suggest(x.rules))
        .catch((e) => msg(e.message));
    }
  }, [data]);
  function update(next: Rule[]) {
    set(next);
    mark(false);
    msg("");
    showPreview(undefined);
  }
  function add(x: Rule) {
    update([...rules, x]);
  }
  return (
    <>
      <h1>Rule studio</h1>
      <Notice text={err || error || schema.error} />
      <Card title="Validation rules">
        <p>25 rule types · {data?.rule_version || "No saved version"}</p>
        {rules.map((x, i) => (
          <div className="listrow" key={i}>
            <label className="row">
              <input
                type="checkbox"
                checked={x.enabled !== false}
                onChange={(e) =>
                  update(
                    rules.map((y, j) =>
                      j === i ? { ...y, enabled: e.target.checked } : y,
                    ),
                  )
                }
              />
              {x.rule_type}
            </label>
            <span>{x.column_or_columns.join(", ")}</span>
            <small>
              {Object.entries(x.parameters)
                .map(([k, v]) => k + " " + v)
                .join(" · ")}{" "}
              {x.severity} · {x.failure_threshold || 0}%
            </small>
            <button
              className="ghost"
              onClick={() => update(rules.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        ))}
        <div className="row">
          <button
            className="ghost"
            disabled={!data || !schema.data}
            onClick={() => open(true)}
          >
            Custom rule
          </button>
          <button
            disabled={!rules.length || saved}
            onClick={async () => {
              try {
                await api(path + "rules", "PUT", {
                  rules,
                  expected: data.rule_version,
                });
                refresh();
              } catch (x: any) {
                msg(x.message);
              }
            }}
          >
            Save rules
          </button>
          <button
            className="ghost"
            disabled={!r || !rules.length || previewing}
            onClick={async () => {
              setPreviewing(true);
              showPreview(undefined);
              msg("");
              try {
                showPreview(
                  await api(path + "rules/preview", "POST", {
                    source_run_id: r,
                    rules,
                  }),
                );
              } catch (x: any) {
                msg(x.message);
              } finally {
                setPreviewing(false);
              }
            }}
          >
            {previewing ? "Previewing…" : "Preview draft"}
          </button>
          <button
            disabled={!saved}
            onClick={async () => {
              mark(false);
              try {
                const a = await api(path + "runs", "POST", {
                  source_run_id: r,
                });
                nav("/runs/" + d + "/" + a.run_id);
              } catch (x: any) {
                msg(x.message);
                mark(true);
              }
            }}
          >
            Run validation
          </button>
        </div>
      </Card>
      {preview && (
        <Card title="Draft preview · not saved or recorded">
          <p>
            {preview.row_count} rows checked · {preview.failed_records} rows fail
            at least one rule · quality score {preview.quality_score ?? "N/A"}
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Status</th>
                  <th>Failed</th>
                  <th>Checked</th>
                  <th>Failure rate</th>
                </tr>
              </thead>
              <tbody>
                {preview.rules.map((x: any, i: number) => (
                  <tr key={i}>
                    <td>{x.rule_name}</td>
                    <td>{x.status}</td>
                    <td>{x.records_failed}</td>
                    <td>{x.records_checked}</td>
                    <td>
                      {x.failure_percentage == null
                        ? "N/A"
                        : x.failure_percentage.toFixed(2) + "%"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Preview is limited to 1 MB and 10,000 rows. It does not create a
            validation run, save rules, or send email.
          </small>
        </Card>
      )}
      {modal && (
        <Modal
          add={add}
          catalog={data.catalog}
          columns={Object.keys(schema.data.approved.columns)}
          close={() => open(false)}
        />
      )}
      <Card title="Suggestions">
        <div className="row">
          {ideas.map((x, i) => (
            <button className="ghost" key={i} onClick={() => add(x)}>
              + {x.rule_type} · {x.column_or_columns[0]}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Version history">
        {data?.history.map((x: any) => (
          <p key={x.rule_version}>
            {x.rule_version} · {date(x.created_at)} · {x.rule_count} rules
          </p>
        ))}
      </Card>
    </>
  );
}
