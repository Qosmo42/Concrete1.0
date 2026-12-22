# <img src="../docs/images/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Tools

<p align="center">
  <a href="https://kie.apache.org/"><img src="../docs/images/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
  <a href="https://kie.apache.org/docs/components/drools/"><img src="../docs/images/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
  <a href="https://kogito.kie.org/"><img src="../docs/images/kogito-logo.svg" alt="Kogito" height="44"></a>
</p>

---

> Small Python helpers that give DMN and BPMN files the diagram layout the Apache KIE editors need.

| | |
|---|---|
| **Type** | Command line helpers, Python 3 standard library only |
| **Runtime** | None: they rewrite files in place |
| **Apache KIE** | DMN 1.3 to 1.5, BPMN 2 |
| **Base package** | Not applicable |

---
<sub>**01 · WHAT THEY DO**</sub>

## What they do

The KIE editors show a model only if the file holds a layout (DMNDI for DMN, BPMNDI for BPMN). A model written by hand or generated from code has none, so it opens blank. These tools add the layout and leave files that already have one alone.

| Tool | Use it to |
|---|---|
| `add_dmndi.py` | Add a DMNDI diagram to `.dmn` files: input data on the top row, decisions in rows below, business knowledge models on the right |
| `add_bpmndi.py` | Add a BPMNDI diagram to `.bpmn` files: left to right from the start event, branches stacked |
| `dmnlib.py` | Generate a DMN file from Python: item definitions, input data, decision tables and literal expressions |

---
<sub>**02 · RUN THEM**</sub>

## Run them

```bash
python3 tools/add_dmndi.py src/main/resources/Discount.dmn
python3 tools/add_bpmndi.py src/main/resources/DiscountFlow.bpmn
```

`dmnlib.py` is a module:

```python
from dmnlib import itemdef, inputdata, table, literal, model

parts = [
    inputdata("in-amount", "Order Amount", "number"),
    table("d-discount", "Discount Percent", "number", [("input", "in-amount")],
          [("Order Amount", "Order Amount", "number")], [("Discount Percent", "number")],
          [([">= 1000"], ["5"]), (["-"], ["0"])], hit="FIRST"),
]
open("Discount.dmn", "w").write(model("Discount", "https://example.com/dmn/discount", parts))
```

Run `add_dmndi.py` on the result to give it a diagram. See the [Scripts](../scripts/README.md) for the project scaffold.
