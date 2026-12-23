"""LangChain tools. Requires `pip install microlab-tools[langchain]`.

    from microlab_tools.langchain import get_tools
    agent = create_react_agent(llm, get_tools())
"""
from __future__ import annotations

from typing import List, Optional, Union

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from ._specs import SPECS
from .client import MicroLabClient

S = SPECS


class _WebArgs(BaseModel):
    urls: Union[List[str], str] = Field(description=S["web_page_to_markdown"]["args"]["urls"])
    chunk_size: int = Field(0, description=S["web_page_to_markdown"]["args"]["chunk_size"])
    mode: str = Field("article", description=S["web_page_to_markdown"]["args"]["mode"])


class _PdfArgs(BaseModel):
    pdf_urls: Union[List[str], str] = Field(description=S["pdf_to_text"]["args"]["pdf_urls"])
    page_range: str = Field("", description=S["pdf_to_text"]["args"]["page_range"])


class _EmailArgs(BaseModel):
    emails: Union[List[str], str] = Field(description=S["validate_emails"]["args"]["emails"])


def get_tools(client: Optional[MicroLabClient] = None) -> List[StructuredTool]:
    c = client or MicroLabClient()
    return [
        StructuredTool.from_function(func=c.web_page_to_markdown, name="web_page_to_markdown",
                                     description=S["web_page_to_markdown"]["description"], args_schema=_WebArgs),
        StructuredTool.from_function(func=c.pdf_to_text, name="pdf_to_text",
                                     description=S["pdf_to_text"]["description"], args_schema=_PdfArgs),
        StructuredTool.from_function(func=c.validate_emails, name="validate_emails",
                                     description=S["validate_emails"]["description"], args_schema=_EmailArgs),
    ]
