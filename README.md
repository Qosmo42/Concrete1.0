# GREYFLUX

Predictive analysis of electricity consumption in Oriental Mindoro using the Adaptive Weighted Error-Corrected Grey Model (AWECGM).

**Final forecast = Grey-model prediction + Predicted error correction**

- Grey stage: GM(1,1) fitted by exponentially weighted least squares, with forgetting factor λ
- Error correction: AR(1) on the out-of-sample grey residuals, with coefficient φ
- Grey parameters: development coefficient **a** and grey input **b**
- Sensitivity analysis: λ, φ, a, b, and the training-window configuration
- Comparison models: GM(1,1), ARIMA, and SARIMA when the series is monthly
- Default forecast window: **2027–2029**

Follow the steps below in order. Do not skip a step.

---

## Step 1. Install Python

1. Open [https://www.python.org/downloads/](https://www.python.org/downloads/).
2. Download Python 3.9 or newer.
3. Run the installer.
4. Tick **Add python.exe to PATH**.
5. Finish the installation.
6. Close any open Command Prompt or PowerShell windows.

---

## Step 2. Open the GREYFLUX folder

1. Open File Explorer.
2. Go to the folder that contains these files:
   - `greyflux.py`
   - `greyflux_webdata.py`
   - `greyflux_menu.bat`
   - `requirements.txt`
   - `README.md`
3. Keep all of these files in the same folder.

---

## Step 3. Open the menu

1. Double-click `greyflux_menu.bat`.
2. Wait for the numbered menu to appear.
3. Check the top of the menu. **Python** must show a version, not `NOT FOUND`.

If Python is not found, go back to Step 1, then open the menu again.

---

## Step 4. Install the required packages

1. In the menu, type `1` and press Enter.
2. Wait until the install finishes. This needs an internet connection.
3. Press any key to return to the menu.

---

## Step 5. Check the installation

1. Type `2` and press Enter.
2. Confirm that every package shows `OK`:
   - numpy
   - pandas
   - scipy
   - statsmodels
   - matplotlib
   - openpyxl
   - reportlab
   - pypdf
3. Confirm that the menu says `Found greyflux.py`.
4. Press any key to return to the menu.

If any package shows `MISSING`, repeat Step 4, then Step 5.

---

## Step 6. Run the full forecast on real data

1. Stay connected to the internet.
2. Type `5` and press Enter.
3. Wait for the run to finish. GREYFLUX will:
   - search official and public sources for Oriental Mindoro electricity data
   - fit AWECGM, GM(1,1), and ARIMA
   - write the tables, figures, and PDF report
4. When the menu says `Finished`, press any key.

The default run uses real internet data. If the search cannot return a real series, the run stops.

If a complete monthly series of 60 or more months cannot be read, GREYFLUX models the real annual ORMECO offtake series.

---

## Step 7. Open the results

Open the outputs in this order:

1. Type `22` and press Enter to open the PDF report  
   `greyflux_results/GREYFLUX_Results_Report.pdf`
2. Type `19` and press Enter to open the Excel file  
   `greyflux_results/greyflux_results.xlsx`
3. Type `20` and press Enter to open the text report  
   `greyflux_results/report.txt`
4. Type `18` and press Enter to open the results folder and view `fig1` to `fig7`.

Read the PDF from Section 1 to Section 7:

1. Summary of results
2. Data and method
3. Historical consumption trend
4. Accuracy and comparison
5. Forecast for 2027–2029
6. Sensitivity analysis
7. Interpretation, assumptions, and limitations

---

## Step 8. Read the sensitivity results

In the PDF or in `report.txt`, open **RQ2.3 / RQ4.3 Sensitivity analysis**.

Check these parameters one by one:

1. Forgetting factor **λ**
2. AR(1) coefficient **φ**
3. Grey parameter **a**
4. Grey parameter **b**
5. Training-window configuration

Use the fitted values printed under **AWECGM fitted parameters on the full data**.

---

## Optional later steps

Use these only after Steps 1–8 are done.

| Goal | What to do |
|---|---|
| Reuse the last internet download | Command line: `python greyflux.py --offline` |
| Change the forecast years | Menu option `10`, then run option `5` again |
| Change the output folder | Menu option `16`, then run option `5` again |
| See the report layout only | Menu option `4` (synthetic demo; results go to `greyflux_results_demo`) |
| Use your own consumption file | Menu option `7`, then run option `5` |
| Write blank CSV templates | Menu option `3` |

---

## Command-line path

Use this path if you prefer the terminal. Run the commands in this order, from the GREYFLUX folder.

```bat
pip install -r requirements.txt
python greyflux.py
```

Then open:

1. `greyflux_results/GREYFLUX_Results_Report.pdf`
2. `greyflux_results/greyflux_results.xlsx`
3. `greyflux_results/report.txt`

Other commands:

```bat
python greyflux.py --offline
python greyflux.py --start-year 2027 --end-year 2029 --out greyflux_results
python greyflux.py --demo
```

---

## Output files

| File or folder | What it contains |
|---|---|
| `greyflux_results/GREYFLUX_Results_Report.pdf` | Full results with descriptions |
| `greyflux_results/greyflux_results.xlsx` | Every result table |
| `greyflux_results/report.txt` | Console log of the run |
| `greyflux_results/fig1_history.png` to `fig7_montecarlo.png` | Figures |
| `greyflux_internet_data/` | Downloaded sources, `provenance.json`, and the series used |

---

## Project files

| File | Role |
|---|---|
| `greyflux.py` | Model, analysis, and PDF report |
| `greyflux_webdata.py` | Internet search for real ORMECO / PSA / DOE data |
| `greyflux_ocr.ps1` | Windows OCR helper for ORMECO generation-charge images |
| `greyflux_menu.bat` | Numbered menu launcher for Windows |
| `requirements.txt` | Python packages |
| `README.md` | This step-by-step guide |

---

## If something fails

1. Python not found: repeat Step 1, then reopen `greyflux_menu.bat`.
2. Package `MISSING`: repeat Step 4, then Step 5.
3. Internet search failed: check the connection, then run option `5` again.
4. PDF not found: finish Step 6 first, then use option `22`.
5. `greyflux.py` not found: put the menu and the Python files in the same folder, then reopen the menu.
