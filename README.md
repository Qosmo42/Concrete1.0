# D365 F&O Access Control

A website version of the D365 F&O access control workbook (built from workbook version 11) for AL OJAIMI Industrial Group.
It runs entirely in the browser: no database, no server, no sign-up. A PIN opens it, and you publish it
on GitHub Pages to get a link you can share.

نسخة موقع من ملف التحكم بصلاحيات D365 F&O (الإصدار 11). يعمل بالكامل داخل المتصفح بدون قاعدة بيانات، ويُفتح برمز دخول (PIN)، ويُنشر على GitHub Pages للحصول على رابط قابل للمشاركة.

## What's inside

| Page | What it does |
|---|---|
| Dashboard | Counts, work queue, totals by company, and an employee lookup |
| Requests | The only place to type. The request type decides which fields open. Roles go one per line, unlimited, custom roles allowed. Remove Role lists only the roles the employee holds. The ERP Manager decides, and the decision and done dates fill in by themselves |
| Accounts | Built from completed requests, with the email made as first.last@domain of the company |
| Role Grants | One line per person, role and legal entity, with grant, revoke and review dates |
| Access Reviews | Review cycle by risk (High 90, Normal 180, Low 365 days), keep all or remove some roles, and raise the Remove Role request from the review |
| Reports | 5 A4 reports: User Access Report (with role history and signature lines), Accounts List, Role Holders, Open Requests, Access Reviews Due. Company colours on every row |
| Lists & Settings | Companies and brand colours, departments, licenses, reasons, risk levels, role catalog, role clash rules, people, defaults, PIN change, backups, Excel upload and download |
| Activity | Every save, with the time and the name the person typed |

Every line carries a coloured dot: 🔴 a problem, 🟡 a warning, ⏰ open too long or review overdue, 👉 your next step, 🟢 all fine.

The site starts with made-up sample records so you can try it. Clear them in Lists & Settings before real use.

## Excel: upload and download (same template as workbook version 11)

In **Lists & Settings → Records, backups and Excel**:

- **Upload Excel workbook:** pick a workbook made from the D365 access control template (version 11). The website reads the Requests, Request Roles, Access Reviews and Lists & Settings sheets. Rows marked EXAMPLE are left out. You then choose **Add to my records** (new request numbers) or **Replace my records** (keeps the workbook's request numbers), and whether to take the lists and settings too.
- **Download as Excel:** fills the version 11 workbook with the website's records: requests in the row that matches their number, one role line per role, reviews, lists and settings. Only the typing cells are filled; every formula stays, and Excel recalculates the whole workbook when it opens, so Accounts, Role Grants, the Dashboard and Reports fill in by themselves. The downloaded file isn't encrypted.

- **Download to Excel on each page** (Requests, Accounts, Role Grants, Access Reviews): uses your filters, the employee filter and the search box. You choose the **version 11 workbook** filled with only those records (request numbers kept), or **this table** as a simple sheet of the rows on screen.

The template the website fills is `assets/template/D365_Access_Control_v11.xlsx`. To use a newer workbook version later, replace that file (same sheet and column titles).

## How the security works, plainly

**What it does**

- The site opens only with the PIN. The PIN itself is never stored anywhere: `js/config.js` holds only a check value made from it.
- Records are encrypted with the PIN (AES-256) before they're saved in the browser. Nothing is sent to any server, and GitHub never receives your records.
- The site locks itself after 15 minutes without activity (change `autoLockMinutes` in `js/config.js`), and 🔒 Lock locks it at once.
- After 5 wrong PINs in a row, the browser makes the person wait before the next try.

**Printing:** reports print on A4 with only the logo and the report title. The website asks the browser for no page margins, which stops Chrome and Edge adding the date, page title and web address; the report adds its own 15 mm margins on every page. If a browser still adds them, untick "Headers and footers" in its print window.

**What it doesn't do**

- **Everyone with the PIN can do everything.** There are no separate permissions per person. The name in the activity log is whatever each person typed, so treat it as a note, not proof of identity.
- **The website's code is public** on GitHub (it holds no records). Someone who copies the code can try PINs on their own computer, where the wait after wrong tries doesn't apply. A 4 to 6 digit PIN can be guessed that way. **Use a PIN of 10 or more characters with letters and numbers.**
- **Each browser keeps its own records.** A colleague who opens the link sees no records of yours until you send them a backup file (see "Sharing the records").
- **If a browser's data is cleared, its records are gone.** Download a backup regularly (Lists & Settings → Download backup) and keep it somewhere safe.

## Publish it on GitHub Pages

No coding tools are needed; everything is done on github.com.

1. Sign in to GitHub and create a **new repository**, for example `d365-access`.
   - Choose **Public**. GitHub Pages is free for public repositories; a private repository needs a paid GitHub plan for Pages.
   - The code is safe to be public: it contains sample records only, and no PIN.
2. In the new repository, click **uploading an existing file**, drag in **everything inside this folder** (keep the folders `assets`, `css`, `data`, `js`, `tests`, and the files `index.html`, `.nojekyll`, `robots.txt`, `README.md`, `package.json`), then **Commit changes**.
3. Go to **Settings → Pages**. Under "Build and deployment", pick **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
4. After a minute or two the page shows your link, like `https://YOUR-USERNAME.github.io/d365-access/`.

### Set the PIN for everyone

Until `js/config.js` has a PIN, each browser asks to create its own. To set one PIN for the published site:

1. Open your link and create any PIN when asked (it's only for this browser).
2. Go to **Lists & Settings → Change the PIN**, change it to the PIN you want to share, then open **Make the new PIN the one for everyone** and press **Make the lines for the new PIN**.
3. Press **Copy the lines**.
4. On GitHub, open `js/config.js`, click the ✏️ pencil, replace the two lines `pinSalt: "",` and `pinCheck: "",` with the copied lines, and **Commit changes**.
5. Wait a few minutes and reload the site (GitHub Pages and browsers can keep the old file for up to 10 minutes). It now asks for the shared PIN.

Then share the link and the PIN with the people you choose. Send them by different routes, for example the link by email and the PIN by phone.

### Change the PIN

**On your browser:** Lists & Settings → Change the PIN. Type the current PIN, then the new PIN twice, and press Change PIN. It works straight away, and this browser's records are locked with the new PIN.

**For everyone:** after changing it, open "Make the new PIN the one for everyone" and press **Make the lines for the new PIN**. Paste the two lines into `js/config.js` on GitHub (or send them to Claude to publish). Each browser then asks for its old PIN once and switches to the new one. Anyone who only knows the old PIN can't open the site any more.

## Sharing the records

**Option 1: backup files (recommended)**

1. Lists & Settings → **Download backup**. The file is encrypted and opens only with the PIN it was made with.
2. Send the file to your colleague.
3. They open the site, then Lists & Settings → **Open a backup file**, and choose:
   - **Replace everything**: their browser gets exactly your records.
   - **Merge**: records from both are kept. Where the same request was changed in both, the newer change wins. Two different requests with the same number get the next free number.

**Option 2: a shared records file on the site (only with a long PIN)**

You can put a backup file in the repository so that every browser loads it the first time it opens the site:

1. Download a backup, rename it `records.d365`, and upload it to the `data` folder of the repository.
2. In `js/config.js`, set `sharedDataFile: "data/records.d365",` and commit.
3. Browsers that already have records can press **Get the latest shared records** in Lists & Settings.

The file is encrypted, but on a public repository anyone can download it and try PINs on their own computer. Use this option only with a long PIN (12 or more characters with letters, numbers and symbols), and remember that employee access data then sits on GitHub, outside company systems. Check with your IT team before you use it.

## Start using it

1. Lists & Settings → **Clear the sample records and start**.
2. Replace the example names under **Approvers and team** with real names, and check the role catalog, risk levels and clash rules.
3. Set the defaults: final approver (ERP Manager), F&O administrator, days before a request counts as open too long, and the go-live date.
4. Enter requests. For the go-live load, use reason **Go-live migration**.

## Files

```
index.html        the page (with a strict Content Security Policy: no outside scripts)
css/app.css       look and print layout (A4)
js/config.js      title, PIN check value, auto-lock, shared file   ← the only file you normally edit
js/app.js         PIN screen, menu, page routing, auto-lock
js/store.js       saving, encryption, backups, merge
js/crypto.js      PIN check and AES-256-GCM encryption (Web Crypto, PBKDF2-SHA256, 310,000 rounds)
js/logic.js       the rules: statuses, accounts and grants from completed requests, reviews, checks
js/defaults.js    lists, colours and the sample records
js/ui.js          screen helpers (all text is escaped before it's shown)
js/views/*.js     one file per page
js/xlsx.js        reads and writes .xlsx files in the browser (no outside library)
js/importer.js    Excel upload: workbook template → records
js/exporter.js    Excel download: records → filled workbook template
assets/fonts/     Cairo, the Arabic font (SIL Open Font License, see OFL-Cairo.txt)
assets/template/  the version 11 workbook the Excel download fills
tests/            automated checks (optional)
tools/stamp.mjs   run before publishing code changes, so browsers load the new files
```

## Automated checks (optional, for developers)

With Node.js 20 or later:

```
node tests/logic.test.mjs            # the rules
npm install && node tests/site.test.mjs   # the pages, in a simulated browser
```
