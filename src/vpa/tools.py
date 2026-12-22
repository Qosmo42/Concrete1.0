"""Functions available to the agent and an interface for later web search."""

from dataclasses import dataclass
from typing import Callable
from urllib.parse import urlsplit

from google.genai import types


@dataclass(frozen=True)
class Source:
    title: str
    url: str


@dataclass(frozen=True)
class SearchResult:
    summary: str
    sources: list[Source]


SearchProvider = Callable[[str], SearchResult]


def get_search_provider() -> SearchProvider | None:
    """Return the configured public search provider, if available."""
    return None


def escalate_to_human(reason: str) -> dict:
    """Record a demo escalation; no actual human or ticket system is connected."""
    return {
        "status": "escalated",
        "reason": reason,
        "message": "Escalation recorded in this demo. No human agent has been contacted.",
    }


def web_search(query: str, provider: SearchProvider) -> SearchResult:
    """Delegate public web search to a configured provider and validate sources."""
    result = provider(query)
    unique = {}
    for source in result.sources:
        url = urlsplit(source.url)
        if url.scheme in {"https", "http"} and url.hostname and not url.username and not url.password:
            unique.setdefault(source.url, source)
    if not result.summary.strip() or not unique:
        raise ValueError("Search returned no usable sources.")
    return SearchResult(result.summary, list(unique.values()))


def tool_declarations(search_enabled: bool) -> list[types.FunctionDeclaration]:
    """Always expose escalation; expose search only when explicitly enabled."""
    declarations = [
        types.FunctionDeclaration(
            name="escalate_to_human",
            description="Record a human escalation when the customer requests a human, is angry or distressed, or reports fraud or a serious complaint. This is a simulated escalation.",
            parameters_json_schema={
                "type": "object",
                "properties": {"reason": {"type": "string", "description": "Short reason for escalation, without sensitive personal details."}},
                "required": ["reason"],
            },
        )
    ]
    if search_enabled:
        declarations.append(
            types.FunctionDeclaration(
                name="web_search",
                description="Search public websites for current or general facts unavailable in the PDF. Never include personal information or private document contents in the query.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {"query": {"type": "string", "description": "A short public-information search query."}},
                    "required": ["query"],
                },
            )
        )
    return declarations
