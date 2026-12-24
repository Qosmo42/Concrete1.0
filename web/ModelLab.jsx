import React from "react";
import {
  users,
  metrics,
  models,
  leader,
  benchmark,
  format,
  seconds,
} from "./snapshot";

export default function ModelLab() {
  return (
    <section>
      <h2>Model comparison</h2>
      <p>
        Top 10 · {users.length} profiles · ratings of 8 and up count as likes
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Model",
                "Precision@10",
                "Recall@10",
                "NDCG@10",
                "RMSE",
                "MAE",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.keys(models).map((m) => (
              <tr key={m} className={m === leader ? "best" : ""}>
                <th>{m}</th>
                {["precision", "recall", "ndcg", "rmse", "mae"].map((k) => (
                  <td key={k}>{metrics[m][k]?.toFixed(4) ?? "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <b>{leader} leads on NDCG.</b> The pool combines test titles with 300
        sampled titles before removing training history. This can favor popular
        shows. Only ALS predicts numeric ratings.
      </p>
      <h2>Processing time</h2>
      <p>Mean rating by title on cached pairs · full job {seconds} s</p>
      <div className="stats">
        {benchmark.map((b) => (
          <strong key={b.rows}>
            {format(b.rows)} rows · {b.seconds} s
          </strong>
        ))}
      </div>
    </section>
  );
}
