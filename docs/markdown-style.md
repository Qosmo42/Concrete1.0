# <img src="images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Rules Ninja Markdown style

<p align="center">
  <a href="https://kie.apache.org/"><img src="images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> Every README and document in the Rules Ninja repositories follows the CoreStory document style, translated to plain Markdown, and starts with the standard Rules Ninja header. This page is the contract.

---
<sub>**01 · THE STANDARD HEADER**</sub>

## The standard header

Every README and document starts with the same four things, in this order:

1. **Title line**, left-aligned: the Rules Ninja icon, then the page title, on the same line.
2. **Logo row**, centred, a little smaller than the icon: KIE, Drools and Kogito. Each logo is a link to that project, and the alt text names it.
3. A blank line, then the **separator** `---`.
4. Everything else: the one-sentence blockquote, the facts table and the parts.

````markdown
# <img src="PATH/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Page title

<p align="center">
  <a href="https://kie.apache.org/"><img src="PATH/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="PATH/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="PATH/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---
````

`PATH` is the relative path from the page to the repository's `docs/images/` folder (for example `docs/images/` from the root README and `images/` from a page in `docs/`). The [README template](templates/readme.template.md) is this header plus the standard sections, ready to copy.

Two kinds of file are left alone: `SKILL.md` files (they start with YAML front matter and are loaded into Claude's context, where images would only cost tokens) and files named `*.template.md`.

> **Tip**: run `make check` (or `python3 scripts/check-markdown.py`). It fails when a page drifts from the header or points at an image that does not exist.

---
<sub>**02 · THE SHAPE OF A PAGE**</sub>

## Page anatomy

1. **Header**: the standard header above.
2. **One blockquote sentence** saying what the page is for.
3. **Facts table** for project pages: Type, Runtime, Apache KIE version, Base package.
4. **Parts**: each `##` heading is preceded by a horizontal rule and a small uppercase label, for example `<sub>**02 · RUN IT**</sub>`. This is the Markdown form of the gold rule and gold label.
5. **Configuration points** are numbered `C1`, `C2` and so on, in a table with the badge `🟡 C1` in the first column.
6. **Callouts** are blockquotes that start with a bold word: `> **Note**`, `> **Warning**`, `> **Tip**`.
7. **Diagrams** are drawn (SVG or Mermaid), never ASCII art. Use only the brand colours: gold `#FFD83A`, forest `#425F57`, teal `#378794`, paper `#FAF7F1`, ink `#121212`.
8. **Links** use descriptive text, never a path or URL as the text: `[Environment setup](environment-setup.md)`.
9. **Names**: "Rules Ninja" for the brand, "Apache KIE" for the project, "Drools", "Kogito", "KIE". Never mention any other vendor distribution.

---
<sub>**03 · TEMPLATE**</sub>

## Project README template

The sections that follow the header in a project README:

````markdown
> One sentence: what this project demonstrates or generates.

| | |
|---|---|
| **Type** | Embedded rules (DRL) / Embedded decision model (DMN) / Embedded ruleflow / Kogito rules / Kogito decisions / Kogito ruleflow |
| **Runtime** | Embedded (plain Java), Kogito on Quarkus, or Kogito on Spring Boot |
| **Apache KIE** | 10.2.0 |
| **Base package** | `com.rulesninja.rules…` |

---
<sub>**01 · WHAT IT DOES**</sub>

## What it does
…

---
<sub>**02 · RUN IT**</sub>

## Run it
```bash
mvn -q test
```

---
<sub>**03 · HOW IT WORKS**</sub>

## How it works
…

---
<sub>**04 · CONFIGURATION**</sub>

## Configuration

| Point | Setting | Meaning |
|---|---|---|
| 🟡 C1 | `key` | … |
````
