# WaruWenJo CRM - Project Context & Architecture Guide

> **Primary Audience**: AI Coding Assistants, Software Engineers, and DevOps Engineers.  
> **Purpose**: Provides a comprehensive, single-source-of-truth reference for the architecture, business logic, codebase structure, database models, routing, and workflows of the WaruWenJo CRM platform.

---

## 1. Executive Summary & Business Domain

**WaruWenJo CRM** is an enterprise medical tourism management and patient relationship system. It enables medical tourism facilitators, hospital administrators, doctors, case managers, and support agents to manage international patients through their entire healthcare journey—from initial inquiry and doctor consultation to travel logistics, surgical consent, billing, post-operative care, and repatriation.

### Core Objectives:
1. **Patient Lead Management**: Ingestion, triage, assignment, and tracking of patient inquiries across global channels.
2. **Clinical Bridge**: Collaboration between international patient coordinators, domestic referring doctors, and overseas specialist surgeons.
3. **Quotation & Treatment Planning**: Generating itemized medical quotations, visa invitations, and PDF treatment estimates.
4. **End-to-End Logistics**: Coordinating flight bookings, local transportation, hotel stays, visa issuance, and arrival schedules.
5. **Hospital & Doctor Network**: Centralized directory of partner healthcare facilities and credentialed medical specialists.
6. **Multi-Channel Communications**: Integrated email notifications (via SMTP/Nodemailer) and WhatsApp messaging.

---

## 2. Technology Stack & Tooling

| Layer | Technologies | Notes |
|---|---|---|
| **Frontend Framework** | React 19 (`react`, `react-dom` v19.2.3) | Single Page Application (SPA) |
| **Language** | TypeScript (~5.8.2) | Strict type definitions (`types.ts`) |
| **Build & Dev Server** | Vite 6 (`vite` v6.2.0) | Fast HMR, Rollup bundler |
| **Styling & UI** | Tailwind CSS, Radix UI primitives, Lucide Icons | Accessible headless components + responsive utility styling |
| **Backend / BaaS** | Supabase (PostgreSQL, Auth, Storage) | Client SDK `@supabase/supabase-js` v2.43.0 |
| **AI Integration** | Google Gemini (`@google/genai`), OpenRouter | Clinical summaries, lead scoring, and automated triage |
| **Document Generation** | jsPDF, pdfjs-dist | In-browser PDF generation for quotations & travel guides |
| **Unit Testing** | Vitest 5, `@testing-library/react`, `jsdom` | Fast in-memory unit testing for utils, schemas, and enums |
| **E2E Testing** | Playwright (`@playwright/test` v1.60.0) | Cross-browser integration testing for user flows |
| **CI/CD** | GitHub Actions | Automated lint/test, production build, and FTP deployment to cPanel |

---

## 3. Directory & File Organization

```
healthhub-crm/
├── .github/
│   └── workflows/
│       └── deploy.yml              # CI/CD: Unit testing + FTP deployment to cPanel
├── components/                     # Feature components & pages
│   ├── admin/                      # Role & permission administration views
│   ├── quotations/                 # Quotation builder, PDF preview, currency exchange
│   │   ├── Quotations.tsx          # Main quotation module
│   │   ├── QuotationBuilder.tsx    # Step-by-step cost estimator
│   │   └── InvoicePreview.tsx      # Printable & exportable invoice template
│   ├── ui/                         # Reusable Radix UI wrapper components (dialogs, tabs, etc.)
│   ├── AdminDashboard.tsx          # High-level operational metrics & KPIs
│   ├── AdminLogin.tsx              # Secure administrator authentication screen
│   ├── AgreementModule.tsx         # Legal contracts with hospitals & partners
│   ├── AIInsights.tsx              # AI-driven conversion predictions & patient analytics
│   ├── ClinicalBridge.tsx          # Multi-disciplinary doctor consultation & case notes
│   ├── CommunicationHub.tsx        # In-app email dispatch and messaging log
│   ├── ConsentManagement.tsx       # Digital signatures & medical liability waivers
│   ├── Dashboard.tsx               # Primary overview dashboard with widgets
│   ├── DigitalVault.tsx            # Patient medical records, scans, and passports storage
│   ├── DisputeManagement.tsx       # Conflict resolution & refund requests
│   ├── Doctors.tsx                 # Medical specialist directory, bios, and ratings
│   ├── Expenses.tsx                # Operational expenses tracking
│   ├── FieldRoutes.tsx             # Transportation dispatch & route planning
│   ├── FinanceModule.tsx           # Hospital billing, patient deposits, and revenue ledger
│   ├── Hospitals.tsx               # Partner clinic & hospital management
│   ├── InternationalTravel.tsx     # Flight itineraries and embassy visa coordination
│   ├── Inventory.tsx               # Medical kit and supply stock tracking
│   ├── LeadAutomation.tsx          # Automated lead scoring & SLA triggers
│   ├── Leads.tsx                   # B2B partnership and medical leads
│   ├── LogisticsHub.tsx            # Airport pickups and patient arrival status
│   ├── PatientLeads.tsx            # Core Kanban & tabular patient inquiry pipeline
│   ├── PatientPipeline.tsx         # Comprehensive patient care progression stages
│   ├── Pipeline.tsx                # High-level stage overview
│   ├── Reports.tsx                 # Analytical charts and reporting exports
│   ├── Settings.tsx                # System configurations and profile settings
│   ├── Sidebar.tsx                 # Responsive navigation bar with module links
│   ├── Tasks.tsx                   # Daily CRM tasks, assignments, and due dates
│   ├── TravelManagement.tsx        # Hotel reservations and flight booking tickets
│   └── WhatsAppIntegration.tsx     # WhatsApp Business API chat interface
├── integrations/
│   └── supabase/
│       └── client.ts               # Supabase client singleton, typing, and table interfaces
├── lib/
│   ├── sonner.ts                   # Toast notification utility
│   ├── utils.ts                    # Utility helpers (e.g., `cn()` for Tailwind class merges)
│   └── validations.ts              # Lightweight form validation schemas (login, register, appointment)
├── services/
│   ├── automationService.ts        # Automated lead assignment and SLA notifications
│   ├── geminiService.ts            # LLM prompts for medical summaries & triage
│   └── supabase.ts                 # Database helper queries and mutations
├── supabase/
│   └── migrations/                 # PostgreSQL schema migrations
├── tests/
│   ├── e2e/                        # Playwright End-to-End browser test specifications
│   │   ├── auth.login.spec.ts      # Authentication tests
│   │   ├── dashboard.spec.ts       # Dashboard metric verification
│   │   ├── navigation.spec.ts      # Navigation link tests
│   │   └── patient.*.spec.ts       # Patient intake, triage, edit, search, and discharge specs
│   ├── helpers/
│   │   └── auth.ts                 # E2E test login automation helper
│   └── unit/                       # Vitest unit test suites
│       ├── constants.test.ts       # Mock data and constants validation
│       ├── setup.ts                # Jest-DOM matchers initialization
│       ├── types.test.ts           # Enums & data model verification
│       ├── utils.test.ts           # Utility function tests (cn)
│       └── validations.test.ts     # Form validation schemas tests
├── App.tsx                         # Root component, hash routing, and authentication listener
├── constants.tsx                   # Navigation items, mock hospitals, and static options
├── types.ts                        # Master TypeScript interfaces and enums
├── vite.config.ts                  # Vite build config + local dev email API middleware
├── vitest.config.ts                # Vitest unit test runner configuration
└── playwright.config.ts            # Playwright E2E runner configuration
```

---

## 4. Routing & Navigation

The application uses **Hash-based Routing (`window.location.hash`)** to allow seamless deployment on static servers and cPanel without requiring Apache/Nginx URL rewrite configurations.

### Route Map:
| Route Hash | Component | Description |
|---|---|---|
| `#/` | `Dashboard.tsx` | Main executive overview & analytics widgets |
| `#/login` | `AdminLogin.tsx` | Authentication screen (email & password) |
| `#/hospitals` | `Hospitals.tsx` | Partner hospital catalog & accreditations |
| `#/doctors` | `Doctors.tsx` | Doctor profiles, specializations, consultation fees |
| `#/patient-leads` | `PatientLeads.tsx` | Core patient inquiry pipeline (Kanban + Table) |
| `#/automation` | `LeadAutomation.tsx` | Smart inbound triage & auto-assignment rules |
| `#/bridge` | `ClinicalBridge.tsx` | Inter-hospital medical case sharing & opinions |
| `#/consent` | `ConsentManagement.tsx`| Patient surgical waivers & consent forms |
| `#/travel-mgmt` | `TravelManagement.tsx` | Flights, accommodation, and transport bookings |
| `#/agreements` | `AgreementModule.tsx` | B2B contracts & facility partnership terms |
| `#/quotations` | `Quotations.tsx` | Multi-currency quotation generator & PDF exports |
| `#/finance` | `FinanceModule.tsx` | Revenue ledger, hospital payables, deposits |
| `#/disputes` | `DisputeManagement.tsx`| Escalations, refund disputes, and resolution logs |
| `#/communications` | `CommunicationHub.tsx` | Transactional email hub & template sender |
| `#/whatsapp` | `WhatsAppIntegration.tsx`| Real-time WhatsApp conversational inbox |
| `#/vault` | `DigitalVault.tsx` | Encrypted medical documents & passports |
| `#/logistics` | `LogisticsHub.tsx` | Airport greeting & chauffeur assignments |
| `#/leads` | `Leads.tsx` | B2B partner leads pipeline |
| `#/pipeline` | `Pipeline.tsx` | Sales progression stage board |
| `#/patients` | `PatientPipeline.tsx` | 6-stage patient care journey tracker |
| `#/orders` | `Expenses.tsx` / `Inventory.tsx` | Medical kits and sample deliveries |
| `#/inventory` | `Inventory.tsx` | Facility and welcome kit inventory |
| `#/insights` | `AIInsights.tsx` | AI clinical predictive analytics |
| `#/reports` | `Reports.tsx` | Performance charts & CSV exports |
| `#/settings` | `Settings.tsx` | User profile and system settings |

---

## 5. Authentication & Authorization (RBAC)

### Authentication Mechanism:
- Powered by **Supabase Auth** (`supabase.auth`).
- Session persistence via browser `localStorage`.
- Auto token refresh enabled.

### Role Architecture:
Stored in the `user_roles` PostgreSQL table:
- Roles: `'admin' | 'user' | 'doctor' | 'hospital_admin' | 'agent' | 'in_house_doctor' | 'indian_doctor' | 'international_doctor' | 'bdm' | 'cdm' | 'waru_buddy'`.
- Upon login, `App.tsx` queries `supabase.from('user_roles').select('role').eq('user_id', session.user.id).eq('role', 'admin').maybeSingle()`.
- If user has the `admin` role, `isAuthenticated` is set to `true`, unlocking the full administration panel.

---

## 6. Key Data Models (`types.ts`)

### `PatientStatus`
1. `Referral`: Initial inquiry received from website, agent, or partner.
2. `Consultation`: Medical records reviewed; doctor teleconsult scheduled.
3. `Treatment Plan`: Hospital quotation provided, visa letter issued.
4. `Active Care`: Patient landed at destination; undergoing treatment.
5. `Post-Op`: Recovery stage; follow-up tests conducted.
6. `Discharged`: Medical clearance granted; patient safely repatriated.

### `LeadStatus`
`new` $\rightarrow$ `contacted` $\rightarrow$ `qualified` $\rightarrow$ `proposal` $\rightarrow$ `won` / `lost`

### `Hospital`
- `id`, `name`, `type` (Hospital/Clinic/Lab), `country`, `city`, `address`, `contactEmail`, `contactPhone`, `rating`, `bedCount`, `accreditation`, `facilities`, `is_active`.

### `Doctor`
- `id`, `name`, `specialty`, `hospitalId`, `bio`, `imageUrl`, `languages`, `experienceYears`, `consultationFee`, `availableForOnline`, `rating`, `email`, `phone`, `doctor_type`, `is_active`.

---

## 7. Testing Infrastructure

### Unit Testing (Vitest):
- **Runner**: `vitest` configured via `vitest.config.ts`.
- **Environment**: `jsdom` with `@testing-library/jest-dom` extensions.
- **Coverage**: V8 engine outputting text, HTML, and lcov reports in `./coverage`.
- **Test Locations**: `tests/unit/*.test.ts`.
- **Run Command**: `npm run test` or `npm run test:unit`.

### End-to-End Testing (Playwright):
- **Runner**: `@playwright/test` configured via `playwright.config.ts`.
- **Target URL**: Default `https://admin.waruwenjo.com` (configurable via `BASE_URL`).
- **Test Locations**: `tests/e2e/*.spec.ts`.
- **Run Command**: `npm run test:e2e`.

---

## 8. Deployment & CI/CD Pipeline

The project includes an automated GitHub Actions workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. **Trigger**: Push or pull request to `main` or `master`.
2. **Phase 1: Test**:
   - Sets up Node.js 24 on `ubuntu-latest`.
   - Runs `npm ci`.
   - Executes `npm run test` (all unit test suites must pass).
   - Generates coverage report via `npm run test:coverage` and stores as artifact.
3. **Phase 2: Deploy** (runs on merge to `main`/`master` only if tests succeed):
   - Injects Supabase and AI API credentials.
   - Runs `npm run build` to generate `./dist/`.
   - Deploys distribution files to cPanel server using `SamKirkland/FTP-Deploy-Action@v4.3.4`.
