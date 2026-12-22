import { useState } from "react";
import { FilePenLine } from "lucide-react";
import { call, download, output } from "./api";
import { FilePick } from "./widgets";
import type { Props } from "./inspector";

type Fields = { revision: string; controls: { tag: string; editable: boolean; part: string }[] };
type Preview = { controls?: Record<string, number>; records?: Record<string, Record<string, number>> };
type Input = { revision: string; values?: Record<string, string>; table?: string; format?: string };
export function TemplatePanel({ doc, t, busy, run }: Pick<Props, "doc" | "t" | "busy" | "run">) {
  const [fields, setFields] = useState<Fields>();
  const [values, setValues] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File>();
  const [pending, stage] = useState<{ action: string; input: Input; result: Preview }>();
  const byTag = new Map<string, boolean>();
  fields?.controls.forEach(({ tag, editable }) => byTag.set(tag, editable && (byTag.get(tag) ?? true)));
  async function inspect() {
    await run(t("Read template fields", "读取模板字段"), async () => {
      setFields(await call<Fields>("template-fields", { key: doc.key }));
      stage(undefined);
    });
  }
  async function prepare() {
    if (!fields) return;
    const revision = fields.revision;
    await run(t("Preview filled fields", "预览填充"), async () => {
      const action = file ? "template-merge" : "template-fill";
      const input: Input = file
        ? {
            revision,
            table: await file.text(),
            format: file.name.toLowerCase().endsWith(".csv") ? ".csv" : ".json",
          }
        : { revision, values };
      const result = await call<Preview>(action, { ...input, key: doc.key, preview: true });
      stage({ action, input, result });
    });
  }
  async function save() {
    if (!pending) return;
    await run(t("Generate documents", "生成文档"), async () => {
      const blob = await output(pending.action, { ...pending.input, key: doc.key, preview: false });
      download(blob, doc.name.slice(0, -doc.ext.length) + (file ? ".merged.zip" : ".filled.docx"));
    });
  }
  return (
    <section className="template">
      <h4>
        <FilePenLine />
        {t("Word template fields", "Word 模板字段")}
      </h4>
      <p>
        {t("Fill plain-text content controls by their Word tags.", "按 Word 标签填充纯文本内容控件。")}
      </p>
      <button className="secondary" disabled={!!busy} onClick={inspect}>
        {t("List fields", "读取字段")}
      </button>
      {fields && (
        <>
          {byTag.size === 0 && <p>{t("No tagged controls found.", "未找到带标签的控件。")}</p>}
          {byTag.size > 0 && (
            <>
              <FilePick
                title={t("Batch data (CSV or JSON)", "批量数据（CSV 或 JSON）")}
                accept=".csv,.json"
                file={file}
                set={(f) => {
                  setFile(f);
                  stage(undefined);
                }}
              />
              {!file &&
                Array.from(byTag).map(([tag, editable]) => (
                  <label key={tag}>
                    {tag}
                    <input
                      disabled={!editable}
                      value={values[tag] ?? ""}
                      placeholder={
                        editable ? t("Leave unchanged", "保持原值") : t("Unavailable", "不可填充")
                      }
                      onChange={(e) => {
                        setValues({ ...values, [tag]: e.target.value });
                        stage(undefined);
                      }}
                    />
                  </label>
                ))}
              <button
                className="secondary"
                disabled={!!busy || (!file && !Object.keys(values).length)}
                onClick={prepare}
              >
                {t("Preview fill", "预览填充")}
              </button>
              {pending && (
                <div aria-live="polite">
                  <ul>
                    {Object.entries<number | Record<string, number>>(
                      pending.result.controls ?? pending.result.records ?? {},
                    ).map(([name, count]) => (
                      <li key={name}>
                        {name} ·{" "}
                        {typeof count === "number"
                          ? count
                          : Object.values(count).reduce((a, b) => a + b, 0)}
                      </li>
                    ))}
                  </ul>
                  <button className="primary" disabled={!!busy} onClick={save}>
                    {t("Generate copy", "生成副本")}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
