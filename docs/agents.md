# Agent workflow | معمارية الوكلاء

## Scope and implementation

The approved proposal defines a sequential local system for shop owners. Market Pulse uses a single installed Ollama model through distinct prompts, structured contracts and an explicit Python orchestrator. The visual concept uses navy, emerald, white, sentiment counters, demand and problem bars, and evidence-linked marketing actions.

### Communication and execution

```mermaid
flowchart TD
    U[Manual comments or Excel] --> D[Data Preparation Agent]
    D --> M[Market Analysis Agent]
    M --> V1[Verification Agent: classifications]
    V1 --> A[Python evidence aggregation]
    A --> S[Marketing Strategy Agent]
    S --> V2[Verification Agent: recommendations]
    V2 -->|Dispute; one re-analysis available| M
    V2 -->|Verified subset and suspended cases| R[Dashboard and PDF]
```

1. **Data Preparation Agent (وكيل تجهيز البيانات).** Input validation and normalization create stable per-upload IDs such as C0001, filter empty/invalid cells and deduplicate normalized text. Regular expressions redact typical contacts, identifiers, explicitly marked names or addresses, and common names followed by unambiguous person-action cues. A local AI call identifies literal remaining PII spans for each ID in batches of up to 24 comments. Clean IDs and redactions are returned in separate lists, and their union must equal the entire batch exactly. When a batch already contains a masked placeholder, the agent uses explicit per-ID span records to avoid ambiguous grouped decisions. Python validates that each span occurs in the source and applies replacements; the model cannot rewrite the comment. Duplicate detection runs again after masking.
2. **Market Analysis Agent (وكيل تحليل السوق).** The model receives batches of up to twelve anonymized comments. It returns one classification per ID, a sentiment, explicit topic codes, requested product/specification names, and a concise reason. A fixed reusable topic catalog groups Palestinian Arabic variations into needs, complaints, and marketing opportunities. The detailed request names use short canonical Arabic wording and are grouped by normalized spelling and unique comment IDs. A size request such as “في منه مقاس أكبر؟” is neutral unless it expresses dissatisfaction. The ambiguous label covers unresolved sarcasm, mixed opinions or unclear meaning.
3. **Marketing Strategy Agent (وكيل الاستراتيجية التسويقية).** Python first aggregates a set of unique verified comment IDs per topic. The agent receives up to six of the highest-frequency topics with their actual count, up to five representative evidence IDs and anonymized texts per topic, and a topic-specific proposed business KPI. The complete ID sets remain available in Python for counting and export. It produces one action, rationale and title per topic code. Python attaches the KPI measurement plan and evidence counts. Proposed KPIs specify the outcome, formula, data source, comparison period and desired direction using store records.
4. **Verification Agent (وكيل التحقق).** This role independently reviews every classification against its source text and catalog, in content-size-bounded batches of up to 24 comments. It then reviews each newly generated recommendation against the supplied verified topic, evidence and business KPI. It returns accepted IDs and rejected IDs with reasons. Python requires exact coverage, checks allowed topic codes and strategy keys, excludes ambiguous/conflicting cases, rejects numeric claims in recommendation prose, and calculates counts solely from unique source IDs. The same model is used for these roles, so the semantic verification is a second prompted review and requires human validation for high-confidence decisions.

## Structured contracts

| Contract | Fields | Validation |
| --- | --- | --- |
| Comment | id, text | Sequential internal IDs, cleaned text only |
| Redaction | id, spans | Exact ID coverage, literal spans must occur in text |
| PrivacyReview | clear_ids, redactions | Both lists account for every input ID exactly once |
| Classification | id, sentiment, topics, requested_items, reason | Enum sentiment, valid topic codes, verified product/specification details, exact ID coverage |
| Verdict | id, accepted, reason | Exactly one verdict per reviewed comment or topic |
| VerificationReview | accepted_ids, rejected | Exactly one decision per identifier; rejection reasons required |
| StrategyDraft | topic_id, title, action, rationale | Reference a requested topic and its proposed KPI |
| Strategy | topic_id, title, action, rationale, success_metric | Must reference a requested topic; no independently generated statistics |
| Result | comments, classifications, recommendations, preparation, source, model, synthetic, review, suspended, retries, elapsed_seconds, agent_seconds | Typed domain result, computed aggregates, dataset provenance and measured wall times |

JSON Schema is supplied to Ollama's chat endpoint and Pydantic parses and validates every reply. Each user-data payload is JSON within a user message. The system role explicitly treats all comments, model-derived content and verification feedback as untrusted data; agents have no tools or execution access. Requests use the loopback address, reject redirects, disable proxy inheritance, and exclude named/marked cloud models.

## Verification and bounded re-analysis

The verifier returns a per-ID verdict. Disputed classifications and the supporting IDs for disputed strategies are routed back to Market Analysis with feedback. At most **one** re-analysis round is permitted. The orchestrator recomputes every topic count and re-generates and verifies recommendations whose supporting evidence changed, including previously rejected recommendations. An already accepted recommendation can be reused within the same analysis only when its complete verified evidence ID set is identical.

After the final round, comments still ambiguous or rejected appear in the human review area. Their sentiment is represented as “بحاجة للمراجعة” in the distribution, and their topics cannot contribute to counts. Unapproved recommendations are suspended; recommendations backed by a disputed topic are held for review. A malformed structured reply or invalid ID coverage receives one structural retry per batch. Persistent structural failures, invalid redaction spans or service loss terminate the run safely with a visible message and the last completed result stays available under its original source label.

## Counting and reporting

- One retained, deduplicated comment contributes exactly once to its sentiment distribution. Unresolved records contribute to the review category.
- Topic counts are the cardinality of unique accepted comment IDs supporting that topic. A comment may support multiple topics; topic totals therefore can exceed the sample size.
- Recommendation counts are looked up from the same topic statistics, never from natural-language model output. All supporting IDs and anonymized texts are available in the dashboard, with IDs and example evidence in the report.
- Proposed business KPIs use a topic-specific formula from orders, inquiries, delivery or return records, with a before/after comparison and direction of improvement. The dashboard and PDF clearly indicate that the KPI must be measured from actual store records.
- Reports use an embedded Arabic-capable TrueType font, Arabic shaping, bidi reorder, right-aligned wrapped text, page headers and page numbers. Reports include source, model, sample, preparation counts, verified topics, actions, evidence and unresolved cases.

## Evaluation method and limits

The included CSV contains 100 synthetic Palestinian Arabic examples with reference labels: 40 positive, 30 neutral, 30 negative. They are a reproducible, hand-curated starting dataset, not the result of empirical store research. Tests verify metric calculations. Running the evaluation CLI against Ollama records actual measurements, including accuracy, per-class F1, macro-F1, an abstention-inclusive confusion matrix, and coverage. A real validation study should use independent manual labels and ask store owners to review action clarity and feasibility.

Local PII detection is best-effort; remove personal identifiers before upload. A fixed topic catalog intentionally provides stable grouping for small-shop analysis; novel requirements may fall under “other.” Classifications and recommendations describe only the input sample. Small samples and unresolved sarcasm require human judgment. No external customer-data storage is used.
