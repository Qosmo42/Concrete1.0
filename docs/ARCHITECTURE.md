# DevTrack – System Architecture

DevTrack follows a clean, decoupled **MERN (MongoDB, Express.js, React.js, Node.js)** three-tier architecture designed for maintainability, security, and scalability.

## High-Level Architecture

```text
+-----------------------------------+
|         React + Vite SPA          |
|  (Tailwind, Recharts, Router DOM) |
|      client/src/pages & ui        |
+-----------------+-----------------+
                  |  HTTPS / REST (JSON + Bearer JWT)
                  v
+-----------------------------------+
|      Express.js + Node.js API     |
|  Routes -> Validators -> Auth ->  |
|  Controllers -> Error Middleware  |
+-----------------+-----------------+
                  |  Mongoose ODM (ObjectId refs & indexes)
                  v
+-----------------------------------+
|             MongoDB               |
|    users | projects | tasks       |
+-----------------------------------+
```

## Backend Layer Responsibilities (`server/`)

| Folder | Responsibility |
| --- | --- |
| `config/db.js` | Connects to MongoDB via `MONGO_URI` using Mongoose. |
| `models/` | Mongoose schemas (`User`, `Project`, `Task`) with validation, password hashing hooks, indexes, and `toJSON` sanitization. |
| `validators/` | `express-validator` schemas for request body validation. |
| `middleware/` | JWT verification (`authMiddleware.js`), validation error formatting (`validateMiddleware.js`), and centralized error handling (`errorMiddleware.js`). |
| `controllers/` | Route handlers for authentication, projects, tasks, dashboard analytics, and user profile management. |
| `routes/` | Express routers mounting endpoints and wiring middleware. |
| `utils/` | Shared helpers: `AppError`, `asyncHandler`, and `generateToken`. |
| `app.js` | Configures CORS, JSON parsing, routes, and error handlers (exported for Supertest). |
| `server.js` | Loads `.env`, connects MongoDB, and starts the HTTP listener. |

## Frontend Layer Responsibilities (`client/`)

| Folder | Responsibility |
| --- | --- |
| `context/AuthContext.jsx` | Global auth state, JWT persistence, login/register/logout actions, and session hydration via `GET /api/auth/me`. |
| `services/api.js` | Configured Axios instance that attaches `Authorization: Bearer <token>` and handles `401` expiry redirects. |
| `layouts/DashboardLayout.jsx` | Responsive navigation shell with dark navy sidebar, mobile drawer, top action bar, and user footer. |
| `components/` | Reusable UI primitives (`StatCard`, `StatusBadge`, `PriorityBadge`, `ConfirmModal`, `EmptyState`, `LoadingSpinner`, `ProtectedRoute`). |
| `pages/` | 10 application views: Login, Register, Dashboard, Projects, Create Project, Project Details, Tasks, Create Task, Profile, Not Found. |
| `utils/helpers.js` | Shared constants, date formatting, overdue detection, badge styles, and error extraction. |

## Data Model Relationships

- **User (1) → Project (N)** via `Project.userId` (indexed `ObjectId` ref to `User`).
- **User (1) → Task (N)** via `Task.userId` (indexed `ObjectId` ref to `User`).
- **Project (1) → Task (N)** via `Task.projectId` (indexed `ObjectId` ref to `Project`).
- Deleting a project cascades deletion to its associated tasks using `Task.deleteMany({ projectId, userId })`.

## Security Controls

- **Password Hashing**: `bcryptjs` with 10 salt rounds in a Mongoose `pre('save')` hook; `password` has `select: false` so it is never returned by default queries.
- **Stateless Auth**: Signed JWT tokens verified on every private endpoint via `protect` middleware.
- **Ownership Enforcement**: Every project and task query includes `userId: req.user._id`, preventing horizontal privilege escalation (IDOR).
- **Input Validation**: Both client-side UX validation and authoritative server-side validation via `express-validator` and Mongoose schema rules.
- **Error Handling**: Centralized middleware maps Mongoose `CastError`, `ValidationError`, and duplicate key (`11000`) errors to clean JSON responses without leaking stack traces in production.
