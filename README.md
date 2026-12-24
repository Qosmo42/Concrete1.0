# Nexgile–EduSage Admission & Enrollment Portal

A full-stack college admission and enrollment management system built with **React (Vite)**, **Node.js / Express**, **SQLite (`sqlite3`)**, **JWT + bcryptjs**, and **Browser Local Storage**.

## Architecture & Folder Structure

- `server.ts` — Express server mounting REST APIs and Vite middleware on port `3000`.
- `backend/`
  - `config/env.ts` — Environment configuration and directory setup.
  - `database/schema.sql` — Normalized SQLite schema (24 tables covering all 22 required tables plus `prospective_leads` and `message_templates`).
  - `database/db.ts` — Promise-wrapped `sqlite3` helper with foreign key enforcement.
  - `database/seed.ts` — Idempotent seed data for roles, users, programs, applications, checklists, documents, reviews, decisions, enrollments, scholarships, aid, payments, campaigns, leads, events, messages, notifications, appointments, and chatbot history.
  - `middleware/auth.ts` — JWT verification and role-based access control.
  - `middleware/upload.ts` — Multer document upload handling with MIME/size validation.
  - `routes/` — REST API routers (`authRoutes`, `programRoutes`, `applicationRoutes`, `reviewRoutes`, `financialRoutes`, `engagementRoutes`, `analyticsRoutes`).
  - `uploads/` — Stored document uploads.
- `src/`
  - `components/ui/` — Shared UI components (`StatusBadge`, `SafeImage`, `Toast`).
  - `context/AuthContext.tsx` — JWT session restore, login/register/logout, theme, preferences.
  - `layouts/DashboardLayout.tsx` — Role-scoped sidebar, live notification bell, theme switch, profile dropdown.
  - `pages/` — Landing, Login, Register, 5 Role Dashboards, Programs, Applicant Profile, Application Form, Application Tracking, Documents, Reviewer Workspace, Admission Decisions, Enrollments, Scholarships & Aid, Events, Recruitment CRM, Communications, FAQ Assistant, Analytics & Reports, Account Settings.
  - `services/api.ts` — Axios client with `Authorization: Bearer` header injection.
  - `utils/storage.ts` — Browser Local Storage helpers (token, user role, theme, table preferences, incomplete application drafts, recently viewed applications — never passwords or confidential documents).

## Seeded Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@nexgile-edusage.edu` | `Admin@123` |
| Admission Officer | `officer@nexgile-edusage.edu` | `Officer@123` |
| Reviewer / Faculty | `reviewer@nexgile-edusage.edu` | `Reviewer@123` |
| Student / Applicant | `priya.sharma@student.edu` | `Student@123` |
| Financial Aid Officer | `finaid@nexgile-edusage.edu` | `FinAid@123` |

## Commands

```bash
npm install
npm run dev       # Runs Express + SQLite + Vite on http://localhost:3000
npm run lint      # TypeScript check
npm run build     # Production Vite build
```

## Main API Groups

- `/api/auth` — Register, login, profile, password, roles, user management.
- `/api/programs` — Academic program CRUD.
- `/api/applications` — Applicant profile, application CRUD, checklists, fee waivers, document upload/download/verification.
- `/api/reviews` — Reviewers, assignments, rubric evaluations, admission decisions, appeals, enrollments.
- `/api/financial` — Scholarships CRUD, financial aid eligibility/awards, payments & receipts.
- `/api/engagement` — Campaigns, leads, events & check-in codes, templates, messages, notifications, appointments, DB-backed FAQ chatbot.
- `/api/analytics` — KPI overview, monthly trends, program enrollment, demographics, forecasting, and CSV export.
