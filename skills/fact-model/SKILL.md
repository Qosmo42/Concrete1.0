---
name: fact-model
description: Create a new fact model project: a plain Java jar of domain classes (facts) shared by Drools rules, DMN decision models and ruleflows, with no engine dependency. Use when the user asks to "create a new fact model", "new domain model for rules", "fact model project", "model classes for Drools", or "shared model for my KIE project".
---

# Create a fact model project

A **fact model** is the domain model that rules, decision models and ruleflows reason about: plain Java classes (JavaBeans and enums) in a jar with no Drools, DMN, Kogito, Quarkus or Spring dependency. One jar means every project agrees on the shape of the data, and it builds in seconds.

## 1. Collect the parameters

Ask for what is missing, in one short message, and offer these defaults. Do not ask about anything the user already said.

| Parameter | Default | Notes |
|---|---|---|
| Project name | none, required | The Maven `artifactId` and the directory name: lower case words joined by hyphens, for example `discount-rules` |
| Runtime | not applicable | A fact model has one variant; leave `--runtime` out |
| Group id | `com.rulesninja.rules` | The Maven `groupId` |
| Base package | the group id | Lower case Java package for the code |
| Version | `0.1.0` | The project version |
| Apache KIE version | `latest` | `latest` asks Maven Central; pass a version such as `10.2.0` to pin it |
| Output directory | `./<name>` | Must not exist or must be empty: the scaffold refuses to overwrite |

## 2. Locate the toolkit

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
python3 "$KDS_HOME/scripts/scaffold.py" --kind fact-model --name <name> [--group-id <groupId>] [--package <package>] [--version <version>] [--out <dir>]
```

The sample holds `Customer`, `CustomerTier` and `Order` in `<package>.model`, with a test.

## 4. Build and test

```bash
cd <out> && mvn -q test
```

If the user has a clean Maven settings file (Maven Central only), add `-s <file>` to every `mvn` command. A `~/.m2/settings.xml` that activates a vendor-specific or corporate repository can break resolution of open source Apache KIE artifacts; see `$KDS_HOME/docs/environment-setup.md`.

Run `mvn install` when other projects (rules, decision model, ruleflow) will depend on the jar from the local repository.

## 5. Summarise for the user

State where the project is, the coordinates (`groupId:artifactId:version`), and the snippet other projects add to depend on it.

## Designing facts

- Plain JavaBeans: a public no-argument constructor, getters and setters. DRL, DMN and Jackson all read them.
- Enums for closed sets of values. DRL compares `CustomerTier.GOLD`; JSON and DMN use the string `GOLD`.
- `double` or `BigDecimal` for money, `java.time` for dates. No engine, framework or JSON annotations: the jar must stay free of them.
- Keep derived values out of getters that look like properties (a `getFinalAmount()` appears in JSON and breaks a round trip); compute them in rules or DMN instead.

## Using the fact model from other projects

Add the dependency with the same coordinates and `mvn install` the fact model first.

```xml
<dependency>
    <groupId>com.rulesninja.rules</groupId>
    <artifactId>my-facts</artifactId>
    <version>0.1.0</version>
</dependency>
```

- **Kogito on Quarkus** does not scan plain jars. In the consumer's `application.properties` add `quarkus.index-dependency.facts.group-id=<groupId>` and `quarkus.index-dependency.facts.artifact-id=<artifactId>`. Without it, REST serialization and the rule engine cannot see the classes.
- **Kogito on Spring Boot** and **embedded** projects need nothing extra. For Spring Boot, make sure `scanBasePackages` on the application class covers the facts' package only if they carry Spring annotations (they should not).
- The generated rules, decision-model and ruleflow projects carry their own copy of the sample classes so they run alone. To switch one to a shared fact model, delete its `model` package, add the dependency above, and fix the imports.

## Troubleshooting

- `Could not resolve ... junit-bom`: Maven cannot reach Maven Central. Check the proxy or pass `-s <settings.xml>` with a Central-only settings file.
- Rules do not see a field: the getter or setter is missing or misnamed (`isX()` for booleans).

