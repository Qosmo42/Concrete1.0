# -*- coding: utf-8 -*-
"""软著全流程初始化：新建一件软著的项目骨架，并把本 skill 的工具脚本复制进去。

用法：
  python init_project.py --root D:/work/copyright --name 智能体上下文压缩评测软件
  python init_project.py --root . --name 某软件 --index 3

生成结构：
  <root>/<NN>-<name>/{调研, 工具, 软件著作权申请资料/{草稿,正式资料,截图原始}, 交付包, 进度.md}
项目自包含：后续所有命令都用项目内 工具/ 下的脚本副本。
"""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

STAGES = """# 软著进度

- [ ] Stage 0 初始化：项目骨架、工具副本、环境自查
- [ ] Stage 1 联网选题：调研/选题调研.md（5 个候选 + 评分 + 证据 URL）
- [ ] G1 用户确认选题：调研/选题确认.md（记录原话、最终软件全称、版本）
- [ ] Stage 2 开发：可运行源码工程（>=3400 物理行）、类型检查与构建通过
- [ ] Stage 3 截图：截图原始/*.png（视口 1600x1000）、console 无错误
- [ ] Stage 4 材料：代码清单 -> 代码校准 -> 前/后 30 页、操作手册、申请表、DOCX、PDF
- [ ] Stage 5 交付：verify_all 全绿、交付包 zip、交付说明.md、待确认清单.md
- [ ] Stage 6（可选）官网登记：填报、上传 PDF、停在签章页

## 关键决定

| 日期 | 决定 | 说明 |
| --- | --- | --- |
|  |  |  |
"""


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", required=True, help="放项目的工作目录，如 D:/work/copyright")
    parser.add_argument("--name", required=True, help="项目名（中文，不含编号）")
    parser.add_argument("--index", type=int, default=0, help="项目编号；缺省按已有 NN-* 目录顺延")
    parser.add_argument("--force", action="store_true", help="目录已存在时仍重建（只补建缺的目录与文件，不删源码）")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    if not root.exists():
        raise SystemExit("工作目录不存在：" + str(root))
    name = args.name.strip()
    if not name:
        raise SystemExit("项目名不能为空")

    existing = sorted(p.name for p in root.iterdir() if p.is_dir() and len(p.name) > 3 and p.name[:2].isdigit() and p.name[2] == "-")
    nums = [int(n[:2]) for n in existing if n[:2].isdigit()]
    if args.index > 0:
        project = root / ("%02d-%s" % (args.index, name))
        if project.exists() and not args.force:
            raise SystemExit("项目目录已存在：%s（确认要补建请加 --force）" % project)
    else:
        # 同名项目已存在时复用该目录；否则顺延编号新建
        same = [n for n in existing if n[3:] == name]
        if same:
            project = root / same[0]
            if not args.force:
                raise SystemExit("同名项目已存在：%s（要复用并刷新工具副本请加 --force）" % project)
        else:
            index = (max(nums) + 1) if nums else 1
            project = root / ("%02d-%s" % (index, name))
    if project.exists():
        print("已存在 %d 个同类项目：%s" % (len(existing), "、".join(existing)))
        print("将复用已有目录：" + project.name)

    dirs = [
        project / "调研",
        project / "工具",
        project / "软件著作权申请资料" / "草稿",
        project / "软件著作权申请资料" / "正式资料",
        project / "软件著作权申请资料" / "截图原始",
        project / "交付包",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)

    here = Path(__file__).resolve().parent
    copied = 0
    for item in sorted(here.glob("*")):
        if item.is_file() and item.suffix.lower() in (".py", ".ps1"):
            target = project / "工具" / item.name
            if item.resolve() == target.resolve():
                continue
            shutil.copyfile(item, target)
            copied += 1
    tpl = here.parent / "templates"
    if tpl.exists():
        for item in tpl.glob("*"):
            if item.is_file():
                (project / "工具" / "模板").mkdir(parents=True, exist_ok=True)
                shutil.copyfile(item, project / "工具" / "模板" / item.name)

    progress = project / "进度.md"
    if not progress.exists():
        progress.write_text(STAGES, encoding="utf-8")

    print("项目目录：" + str(project))
    print("已复制工具脚本 %d 个到 工具/；模板在 工具/模板/（如有）。" % copied)
    print("下一步：读 进度.md，进入 Stage 1 联网选题。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
