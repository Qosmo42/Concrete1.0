# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with a discount ruleflow (a DMN decision, DRL rules and a stateless BPMN process working together), running inside a plain Java process. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Embedded ruleflow (DMN, DRL and stateless BPMN) |
| **Runtime** | Embedded (plain Java, Rules Ninja engine adaptors) |
| **Apache KIE** | {{kieVersion}} |
| **Base package** | `{{package}}` |

---
<sub>**01 · WHAT IT DOES**</sub>

## What it does

The `Discount Flow` prices an order in three steps: a **DMN decision table** gives the base discount (Gold 20%, Silver 10%, 5% for orders of 1000 or more), **DRL rules** add a 10 point loyalty bonus for customers of 5 or more years, and cap the discount at 25%.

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
    │   │   ├── DiscountFlow.java        runs the DMN, then starts the ruleflow
    │   │   └── model                    Customer, CustomerTier, Order (the facts)
    │   └── resources
    │       ├── META-INF/kmodule.xml     one knowledge base, one stateful session
    │       ├── application.properties   decision model and rule set (ruleflow) configuration
    │       ├── dmn/BaseDiscount.dmn     the decision model (with its diagram)
    │       └── {{packagePath}}/ruleflow
    │           ├── DiscountFlow.drl     rules in two ruleflow groups
    │           └── DiscountFlow.bpmn   the stateless BPMN (with its diagram)
    └── test                             DiscountFlowTest, simplelogger.properties
```

The adaptor reads `application.properties`, finds the knowledge base and session named there in `kmodule.xml` on the classpath, inserts the facts, runs the engine and returns the results (the rules that fired, or the decision results).

**Change the flow.** The BPMN (`DiscountFlow.bpmn`) contains only business rule tasks that name a ruleflow group, and a gateway whose condition is a pattern such as `Order( discountPercent > 25 )`. A rule joins a group with `ruleflow-group "name"` in the DRL. The DMN runs first, in `DiscountFlow.java`, because a BPMN business rule task cannot call DMN in plain embedded mode. In embedded mode pass DMN inputs as `Map`s of strings and numbers (enums by `name()`): a Java bean that holds an enum never matches a FEEL string.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `{{name}}-decisions.dmn-model.name`, `.namespace` | The `name` and `namespace` of `BaseDiscount.dmn` |
| 🟡 C2 | `{{name}}-ruleflow.kie-session.name`, `.type` | The stateful session in `kmodule.xml`. A ruleflow needs `STATEFUL` |
| 🟡 C3 | `{{name}}-ruleflow.ruleflow.name` | The BPMN process id to start |
| 🟡 C4 | `*.kie-base.name`, `*.kie-container.type` | The knowledge base to use, and `CLASSPATH` or `RELEASE_ID` (with `release.id`) |
| 🟡 C5 | `{{name}}-ruleflow.enable.rule.trace` | Fills `RuleResults.rulesFired`; listeners (`enable.*.listener`) log at DEBUG |

---
<sub>**05 · LOGGING**</sub>

## Logging

Logging follows one rule at every level: **libraries and templates depend on `slf4j-api` only; a logging binding belongs to the application that runs them.**

- The engine adaptors, and this project, log through `slf4j-api`. No binding is in compile scope, so an application that uses this project is free to pick Logback, Log4j 2 or anything else without a clash.
- `slf4j-simple` is a **test** dependency, so `mvn test` prints logs. `src/test/resources/simplelogger.properties` sets the levels.
- Levels cascade by logger name. A key for `{{package}}` covers every class under it; a more specific key, such as `com.rulesninja.rules.engine.adaptors`, overrides it for that subtree. Set it to `debug` to see each fact the adaptor inserts and every rule that fires.

Built with the Rules Ninja skills for Apache KIE (Drools, DMN and Kogito).
