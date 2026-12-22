# Termly · working prototype

A school management system for a secondary school that runs on spreadsheets, email and paper today.
One system for five roles: **Admin, Teacher, Student, Principal and Parent**. It matches the Figma design
(forest green, Bricolage Grotesque + Inter, dark sidebar) and the school rules actually run.

## What works

- **Admin** assigns teachers to classes (Classes & subjects), edits the school rules (attendance %, late penalty), adds and imports students.
- **Teacher** signs in, confirms the classes the admin gave her, creates an assignment in 4 steps (details, questions, answer key + marking guide, due date & rules), takes the register, approves extensions, marks long answers against the guide and releases marks, submits term results, reviews result queries.
- **Student** gets a phone notification, answers in focus mode (autosave), is warned about the late penalty before submitting, sees auto-marked MCQs, the penalty breakdown and feedback, reviews right and wrong answers and asks the teacher privately. Can request an extension.
- **Principal** approves term results (locked until every class is approved), returns classes with notes, reminds teachers, publishes on Results Day, decides changed marks and accepts medical notes.
- **Parent** sees attendance against the 85% rule, explains absences with a doctor’s note, gets the Results Day notification, reads the report and questions a result.

Use the role switcher at the top, the **Next** button (always shows the next journey step) and **Guide**. **Reset** starts the demo again. The demo’s “today” is Thursday 22 January 2027. State is saved in the browser (localStorage).

## Run it locally

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173).

## Deploy to Vercel

**Option A: from GitHub (recommended)**

1. Create a new GitHub repository and push this folder to it:
   ```bash
   git init
   git add .
   git commit -m "Termly working prototype"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/termly.git
   git push -u origin main
   ```
2. Go to https://vercel.com/new, sign in with GitHub and import the repository.
3. Vercel detects **Vite** automatically (build command `npm run build`, output folder `dist`; both are also set in `vercel.json`). Click **Deploy**.
4. You get a live link like `https://termly-yourname.vercel.app`. Every push to `main` redeploys it.

**Option B: from your computer with the Vercel CLI**

```bash
npm install -g vercel
vercel          # first time: log in and answer the setup questions (defaults are fine)
vercel --prod   # publish to your production link
```

## Project structure

All files sit at the top level (no folders), so the project can be uploaded to GitHub by drag and drop.

```
index.html          page shell, fonts, favicon (loads main.jsx)
main.jsx            entry point
App.jsx             role → screen router
store.jsx           app state, persistence, notifications
data.js             seed data, school rules and the maths (late penalty, eligibility, scores)
ui.jsx              design-system components (buttons, badges, cards, drawers, icons, logo)
shell.jsx           demo bar, sidebar, phone notification, guide
styles.css          design tokens and styles, same values as the Figma variables
Entry.jsx           splash, sign in, forgot password, one-time code, first sign-in
Admin.jsx  Teacher.jsx  Student.jsx  Principal.jsx  Parent.jsx  common.jsx   the screens
vite.config.js      Vite + React config
vercel.json         Vercel build settings
```
