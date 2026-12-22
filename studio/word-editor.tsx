import { useState } from "react";
import { PenLine } from "lucide-react";
import { call, download, output } from "./api";
import type { Props } from "./inspector";

type ParagraphSpec = { text: string; style?: string; page_break_before?: boolean };
type Insertion = { target: string; action: "insert_after" | "insert_before"; paragraphs: ParagraphSpec[] };
export function WordEditor({ doc, t, busy, run }: Pick<Props, "doc" | "t" | "busy" | "run">) {
  const [query, search] = useState(""),
    [target, select] = useState("");
  const [side, chooseSide] = useState<Insertion["action"]>("insert_after");
  const [title, heading] = useState(""),
    [body, write] = useState(""),
    [onNewPage, newPage] = useState(false);
  const [bodyStyle, style] = useState("");
  const [prepared, setPrepared] = useState<{ revision: string; operations: Insertion[] }>();
  const revision = doc.info?.revision;
  const eligible = (doc.info?.blocks ?? []).filter((b) => b.id && !b.protected && !b.table);
  const selected = eligible.find((b) => b.id === target) ?? eligible.at(-1);
  const candidates = eligible
    .filter((b) => b.id !== selected?.id && b.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .slice(0, 60);
  function clear() {
    setPrepared(undefined);
  }
  function preview() {
    if (!selected?.id || !revision) return;
    const paragraphs: ParagraphSpec[] = body
      .split(/\r?\n\s*\r?\n/)
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({ text, style: bodyStyle || undefined }));
    if (title.trim()) paragraphs.unshift({ text: title.trim(), style: "Heading 1" });
    if (!paragraphs.length) return;
    if (onNewPage) paragraphs[0].page_break_before = true;
    const request = { revision, operations: [{ target: selected.id, action: side, paragraphs }] };
    void run(t("Preview insertion", "预览新增正文"), async () => {
      await call("revise", { key: doc.key, ...request, preview: true });
      setPrepared(request);
    });
  }
  function save() {
    if (!prepared) return;
    void run(t("Save Word copy", "另存 Word 文档"), async () => {
      const file = await output("revise", { key: doc.key, ...prepared, preview: false });
      download(file, doc.name.replace(/\.docx$/i, ".edited.docx"));
    });
  }
  return (
    <section className="word-editor">
      <h4>
        <PenLine />
        {t("Insert a section", "插入章节")}
      </h4>
      {!selected ? (
        <p>{t("No editable paragraph anchors in this document.", "当前文档没有可作为插入位置的段落。")}</p>
      ) : (
        <>
          <label>
            {t("Find a paragraph", "查找段落")}
            <input value={query} onChange={(e) => search(e.target.value)} />
          </label>
          <label>
            {t("Insertion anchor", "定位段落")}
            <select
              value={selected.id}
              onChange={(e) => {
                select(e.target.value);
                clear();
              }}
            >
              {[selected, ...candidates].map((b) => (
                <option key={b.id} value={b.id}>
                  {b.paragraph + 1} · {b.text.slice(0, 80) || t("Empty paragraph", "空段落")}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Insert", "插入位置")}
            <select
              value={side}
              onChange={(e) => {
                chooseSide(e.target.value as Insertion["action"]);
                clear();
              }}
            >
              <option value="insert_after">{t("After this paragraph", "此段之后")}</option>
              <option value="insert_before">{t("Before this paragraph", "此段之前")}</option>
            </select>
          </label>
          <label>
            {t("Heading (optional)", "一级标题（可选）")}
            <input
              value={title}
              onChange={(e) => {
                heading(e.target.value);
                clear();
              }}
            />
          </label>
          <label>
            {t("Body style", "正文样式")}
            <select
              value={bodyStyle}
              onChange={(e) => {
                style(e.target.value);
                clear();
              }}
            >
              <option value="">{t("Document default", "文档默认值")}</option>
              {(doc.info?.paragraph_styles ?? []).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Body (blank line between paragraphs)", "正文（用空行分段）")}
            <textarea
              value={body}
              onChange={(e) => {
                write(e.target.value);
                clear();
              }}
              rows={6}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={onNewPage}
              onChange={(e) => {
                newPage(e.target.checked);
                clear();
              }}
            />
            {t("Start on a new page", "另起一页")}
          </label>
          <button
            className="secondary"
            onClick={preview}
            disabled={!!busy || !(body.trim() || title.trim())}
          >
            {t("Preview insertion", "预览插入")}
          </button>
          {prepared && (
            <>
              <p role="status">
                {prepared.operations[0].paragraphs.length}{" "}
                {t("paragraphs ready to insert", "个段落可插入")}
              </p>
              <button className="primary" onClick={save} disabled={!!busy}>
                {t("Save edited copy", "另存修改稿")}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
