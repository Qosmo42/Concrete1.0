# -*- coding: utf-8 -*-
"""让 `python -m cfpb_triage.api` 在仓库根目录直接可用的转发包。

真实源码在 src/cfpb_triage/；脚本与测试会把 src/ 插到 sys.path 最前，因此
不受本文件影响。这里只把包搜索路径指到 src/cfpb_triage，避免验收时需要
额外设置 PYTHONPATH 或安装步骤。
"""
import pathlib

__path__ = [str(pathlib.Path(__file__).resolve().parents[1] / "src" / "cfpb_triage")]
