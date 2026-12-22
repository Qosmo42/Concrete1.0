# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with discount rules written in DRL, exposed as a REST service by Kogito on Spring Boot. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Kogito rules (DRL rule units) |
| **Runtime** | Kogito on Spring Boot |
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
mvn -q test                # SpringBootTest calls the generated endpoint
mvn spring-boot:run        # start the service on port 8080
```

With the service running:

```bash
curl -s -X POST http://localhost:8080/orders \
  -H "Content-Type: application/json" \
  -d '{ "orders": [ { "id": "O-1", "amount": 100, "customer": { "name": "Ada", "tier": "GOLD", "yearsActive": 3 } } ] }'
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
    │   │   ├── RulesApplication.java             starts Spring Boot
    │   │   ├── DiscountUnit.java                 the rule unit: the data the rules work on
    │   │   └── model                             Customer, CustomerTier, Order (the facts)
    │   └── resources
    │       ├── application.properties
    │       └── {{packagePath}}/DiscountUnit.drl          the rules, plus the query that makes them callable
    └── test                                 DiscountRulesTest calls the generated REST endpoint
```

The Kogito Maven plugin compiles the DRL during `compile` and generates the REST controller `POST /orders`. The application class only starts Spring Boot and tells it which packages hold the generated beans.

**Add a rule.** Edit the `.drl` file, or add one with `unit DiscountUnit;` (rule unit form: every pattern reads a data store with OOPath, `/orders[ amount > 500 ]`, instead of a type pattern such as `Order( amount > 500 )`). To add a second rule unit, add a class that implements `RuleUnitData`, a DRL file with `unit YourUnit;`, and a `query` in it to get a REST endpoint. A new unit with no query is not exposed over REST.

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
