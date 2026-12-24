# PLAI COLLECTIVA

The current six-service Docker architecture and manual campus deployment are documented in the [deployment guide](docs/DEPLOYMENT.md).

Phase 9.6 adds the [festival landing page](docs/LANDING_PAGE_DESIGN.md) and [event partner administration](docs/SPONSOR_PARTNER_MANAGEMENT.md). The production build includes a read-only asset check. Review the additive partnership migration and persistent logo storage before an authorized deployment.

**Create. Compete. Collaborate.**

An integrated event and competition management platform by Politeknik Artificial Intelligence Budi Mulia Dua.

---

## 📖 Tentang PLAI COLLECTIVA

PLAI COLLECTIVA merupakan platform digital yang dikembangkan untuk mendukung penyelenggaraan kompetisi tahunan Politeknik Artificial Intelligence Budi Mulia Dua.

Mengusung semangat kreativitas, kompetisi, dan kolaborasi, PLAI COLLECTIVA hadir sebagai ruang bagi generasi muda untuk mengeksplorasi potensi, mengembangkan kemampuan, mengekspresikan kreativitas, serta membangun pengalaman melalui berbagai bidang perlombaan.

Website ini menjadi pusat informasi sekaligus platform pengelolaan kegiatan yang menghubungkan peserta, panitia, dan penyelenggara dalam satu ekosistem digital yang terintegrasi.

## 🎯 Tujuan Pengembangan

- Memperkuat branding dan identitas Politeknik Artificial Intelligence Budi Mulia Dua.
- Menyediakan pusat informasi perlombaan yang mudah diakses.
- Mempermudah proses pendaftaran peserta.
- Mendukung pengelolaan kompetisi secara terpusat.
- Meningkatkan efisiensi administrasi dan verifikasi peserta.
- Menciptakan pengalaman digital yang modern, interaktif, dan inklusif.
- Membangun platform yang dapat dikembangkan untuk penyelenggaraan event pada tahun berikutnya.

## 🏆 Competitions

PLAI COLLECTIVA menghadirkan empat bidang kompetisi yang menggabungkan teknologi, kreativitas, strategi, dan kolaborasi.

| Competition      | Category                | Description                                                                                           |
| ---------------- | ----------------------- | ----------------------------------------------------------------------------------------------------- |
| Capture The Flag | Cybersecurity           | Kompetisi keamanan siber yang menguji kemampuan analisis, pemecahan masalah, dan keterampilan teknis. |
| Hackathon        | Technology & Innovation | Ruang bagi peserta untuk mengembangkan ide dan solusi inovatif berbasis teknologi.                    |
| Band Competition | Music & Creativity      | Ajang untuk mengekspresikan kreativitas, musikalitas, dan kolaborasi melalui pertunjukan musik.       |
| Mobile Legends   | Esports                 | Kompetisi yang menguji strategi, komunikasi, kerja sama tim, dan kemampuan bermain.                   |

## ✨ Key Features

### Public Website

- Interactive landing page.
- Competition catalog.
- Competition detail pages.
- Event timeline.
- Latest announcements.
- Frequently asked questions.
- Event and organizer information.
- Responsive desktop and mobile interface.

### Participant Dashboard

- Account registration and authentication.
- Email verification.
- Competition exploration.
- Individual and team registration management.
- Team member management.
- Document submission.
- Registration progress tracking.
- Registration revision management.
- Personal profile and account security.

### Administrator Dashboard

- Centralized event management.
- Competition management.
- Registration management.
- Participant and team verification.
- Competition requirement configuration.
- Document review.
- Registration approval and revision.
- Timeline management.
- Announcement management.
- Administrative activity tracking.

### Document Management

- Private document storage.
- Chunked file uploads.
- Resumable upload support.
- File integrity verification.
- Document validation.
- Malware scanning integration.
- Controlled document access.

## 🎨 Design Philosophy

PLAI COLLECTIVA adopts a **Creative Festival Editorial** design approach, combining Neo-Brutalism, Memphis-inspired geometric elements, expressive typography, and modern editorial layouts.

The visual identity is designed to communicate creativity, energy, collaboration, and youthful enthusiasm while maintaining usability and accessibility.

### Brand Color Palette

| Color          | Hex       |
| -------------- | --------- |
| Primary Purple | `#5B4B9A` |
| Golden Yellow  | `#FBB83B` |
| Deep Purple    | `#37265F` |
| Lavender       | `#E6E1F5` |
| Dark Ink       | `#22353B` |
| Sky Blue       | `#B5E8F2` |
| White          | `#FFFFFF` |

### Design Principles

- Expressive and youthful visual identity.
- Human-centered user experience.
- Responsive and adaptive layouts.
- Consistent visual hierarchy.
- Accessible navigation.
- Clear and friendly communication.
- Lightweight and purposeful interactions.

## 🛠️ Technology Stack

| Layer                   | Technology        |
| ----------------------- | ----------------- |
| Backend                 | Laravel           |
| Frontend                | Vue.js 3          |
| Programming Language    | PHP & TypeScript  |
| Application Integration | Inertia.js        |
| Styling                 | Tailwind CSS      |
| UI Components           | shadcn-vue        |
| Icons                   | Lucide            |
| Database                | PostgreSQL        |
| Authentication          | Laravel Fortify   |
| Build Tool              | Vite              |
| Document Security       | ClamAV            |
| Testing                 | Pest              |
| Static Analysis         | PHPStan           |
| Code Formatting         | Laravel Pint      |
| Deployment              | Cloudflare Tunnel |

## 🏗️ System Architecture

The application follows a monolithic architecture with modular separation of application responsibilities.

Laravel manages application logic, authentication, authorization, database operations, and administrative workflows.

Vue.js provides the interactive user interface, while Inertia.js connects the frontend and backend within a unified application architecture.

    PLAI COLLECTIVA
    │
    ├── Public Website
    │   ├── Landing Page
    │   ├── Competitions
    │   ├── Timeline
    │   └── Announcements
    │
    ├── Participant Dashboard
    │   ├── Registration
    │   ├── Team Management
    │   ├── Documents
    │   └── Registration Tracking
    │
    ├── Administrator Dashboard
    │   ├── Event Management
    │   ├── Competition Management
    │   ├── Participant Verification
    │   └── Content Management
    │
    └── Application Infrastructure
        ├── Laravel
        ├── Vue.js & Inertia.js
        ├── PostgreSQL
        ├── Private Storage
        └── Document Security

## 🔐 Security

Security is an integral part of the application architecture.

The platform incorporates:

- Role-based access control.
- Email verification.
- Administrator two-factor authentication.
- Password hashing.
- CSRF protection.
- Server-side input validation.
- Participant resource ownership validation.
- Private document storage.
- File integrity verification.
- Malware scanning integration.
- Request rate limiting.
- Administrative audit logging.
- HTTPS through Cloudflare.

Security and operational verification remain part of the ongoing development process.

## 📅 Development Roadmap

- [x] Project foundation.
- [x] Database architecture.
- [x] Authentication and authorization.
- [x] Public website development.
- [x] Competition registration system.
- [x] Participant dashboard.
- [x] Administrator dashboard.
- [x] Document management system.
- [x] Security hardening implementation.
- [x] Automated testing implementation.
- [ ] UI/UX refinement and final visual verification.
- [ ] Production beta verification.
- [ ] Performance and scalability validation.
- [ ] Official public registration launch.

## 🚀 Deployment

The application supports deployment through Cloudflare Tunnel, allowing controlled external access without directly exposing internal application services to the public internet.

The deployment strategy separates development, automated testing, and production data environments.

Current deployment stage: **Production Beta Development**.

## 📈 Future Development

PLAI COLLECTIVA is designed as an extensible platform that can support future event editions and additional functionality.

Potential improvements include:

- Multi-edition event management.
- Event archive and documentation.
- Digital participant certificates.
- Advanced analytics and reporting.
- Enhanced notification system.
- Automated administrative workflows.
- Competition result publication.
- Infrastructure scalability improvements.

## 🌐 Website

Development and beta access:

https://wumboctf.biz.id/

Website availability may vary during development and maintenance.

## 🏫 Organizer

**Politeknik Artificial Intelligence Budi Mulia Dua**

PLAI COLLECTIVA is developed to support institutional branding, student engagement, creativity, technological innovation, and collaborative competition.

## 👨‍💻 Development

**Project:** PLAI COLLECTIVA

**Developer:** Partrick

**Project Type:** Integrated Event & Competition Management Platform

**Development Approach:** Full-stack Web Application

## 📄 License

License information has not yet been established.

---

**PLAI COLLECTIVA**

_Where creativity meets competition, and collaboration creates possibilities._

**Create. Compete. Collaborate.**
