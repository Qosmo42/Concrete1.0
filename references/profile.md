# profile.json fields

Path: `~/.boss-job-agent/profile.json` (or `--home <dir>`). Only the first three are required; leave the rest out to keep defaults. `B check` validates and prints a summary.

| Field | Default | Meaning |
|---|---|---|
| `candidate.intro` | required | one or two sentences, with one concrete result |
| `search.cities` | required | city names (`上海`, `北京市`, `全国`) or 9-digit codes; `assets/cities.json` has 374 |
| `search.queries` | required | search keywords; each is searched in each city |
| `candidate.links` | `[]` | `[{label, url}]`; every link in a greeting must show up in the chat for the send to count |
| `search.experience` | `["不限"]` | 不限 应届生 在校生 1年以内 1-3年 3-5年 5-10年 10年以上 (BOSS filters server-side) |
| `filters.minSalaryK` | `0` | monthly K; passes when the range's top reaches it (30 → 25-35K passes, 20-28K does not). Above 0, 面议 and day/hour rates are skipped |
| `filters.blockCompanies` | `[]` | substrings of company names |
| `filters.rejectTitles` | `[]` | `[{pattern, reason}]`, regex on the title |
| `filters.rejectDegrees` | `[]` | e.g. `["硕士","博士"]`; "硕士优先 / 加分" is not a hard requirement and passes |
| `filters.rejectLanguages` | `[]` | developer jobs: language in the title, or required in the JD (精通/熟练/要求…); bonus mentions in the same sentence pass |
| `filters.mustHaveAny` | `[]` | JD must contain one; Latin words match whole words |
| `filters.headhunter` | `skip` | `skip` or `review`; headhunter chats open under the agency's name |
| `filters.outsourcing` | `review` | `skip`, `review` or `allow`; people in staffing trades should use `allow` |
| `greeting.minChars` / `maxChars` | `50` / `220` | length limits checked before the batch |
| `greeting.banned` | `[]` | words a greeting must not contain |
| `pacing.minGapS` / `maxGapS` | `60` / `120` | random pause between sends; values under 15 are raised to 15 |
| `pacing.dailyCap` | `50` | sends per day; at most 150 (BOSS's own quota) |
| `pacing.roundCap` | `20` | sends per `B send` run |
| `dedupe` | `company` | contact each company once (`company`) or each job once (`job`) |
| `browser.driver` | `ego` | `ego` or `chrome` |
| `browser.egoProfileId` | `null` | which ego browser profile to use (`profiles()` in ego lists them) |
| `browser.chromePort` | `9222` | Chrome's remote debugging port |
