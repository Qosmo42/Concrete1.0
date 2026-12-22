# LWK Consultancy – Demo Website: Full Project Details

A complete, content-rich demonstration website for a Sri Lankan **Civil Engineering & Building Consultancy** led by an experienced Civil Engineer (approx. 40 years of construction-industry experience, BSc Civil Engineering). It was built to be shown to a prospective client, so every section is fully populated with **clearly labelled mock data** that can be swapped for real information before launch.

---

## 1. Quick Facts

| Item | Value |
|---|---|
| Business name (demo) | **LWK Consultancy** (logo image: building mark + "LWK / CONSULTANCY") |
| Tagline | Engineering & Building Consultancy |
| Footer tagline | Four Decades of Experience. A Foundation of Engineering Excellence. |
| Engineer (supplied) | L.W Kularathne (no "Eng." prefix, so no chartered/registered status is implied) |
| Qualification (supplied) | BSc in Civil Engineering (University of Peradeniya) |
| Experience (supplied) | Approximately 40 years |
| Phone / WhatsApp (demo) | +94 77 123 4567 (`tel:+94771234567`, `wa.me/94771234567`) |
| Email (demo) | info@lwkconsultancy.lk |
| Location (demo) | Kandy, Sri Lanka |
| Hours (demo) | Monday – Saturday, 8:00 AM – 5:00 PM |
| Copyright | © 2026 LWK Consultancy. All Rights Reserved. |
| Hero images | Client-supplied: 5 photos (`public/images/hero/hero-1…5-*.webp`, 1672x941, ~150-250 KB each) shown as a slider; listed with captions in `heroSlides` in `src/data/images.ts` |

> Only the **40 years of experience** and the **BSc Civil Engineering** qualification come from real supplied information. Everything else (names, contacts, projects, testimonials, location) is fictional demonstration content.

---

## 2. Tech Stack

- **Next.js 16.4.6** (App Router, Turbopack) – note: this is a newer Next.js with breaking changes; `AGENTS.md` instructs reading `node_modules/next/dist/docs/` before changing framework code.
- **React 19.3**, **TypeScript 5**
- **Tailwind CSS 4.3.3** via `@tailwindcss/turbopack` (configured in `next.config.ts`)
- **lucide-react** for icons; custom inline SVGs for brand icons (WhatsApp, Facebook, LinkedIn, YouTube)
- Fonts via `next/font/google`: **Manrope** (headings) + **Inter** (body)
- No backend, database, or form service. Forms validate and show a confirmation only.
- Node 24 / npm 10 used during development.

Scripts (`package.json`): `npm run dev`, `npm run build`, `npm run start`, `npm run lint`.

---

## 3. Running the Project

```bash
npm install
npm run dev          # http://localhost:3000
# production check
npm run build
npm run start        # http://localhost:3000 (or: npx next start -p 3100)
npm run lint
```

**Important gotcha:** after editing `src/app/globals.css` (for example adding a new `@utility`), **restart `npm run dev`** – the dev server did not pick up new utilities by hot reload. Component edits hot-reload normally.

Build result: **27 static pages** (home, about, services, design, inquiry*, contact, portfolio, 13 project pages, 4 service pages, 404). `/inquiry` is also static: the `?service=` preselection is read in the browser (`InquiryFormFromUrl` inside `<Suspense>`).

---

## 4. Site Map & Navigation

Sticky top navigation (white, navy text, gold underline on hover/active), logo left, links, and a **"Get a Consultation"** button. Mobile uses a hamburger menu that closes on navigation.

| Nav item | Route | Notes |
|---|---|---|
| Home | `/` | Hero, stats, services intro, featured projects, why choose us, process, testimonials, CTA |
| Services | `/services` | 4 detailed service rows + CTA |
| (service detail) | `/services/[slug]` | 4 pages: engineering-consultancy, building-construction, water-supply-and-drainage, estimation-and-boqs |
| Portfolio | `/portfolio` | Projects grouped by topic (title left, cards right) with filter chips; 13 projects (all real site photographs) |
| (project detail) | `/portfolio/[slug]` | 13 pages with gallery, scope, activities, related projects |
| Contact Us | `/contact` | Contact details, contact form, placeholder map |
| About Us | `/about` | Portrait, profile card, values, why clients choose, approach |
| Make an Inquiry | `/inquiry` | Full inquiry form + FAQ accordion |
| Design & Consultation | `/design` | Drawing and consultation services |

Global elements on every page: skip-to-content link, sticky navbar, dark-navy 4-column footer, **floating WhatsApp button**.

---

## 5. Page-by-Page Content

### 5.1 Home (`/`)
1. **Hero** – full-width **photo slider** (5 client photos, crossfade + slow zoom, autoplay every 6 s) with a navy gradient overlay. Bottom-right (bottom on mobile), an animated slide-up caption, a segmented gold progress bar (click to jump), prev / pause-play / next buttons. Pauses on hover, keyboard focus and the pause button; swipe on touch; no autoplay with reduced motion. Component: `src/components/HeroSlider.tsx` (client) wraps the text in `Hero.tsx`.
   - Captions: Metal Fabrication, Architectural and Building Improvement Works / Civil Engineering, Site Supervision and Construction Management / Structural Engineering and Reinforced Concrete Construction / Water Supply Engineering and Pipeline Infrastructure / Concrete Technology and Construction Quality Control
   - Badge: "Qualified Civil Engineer | BSc Civil Engineering"
   - Heading: "Engineering Excellence. **Building Confidence.**"
   - Sub-heading: "Professional Engineering & Building Consultancy Services in Sri Lanka."
   - Description about ~40 years of experience.
   - CTAs: "Explore Our Services" (gold) and "Make an Inquiry" (outline).
   - (The floating "40+ Years" card was removed; the caption/controls block sits bottom-right on tablet/desktop and at the bottom on mobile. The 40+ Years figure remains in the stats strip.)
2. **Stats strip** – white four-card strip, separated from the hero by a gap: *40+ Years*, *BSc*, *5+ Service Areas* (illustrative, editable – note shown), *Sri Lanka*.
3. **What We Do** (centered heading) – "Comprehensive Engineering & Building Consultancy"; four service cards (image, title, description, three highlights, "Learn More"); centered "View All Services" button.
4. **Featured Projects** (centered heading) – six demo projects, demonstration notice, centered "Explore Full Portfolio" button.
5. **Why Choose Us** – "Experience You Can Trust. Engineering You Can Rely On." with six icon cards.
6. **How We Work** – 4-step timeline (horizontal on desktop, vertical on mobile): Initial Discussion → Project Assessment → Professional Consultation → Project Support.
7. **Testimonials** – three clearly labelled demo testimonials.
8. **Final CTA** – "Planning Your Next Construction Project?" with "Request a Consultation" and "Contact Us on WhatsApp".

### 5.2 Services (`/services`, `/services/[slug]`)
Four services, each with number, icon, image, short description, six highlights, key deliverables, overview and a CTA that **pre-selects the service in the inquiry form** (`/inquiry?service=...`):
1. **Engineering Consultancy** – CTA "Request Engineering Consultancy"
2. **Building Construction** – CTA "Request Building Consultancy"
3. **Water Supply & Drainage** – CTA "Discuss Your Infrastructure Project"
4. **Estimation & BOQs** – CTA "Request a Cost Estimate"

### 5.3 Design & Consultation (`/design`)
Heading "Professional Design & Engineering Consultation". Two lists – *Design and Drawing Services* (AutoCAD building drawings, technical drawing preparation, building plan drawing support, engineering-related drawings, drawing revisions, design coordination) and *Consultation Services* (initial construction consultation, technical advice, building planning guidance, requirements assessment, engineering recommendations, project planning support). CTAs: "Request a Design Consultation" and "Make an Inquiry". A notice states no architectural registration or statutory approval capability is claimed.

### 5.4 Portfolio (`/portfolio`)
Banner: **All projects are now real site photographs, so the demonstration notice is hidden (it only appears while a fictional "Sample Project" entry exists, via `hasSampleProjects` in `src/data/projects.ts`); entries marked "Site Photograph" (Reinforced Concrete Construction; Scaffolding and Reinforced Concrete Construction; Building Construction and Site Equipment; Roadside Engineering Inspection and Site Supervision; Civil Engineering Works and Equipment Installation; Site Excavation and Ground Preparation; Roadside Pipeline and Valve Installation; Underground Pipeline Connections and Pressure Testing Preparation; Metal Fabrication and Spiral Staircase Installation; Courtyard Paving and Landscape Development; Rooftop Terrace and Balcony Development; Concrete Slump Test and Workability Assessment; Fresh Concrete Temperature Monitoring) use real photographs.** Filter chips with counts: All Projects (13), Structural Engineering and Reinforced Concrete Construction (3), Civil Engineering, Site Supervision and Construction Management (3), Water Supply Engineering and Pipeline Infrastructure (2), Metal Fabrication, Architectural and Building Improvement Works (3), Concrete Technology and Construction Quality Control (2). Layout: each topic is its own section with the topic title on the left (numbered "Topic 01-05", project count, sticky on desktop) and that topic's cards on the right; on mobile the title sits above the cards. "All Projects" shows all five sections; a topic chip shows just that section. Cards show image (hover zoom), "Sample Project" badge, location, description and "View Details" (the category label is shown on cards only on the Home page).

**The 13 projects (all real site photographs)**

| # | Title | Category | Location |
|---|---|---|---|
| 01 | Reinforced Concrete Construction *(real site photograph, `sample: false`)* | Structural Engineering and Reinforced Concrete Construction | Sri Lanka |
| 02 | Concrete Slump Test and Workability Assessment *(real portrait site photograph, `sample: false`, `portrait: true`)* | Concrete Technology and Construction Quality Control | Sri Lanka |
| 03 | Scaffolding and Reinforced Concrete Construction *(real site photograph, `sample: false`)* | Structural Engineering and Reinforced Concrete Construction | Sri Lanka |
| 04 | Fresh Concrete Temperature Monitoring *(real portrait site photograph, `sample: false`, `portrait: true`)* | Concrete Technology and Construction Quality Control | Sri Lanka |
| 05 | Roadside Engineering Inspection and Site Supervision *(real site photograph, `sample: false`)* | Civil Engineering, Site Supervision and Construction Management | Sri Lanka |
| 06 | Civil Engineering Works and Equipment Installation *(real portrait site photograph, `sample: false`, `portrait: true`)* | Civil Engineering, Site Supervision and Construction Management | Sri Lanka |
| 07 | Roadside Pipeline and Valve Installation *(real site photograph, `sample: false`)* | Water Supply Engineering and Pipeline Infrastructure | Sri Lanka |
| 08 | Underground Pipeline Connections and Pressure Testing Preparation *(real site photograph, `sample: false`, portrait)* | Water Supply Engineering and Pipeline Infrastructure | Sri Lanka |
| 09 | Site Excavation and Ground Preparation *(real site photograph, `sample: false`)* | Civil Engineering, Site Supervision and Construction Management | Sri Lanka |
| 10 | Building Construction and Site Equipment *(real portrait site photograph, `sample: false`, `portrait: true`)* | Structural Engineering and Reinforced Concrete Construction | Sri Lanka |
| 11 | Metal Fabrication and Spiral Staircase Installation *(real site photograph, `sample: false`, portrait)* | Metal Fabrication, Architectural and Building Improvement Works | Sri Lanka |
| 12 | Courtyard Paving and Landscape Development *(real site photograph, `sample: false`)* | Metal Fabrication, Architectural and Building Improvement Works | Sri Lanka |
| 13 | Rooftop Terrace and Balcony Development *(real portrait site photograph, `sample: false`, `portrait: true`, `photoAspect`)* | Metal Fabrication, Architectural and Building Improvement Works | Sri Lanka |

Each project page: demo notice, main photo + 2–4 gallery images, overview, scope of consultancy, main activities, project information table, "Discuss a Similar Project" CTA, and three related projects. **No budgets, client names, dates, dimensions or measurable results are included** (by design).

### 5.5 About Us (`/about`)
Two-column layout: portrait (real photo of L.W Kularathne) + "Professional Profile" card (Name, Qualification, Experience, Field, Location, with a note that no professional registrations or memberships are claimed); "About Our Consultancy" copy; five Professional Values (Professional Integrity, Engineering Excellence, Quality and Reliability, Practical Solutions, Client Satisfaction); "View Professional Portfolio" button. Below: "Why Clients Choose Our Engineering Consultancy" (six numbered cards 01–06), "Our Approach to Every Project" timeline, and the CTA banner.

### 5.6 Make an Inquiry (`/inquiry`)
Heading "Tell Us About Your Project". Form fields: Full Name, Email, Contact Number, Project Location, Project Type, Required Service, Estimated Budget (optional), Preferred Consultation Method, Project Description, Additional Requirements (optional).
- **Required Service options:** Engineering Consultancy, Building Construction, Water Supply and Drainage, Estimation and BOQs, Design and Plan Drawing, Design & Consultation, General Inquiry.
- **Project Type options:** Residential Building, Commercial Building, Infrastructure Project, Renovation Project, Water Supply Project, Drainage Project, Other.
- **Consultation Method options:** WhatsApp, Telephone Call, Email, In-Person Consultation.
- Validation: required fields, email format, Sri Lankan phone pattern (e.g. `+94 77 123 4567`, `0771234567`), minimum description length; inline error messages; focus moves to the first error.
- A **"Fill sample inquiry"** button loads clearly labelled sample data (marked `[SAMPLE]`); it is never presented as a real submission.
- Success panel after submit (states that no message is actually sent in the demo).
- FAQ accordion with 10 questions below the form.

### 5.7 Contact Us (`/contact`)
Heading "Let's Connect and Discuss Your Project". Left: business, contact person, clickable phone / WhatsApp / email, location, hours, and Call / WhatsApp / Email buttons. Right: contact form (Name, Email, Telephone optional, Subject, Message) with validation and success state. Below: "Our Location" with an OpenStreetMap embed of Kandy, **labelled as a placeholder location**.

### 5.8 Floating WhatsApp Button
Fixed bottom-right, circular, WhatsApp green `#25D366`, official-style icon, hover scale, "Chat with Us" tooltip (desktop). Opens `https://wa.me/94771234567?text=<encoded message>` with the pre-filled message: *"Hello, I found your website and would like to inquire about your Engineering and Building Consultancy Services. I have a construction project and would like to discuss my requirements."*

### 5.9 Footer
Four columns – Business information (logo, description, Facebook/LinkedIn/YouTube placeholder icons), Quick Links, Our Services (incl. Design and Plan Drawing), Contact Information (clickable) – plus copyright and the closing tagline.

### 5.10 FAQ (10 questions)
Engineering consultancy services · construction supervision · Bills of Quantities · construction cost estimates · AutoCAD drawing · water supply & drainage consultancy · arranging a consultation · services outside Kandy · obtaining an estimate · discussing a project before requesting a service.

### 5.11 Testimonials (all fictional, labelled "Demo")
Mr. Kasun Perera (Kandy – Building Consultancy), Ms. Tharushi Fernando (Colombo – Estimation and BOQs), Mr. Ruwan Jayasinghe (Matale – Engineering Consultancy). Initial-letter avatars, **no star ratings or fake review-site claims**.

---

## 6. Design System

**Colour palette** (Tailwind theme tokens in `src/app/globals.css`):

| Token | Hex | Use |
|---|---|---|
| `navy` | `#0B2545` | Headings, nav text, dark backgrounds, footer |
| `brand` | `#1565A8` | Buttons, links, icons, eyebrows |
| `steel` | `#247BA0` | Secondary blue accent |
| `sky` | `#EAF4FB` | Light blue tiles/backgrounds |
| `mist` | `#F4F6F8` | Light grey section backgrounds |
| `ink` | `#263238` | Body text (charcoal) |
| `gold` | `#E5A832` | Sparing accents: experience, lines, highlights |
| `wa` | `#25D366` | WhatsApp green |

**Typography:** Manrope (700/800 headings, tight tracking) and Inter (body). Shared utilities defined with `@utility` in `globals.css`: `container-x`, `section`, `eyebrow`, `eyebrow-center`, `h2`, `lead`, `btn`, `btn-primary`, `btn-gold`, `btn-outline`, `btn-outline-light`, `card`, `field`, `field-error`.

**Section heading pattern (centered):** `eyebrow-center` label (blue, bold, uppercase, 14→16 px, 2 px gold line on **both** sides) → heading (`text-balance leading-snug`) → paragraph (`mt-6 leading-8`). Left-aligned eyebrows (`eyebrow`, one gold line) are used only in two-column sections (About, Design, Contact) and the 404 page.

**Accessibility/UX:** WCAG-minded contrast, visible gold focus rings, skip link, `aria-` attributes on menus/accordion/forms/filters, `prefers-reduced-motion` respected, smooth scrolling with sticky-nav offset, mobile-first responsive layouts (tested at ~390 px and 1440 px), clickable `tel:` / `mailto:` / WhatsApp links.

---

## 7. Project Structure

```
d:\Engineering Consultancy
├─ AGENTS.md                      # Next.js agent notes (generated)
├─ PROJECT_DETAILS.md             # this file
├─ images/                        # original client-supplied hero photo (no longer used)
│   └─ Golden-Hour City Construction Skyline.png
├─ public/
│   ├─ images/hero/*.webp         # 5 hero slider photos (1672x941, ~150-250 KB each); images/hero.webp is the old, unused single hero
│   ├─ images/logo-consultancy.png (+ -light)  # brand logo, transparent (845×291)
│   ├─ images/stock/*.webp        # 22 local, compressed stock photos
│   └─ placeholders/              # blueprint.svg (image fallback), engineer.svg (old portrait placeholder, now unused)
├─ next.config.ts                 # image cache settings + Tailwind/Turbopack loader
└─ src/
   ├─ app/
   │   ├─ layout.tsx              # fonts, Navbar, Footer, WhatsAppButton, metadata
   │   ├─ globals.css             # theme tokens + shared utilities
   │   ├─ page.tsx                # Home
   │   ├─ about/page.tsx
   │   ├─ services/page.tsx   and  services/[slug]/page.tsx
   │   ├─ portfolio/page.tsx  and  portfolio/[slug]/page.tsx
   │   ├─ design/page.tsx
   │   ├─ inquiry/page.tsx        # reads ?service= to preselect the service
   │   ├─ contact/page.tsx
   │   └─ not-found.tsx
   ├─ components/
   │   ├─ Navbar.tsx (Logo + sticky nav)   Footer.tsx   WhatsAppButton.tsx
   │   ├─ Hero.tsx + HeroSlider.tsx   HomeSections.tsx (StatsBar, ServicesIntro, FeaturedProjects,
   │   │                           ProjectCard, WhyChooseUs, Timeline, ProcessOverview,
   │   │                           ApproachSection, WhyClientsSection, CtaBanner)
   │   ├─ About.tsx   ServiceRows.tsx   DesignSection.tsx   PortfolioGrid.tsx
   │   ├─ ProjectDetail.tsx   Testimonials.tsx   FAQ.tsx   ContactSection.tsx
   │   ├─ Forms.tsx (InquiryForm, ContactForm)
   │   └─ ui.tsx (SectionHeading, ArrowLink, DemoNotice, PageHeader)   Icon.tsx
   │      SafeImage.tsx (image with local fallback)   BrandIcons.tsx
   └─ data/                       # ALL editable demo content lives here
       ├─ site.ts                 # business info, contact, nav, stats, values, process, form options
       ├─ services.ts   projects.ts   testimonials.ts   faqs.ts
       └─ images.ts               # every image URL
```

---

## 8. How to Replace the Demo Content

All mock content is centralised in `src/data/` (each file begins with a "DEMO CONTENT – replace" comment).

| To change… | Edit |
|---|---|
| Business name, tagline, copyright year | `site.ts` → `site.name`, `shortName`, `tagline`, `year` |
| Logo | replace `public/images/logo-consultancy.png` and `logo-consultancy-light.png` (paths in `images.logo` / `images.logoLight`); tab icon is `src/app/icon.png` |
| Engineer name/profile | `site.ts` → `site.engineer` |
| Phone, WhatsApp number, email, city, hours | `site.ts` → `site.contact` (WhatsApp uses digits only, e.g. `94771234567`) |
| WhatsApp pre-filled message | `site.ts` → `site.whatsappMessage` |
| Social links | `site.ts` → `site.social` |
| Map location | `site.ts` → `site.mapEmbed` (OpenStreetMap embed URL) |
| Stats strip, why-choose-us, process steps, values, form dropdown options | `site.ts` |
| Services text | `services.ts` |
| Portfolio projects (text, categories, galleries) | `projects.ts` |
| Testimonials / FAQs | `testimonials.ts` / `faqs.ts` |
| Photographs | `images.ts` and `projects.ts`/`services.ts` (use `/images/your-photo.jpg` placed in `public/images/`) |
| Hero slides | add/replace files in `public/images/hero/` (WebP, ~1700 px wide, new file name each time because of the image cache) and edit `heroSlides` (src, alt, caption) in `src/data/images.ts`; the slider adapts to the number of entries |
| Portrait | real photo `public/images/engineer-kularathne.webp` (959x1199, 4:5) via `images.engineerPortrait`; use a new file name when replacing it (image cache) |

Also remove the yellow "demonstration" notices (`DemoNotice` usages) and the "Demo" badges once real content is in place.

---

## 9. Imagery

- **Hero:** 5 client-supplied photos (2.5-3 MB PNGs) converted to WebP in `public/images/hero/` (~150-250 KB each) and shown as a slider; the first is preloaded (LCP), the rest load lazily. The earlier single golden-hour hero (`public/images/hero.webp`) is no longer referenced.
- **All other photos:** 22 royalty-free **Unsplash** photos downloaded once and stored locally as compressed WebP in `public/images/stock/` (~1.8 MB total, listed in `src/data/images.ts`). No third-party requests, works offline. They are **stock images only** – e.g. the "Water Supply & Drainage" photo shows industrial pipework rather than a real pipeline.
- `SafeImage` falls back to `public/placeholders/blueprint.svg` if an image fails to load.
- Portrait: real photo (`public/images/engineer-kularathne.webp`); `public/placeholders/engineer.svg` is no longer used.

---

## 10. Accuracy & Content Rules Followed

- Only the 40-year experience and BSc Civil Engineering qualification are asserted.
- No invented memberships, registrations, awards, certifications, or extra qualifications.
- No fabricated real client names, budgets, completion dates, dimensions or measurable achievements.
- Portfolio, testimonials, contact details, map, and engineer name are explicitly labelled as demonstration content.
- No fake review ratings; no architectural-registration or statutory-approval claims.
- The same business name, engineer, phone/WhatsApp, email and location are used consistently everywhere (driven from `site.ts`).

---

## 11. Known Limitations / Next Steps

1. **Forms are front-end only** – connect an email/CRM service (e.g. server action, Resend, Formspree) to receive inquiries.
2. **Replace all demo content** (see section 8) and any remaining placeholder content (contact details, map, social links).
3. **Social links** are `#` placeholders.
4. **Map** is a Kandy placeholder.
5. Add real SEO metadata/Open Graph image, higher-resolution logo artwork (the supplied logo is only 405×165 px), analytics, and a privacy notice before going live.
6. Replace the stock photos with real project photography (compress to WebP first).
7. `babel-plugin-react-compiler` is installed from the scaffold but React Compiler is not enabled in `next.config.ts`.

---

## 12. Change History (this build)

1. Scaffolded Next.js project; used the supplied skyline photo as the hero.
2. Built all pages, data files, forms, filtering, detail routes and floating WhatsApp button.
3. Renamed the business from "[Sample Engineering Consultancy]" to **LWK Constructions** (monogram "LWK", email `info@lwkconstructions.lk`).
4. Stats strip: a larger navy-band variant was tried and reverted at the user's request; the original white card strip was kept, then separated from the hero with a gap and given fully rounded corners.
5. "What We Do" section: heading centered with looser spacing; "View All Services" moved below the cards.
6. Centered eyebrow style (`eyebrow-center`): larger text with matching gold lines on both sides; applied to all centered section headings.
7. Same centered heading/spacing treatment applied to Featured Projects and the shared `SectionHeading` (Why Choose Us, How We Work, Our Approach, Why Clients Choose Us, Testimonials, FAQ).
8. Fixed a stale dev-server stylesheet issue by restarting `next dev` (restart required after `globals.css` changes).
9. Renamed the business to **LWK Constructions** (was "LWK Engineering"; email now `info@lwkconstructions.lk`) and replaced the text/monogram logo with the supplied logo image (navbar + footer white plate + new tab icon).
10. **Performance pass:** hero compressed to WebP and pre-mirrored; all stock photos moved from hot-linked Unsplash to local WebP files (removes remote-fetch latency); optimised-image cache set to 1 year; `/inquiry` made static; added `npm run preview` (build + start). Note: `npm run dev` is always slower than the production build – use `npm run preview` to judge real speed.
11. **Portfolio categories changed** to five topics (plus "All Projects"): Structural Engineering and Reinforced Concrete Construction; Civil Engineering, Site Supervision and Construction Management; Water Supply Engineering and Pipeline Infrastructure; Metal Fabrication, Architectural and Building Improvement Works; Concrete Technology and Construction Quality Control. All 12 demo projects were re-assigned; projects 02, 11 and 12 were retitled (now "Concrete Quality Control for a Family Residence", "Structural Steel Fabrication and Architectural Detailing", "Steel Roofing, Gates and Building Improvement Works") and their URLs changed accordingly. Home "Featured Projects" now shows one or more projects from every topic.
12. **Portfolio layout:** projects are grouped by topic (title left, cards right) instead of one flat grid; filter chips kept.
13. **Project 01 replaced** with the owner's real site photograph and description ("Reinforced Concrete Construction", `public/images/projects/reinforced-concrete-site.webp`, URL `/portfolio/reinforced-concrete-construction`). It is flagged `sample: false`, so it shows a "Site Photograph" badge and no "fictional" notice; the other 11 stay labelled as samples. The camera date stamp was cropped out of the photo (a new file name is used so the 1-year image cache cannot serve the old version). Location shown only as "Sri Lanka" because the real site's town is not known.
14. **Project 03 replaced** with a second real site photograph and the owner's description ("Scaffolding and Reinforced Concrete Construction", `public/images/projects/scaffolding-reinforced-concrete.webp`, URL `/portfolio/scaffolding-and-reinforced-concrete-construction`), flagged `sample: false` like project 01. Location shown as "Sri Lanka". The portfolio notice no longer hard-codes how many projects are samples.
15. **Project 10 replaced** with a third real site photograph (portrait, 501x890) and the owner's description ("Building Construction and Site Equipment", `public/images/projects/building-construction-site-equipment.webp`, URL `/portfolio/building-construction-and-site-equipment`). Two optional project fields were added in `src/data/projects.ts`: `portrait: true` (detail page shows the photo at its natural portrait ratio instead of a 16:10 crop) and `focus` (CSS `object-position` for the card crop). Use them for any other portrait photo.
16. **Project 05 replaced** with a fourth real site photograph and the owner's description ("Roadside Engineering Inspection and Site Supervision", `public/images/projects/roadside-engineering-inspection.webp`, URL `/portfolio/roadside-engineering-inspection-and-site-supervision`), flagged `sample: false`; it stays in the Civil Engineering / Site Supervision topic. Location shown as "Sri Lanka".
17. **Project 06 replaced** with a fifth real site photograph (portrait, 574x1021) and the owner's description ("Civil Engineering Works and Equipment Installation", `public/images/projects/civil-works-equipment-installation.webp`, URL `/portfolio/civil-engineering-works-and-equipment-installation`), flagged `sample: false`, `portrait: true`. It stays in the Civil Engineering / Site Supervision topic. Location shown as "Sri Lanka". No project now illustrates the Estimation & BOQs service (the service page itself is unchanged).
18. **Project 09 replaced** with a sixth real site photograph (landscape, excavated trench) and the owner's description ("Site Excavation and Ground Preparation", `public/images/projects/site-excavation-ground-preparation.webp`, URL `/portfolio/site-excavation-and-ground-preparation`), flagged `sample: false`. The camera date stamp was cropped out of the photo (bottom strip removed; no pixels painted over). It stays in the Civil Engineering / Site Supervision topic, so all three cards of that topic are now real photographs. Location shown as "Sri Lanka".
19. **Project 07 replaced** with a seventh real site photograph (landscape 941x706, roadside DI pipeline with flanged joints and valve) and the owner's description ("Roadside Pipeline and Valve Installation", `public/images/projects/roadside-pipeline-valve-installation.webp`, URL `/portfolio/roadside-pipeline-and-valve-installation`), flagged `sample: false`. The photo had no date stamp, so it is used uncropped. It stays in the Water Supply Engineering and Pipeline Infrastructure topic. Location shown as "Sri Lanka".
20. **Project 08 replaced** with an eighth real site photograph (portrait, 575x1022, underground flanged pipeline connection with restraint rods on a concrete block) and the owner's description ("Underground Pipeline Connections and Pressure Testing Preparation", `public/images/projects/underground-pipeline-connection.webp`, URL `/portfolio/underground-pipeline-connections-and-pressure-testing-preparation`), flagged `sample: false`, `portrait: true`, `focus: "center 38%"`. No date stamp, so used uncropped. Both Topic 03 cards are now real photographs. Location shown as "Sri Lanka".
21. **Project 11 replaced** with a ninth real site photograph (portrait, 559x994, metal spiral staircase) and the owner's description ("Metal Fabrication and Spiral Staircase Installation", `public/images/projects/metal-spiral-staircase.webp`, URL `/portfolio/metal-fabrication-and-spiral-staircase-installation`), flagged `sample: false`, `portrait: true`, `focus: "center 45%"`. No date stamp, used uncropped. Location shown as "Sri Lanka".
22. **Project 12 replaced** with a tenth real site photograph (landscape 891x669, interlocking concrete paving courtyard) and the owner's description ("Courtyard Paving and Landscape Development", `public/images/projects/courtyard-paving-landscape.webp`, URL `/portfolio/courtyard-paving-and-landscape-development`), flagged `sample: false`. No date stamp, used uncropped. It stays in the Metal Fabrication, Architectural and Building Improvement Works topic. Location shown as "Sri Lanka". Only projects 02 and 04 are still demo samples.
23. **New project 13 added** (not a replacement): an eleventh real site photograph (portrait 539x719, rooftop terrace with metal safety fencing and decorative balcony railings) and the owner's description ("Rooftop Terrace and Balcony Development", `public/images/projects/rooftop-terrace-balcony.webp`, URL `/portfolio/rooftop-terrace-and-balcony-development`), flagged `sample: false`, `portrait: true`, `focus: "center 40%"`, in the Metal Fabrication, Architectural and Building Improvement Works topic (now 3 cards). The portfolio now has 13 projects (2 demo + 11 real) and the build produces 27 static pages. A new optional field `photoAspect` (CSS aspect-ratio, default "501 / 890") lets the detail page show portrait photos with a different ratio (this one is 3:4) without cropping the sides.
24. **Project 02 replaced** with a twelfth real site photograph (portrait 638x850, concrete slump cone) and the owner's description ("Concrete Slump Test and Workability Assessment", `public/images/projects/concrete-slump-test.webp`, URL `/portfolio/concrete-slump-test-and-workability-assessment`), flagged `sample: false`, `portrait: true`, `photoAspect: "638 / 850"`, `focus: "center 45%"`. In the description the opening "This photograph showcases" was changed to "This project showcases". Only project 04 (Multi-Storey Commercial Development) is still a demo sample, so the Home "Featured Projects" notice and the Portfolio banner no longer say "most are fictional"; they now say entries marked "Site Photograph" are real and entries marked "Sample Project" are fictional demonstration content.
25. **Project 04 replaced** with a thirteenth real site photograph (portrait 821x1094, digital probe thermometer in fresh concrete) and the owner's description ("Fresh Concrete Temperature Monitoring", `public/images/projects/fresh-concrete-temperature.webp`, URL `/portfolio/fresh-concrete-temperature-monitoring`), flagged `sample: false`, `portrait: true`, `photoAspect: "821 / 1094"`, `focus: "center 45%"`. This was the last fictional entry: all 13 projects are now real site photographs. The portfolio/Home demonstration notices are now conditional (`hasSampleProjects` / any featured sample) and are hidden, and the Home subtitle reads "A selection of our construction and engineering projects." The sample-project code paths (badge, fictional notice on detail pages) remain for any future demo entry.
26. **About page: real engineer portrait and name.** The placeholder illustration was replaced by the owner's portrait photo (`public/images/engineer-kularathne.webp`, cropped to 4:5 from the 1312x1199 original) and the engineer's name is now **L.W Kularathne** (profile card, portrait label and Contact page "contact person"). The "Eng." prefix was dropped so that no chartered/registered status is implied. The profile-card notice now only says no professional registrations or memberships are claimed. The name and qualification caption sits in a navy bar directly below the photo (not overlaid on it).
27. **Qualification now names the university:** "BSc (Hons) in Civil Engineering (University of Peradeniya)" (single source `site.engineer.qualification` in `src/data/site.ts`; shown in the About profile table and in the caption bar below the portrait). The About paragraph and site description still say only "BSc (Hons) in Civil Engineering".
28. **Home hero is now a 5-photo slider** with animated captions (see 5.1): new `HeroSlider.tsx` client component, `heroSlides` data in `images.ts`, keyframes in `globals.css`, and the `Hero.tsx` text now sits inside the slider. Uses `preload` (not the deprecated `priority`) on the first photo.
29. **Hero '40+ Years' card removed;** the slider's caption, progress bar and prev / pause / next controls moved into its place (bottom-right from 640 px up, bottom on mobile; fixed width so it does not shift between slides).
30. **Hero slide counter (`01 — 05`) removed** from the caption block; caption, progress bar and prev / pause / next buttons unchanged.
31. **Hero caption block shifted right:** on tablet/desktop the caption, progress bar and prev / pause / next buttons are now right-aligned, ending flush with the page container's right edge (same edge as the header button); mobile stays left-aligned.
32. **Hero caption block refined:** on tablet/desktop the block now hugs the right content edge (width = the progress-bar + buttons row) and the caption is centered above that row; mobile stays left-aligned.

- **Rebrand:** business renamed to **LWK Consultancy** (civil engineering focus) from the new logo concept; logo, favicon, navy/blue palette (#0B2D5B / #0A6CFF / #60B4FF) and Montserrat/Poppins fonts adopted; "BSc (Hons)" shortened to "BSc".
