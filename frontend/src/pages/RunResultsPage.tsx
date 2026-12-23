import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api, number } from "../api/client";
import Card, { Metric, Notice } from "../components/NeonCard";
import Gauge from "../components/QualityGauge";
export default function RunResultsPage() {
  const { d, r } = useParams(),
    nav = useNavigate(),
    path = "datasets/" + d + "/runs/" + r;
  const [report, show] = useState<any>(),
    [run, set] = useState<any>(),
    [err, msg] = useState("");
  useEffect(() => {
    let live = true,
      t: number;
    show(undefined);
    set(undefined);
    msg("");
    async function poll() {
      try {
        const x = await api(path);
        if (!live) return;
        set(x);
        if (x.status === "SCHEMA_REVIEW_REQUIRED") {
          nav("/upload/" + d + "?run=" + r, { replace: true });
          return;
        }
        if (x.status.startsWith("COMPLETED")) {
          const rep = await api(path + "/results");
          if (live) show(rep);
          if (!["PENDING", "QUEUED"].includes(rep.notification_status)) return;
        }
        if (["FAILED", "CANCELLED"].includes(x.status)) {
          msg(x.error_message || x.status);
          return;
        }
        if (live) t = window.setTimeout(poll, 1000);
      } catch (x: any) {
        if (live) msg(x.message);
      }
    }
    poll();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [path]);
  async function download(artifact: string) {
    try {
      const a = await api(path + "/downloads?artifact=" + artifact);
      const link = document.createElement("a");
      link.href = a.url;
      link.download = "";
      link.click();
    } catch (x: any) {
      msg(x.message);
    }
  }
  const a = report;
  return (
    <>
      <div className="row spread">
        <h1>{a ? "Validation results" : "Processing"}</h1>
        <Link to={"/history/" + d}>Dataset history →</Link>
      </div>
      <code>{r}</code>
      <p role="status">
        {run?.status}{" "}
        {run?.chunks &&
          " · " + run.done.length + " / " + run.chunks + " chunks"}{" "}
        {a && " · Email " + a.notification_status}
      </p>
      <Notice text={err} />
      {a && (
        <>
          <div className="metrics">
            {[
              ["Records", a.row_count, "cyan"],
              ["Clean", a.clean_row_count, "lime"],
              ["Quarantined", a.quarantined_row_count, "red"],
              ["Potential anomalies", a.anomaly_count, "pink"],
            ].map(([k, v, c]) => (
              <Metric key={k} label={k} tone={c} value={number(v)} />
            ))}
          </div>
          <div className="cols">
            <Card title={a.dataset_name}>
              <Gauge score={a.quality_score} />
              <p className="text-center">{a.band}</p>
            </Card>
            <Card title="Quality dimensions">
              {Object.entries(a.dimensions).map(([k, v]: any) => (
                <div className="dimension" key={k}>
                  <span>{k}</span>
                  <progress value={v || 0} max={100} />
                  <b>{v == null ? "N/A" : number(v)}</b>
                </div>
              ))}
            </Card>
          </div>
          <div className="row">
            {["clean", "quarantine", "certificate", "report"].map((k) => (
              <button key={k} onClick={() => download(k)}>
                Download {k}
              </button>
            ))}
          </div>
          <Card title="Rule results">
            {a.rules.map((x: any) => (
              <div key={x.rule_id} className="listrow">
                <span className={x.status === "FAIL" ? "red" : "lime"}>
                  {x.status}
                </span>
                <b>{x.rule_name}</b>
                {x.affected_column}
                <small>{x.message}</small>
              </div>
            ))}
          </Card>
          <Card title="Potential anomalies">
            <p>
              Review these signals separately. Only row rule violations
              determine quarantine.
            </p>
            {a.anomalies.map((x: any, i: number) => (
              <details key={i}>
                <summary>
                  {x.column} · {x.method} · {x.affected_count} affected
                </summary>
                <p>
                  {x.explanation} Threshold {x.threshold} · {x.severity} ·
                  Sample rows {x.samples.join(", ") || "aggregate"}
                </p>
              </details>
            ))}
          </Card>
          <Link to={"/rules/" + d + "/" + r}>Review rules and rerun →</Link>
        </>
      )}
    </>
  );
}
