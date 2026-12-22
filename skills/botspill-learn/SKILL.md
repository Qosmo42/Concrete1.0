---
name: botspill-learn
description: Review Bot Spill Reel insights, follower growth, creative experiments and the next five uploads. Use to diagnose reach versus conversion and preserve repeatable lessons without claiming unobserved retention.
---

# Find the next improvement

- Use only the six weekly collections chosen by the editor. The cover names the collection. Each following swipe shows a different real example and explains one useful thing in plain English. Keep at least three distinct examples from this week. Multiple links or steps for one task count as one example. Reject a single tutorial even if the score is high. Keep these out of Ideas and use the weekly gallery for private previews. Use the six cover titles in botspill-autopilot/references/weekly.md.

- Start with the pre-release prediction, the platform publication timestamp and the actual version. Compare at 24 hours and seven days, in the same timezone and at similar ages. Separate IG Insights, visible public counts, editorial preferences and hypotheses.
- Record one observation per post and window using [the CSV header](assets/observations.csv). Use ISO timestamps with offsets. Leave unavailable values blank. Zero means an observed zero. A replacement gets its own permalink and entry. Keep archived posts in the ledger.
- Run `python3 scripts/metrics.py observations.csv` from this folder. The local calculator uses Python’s standard library. It reports actual observation age and descriptive rates. It does not fetch, group, extrapolate or post anything.
- Keep views and unique accounts reached separate. For attributed follows per 1,000, prefer separately measured non-follower accounts reached when available. Otherwise use total accounts reached and label the denominator. Never multiply views by a non-follower view percentage to infer unique reach. Compare rates only with the same denominator.
- Record sends or shares, saves, meaningful comments, delivered resources, follows, average watch time and duration. Watch time divided by duration is a ratio that may exceed one with replays. It is not a completion rate. Record early hold and completion only from observed retention data.
- Separate verified account follower change from attributed Reel follows. Do not distribute account growth across recent posts. Keep private numbers in internal reports.

- When revising a visual hook, save the old and new titles with the thought each assumes the viewer is having. Record what is visible without recognising the speaker, the emotion intended and the moment that pays it off. Separate owner feedback from observed early hold.
- For every Reel, keep the selected hook, timing of the first answer and next reveal, useful frame, invitation and specific reason to return beside the original prediction. Use existing editorial notes. Treat saved examples as creative hypotheses. Keep private saves and identities out of team materials.
- Compare early hold against the opening, observed drop-offs against the proof and transitions, saves against the usable frame and attributed follows against the return promise. Keep keyword requests, substantive suggestions and completed deliveries separate. If requests are high but follows are weak, test the same offer with a clearer recurring benefit. If viewers shaped a test, record which choice changed.

## Compare promise with result

| Original prediction | Matched observation | One test for the next edit |
| --- | --- | --- |
| A stranger will stop | Early hold or visible drop during opening | Change the first image while keeping the story and voice |
| They will stay for proof | Completion or watch-time ratio and reveal timestamp | Move proof earlier or remove a repeated setup |
| They will send or save | Shares and saves per 1,000 reached | Replace a generic verdict with a useful test |
| Fresh attention will transfer | Timing of pickup, early reach versus comparable posts | Try an official demo before reaction posts |
| They will come back | Attributed follows per 1,000 reached | Make the recurring benefit concrete before asking anything |

- xQc’s human conflict, physical gag, swarm and final reversal offer plausible explanations for reach. The team also observed that high views did not automatically yield many follows. Play the sequence and compare matched outcomes before labelling any one beat causal.
- High reach with weak follow conversion warrants testing a clearer recurring benefit. Strong conversion with limited reach warrants testing a more accessible opening. Low distribution at launch can be noise. Avoid changing several factors and crediting one.
- Before each cut, preserve the best previous moment and choose one deliberate improvement. Log timestamp, old version, new version, reason, observed difference, keep/revise/drop decision and next test. Record owner preference immediately. Leave audience impact pending until measured.
- Every five uploads review the group at comparable ages. Keep rubric 1 predictions intact. Propose a separately versioned rubric only after repeated, comparable evidence. Never turn a single high performer into a rule.
- For the account’s chosen growth target, use the team's verified baseline and upload ledger. Count each new Reel once including replacements. Exclude Stories, drafts and profile edits. Remaining pace equals max(0, target minus current followers) divided by unused uploads. At the limit report the result and stop computing pace. This target supersedes the earlier deadline. It cannot guarantee results or justify false claims, spam or engagement bait.

## Watch the format before testing it

- Scroll the recommended feed. Watch the first frame, first payoff, body and close. Time the actual change. Distinguish what you saw, what the account claims and what remains unknown.
- Compare a Reel’s visible plays to the median of at least ten other unpinned Reels from the same creator. Sample consecutive posts. Investigate 3× or stronger results beside a similar-age ordinary post. Keep ads and reposts separate. Confirm the same edit in different source clips from two creators before calling it recurrent.
- Keep a dated account diary of the observation, caveat, decision, rejected alternative, measured outcome and next test. Do not treat public plays as evidence of retention, shares or follows. Give a reason to abandon a weak approach.
- Preassign one change per comparison. Match slot, format, audience problem, length and age. Log the live treatment and deviations. A release that never happened supplies no evidence. Report unavailable data honestly. Never optimise for comments alone.
- In Punchline use the Bot Spill account’s Learnings and experiments page. Where the local desk is installed, follow ai-channel/botspill-learning.md. Send one push for a meaningful finding or experiment decision. Verify provider acceptance. Keep personal and account data out of the portable skill.
