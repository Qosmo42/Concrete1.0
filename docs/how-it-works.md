# <img src="images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;How it works

<p align="center">
  <a href="https://kie.apache.org/"><img src="images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> The architecture of the Rules Ninja KIE skills: scaffold and templates, the three runtimes, the BOM strategy, the logging rules, and how embedded and Kogito rules differ.

![How the skills work](images/how-it-works.svg)

---
<sub>**01 · SCAFFOLD AND TEMPLATES**</sub>

## Scaffold and templates

A skill is a `SKILL.md`: instructions that tell Claude what to ask, what to run and how to check the result. The work itself is done by two plain pieces that you can use without Claude:

- **`scripts/scaffold.py`** (Python standard library only) takes `--kind`, `--runtime`, `--name`, `--group-id`, `--package`, `--version` and `--kie-version`, copies `templates/<kind>/<runtime>`, and substitutes `{{placeholders}}` in file contents **and in file names**. The directory name `__package__` becomes the package path. It copies the shared sample facts for the kinds that need them, adds the brand images the README uses, refuses to write into a non-empty directory, and prints the next steps.
- **`templates/`** holds ordinary project files, so a template can be opened, built and edited like any project.

| Placeholder | Meaning |
|---|---|
| `{{name}}`, `{{title}}` | Project name (artifactId) and a title-case form |
| `{{groupId}}`, `{{package}}`, `{{packagePath}}` | Group id, base package, and the package as a path |
| `{{version}}`, `{{kieVersion}}` | Project version and Apache KIE version |
| `{{quarkusVersion}}`, `{{springBootVersion}}` | The platform version the Kogito BOM manages for that KIE version |
| `{{dmnNamespace}}` | A unique DMN namespace derived from the group id and name |

With `--kie-version latest` the script reads Maven Central metadata, then reads the Quarkus and Spring Boot versions from `kogito-dependencies-bom` of that release. Without network access it falls back to the version it was written against.

### How a skill finds the scripts

The skills are symlinked into `~/.claude/skills`, so each one must locate the repository to run `scripts/scaffold.py`. Every skill runs the same short lookup and keeps `KDS_HOME`. It tries, in order: the `KIE_DROOLS_SKILLS_HOME` variable, the plugin root, the marker file `~/.claude/skills/.kie-drools-skills-home` that `install.sh` writes, and the skill's own folder (`skills/<name>/../..`, which resolves through the link). The marker file is the main path; the others cover plugin installs and unusual layouts.

---
<sub>**02 · THE THREE RUNTIMES**</sub>

## The three runtimes

| Runtime | Dependencies | How the engine is reached | Tests |
|---|---|---|---|
| **Embedded** | `rules-engine-adaptors` (brings Drools, DMN, the BPMN runtime) | A class calls `RuleEngineAdaptor.execute(...)` or `DecisionModelAdaptor.execute(...)`. `kmodule.xml` declares knowledge bases and sessions; `application.properties` configures each rule set | JUnit |
| **Kogito on Quarkus** | `drools-quarkus-rules`, `drools-quarkus-decisions` or `jbpm-with-drools-quarkus`, plus `quarkus-rest-jackson` | The Quarkus extension compiles the assets at build time and generates REST endpoints | `@QuarkusTest` with REST Assured |
| **Kogito on Spring Boot** | `drools-rules-spring-boot-starter`, `drools-decisions-spring-boot-starter` or `jbpm-with-drools-spring-boot-starter`, plus `spring-boot-starter-web` | The Kogito Maven plugin generates REST controllers during `compile` | `@SpringBootTest` with a random port |

The generated endpoints: a rule unit with a `query Orders` gives `POST /orders`; a DMN model named `Discount` gives `POST /Discount`; a process with id `discount_flow` gives `POST /discount_flow`.

---
<sub>**03 · THE BOM STRATEGY**</sub>

## The BOM strategy

Every generated project imports Maven BOMs and declares **no version** on any KIE dependency.

| Runtime | BOMs imported |
|---|---|
| Embedded | `drools-bom`, `kogito-bom`, `kie-dmn-bom`, `junit-bom` |
| Kogito on Quarkus | `kogito-quarkus-bom` (which imports `quarkus-bom`), `drools-bom` |
| Kogito on Spring Boot | `kogito-spring-boot-bom` (which imports `spring-boot-dependencies`), `drools-bom` |

`kie.version` in the `pom.xml` is the single number that moves everything. Two places still spell out a version because a BOM cannot set a plugin version: `quarkus.version` (the Quarkus Maven plugin) and `spring.boot.version` (the Spring Boot Maven plugin). The `kie-versions` skill keeps them equal to what the BOM manages.

---
<sub>**04 · LOGGING RULES**</sub>

## Logging rules

Logging is where dependency problems hide, so the rules are strict and a check enforces them:

1. **Libraries and templates depend on `slf4j-api` only.** The engine adaptors and the embedded templates log through the API and never bring a binding.
2. **A binding is the application's choice.** In an embedded project `slf4j-simple` is a **test**-scope dependency, so `mvn test` prints logs, and an application that uses the project picks Logback, Log4j 2 or another binding without a conflict. `scripts/verify-templates.sh` fails if an embedded project has a binding in any scope but test.
3. **Quarkus owns logging** (JBoss Log Manager, which also receives slf4j, JUL and Commons Logging). **Spring Boot owns logging** (Logback through the starter). The Kogito templates add no binding.
4. **Levels cascade by logger name.** A level set for `com.rulesninja.rules` applies to every logger below it; a deeper name overrides it. Each template sets that one key per package in its own mechanism: `simplelogger.properties` (embedded tests), `quarkus.log.category."<package>".level` (Quarkus) and `logging.level.<package>` (Spring Boot).
5. **Transitive bridges are fine.** The adaptors bring `jcl-over-slf4j` (Commons Logging routed into slf4j) at runtime scope; that is a bridge, not a binding.

---
<sub>**05 · EMBEDDED AND KOGITO**</sub>

## What differs between embedded and Kogito DRL

| | Embedded | Kogito (Quarkus and Spring Boot) |
|---|---|---|
| Rule form | Type patterns | Rule units |
| Pattern | `Order( amount > 500 )` | `/orders[ amount > 500 ]` (OOPath on a `DataStore`) |
| DRL header | `package com.acme.rules;` | `package com.acme; unit DiscountUnit;` |
| Facts | Inserted by name through the adaptor | The JSON body of the generated endpoint |
| Result | The facts are modified in place; `RuleResults` lists the rules fired | The endpoint returns the query result or the process variables |
| Configuration | `kmodule.xml` and `application.properties` | `application.properties` of the framework |
| Ruleflow | BPMN tasks name a `ruleflow-group`; needs a STATEFUL session and `ruleflow.name`; DMN runs first in Java | BPMN business rule tasks call DMN (`implementation` DMN) and a rule unit (`implementation` rule-unit) directly |
| DMN inputs | `Map`s of strings and numbers, enums by `name()` | JSON |

Why DMN runs in Java in the embedded ruleflow: a business rule task that calls DMN needs the Kogito runtime, which the plain embedded engine does not have. The Kogito variants of the same project show the BPMN doing it.

---
<sub>**06 · KEEPING IT WORKING**</sub>

## Keeping it working

`scripts/verify-templates.sh` generates all ten combinations (fact model, then rules, decision model and ruleflow, each embedded, Kogito on Quarkus and Kogito on Spring Boot) into a temporary folder and runs `mvn test` in each. It also fails on an unresolved `{{placeholder}}`. Run it after any change to a template or to the scaffold, and after a KIE version bump.
