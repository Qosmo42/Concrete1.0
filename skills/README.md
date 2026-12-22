# <img src="../docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Skills

<p align="center">
  <a href="https://kie.apache.org/"><img src="../docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="../docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="../docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> The five Claude Code skills. Each is a folder with a `SKILL.md` that Claude reads when your request matches its description.

| | |
|---|---|
| **Type** | Claude Code skills |
| **Runtime** | Run scripts from this repository (`scripts/scaffold.py`) |
| **Apache KIE** | Latest release |
| **Base package** | `com.rulesninja.rules` |

---
<sub>**01 · THE SKILLS**</sub>

## The skills

| Skill | Purpose |
|---|---|
| `fact-model` | Create a plain Java fact model jar |
| `drools-rules-project` | Create a DRL rules project (embedded, Quarkus, Spring Boot) |
| `drools-decision-model-project` | Create a single DMN decision model project |
| `drools-ruleflow-project` | Create a DRL plus DMN plus stateless BPMN project |
| `kie-versions` | Find the latest Apache KIE release and bump a project |

Each skill follows the same workflow: collect parameters with defaults, locate the toolkit, run the scaffold, build and test, summarise, and explain how to extend the project. Install them with `install.sh` (see the [root README](../README.md)); the lookup that finds the scripts is explained in [How it works](../docs/how-it-works.md).

---
<sub>**02 · SAMPLE PROMPTS**</sub>

## Sample prompts

Say what you want in plain words. Anything you leave out, the skill asks for in one short message and offers a default: runtime `embedded`, group id `com.rulesninja.rules`, version `0.1.0`, and the latest Apache KIE release. A prompt that names the project kind (rules, DMN, ruleflow, fact model) is the surest way to pick the right skill.

### `fact-model`

| Style | Prompt |
|---|---|
| Short | "Create a new fact model called lending-facts." |
| Specific | "New domain model for rules: a jar called claims-facts, group id `com.acme.claims`, package `com.acme.claims.model`." |
| Follow-up | "Add a `Loan` class to lending-facts with an amount, a term in months and a `CreditGrade` enum." |
| Follow-up | "Show me what my Quarkus project needs so it can use lending-facts." |

### `drools-rules-project`

| Style | Prompt |
|---|---|
| Short | "Create a new Drools rules project called discount-rules." (it asks which runtime, default embedded) |
| Runtime named | "New Drools rules project discount-rules on Quarkus." |
| Specific | "Create a Kogito rules service on Spring Boot called shipping-rules, group id `com.acme.shipping`, KIE 10.2.0." |
| Embedded | "I need a plain Java DRL rules project for fraud-checks, no web service." |
| Follow-up | "Add a rule that gives gold customers 15 percent off orders over 200." |
| Follow-up | "My rule unit has no REST endpoint. Why?" |

### `drools-decision-model-project`

| Style | Prompt |
|---|---|
| Short | "New DMN decision model for loan pricing." |
| Specific | "Create a single DMN project called loan-pricing, embedded, group id `com.acme.lending`." |
| Runtime named | "Kogito decision service on Quarkus for risk scoring." |
| Runtime named | "New DMN project on Spring Boot called eligibility." |
| Follow-up | "Add a decision table that sets the interest rate from the credit grade." |
| Follow-up | "Add a diagram to my hand-written DMN file so the editor can open it." |

### `drools-ruleflow-project`

| Style | Prompt |
|---|---|
| Short | "Create a ruleflow project called claims-flow." |
| Runtime named | "New stateless BPMN ruleflow that calls a DMN decision and then DRL rules, on Quarkus." |
| Specific | "Create a ruleflow project on Spring Boot, KIE 10.2.0, package `com.acme.claims`." |
| Embedded | "Embedded ruleflow project called order-flow." |
| Follow-up | "Add a third step to the flow after the settlement rules." |
| Follow-up | "Why can't my embedded process call the DMN decision?" |

### `kie-versions`

| Style | Prompt |
|---|---|
| Question | "What is the latest Drools version?" |
| Question | "Which Quarkus and Spring Boot versions does Kogito 10.2.0 use?" |
| Upgrade | "Bump this project to the latest KIE version." |
| Check | "Are my KIE dependencies current?" |

### Putting them together

- "Create a fact model called lending-facts, then a Quarkus DMN project called loan-pricing next to it."
- "Create a rules project and a decision model project for the same domain, both embedded, in `~/work/lending`."

> **Note**
> An embedded project needs the Rules Ninja engine adaptors in your local Maven repository: run `mvn install` once in the engine adaptors project, or ask for a Kogito runtime, which needs nothing local. A skill never overwrites an existing folder: if the target directory is not empty it asks for another name.

