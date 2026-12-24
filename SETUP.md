# Setup guide

Do not paste this file into your profile. It is for you.

## Folder structure

```text
AshwinPonnusamy/
├── README.md
├── SETUP.md                  (optional to upload)
├── assets/
│   ├── header.svg, about.svg, tech.svg, learning.svg
│   ├── title-*.svg, project-*.svg, philosophy.svg, connect.svg
│   ├── typing.svg
│   ├── divider.svg
│   └── footer.svg
├── scripts/
│   └── generate_cards.py
└── .github/
    └── workflows/
        └── snake.yml
```

The `output` branch is created by the workflow. Do not create or edit it yourself.

## GitHub setup

1. Create a **public** repository named exactly `AshwinPonnusamy` (or open it if it exists). Use `main` as the default branch.
2. Unzip the project. From inside the `AshwinPonnusamy` folder, run:

```bash
git init -b main
git add .
git commit -m "Add symbiote profile"
git remote add origin https://github.com/AshwinPonnusamy/AshwinPonnusamy.git
git push -u origin main
```

If the repository already has files, clone it first, copy these files into the clone, then commit and push. Back up your old README.

Uploading in the browser also works. `.github` is a hidden folder and is easy to miss, so create the workflow with **Add file > Create new file**, type `.github/workflows/snake.yml` as the name, and paste the contents.

## Run the workflow

1. Open the **Actions** tab and enable workflows if asked.
2. Select **Generate profile animations**, then **Run workflow** on `main`. The first push may already have started it.
3. Wait for the green check. An `output` branch appears with six SVG files.
4. Open `github.com/AshwinPonnusamy` and hard refresh.

The analytics and snake images are blank or broken until the first successful run.

It then runs every 12 hours. GitHub may start scheduled runs late.

## How the animations work

| Item | Method |
| :-- | :-- |
| Header | SVG (SMIL) animation: the ooze paths morph, the spider bobs, the red aura pulses and a gradient sweeps under your name. |
| Typing text | Each phrase is revealed by a clipping rectangle that widens and narrows, with a cursor moving in step. 16 second loop. |
| Section titles, code editor, tech tiles, project, learning, quote and button panels | Looping SVG animation: typing, floating, rotating, running border lights. |
| Divider and footer | A dot travels along the thread. The footer ooze morphs. |
| Language bars and activity line | Bars grow and the line draws itself once when the image loads. |
| Streak ring | A dashed circle rotates. |
| Snake | Platane/snk reads your contribution calendar and writes an animated SVG in light and dark versions. |

No JavaScript runs in the README. All motion is inside the SVG files.

## What the numbers count

Cards use what the workflow's built-in token can read: public, non-fork repositories that you own, and your contribution calendar. Private contributions appear only if your profile settings show them. Streak days follow the dates GitHub returns.

## Troubleshooting

| Problem | Fix |
| :-- | :-- |
| Cards or snake are broken | Run the workflow and check that the `output` branch exists. The repository must be public and the name must match exactly. |
| Push step fails with 403 | Settings > Actions > General > Workflow permissions > Read and write. Also check for branch rules that cover `output`. |
| "Run workflow" button is missing | `snake.yml` must be on the default branch, at `.github/workflows/`. |
| Old images still show | GitHub and your browser cache images. Wait a few minutes and hard refresh. |
| Scheduled runs stopped | GitHub disables schedules in public repositories after 60 days without activity. Re-enable it in the Actions tab. |
| `GraphQL error` in the log | Usually temporary or a rate limit. Re-run later. |
| Header or typing missing | Check that `assets/` was uploaded with the same file names. |
| View counter missing | It comes from komarev.com. If one is down, the rest of the page still works. |

## Why no public stats services

The shared `github-readme-stats` deployment has been reported paused (HTTP 503), and there is a similar report for the activity graph service. This project draws those cards itself, so they do not depend on either one.
