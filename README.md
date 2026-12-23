# microlab-tools — web, PDF and email tools for AI agents

Give your **LangChain**, **LlamaIndex**, **CrewAI** agent or **custom GPT** three tools it usually lacks:

| Tool | What it does | Price |
|---|---|---|
| `web_page_to_markdown` | URL -> clean Markdown (boilerplate removed), title, language, optional RAG chunks | $0.0003 / page |
| `pdf_to_text` | PDF URL -> text, page count, metadata | $0.002 / PDF |
| `validate_emails` | syntax + MX + disposable + typo suggestion -> valid / risky / invalid | $0.0002 / email |

Pay per result through Apify (free plan includes $5/month, i.e. ~16,000 pages). No subscription, no extra API key.

## Install
```bash
pip install microlab-tools                 # plain Python, zero dependencies
pip install "microlab-tools[langchain]"    # + LangChain / LangGraph tools
pip install "microlab-tools[llama-index]"  # + LlamaIndex FunctionTools
pip install "microlab-tools[crewai]"       # + CrewAI BaseTools
export APIFY_API_TOKEN=apify_api_...       # Apify Console -> Settings -> API & Integrations
```

## LangChain / LangGraph
```python
from langgraph.prebuilt import create_react_agent
from microlab_tools.langchain import get_tools
agent = create_react_agent(llm, get_tools())
```

## LlamaIndex
```python
from llama_index.core.agent.workflow import FunctionAgent
from microlab_tools.llama_index import get_tools
agent = FunctionAgent(tools=get_tools(), llm=llm)
```

## CrewAI
```python
from microlab_tools.crewai import WebPageToMarkdownTool, PdfToTextTool, ValidateEmailsTool
researcher = Agent(role="Researcher", tools=[WebPageToMarkdownTool(), PdfToTextTool()], ...)
```

## Plain Python
```python
from microlab_tools import validate_emails
validate_emails(["bob@gmial.com"])
# [{"input": "bob@gmial.com", "verdict": "risky", "hasMx": false, "didYouMean": "bob@gmail.com", ...}]  (live output 20.12.2026)
```

## Custom GPT (OpenAI Actions)
Paste [`gpt-actions/openapi.yaml`](gpt-actions/openapi.yaml) into *Configure -> Actions*, auth = API Key / Bearer / your Apify token. See [`gpt-actions/INSTRUCTIONS.md`](gpt-actions/INSTRUCTIONS.md).

## How it works
Each call is one `POST https://api.apify.com/v2/acts/dealerstealer~<actor>/run-sync-get-dataset-items` — results come back in the same request (up to ~5 min). Actors:
[html-to-markdown](https://apify.com/dealerstealer/html-to-markdown) ·
[pdf-to-text-extractor](https://apify.com/dealerstealer/pdf-to-text-extractor) ·
[email-validator-mx-check](https://apify.com/dealerstealer/email-validator-mx-check)

License: MIT
