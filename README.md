<div align="center">

# Banking Loan Enquiry Agent

**A WhatsApp-ready assistant that answers loan questions from policy documents, calculates EMIs with tool calling, and hands sensitive cases to a human officer.**

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![RAG](https://img.shields.io/badge/RAG-TF--IDF-blue)
![Anthropic](https://img.shields.io/badge/LLM-Anthropic%20API-D97757)
![License](https://img.shields.io/badge/License-MIT-green)

</div>

---

## Overview

Customers ask the same loan questions again and again: interest rates, tenure, documents, EMI. This agent answers them from the bank's own policy documents (retrieval-augmented generation), computes EMIs with a calculator tool, and escalates complaints, fraud, legal and hardship cases to a human loan officer instead of guessing.

## Features

| Feature | Description |
|---|---|
| RAG over policy documents | Policy files in `data/policies/` are split into chunks and retrieved with TF-IDF (unigrams and bigrams). |
| EMI calculator tool | Exposed to the LLM through tool calling. Also works without an LLM by parsing amount, rate and tenure from the message ("10 lakh at 9% for 10 years"). |
| Human escalation | Sensitive keywords (fraud, complaint, legal, court, hardship and more) and low-confidence retrievals go to an officer. |
| WhatsApp webhook | `/whatsapp` endpoint compatible with Twilio's WhatsApp webhook. |
| Offline fallback | Without `ANTHROPIC_API_KEY`, the agent answers with rule-based logic and the retrieved policy text. |
| Built-in evaluation | `eval.py` reports the handover rate and accuracy on the enquiries the agent handled. |

## Decision flow

```mermaid
flowchart TD
    A(["Customer message"]) --> B{"Sensitive topic?<br/>fraud, complaint, legal,<br/>hardship, court"}
    B -- Yes --> Z(["Escalate to loan officer"])
    B -- No --> C{"Mentions EMI?"}
    C -- Yes --> D["Parse amount, rate, tenure"]
    D --> E{"All three found?"}
    E -- Yes --> F(["Return EMI and total interest"])
    E -- No --> G{"LLM available?"}
    G -- No --> H(["Ask for the missing details"])
    G -- Yes --> I
    C -- No --> I["Retrieve top policy chunks<br/>TF-IDF similarity"]
    I --> J{"LLM available?"}
    J -- No --> K{"Similarity above threshold?"}
    K -- No --> Z
    K -- Yes --> L(["Return matching policy text"])
    J -- Yes --> M["LLM answers from context<br/>with tool calling"]
    M --> N{"Tool requested?"}
    N -- "emi_calculator" --> O["Run EMI tool"] --> M
    N -- "escalate_to_officer" --> Z
    N -- "No tool" --> P(["Return grounded answer"])
```

## System architecture

```mermaid
flowchart LR
    C["Customer on WhatsApp"] --> T["Twilio"]
    T -->|"POST /whatsapp"| S["FastAPI<br/>server.py"]
    W["Web or test client"] -->|"POST /chat"| S
    S --> A["agent.py"]
    A --> R["TF-IDF retriever"]
    R --> P[("data/policies/*.md")]
    A --> E["EMI calculator"]
    A -->|"optional"| L["Anthropic API<br/>tool calling"]
    A -->|"sensitive or unknown"| H["Human loan officer"]
```

## Example request flow

```mermaid
sequenceDiagram
    actor C as Customer
    participant S as FastAPI
    participant A as Agent
    participant R as Retriever
    participant L as LLM

    C->>S: What is the interest rate for a home loan?
    S->>A: handle(text)
    A->>R: Retrieve top chunks
    R-->>A: Home loan policy
    A->>L: Question and policy context
    L-->>A: Grounded answer
    A-->>C: Rates range from 8.5% to 9.5% per annum
    C->>S: EMI for 10 lakh at 9% for 10 years
    S->>A: handle(text)
    A->>L: Call emi_calculator
    L-->>A: EMI result
    A-->>C: EMI is about Rs 12,667 per month
    C->>S: I want to complain about fraud
    S->>A: handle(text)
    A-->>C: Connecting you to a human officer
```

## Tech stack

| Layer | Tools |
|---|---|
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Retrieval | scikit-learn (TF-IDF, cosine similarity) |
| LLM | Anthropic API with tool calling (default `claude-sonnet-5-5`, override with `MODEL`) |
| Messaging | Twilio WhatsApp webhook |

## Project structure

```text
banking-loan-enquiry-agent/
├── agent.py            # Retrieval, EMI tool, escalation logic
├── llm.py              # Anthropic tool-calling loop
├── server.py           # FastAPI app: /chat and /whatsapp
├── eval.py             # Handover rate and accuracy evaluation
├── data/
│   └── policies/       # Sample (fictional) policy documents
└── requirements.txt
```

## Getting started

**Prerequisite:** Python 3.10 or newer.

```bash
# 1. Create and activate a virtual environment
python -m venv .venv
.venv\Scripts\activate            # Windows
# source .venv/bin/activate       # macOS / Linux

# 2. Install dependencies
pip install -r requirements.txt

# 3. (Optional) enable LLM answers and real tool calling
$env:ANTHROPIC_API_KEY="your-key"     # Windows PowerShell
# export ANTHROPIC_API_KEY=your-key   # macOS / Linux

# 4. Evaluate
python eval.py

# 5. Run the server
uvicorn server:app --reload
```

Open <http://localhost:8000/docs> to try the endpoints.

### Connect to WhatsApp

1. Create a Twilio account and enable the WhatsApp sandbox.
2. Expose your server publicly, for example with `ngrok http 8000`.
3. Set the sandbox "When a message comes in" webhook to `https://<your-url>/whatsapp`.

## API

**`POST /chat`**

```json
{ "message": "What documents are needed?", "session_id": "abc123" }
```

Response:

```json
{ "reply": "Documents required: identity proof, address proof, ...", "escalated": false }
```

**`POST /whatsapp`** accepts Twilio's form fields (`Body`, `From`) and replies with TwiML.

## Evaluation

```bash
python eval.py
```

Runs a set of test enquiries (rates, tenure, fees, documents, EMI, complaints) and prints:

- how many were handed to a human officer
- accuracy on the enquiries the agent handled itself

> The bundled set is small. Extend `CASES` in `eval.py` to about 100 realistic enquiries before drawing conclusions.
> Estimated staff time saved = (queries per day x minutes per query x share handled automatically) / 60. Compute it from your own measured handover rate.

## Adding your own policies

Drop `.md` files into `data/policies/`, separating each topic with a blank line. The retriever picks them up on the next start. The bundled policy numbers are fictional samples, so replace them with real policy text.

## Roadmap

- [ ] Embedding-based retrieval for better matching
- [ ] Conversation memory across WhatsApp messages
- [ ] Multi-language support (Telugu, Hindi)
- [ ] Officer hand-off with chat transcript
- [ ] Logging and analytics for handover reasons

## Limitations

- Policy content is a small fictional sample, not real bank policy.
- TF-IDF retrieval matches words, not meaning, so unusual phrasing can miss.
- Escalation uses a keyword list and a similarity threshold. Tune both with real data.
- This is a demo and is not production-ready for real financial advice.

## License

MIT