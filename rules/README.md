# Rules book

`taxonomy.yaml` is the frozen twelve-class vocabulary. Do not invent class IDs in the UI; map local language names through `label_local` while keeping the class ID stable. Each bin also has a `stream`, allowing cross-city comparison of differently named bins.

## Municipality file

```yaml
municipality: city-a
name: City A
country: XX
language: en
verified: true
notice: Verified local sorting guide.
sources:
  - id: official-guide-2026
    title: Official sorting guide
    url: https://official.example/guide
    illustrative: false
bins:
  paper:
    stream: paper
    label_local: Paper
    label_en: Paper
    color: "#2563EB"
rules:
  - item: cardboard
    bin: paper
    when: {soiled: false}
    instruction_en: Flatten the box.
    citation:
      doc: official-guide-2026
      page: 4
      quote: Original wording from the guide.
      quote_en: Faithful team translation.
      illustrative: false
```

The example source URL above is a placeholder, not a real municipality source. Rules are evaluated from top to bottom. If a rule's `when` contradicts a known attribute, it is skipped. Missing attributes are allowed until a decision requires a question. Use mutually exclusive branches or deliberate ordered rules; the validator catches duplicate conditions and invalid classes/bins/attributes, but does not prove logical completeness.

## Validation

```bash
pnpm validate:rules
BIN_TRUTH_REQUIRE_VERIFIED=1 pnpm validate:rules
```

Required: a positive integer page, a non-empty instruction in English, an original quote of at most 25 words and a `quote_en` if the original language is not English. The validator requires all twelve classes to have at least one rule. Golden cases are separate: choose attributes that fully resolve the decision, and review the expected bin by hand against the source.

**The three checked-in `sample-a`, `sample-b`, `sample-c` files are fictional examples.** They deliberately allow the comparison screen to work without claiming verified data. Every source is marked illustrative. Replace them with real cities or remove them before launch. A structural green validator is not a legal or factual audit.

## Adding a city

Start from the official municipality guide, not a blog or an AI's memory. Capture the document URL, publication/update date, page number and a short original quote. A second human verifies page by page. Record translations as translations by the team; don't label them official. If a class is not covered, the engine must say `unknown_rule`; do not invent a bin just to pass validation. Review tricky items with D and add golden cases before release.

After edits, reload the API, verify `/api/municipalities` and `/api/compare`, then run tests. No schema migration or database seed is required. Adding a file is sufficient for the rules ledger, but the comparison UI displays every loaded file; more than three municipalities needs a layout review.
