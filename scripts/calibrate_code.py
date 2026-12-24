# -*- coding: utf-8 -*-
"""自动标定并生成代码鉴别材料（前 30 页 / 后 30 页），以真实排版引擎的分页为准。

背景：代码正文 8pt、固定行距 13pt、A4 四边 1.8cm 时每页约 56 行；不同目录/字符密度下能排的
行数会浮动。本脚本对“取前 n 行 / 取后 n 行”做二分搜索，找到页数恰好为目标页数（默认 30）的
最大 n，再据此生成正式文件并写 代码校准.json。

分页仲裁后端（layout_backend.py 自动选择）：
  - 装了 Microsoft Word → 用 Word COM 实测；
  - 没装 Word → 用 LibreOffice 无头模式转 PDF 后数页。
两套后端对纯代码文档的分页一致（固定行距），结果 JSON 的 engine 字段标明实际后端。

用法：
  python calibrate_code.py --stream 草稿/代码清单.json \
      --front-out 正式资料/<全称>-代码(前30页).docx \
      --back-out  正式资料/<全称>-代码(后30页).docx \
      --header "<全称> V1.0" [--target-pages 30] [--calib-out 草稿/代码校准.json]
"""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import shutil
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_docx import build_code  # noqa: E402
from layout_backend import detect_backend, measure_many  # noqa: E402


def build_probe(stream: str, out: Path, lines: int, position: str, header: str, target: int) -> None:
    args = SimpleNamespace(
        stream=stream, out=str(out), lines=lines, position=position,
        start_page=1 if position == "front" else target + 1, header=header,
    )
    with contextlib.redirect_stdout(io.StringIO()):
        build_code(args)


def main() -> int:
    parser = argparse.ArgumentParser(description="实测标定并生成前后各 30 页代码 DOCX")
    parser.add_argument("--stream", required=True)
    parser.add_argument("--front-out", required=True)
    parser.add_argument("--back-out", required=True)
    parser.add_argument("--header", required=True, help="页眉左侧文字：软件全称 + 空格 + 版本号")
    parser.add_argument("--target-pages", type=int, default=30)
    parser.add_argument("--calib-out", default="", help="校准结果 JSON；缺省写到代码清单同目录的 代码校准.json")
    args = parser.parse_args()

    target = args.target_pages
    stream_path = Path(args.stream).resolve()
    payload = json.loads(stream_path.read_text(encoding="utf-8"))
    stream: list[str] = payload["stream"]
    total = len(stream)
    if total < target * 2 * 10:
        raise SystemExit("物理行仅 %d 行，明显不足以排满前后各 %d 页；请先补充源码。" % (total, target))

    engine = detect_backend()
    print("排版后端：%s；开始实测标定（目标每份 %d 页）…" % (engine, target), flush=True)

    workdir = Path(tempfile.mkdtemp(prefix="skillcal-"))
    cache: dict[tuple[str, int], int] = {}
    try:
        def pages(position: str, n: int) -> int:
            key = (position, n)
            if key in cache:
                return cache[key]
            out = workdir / ("probe-%s-%d.docx" % (position, n))
            build_probe(str(stream_path), out, n, position, args.header, target)
            stat = measure_many([str(out)])[0]
            cache[key] = int(stat["pages"])
            return cache[key]

        def find(position: str) -> int:
            lo, hi, best = 1, total, 0
            while lo <= hi:
                mid = (lo + hi) // 2
                got = pages(position, mid)
                print("  [%s] 试排 %d 行 -> %d 页" % (position, mid, got), flush=True)
                if got <= target:
                    best = max(best, mid)
                    lo = mid + 1
                else:
                    hi = mid - 1
            return best

        front = find("front")
        back = find("back")
        print("标定结果：前 %d 行、后 %d 行" % (front, back))

        if front <= 0 or back <= 0:
            raise SystemExit("无法排出有效页数，请检查排版后端是否可用与源码量。")
        if front + back > total:
            raise SystemExit(
                "前后选材会重叠：可用物理行 %d，前 %d + 后 %d = %d。请继续开发扩写源码，或减少单份页数模式。"
                % (total, front, back, front + back))
        if pages("front", front) < target:
            raise SystemExit("全部源码排满也达不到 %d 页（前 %d 行仅 %d 页）：源码量不足，请补充真实代码。" % (target, front, pages("front", front)))
        if pages("back", back) < target:
            raise SystemExit("后 %d 页排不满（后 %d 行仅 %d 页）：源码量不足，请补充真实代码。" % (target, back, pages("back", back)))

        front_out, back_out = Path(args.front_out), Path(args.back_out)
        front_out.parent.mkdir(parents=True, exist_ok=True)
        back_out.parent.mkdir(parents=True, exist_ok=True)
        build_probe(str(stream_path), front_out, front, "front", args.header, target)
        build_probe(str(stream_path), back_out, back, "back", args.header, target)

        # 最终复核：两份必须各自恰好等于目标页数
        checks = measure_many([str(front_out), str(back_out)])
        fp, bp = int(checks[0]["pages"]), int(checks[1]["pages"])
        if fp != target or bp != target:
            raise SystemExit("最终复核页数不符：前 %d 页 / 后 %d 页（要求各 %d 页）。" % (fp, bp, target))

        calib = {
            "header": args.header,
            "target_pages": target,
            "front_lines": front,
            "back_lines": back,
            "front_pages": fp,
            "back_pages": bp,
            "total_physical_lines": total,
            "engine": engine,
            "generated_at": datetime.now().isoformat(timespec="seconds"),
        }
        calib_path = Path(args.calib_out) if args.calib_out else stream_path.parent / "代码校准.json"
        calib_path.parent.mkdir(parents=True, exist_ok=True)
        calib_path.write_text(json.dumps(calib, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("完成[%s]：前 %d 行=%d 页，后 %d 行=%d 页；校准文件 %s" % (engine, front, fp, back, bp, calib_path))
        return 0
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
