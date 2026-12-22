# <img src="docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;{{title}}

<p align="center">
  <a href="https://kie.apache.org/"><img src="docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> The fact model: plain Java classes that rules, decision models and ruleflows reason about. No engine dependency.

| | |
|---|---|
| **Type** | Fact model (plain Java jar) |
| **Runtime** | None: usable from embedded Drools, Kogito on Quarkus and Kogito on Spring Boot |
| **Apache KIE** | Not needed. {{kieVersion}} is the version the consuming projects use |
| **Base package** | `{{package}}.model` |

---
<sub>**01 · WHAT IT DOES**</sub>

## What it does

A rules project, a decision model project and a ruleflow project all need the same domain objects: the facts. Keeping them in one small jar means every project agrees on the shape of an `Order` or a `Customer`, and the jar builds in seconds because it has no engine in it.

The sample holds an `Order` placed by a `Customer` of a `CustomerTier`. Replace it with your own domain.

---
<sub>**02 · RUN IT**</sub>

## Run it

```bash
mvn -q test       # build and test
mvn install       # publish to your local Maven repository for the other projects
```

---
<sub>**03 · HOW IT WORKS**</sub>

## How it works

```
{{name}}
├── pom.xml                                   jar, Java 21, JUnit only
└── src
    ├── main/java/{{packagePath}}/model       Customer, CustomerTier, Order
    └── test/java/{{packagePath}}/model       OrderTest
```

Fact design rules that keep every engine happy:

- Plain JavaBeans: a public no-argument constructor, getters and setters. DRL, DMN and Jackson all use them.
- Enums for closed sets of values. DRL compares `CustomerTier.GOLD`, DMN and JSON use the string `GOLD`.
- Use `double` or `BigDecimal` for money, `java.time` types for dates. DMN maps `BigDecimal` to its number type.
- No engine, framework or JSON annotations: the jar must stay free of Drools, Quarkus and Spring.

Use it from another project by adding the dependency, with the same group id and version as this jar:

```xml
<dependency>
    <groupId>{{groupId}}</groupId>
    <artifactId>{{name}}</artifactId>
    <version>{{version}}</version>
</dependency>
```

> **Note**
> A **Kogito on Quarkus** project does not scan plain jars for classes. Tell Quarkus to index the fact model in its `application.properties`, otherwise REST serialization and the rule engine cannot see the classes:
> ```properties
> quarkus.index-dependency.facts.group-id={{groupId}}
> quarkus.index-dependency.facts.artifact-id={{name}}
> ```
> Kogito on Spring Boot and embedded projects need nothing extra.

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `groupId` / `artifactId` / `version` in `pom.xml` | The coordinates other projects depend on. Bump the version when a fact class changes shape |
| 🟡 C2 | `java.version` in `pom.xml` | Java release for compiling, 21 by default |
| 🟡 C3 | `quarkus.index-dependency.*` in the consumer | Needed only by Kogito on Quarkus consumers (see above) |

Built with Rules Ninja skills for Apache KIE.
