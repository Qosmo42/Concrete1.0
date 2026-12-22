# EduSphere ERP — Multi-Institute College ERP System

A modern, multi-tenant College ERP Management System built with **Django 5**, **Bootstrap 5**, **Chart.js**, **Lucide Icons**, and **PostgreSQL** (with zero-config **SQLite** fallback for local development).

---

## Implemented Features (Phase 1 & Phase 2 Complete + Multi-Role Architecture)

### Phase 1: Foundation
- Custom Django `User` model (`AUTH_USER_MODEL = "accounts.User"`) with **6 primary roles**:
  1. Platform Owner
  2. Institute Super Admin (Director General)
  3. Principal
  4. HOD
  5. Teacher / Faculty
  6. Student
- Modular multi-tenant Django architecture (`accounts`, `institutes`, `departments`, `academics`, `faculty`, `students`, `attendance`, `examinations`, `assignments`, `timetable`, `notices`, `notifications`, `audit_logs`, `reports`, `dashboards`).
- Premium SaaS public landing page, About, Contact, Privacy Policy, and Terms of Service.
- Two-column Institute Registration form with supporting document validation (`.pdf`, `.jpg`, `.jpeg`, `.png`, max 5 MB) and Registration Success page.
- Split-screen Login page with username/email auth, show/hide password, remember me, password reset flow, and database-backed **login rate limiting**.

### Phase 2: Platform Owner Dashboard
- Live database-backed KPI cards (Total Institutes, Pending Requests, Active Institutes, Suspended Institutes, Students, Faculty).
- Interactive Chart.js Institute Registration Growth Line Chart & Institute Status Donut Chart.
- Full Institute Requests workflow (Search, Filter tabs, Sort, Pagination, Secure Document Download, Approve/Reject confirmation modals, CSV Export).
- All / Active / Suspended Institutes management with instant **Suspend** & **Reactivate** actions (suspended institutes immediately lose active sessions via `InstituteAccessMiddleware`).
- Subscription Management, Platform Reports & CSV export, Immutable Audit Logs viewer & CSV export, Notification Center, Platform Settings, and Profile & Password Management.

### Multi-Tenant Role Dashboards
- Working, tenant-isolated dashboards for Director General (plus real CRUD for Users, Departments, Courses, Academic Sessions, Institute Profile, and Notices), Principal, HOD, Teacher/Faculty, and Student.

---

## Windows CMD Installation & Execution

```cmd
cd "C:\Users\ABHISHEK MOURYA\.gemini\antigravity\scratch\college_erp"

:: 1. (Optional) Create & activate virtual environment
python -m venv venv
venv\Scripts\activate

:: 2. Install dependencies
pip install -r requirements.txt

:: 3. Configure environment variables
copy .env.example .env

:: 4. Generate and apply database migrations
python manage.py makemigrations
python manage.py migrate

:: 5. Create the Platform Owner securely (interactive password prompt)
python manage.py create_platform_owner

:: 6. Run automated tests
python manage.py test

:: 7. Start the development server
python manage.py runserver
```

Then visit: **http://127.0.0.1:8000/**

---

## Switching to PostgreSQL (Production)

1. Install PostgreSQL driver:
   ```cmd
   pip install psycopg[binary]
   ```
2. Set `DATABASE_URL` in `.env`:
   ```env
   DATABASE_URL=postgresql://erp_user:your_strong_password@localhost:5432/college_erp_db
   DJANGO_DEBUG=False
   DJANGO_SECRET_KEY=your-generated-50-char-random-secret-key
   DJANGO_ALLOWED_HOSTS=yourdomain.com,www.yourdomain.com
   ```
3. Run `python manage.py migrate` and `python manage.py collectstatic`.

---

## Running `create_platform_owner` Non-Interactively

```cmd
set PLATFORM_OWNER_USERNAME=owner
set PLATFORM_OWNER_EMAIL=owner@yourdomain.edu
set PLATFORM_OWNER_PASSWORD=YourStrongPasswordHere!
python manage.py create_platform_owner --no-input
```
