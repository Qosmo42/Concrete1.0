---
name: drools-ruleflow-project
description: Create a new ruleflow project: DRL rules, a DMN decision and a stateless BPMN process that orchestrates them, embedded in plain Java or as a Kogito service on Quarkus or Spring Boot. Use when the user asks to "create a ruleflow project", "new BPMN ruleflow", "orchestrate DRL and DMN", "decision service with a process", "Kogito ruleflow", or "combined rules and decisions project". Stateless only: no user tasks or persistence.
---

# Create a ruleflow project

This skill creates a **ruleflow project**: a stateless BPMN process that orchestrates a DMN decision and DRL rules, with a discount sample and tests that pass out of the box. It uses only DRL, DMN and stateless BPMN: no user tasks, timers, human workflow or persistence (that is a different, jBPM style project). Choose the runtime:

| Runtime | What you get |
|---|---|
| `embedded` | Plain Java jar. `DiscountFlow` runs the DMN first through `DecisionModelAdaptor`, copies the result onto the fact, then starts the BPMN through `RuleEngineAdaptor`; the BPMN runs DRL **ruleflow groups** and a rule gateway |
| `kogito-quarkus` | A Quarkus service. The BPMN calls the DMN and the DRL **rule units** itself; Kogito generates `POST /discount_flow` (the process id) |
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
python3 "$KDS_HOME/scripts/scaffold.py" --kind ruleflow --runtime <embedded|kogito-quarkus|kogito-spring-boot> \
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

## Changing the ruleflow afterwards

**Kogito (Quarkus and Spring Boot)**, `src/main/resources/*.bpmn`:

- Open it in the VS Code KIE editor (or `python3 "$KDS_HOME/tools/add_bpmndi.py" flow.bpmn` to add a diagram to a hand-written file). Process variables become the JSON properties of the endpoint; the process id is the endpoint path.
- **DMN task:** a business rule task with `implementation="http://www.jboss.org/drools/dmn"`, two constant inputs `namespace` and `model` (they must equal the `.dmn` file's namespace and name), the decision inputs named like the DMN input data, and outputs named like the decisions.
- **Rule unit task:** a business rule task with `implementation="http://www.jboss.org/drools/rule-unit"` and `drools:ruleFlowGroup` set to the fully qualified rule unit class name. Its data input and output are named after the unit's `DataStore` field (`orders`).
- Script tasks use Java (`scriptFormat="http://www.java.com/java"`); gateway conditions are Java expressions that `return` a boolean.
- The rule unit DRL uses `unit <Class>;` and OOPath (`/orders[...]`); see `drools-rules-project`. DMN rules: `drools-decision-model-project`.

**Embedded**, `src/main/resources/<package path>/ruleflow/` and `dmn/`:

- The BPMN holds business rule tasks that name a `g:ruleFlowGroup`; a DRL rule joins the group with `ruleflow-group "name"`. Gateway conditions use the rule language: `language="http://www.jboss.org/drools/rule"` with a pattern such as `Order( discountPercent > 25 )`. An end event can have only one incoming flow.
- The process id goes in `application.properties` as `<rule set>.ruleflow.name`. A ruleflow needs a `STATEFUL` session; the adaptor starts the process and does not call `fireAllRules`.
- A BPMN task cannot call DMN in plain embedded mode (that needs the Kogito runtime), so Java runs the DMN first and copies the result onto the fact. In embedded mode pass DMN inputs as `Map`s of strings and numbers built from the fields the DMN declares, enums by `name()`.

## Troubleshooting

- **"cannot have more than one incoming connection" (embedded):** give each branch its own end event.
- **The DMN task returns nothing (Kogito):** the `model` or `namespace` constant differs from the `.dmn` file, or an output name differs from the decision name.
- **The rule unit task changes nothing (Kogito):** `ruleFlowGroup` is not the exact class name, or the data input name is not the `DataStore` field name.
- **404 on `/discount_flow`:** the endpoint is the process `id` of the BPMN, not its name.


