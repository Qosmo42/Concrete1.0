# Smart Fashion Stylist
Live website: [https://smart-fashion-stylist.onrender.com](https://smart-fashion-stylist.onrender.com)

A web app that recommends what to wear by **event**, **season**, **weather** and **color**. Built as a team project (4 students) in the Software Engineering course, using Agile/Scrum in Azure DevOps.

[![Demo video](demo.png)](https://youtu.be/6OrEuQxG38A))

## Features
- Register, log in, log out
- Filter clothing by season, event, weather and color
- **Live weather** from the Open-Meteo API, which pre-selects the weather filter
- Favorites (kept in the browser, so they persist after closing the tab)
- Upload your own clothing item with an image
- Entry page with an intro video

## Tech
- **Backend:** Python (`http.server`), SQLite
- **Frontend:** HTML, CSS, vanilla JavaScript
- **Tests:** Playwright end-to-end tests, run automatically with GitHub Actions
- **Process:** Azure DevOps (Boards, Sprints, Wiki), UML diagrams

## Run locally
```bash
cd smart-fashion-main
python server.py
```
Open http://localhost:8080

## Tests
```bash
npm install
npx playwright install chromium
npx playwright test
```
8 end-to-end tests across 5 flows: registration, login/logout, item upload, filters and edge cases.

## A bug worth mentioning
After uploading an item it did not show in the gallery until the next search. The Playwright upload test caught it. The gallery was rendered only from the previous `/api/search` response. The fix was to re-fetch and re-render after a successful upload (`handleSearch()` in `handleUpload`).

## Known limitations / next steps
- Add password hashing and server-side sessions
- Store images as files instead of Base64 in SQLite
- Deploy online and add a Dockerfile

## Structure
- `smart-fashion-main/` – app (server, frontend, database, tests)
- `.github/workflows/` – CI
