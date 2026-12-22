# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Rules Ninja Agentic Skills for KIE Drools Projects

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> Claude Code skills that create Apache KIE projects (Drools rules, DMN decision models, Kogito services) in seconds, on the latest open source release.

| | |
|---|---|
| **Version** | <!-- version -->0.1.1<!-- /version --> |
| **Type** | Claude Code skills and plugin, plus the templates and scripts behind them |
| **Runtime** | Generates embedded (plain Java), Kogito on Quarkus and Kogito on Spring Boot projects |
| **Apache KIE** | 10.2.0 (the skills look up the latest release on Maven Central) |
| **Base package** | `com.rulesninja.rules` (group id and package default, both changeable) |

---
<sub>**01 · WHAT THE SKILLS ARE**</sub>

## What the skills are

Ask Claude Code for "a new Drools rules project" and it collects a few parameters, copies a template, builds it, runs the sample tests and tells you what it made. Every generated project:

- builds and passes its own tests out of the box, with a small discount sample;
- takes all its KIE dependencies from Maven BOMs, so none carries a version;
- has a Rules Ninja branded README, a `.gitignore`, and DMN and BPMN files that already include their diagrams;
- uses only DRL, DMN and stateless BPMN: no KIE Server, no user tasks, no persistence.

![How the skills work](docs/images/how-it-works.svg)

---
<sub>**02 · INSTALL**</sub>

## Install

As plain skills (links the skills into `~/.claude/skills`):

```bash
git clone <this repository> kie-drools-skills
cd kie-drools-skills
./install.sh                       # or: ./install.sh --target <project>/.claude/skills
./install.sh --uninstall           # removes only the links it made
```

As a plugin: point Claude Code at this directory as a plugin (it holds `.claude-plugin/plugin.json`).

Then check the [Environment setup](docs/environment-setup.md): JDK 21, Maven 3.9 and a Maven settings file that uses Maven Central only.

---
<sub>**03 · THE SKILLS**</sub>

## The skills

| Skill | Ask for | Creates |
|---|---|---|
| `fact-model` | "create a new fact model" | A plain Java jar of fact classes (JavaBeans and enums) with no engine dependency |
| `drools-rules-project` | "create a new Drools rules project" | DRL rules: embedded, Kogito on Quarkus, or Kogito on Spring Boot |
| `drools-decision-model-project` | "new DMN decision model" | A single DMN project: one model with a decision table, embedded or Kogito |
| `drools-ruleflow-project` | "new ruleflow project" | A stateless BPMN orchestrating a DMN decision and DRL rules: embedded or Kogito |
| `kie-versions` | "what is the latest Drools version", "bump my KIE version" | Finds the latest Apache KIE release and upgrades a project |

### Quick examples

Say it in plain words:

- "Create a new Drools rules project called discount-rules on Quarkus."
- "New DMN decision model for loan pricing, embedded, group id `com.acme.lending`."
- "Create a ruleflow project on Spring Boot, KIE 10.2.0."
- "Bump this project to the latest KIE version."

More prompts for every skill, including follow-ups, are in [Sample prompts](skills/README.md#sample-prompts).

Or run the scaffold yourself:

```bash
scripts/scaffold.py --kind rules --runtime kogito-quarkus --name discount-rules --out ./discount-rules
scripts/scaffold.py --kind decision-model --runtime embedded --name loan-pricing --group-id com.acme.lending
scripts/scaffold.py --kind fact-model --name lending-facts
scripts/scaffold.py --list
```

---
<sub>**04 · REPOSITORY LAYOUT**</sub>

## Repository layout

| Folder | Holds |
|---|---|
| `skills` | The five skills, each a `SKILL.md`. See [Skills](skills/README.md) |
| `templates` | The project templates, one folder per kind and runtime. See [Templates](templates/README.md) |
| `scripts` | `scaffold.py`, `latest-kie-version.sh`, `verify-templates.sh`. See [Scripts](scripts/README.md) |
| `tools` | Helpers for DMN and BPMN diagrams. See [Tools](tools/README.md) |
| `docs` | [Environment setup](docs/environment-setup.md), [How it works](docs/how-it-works.md) and the [Markdown style](docs/markdown-style.md) |
| `install.sh` | Links the skills into a Claude Code skills folder |
| `.claude-plugin` | The plugin manifest |

---
<sub>**05 · VERIFY**</sub>

## Verify

Two checks, both worth running after you change a template or a script. `make test` runs 132 fast, offline unit tests for the scaffold, version tooling, diagram helpers, DMN builder, Markdown style, the templates themselves and the skills (their names, documented commands, toolkit lookup, installer and sample prompts). The second command generates every kind and runtime into a temporary folder and runs each project's own tests.

```bash
make test                                   # Python unit tests, no network
scripts/verify-templates.sh                 # uses your normal Maven settings
scripts/verify-templates.sh ~/clean-settings.xml
```

> **Note**
> Embedded projects need the Rules Ninja engine adaptors (`rules-engine-adaptors`) in your local Maven repository. Build the adaptors project once with `mvn install`.
