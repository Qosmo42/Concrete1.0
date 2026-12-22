import { fileAnchor, highlight, langFor, readRepoFile } from "@/lib/builder/content";
import CodeViewer from "./CodeViewer";

/** One file to create: its path, why it exists, and its full code (read from the project). */
export default async function CodeFile({ path, why, index }: { path: string; why: string; index: number }) {
  const code = await readRepoFile(path);
  const lang = langFor(path);
  const lines = code ? code.split("\n").length - (code.endsWith("\n") ? 1 : 0) : 0;
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null;

  return (
    <section id={fileAnchor(path)} className="scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
          {index}
        </span>
        <code className="font-mono text-[13px] font-semibold text-slate-900">{path}</code>
        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-600">{lang}</span>
        <span className="text-[11px] text-slate-400">{code === "" ? "empty file" : `${lines} lines`}</span>
      </header>
      <p className="px-4 pt-3 text-sm text-slate-600">{why}</p>
      <p className="px-4 pt-1 text-[11px] text-slate-400">
        Create <code className="font-mono">{path}</code>
        {dir && (
          <>
            {" "}inside <code className="font-mono">{dir}/</code>
          </>
        )}{" "}
        and paste:
      </p>
      <div className="mt-2 border-t border-slate-100">
        {code === null ? (
          <p className="p-4 text-sm text-rose-600">File not found in the project: {path}</p>
        ) : code === "" ? (
          <p className="p-4 font-mono text-xs text-slate-400">(empty file: it only needs to exist)</p>
        ) : (
          <CodeViewer html={await highlight(code, lang)} code={code} lines={lines} />
        )}
      </div>
    </section>
  );
}
