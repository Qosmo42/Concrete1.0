import { useMemo, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import type { Editor } from "../useEditor";
import { applyMatching, matchingParameters } from "../examples/upgrade";
import { IconButton } from "./common";

export function LegacyParameters({ edit }: { edit: Editor }) {
  const [dismissed, dismiss] = useState(() => [...edit.index.values()].some(r => r.c.parameters));
  const matches = useMemo(() => dismissed ? [] : matchingParameters(edit.project, edit.index),
    [dismissed, edit.project, edit.index]);
  if (!matches.length) return null;
  return <div className="row old-parameters">
    <SlidersHorizontal/>
    <span>这份旧示例有 {matches.length} 个字段可以拆成参数。</span>
    <button className="link" onClick={() => edit.confirm({
      title: "启用可调整的参数？",
      detail: "仅切换当前工程中与内置示例逐字相同、引用一致的 " + matches.length + " 个字段。保留原输入，生成正文不变。可以一次撤销。",
      accept: () => { if (edit.change(p => applyMatching(p, matches))) dismiss(true); },
    })}>启用参数</button>
    <IconButton label="收起参数提示" icon={X} onClick={() => dismiss(true)}/>
  </div>;
}
