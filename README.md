# DevTrack – Developer Task & Project Management System

DevTrack is a full-stack **MERN** web application built for managing software development projects, organizing tasks, monitoring deadlines, and visualizing progress through a centralized developer dashboard.

> Prepared as a Software Developer Intern technical assessment project for **Frigga Cloud Labs**.

---

## 1. Problem Statement

Developers often juggle multiple repositories, features, and deadlines across scattered notes and checklists. Without a centralized workspace, it becomes difficult to spot overdue tasks, track completion progress, or prioritize critical engineering work.

## 2. Project Objectives

- Provide secure, user-isolated authentication using **JWT** and **bcrypt**.
- Enable full **CRUD** workflows for projects and tasks persisted in **MongoDB**.
- Offer real-time **search, multi-criteria filtering, and due-date sorting** backed by database queries.
- Surface actionable insights via **dashboard KPI cards and Recharts visualizations**.
- Maintain clean separation of concerns between frontend (`client/`) and backend (`server/`).

## 3. Features

- **Authentication**: Register, Login, Logout, bcrypt password hashing, JWT protection, private API & frontend route guards, friendly validation and error messages.
- **Dashboard**: Total projects, total/completed/in-progress/pending/overdue tasks, completion percentage progress bar, Tasks by Status donut chart, Tasks by Priority bar chart, recent projects, and upcoming deadlines.
- **Project Management**: Create, view, edit, delete (with cascade task removal), status (`Planning`, `Active`, `Completed`, `On Hold`), priority (`Low`, `Medium`, `High`), start date & deadline validation, and status/search filtering.
- **Task Management**: Create, view, edit, delete, assign to projects, inline status updates (`To Do`, `In Progress`, `Completed`), priority (`Low`, `Medium`, `High`, `Critical`), overdue detection, search by title, filter by status/priority/project, and sort by due date.
- **User Profile**: View account details, update name/role/bio, and change password securely (requires current password verification).
- **UX & Feedback**: Toast notifications, inline form validation, confirmation modals before destructive actions, loading spinners, empty states, and responsive sidebar layout for desktop, tablet, and mobile.

## 4. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 6, React Router DOM 6, Axios, Tailwind CSS 3, Recharts, Lucide React, React Hot Toast |
| **Backend** | Node.js, Express.js 4, Mongoose 8, JWT (`jsonwebtoken`), `bcryptjs`, `express-validator`, `cors`, `dotenv` |
| **Database** | MongoDB (local instance or MongoDB Atlas) |
| **Testing** | Jest, Supertest, `mongodb-memory-server` (backend); Vitest, React Testing Library (frontend) |
| **Development** | Git, GitHub, npm, Code0 VS Code Extension (`frigga.code0`) |

## 5. Application Architecture

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full architecture diagram, layer responsibilities, relationships, and security controls.

## 6. Folder Structure

```text
Software Developer Intern/
├── client/
│   ├── src/
│   │   ├── components/       # Badges, StatCard, ConfirmModal, EmptyState, LoadingSpinner, ProtectedRoute
│   │   ├── context/          # AuthContext (JWT session & user state)
│   │   ├── layouts/          # DashboardLayout (responsive sidebar + top bar)
│   │   ├── pages/            # 10 pages (Login, Register, Dashboard, Projects, Tasks, Profile, etc.)
│   │   ├── services/         # Axios API client with JWT interceptor
│   │   ├── test/             # Vitest + React Testing Library tests
│   │   ├── utils/            # Date, status, priority, and error helpers
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   └── vite.config.js
├── server/
│   ├── config/               # MongoDB connection (db.js)
│   ├── controllers/          # auth, project, task, dashboard, user controllers
│   ├── middleware/           # authMiddleware, validateMiddleware, errorMiddleware
│   ├── models/               # User, Project, Task Mongoose schemas
│   ├── routes/               # Express route modules
│   ├── tests/                # Jest + Supertest integration tests
│   ├── utils/                # AppError, asyncHandler, generateToken
│   ├── validators/           # express-validator request schemas
│   ├── .env.example
│   ├── app.js                # Express app setup (exported for tests)
│   ├── package.json
│   └── server.js             # Entry point
├── docs/
│   ├── ARCHITECTURE.md
│   ├── CODE0_USAGE.md
│   ├── SCREENSHOTS.md
│   └── TESTING.md
├── screenshots/
├── .gitignore
├── package.json
└── README.md
```

## 7. Database Schema (MongoDB / Mongoose)

### `User`
- `name` (String, required)
- `email` (String, required, unique, lowercase)
- `password` (String, required, hashed with bcrypt, `select: false`)
- `roleTitle` (String, default: `"Software Developer"`)
- `bio` (String, default: `""`)
- `createdAt`, `updatedAt` (timestamps)

### `Project`
- `name` (String, required)
- `description` (String)
- `startDate` (Date, required)
- `deadline` (Date, required)
- `status` (Enum: `Planning`, `Active`, `Completed`, `On Hold`)
- `priority` (Enum: `Low`, `Medium`, `High`)
- `userId` (ObjectId ref → `User`, indexed)
- `createdAt`, `updatedAt` (timestamps)

### `Task`
- `title` (String, required)
- `description` (String)
- `status` (Enum: `To Do`, `In Progress`, `Completed`)
- `priority` (Enum: `Low`, `Medium`, `High`, `Critical`)
- `dueDate` (Date, required)
- `projectId` (ObjectId ref → `Project`, indexed)
- `userId` (ObjectId ref → `User`, indexed)
- `createdAt`, `updatedAt` (timestamps)

## 8. API Documentation

Base URL: `http://localhost:5000/api`  
Protected routes require header: `Authorization: Bearer <token>`

### Authentication
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new user |
| `POST` | `/api/auth/login` | Public | Authenticate user & receive JWT |
| `GET` | `/api/auth/me` | Private | Get logged-in user |

### Projects
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/projects` | Private | List projects (supports `status`, `priority`, `search`, `sort`, `page`, `limit`) |
| `POST` | `/api/projects` | Private | Create a project |
| `GET` | `/api/projects/:id` | Private | Get project details and its tasks |
| `PUT` | `/api/projects/:id` | Private | Update project |
| `DELETE` | `/api/projects/:id` | Private | Delete project and cascade delete its tasks |

### Tasks
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/tasks` | Private | List tasks (supports `search`, `status`, `priority`, `projectId`, `sort`, `page`, `limit`) |
| `POST` | `/api/tasks` | Private | Create a task under a user-owned project |
| `GET` | `/api/tasks/:id` | Private | Get a single task |
| `PUT` | `/api/tasks/:id` | Private | Update task fields or status |
| `DELETE` | `/api/tasks/:id` | Private | Delete a task |

### Dashboard & Profile
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard/stats` | Private | Aggregated stats, chart data, recent projects, upcoming deadlines |
| `GET` | `/api/users/profile` | Private | Get current user's profile |
| `PUT` | `/api/users/profile` | Private | Update name, role title, bio |
| `PUT` | `/api/users/change-password` | Private | Verify current password and set new password |
| `GET` | `/api/health` | Public | Health check endpoint |

## 9. Installation & Setup (Windows CMD)

### Prerequisites
- Node.js (v18+ recommended)
- npm
- MongoDB (local installation or free MongoDB Atlas cluster)

### 1. Install Dependencies
```cmd
cd "C:\Software Developer Intern"
npm install --prefix server
npm install --prefix client
```

### 2. Configure Environment Variables

Copy the example files:
```cmd
copy server\.env.example server\.env
copy client\.env.example client\.env
```

Edit `server\.env`:
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/devtrack
JWT_SECRET=replace_with_a_strong_random_secret_key
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
NODE_ENV=development
```

Edit `client\.env`:
```env
VITE_API_URL=http://localhost:5000/api
```

### 3. Connecting MongoDB

- **Option A — Local MongoDB**: Install MongoDB Community Server, start the `MongoDB` service, and use:
  ```env
  MONGO_URI=mongodb://127.0.0.1:27017/devtrack
  ```
- **Option B — MongoDB Atlas**: Create a free M0 cluster on https://www.mongodb.com/atlas, create a database user, allow your IP address, copy the connection string, and paste it into `MONGO_URI` in `server\.env`.

### 4. Run Backend & Frontend

Terminal 1 (Backend):
```cmd
cd "C:\Software Developer Intern\server"
npm run dev
```

Terminal 2 (Frontend):
```cmd
cd "C:\Software Developer Intern\client"
npm run dev
```

Open `http://localhost:5173` in your browser.

## 10. Testing & Build Commands (Windows CMD)

```cmd
:: Backend integration tests (Jest + Supertest + mongodb-memory-server)
npm test --prefix server

:: Frontend unit/component tests (Vitest + React Testing Library)
npm test --prefix client

:: Frontend production build
npm run build --prefix client
```

Detailed test cases and results are recorded in [`docs/TESTING.md`](docs/TESTING.md).

## 11. Screenshots

### Login Page
![Login Page](screenshots/login.png)

### Dashboard
![Dashboard](screenshots/dashboard.png)

### Projects Page
![Projects Page](screenshots/projects.png)

### Project Details
![Project Details](screenshots/project-details.png)

### Tasks Page
![Tasks Page](screenshots/tasks.png)

### Profile Page
![Profile Page](screenshots/profile.png)
## 12. Code0 AI Development Experience

Code0 was used through the official **Code0 VS Code Extension** (`frigga.code0`) with GitHub Copilot Fusion.

Four development activities were completed:

1. Repository architecture analysis.
2. Authentication and security review.
3. REST API and error handling review.
4. Backend and frontend testing coverage review.

All four activities were performed in review-only mode. No source code files were modified during these activities.

Detailed prompts, findings, and outcomes are documented in [docs/CODE0_USAGE.md](docs/CODE0_USAGE.md).

## 13. Limitations

- Task collaboration/team sharing is single-user per workspace (each user manages their own projects and tasks).
- No email verification or password reset email flow (SMTP credentials not required for assessment scope).
- Real-time WebSocket updates are not included; data refreshes on navigation and mutation.

## 14. Future Enhancements

- Kanban drag-and-drop board view for tasks.
- Team workspaces with role-based access control (RBAC).
- Subtasks, comments, and file attachments.
- Email reminders for upcoming and overdue deadlines.
- Dark mode toggle and CSV export for reports.
