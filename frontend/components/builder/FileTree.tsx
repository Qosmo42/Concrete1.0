import Link from "next/link";
import { buildTree, fileAnchor, type TreeEntry, type TreeNode } from "@/lib/builder/content";
import { FOLDER_NOTES, STEPS } from "@/lib/builder/steps";

type Props = {
  entries: TreeEntry[];
  highlightStep?: number; // entries from this step are marked NEW
  showStepNumbers?: boolean;
  rootName?: string;
};

/** A project tree drawn with box characters; files link to the step that creates them. */
export default function FileTree({ entries, highlightStep, showStepNumbers, rootName = "mini-llm/" }: Props) {
  const root = buildTree(entries);
  const lines: React.ReactNode[] = [];

  const walk = (node: TreeNode, prefix: string) => {
    node.children.forEach((child, i) => {
      const last = i === node.children.length - 1;
      const isNew = highlightStep !== undefined && child.step === highlightStep;
      const step = STEPS[child.step - 1];
      const note = child.isDir ? FOLDER_NOTES[child.path] : undefined;
      const name = child.isDir ? `${child.name}/` : child.name;
      const href = !child.isDir && step ? `/model-builder/${step.slug}#${fileAnchor(child.path)}` : undefined;
      lines.push(
        <div key={child.path} className={`flex items-baseline gap-2 whitespace-pre ${isNew ? "bg-emerald-50" : ""}`}>
          <span className="text-slate-300">{prefix + (last ? "└── " : "├── ")}</span>
          {href ? (
            <Link href={href} className={`${isNew ? "font-semibold text-emerald-800" : "text-slate-700"} hover:underline`}>
              {name}
            </Link>
          ) : (
            <span className={child.isDir ? (isNew ? "font-semibold text-emerald-800" : "font-medium text-slate-900") : "text-slate-700"}>
              {name}
            </span>
          )}
          {isNew && <span className="rounded bg-emerald-600 px-1 text-[9px] font-bold text-white">NEW</span>}
          {showStepNumbers && !child.isDir && <span className="text-[10px] text-slate-400">step {child.step}</span>}
          {note && <span className="truncate text-[11px] text-slate-400"># {note}</span>}
        </div>,
      );
      if (child.isDir) walk(child, prefix + (last ? "    " : "│   "));
    });
  };
  walk(root, "");

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-[12.5px] leading-6">
      <div className="font-semibold text-slate-900">{rootName}</div>
      {lines}
    </div>
  );
}
