# <img src="../docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Templates

<p align="center">
  <a href="https://kie.apache.org/"><img src="../docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="../docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="../docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> The project templates the scaffold copies: one folder per kind and runtime, plain project files with placeholders.

| | |
|---|---|
| **Type** | Project templates |
| **Runtime** | Embedded, Kogito on Quarkus, Kogito on Spring Boot |
| **Apache KIE** | Filled in from `{{kieVersion}}` |
| **Base package** | `{{package}}` |

---
<sub>**01 · LAYOUT**</sub>

## Layout

| Folder | Variants | Sample |
|---|---|---|
| `fact-model` | `jar` | `Customer`, `CustomerTier`, `Order` and a test, no engine dependency |
| `rules` | `embedded`, `quarkus`, `spring-boot` | Discount rules in DRL (type patterns when embedded, rule units on Kogito) |
| `decision-model` | `embedded`, `quarkus`, `spring-boot` | A `Discount` DMN model with a decision table and a FEEL expression |
| `ruleflow` | `embedded`, `quarkus`, `spring-boot` | A stateless BPMN: DMN base discount, then DRL loyalty bonus and cap |
| `_shared` | `model-java` | The sample fact classes, overlaid on the kinds that use them |

Each template is a complete project that builds and tests on its own after the scaffold fills in the placeholders: edit a template, then run `scripts/verify-templates.sh`. Names containing `__package__` become the package path. Use only the placeholders listed in [How it works](../docs/how-it-works.md).
