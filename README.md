# ALI School Management System

A production-grade, modern school information and management system built for Ethiopian high schools.

## Architecture Overview

### Technology Stack
- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS 4
- **Database**: PostgreSQL via Supabase
- **Auth**: Supabase Auth with RBAC
- **Security**: Row Level Security (RLS) at database level
- **Icons**: Lucide React
- **Routing**: React Router v6
- **Forms**: React Hook Form + Zod validation

### Project Structure
```
src/
├── App.tsx                    # Main app with routing
├── main.tsx                   # Entry point
├── index.css                  # Global styles + Tailwind
├── vite-env.d.ts             # Vite type declarations
├── components/
│   ├── ui/                    # Reusable UI components
│   │   └── index.tsx          # Button, Card, Badge, Input, Modal, etc.
│   └── layout/
│       └── Layout.tsx         # Main layout with sidebar + header
├── hooks/
│   ├── useAuth.tsx            # Auth context + demo mode
│   └── useTheme.tsx           # Theme/dark mode context
├── lib/
│   ├── supabase.ts            # Supabase client
│   ├── utils.ts               # Utility functions
│   ├── permissions.ts         # Permission system + role mappings
│   └── demo-data.ts           # Demo data for development
├── pages/
│   ├── auth/
│   │   └── LoginPage.tsx      # Login with demo mode support
│   ├── dashboard/
│   │   └── DashboardPage.tsx  # Role-aware dashboards
│   ├── students/
│   │   └── StudentsPage.tsx   # Student management
│   ├── attendance/
│   │   └── AttendancePage.tsx # Attendance recording
│   ├── academics/
│   │   └── AcademicsPage.tsx  # Subjects, departments, assignments
│   ├── finance/
│   │   └── FinancePage.tsx    # Fee management + payments
│   ├── modules/
│   │   └── ModulePages.tsx    # Results, Announcements, Library, etc.
│   └── setup/
│       └── SetupWizard.tsx    # First-run setup wizard
└── types/
    └── index.ts               # TypeScript type definitions

supabase/
└── migrations/
    └── 001_initial_schema.sql # Complete database schema + RLS
```

## Features

### Implemented Modules
1. **Authentication** - Supabase Auth with demo mode fallback
2. **Dashboard** - Role-aware (Admin, Teacher, Student, Parent, Accountant)
3. **Student Management** - List, search, filter, create, profile 360
4. **Admissions** - Application workflow with status tracking
5. **Attendance** - Quick take attendance with bulk operations
6. **Academics** - Subjects, departments, grades, sections, teacher assignments
7. **Assessments** - Create and manage assessments
8. **Results** - Mark entry, review, approval workflow
9. **Finance** - Fee structures, invoices, payments, reports
10. **Library** - Book management and borrowing
11. **Announcements** - School-wide communication
12. **Reports** - Report center with export capabilities
13. **Users & Roles** - User management, role configuration, permissions
14. **Settings** - School profile, academic config, grading schemes, themes
15. **Setup Wizard** - First-run guided setup

### Security Architecture
- **Database-level RLS** - All tables have Row Level Security policies
- **Role-Based Access Control** - 11 system roles with granular permissions
- **Scoped Access** - Teachers can only access their assigned classes
- **Audit Logging** - Immutable audit trail for sensitive operations
- **No client-side security** - All authorization enforced at database level

### Permission System
72 granular permissions organized into modules:
- Dashboard, Students, Admissions, Attendance
- Academics, Assessments, Marks, Results
- Finance, Documents, Discipline, Library
- Communication, Reports, Users, Roles
- Permissions, Audit, Settings

### Role Hierarchy
1. **Super Admin** - Full system access
2. **School Administrator** - School-wide management
3. **Academic Coordinator** - Academic oversight
4. **Department Head** - Department management
5. **Teacher** - Class-level access (scoped)
6. **Registrar** - Student records management
7. **Accountant** - Financial operations
8. **Librarian** - Library management
9. **Student** - Own records only
10. **Parent/Guardian** - Linked children only
11. **Staff** - Basic access

## Database Schema

The complete PostgreSQL schema includes:
- 40+ tables with proper relationships
- Foreign keys with appropriate cascade rules
- Indexes for performance
- RLS policies for security
- Database functions for transactions
- Triggers for auto-updates
- Seed data for initial setup

### Key Tables
- `profiles` - User profiles linked to auth.users
- `students` - Student records with admission numbers
- `enrollments` - Year-by-year enrollment history
- `attendance_sessions` / `attendance_records` - Attendance tracking
- `assessments` / `marks` - Academic evaluation
- `invoices` / `payments` - Financial transactions
- `audit_logs` - Immutable audit trail

## Getting Started

### Prerequisites
- Node.js 18+
- Supabase project (or use demo mode)

### Setup
```bash
# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Add your Supabase credentials to .env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key

# Run database migrations (apply SQL to Supabase)
# Use Supabase Dashboard → SQL Editor → paste supabase/migrations/001_initial_schema.sql

# Start development server
npm run dev

# Build for production
npm run build
```

### Demo Mode
If Supabase credentials are not configured, the app runs in **Demo Mode** with:
- Pre-configured demo users for each role
- Sample student data
- Realistic Ethiopian school context
- Full UI navigation and interaction

Demo accounts:
- `admin@alischool.et` - Super Admin
- `teacher@alischool.et` - Teacher
- `student@alischool.et` - Student
- `parent@alischool.et` - Parent
- `accountant@alischool.et` - Accountant
- `registrar@alischool.et` - Registrar

## Design System

### Colors
- **Primary**: Deep Navy (#364fc7 - #1a2151)
- **Accent**: ALI Red (#c92a2a)
- **Surfaces**: White / Dark (#0f1117)
- **Semantic**: Emerald (success), Amber (warning), Red (danger), Blue (info)

### Typography
- **Font**: Inter (300-800 weights)
- **Scale**: 10px - 2xl with consistent spacing

### Components
- Clean cards with subtle borders
- Rounded corners (lg/xl)
- Soft shadows
- Smooth transitions
- Glass effects where appropriate

## Responsive Design
- **Desktop**: Sidebar + content layout
- **Tablet**: Collapsible sidebar
- **Mobile**: Drawer navigation + card-based layouts

## Keyboard Shortcuts
- `Ctrl/Cmd + K` - Command palette (quick search & actions)

## Internationalization Ready
Architecture supports future addition of:
- English (default)
- Amharic
- Afaan Oromo

## Performance Considerations
- Pagination on all data tables
- Server-side filtering (when connected to Supabase)
- Indexed database fields
- Lazy loading for routes
- Efficient React rendering

## Security Notes
- NEVER store service-role keys in frontend
- RLS is the security boundary (not frontend checks)
- All mutations go through database functions where appropriate
- Audit logs are immutable (no UPDATE/DELETE policies)
- Student documents stored in private Supabase Storage buckets

## License
Proprietary - ALI School Management System
