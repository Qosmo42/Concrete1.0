# <img src="../docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Scripts

<p align="center">
  <a href="https://kie.apache.org/"><img src="../docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="../docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="../docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> The scaffold, the version finder and the template verifier behind the skills. Each one works without Claude.

| | |
|---|---|
| **Type** | Command line scripts |
| **Runtime** | Python 3 (standard library) and Bash |
| **Apache KIE** | Latest release, looked up on Maven Central |
| **Base package** | `com.rulesninja.rules` by default |

---
<sub>**01 · THE SCRIPTS**</sub>

## The scripts

| Script | What it does |
|---|---|
| `scaffold.py` | Creates a project from `templates/`: `--kind` (`fact-model`, `rules`, `decision-model` or `ruleflow`), `--runtime` (`embedded`, `kogito-quarkus` or `kogito-spring-boot`), `--name`, `--group-id`, `--package`, `--version`, `--kie-version`, `--out`. Refuses to overwrite a non-empty directory. `--list` shows the combinations |
| `latest-kie-version.sh` | Prints the latest Apache KIE release from Maven Central. `--details` adds the Quarkus and Spring Boot versions it manages, `--all` lists every release |
| `check-markdown.py` | Fails when a Markdown file does not start with the standard Rules Ninja header, or points at an image that does not exist. Runs as part of `make check` |
| `version.py` | The version tooling behind `make check`, `make version`, `make minor` and `make release` |
| `verify-templates.sh` | Generates every kind and runtime into a temporary folder and runs `mvn test` in each. Takes an optional Maven settings file. Exits non-zero if any fails |

---
<sub>**02 · RUN THEM**</sub>

## Run them

```bash
scripts/scaffold.py --kind ruleflow --runtime kogito-spring-boot --name discount-flow
scripts/latest-kie-version.sh --details
scripts/verify-templates.sh ~/clean-settings.xml
scripts/verify-templates.sh ~/clean-settings.xml --only rules/kogito-quarkus --keep
```

See [Environment setup](../docs/environment-setup.md) for the clean Maven settings file, and [How it works](../docs/how-it-works.md) for the placeholders the scaffold fills in.
