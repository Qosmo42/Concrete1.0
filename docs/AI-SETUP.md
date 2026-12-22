# Switching on Claude (optional)

"Describe yourself" and "Ask Pathwise" work **for free by default**: a small model and keyword engine run on the
visitor's own device. Claude is an optional upgrade, called through `api/ask.js` (a Vercel serverless function).
The API key lives only in Vercel's settings; it is never sent to the browser or stored in the repo.
If a Claude call ever fails, the app quietly falls back to the free engine.

## Steps
1. Create an account at **console.anthropic.com**, add credit (billing), and create an **API key**.
2. In the Console, set a **monthly spend limit** (for example $5) so a mistake can never cost much.
3. In Vercel: **pathwise → Settings → Environment Variables**, add `ANTHROPIC_API_KEY` with your key
   (Production and Preview). Never paste the key into code, chat or GitHub.
4. Add a second variable `PATHWISE_USE_CLAUDE` with the value `1`. This is the on/off switch: without it, the
   key is ignored and the free engine answers (so a key with no credit never slows visitors down).
5. **Deployments → ⋯ → Redeploy** so the function picks up the change.

## Cost and limits
- Default model: `claude-opus-5-5` with low effort. A question costs roughly ₹1–2.
- Optional: set `PATHWISE_MODEL=claude-haiku-5-5` for a much cheaper model (lower quality answers).
- Built-in limits: 25 AI requests per visitor per day and `DAILY_LIMIT` (default 300) per server instance.
  These live in memory, so they're best effort; the Console spend limit is the real safety net.

## How the AI is kept honest
- **Describe yourself:** the AI only fills in the same profile as the quiz (interest scores, stream, budget…) through a
  strict JSON schema. Pathwise's own recommender does the ranking, so every match still shows its score breakdown.
- **Ask Pathwise:** the function retrieves the most relevant career fact sheets from `js/data.js` and the AI is told to
  answer only from them, to say when something isn't covered, and to keep ranges as ranges.
