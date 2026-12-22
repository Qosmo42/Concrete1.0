# AI Resume Analyser & Job Match

**Live demo:** https://ai-resume-analyser-frmg.onrender.com (free tier — first load may take ~30 seconds to wake up)

A web app that compares your resume against a job description and tells you
how well you match: a **match score**, the skills you already have, the
skills you are missing, your extra skills, and concrete suggestions to
improve your resume for that role.

Built by **Mayur Meshram** — I built the tool I needed during my own job
search.

> **Honest note on the "AI":** no external AI API is used. Matching is done
> with skill-extraction logic written in Python: a curated skills
> dictionary with aliases (e.g. `js` → JavaScript, `postgres` → PostgreSQL)
> is scanned against the resume and job-description text using
> word-boundary regular expressions, and the score is
> `matched job skills ÷ total job skills × 100`.

## Features

- User registration, login and logout (Django authentication)
- Dashboard listing all your past analyses with scores
- Upload a **PDF resume** (text extracted with `pypdf`) or paste resume text
- Paste any job description
- Skill extraction across languages, web, frameworks, databases, data
  tools and developer tools (50+ skills with aliases)
- Match score %, matched / missing / extra skills shown as chips
- Concrete improvement suggestions grouped by skill category
- Analyses are stored per user — you only ever see your own
- Clean, responsive UI (HTML/CSS/JavaScript, no front-end framework)

## Tech stack

| Layer    | Technology                          |
|----------|-------------------------------------|
| Back-end | Python 3, Django 5                  |
| Database | SQLite (default) — MySQL-ready      |
| PDF      | pypdf                               |
| Front-end| HTML, CSS, vanilla JavaScript       |

### Using MySQL instead of SQLite

Install the driver (`pip install mysqlclient`), create a database, and
replace the `DATABASES` block in `config/settings.py` with the MySQL
configuration shown in the comment there. No other code changes are needed —
that is the point of Django's ORM.

## How to run

```bash
# 1. Clone / unzip the project, then enter it
cd ai-resume-analyser

# 2. Create and activate a virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Create the database tables
python manage.py migrate

# 5. Start the server
python manage.py runserver
```

Open <http://127.0.0.1:8000/> in your browser.

## Demo account

There is no pre-created account (passwords should never be committed to a
repo). To try the app:

1. Click **Register** and create an account, e.g. username `demo`.
2. You are logged in automatically.
3. Click **New analysis**, upload a PDF resume (or paste resume text),
   paste a job description, and submit.

For the Django admin panel (`/admin/`), create a superuser:

```bash
python manage.py createsuperuser
```

## Run the tests

```bash
python manage.py test
```

Tests cover skill extraction (aliases, word boundaries such as Java vs
JavaScript, symbol skills like C++), scoring, suggestions, registration,
the full analysis flow, and per-user data isolation.

## Screenshots

<!-- TODO: add screenshots after running the app, e.g.
![Dashboard](screenshots/dashboard.png)
![Analysis result](screenshots/result.png)
-->

_Coming soon: dashboard, analysis form, and result page._

## Project structure

```
ai-resume-analyser/
├── manage.py
├── requirements.txt
├── config/              # project settings, root URLs, WSGI/ASGI
└── analyser/            # the app
    ├── skills.py        # skills dictionary + extraction + scoring logic
    ├── models.py        # Analysis model (per-user, JSON skill lists)
    ├── forms.py         # registration + analysis forms (PDF validation)
    ├── views.py         # dashboard, analyse, detail, delete, register
    ├── urls.py
    ├── tests.py
    ├── templates/       # base, dashboard, analyse, detail, login, register
    └── static/          # style.css, app.js
```

## How the matching works (interview explanation)

1. **Skills dictionary** — `analyser/skills.py` maps each canonical skill
   to a category and its aliases, so "JS", "JavaScript" and "ECMAScript"
   all count as JavaScript.
2. **Extraction** — the text is lower-cased and scanned with regular
   expressions using lookarounds instead of `\b`, because `\b` breaks next
   to symbols in skills like `C++`, `C#` and `.NET`. This also stops
   "Java" matching inside "JavaScript".
3. **Scoring** — set operations: matched = resume ∩ job skills,
   missing = job − resume, extra = resume − job.
   Score = matched ÷ total job skills × 100.
4. **Suggestions** — missing skills are grouped by category (Languages,
   Web, Databases…) with advice, plus general tips based on the score
   band, resume length, and missing GitHub/LinkedIn links.
5. **PDF handling** — `pypdf` extracts the text layer; if a PDF has no
   extractable text (scanned image), the user is asked to paste the text
   instead of failing silently.
6. **Security basics** — Django auth, CSRF protection on every form,
   login-required views, and every query filtered by `request.user` so
   users cannot view each other's analyses (covered by a test).

### Limitations & future improvements

- Dictionary-based extraction only recognises known skills; a future
  version could use NLP (spaCy) or an LLM API for open-ended extraction.
- Skills are weighted equally; weighting by how often the job mentions a
  skill would improve the score.
- Planned: resume-vs-multiple-jobs comparison, score history charts,
  and deployment (Render/Railway) with PostgreSQL or MySQL.

## Licence

MIT — free to use and modify.
