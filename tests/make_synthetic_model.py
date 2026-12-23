#!/usr/bin/env python
"""Generates the SYNTHETIC demo semantic model (no real data, no connections, Import-only calculated tables).

Usage: python tests/make_synthetic_model.py [--out examples/synthetic-model]
It contains: a dimension, a fact table, an inactive relationship and measures of every row-inspection class
(direct / partial / manual) plus a hidden measure.
"""
import argparse
import json
import os

ap = argparse.ArgumentParser()
ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "examples", "synthetic-model"))
args = ap.parse_args()
root = os.path.abspath(os.path.join(args.out, "Synthetic.SemanticModel"))


def w(p, t):
    full = os.path.join(root, p)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(t)


def col(n, dt, fmt=None, summ="none", tag="0"):
    s = f"\tcolumn {n}\n\t\tdataType: {dt}\n"
    if fmt:
        s += f"\t\tformatString: {fmt}\n"
    s += f"\t\tlineageTag: 00000000-0000-4000-8000-{tag}\n\t\tsummarizeBy: {summ}\n\t\tsourceColumn: [{n}]\n\n\t\tannotation SummarizationSetBy = Automatic\n\n"
    return s


def meas(n, expr, fmt=None, folder=None, hidden=False, tag="0"):
    s = f"\tmeasure {n} = ```\n" + "".join(f"\t\t\t{l}\n" for l in expr.split("\n")) + "\t\t\t```\n"
    if hidden:
        s += "\t\tisHidden\n"
    if fmt:
        s += f"\t\tformatString: {fmt}\n"
    if folder:
        s += f"\t\tdisplayFolder: {folder}\n"
    s += f"\t\tlineageTag: 00000000-0000-4000-8000-{tag}\n\n"
    return s


w("definition.pbism", json.dumps({"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json",
                                  "version": "4.2", "settings": {}}, indent=2) + "\n")
w(".platform", json.dumps({"$schema": "https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json",
                           "metadata": {"type": "SemanticModel", "displayName": "Synthetic"},
                           "config": {"version": "2.0", "logicalId": "00000000-0000-4000-8000-000000000001"}}, indent=2) + "\n")
w("definition/database.tmdl", "database\n\tcompatibilityLevel: 1600\n")
w("definition/model.tmdl", "model Model\n\tculture: en-US\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tdiscourageImplicitMeasures\n\n"
  "ref table Medidas\nref table Producto\nref table Ventas\n\nref cultureInfo en-US\n")
w("definition/cultures/en-US.tmdl", "cultureInfo en-US\n")
w("definition/relationships.tmdl",
  "relationship 5b0f6e0a-0000-4000-8000-000000000011\n\tfromColumn: Ventas.ProductoId\n\ttoColumn: Producto.ProductoId\n\n"
  "relationship 5b0f6e0a-0000-4000-8000-000000000012\n\tisActive: false\n\tfromColumn: Ventas.ProductoAltId\n\ttoColumn: Producto.ProductoId\n")

w("definition/tables/Producto.tmdl", "table Producto\n\tlineageTag: 00000000-0000-4000-8000-000000000101\n\n"
  + col("ProductoId", "int64", "0", tag="000000000111") + col("Nombre", "string", tag="000000000112")
  + col("Categoría", "string", tag="000000000113")
  + """\tpartition Producto = calculated
\t\tmode: import
\t\tsource =
\t\t\t\tDATATABLE(
\t\t\t\t    "ProductoId", INTEGER,
\t\t\t\t    "Nombre", STRING,
\t\t\t\t    "Categoría", STRING,
\t\t\t\t    {
\t\t\t\t        { 1, "Agua", "Bebidas" },
\t\t\t\t        { 2, "Zumo", "Bebidas" },
\t\t\t\t        { 3, "Pan", "Panadería" },
\t\t\t\t        { 4, "Tarta", "Panadería" },
\t\t\t\t        { 5, "Queso", "Lácteos" }
\t\t\t\t    }
\t\t\t\t)

\tannotation PBI_Id = 0000000000000000000000000000a101
""")
w("definition/tables/Ventas.tmdl", "table Ventas\n\tlineageTag: 00000000-0000-4000-8000-000000000201\n\n"
  + col("VentaId", "int64", "0", tag="000000000211") + col("ProductoId", "int64", "0", tag="000000000212")
  + col("ProductoAltId", "int64", "0", tag="000000000213") + col("Mes", "int64", "0", tag="000000000214")
  + col("Importe", "double", "#,0.00", "sum", tag="000000000215")
  + """\tpartition Ventas = calculated
\t\tmode: import
\t\tsource =
\t\t\t\tDATATABLE(
\t\t\t\t    "VentaId", INTEGER,
\t\t\t\t    "ProductoId", INTEGER,
\t\t\t\t    "ProductoAltId", INTEGER,
\t\t\t\t    "Mes", INTEGER,
\t\t\t\t    "Importe", DOUBLE,
\t\t\t\t    {
\t\t\t\t        { 1, 1, 3, 1, 10.5 },
\t\t\t\t        { 2, 2, 4, 1, 20 },
\t\t\t\t        { 3, 3, 1, 1, 7.25 },
\t\t\t\t        { 4, 1, 3, 2, 12 },
\t\t\t\t        { 5, 4, 2, 2, 30 },
\t\t\t\t        { 6, 5, 5, 2, 18.75 },
\t\t\t\t        { 7, 2, 1, 3, 22 },
\t\t\t\t        { 8, 3, 3, 3, 9 }
\t\t\t\t    }
\t\t\t\t)

\tannotation PBI_Id = 0000000000000000000000000000a201
""")
w("definition/tables/Medidas.tmdl", "table Medidas\n\tlineageTag: 00000000-0000-4000-8000-000000000301\n\n"
  + meas("'Ventas Totales'", "//Suma del importe\nSUM( Ventas[Importe] )", "#,0.00", "Ventas", tag="000000000311")
  + meas("'Nº Ventas'", "COUNTROWS( Ventas )", "0", "Ventas", tag="000000000312")
  + meas("'Ticket Medio'", "DIVIDE( [Ventas Totales], [Nº Ventas] )", "#,0.00", "Ventas", tag="000000000313")
  + meas("'Ventas Bebidas'", 'CALCULATE( [Ventas Totales], Producto[Categoría] = "Bebidas" )', "#,0.00", "Categorías", tag="000000000314")
  + meas("'% Bebidas'", "DIVIDE( [Ventas Bebidas], CALCULATE( [Ventas Totales], REMOVEFILTERS( Producto ) ) )", "0.0%", "Categorías", tag="000000000315")
  + meas("'Ventas Producto Alt'", "CALCULATE(\n    [Ventas Totales],\n    USERELATIONSHIP( Ventas[ProductoAltId], Producto[ProductoId] )\n)", "#,0.00", "Especiales", tag="000000000316")
  + meas("'Ventas Interno'", "SUM( Ventas[Importe] ) * 1", "#,0.00", "Especiales", hidden=True, tag="000000000317")
  + meas("'Etiqueta Categoría'", 'SELECTEDVALUE( Producto[Categoría], "Varias" )', None, "Especiales", tag="000000000318")
  + """\tcolumn Valor
\t\tisHidden
\t\tlineageTag: 00000000-0000-4000-8000-000000000321
\t\tsummarizeBy: none
\t\tisNameInferred
\t\tsourceColumn: [Valor]

\t\tannotation SummarizationSetBy = Automatic

\tpartition Medidas = calculated
\t\tmode: import
\t\tsource =
\t\t\t\tDATATABLE(
\t\t\t\t    "Valor", STRING,
\t\t\t\t    {
\t\t\t\t        { "" }
\t\t\t\t    }
\t\t\t\t)

\tannotation PBI_Id = 0000000000000000000000000000a301
""")
print("synthetic model written to", root)
