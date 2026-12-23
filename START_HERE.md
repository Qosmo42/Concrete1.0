# Your first 10 minutes

1. Use **Extract All** to a short path such as `C:\DG`. Open the inner `dataguard-ai` folder where you see Start.cmd. Keep the original ZIP as a backup.
2. Install Python 3.12 x64 and Node 20.19.5 with npm. Enable Python on PATH. Open a new PowerShell window in the folder. Run `.\scripts\Setup.cmd` with internet access. Wait for “Local setup complete”. Allow several minutes and a few GB of free disk.
3. Run `.\Start.cmd`. Leave its window open. Use http://127.0.0.1:8000 and **Register** with a synthetic address and a fresh password of at least ten characters. Local email is a simulation.
4. Follow [the walkthrough](docs/DEMO_WALKTHROUGH.md). The first exercise has **120 rows, 116 clean and 4 quarantined** with the three specified checks.
5. Stop with Ctrl+C. Start again to keep your data. For a separate blank session use `.\scripts\Fresh-demo.cmd`. It leaves your original local records intact.
6. For acceptance testing install Google Chrome and run `.\scripts\Test.cmd`. Its browser uses a separate temporary account and port 8137.

**For submission** fill in the student, registration, guide, college and year fields in the [report source](docs/Project_Report.md), [research draft](docs/Research_Paper.md) and [editable slides](presentation/DataGuard_AI.pptx). Review the results, follow your institution’s AI disclosure rules and export the edited documents again. The included PDFs are drafts for review. After setup, install the optional Markdown renderer with `.\.venv\Scripts\python.exe -m pip install Markdown` and run `.\.venv\Scripts\python.exe scripts/render_academic.py` to regenerate both PDFs in docs. Back up your edited files first.

**For a live website** read the [student deployment guide](DEPLOYMENT_GUIDE.md) first. Stop here for a free local demonstration. Never upload .data, .env, browser tokens, personal datasets or credentials to a repository.
