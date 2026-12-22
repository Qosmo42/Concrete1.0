# Botspill skills

- **27 skills** for researching, writing, reviewing and producing short videos. Each folder in [skills](skills/) contains its own instructions and supporting files.
- Start with [Scout](skills/botspill-scout/SKILL.md), [Score](skills/botspill-score/SKILL.md) and [Write](skills/botspill-write/SKILL.md) for a new Reel. Use [Hook Writer](skills/reel-hook-writer/SKILL.md) for an existing opening.
- For a first run, try the local examples below. They work without account access. Publishing, paid actions and changes to live projects require separate authorization.

## Try a script review

Run from the repository root with Node.js and Python 3. The first example scores a fictional story. The second creates a local HTML page showing the script beside its visual references.

```sh
mkdir -p output
node skills/botspill-score/scripts/score.mjs skills/botspill-score/references/example.json
python3 skills/botspill-write/scripts/review.py skills/botspill-write/assets/board.json output/review.html
```

Open `output/review.html` in a browser. For an original script, copy [board.json](skills/botspill-write/assets/board.json), replace the example lines and sources, then run the review command on your copy.

## Use a skill in your own project

1. Copy the skill folders you need from `skills/` into your project's `.agents/skills/`. Keep the references, scripts and assets inside each folder. Compare any existing copy before replacing it.
2. Open the project in Codex. Give it your audience, the original material, the claim to check and the desired output. For Reel Script Writer, include Reel Hook Writer alongside it.
3. Try this request with your own clip or transcript.

> Use $reel-hook-writer to compare three openings for a solo founder audience. Give me the spoken line, the on-screen words and the first moving image. Then use $reel-script-writer to draft the full commentary. Mark what the guest said and what the narrator inferred. Stop for my review.

## Botspill production

| Skill | What it produces |
| --- | --- |
| [Team](skills/botspill-team/SKILL.md) | Assignments and review decisions across the Studio team |
| [Autopilot](skills/botspill-autopilot/SKILL.md) | A content mix and eligibility checks, including [carousel planning](skills/botspill-autopilot/references/weekly.md) |
| [Scout](skills/botspill-scout/SKILL.md) | Source links, evidence and limitations |
| [Score](skills/botspill-score/SKILL.md) | Separate estimates for reach and follower potential |
| [Write](skills/botspill-write/SKILL.md) | A full script, visual references and a caption |
| [Lead magnet](skills/botspill-leadmagnet/SKILL.md) | A resource the audience can use after the Reel |
| [Edit](skills/botspill-edit/SKILL.md) | Vertical framing, overlays, subtitles and cover assets |
| [Sound](skills/botspill-sound/SKILL.md) | Voice direction, source audio and mixing decisions |
| [Release](skills/botspill-release/SKILL.md) | Export checks and an approval checklist |
| [Learn](skills/botspill-learn/SKILL.md) | A proposed change based on comparable posts |

## Punchline Studio roles

| Job | Skills |
| --- | --- |
| Find and verify leads | [Reel scout](skills/punch-scout/SKILL.md), [Market research](skills/punch-research/SKILL.md), [Research radar](skills/punch-radar/SKILL.md) |
| Study references | [Vision](skills/punch-vision/SKILL.md), [Sequence](skills/punch-sequence/SKILL.md), [Format analyst](skills/punch-format/SKILL.md) |
| Build the draft | [Scriptwriter](skills/punch-writer/SKILL.md), [Shot planner](skills/punch-board/SKILL.md) |
| Review and plan production | [Virality reviewer](skills/punch-virality/SKILL.md), [Shot reviewer](skills/punch-shotreview/SKILL.md), [Edit director](skills/punch-director/SKILL.md) |
| Run a comparison | [Reference breakdown](skills/punch-breakdown/SKILL.md), [Test sprint](skills/punch-sprint/SKILL.md), [Paired scripts](skills/punch-pair/SKILL.md), [Performance analyst](skills/punch-analyst/SKILL.md) |

## Reel writing

- [Reel Hook Writer](skills/reel-hook-writer/SKILL.md) aligns the opening words, first action and payoff.
- [Reel Script Writer](skills/reel-script-writer/SKILL.md) includes the [review rubric](skills/reel-script-writer/references/qa-rubric.md). Its named Instagram planning documents belong to the original series. Supply your own channel brief for a different account.

## What requires a separate setup?

- Studio roles expect a brief, evidence and workflow state supplied by Punchline Studio. The app, live queue, private feedback, account sessions and media stay outside this repository.
- Team coordination, browser integrations, publishing and lead magnet deployment depend on the configured Studio environment. Adapt the original account rules to your project. Preserve explicit human approval before using any live workflow.
- The team and lead magnet instructions use placeholders for the site project, site URL, local kits folder, Python executable and social handles. Substitute your own values locally. The Markdown instructions do not automatically expand variables.
- The optional overlay renderer uses Pillow 10 or newer. Its [font folder](skills/botspill-edit/assets/fonts/) includes the font licenses. Media preflight uses FFmpeg and ffprobe.

This public collection combines 25 Botspill and Punchline skills with two Reel writing skills. Keep local configuration and credentials outside version control. No example gives permission to access an account, use credits or publish.
