# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with a discount decision written in DMN, running inside a plain Java process. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Embedded decision model (DMN) |
| **Runtime** | Embedded (plain Java, Rules Ninja engine adaptors) |
| **Apache KIE** | {{kieVersion}} |
| **Base package** | `{{package}}` |

---
<sub>**01 · WHAT IT DOES**</sub>

## What it does

The `Discount` decision model turns a customer tier and an order amount into a **Discount Percent** with a decision table (Gold 15%, Silver 10%, otherwise 5% from 1000, else 0%) and then computes the **Final Amount** with a FEEL expression.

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
    │   ├── java/{{packagePath}}/DiscountDecisions.java   calls the adaptor with the decision model name
    │   └── resources
    │       ├── META-INF/kmodule.xml     the knowledge base that holds the DMN
    │       ├── application.properties   model name, namespace and listener switch
    │       └── dmn/Discount.dmn         the decision model (with its diagram)
    └── test                             DiscountDecisionsTest, simplelogger.properties
```

The adaptor reads `application.properties`, finds the knowledge base and session named there in `kmodule.xml` on the classpath, inserts the facts, runs the engine and returns the results (the rules that fired, or the decision results).

**Change the decision.** Open `src/main/resources/dmn/Discount.dmn` in the VS Code KIE editor (or any DMN 1.5 editor). Keep three things in step: the `name` and `namespace` of the `<definitions>` element, the same two values in `application.properties`, and the input data names, which the Java code uses as map keys. In embedded mode pass DMN inputs as `Map`s of strings and numbers: a Java bean that holds an enum does not work, because FEEL compares an enum constant with a string and never matches. Pass `enum.name()`.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `{{name}}.kie-base.name` | The `kbase` in `kmodule.xml` that holds the DMN |
| 🟡 C2 | `{{name}}.dmn-model.name` and `.namespace` | The `name` and `namespace` of the DMN `<definitions>` |
| 🟡 C3 | `{{name}}.kie-container.type` | `CLASSPATH` (default) or `RELEASE_ID` with `{{name}}.release.id=group:artifact:version` |
| 🟡 C4 | `{{name}}.enable.listener` | Logs each decision evaluation at DEBUG |

---
<sub>**05 · LOGGING**</sub>

## Logging

Logging follows one rule at every level: **libraries and templates depend on `slf4j-api` only; a logging binding belongs to the application that runs them.**

- The engine adaptors, and this project, log through `slf4j-api`. No binding is in compile scope, so an application that uses this project is free to pick Logback, Log4j 2 or anything else without a clash.
- `slf4j-simple` is a **test** dependency, so `mvn test` prints logs. `src/test/resources/simplelogger.properties` sets the levels.
- Levels cascade by logger name. A key for `{{package}}` covers every class under it; a more specific key, such as `com.rulesninja.rules.engine.adaptors`, overrides it for that subtree. Set it to `debug` to see each fact the adaptor inserts and every rule that fires.

Built with the Rules Ninja skills for Apache KIE (Drools, DMN and Kogito).
