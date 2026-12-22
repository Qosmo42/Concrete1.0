---
name: drools-decision-model-project
description: Create a single DMN decision model project (one DMN model with a decision table and FEEL expression, no DRL and no process): embedded in plain Java with the Rules Ninja engine adaptors, or as a Kogito service on Quarkus or Spring Boot with a generated REST endpoint. Use when the user asks to "create a new DMN decision model", "new decision model project", "new DMN project", "Kogito decision service", "decision table project", or "embedded DMN".
---

# Create a DMN decision model project

This skill creates a **single DMN project**: a **decision model project** with one DMN model (input data, a decision table and a FEEL expression, with its diagram) and tests that pass out of the box. Choose the runtime:

| Runtime | What you get |
|---|---|
| `embedded` | Plain Java jar. A class extends the Rules Ninja `DecisionModelAdaptor`; `kmodule.xml` and `application.properties` name the model |
| `kogito-quarkus` | A Quarkus service. Kogito generates `POST /Discount` (the DMN model name) |
| `kogito-spring-boot` | The same as Quarkus on Spring Boot |

All runtimes use Maven BOMs, so no KIE dependency in the generated `pom.xml` carries a version. A Python script copies a template and fills in the names.

## 1. Collect the parameters

Ask for what is missing, in one short message, and offer these defaults. Do not ask about anything the user already said.

| Parameter | Default | Notes |
|---|---|---|
| Project name | none, required | The Maven `artifactId` and the directory name: lower case words joined by hyphens, for example `discount-rules` |
| Runtime | `embedded` | `embedded` (plain Java with the Rules Ninja engine adaptors), `kogito-quarkus` or `kogito-spring-boot` |
| Group id | `com.rulesninja.rules` | The Maven `groupId` |
| Base package | the group id | Lower case Java package for the code |
| Version | `0.1.0` | The project version |
| Apache KIE version | `latest` | `latest` asks Maven Central; pass a version such as `10.2.0` to pin it |
| Output directory | `./<name>` | Must not exist or must be empty: the scaffold refuses to overwrite |

## 2. Locate the toolkit

Run this once and keep the result:

```bash
KDS_HOME=""
for c in "${KIE_DROOLS_SKILLS_HOME:-}" "${CLAUDE_PLUGIN_ROOT:-}" \
         "$(cat "${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}/.kie-drools-skills-home" 2>/dev/null)" \
         "${CLAUDE_SKILL_DIR:-/nonexistent}/../.."; do
  if [ -n "$c" ] && [ -f "$c/scripts/scaffold.py" ]; then KDS_HOME="$(cd -P "$c" && pwd -P)"; break; fi
done
echo "KDS_HOME=${KDS_HOME:-NOT FOUND}"
```

`KDS_HOME` is the root of the kie-drools-skills repository (it holds `scripts/`, `templates/` and `docs/`). The lookup tries, in order: the `KIE_DROOLS_SKILLS_HOME` variable, the plugin root (when installed as a plugin), the marker file that `install.sh` writes next to the linked skills, and the skill's own directory (`skills/<name>/../..`, which works through the symlink). If it prints `NOT FOUND`, ask the user where they cloned kie-drools-skills, or to run its `install.sh`.

## 3. Generate the project

```bash
python3 "$KDS_HOME/scripts/scaffold.py" --kind decision-model --runtime <embedded|kogito-quarkus|kogito-spring-boot> \
  --name <name> [--group-id <groupId>] [--package <package>] [--version <version>] [--kie-version <version|latest>] [--out <dir>]
```

The script prints the files it created and the next steps. If it reports that the directory is not empty, pick another name or directory: never delete the user's files to make room.

## 4. Build and test

```bash
cd <out> && mvn -q test
```

If the user has a clean Maven settings file (Maven Central only), add `-s <file>` to every `mvn` command. A `~/.m2/settings.xml` that activates a vendor-specific or corporate repository can break resolution of open source Apache KIE artifacts; see `$KDS_HOME/docs/environment-setup.md`.

**Embedded projects** need `com.rulesninja.rules:rules-engine-adaptors` in the local Maven repository (the `kie-drools-engine-adaptors` project, built once with `mvn install`). If Maven says it cannot resolve that artifact, build the adaptors first.

**Kogito on Quarkus** serves the generated endpoints in the test (`@QuarkusTest`); **Kogito on Spring Boot** does the same with `@SpringBootTest`. Neither needs a running service or a container.

If the build fails, read the first error, fix the cause (see Troubleshooting), and run it again. Do not declare success until `mvn test` passes.

## 5. Summarise for the user

Tell the user, briefly: where the project is, which runtime and Apache KIE version it uses, what the sample does, how to run it (`mvn quarkus:dev`, `mvn spring-boot:run`, or just `mvn test` for embedded), and where to add their own assets. Mention the README in the project.

## Editing the decision model afterwards

- Open the `.dmn` file in VS Code with the Apache KIE editors extension (see `docs/environment-setup.md`), or any DMN 1.5 editor. The templates ship with a diagram (DMNDI); for a hand-written model, `python3 "$KDS_HOME/tools/add_dmndi.py" model.dmn` adds one, and `tools/dmnlib.py` generates decision tables from Python.
- **Names matter.** The `<definitions>` `name` and `namespace` identify the model: the namespace must be unique, and the name becomes the REST path in Kogito (`/Discount`). Input data names are the JSON properties (spaces included: `"Customer Tier"`); decision names are the response properties.
- **Embedded:** `application.properties` repeats the model `name` and `namespace`; keep them equal to the file. Inputs are a `Map` of input data name to value. Pass strings, numbers and nested `Map`s built from exactly the fields the DMN declares. A Java bean that holds an enum does not work as a DMN input: FEEL compares an enum constant with a string, so table rows never match. Pass `enum.name()`.
- **Kogito:** the input is JSON, so enums are plain strings and nothing special is needed. `allowedValues` on a type documents the input; the engine does not reject other values at run time.
- Decision tables: pick the hit policy on purpose (`UNIQUE` fails when rows overlap, `FIRST` takes the first match, `COLLECT` returns a list). A row with `-` matches anything.
- Put more models in the same folder; each gets its own endpoint (Kogito) or its own `application.properties` prefix (embedded).

## Troubleshooting

- **Unknown DMN model (embedded):** the model `name`/`namespace` in `application.properties` does not equal the `.dmn` file, or the file's folder is not in the `kbase` `packages` of `kmodule.xml`.
- **Result is `null` or a row never matches:** the input name differs from the DMN input data name, a type does not match (string vs number), or an enum was passed as an object.
- **404 on `/Discount` (Kogito):** the endpoint path is the model name; a model named `Order Pricing` is served at `/Order%20Pricing`.
- **Spring Boot: the DMN endpoint is missing:** the application class must scan the generated DMN package (`http*.**` and `org.kie.dmn.kogito.**` are in the template); keep those entries.


