# -*- coding: utf-8 -*-
"""从代码清单与申请表信息生成：正式资料用的 申请表信息.txt 与 草稿/代码提取清单.md。

用法：
  python make_manifest.py --md 草稿/申请表信息.md --stream 草稿/代码清单.json \
      --txt-out 正式资料/申请表信息.txt --manifest-out 草稿/代码提取清单.md \
      [--calibration 草稿/代码校准.json] [--front N --back N]

前后页选材行数优先取 --front/--back；否则读 --calibration（缺省为代码清单同目录的 代码校准.json，
由 calibrate_code.py 生成）。
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def read_fields(md_path: Path) -> dict[str, str]:
    fields: dict[str, str] = {}
    for line in md_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("➤") and "：" in line:
            key, value = line[1:].split("：", 1)
            fields[key.strip()] = value.strip()
    return fields


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--md", required=True)
    parser.add_argument("--stream", required=True)
    parser.add_argument("--txt-out", required=True)
    parser.add_argument("--manifest-out", required=True)
    parser.add_argument("--calibration", default="")
    parser.add_argument("--front", type=int, default=0)
    parser.add_argument("--back", type=int, default=0)
    args = parser.parse_args()

    md_path, stream_path = Path(args.md), Path(args.stream)
    fields = read_fields(md_path)
    name = fields.get("软件全称", "（未在申请表信息中找到软件全称）")
    version = fields.get("版本号", "V1.0")

    front, back = args.front, args.back
    if front <= 0 or back <= 0:
        calib_path = Path(args.calibration) if args.calibration else stream_path.parent / "代码校准.json"
        if calib_path.exists():
            calib = json.loads(calib_path.read_text(encoding="utf-8"))
            front = front or int(calib.get("front_lines", 0))
            back = back or int(calib.get("back_lines", 0))
    if front <= 0 or back <= 0:
        raise SystemExit("缺少前后页选材行数：请先运行 calibrate_code.py 生成 代码校准.json，或传 --front/--back。")

    # 申请表信息.txt：只保留 ➤ 字段行
    fields_txt = [line for line in md_path.read_text(encoding="utf-8").splitlines() if line.strip().startswith("➤")]
    Path(args.txt_out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.txt_out).write_text("\n".join(fields_txt) + "\n", encoding="utf-8")

    payload = json.loads(stream_path.read_text(encoding="utf-8"))
    stream: list[str] = payload["stream"]
    total = len(stream)

    def files_of(chunk: list[str]) -> set[str]:
        return {row[len("// File: "):] for row in chunk if row.startswith("// File: ")}

    front_files = files_of(stream[:front])
    back_files = files_of(stream[total - back:])
    rows = []
    for item in payload["files"]:
        in_front = item["path"] in front_files
        in_back = item["path"] in back_files
        mark = "前30页" if in_front else ("后30页" if in_back else "未入选")
        if in_front and in_back:
            mark = "前30页、后30页"
        rows.append((item["path"], item["source_lines"], mark))

    inc_dirs = "、".join(payload.get("include_dirs", [])) or "项目源码目录"
    out: list[str] = []
    out.append("# 代码提取清单")
    out.append("")
    out.append("软件名称：" + name)
    out.append("版本号：" + version)
    out.append("")
    out.append("## 一、抽取范围与口径")
    out.append("")
    out.append("| 项目 | 数值 | 说明 |")
    out.append("| --- | --- | --- |")
    out.append("| 参与统计的源文件 | %d 个 | 项目内 %s 源码 |" % (payload["file_count"], inc_dirs))
    out.append("| 源程序总行数 | %d 行 | 含空行与注释，用于申请表的源程序量字段 |" % payload["source_lines_total"])
    out.append("| 预处理后物理行 | %d 行 | 去掉纯空行、制表符展开、超过 90 显示列硬折行之后 |" % payload["physical_lines_total"])
    out.append("| 前 30 页选材 | %d 行 | 按文件顺序从头截取，排版引擎实测 30 页 |" % front)
    out.append("| 后 30 页选材 | %d 行 | 按文件顺序从尾部截取，排版引擎实测 30 页 |" % back)
    out.append("")
    out.append("## 二、文件级抽取记录")
    out.append("")
    out.append("| 文件 | 源程序行数 | 材料归属 |")
    out.append("| --- | ---: | --- |")
    for path, count, mark in rows:
        out.append("| %s | %d | %s |" % (path, count, mark))
    out.append("")
    out.append("## 三、排版参数")
    out.append("")
    out.append("代码正文采用 Consolas 与宋体 8 磅，固定行距 13 磅，A4 纸张四边页边距 1.8 厘米，页眉左侧为软件全称与版本号，右侧为页码，后 30 页页码从第 31 页起。每个物理行对应一个段落，不插入人工分页符。")
    Path(args.manifest_out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.manifest_out).write_text("\n".join(out) + "\n", encoding="utf-8")
    print("已生成 %s（%d 行字段）与 %s；前/后选材 %d/%d 行" % (args.txt_out, len(fields_txt), args.manifest_out, front, back))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
