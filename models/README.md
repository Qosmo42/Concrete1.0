# Models

`build_models.py` writes the three case-study workbooks with live Excel formulas, plus CSV exports of each territory plan and account scoring table.

```bash
pip install openpyxl
python3 models/build_models.py
```

openpyxl writes formulas but does not calculate them. Excel and Google Sheets calculate on open. To store calculated values in the files (so previews and scripts can read them), recalculate with LibreOffice:

```bash
for d in case-studies/*/; do
  soffice --headless --calc --convert-to xlsx --outdir "/tmp/recalc/$(basename "$d")" "$d/model.xlsx"
  cp "/tmp/recalc/$(basename "$d")/model.xlsx" "$d/model.xlsx"
done
```

The committed workbooks have been recalculated this way and checked for formula errors.

## Conventions

- **Blue cells** on the Inputs sheet (and the Funnel inputs in case study 3) are assumptions. Everything else is a formula.
- Each workbook opens on a README sheet that states it is hypothetical.
- Account scores use `Σ(score × weight) / (5 × Σ weights) × 100`, so weights can be changed without rescaling the tiers.
- Fictional account names are generated from a fixed random seed so the files are reproducible.
