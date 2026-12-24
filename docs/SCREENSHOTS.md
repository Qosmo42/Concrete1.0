# DevTrack – Screenshot Capture Guide

Store captured screenshots inside the `screenshots/` folder at the repository root using the filenames below so they automatically match the image links in `README.md`.

## Recommended Screenshots

| Filename | Page / State to Capture |
| --- | --- |
| `screenshots/login.png` | Login page showing the split navy/indigo branding panel and sign-in form. |
| `screenshots/dashboard.png` | Dashboard populated with sample projects, tasks, KPI cards, PieChart, and BarChart. |
| `screenshots/projects.png` | Projects grid with status/priority badges, progress bars, and filter toolbar. |
| `screenshots/project-details.png` | Project Details page showing project info, progress bar, and associated task table. |
| `screenshots/tasks.png` | Tasks page with search, status/priority/project filters, overdue indicator, and actions. |
| `screenshots/profile.png` | Profile & Security page showing account summary, profile form, and password form. |

## How to Capture Clean Screenshots on Windows

1. Start MongoDB (local or Atlas), backend (`npm run dev --prefix server`), and frontend (`npm run dev --prefix client`).
2. Register a test account and create 2–3 realistic projects and 6–8 tasks (including at least one completed, one in progress, one overdue, and one critical task).
3. Press `Win + Shift + S` (Snipping Tool) to capture each browser window cleanly at 100% zoom.
4. Save each PNG in `screenshots/` using the exact filenames listed above.
5. Update `README.md` if you add or rename any screenshots.
