# Tender screener

Ranks public tenders by risk-adjusted expected value for a business that wins contracts and delivers them through subcontractors.

## Run

```
python tender_screener.py sample_tenders.csv --no-llm
python tender_screener.py tenders.csv --hours 40 --out ranked.csv      # with local LLM
```

Python 3.8+, standard library only.

## Local LLM (optional)

Install Ollama, then `ollama pull llama3.1:8b` and leave it running. The script sends each tender's description to `http://localhost:11434` and asks for structured JSON: subcontracting allowed, uncapped liability, penalty severity, required certifications, red flags, niche fit. Structured columns in your CSV always take priority over what the LLM infers. If Ollama is unreachable, the script falls back to keyword rules (Dutch and English) and says so in the notes.

Change the model in `config.json` under `llm.model`. Any model Ollama serves works; larger models read contracts more reliably, so verify flagged items yourself before bidding.

## Input columns

`id, title, buyer, cpv, estimated_value, deadline (YYYY-MM-DD), quality_weight_pct, subcontracting_allowed, required_turnover_multiple, required_certifications (; separated), payment_terms_days, duration_months, framework, expected_bidders, est_sub_cost_pct, liability_uncapped, penalty_severity, description, url`

Leave a cell empty when unknown. Empty means unknown, not "no".

## How "best bid" is defined

1. **Knockouts**: deadline too close, value outside your range, outside niche CPV codes, subcontracting prohibited, turnover requirement beyond you, certifications you can't cover, payment terms over 60 days, uncapped liability, margin under 12%.
2. **Economics per tender**: bid price (discounted by how much price counts in the award), subcontractor cost, overhead, expected penalties, financing cost of paying subs before the buyer pays you.
3. **Win probability**: roughly 1 / expected bidders, boosted when quality criteria carry weight (that is where bid writing wins).
4. **Risk-adjusted EV** = P(win) x profit x framework multiplier x (1 - risk haircut) - cost of your bid-writing time.
5. **Composite score (0-100)**: 35% EV per bid hour, 20% margin, 20% win probability, 10% cash flow, 10% strategic value (frameworks, long terms), 5% niche fit.
6. **Hours budget**: picks the set of bids with the best EV per hour that fits `--hours`.

Every number lives in `config.json`. The defaults are my starting assumptions, not facts about your market: replace them with your real subcontractor quotes, win rates and costs after your first 5-10 bids.

## Limits

The win-probability model is a heuristic until you have your own bid history. Never skip reading the actual tender documents for anything you intend to bid on.
