"""CrewAI tools. Requires `pip install microlab-tools[crewai]`.

    from microlab_tools.crewai import WebPageToMarkdownTool, PdfToTextTool, ValidateEmailsTool
    researcher = Agent(role="Researcher", tools=[WebPageToMarkdownTool(), PdfToTextTool()], ...)
"""
from __future__ import annotations

import json
from typing import List, Type, Union

from crewai.tools import BaseTool
from pydantic import BaseModel, Field

from ._specs import SPECS
from .client import MicroLabClient

S = SPECS


class _WebArgs(BaseModel):
    urls: Union[List[str], str] = Field(..., description=S["web_page_to_markdown"]["args"]["urls"])
    chunk_size: int = Field(0, description=S["web_page_to_markdown"]["args"]["chunk_size"])


class _PdfArgs(BaseModel):
    pdf_urls: Union[List[str], str] = Field(..., description=S["pdf_to_text"]["args"]["pdf_urls"])
    page_range: str = Field("", description=S["pdf_to_text"]["args"]["page_range"])


class _EmailArgs(BaseModel):
    emails: Union[List[str], str] = Field(..., description=S["validate_emails"]["args"]["emails"])


class WebPageToMarkdownTool(BaseTool):
    name: str = "web_page_to_markdown"
    description: str = S["web_page_to_markdown"]["description"]
    args_schema: Type[BaseModel] = _WebArgs

    def _run(self, urls, chunk_size: int = 0) -> str:
        return json.dumps(MicroLabClient().web_page_to_markdown(urls, chunk_size=chunk_size), ensure_ascii=False)


class PdfToTextTool(BaseTool):
    name: str = "pdf_to_text"
    description: str = S["pdf_to_text"]["description"]
    args_schema: Type[BaseModel] = _PdfArgs

    def _run(self, pdf_urls, page_range: str = "") -> str:
        return json.dumps(MicroLabClient().pdf_to_text(pdf_urls, page_range=page_range), ensure_ascii=False)


class ValidateEmailsTool(BaseTool):
    name: str = "validate_emails"
    description: str = S["validate_emails"]["description"]
    args_schema: Type[BaseModel] = _EmailArgs

    def _run(self, emails) -> str:
        return json.dumps(MicroLabClient().validate_emails(emails), ensure_ascii=False)
