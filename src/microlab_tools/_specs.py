"""Shared tool names, descriptions and argument docs for all framework adapters."""
from .client import PRICES

SPECS = {
    "web_page_to_markdown": {
        "description": ("Fetch one or more web pages and return clean Markdown (boilerplate removed), "
                        "title, language and publish date; optionally split into RAG chunks. "
                        f"Use when you need to read a web page. Cost {PRICES['web_page_to_markdown']}."),
        "args": {"urls": "Page URLs, a list or a comma/newline separated string",
                 "chunk_size": "0 = whole page; e.g. 2000 to split into chunks of ~2000 characters",
                 "mode": "'article' (main content only) or 'full' (whole page)"},
    },
    "pdf_to_text": {
        "description": ("Download PDF files by URL and extract their text, page count and metadata. "
                        f"Use when a task points to a PDF. Cost {PRICES['pdf_to_text']}."),
        "args": {"pdf_urls": "PDF URLs, a list or a comma/newline separated string",
                 "page_range": "Optional pages to extract, e.g. '1-5' or '1,3,7'"},
    },
    "validate_emails": {
        "description": ("Validate email addresses: syntax, MX records, disposable/role domains and typo "
                        "suggestions (gmial.com -> gmail.com), with a verdict valid/risky/invalid. "
                        f"Use before saving leads or sending mail. Cost {PRICES['validate_emails']}."),
        "args": {"emails": "Email addresses, a list or a comma/newline separated string"},
    },
}
