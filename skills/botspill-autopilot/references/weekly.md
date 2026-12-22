# Bot Spill weekly compilations

- Use only the six titles below. Each cover names the collection. The next swipe gives the first useful example.
- Curate at least three different things from this India week. Each swipe should make sense by itself. One example, one real visual and one plain-English takeaway.
- Two links about the same task do not count as two picks. No single-topic tutorials, technical comparisons or renamed rejected concepts. The old download, invoice, calendar, gate, resale and colour-change ideas stay archived.
- Keep the Ideas board clear of pitches. Show the six actual compilations in Punchline’s weekly gallery. The gallery is private. Use the existing two carousel slots only for qualified packages. Preserve the four Reel slots.
- Make it useful with the caption closed. In a single sentence, what can a reader now try, understand or spot? If the answer is just a product name, redo that slide.

## The six cover titles

- AI releases this week
- Top repos this week
- What’s trending on X this week
- Top product launches this week
- Hottest AI gossip this week
- Top prompts this week

## What goes inside

- Releases show the new model doing a recognisable job. Explain what became possible with one real example.
- Repos show the actual project and the job it saves you. Use this week’s GitHub Trending counts, label their period and scope and link to the repository.
- X trends show unrelated posts people are sharing. Explain what each clip proves and why it matters. Never add views together.
- Launches point to a different product on every swipe. Show where to start or a limit people need to know.
- Gossip pairs a surprising public exchange or move with its context. Explain the stakes. Verify the original. Keep opinions separate from facts.
- Prompts show different useful prompts and real outputs. Keep the full text readable. Label any plain-English adaptations and give the provenance in private notes.

## How to repeat it

- Start fresh every Monday in India. Date the issue through the actual check. Rotate the six titles each week. Never pass off an old list as a new one. Avoid repeating a story across collections.
- Show the original screen, clip, or working resource on every slide, including the cover. Leave room for arrows. Use the house type and orange. One observation per image. Put one gentle invitation in the caption or after the last useful example.
- Use the words people would say out loud. Explain a term on the spot or remove it. When there is a ranking, give the measure and its scope. Otherwise frame the collection as editorial picks.
- Keep research, rights and testing limits in the private reference notes. The public release gate still checks the original hit, dates, rights, score over 85, current version, duplicates, account and labels. A weekly star count is different from X or YouTube views. Do not fake eligibility.
- The 43 GB post had a score of 89, two sources and only one download tip. That is a rejection, regardless of its score. The invoice post had four prompts for one chore. It fails for the same reason.

## What we borrowed from Kallaway

- In [his list script](https://www.instagram.com/kallawaymarketing/p/DftQIy1DuwD/), swipe two shows the assembled script. Later slides return to it to explain each choice. Use a finished result and show the control that made it.
- In [his hook lesson](https://www.instagram.com/kallawaymarketing/p/Df6MmMcDuFz/), a principle is followed by an example. Use a real before and after with the same input.
- In [his storytelling post](https://www.instagram.com/kallawaymarketing/p/DgWU3bbjo7Z/), a broad choice narrows to a single worked structure. Avoid listing options with no selection rule.
- In [his reference library](https://www.instagram.com/kallawaymarketing/p/DgguSMvjh1z/), one selection becomes an actual tool view. The next swipe should predictably show what happened after the click.
- In [his team post](https://www.instagram.com/kallawaymarketing/p/DhEyAnamFV4/), the sequence includes costs and when to move on. Show the real constraint before the reader starts.
- We checked 40 slides. All five end with an invitation related to the lesson. The posts do not show follower conversion. Keep the lesson complete for someone who never comments. Do not copy the artwork, inflated promises or locked final step.

## Release checks

- The internal howTo object uses kind weekly, the exact series title, weekStart, reproduced, picks and steps. The cover and the Studio title must both match the series. Link each remaining slide to one unique pick using its sourceURL. Include a distinct subject, a short lesson, and visual evidence. Only mark reproduced after checking each depicted result. Verify quoted prompts and rerun any adapted ones.
- Each public pick needs its own qualifying url, publisher, observed, published and views. Keep unsupported collections in the private gallery. Use all numbered JPEGs in order. Never upload a review MP4.

## How to refresh private previews

- Keep an issue directory for each series in the dated research pass. Save the full 1080 by 1350 JPEGs, a short caption, the checked sources and any licenses together. Keep the rendered draft separate from the publishing package.
- Write weekly-review.json as an array. Each issue has series, weekStart, through, why, slides, caption, picks, links and check. Each slide uses line1, line2, focus, body and jpeg, a 504 by 630 base64 JPEG without a URL prefix. Add prompts for selectable inputs. Each pick also includes measure. Keep links as a map from short title to verified HTTPS URL.
- From Punchline run `python3 ops/botspill_weekly.py PATH/weekly-review.json --install`. Inspect the portable review.html beside the manifest. Then run the normal learning note and one notification. Confirm the private learning page shows the new week. This does not schedule a publication.
