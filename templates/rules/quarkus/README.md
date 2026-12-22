# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with discount rules written in DRL, exposed as a REST service by Kogito on Quarkus. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Kogito rules (DRL rule units) |
| **Runtime** | Kogito on Quarkus |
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
mvn -q test            # QuarkusTest calls the generated endpoint
mvn quarkus:dev        # live coding; Dev UI at http://localhost:8080/q/dev
```

With the service running:

```bash
curl -s -X POST http://localhost:8080/orders \
  -H "Content-Type: application/json" \
  -d '{ "orders": [ { "id": "O-1", "amount": 100, "customer": { "name": "Ada", "tier": "GOLD", "yearsActive": 3 } } ] }'
```

Swagger UI lists the generated endpoint at `/q/swagger-ui`.

---
<sub>**03 · HOW IT WORKS**</sub>

## How it works

```
{{name}}
├── pom.xml                                  BOMs, the Kogito extension and the build plugin
└── src
    ├── main
    │   ├── java/{{packagePath}}
    │   │   ├── DiscountUnit.java                 the rule unit: the data the rules work on
    │   │   └── model                             Customer, CustomerTier, Order (the facts)
    │   └── resources
    │       ├── application.properties
    │       └── {{packagePath}}/DiscountUnit.drl          the rules, plus the query that makes them callable
    └── test                                 DiscountRulesTest calls the generated REST endpoint
```

The Quarkus extension compiles the DRL at build time and generates the REST endpoint `POST /orders`. There is no controller to write.

**Add a rule.** Edit the `.drl` file, or add one with `unit DiscountUnit;` (rule unit form: every pattern reads a data store with OOPath, `/orders[ amount > 500 ]`, instead of a type pattern such as `Order( amount > 500 )`). To add a second rule unit, add a class that implements `RuleUnitData`, a DRL file with `unit YourUnit;`, and a `query` in it to get a REST endpoint. A new unit with no query is not exposed over REST.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `kie.version` in `pom.xml` | The Apache KIE version. `kogito-quarkus-bom` and `drools-bom` manage every KIE and Quarkus dependency from it |
| 🟡 C2 | `quarkus.version` in `pom.xml` | Must equal the Quarkus version that `kogito-quarkus-bom` manages for `kie.version` (only the Maven plugin needs it spelled out) |
| 🟡 C3 | `quarkus.http.port` | The HTTP port (8080) |
| 🟡 C4 | `quarkus.log.level`, `quarkus.log.category."..."` | Logging, see below |
| 🟡 C5 | `quarkus.index-dependency.*` | Needed when the facts come from a separate fact model jar (see the fact model README) |

---
<sub>**05 · LOGGING**</sub>

## Logging

Quarkus owns logging: it routes slf4j, Commons Logging and java.util.logging into JBoss Log Manager. Do not add a binding such as `slf4j-simple` or Logback.

- `quarkus.log.level` is the default for every logger. `quarkus.log.category."{{package}}".level` applies to that package and everything under it, and a deeper category overrides it. The dev profile (`%dev.`) raises this package to DEBUG.
- Your own classes log through `org.slf4j.Logger` or `org.jboss.logging.Logger`, both end up in the same place.

Built with the Rules Ninja skills for Apache KIE (Drools, DMN and Kogito).
