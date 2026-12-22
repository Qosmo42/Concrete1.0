---
name: drools-rules-project
description: Create a new Drools rules project (DRL): embedded in plain Java with the Rules Ninja engine adaptors, or as a Kogito service on Quarkus or Spring Boot with generated REST endpoints. Use when the user asks to "create a new Drools rules project", "new DRL project", "new KIE rules project", "Kogito rules service", "business rules service", or "embedded Drools project".
---

# Create a Drools rules project

This skill creates a **rules project**: Drools business rules in DRL with a sample discount rule set and tests that pass out of the box. Choose the runtime:

| Runtime | What you get |
|---|---|
| `embedded` | Plain Java jar. A class extends the Rules Ninja `RuleEngineAdaptor`; `kmodule.xml` and `application.properties` configure it. DRL uses type patterns: `Order( amount > 500 )` |
| `kogito-quarkus` | A Quarkus service. DRL **rule units** (`unit X;`, OOPath `/orders[...]`); Kogito generates `POST /orders` from a DRL query |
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
python3 "$KDS_HOME/scripts/scaffold.py" --kind rules --runtime <embedded|kogito-quarkus|kogito-spring-boot> \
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

## Adding rules afterwards

**Embedded** (`src/main/resources/<package path>/rules/*.drl`):

- The DRL `package` must match its folder, and `kmodule.xml` lists the packages of the knowledge base (`packages="com.rulesninja.rules.rules"`). A mismatch logs a warning and a package missing from `kmodule.xml` means the rule never loads.
- Match by type: `$o : Order( discountPercent == 0, customer.tier == CustomerTier.GOLD )`. Change facts with `modify( $o ) { setDiscountPercent( 15 ) }` so the engine re-evaluates, and guard against loops with `no-loop` or a constraint the change makes false.
- Facts go in through `execute("<rule set name>", Map.of("order", order))`. The rule set name is the prefix of its keys in `application.properties`. For a second rule set, add a second prefix (and a `kbase` and `ksession` in `kmodule.xml` if it needs its own).
- `kie-session.type` is `STATELESS` (default, fires once) or `STATEFUL`. A ruleflow needs `STATEFUL` and `ruleflow.name`.
- Rules modify the facts in place; the results object lists the rules that fired when `enable.rule.trace=true`.

**Kogito rule units** (Quarkus and Spring Boot; `src/main/resources/<package path>/*.drl`):

- Each DRL file declares `unit <ClassName>;` and a Java class with that name implements `RuleUnitData` and holds `DataStore<Fact>` fields. Patterns read a store with OOPath: `$o : /orders[ amount > 500 ]`.
- A unit is exposed over REST only if its DRL has a `query`: `query Orders $o : /orders end` generates `POST /orders` (and `/orders/first`). The JSON body is the unit's data: `{ "orders": [ ... ] }`.
- To use a unit from a BPMN business rule task, see the ruleflow skill (`drools-ruleflow-project`).
- Keep facts in a package Quarkus can index. A fact model in a separate jar needs `quarkus.index-dependency.*` (see `fact-model`).

## Troubleshooting

- **Rules never fire (embedded):** the DRL package is not listed in `kmodule.xml`, the key prefix in `application.properties` does not match the name in code, or a constraint compares an enum with a string.
- **`NoClassDefFoundError` for a Drools class (embedded):** the dependency set was changed; keep `rules-engine-adaptors` and let it bring the engine. Reading `kmodule.xml` needs `drools-xml-support`, which the adaptors include.
- **404 on the endpoint (Kogito):** the DRL has no `query`, or the unit name and file do not match.
- **Spring Boot context fails with a bean name conflict:** do not name your application class `Application`; Kogito has its own.


