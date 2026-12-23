"""LlamaIndex tools. Requires `pip install microlab-tools[llama-index]`.

    from microlab_tools.llama_index import get_tools
    agent = FunctionAgent(tools=get_tools(), llm=llm)
"""
from __future__ import annotations

from typing import List, Optional

from llama_index.core.tools import FunctionTool

from ._specs import SPECS
from .client import MicroLabClient


def get_tools(client: Optional[MicroLabClient] = None) -> List[FunctionTool]:
    c = client or MicroLabClient()
    return [
        FunctionTool.from_defaults(fn=getattr(c, name), name=name, description=spec["description"])
        for name, spec in SPECS.items()
    ]
