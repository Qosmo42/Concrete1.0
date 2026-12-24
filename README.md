# Boundary Live — Pro (free stack)

Aapke `boundary-live-cricket-free-setup` project ka upgraded version. Wahi dark-green design, lekin ab **poora kaam karne wala**:

- **Video score overlay:** YouTube video ke upar Firebase se live score, over, run rate, batters, bowler aur last balls; FOUR/SIX/WICKET event banner bhi. Responsive mobile layout.
- **Public site:** multi-match centre, live score, batter/bowler/this-over, CRR/RRR/target, ball-by-ball auto commentary, **full scorecard** (batting, bowling, extras, fall of wickets), fixtures/results, YouTube live + video library, news, about/contact.
- **Control Room (`admin.html`):** ball-by-ball scoring (0-6, wide/no-ball/bye/leg-bye, wicket types), auto strike rotation, over change, innings break, chase/result auto-detect, undo, live notes, keyboard shortcuts.
- **Dashboard:** match stats, activity log, matches/videos/news/settings management.
- **Multi-admin roles:** `scorer` (sirf control room) • `editor` (+matches/videos/news/settings) • `superadmin` (+admin users).
- **Auto feed (optional):** GitHub Actions + CricketData se international match card.

## 1. Turant try karo (Demo mode, koi setup nahi)
Folder me terminal kholo: `python3 -m http.server 8000` → http://localhost:8000
Admin: http://localhost:8000/admin.html — `admin@demo.com / demo123` (superadmin), `scorer@demo.com / score123` (scorer).
Demo me data sirf aapke browser me rehta hai (admin tab me score karo, public tab live update hoga). Sabko dikhane ke liye step 2.

## 2. Shared & live banao (Firebase Spark — free)
1. https://console.firebase.google.com → project (Spark plan, billing mat jodo) → Web app add karo → config copy karo.
2. **Realtime Database** banao. **Authentication → Email/Password** enable karo.
3. `js/config.js` me config paste karo.
4. Realtime Database → **Rules** me `database.rules.json` ka content paste karke Publish karo.
5. Authentication → Users me apna admin user banao, uska **UID** copy karo.
6. Realtime Database → Data me ye node banao (pehla superadmin):
   `admins/<APKA-UID>` = `{ "email": "aapka@email.com", "role": "superadmin" }`
7. Authentication → Settings → **Authorized domains** me apna `username.github.io` add karo.
8. `admin.html` kholo, login karo → **Matches** me match banao → **Control Room** me scoring shuru.
Baaki admins: Admins tab → email/password/role. (Nayi site par pehle demo data nahi hota — Matches se khud banao.)

## 3. GitHub Pages par publish
Public repo → upload (hidden `.github` folder bhi) → Settings → Pages → Deploy from branch → `main` / root.

## 4. Auto international feed (optional)
https://cricketdata.org se free API key → repo Settings → Secrets → Actions → `CRICKETDATA_API_KEY`. Actions me workflow ek baar Run karo. (Fix: purane workflow me `live-score.json` galat `\n` ke saath invalid ban rahi thi.)

## Control room kaise chalayen
1. Matches me match + dono squads (ek line me ek player, batting order me) banao.
2. Control Room → match chuno → **▶ Start match** (openers squad se auto aate hain) → bowler chuno.
3. Har ball par run button; extras/wicket pehle toggle karo. Over khatam par naya bowler chuno. Galti ho to **Undo**.
4. Innings khatam hone par break aata hai → **▶ Start 2nd innings**. Chase/result khud ban jata hai.

## Test
`npm test` (Node 18+) — scoring engine ke unit tests.

## Limits (sach me)
- Firebase Spark free quota ke andar chalega; bahut bade traffic ke liye quota dekhte raho.
- SMS alerts is free static version me nahi hain (server chahiye) — wo pichhle Node.js version me hain.
- YouTube video sirf wahi chalenge jin par embedding allowed ho. Cricket video rights ye site nahi deti.
- Unofficial fan site; kisi board se affiliated nahi.
