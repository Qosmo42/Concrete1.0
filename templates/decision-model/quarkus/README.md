# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with a discount decision written in DMN, exposed as a REST service by Kogito on Quarkus. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Kogito decisions (DMN) |
| **Runtime** | Kogito on Quarkus |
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
mvn -q test            # QuarkusTest calls the generated endpoint
mvn quarkus:dev        # live coding; Dev UI at http://localhost:8080/q/dev
```

With the service running:

```bash
curl -s -X POST http://localhost:8080/Discount \
  -H "Content-Type: application/json" \
  -d '{ "Customer Tier": "GOLD", "Order Amount": 200 }'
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
    │   │   (no Java: Kogito generates the code from the DMN)
    │   └── resources
    │       ├── application.properties
    │       └── Discount.dmn                              the decision model (with its diagram)
    └── test                                 DiscountDecisionsTest calls the generated REST endpoint
```

The Quarkus extension compiles the DMN at build time and generates the REST endpoint `POST /Discount`. There is no controller to write.

**Change the decision.** Open `src/main/resources/Discount.dmn` in the VS Code KIE editor (or any DMN 1.5 editor). The model `name` becomes the endpoint path (`/Discount`), and the input data names are the JSON properties, spaces included. The `namespace` must be unique per model. Change a decision table row and run `mvn test`.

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
