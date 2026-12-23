"""Micro-API Lab tools for AI agents (LangChain, LlamaIndex, CrewAI, plain Python).

Each tool calls a pay-per-use Apify actor by dealerstealer through
`run-sync-get-dataset-items` and returns the result rows as plain dicts.
Auth: set APIFY_API_TOKEN (free Apify plan includes $5/month of usage).
"""
from .client import MicroLabClient, MicroLabError, web_page_to_markdown, pdf_to_text, validate_emails

__all__ = ["MicroLabClient", "MicroLabError", "web_page_to_markdown", "pdf_to_text", "validate_emails"]
__version__ = "0.1.0"
