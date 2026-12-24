# -*- coding: utf-8 -*-
"""提交前总校验：核对正式资料的页数、行数、结构、字段一致性与手册截图，并写出 生成报告.md。

用法：
  python verify_all.py <…/软件著作权申请资料> [--calibration <草稿/代码校准.json>]

排版数据由 layout_backend.py 提供：装了 Microsoft Word 用 Word 实测（权威口径）；
没有 Word 时用 LibreOffice 转 PDF 实测（报告里会写明后端）。OfficeCLI 可选：有则附带
OpenXML 结构校验，缺失时跳过并注明。
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from layout_backend import measure_many  # noqa: E402

_seq = [0]


def officecli_exe() -> str | None:
    exe = shutil.which("officecli")
    if exe:
        return exe
    default = Path.home() / "AppData" / "Local" / "OfficeCLI" / "officecli.exe"
    return str(default) if default.exists() else None


def officecli_validate(path: Path) -> str:
    """用临时副本校验：OfficeCLI validate 对同一路径有结果缓存，直接校验原文件可能返回上一次结论。"""
    exe = officecli_exe()
    if not exe:
        return "未安装（跳过）"
    _seq[0] += 1
    copy = Path(__file__).with_name("_validate_copy%d%s" % (_seq[0], path.suffix))
    copy.write_bytes(path.read_bytes())
    out = subprocess.run([exe, "validate", str(copy), "--json"], capture_output=True, text=True, encoding="utf-8", errors="replace")
    try:
        copy.unlink(missing_ok=True)
    except PermissionError:
        pass
    try:
        payload = json.loads(out.stdout)
        return "通过" if payload.get("success") else "有告警：" + str(payload.get("warnings"))[:200]
    except Exception:
        return "校验器输出异常"


def main() -> int:
    parser = argparse.ArgumentParser(description="软著材料提交前总校验")
    parser.add_argument("base")
    parser.add_argument("--calibration", default="", help="代码校准 JSON；缺省 <base>/草稿/代码校准.json")
    args = parser.parse_args()

    base = Path(args.base).resolve()
    formal = base / "正式资料"
    draft = base / "草稿"
    calib_path = Path(args.calibration) if args.calibration else draft / "代码校准.json"
    calib = json.loads(calib_path.read_text(encoding="utf-8")) if calib_path.exists() else {}
    report: list[str] = []
    ok = True
    notes: list[str] = []

    docxs = sorted(formal.glob("*.docx"))
    if not docxs:
        raise SystemExit("正式资料目录没有 DOCX：" + str(formal))
    stats_list = measure_many([str(p) for p in docxs])
    engine = stats_list[0].get("engine", "?")
    stats_by_name = {p.name: s for p, s in zip(docxs, stats_list)}

    report.append("# 材料生成报告")
    report.append("")
    report.append("生成时间：%s；生成方式：本地脚本流水线（代码抽取 → 实测标定 → 排版生成 → 实测复核）；排版测量后端：**%s**。"
                  % (datetime.now().strftime("%Y-%m-%d %H:%M:%S"), engine))
    report.append("")
    report.append("## 一、正式资料文件与页数")
    report.append("")
    report.append("| 文件 | 页数 | 行数 | 图片 | 结构校验 | 页眉 |")
    report.append("| --- | ---: | ---: | ---: | --- | --- |")

    for path in docxs:
        stats = stats_by_name[path.name]
        valid = officecli_validate(path)
        header = str(stats.get("header", "")).replace("\t", " ")
        report.append("| %s | %s | %s | %s | %s | %s |" % (
            path.name, stats["pages"], stats["lines"], stats["images"], valid, header[:60]))
        if path.name.endswith(("-代码(前30页).docx", "-代码(后30页).docx")):
            if stats["pages"] != 30:
                report.append("| ⚠ 页数不符合要求（应为 30 页） |")
                ok = False
            elif stats["pages"] and stats["lines"] / stats["pages"] < 50:
                report.append("| ⚠ 平均每页不足 50 行（%.1f 行/页） |" % (stats["lines"] / stats["pages"]))
                ok = False
        if path.name.endswith("_操作手册.docx") and stats["pages"] > 0:
            density = stats["lines"] / stats["pages"]
            if density < 30:
                msg = "手册平均每页 %.1f 行（%s 后端统计），低于 30 行/页" % (density, engine)
                if engine == "word":
                    report.append("| ⚠ " + msg + "，请加密版式或补写正文 |")
                    ok = False
                else:
                    notes.append(msg + "；非 Word 后端的行数口径与 Word 略有差异，提交前请在 Word/WPS 中复核。")
        if valid not in ("通过", "未安装（跳过）"):
            ok = False

    code_front = [n for n in stats_by_name if n.endswith("-代码(前30页).docx")]
    code_back = [n for n in stats_by_name if n.endswith("-代码(后30页).docx")]
    manual = [n for n in stats_by_name if n.endswith("_操作手册.docx")]
    for label, found in (("代码(前30页)", code_front), ("代码(后30页)", code_back), ("操作手册", manual)):
        if not found:
            report.append("| ⚠ 缺少正式文件：%s |" % label)
            ok = False

    report.append("")
    report.append("## 二、口径与一致性核对")
    report.append("")

    txt = formal / "申请表信息.txt"
    fields: dict[str, str] = {}
    if txt.exists():
        for line in txt.read_text(encoding="utf-8").splitlines():
            if line.startswith("➤") and "：" in line:
                key, value = line[1:].split("：", 1)
                fields[key.strip()] = value.strip()
    manifest_path = draft / "代码清单.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {"source_lines_total": 0}

    rows = []
    rows.append(("申请字段数", "%d 项" % len(fields), "≥23 项", len(fields) >= 23))
    source_ok = str(manifest.get("source_lines_total")) == fields.get("源程序量")
    rows.append(("源程序量与清单一致", "%s / %s" % (fields.get("源程序量"), manifest.get("source_lines_total")), "一致", source_ok))
    rows.append(("页数字段", fields.get("页数", ""), "60", fields.get("页数") == "60"))
    main_len = len(re.sub(r"\s", "", fields.get("软件的主要功能", "")))
    rows.append(("主要功能非空白字符", str(main_len), "500~1300", 500 <= main_len <= 1300))
    if calib:
        rows.append(("代码材料选材行数", "%s / %s 行（前/后）" % (calib.get("front_lines"), calib.get("back_lines")),
                     "实测各 %s 页（%s）" % (calib.get("target_pages", 30), calib.get("engine", engine)), True))
    for name in code_front + code_back:
        st = stats_by_name[name]
        good = st["pages"] == 30 and st["pages"] > 0 and st["lines"] / st["pages"] >= 50
        rows.append(("代码材料行数 " + ("前30页" if "前30页" in name else "后30页"), "%d 行 / %d 页" % (st["lines"], st["pages"]), "每页 ≥50 行", good))
        if fields.get("软件全称") and fields["软件全称"] not in str(st.get("header", "")):
            rows.append(("页眉软件全称 " + name, str(st.get("header", ""))[:40], "含申请全称", False))
    if manual:
        st = stats_by_name[manual[0]]
        density = st["lines"] / max(1, st["pages"])
        result = True if density >= 30 else ("warn" if engine != "word" else False)
        rows.append(("手册行密度（%s）" % engine, "%d 行 / %d 页 = %.1f 行/页" % (st["lines"], st["pages"], density),
                     "平均 ≥30 行/页" + ("" if engine == "word" else "（非 Word 后端仅观察）"), result))
        if fields.get("软件全称") and fields["软件全称"] not in str(st.get("header", "")):
            rows.append(("手册页眉软件全称", str(st.get("header", ""))[:40], "含申请全称", False))

    md_manual = draft / "操作手册.md"
    if md_manual.exists():
        md_text = md_manual.read_text(encoding="utf-8")
        first = md_text.splitlines()[0]
        rows.append(("手册首行标题", first[:40], "以 # 开头且含软件全称",
                     first.startswith("# ") and (fields.get("软件全称", "") in first or not fields.get("软件全称"))))
        markers = len(re.findall(r"\{\{IMG:", md_text))
        mapping_path = draft / "截图映射.json"
        if mapping_path.exists():
            expected = len(json.loads(mapping_path.read_text(encoding="utf-8")))
            rows.append(("手册截图标记 / 映射", "%d / %d" % (markers, expected), "一致", markers == expected))
        else:
            rows.append(("手册截图标记", str(markers), ">0", markers > 0))
    else:
        rows.append(("操作手册.md 草稿", "缺失", "存在", False))

    report.append("| 核对项 | 实际值 | 要求 | 结果 |")
    report.append("| --- | --- | --- | --- |")
    for name, actual, requirement, good in rows:
        status = "通过" if good is True else ("**未通过**" if good is False else "观察")
        report.append("| %s | %s | %s | %s |" % (name, actual, requirement, status))
        if good is False:
            ok = False

    report.append("")
    report.append("## 三、复核结论")
    report.append("")
    if ok and notes:
        report.append("硬性核对项通过：代码材料前后各 30 页且每页不少于 50 行，文档结构校验无错误，申请字段完整且长度合规，手册章节与截图齐备；另有 %d 条观察项见下。" % len(notes))
    elif ok:
        report.append("全部核对项通过：代码材料前后各 30 页且每页不少于 50 行，文档结构校验无错误，申请字段完整且长度合规，手册章节与截图齐备。可导出 PDF 后提交。")
    else:
        report.append("存在未通过项，请按上表定位修正后重新生成或人工复核。")
    if engine != "word":
        report.append("")
        report.append("说明：本机未检测到 Microsoft Word，本次页数/行数由 LibreOffice 渲染实测；PDF 导出同样使用 LibreOffice。正式提交前建议在装有 Word/WPS 的环境打开成品复核一次分页。")
    for n in notes:
        report.append("- 注意：" + n)
    if fields.get("著作权人"):
        report.append("")
        report.append("注：申请书中的著作权人、开发完成日期等身份事实请与申请人真实信息核对后再提交。")

    (formal / "生成报告.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
