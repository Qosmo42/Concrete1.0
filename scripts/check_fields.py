# -*- coding: utf-8 -*-
"""按软著申请表口径校验 申请表信息.md 的字段完整性与长度限制。"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REQUIRED = [
    "软件全称", "版本号", "软件分类", "开发完成日期", "开发方式", "软件说明", "发表状态",
    "著作权人", "权利范围", "权利取得方式", "开发的硬件环境", "运行的硬件环境",
    "开发该软件的操作系统", "软件开发环境 / 开发工具", "该软件的运行平台 / 操作系统",
    "软件运行支撑环境 / 支持软件", "编程语言", "源程序量", "开发目的", "面向领域 / 行业",
    "软件的主要功能", "软件的技术特点", "页数",
]
ENUMS = {
    "软件分类": {"应用软件", "嵌入式软件", "中间件", "系统软件", "其他"},
    "开发方式": {"单独开发", "合作开发", "委托开发", "下达任务开发"},
    "软件说明": {"原创", "修改（含翻译软件、合成软件）"},
    "发表状态": {"已发表", "未发表"},
    "权利范围": {"全部权利", "部分权利"},
    "权利取得方式": {"原始取得", "继受取得"},
}
LIMITS = {
    "开发的硬件环境": 50, "运行的硬件环境": 50, "开发该软件的操作系统": 50,
    "软件开发环境 / 开发工具": 50, "该软件的运行平台 / 操作系统": 50,
    "软件运行支撑环境 / 支持软件": 50, "开发目的": 50, "面向领域 / 行业": 50,
    "软件的技术特点": 100, "编程语言": 120,
}


def effective_len(text: str) -> int:
    return len(re.sub(r"\s", "", text))


def main() -> int:
    target = Path(sys.argv[1])
    fields: dict[str, str] = {}
    for line in target.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line.startswith("➤"):
            continue
        body = line[1:]
        if "：" not in body:
            continue
        key, value = body.split("：", 1)
        fields[key.strip()] = value.strip()

    problems: list[str] = []
    for key in REQUIRED:
        if key not in fields:
            problems.append("缺少必填字段：" + key)
        elif not fields[key]:
            problems.append("字段为空：" + key)
    for key, allowed in ENUMS.items():
        if key in fields and fields[key] not in allowed:
            problems.append("枚举取值不合法：%s = %s" % (key, fields[key]))
    for key, limit in LIMITS.items():
        if key in fields and len(fields[key]) > limit:
            problems.append("超长：%s 为 %d 字符（上限 %d）" % (key, len(fields[key]), limit))
    if "软件的主要功能" in fields:
        n = effective_len(fields["软件的主要功能"])
        if not 500 <= n <= 1300:
            problems.append("主要功能非空白字符数 %d 不在 500~1300" % n)
    for key in ("源程序量", "页数"):
        if key in fields and not fields[key].isdigit():
            problems.append("%s 必须是纯数字：%s" % (key, fields[key]))
    if "开发完成日期" in fields and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", fields["开发完成日期"]):
        problems.append("开发完成日期格式应为 YYYY-MM-DD")
    if "待用户确认" in target.read_text(encoding="utf-8"):
        problems.append("仍存在未确认占位：待用户确认")

    print("字段数：%d / 必填 %d" % (len(fields), len(REQUIRED)))
    print("主要功能非空白字符数：%d" % effective_len(fields.get("软件的主要功能", "")))
    if problems:
        print("发现问题：")
        for item in problems:
            print(" - " + item)
        return 1
    print("校验通过：字段齐全、枚举合法、长度合规。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
