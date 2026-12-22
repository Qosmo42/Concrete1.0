import { useState } from "react";
import { ListChecks } from "lucide-react";
import { call, output, download } from "./api";
import type { Props } from "./inspector";

type Inventory = {
  revision: string;
  properties: string[];
  review: Record<string, number>;
  external_links: number;
  hidden_runs: number;
  custom_xml: number;
  embeddings: number;
  custom_metadata: boolean;
};
type Decision = "keep" | "accept" | "reject";
export function Sharing({
  doc,
  t,
  busy,
  run,
  native,
}: Pick<Props, "doc" | "t" | "busy" | "run"> & { native: boolean }) {
  const [report, show] = useState<Inventory>();
  const [decision, decide] = useState<Decision>("keep");
  const [removeComments, remove] = useState(false);
  const [ready, confirm] = useState(false);
  function inspect() {
    void run(t("Check before sharing", "检查可共享内容"), async () => {
      show(await call<Inventory>("sharing", { key: doc.key }));
      confirm(false);
    });
  }
  function resolve(preview: boolean) {
    if (!report) return;
    const data = { key: doc.key, revision: report.revision, decision, removeComments, preview };
    void run(t("Resolve Word review", "处理 Word 修订"), async () => {
      if (preview) {
        await call("word-resolve", data);
        confirm(true);
        return;
      }
      download(await output("word-resolve", data), doc.name.replace(/\.docx$/i, ".resolved.docx"));
    });
  }
  return (
    <section className="sharing">
      <h4>
        <ListChecks />
        {t("Sharing and revisions", "共享与修订")}
      </h4>
      <button className="secondary" disabled={!!busy} onClick={inspect}>
        {t("Inspect document", "检查文档")}
      </button>
      {report && (
        <>
          <dl>
            <dt>{t("Populated metadata fields", "已填写的元数据")}</dt>
            <dd>{report.properties.join(", ") || "0"}</dd>
            <dt>{t("Insertions / deletions / comments", "插入 / 删除 / 批注")}</dt>
            <dd>
              {report.review.insertions} / {report.review.deletions} / {report.review.comments}
            </dd>
            <dt>
              {t("External links / hidden runs / embedded objects", "外部链接 / 隐藏文字段 / 嵌入对象")}
            </dt>
            <dd>
              {report.external_links} / {report.hidden_runs} / {report.embeddings}
            </dd>
            <dt>{t("Custom XML parts / custom metadata", "自定义 XML 部件 / 自定义元数据")}</dt>
            <dd>
              {report.custom_xml} / {report.custom_metadata ? t("Present", "有") : t("Absent", "无")}
            </dd>
          </dl>
          {native && (
            <>
              <select
                aria-label={t("Revision decision", "修订处理方式")}
                value={decision}
                onChange={(e) => {
                  decide(e.target.value as Decision);
                  confirm(false);
                }}
              >
                <option value="keep">{t("Keep tracked changes", "保留修订")}</option>
                <option value="accept">{t("Accept all changes", "接受全部修订")}</option>
                <option value="reject">{t("Reject all changes", "拒绝全部修订")}</option>
              </select>
              <label className="check">
                <input
                  type="checkbox"
                  checked={removeComments}
                  onChange={(e) => {
                    remove(e.target.checked);
                    confirm(false);
                  }}
                />
                {t("Remove comments from the copy", "删除副本中的批注")}
              </label>
              <button
                className="secondary"
                disabled={!!busy || (decision === "keep" && !removeComments)}
                onClick={() => resolve(true)}
              >
                {t("Preview decision", "预览处理")}
              </button>
              {ready && (
                <button className="primary" disabled={!!busy} onClick={() => resolve(false)}>
                  {t("Save new copy", "另存副本")}
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
