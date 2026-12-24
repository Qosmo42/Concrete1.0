<div align="center">

<img src="assets/banner.svg" alt="Tokstretch — paste once, cut the filler, stretch your usage limit" width="100%">

# Tokstretch

"You've reached your usage limit"<br>
"You've hit your limit"

Everyone who uses AI models knows this message. Part of the reason for it is that answers carry a lot of filler: the same information repeated, and what was already said restated in other words. In a long conversation, that filler is resent with every new message, eating into your quota again and again. I wrote Tokstretch to get rid of it: short instructions you paste once into your assistant's settings, or give your assistant the link to this repository and ask it to apply them, so it answers directly and to the size of the question, without dropping any fact or warning. I tried them and measured the effect; the results are published below, in numbers.

Works with ChatGPT, Claude, Gemini and any AI that accepts custom instructions.
English · [العربية](README.ar.md) · [Français](README.fr.md)

[![MIT](https://img.shields.io/badge/license-MIT-49bc9e)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/OudexSA/tokstretch?style=social)](https://github.com/OudexSA/tokstretch/stargazers)
![Languages](https://img.shields.io/badge/languages-EN%20%C2%B7%20AR%20%C2%B7%20FR-5964d0)
![Benchmark](https://img.shields.io/badge/benchmark-open%20%26%20reproducible-4455aa)

**Try it in 30 seconds:** copy the Lite text below → paste it into your AI's custom instructions → ask your next question. That is the whole install.

</div>

---

## See the difference

You ask: *"Change the meeting in my email draft from Tuesday to Thursday."*

**Without the instruction**, you typically get a greeting, praise for the draft, the entire email re-sent, a summary of the change, and an offer to help more.

**With Tokstretch**, you get the changed line, and only the changed line:

> The meeting moves to Thursday, same time.

Same fact, no filler to re-read — and in a long chat, no filler re-processed with every following message. How much that saves in practice is measured below, including the cases where it does not help.

## The problem

A large part of every AI answer is filler: a greeting, praise for your question, your question repeated back, a closing summary, an offer to help more. Ask for one fix and you get the whole text again. In a long chat, every one of those replies is processed again with each new message.

## The fix: one instruction, pasted once

**Lite** (about 55 words, recommended to start):

```
Answer directly: no greeting, flattery, restating my question or closing summary. Match length to the question: 1-3 sentences for simple ones, full detail without filler for complex ones. When I ask for a change, return only the changed part. Never drop a fact, step or safety warning I need just to be shorter.
```

**Full** (about 150 words, more rules for heavy users): [instructions/en.md](instructions/en.md)

Also in [Arabic](instructions/ar.md) and [French](instructions/fr.md).

The last sentence is the **quality guard**. An answer that is too short makes you ask again, and that follow-up costs more than the filler it saved. So the goal is to cut filler, never steps or facts.

## Where to paste it

Menu names change between app versions; look for these settings.

| App | Where |
|---|---|
| **ChatGPT** | Settings → Personalization → Custom instructions |
| **Claude** | Settings → your profile preferences. Or zip the [`skill/tokstretch/`](skill/tokstretch/) folder and upload it as a skill |
| **Gemini** | Create a Gem and paste the text as its instructions |
| **Any other AI** | Paste it at the start of a chat |

## What it saves, and what it doesn't

**It helps when:**

- **Your plan counts compute or tokens**, not a fixed number of messages. Shorter replies mean less work per message.
- **Your chats are long.** In most apps, each new message is processed together with the whole chat before it. In a 10-message chat, filler added to each reply is generated 10 times, then sent back with later messages 45 more times (9 + 8 + ... + 1). Cutting it, and starting fresh with the [handoff prompt](instructions/en.md#3-fresh-start-paste-when-a-chat-gets-long) when a chat gets long, is where most of the saving is.
- **You ask for edits.** "Return only the changed part" avoids receiving the full text again.

**It does not help when:**

- **Your plan counts messages.** A short reply still counts as one message.
- **The question is tiny.** The instruction itself is sent with every message. On a one-line question, it can cost more than it saves. That is why the Lite version exists, and why the benchmark counts the instruction's own cost.
- **You need depth.** Write "more" or "explain" and the instruction steps aside.

Each company decides how usage is counted, and the rules change often. Nobody outside these companies can promise an exact number of extra messages.

## Measured, not claimed

The benchmark asks the same prompts three ways, without instruction, with Lite and with Full, and reports:

- **Answer length**, in words, and in API tokens when available.
- **The instruction's own cost**, counted in the total processed.
- **Conversations of 4-5 messages** with edit requests, measuring cumulative context.
- **Facts kept:** each answer must still contain what it must contain, including safety warnings. A missing fact is counted as a failure, because the user would have to ask again.

Scenarios cover everyday tasks in English, Arabic and French. All prompts are in [`bench/prompts.json`](bench/prompts.json).

<!-- RESULTS:START -->
**First results, 2026-12-20. Small samples, limits stated.**

Tested on the following models: GPT-6.3 Astra at maximum level, in chat and in Codex; Claude Opus 5.5 and Claude Fable 5.2 at élève level, in chat and in Claude Code; and Gemini Helium at max level. The measured tables below are the runs recorded on 2026-12-20.

ChatGPT app (GPT-6.3 Astra, maximum), 20 single questions in English, Arabic and French, asked in one batched message per variant (raw answers in `bench/manual-chatgpt/`):

| | Without | Lite | Full |
|---|---|---|---|
| Total answer length | 100% (523 words) | 79% | 69% |
| Answers that kept every required fact | 20/20 | 20/20 | 20/20 |

Claude app (Claude Opus 5.5 and Claude Fable 5.2, élève), one 5-turn conversation with edit requests (Lisbon trip; raw answers in `bench/manual-claude/`):

| | Without | Lite | Full |
|---|---|---|---|
| Total reply length | 100% (1,120 words) | 61% | 60% |
| Cumulative context processed, instruction included | 100% | 77% | 87% |

Gemini app (Gemini Helium, max), same 5-turn conversation simulated in one message per variant (raw answers in `bench/manual-gemini/`):

| | Without | Lite | Full |
|---|---|---|---|
| Total reply length | 100% (995 words) | 57% | 42% |
| Cumulative context processed, instruction included | 100% | 68% | 66% |

What this does and does not show:

- The instruction shortens answers, and the biggest saving is on edits: without it, the model re-sent the whole plan twice (258 and 284 words); with Lite, the same edits cost 95 and 50 words.
- On short single questions, the instruction's own size (Lite about 53 words, Full about 153) can cost more than it saves if it is counted with every message. Lite wins overall; Full only pays off in long, edit-heavy chats.
- One run per variant, batched questions for ChatGPT, one conversation for Claude, one simulated conversation for Gemini. Treat these as a first signal, not a guarantee. Run the benchmark on your model and open a pull request with your results.
<!-- RESULTS:END -->

### Run it yourself

With an API key (only the Python standard library is needed):

```bash
export ANTHROPIC_API_KEY=...   # or OPENAI_API_KEY / GEMINI_API_KEY
python3 bench/run.py --provider anthropic --model <model-name> --runs 3
```

Without a key, straight from the app you use every day:

```bash
python3 bench/run.py --provider manual --init-manual   # creates empty answer files and a HOW-TO
# paste the app's answers into bench/manual/ (empty files are skipped, start with a few)
python3 bench/run.py --provider manual --label "ChatGPT app"
```

Results are saved in `results/` with every raw answer, so anyone can check them. Add `--update-readme` to write the table above.

Apps add their own hidden instructions, so app results can differ from API results. That is why the benchmark can also run on answers collected from the apps themselves.

## More

- **[8 habits](HABITS.md)** that cut waste on your side: new topic, new chat; edit instead of correcting; ask only for the part you need.
- **Fresh start prompt:** a handoff note of under 150 words with goal, confirmed facts, rejected options and next step. [Here](instructions/en.md#3-fresh-start-paste-when-a-chat-gets-long).

## Contribute

- Ran the benchmark on another model or app? Open a pull request with your file from `results/`.
- Found a wording that saves more without losing facts? Open an issue with before/after answers.
- Translations into more languages are welcome.
- See [CONTRIBUTING.md](CONTRIBUTING.md) and the [good first issues](https://github.com/OudexSA/tokstretch/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

If this saved you reading time, a ⭐ helps other people find it.

## Also by the same author

**[SkillVeriq](https://github.com/OudexSA/skillveriq)** — turn any Git repository into a verified agent skill for Claude Code, Codex, Cursor and Gemini CLI, with every example checked against the source.

## License

MIT
