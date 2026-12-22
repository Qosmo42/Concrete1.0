# BoliDiff

[![CI](https://github.com/Jatin-Dev-Je/bolidiff/actions/workflows/ci.yml/badge.svg)](https://github.com/Jatin-Dev-Je/bolidiff/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-3254d4)](LICENSE)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-245574)

**Turn a failed voice-agent transcript into a smaller, replayable regression test.**

[Website](https://jatin-dev-je.github.io/bolidiff/) · [Replay studio](https://jatin-dev-je.github.io/bolidiff/#playground) · [Documentation](https://jatin-dev-je.github.io/bolidiff/docs.html)

> “15 ko book karo. Actually sorry, 16 ko kar dena.”

The caller corrected the date. The agent booked the 15th. Which parts of the conversation do you need to reproduce the mistake?

BoliDiff removes one phrase at a time and replays the remaining transcript. It drops a phrase only if every replay produces the same incorrect state. You pin the words that carry the caller’s intent.

[![Try the BoliDiff replay studio. Five phrases reduce to two and the agent still books the 15th instead of the 16th.](docs/studio.png)](https://jatin-dev-je.github.io/bolidiff/#playground)

## Try it in the browser

Play the [synthetic booking call](https://jatin-dev-je.github.io/bolidiff/) and press **Trim** to hear the two phrases that reproduce the error. In [Replay studio](https://jatin-dev-je.github.io/bolidiff/#playground), edit an example or import your own appointment case. Choose **Test fix**, then **Export test** to download a case for the CLI. The simulated agent runs locally. Audio is available for the original English example. Edited cases and Hindi and Hinglish examples use text.

## Run the demo

[Preview the CLI report for the Hinglish example](docs/replay.png)

Use Python 3.10+ in a virtual environment. The default install has no runtime dependencies. After installation, the demo runs offline without keys or a phone number.

```sh
git clone https://github.com/Jatin-Dev-Je/bolidiff.git
cd bolidiff
python -m pip install .
python -m bolidiff demo --out replays/first
```

Open **`replays/first/report.html`** in your browser. Try `python -m bolidiff demo --language hi` or `--language en` for Hindi or English. The default is Hinglish.

Run the exported regression against the two toy agents. The first command should fail with exit code 1. The second should pass with exit code 0.

```sh
python -m bolidiff check replays/first/regression.json --agent buggy
python -m bolidiff check replays/first/regression.json --agent fixed
```

The buggy agent picks the first day numeral. The fixed example picks the last. Both assume one known month with no unrelated numbers. They illustrate the workflow and make no real bookings.

## Test your own agent

Start the [local sandbox](examples/sandbox.py) in a separate terminal with `python examples/sandbox.py`. Replace its toy booking function with a fresh, isolated session of your agent. Use fake tools and reset state for **every** request. A single run may replay a case dozens of times.

```sh
python -m bolidiff reduce src/bolidiff/cases/hinglish.json --endpoint http://127.0.0.1:8765/replay --repeats 3 --budget 30 --out replays/custom
```

The CLI sends a JSON POST to a loopback HTTP endpoint. Return only stable fields you want to compare, such as the final stored booking day. Exclude timestamps and request IDs.

| Direction | Example JSON |
| --- | --- |
| Request | `{"transcript":"15 ko book karo. Actually sorry, 16 ko kar dena."}` |
| Response | `{"state":{"day":15}}` |

The expected state stays with the test runner. For a production-style test, read back the fake backend’s state instead of relying on what the assistant said it did. Never point the sandbox at real order, billing or messaging systems.

## Write a case

```json
{
  "name": "Appointment date correction",
  "language": "hinglish",
  "chunks": [
    {"text": "Hello bhaiya."},
    {"text": "15 ko book karo."},
    {"text": "Actually sorry, 16 ko kar dena.", "pin": true}
  ],
  "expected": {"day": 16}
}
```

Keep each phrase meaningful. Pin at least one phrase and any context required to preserve the request. The runner joins phrases with spaces. It compares the complete JSON state, ignoring object key order. [See all example cases](src/bolidiff/cases).

| Result | Meaning |
| --- | --- |
| `reproduced` | The original failure repeated. No further single unpinned phrase could be dropped in the final pass. |
| `budget_limited` | The next full set of replays would exceed the call limit. Review the best case so far. |
| `unstable` | The original input produced different states. Reduction stopped. |
| `passed` | The original matched the expected state on all attempts. |

Every completed reduction writes a standalone HTML report and a detailed `result.json`. Only reproducible failures, including partial reductions, produce `regression.json`. Run `check` for a CI pass/fail signal. It exits 1 on any mismatch and 2 for invalid input or adapter errors.

## Optional provider integrations

Install with `python -m pip install ".[providers]"`. The commands below send data to external APIs and can incur charges. Only use synthetic or authorized, de-identified data. Set keys in your environment. Keep them out of case files and issues.

### Import a short clip with Sarvam

Set `SARVAM_API_KEY`. Use a clip under 30 seconds. This requests code-mixed text and word timestamps from [Saaras](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe).

```sh
python -m bolidiff transcribe private/sample.wav --send-to-sarvam
```

Review `private/transcript.json`, split the text into phrases, pin the intended correction and write the expected state yourself. Use a new `--out` path for subsequent clips. Reduction operates on text and does not replay the audio.

### Try a real date extractor with OpenAI

Set `OPENAI_API_KEY`. Replace `MODEL_NAME` with a Chat Completions model that supports [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). This example sends one transcript to predict a day. It does not connect to a calendar.

```sh
python -m bolidiff check src/bolidiff/cases/hinglish.json --openai-model MODEL_NAME --repeats 1
```

Use `reduce` with the same model and an explicit `--budget` if you find a failure. The budget counts calls, not tokens or currency. Provider tests in CI use simulated responses.

## Scope and limitations

This early release handles a single transcript and a JSON outcome. It cannot diagnose microphone quality, interruption timing or a speech recognition error from text alone. Equal outputs can have different causes. Greedy deletion can miss a shorter combination, and three matching runs cannot guarantee future behavior. Review meaning and replay the exported test before adopting it.

Reports include transcript text and returned state. Keep them private. The default `private/` and `replays/` folders are ignored by Git.

## Contribute

Help add natural corrections in more languages, improve the reducer or contribute a sandbox adapter. Start with [the contribution guide](CONTRIBUTING.md) or [propose a synthetic scenario](https://github.com/Jatin-Dev-Je/bolidiff/issues/new?template=scenario.md).

[MIT license](LICENSE) · [Report a security concern](SECURITY.md)
