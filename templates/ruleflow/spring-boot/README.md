# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with a discount ruleflow (a DMN decision, DRL rules and a stateless BPMN process working together), exposed as a REST service by Kogito on Spring Boot. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Kogito ruleflow (DMN, DRL rule units and stateless BPMN) |
| **Runtime** | Kogito on Spring Boot |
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
mvn -q test                # SpringBootTest calls the generated endpoint
mvn spring-boot:run        # start the service on port 8080
```

With the service running:

```bash
curl -s -X POST http://localhost:8080/discount_flow \
  -H "Content-Type: application/json" \
  -d '{ "order": { "id": "O-1", "amount": 200, "customer": { "name": "Ada", "tier": "GOLD", "yearsActive": 8 } } }'
```

---
<sub>**03 · HOW IT WORKS**</sub>

## How it works

```
{{name}}
├── pom.xml                                  BOMs, the Kogito starter and the build plugin
└── src
    ├── main
    │   ├── java/{{packagePath}}
    │   │   ├── RuleflowApplication.java          starts Spring Boot
    │   │   ├── DiscountAdjustmentUnit.java       the rule unit of the "Adjust Discount" task
    │   │   └── model                             Customer, CustomerTier, Order (the facts)
    │   └── resources
    │       ├── application.properties
    │       ├── BaseDiscount.dmn                          the decision model (with its diagram)
    │       ├── DiscountFlow.bpmn                         the stateless BPMN (with its diagram)
    │       └── {{packagePath}}/DiscountAdjustment.drl    the rules of the rule unit
    └── test                                 DiscountFlowTest calls the generated REST endpoint
```

The Kogito Maven plugin compiles the BPMN, DMN and DRL during `compile` and generates the REST controller `POST /discount_flow`. The application class only starts Spring Boot and tells it which packages hold the generated beans.

**Change the flow.** Open `DiscountFlow.bpmn` in the VS Code KIE editor. The business rule task with `implementation` DMN names the model (`namespace` and `model` must match the `.dmn` file); the one with `implementation` rule-unit names the rule unit class in `ruleFlowGroup`. Process variables are the JSON properties of the endpoint. A stateless process has no user tasks, timers or persistence: it starts, runs and ends inside one REST call.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `kie.version` in `pom.xml` | The Apache KIE version. `kogito-spring-boot-bom` and `drools-bom` manage every KIE and Spring Boot dependency from it |
| 🟡 C2 | `spring.boot.version` in `pom.xml` | Must equal the Spring Boot version that `kogito-spring-boot-bom` manages for `kie.version` (only the Maven plugin needs it spelled out) |
| 🟡 C3 | `server.port` | The HTTP port (8080) |
| 🟡 C4 | `logging.level.*` | Logging, see below |
| 🟡 C5 | `scanBasePackages` on the application class | Tells Spring where the generated Kogito beans live; add a package when you add a source package |

---
<sub>**05 · LOGGING**</sub>

## Logging

Spring Boot owns logging: `spring-boot-starter-logging` brings slf4j and Logback. Do not add another binding.

- `logging.level.root` is the default for every logger. `logging.level.{{package}}` applies to that package and everything under it, and a deeper name overrides it. `org.kie` and `org.drools` are held at WARN so the engine stays quiet.
- Raise a name to `DEBUG` in `application.properties`, or per run: `mvn spring-boot:run -Dspring-boot.run.arguments=--logging.level.{{package}}=DEBUG`.

Built with the Rules Ninja skills for Apache KIE (Drools, DMN and Kogito).
