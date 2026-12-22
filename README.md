# Personal Internship Assistant

Local Windows app for discovering, reviewing, approving, and tracking internship applications.

## Launch
- First time: double-click **`setup.bat`** (creates `.venv`, installs packages + Playwright Chromium, and copies `profile.template.txt` to `.env`).
- Every day after: double-click the **`Internship Assistant`** shortcut on your Desktop (or **`start.bat`**).

## Setup Checklist
1. Place your finalized resume PDF at `resume/my_resume.pdf`.
2. Open `.env` locally to adjust `GRADUATION_YEAR`, `MIN_STIPEND_INR`, or `TARGET_ROLES`.
3. Open **Profile & Setup → Launch Login Browser** to log in once to LinkedIn and Internshala so session cookies stay stored locally in `browser_profile/` without keeping raw passwords in plaintext.
