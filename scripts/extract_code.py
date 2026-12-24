# -*- coding: utf-8 -*-
"""从软件项目源码中抽取代码鉴别材料的预处理清单。

规则（与软著代码材料排版要求对齐）：
- 按完整文件抽取，剔除纯空行；
- Tab 展开为 4 个空格；
- 单行超过 90 显示列（全角字符按 2 列）确定性折行，不丢字符；
- 文件切换处插入一行 "// File: <相对路径>" 标记（计入物理行）；
- 输出包含全部预处理后物理行的有序清单，供分页与排版使用；
- 源程序量 = 参与统计的源文件原始总行数（含空行与注释），不是材料行数。

用法：
  python extract_code.py --project <源码工程> --out <草稿/代码清单.json>
      [--include web/src,shared,server] [--ext .ts,.tsx,.js,.cjs,.mjs,.css]
      [--exclude-parts node_modules,dist,data,fixtures,.git,coverage] [--exclude-files vite.config.ts,tsconfig.json]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import unicodedata
from pathlib import Path

MAX_COLUMNS = 90
TAB_SIZE = 4


def display_width(text: str) -> int:
    width = 0
    for ch in text:
        width += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
    return width


def wrap_line(line: str, limit: int = MAX_COLUMNS) -> list[str]:
    """按显示列硬折行，不丢字符。"""
    if display_width(line) <= limit:
        return [line]
    out: list[str] = []
    buf: list[str] = []
    width = 0
    for ch in line:
        w = 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
        if width + w > limit and buf:
            out.append("".join(buf))
            buf = [ch]
            width = w
        else:
            buf.append(ch)
            width += w
    if buf:
        out.append("".join(buf))
    return out


def collect_files(project: Path, include_dirs: list[str], exts: set[str], exclude_parts: set[str], exclude_files: set[str]) -> list[Path]:
    files: list[Path] = []
    for inc in include_dirs:
        root = project / inc
        if not root.exists():
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in exclude_parts and not d.startswith(".")]
            for name in sorted(filenames):
                if Path(name).suffix.lower() not in exts:
                    continue
                if name in exclude_files:
                    continue
                files.append(Path(dirpath) / name)
    return files


# 页面与入口优先，服务端编排随后，底层算法最后：让审核员先读到界面与业务。
# 前缀可按项目的实际目录改写；没有命中的文件按 (10, 路径) 排在最后。
ORDER_PREFIXES = [
    ("web/src/main.tsx", (0, 0)),
    ("web/src/App.tsx", (0, 1)),
    ("web/src/api/", (1, 0)),
    ("web/src/components/", (2, 0)),
    ("web/src/pages/", (3, 0)),
    ("web/src/styles/", (4, 0)),
    ("shared/", (5, 0)),
    ("server/routes", (6, 0)),
    ("server/index", (6, 0)),
    ("server/services", (7, 0)),
    ("server/db", (7, 0)),
    ("server/bootstrap", (7, 0)),
    ("server/runtime/", (8, 0)),
    ("server/lib/rules/", (9, 1)),
    ("server/lib/", (9, 0)),
]


def order_key(path: str) -> tuple:
    normalized = path.replace("\\", "/")
    for prefix, (major, minor) in ORDER_PREFIXES:
        if normalized.startswith(prefix):
            return (major, minor, normalized)
    return (10, 0, normalized)


def main() -> int:
    parser = argparse.ArgumentParser(description="抽取软著代码鉴别材料清单")
    parser.add_argument("--project", required=True)
    parser.add_argument("--out", required=True, help="输出 JSON 清单路径")
    parser.add_argument("--include", default="web/src,shared,server", help="参与抽取的源码目录，逗号分隔（相对工程根）")
    parser.add_argument("--ext", default=".ts,.tsx,.js,.cjs,.mjs,.css", help="源码扩展名，逗号分隔")
    parser.add_argument("--exclude-parts", default="node_modules,dist,data,fixtures,.git,coverage", help="跳过这些目录名")
    parser.add_argument("--exclude-files", default="vite.config.ts,tsconfig.json", help="跳过这些文件名")
    args = parser.parse_args()

    project = Path(args.project).resolve()
    include_dirs = [s.strip().strip("/") for s in args.include.split(",") if s.strip()]
    exts = {"." + s.strip().lstrip(".").lower() for s in args.ext.split(",") if s.strip()}
    exclude_parts = {s.strip() for s in args.exclude_parts.split(",") if s.strip()}
    exclude_files = {s.strip() for s in args.exclude_files.split(",") if s.strip()}

    files = collect_files(project, include_dirs, exts, exclude_parts, exclude_files)
    if not files:
        raise SystemExit("没有找到可抽取的源码：请检查 --project 与 --include/--ext 参数")
    files.sort(key=lambda p: order_key(str(p.relative_to(project))))

    streams: list[str] = []
    manifest: list[dict] = []
    total_source_lines = 0
    for path in files:
        rel = str(path.relative_to(project)).replace("\\", "/")
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            text = path.read_text(encoding="gb18030", errors="replace")
        raw_lines = text.splitlines()
        total_source_lines += len(raw_lines)
        physical: list[str] = []
        for raw in raw_lines:
            expanded = raw.replace("\t", " " * TAB_SIZE).rstrip()
            if not expanded.strip():
                continue
            physical.extend(wrap_line(expanded))
        streams.append("// File: " + rel)
        streams.extend(physical)
        manifest.append(
            {
                "path": rel,
                "source_lines": len(raw_lines),
                "physical_lines": len(physical) + 1,
                "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
            }
        )

    payload = {
        "project": str(project),
        "include_dirs": include_dirs,
        "file_count": len(manifest),
        "source_lines_total": total_source_lines,
        "physical_lines_total": len(streams),
        "columns": MAX_COLUMNS,
        "files": manifest,
        "stream": streams,
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print("文件数: %d, 源程序行数: %d, 预处理后物理行数: %d" % (len(manifest), total_source_lines, len(streams)))
    print("清单已写入: " + str(out_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
