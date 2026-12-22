# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> A Rules Ninja project with a discount decision written in DMN, exposed as a REST service by Kogito on Spring Boot. It builds and passes its own tests out of the box.

| | |
|---|---|
| **Type** | Kogito decisions (DMN) |
| **Runtime** | Kogito on Spring Boot |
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
mvn -q test                # SpringBootTest calls the generated endpoint
mvn spring-boot:run        # start the service on port 8080
```

With the service running:

```bash
curl -s -X POST http://localhost:8080/Discount \
  -H "Content-Type: application/json" \
  -d '{ "Customer Tier": "GOLD", "Order Amount": 200 }'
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
    │   │   └── DecisionsApplication.java         starts Spring Boot
    │   └── resources
    │       ├── application.properties
    │       └── Discount.dmn                              the decision model (with its diagram)
    └── test                                 DiscountDecisionsTest calls the generated REST endpoint
```

The Kogito Maven plugin compiles the DMN during `compile` and generates the REST controller `POST /Discount`. The application class only starts Spring Boot and tells it which packages hold the generated beans.

**Change the decision.** Open `src/main/resources/Discount.dmn` in the VS Code KIE editor (or any DMN 1.5 editor). The model `name` becomes the endpoint path (`/Discount`), and the input data names are the JSON properties, spaces included. The `namespace` must be unique per model. Change a decision table row and run `mvn test`.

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
