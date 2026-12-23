# Power BI Desktop steps (the part that needs the GUI)

The semantic model (TMDL) and the report (PBIR) are text files in `powerbi/`.
Power BI Desktop has no command-line refresh, so loading the data into the
model is done once by hand. About 10 minutes, most of it waiting.

## Before you start

* The warehouse must be built: `.venv\Scripts\python.exe scripts\build_warehouse.py`.
* Close what you can. SQL Server is capped at 4 GB and Power BI Desktop needs
  another 2 to 3 GB to load about 21 million rows. On a 16 GB machine, lowering
  SQL Server's cap for the duration helps:
  `EXEC sp_configure 'max server memory (MB)', 1536; RECONFIGURE;` (set it back
  to 4096 afterwards).

## 1. Open the project

1. Start **Power BI Desktop**.
2. **File > Open report > Browse reports**, change the file type to
   **Power BI project files (*.pbip)**, and open
   `powerbi\MineralProduction.pbip` in this repository.

## 2. Load the data

1. If a bar says **There are pending changes in your queries that haven't been
   applied**, click **Apply changes** first and let it finish. Refreshing
   before the query changes are applied can stop with "A cyclic reference was
   encountered during evaluation" on a random table.
2. Click **Refresh now** in the bar (or **Home > Refresh**).
3. If asked for credentials for `localhost;MineralAnalytics`: **Windows**,
   **Use my current credentials**, **Connect**.
4. If asked about an unencrypted connection: **OK**. It is a local server.
5. Wait for the load dialog to finish. The Production table is the slow one.

## 3. Check it

Three pages: **Production overview**, **Operator statement** (right-click an
operator on the overview, **Drill through > Operator statement**) and **Data
quality**. To confirm the model matches the warehouse, leave Desktop open and
run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\model\validate_powerbi.ps1
```

It reads the model's totals from the running model and compares them with SQL.

## 4. Close

Close without saving to keep the project files exactly as generated, or save
if you changed something on purpose.

## 5. Screenshots (optional)

The images in `screenshots/` come from Desktop's own PDF export, which prints
the report pages without the ribbon or panes. The operator statement is a
hidden drill-through page and Export to PDF skips hidden pages, so build a
temporary version that shows it, already drilled to one operator:

```powershell
.venv\Scripts\python.exe -m pip install jsonschema referencing pillow
.venv\Scripts\python.exe scripts\model\build_report.py --drill-operator "RRP OPERATING LLC"
```

1. Open and refresh as above. Close any notification bar over the canvas
   (its **X**): the export prints the canvas as it is on screen.
2. **File > Export > Export to PDF**. Desktop saves the PDF under
   `%TEMP%\Power BI Desktop\print-job-*\` and opens it.
3. Turn it into the three PNGs, cropped to the page:

   ```powershell
   .venv\Scripts\python.exe scripts\model\pdf_to_screenshots.py "<path to the exported PDF>"
   ```

4. Close Desktop without saving, and rebuild the report with no options so the
   committed version opens on the overview with an empty drill-through filter:
   `.venv\Scripts\python.exe scripts\model\build_report.py`.
