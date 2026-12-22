---
name: botspill-score
description: Evaluate and rank AI Reel concepts with Bot Spill’s exact five-lever Punchline rubric. Use to estimate editorial potential, find weak hooks or distinguish reach from the reason to follow.
---

# Decide what deserves production

- Use only the six weekly collections chosen by the editor. The cover names the collection. Each following swipe shows a different real example and explains one useful thing in plain English. Keep at least three distinct examples from this week. Multiple links or steps for one task count as one example. Reject a single tutorial even if the score is high. Keep these out of Ideas and use the weekly gallery for private previews. Use the six cover titles in botspill-autopilot/references/weekly.md.

## Check the promise before awarding points

- The source can be a hit while our angle is weak. Name a viewer, their recurring problem, the payoff frame and why they would save or send it. Consider at least one broader framing. Reject hooks that only make sense after seeing the source.
- A visual curiosity cannot earn full hook credit when the intended lesson is unclear. A tutorial missing inputs, the full working instructions or a finishing step cannot earn the complete payoff and reusable-step marks. Repair the story before scoring. Treat prompts written for the post separately from the creator’s exact text.
- For reactions, identify the human surprise and who would get the joke. For educational posts, have someone follow the sequence without filling in steps from prior experience. Measure actual saves, shares and follows later. A high concept score cannot substitute for this check.


- Start with an original X post with at least 500,000 impressions or a credible YouTube video with at least 70,000 views. The story we tell must be a central promise of that exact post or video. A bookmark is a lead. A roundup count cannot qualify an isolated tangent or our own version of a demo. Reject unverified eligibility before scoring. A high score cannot waive this rule. No invented payoffs to earn points.

- Use [the 20 checks](references/checks.md) in order. Award one yes per observed fact or specific creative plan that answers the question. Unknown facts, unrun required tests and promised resources score zero.
- Score the actual first frame. A face and a name alone earn no credit for a clear topic. Hide the name, mute the audio and write down the specific feeling or stakes a stranger can identify. Score surprise only if the opening itself shows it. Recheck the hook note when the cover changes.
- Record evidence separately per lever, one concrete next test and whether the primary source supports the premise. A high score never resolves a source, rights or approval issue.
- Use the included [example](references/example.json) as an input shape. It is a fictional planning exercise. Replace every observation and number. Supply one object or an array. Each four-character string maps left to right to its four questions.
- Run `node scripts/score.mjs references/example.json` from this skill folder with a modern Node runtime. Use the path of the actual file for live work. The portable calculator only reads files. Its [engine](scripts/rubric.mjs) is a snapshot of Punchline rubric 2.

## Choose for follower growth

- Compare a viewer outcome or experiment with the strongest source-led opening on the same facts. In the hook note, identify the first visible question. In payoff, name the answer and the new problem or surprise it reveals. In share, identify the reusable moment or the friend who would get the joke.
- Apply [the four follow checks](references/checks.md) separately to every candidate. Show the evidence behind each five points and the smallest real step that would earn any missing points. A keyword, a large download or a generic sequel cannot by itself earn 20/20.
- For limited uploads aimed at follower growth, recommend the highest supported follow score among eligible ideas with a deliverable ending. Use reach to break ties and report any tradeoff. Keep the engine’s decision and both leader lists intact. If a promising idea needs work, name the gap before recommending production.

## Interpret the output

1. First frame contributes 20, watch through 24, send or save 24 and momentum 12. Report their sum as **reach potential /80**. Report **reason to follow /20** separately. Total is out of 100. These are editorial points. They are neither predicted views nor retention percentages.
2. Apply the first matching rule in the reference. Repair an unsupported premise or missing ending before comparing totals. Keep an honest low score for a strong one-off joke.
3. Rank eligible pitches. Name the highest reach and highest follow candidates separately, explain any disagreement, give the key weakness and one concrete change. If none is ready, say so.
4. Keep the original assessment timestamp. At 72 hours refresh an unpublished assessment from newly checked evidence. Do not silently reset its age. Recheck source links, current interest and available payoff before a rescore.
5. Reassess after material editorial changes. Save the original prediction for later comparison. In Punchline, use the current project’s rubric and score import format if it has evolved. Pass the winning framing to the writer. Scoring does not approve the cut.

## Use the story that earned the views

- Before designing a cover, complete two sentences in plain language. “Someone normally has to ___.” “In the original, we see ___ change at ___.” For a reaction, replace the task with an expectation and give the surprising consequence a friend would retell.
- Imagine doing it without AI. Reject a tutorial if a person could solve it faster by eye, if the prompt supplies the answer or if an untested prompt is paired with a different creator’s result. A counter, a private demo or a save request cannot turn busywork into a benefit.
- Match our proposed headline to the actual reason someone watched the original. A compilation, related article or broad launch does not prove that a side detail took off. Trace the moment to a qualifying original or leave it in research. Label paid promotion and unknown distribution explicitly.
- Show the stakes on the cover or in two seconds. Show the actual result and name the source frame. For instruction, include every needed step and the real output. For a reaction, let the viewer see the reveal and understand why it matters. Remove the CTA and check the post still earns a save or send.
- Reject a fictional gate change spun out of a popular engineering roundup. Count independent examples first. Check whether someone can explain the lesson after one swipe. A popular source and an impressive score cannot rescue the wrong format.
