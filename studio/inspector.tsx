import { useEffect, useState } from "react";
import { type FileTab, type Engines, type Plan, call, download, post, withUploads } from "./api";
import { FilePick } from "./widgets";
import { Download, FileCheck2, Check, ArrowRight, Settings2, FileOutput, ScanLine } from "lucide-react";

import { WordEditor } from "./word-editor";
import { Sharing } from "./sharing";
import { TemplatePanel } from "./template";
import { Findings, type Audit } from "./findings";
import { Comparison } from "./comparison";
function routesForPublishing(engines?: Engines) {
  return ["word", "office"].filter((id) => engines?.routes[id]?.available);
}
export interface Props {
  engines?: Engines;
  visible: boolean;
  busy: string;

  doc: FileTab;
  t: (en: string, zh: string) => string;
  zh: boolean;
  run: (label: string, action: () => Promise<void>) => Promise<void>;
  fail: (msg: string) => void;
  jump: (page: number) => void;
}

export function Inspector({ engines, visible, busy, doc, t, zh, run, fail, jump }: Props) {
  const markdown = doc.ext === ".md",
    pdf = doc.ext === ".pdf",
    word = doc.ext === ".docx";
  const [mode, choose] = useState(""),
    [embed, attach] = useState(false),
    [toc, contents] = useState(false),
    [ocr, setOcr] = useState("eng");
  const [profile, setProfile] = useState<File>(),
    [baseline, setBaseline] = useState<File>(),
    [plan, proposal] = useState<Plan>();
  const [margin, mm] = useState(25),
    [binding, gutter] = useState(0),
    [anchor, detect] = useState("none");
  const [fit, setFit] = useState(false);
  const [area, show] = useState(pdf ? "layout" : "convert");
  const [screen, setScreen] = useState(false);
  const [review, reviewed] = useState<Audit>();
  const areas = [
    ["convert", t("Convert", "转换")],
    ...(pdf || word || markdown ? [["layout", t("Layout", "排版")]] : []),
    ...(word
      ? [
          ["edit", t("Edit", "编辑")],
          ["template", t("Template", "模板")],
        ]
      : []),
    ...(word || markdown ? [["review", t("Compare", "对比")]] : []),
  ];
  const [resolution, dpi] = useState(200),
    [section, start] = useState(1),
    [compiler, useCompiler] = useState(""),
    [preferred, setPreferred] = useState("");
  const routes = Object.entries(engines?.routes || {}).filter(([, r]) => r.source === doc.ext);
  const route =
    routes.find(([m]) => m === mode) ||
    routes.find(([m, r]) => m === "article" && r.available) ||
    routes.find(([, r]) => r.available) ||
    routes[0];
  const outputPdf = route?.[1].target === ".pdf",
    typeset = ["latex", "article"].includes(route?.[0]);
  const renderers = routesForPublishing(engines);
  const native = !!engines?.routes.word.available;
  const renderer = renderers.includes(preferred) ? preferred : renderers[0];
  const compilers = ["xelatex", "tectonic"].filter((name) => engines?.tools[name]);
  const publishable = !!renderer && (!markdown || !!engines?.routes.compose.available);
  useEffect(() => {
    proposal(undefined);
    reviewed(undefined);
    attach(false);
    contents(false);
  }, [doc.key, profile, margin, binding, anchor, fit, baseline]);
  function perform(action: string, label: string) {
    void run(label + " · " + doc.name, async () => {
      await withUploads(async (send) => {
        const key = doc.key || (await send(doc.ext, new Blob([doc.text || ""])));
        const config = {
          key,
          profile:
            action !== "convert" && profile
              ? await send(profile.name.toLowerCase().endsWith(".json") ? ".json" : ".yaml", profile)
              : undefined,
          baseline:
            baseline && ["audit", "check", "publish"].includes(action)
              ? await send(".pdf", baseline)
              : undefined,
          rules: {
            name: doc.name,
            page_mm: { top: margin, left: margin, bottom: margin, right: margin, gutter: binding },
            anchor,
            fit_tables: fit,
          },
          renderer,
          screen,
          tex: typeset ? compiler || compilers[0] : undefined,
          dpi: resolution,
          from_section: route?.[0] === "latex" ? section : 1,
          mode: route?.[0],
          embed: action === "convert" && outputPdf && embed,
          toc: typeset && toc,
          language: ocr,
          revision: plan?.revision,
          profile_revision: plan?.profile_revision,
        };
        if (action === "plan") {
          proposal(await call<Plan>(action, config));
          return;
        }
        if (action === "check") {
          reviewed(await call<Audit>("check", config));
          return;
        }
        const ext =
          action === "audit"
            ? ".review.html"
            : action === "publish"
              ? ".release.zip"
              : action === "apply"
                ? ".formatted.docx"
                : route[1].target;
        const response = await post(action, JSON.stringify(config));
        const file = await response.blob();
        const status = response.headers.get("X-Review-Status");
        if (status && status !== "pass")
          fail(
            t(
              "Review required. Open the report for the pending checks.",
              "文件已生成。请打开复核报告查看未通过的项目。",
            ),
          );
        download(file, doc.name.slice(0, -doc.ext.length) + ext);
      });
    });
  }
  if (!visible) return null;
  return (
    <aside className="settings">
      {areas.length > 1 && (
        <nav className="workbench-nav" aria-label={t("Document tasks", "文档操作")}>
          {areas.map(([id, name]) => (
            <button key={id} aria-pressed={id === area} onClick={() => show(id)}>
              {name}
            </button>
          ))}
        </nav>
      )}
      <div hidden={area !== "convert"}>
        <h4>
          <FileOutput />
          {t("Export", "导出文稿")}
        </h4>
        <select aria-label="Format" value={route?.[0] || ""} onChange={(e) => choose(e.target.value)}>
          {routes.map(([key, r]) => (
            <option value={key} key={key}>
              {r.target.slice(1).toUpperCase()} · {r.labels[+zh]}
              {r.available ? "" : " · " + t("Unavailable", "缺少组件")}
            </option>
          ))}
        </select>
        {route && !route[1].available && (
          <p role="status" className="warn">
            {t("Missing on this device", "本机缺少")} · {route[1].missing.join(", ")}
          </p>
        )}
        {typeset && compilers.length > 0 && (
          <select
            aria-label="TeX engine"
            value={compiler || compilers[0]}
            onChange={(e) => useCompiler(e.target.value)}
          >
            {compilers.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        {route?.[0] === "latex" && (
          <label className="check">
            {t("First section", "起始节")}
            <input type="number" min={1} value={section} onChange={(e) => start(Number(e.target.value))} />
          </label>
        )}
        {["ocr", "facsimile"].includes(route?.[0]) && (
          <label className="check">
            DPI
            <input
              type="number"
              min={1}
              value={resolution}
              onChange={(e) => dpi(Number(e.target.value))}
            />
          </label>
        )}
        {typeset && (
          <label className="check">
            <input type="checkbox" checked={toc} onChange={(e) => contents(e.target.checked)} />
            {t("Table of contents", "生成目录")}
          </label>
        )}
        {route?.[0] === "ocr" && (
          <input aria-label="OCR languages" value={ocr} onChange={(e) => setOcr(e.target.value)} />
        )}
        {outputPdf && (
          <label className="check">
            <input type="checkbox" checked={embed} onChange={(e) => attach(e.target.checked)} />
            {t("Attach entire source", "内嵌完整原稿")}
          </label>
        )}
        {embed && outputPdf && (
          <p className="warn">
            {t(
              "Anyone with this PDF can extract the full source, including revisions.",
              "PDF 收件人可以提取原稿，包括修订记录。",
            )}
          </p>
        )}
        <button
          className="primary"
          disabled={!route?.[1].available || !!busy}
          onClick={() => perform("convert", route[1].target)}
        >
          <Download />
          {t("Export", "导出")} {route?.[1].target.slice(1).toUpperCase()}
          <ArrowRight />
        </button>
      </div>
      {(pdf || word || markdown) && (
        <div hidden={area !== "layout"}>
          <h4>
            <Settings2 />
            {t("Print profile", "排版规范")}
          </h4>
          <FilePick
            title={t("Load YAML or JSON", "导入 YAML 或 JSON")}
            accept=".yaml,.yml,.json"
            file={profile}
            set={setProfile}
          />
          {!profile && (
            <>
              <div className="fields">
                {[
                  [t("Margin", "页边距"), margin, mm],
                  [t("Gutter", "装订线"), binding, gutter],
                ].map(([name, val, set]) => (
                  <label key={String(name)}>
                    {String(name)}
                    <div>
                      <input
                        type="number"
                        min="0"
                        aria-label={String(name)}
                        value={Number(val)}
                        onChange={(e) => (set as (n: number) => void)(Number(e.target.value))}
                      />
                      mm
                    </div>
                  </label>
                ))}
              </div>
              {!pdf && (
                <label className="check">
                  <input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} />
                  {t("Fit inline tables to column", "表格适配正文宽度")}
                </label>
              )}
              <select aria-label="Anchor" value={anchor} onChange={(e) => detect(e.target.value)}>
                <option value="none">{t("Bounds only", "仅检查边界")}</option>
                <option value="first">{t("Align first line", "首行对齐")}</option>
                <option value="leftmost">{t("Align leftmost text", "最左文字对齐")}</option>
              </select>
            </>
          )}
          <FilePick
            title={t("Earlier PDF (optional)", "旧版 PDF（可选）")}
            accept=".pdf"
            file={baseline}
            set={setBaseline}
          />
          {word && (
            <>
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => perform("plan", t("Preview", "预览改动"))}
              >
                <ScanLine />
                {t("Preview changes", "预览改动")}
              </button>
              {plan && (
                <>
                  <details open>
                    <summary>
                      {plan.changes.length} {t("changes", "项改动")}
                    </summary>
                    {plan.changes.map((c, i) => (
                      <p key={i}>
                        {c.target} · {c.property}
                        <br />
                        {JSON.stringify(c.before)} → {JSON.stringify(c.after)}
                      </p>
                    ))}
                  </details>
                  <button className="secondary" disabled={!!busy} onClick={() => perform("apply", "DOCX")}>
                    <Check />
                    {t("Save formatted copy", "排版另存")}
                  </button>
                </>
              )}
            </>
          )}
          {!pdf && renderers.length > 1 && (
            <select
              aria-label="Publishing engine"
              value={renderer}
              onChange={(e) => setPreferred(e.target.value)}
            >
              {renderers.map((id) => (
                <option value={id} key={id}>
                  {engines?.routes[id].labels[+zh]}
                </option>
              ))}
            </select>
          )}
          {!pdf && (
            <label className="check">
              <input type="checkbox" checked={screen} onChange={(e) => setScreen(e.target.checked)} />
              {t("Include screen PDF", "同时生成屏幕阅读版")}
            </label>
          )}
          {pdf && (
            <button
              className="primary"
              disabled={!!busy}
              onClick={() => perform("check", t("Check layout", "检查版面"))}
            >
              <ScanLine />
              {t("Check layout", "检查版面")}
            </button>
          )}
          {pdf && review && <Findings report={review} t={t} jump={jump} />}
          <button
            className="secondary"
            disabled={!!busy || (!pdf && !publishable)}
            onClick={() => perform(pdf ? "audit" : "publish", pdf ? "HTML" : "ZIP")}
          >
            <FileCheck2 />
            {pdf ? t("Save offline review", "导出离线复核") : t("Publish package", "生成交付包")}
          </button>
          {!pdf && engines && (
            <p>
              {publishable
                ? t("Word, PDF and review via ", "生成 Word、PDF 和复核报告，使用 ") +
                  (renderer === "word" ? "Microsoft Word" : "LibreOffice")
                : t("Requires ", "需要 ") +
                  [
                    ...(!renderer
                      ? [t("Microsoft Word or LibreOffice", "Microsoft Word 或 LibreOffice")]
                      : []),
                    ...(markdown ? engines.routes.compose.missing : []),
                  ].join(", ")}
            </p>
          )}
        </div>
      )}
      {word && (
        <div hidden={area !== "edit"}>
          <WordEditor doc={doc} t={t} busy={busy} run={run} />
        </div>
      )}
      {word && (
        <div hidden={area !== "template"}>
          <TemplatePanel doc={doc} t={t} busy={busy} run={run} />
        </div>
      )}
      {(word || markdown) && (
        <div hidden={area !== "review"}>
          <Comparison doc={doc} busy={busy} run={run} t={t} native={native} />
          {word && <Sharing doc={doc} busy={busy} run={run} t={t} native={native} />}
        </div>
      )}
    </aside>
  );
}
