import { Link } from "react-router-dom";
import { Plus, ArrowUpRight } from "lucide-react";
import Card, { Metric, Notice } from "../components/NeonCard";
import Gauge, { Trend } from "../components/QualityGauge";
import { useData, number, date } from "../api/client";
import { Run } from "../types";
export default function DashboardPage() {
  const { data: a, error } = useData("dashboard/summary"),
    t = useData("dashboard/trends");
  return (
    <>
      <div className="row spread">
        <h1>Overview</h1>
        <Link className="btn" to="/datasets?new=1">
          <Plus />
          New dataset
        </Link>
      </div>
      <Notice text={error || t.error} />
      {a && (
        <>
          <div className="metrics">
            <Metric label="Datasets" value={number(a.dataset_count)} />
            <Metric label="Clean rows" tone="lime" value={number(a.clean)} />
            <Metric
              label="Quarantined"
              tone="red"
              value={number(a.quarantined)}
            />
            <Metric
              label="Potential anomalies"
              tone="pink"
              value={number(a.anomalies)}
            />
          </div>
          <div className="cols">
            <Card title="Latest validation">
              <Gauge score={a.latest?.quality_score} />
              <p className="text-center">
                {a.latest?.dataset_name || "No validations yet"}
              </p>
            </Card>
            <Card title="Quality trend">
              <Trend items={t.data?.items || []} />
            </Card>
          </div>
          <Card title="Recent runs">
            {!a.recent_runs.length && (
              <p>
                Create a dataset to upload your first file and choose the checks
                that matter.
              </p>
            )}
            {a.recent_runs.map((x: Run) => (
              <Link
                className="listrow"
                key={x.run_id}
                to={
                  x.status === "SCHEMA_REVIEW_REQUIRED"
                    ? "/upload/" + x.dataset_id + "?run=" + x.run_id
                    : "/runs/" + x.dataset_id + "/" + x.run_id
                }
              >
                <div>
                  {x.dataset_name}
                  <small>
                    {date(x.created_at)} · {x.source_file_name}
                  </small>
                </div>
                <span className="tag">{x.status.replaceAll("_", " ")}</span>
                <b className="pink">{number(x.anomaly_count)} signals</b>
                <strong>{number(x.quality_score)}</strong>
                <ArrowUpRight />
              </Link>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
