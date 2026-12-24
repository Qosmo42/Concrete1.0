# -*- coding: utf-8 -*-
"""按软著操作手册规范自检 操作手册.md 草稿。

用法：
  python check_manual.py <草稿/操作手册.md> [--images <草稿/截图映射.json>] [--min-chars 420]

检查项：必备章节与顺序、中文大写序号、三张强制表格表头、正文无列表、套话词、制式字段小标题、
页面章节的技术实现表述、每章正文厚度、截图标记与截图映射是否一一对应。
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

REQUIRED_KEYWORDS = ["相关文档", "说明", "功能特点", "系统要求", "常见问题解答", "术语表"]
FORBIDDEN_WORDS = ["旨在", "赋能", "一站式", "高效便捷", "显著提升", "强大能力", "丰富功能", "极大地", "全方位", "多维度", "闭环", "降本增效", "优化体验", "提升效率", "综上所述", "总而言之"]
FORBIDDEN_FIELDS = ["进入方式：", "页面内容：", "操作步骤：", "操作规则：", "操作结果与反馈："]
FORBIDDEN_TECH = ["接口封装", "状态管理", "异步任务", "任务队列", "数据持久化", "技术实现", "代码实现", "源码结构", "React", "Vite", "TypeScript", "Express", "SQLite", "Node.js"]


def main() -> int:
    parser = argparse.ArgumentParser(description="软著操作手册草稿自检")
    parser.add_argument("md")
    parser.add_argument("--images", default="", help="截图映射 JSON（键为 {{IMG:键}} 的键）")
    parser.add_argument("--min-chars", type=int, default=420, help="每个页面章节正文的最小非空白字符数")
    parser.add_argument("--min-images", type=int, default=1, help="未提供 --images 时要求的截图标记下限")
    args = parser.parse_args()

    path = Path(args.md)
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    problems: list[str] = []

    if not lines or not lines[0].startswith("# "):
        problems.append("首行缺少一级标题")
    heads = [ln[3:].strip() for ln in lines if ln.startswith("## ")]

    # 必备章节：标题以关键词收尾，且按固定顺序出现
    positions: list[int] = []
    for kw in REQUIRED_KEYWORDS:
        idx = next((i for i, h in enumerate(heads) if h.endswith(kw)), None)
        if idx is None:
            problems.append("缺少必备章节（标题需以“%s”结尾）：当前章节：%s" % (kw, " / ".join(heads)))
        else:
            positions.append(idx)
    if len(positions) == len(REQUIRED_KEYWORDS) and positions != sorted(positions):
        problems.append("必备章节顺序不对：相关文档→说明→功能特点→系统要求→（页面章节）→常见问题解答→术语表")
    for head in heads:
        if not re.match(r"^[一二三四五六七八九十]+、", head):
            problems.append("一级章节序号应为中文大写序号（如“一、相关文档”）：" + head)

    # 三张强制表格
    if "| 文档名称 | 指向资料 | 说明 |" not in text:
        problems.append("相关文档表头不符合要求：必须逐字为 | 文档名称 | 指向资料 | 说明 |")
    if "| 系统要求 | 最低配置 | 推荐配置 |" not in text:
        problems.append("系统要求表头不符合要求：必须逐字为 | 系统要求 | 最低配置 | 推荐配置 |")
    if "| 术语 | 解释 |" not in text:
        problems.append("术语表表头不符合要求：必须逐字为 | 术语 | 解释 |")

    # 正文禁止列表写法
    for ln in lines:
        if ln.strip().startswith("|"):
            continue
        if re.match(r"^\s*[-*+]\s", ln) or re.match(r"^\s*\d+\.\s", ln):
            problems.append("正文出现列表写法（表格除外）：" + ln[:40])
            break

    for word in FORBIDDEN_WORDS:
        if word in text:
            problems.append("出现套话词：" + word)
    for word in FORBIDDEN_FIELDS:
        if word in text:
            problems.append("出现制式字段小标题：" + word)
    if "{{IMG:" not in text:
        # 允许没有图片的纯文字手册，但必须有截图预留或 {IMG} 标记
        if "截图预留" not in text:
            problems.append("缺少截图标记 {{IMG:键}} 或可见的截图预留文字")

    # 页面章节厚度：从“系统要求”之后到“常见问题解答”之前，每个 H2 都要够厚
    start = next((i for i, ln in enumerate(lines) if ln.startswith("## ") and ln[3:].strip().endswith("系统要求")), None)
    end = next((i for i, ln in enumerate(lines) if ln.startswith("## ") and ln[3:].strip().endswith("常见问题解答")), None)
    if start is None or end is None or end <= start:
        problems.append("无法定位页面章节区间（系统要求 → 常见问题解答）")
    else:
        current = None
        count = 0
        thin: list[str] = []
        tech_hits: set[str] = set()
        for ln in lines[start + 1:end]:
            if ln.startswith("## "):
                if current and count < args.min_chars:
                    thin.append("%s（%d 字）" % (current, count))
                current = ln[3:].strip()
                count = 0
                continue
            if ln.startswith("{{IMG:"):
                continue
            count += len(re.sub(r"\s", "", ln))
            for word in FORBIDDEN_TECH:
                if word in ln:
                    tech_hits.add(word)
        if current and count < args.min_chars:
            thin.append("%s（%d 字）" % (current, count))
        for t in thin:
            problems.append("章节偏薄（低于 %d 字）：%s" % (args.min_chars, t))
        if tech_hits:
            problems.append("页面章节出现技术实现类表述：" + "、".join(sorted(tech_hits)))

    markers = re.findall(r"\{\{IMG:([^}]+)\}\}", text)
    expected = 0
    if args.images:
        mapping = json.loads(Path(args.images).read_text(encoding="utf-8"))
        expected = len(mapping)
        missing = [k for k in mapping if k not in markers]
        extra = [k for k in markers if k not in mapping]
        if missing:
            problems.append("手册缺少截图映射中的标记：%s" % "、".join(missing))
        if extra:
            problems.append("手册标记在截图映射中找不到：%s" % "、".join(extra))
        if len(set(markers)) != len(markers):
            problems.append("截图标记有重复")
    elif len(markers) < args.min_images:
        problems.append("截图标记不足：%d 个（至少 %d 个）" % (len(markers), args.min_images))

    print("章节数：%d，全文字符：%d，截图标记：%d%s" % (len(heads), len(text), len(markers), ("，映射期望：%d" % expected) if args.images else ""))
    if problems:
        print("发现问题 %d 项：" % len(problems))
        for item in problems:
            print(" - " + item)
        return 1
    print("自检通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
