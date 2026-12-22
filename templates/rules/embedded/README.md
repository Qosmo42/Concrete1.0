# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with discount rules written in DRL, running inside a plain Java process. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Embedded rules (DRL) |
| **Runtime** | Embedded (plain Java, Rules Ninja engine adaptors) |
| **Apache KIE** | {{kieVersion}} |
| **Base package** | `{{package}}` |

---
<sub>**01 · WHAT IT DOES**</sub>

## What it does

An order gets a discount from three rules: Gold customers get 15%, Silver customers get 10%, and any other order of 1000 or more gets 5%. The first rule that matches wins, and each rule records why it acted in the order's `reasons`.

---
<sub>**02 · RUN IT**</sub>

## Run it

```bash
mvn -q test
```

The tests call the sample through the Rules Ninja engine adaptors. The adaptors library `rules-engine-adaptors` must be in your local Maven repository: build it once with `mvn install` in its own project.

---
<sub>**03 · HOW IT WORKS**</sub>

## How it works

```
{{name}}
├── pom.xml                              BOMs, the engine adaptors, JUnit and slf4j-simple (tests only)
├── build-resources/pom.properties       becomes META-INF/maven/.../pom.properties, which KIE looks for
└── src
    ├── main
    │   ├── java/{{packagePath}}
    │   │   ├── DiscountRules.java       calls the adaptor with the rule set name
    │   │   └── model                    Customer, CustomerTier, Order (the facts)
    │   └── resources
    │       ├── META-INF/kmodule.xml     the knowledge base and the stateless session
    │       ├── application.properties   the adaptor's rule set configuration
    │       └── {{packagePath}}/rules/DiscountRules.drl
    └── test                             DiscountRulesTest, simplelogger.properties
```

The adaptor reads `application.properties`, finds the knowledge base and session named there in `kmodule.xml` on the classpath, inserts the facts, runs the engine and returns the results (the rules that fired, or the decision results).

**Add a rule.** Put a `.drl` file in `src/main/resources/{{packagePath}}/rules/` with `package {{package}}.rules;` (the folder must match the package, and `kmodule.xml` names that package in `packages`). Match facts by type: `Order( amount > 500 )`, change them with `modify( $order ) { setX(...) }`. Guard a rule so it cannot re-trigger itself: use `no-loop` or a constraint that its own change makes false.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `{{name}}.kie-base.name` | The `kbase` in `kmodule.xml` that holds the DRL |
| 🟡 C2 | `{{name}}.kie-session.name`, `.type` | The `ksession` to create, and `STATELESS` (default) or `STATEFUL` |
| 🟡 C3 | `{{name}}.kie-container.type` | `CLASSPATH` (default) or `RELEASE_ID` with `{{name}}.release.id=group:artifact:version` |
| 🟡 C4 | `{{name}}.enable.rule.trace` | Fills `RuleResults.rulesFired`. The `agenda`, `working-memory` and `process` listeners (`enable.*.listener`) log at DEBUG |
| 🟡 C5 | `{{name}}.ruleflow.name` | Only for a ruleflow: the BPMN process id to start. It needs a STATEFUL session |

---
<sub>**05 · LOGGING**</sub>

## Logging

Logging follows one rule at every level: **libraries and templates depend on `slf4j-api` only; a logging binding belongs to the application that runs them.**

- The engine adaptors, and this project, log through `slf4j-api`. No binding is in compile scope, so an application that uses this project is free to pick Logback, Log4j 2 or anything else without a clash.
- `slf4j-simple` is a **test** dependency, so `mvn test` prints logs. `src/test/resources/simplelogger.properties` sets the levels.
- Levels cascade by logger name. A key for `{{package}}` covers every class under it; a more specific key, such as `com.rulesninja.rules.engine.adaptors`, overrides it for that subtree. Set it to `debug` to see each fact the adaptor inserts and every rule that fires.

Built with the Rules Ninja skills for Apache KIE (Drools, DMN and Kogito).
