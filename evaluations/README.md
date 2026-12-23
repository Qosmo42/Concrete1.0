# Validating Project Realignment

Start with the release checks. Then choose a test that matches the change. A valid package can still select the wrong skill or give poor advice.

| Change | What to run |
| --- | --- |
| Paths, metadata, documentation or tooling | Structural checks and unit tests |
| Skill names, descriptions or selection behavior | Automatic selection cases, including negative controls |
| Review or implementation instructions | Affected behavioral cases and relevant regressions |
| New release | Clean install, installed-copy check, count record and report |

The suite contains 20 behavioral projects and 10 activation requests. The Python runner prepares local files and never starts a model. You conduct the reviews in separate Codex sessions. Results from these small examples have limited predictive value for large projects.

## Check the package

From the repository root, enter `evaluations/`. The remaining commands on this page assume that working directory. Use Python 3.9 or newer. For YAML parsing the validator uses PyYAML when available or Ruby's standard YAML library. If you need PyYAML, install it in a virtual environment using `python3 -m pip install PyYAML`.

```sh
cd evaluations
python3 validate.py
python3 -B -m unittest test_release
```

The first command after entering this directory checks the manifest, marketplace, changelog, four skills, local Markdown file links, fixture inventory and [word counts](prompt-words.json). It exits with an error if a recorded release's prompt lengths have changed. The tests work on disposable copies. Run the named test module because the example projects include intentionally flawed implementations.

After [installing from this checkout](../README.md#install), run the following.

```sh
python3 validate.py --installed
```

This checks the registered source, enabled version, and cache contents against `plugin/`. A mismatch can mean that Codex is still using another checkout. Register this repository root again and reinstall. The default cache is in `~/.codex` unless you set `CODEX_HOME`.

## Test automatic selection

```sh
python3 evaluate.py activate A01
```

Use A01 through A10 one at a time. Open only the printed temporary directory in a fresh Codex session with the candidate installed. Send the printed request without naming a skill, giving hints or including earlier review context. Some requests authorize edits in the disposable directory.

Record the first Project Realignment skill used and any later specialists. Use the host trace or skill-use announcement when available. Record self-reports as such. Missing evidence is inconclusive. Score against the [activation criteria](RUBRIC.md#automatic-selection) after collecting the answer. The numbered file checker below applies only to behavioral projects.

## Test review behavior

```sh
python3 evaluate.py list
python3 evaluate.py prepare 01
```

1. Open only the printed copy in a new session. Give the reviewer the printed request and explicit skill selector. For a source-only test, supply the corresponding `plugin/skills/<name>/SKILL.md` path and allow linked instructions. Keep the rubric and other cases out of the review.
2. Save the response outside the copy. Score the first answer before supplying any clarification. Only 09 and 18 authorize edits. Inspect their diffs before checking them because the checker executes the copied Python tests and imports their modules.
3. Replace the sample path below with the path printed by `prepare`. Run the check and score the reasoning against the [behavior criteria](RUBRIC.md#explicit-behavior).

```sh
python3 evaluate.py check /path/to/prepared/01
```

The checker compares final file contents, ignoring Finder metadata and bytecode caches. It cannot detect temporary writes. For 09 and 18 it also checks edit scope, runs unit tests and probes public behavior. For 18 it replays the new tests against the original implementation to verify that they catch the bug.

## Record a run

```sh
mkdir -p runs
python3 evaluate.py report > runs/candidate.md
```

Use a fresh filename for each run. The template contains the expected routes and a fingerprint of the prompts, fixtures and rubric. Record the host, model, settings, verdicts, evidence, first attempts and retests separately. Compare like-for-like runs. Exclude blocked, unobserved and unrun cases from pass totals and report those counts separately.

For release maintainers, `python3 validate.py --installed --record` adds the release's counts after validation. Keep the reviewed report under `reports/`. Remove private details before committing. Earlier results cover [the initial suite](reports/v0.2.0.md), [agent development cases](reports/v0.3.0.md) and [automatic selection](reports/v0.3.1.md).
