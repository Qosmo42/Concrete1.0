import { Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { api, useData, number, date } from "../api/client";
import { Trend } from "../components/QualityGauge";
import Card, { Notice } from "../components/NeonCard";
import { Run } from "../types";
export default function DatasetHistoryPage() {
  const { d } = useParams(),
    path = "datasets/" + d + "/",
    [page, set] = useState(1);
  const { data, error } = useData(path + "runs?page_size=50&page=" + page),
    s = useData(path + "schema/history"),
    t = useData("dashboard/trends?dataset_id=" + d),
    v = useData(path + "rules");
  const items: Run[] = data?.items || [],
    done = items.filter((x) => x.status.startsWith("COMPLETED"));
  const [choice, pick] = useState(["", ""]),
    first = done.find((x) => x.run_id === choice[0]) || done[0],
    second = done.find((x) => x.run_id === choice[1]) || done[1],
    left = useData(first ? path + "runs/" + first.run_id + "/results" : ""),
    right = useData(second ? path + "runs/" + second.run_id + "/results" : ""),
    alertData = useData(path + "alerts"),
    [alertValues, setAlertValues] = useState({
      quality_score_below: "",
      quarantined_percentage_above: "",
    }),
    [alertMessage, setAlertMessage] = useState(""),
    [alertSaving, setAlertSaving] = useState(false);
  useEffect(() => {
    if (alertData.data) {
      setAlertValues({
        quality_score_below: alertData.data.quality_score_below ?? "",
        quarantined_percentage_above:
          alertData.data.quarantined_percentage_above ?? "",
      });
    }
  }, [alertData.data]);
  const leftReport = left.data,
    rightReport = right.data,
    leftRules = leftReport?.rules || [],
    rightRules = rightReport?.rules || [],
    ruleKey = (x: any) =>
      x.rule_id || [x.rule_type, x.affected_column, x.rule_name].join("|"),
    leftRuleMap = new Map(leftRules.map((x: any) => [ruleKey(x), x])),
    rightRuleMap = new Map(rightRules.map((x: any) => [ruleKey(x), x])),
    ruleKeys = [...new Set([...leftRuleMap.keys(), ...rightRuleMap.keys()])],
    leftColumns = leftReport?.profile?.columns || {},
    rightColumns = rightReport?.profile?.columns || {},
    columnNames = [...new Set([...Object.keys(leftColumns), ...Object.keys(rightColumns)])];
  return (
    <>
      <div className="row spread">
        <h1>Dataset history</h1>
        <Link className="btn" to={"/upload/" + d}>
          Upload another file
        </Link>
      </div>
      <Notice text={error || s.error || t.error || v.error} />
      <Card title="Compare runs">
        {done.length < 2 ? (
          <p>Complete two validations to compare runs.</p>
        ) : (
          <>
            <div className="cols">
              {[0, 1].map((i) => {
                const row = i === 0 ? first : second;
                if (!row) return null;
                return (
                  <div key={i}>
                    <label>
                      Run {i + 1}
                      <select
                        value={row.run_id}
                        onChange={(e) =>
                          pick(
                            choice.map((a, j) => (i === j ? e.target.value : a)),
                          )
                        }
                      >
                        {done.map((x) => (
                          <option key={x.run_id} value={x.run_id}>
                            {x.source_file_name} · {x.run_id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <strong className="cyan">{number(row.quality_score)} / 100</strong>
                    <p>{number(row.clean_row_count)} clean · {number(row.quarantined_row_count)} quarantined · {number(row.anomaly_count)} signals</p>
                    <Link to={"/runs/" + d + "/" + row.run_id}>Open report</Link>
                  </div>
                );
              })}
            </div>
            {first && second && (
              <>
              {left.error || right.error ? (
                <Notice text={left.error || right.error} />
              ) : !leftReport || !rightReport ? (
                <p>Loading run reports…</p>
              ) : (
                <>
                  <h3>Summary changes (Run 2 − Run 1)</h3>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr><th>Metric</th><th>Run 1</th><th>Run 2</th><th>Change</th></tr>
                      </thead>
                      <tbody>
                        {[
                          ["Quality score", leftReport.quality_score, rightReport.quality_score],
                          ["Clean rows", leftReport.clean_row_count, rightReport.clean_row_count],
                          ["Quarantined rows", leftReport.quarantined_row_count, rightReport.quarantined_row_count],
                          ["Potential anomalies", leftReport.anomaly_count, rightReport.anomaly_count],
                        ].map(([label, a, b]) => (
                          <tr key={String(label)}>
                            <td>{label}</td><td>{number(a)}</td><td>{number(b)}</td>
                            <td>{a == null || b == null ? "N/A" : number(Number(b) - Number(a))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <h3>Rule-result changes</h3>
                  {!ruleKeys.length ? <p>No rule results available.</p> : (
                    <div className="scroll">
                      <table>
                        <thead><tr><th>Rule</th><th>Run 1</th><th>Run 2</th><th>Failed rows Δ</th></tr></thead>
                        <tbody>
                          {ruleKeys.map((key) => {
                            const a: any = leftRuleMap.get(key), b: any = rightRuleMap.get(key);
                            return <tr key={String(key)}>
                              <td>{(b || a).rule_name} · {(b || a).affected_column}</td>
                              <td>{a ? a.status + " · " + number(a.records_failed) : "Not present"}</td>
                              <td>{b ? b.status + " · " + number(b.records_failed) : "Not present"}</td>
                              <td>{!a || !b ? "N/A" : number(Number(b.records_failed) - Number(a.records_failed))}</td>
                            </tr>;
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <h3>Column and schema changes</h3>
                  {!columnNames.length ? <p>No column profiles available.</p> : (
                    <div className="scroll">
                      <table>
                        <thead><tr><th>Column</th><th>Run 1 type / null rate</th><th>Run 2 type / null rate</th><th>Schema change</th><th>Null-rate Δ</th></tr></thead>
                        <tbody>
                          {columnNames.map((name) => {
                            const a = leftColumns[name], b = rightColumns[name];
                            const nullDelta = a && b ? Number(b.null_pct) - Number(a.null_pct) : null;
                            return <tr key={name}>
                              <td>{name}</td>
                              <td>{a ? a.type + " · " + number(a.null_pct) + "%" : "Not present"}</td>
                              <td>{b ? b.type + " · " + number(b.null_pct) + "%" : "Not present"}</td>
                              <td>{!a ? "Added" : !b ? "Removed" : a.type !== b.type ? a.type + " → " + b.type : "Unchanged"}</td>
                              <td>{nullDelta == null ? "N/A" : number(nullDelta) + " pp"}</td>
                            </tr>;
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p>Schema versions: {leftReport.schema_version || "—"} → {rightReport.schema_version || "—"}</p>
                </>
              )}
              </>
            )}
          </>
        )}
      </Card>
      <Card title="Dataset threshold alerts">
        <p>Alerts go to your account email only when a configured threshold is breached. A threshold alert email is not sent when no threshold matches.</p>
        <Notice text={alertMessage || alertData.error} />
        {alertData.data && (
          <form onSubmit={async (e) => {
            e.preventDefault();
            setAlertSaving(true);
            setAlertMessage("");
            try {
              await api(path + "alerts", "PUT", {
                quality_score_below: alertValues.quality_score_below === "" ? null : Number(alertValues.quality_score_below),
                quarantined_percentage_above: alertValues.quarantined_percentage_above === "" ? null : Number(alertValues.quarantined_percentage_above),
              });
              alertData.refresh();
              setAlertMessage("Alert thresholds saved.");
            } catch (x: any) {
              setAlertMessage(x.message);
            } finally {
              setAlertSaving(false);
            }
          }}>
            <div className="row">
              <label>Alert if quality score falls below (0–100)
                <input type="number" min="0" max="100" step="0.1" value={alertValues.quality_score_below} onChange={(e) => setAlertValues({ ...alertValues, quality_score_below: e.target.value })} />
              </label>
              <label>Alert if quarantined rows exceed (%) (0–100)
                <input type="number" min="0" max="100" step="0.1" value={alertValues.quarantined_percentage_above} onChange={(e) => setAlertValues({ ...alertValues, quarantined_percentage_above: e.target.value })} />
              </label>
              <button disabled={alertSaving}>{alertSaving ? "Saving…" : "Save alert thresholds"}</button>
            </div>
          </form>
        )}
      </Card>
      <div className="cols">
        <Card title="Version history">
          <p>
            Schema ·{" "}
            {s.data?.items.map((a: any) => a.schema_version).join(", ") || "—"}
          </p>
          <p>
            Rules ·{" "}
            {v.data?.history.map((a: any) => a.rule_version).join(", ") || "—"}
          </p>
        </Card>
        <Card title="Trend">
          <Trend items={t.data?.items || []} />
        </Card>
      </div>
      <Card title="All runs">
        {items.map((x) => (
          <Link
            className="listrow"
            key={x.run_id}
            to={"/runs/" + d + "/" + x.run_id}
          >
            <span>
              {date(x.created_at)} · {x.source_file_name}
            </span>
            <span className="tag">{x.status}</span>
            <code>{x.run_id.slice(0, 8)}</code>
          </Link>
        ))}
        {data?.total > 50 && (
          <div className="row">
            <button disabled={page === 1} onClick={() => set(page - 1)}>
              Previous
            </button>
            <button
              disabled={page * 50 >= data.total}
              onClick={() => set(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
