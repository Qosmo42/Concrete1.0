# Think Extraordinary

Your original single-file app (`public/index.html`) now runs on its own server (`server.ts`).
Data (students, tests, results, admins) is saved in `data/store.json`.

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY`, `SUPER_ADMIN_EMAIL`, `ADMIN_SESSION_SECRET`
3. `npm run dev`  ->  open http://localhost:3000

## Admin
Tap the bulb logo 5 times on the home screen (or open `/#admin`).
First run: create the Super Admin with the email set in `SUPER_ADMIN_EMAIL`.

## Students
New student: name + 4-6 digit PIN -> gets an ID. Later: ID + PIN to log in.
