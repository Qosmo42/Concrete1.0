"""持续更新测试用的精简版 generate_suite。

原文件 metamodel/generator/generate_suite.py 用于生成代码，会经 context_builder 引入图谱与环境配置模块。
持续更新测试只用到其中三个函数：content_sha256（核对任务上下文的内容哈希）、side_bindings（取源侧绑定，
核对固定数据源的 serving 行）与 toolchain_commands（由工具链模板渲染被测程序的启动命令）。
本文件只保留这三个函数及其依赖，函数体逐字取自原文件。

唯一的改动：python 解释器取当前运行测试的解释器，启动命令模板 "{interpreter} {source_file}" 不变。
"""
import hashlib
import json
import sys
from pathlib import Path

GEN = Path(__file__).resolve().parent
REPO = GEN.parent.parent
TOOLCHAINS = json.loads((REPO / "metamodel/config/toolchains.json").read_text())
TOOLCHAINS["python"]["interpreter"] = sys.executable


def content_sha256(ctx: dict) -> str:
    """内容哈希：排除 audit 段（含 generated_at），其余按规范化 JSON 计算。"""
    content = {k: v for k, v in ctx.items() if k != "audit"}
    canon = json.dumps(content, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canon.encode()).hexdigest()


def side_bindings(ctx, role):
    """该侧在 context 中出现的全部绑定（源侧取输入绑定，目标侧取输出绑定），按 uid 去重。"""
    out = {}
    for pt in ctx.get("points") or []:
        b = pt["source_binding" if role == "source" else "target_binding"]
        out.setdefault(b["uid"], b)
    for d in ctx.get("directed_mappings") or []:
        for x in d["inputs" if role == "source" else "outputs"]:
            out.setdefault(x["binding"]["uid"], x["binding"])
    return list(out.values())


# ── 工具链渲染（Manifest 命令唯一来源）───────────────────────
def render(template, **kw):
    import re
    cmd = template
    for k, v in kw.items():
        cmd = cmd.replace("{" + k + "}", v)
    cmd = re.sub(r"\{\w+\}", "", cmd)
    return " ".join(cmd.split())


def toolchain_commands(lang, source_file, executable, link_flags=(), toolchains=None):
    tc = (toolchains or TOOLCHAINS)[lang]
    kw = {"source_file": source_file, "executable": executable or "",
          "interpreter": tc.get("interpreter", "")}
    if lang == "cpp":
        for f in link_flags:
            if f not in tc["link_flags_allowed"]:
                raise ValueError(f"link flag 不在白名单: {f}")
        kw["include_flags"] = " ".join(tc["include_flags_allowed"])
        kw["lib_flags"] = " ".join(tc["lib_flags_allowed"])
        kw["link_flags"] = " ".join(link_flags)
    build = render(tc["build_cmd_template"], **kw) if tc.get("build_cmd_template") else None
    run = render(tc["run_cmd_template"], **kw)
    syntax = render(tc["syntax_check_template"], **kw) if tc.get("syntax_check_template") else None
    return build, run, syntax
