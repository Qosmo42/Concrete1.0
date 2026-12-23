import { useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, useData, upload, number } from "../api/client";
import Card, { Notice } from "../components/NeonCard";
import { CloudUpload } from "lucide-react";
export default function UploadWizardPage() {
  const { d = "" } = useParams(),
    [params] = useSearchParams(),
    nav = useNavigate(),
    r = params.get("run");
  const [file, set] = useState<File>(),
    [err, msg] = useState(""),
    [progress, pct] = useState(-1);
  const path = "datasets/" + d + "/",
    control = useRef(new AbortController()),
    type = file?.name.split(".").at(-1)?.toLowerCase();
  const { data, error } = useData(r ? path + "schema?run_id=" + r : ""),
    p = data?.pending;
  return (
    <>
      <Link to="/datasets">← Datasets</Link>
      <h1>{r ? "Schema review" : "Upload a file"}</h1>
      <Notice text={err || error} />
      {!r ? (
        <Card>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!file) return;
              msg("");
              const form = new FormData(e.currentTarget),
                options: Record<string, any> = Object.fromEntries(form);
              if (type === "csv") options.header = form.has("header");
              if (type === "xlsx") {
                for (const k of ["header_row", "first_row", "first_column"])
                  options[k] = Number(options[k]);
              }
              control.current = new AbortController();
              pct(0);
              try {
                const a = await upload(
                  d,
                  file,
                  options,
                  control.current.signal,
                  pct,
                );
                nav("/runs/" + d + "/" + a.run_id);
              } catch (x: any) {
                msg(x.message);
              } finally {
                pct(-1);
              }
            }}
          >
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                set(e.dataTransfer.files[0]);
              }}
            >
              <CloudUpload size={44} />
              {file?.name || "Drop a file here or browse"}
              <small>CSV · JSON · JSONL · Parquet · XLSX · up to 200 MB</small>
              <input
                type="file"
                aria-label="Choose file"
                accept=".csv,.json,.jsonl,.parquet,.xlsx"
                onChange={(e) => set(e.target.files?.[0])}
              />
            </label>
            {type === "csv" && (
              <div className="row">
                <label>
                  Delimiter
                  <input name="delimiter" defaultValue="," maxLength={1} />
                </label>
                <label>
                  Quote
                  <input name="quote" defaultValue={'"'} maxLength={1} />
                </label>
                <label>
                  Encoding
                  <select name="encoding">
                    <option>utf-8-sig</option>
                    <option>latin-1</option>
                    <option>cp1252</option>
                  </select>
                </label>
                <label className="row">
                  <input type="checkbox" name="header" defaultChecked />
                  Header
                </label>
              </div>
            )}
            {type?.startsWith("json") && (
              <label>
                Optional array or object key
                <input name="path" />
              </label>
            )}
            {type === "xlsx" && (
              <div className="row">
                <label>
                  Worksheet
                  <input name="sheet" placeholder="First sheet" />
                </label>
                {["header_row", "first_row", "first_column"].map((key, i) => (
                  <label key={key}>
                    {key.replace("_", " ")}
                    <input
                      type="number"
                      name={key}
                      defaultValue={i === 1 ? 2 : 1}
                      min={1}
                    />
                  </label>
                ))}
              </div>
            )}
            {progress < 0 ? (
              <button disabled={!file}>Upload and profile</button>
            ) : (
              <div className="row">
                <progress value={progress} max={100} />
                {progress}%
                <button type="button" onClick={() => control.current.abort()}>
                  Cancel upload
                </button>
              </div>
            )}
          </form>
        </Card>
      ) : (
        p && (
          <Card
            title={number(p.rows) + " rows · " + p.column_count + " columns"}
          >
            <p>
              {p.compatibility.policy} ·{" "}
              {p.compatibility.compatible ? "Compatible" : "Approval required"}{" "}
              · {data.approved.schema_version || "First upload"}
            </p>
            <div className="row">
              {p.compatibility.changes.map((c: any, i: number) => (
                <span className="tag" key={i}>
                  {c.kind} · {c.column} {c.detail}
                </span>
              ))}
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Column</th>
                    <th>Type</th>
                    <th>Missing</th>
                    <th>Distinct</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(p.columns).map(([k, c]: any) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td>{c.type}</td>
                      <td>{c.nulls}</td>
                      <td>{c.distinct}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              onClick={async () => {
                try {
                  await api(path + "schema/approve", "POST", {
                    run_id: r,
                    expected: data.approved.schema_version || "",
                  });
                  nav("/rules/" + d + "/" + r);
                } catch (e: any) {
                  msg(e.message);
                }
              }}
            >
              Approve schema
            </button>
          </Card>
        )
      )}
    </>
  );
}
