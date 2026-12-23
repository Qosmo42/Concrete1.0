# Inspiria 6.0 — Techno-Management Symposium

A production-ready, responsive single-page website for an annual college techno-management symposium, built with **Vite + React 18**, **Tailwind CSS**, **Framer Motion**, and **Lucide Icons**.

## Quick Start

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

Lint code:

```bash
npm run lint
```

## Customizing Theme Tokens

All colors, fonts, and border radii are defined as CSS variables in `src/styles/globals.css` and mapped in `tailwind.config.js`:

- `--color-bg`, `--color-surface`, `--color-elevated`, `--color-border`
- `--color-accent`, `--color-accent-hover`, `--color-secondary`
- `--color-text`, `--color-text-muted`
- `--font-heading`, `--font-body`

A `[data-theme='light']` token block is included in `src/styles/globals.css` if you wish to enable light mode later.

## Replacing ImageKit Placeholders

All image URLs live in `src/config/images.js`:

1. Replace `IMAGEKIT_BASE` (`https://ik.imagekit.io/YOUR_IMAGEKIT_ID`) with your ImageKit endpoint.
2. Update the paths inside `IMAGES` to match your uploaded assets.
3. Use `ikUrl(url, { w, h, q })` to apply ImageKit transformation parameters.
4. Also update the `og:image` meta tag in `index.html`.

## Editing Content & Data

All copy is separated from JSX in `src/data/`:

- `navLinks.js` — Top navigation links
- `stats.js` — Animated counter metrics
- `events.js` — Competitions, workshops, and modal guidelines
- `schedule.js` — Day 1 & Day 2 timeline items
- `speakers.js` — Keynote speakers and social links
- `sponsors.js` — Tiered sponsor logos
- `gallery.js` — Past edition photos
- `testimonials.js` — Quotes carousel
- `faqs.js` — Accordion items
- `team.js` — Organizing committee grouped by role

## Deploying to Vercel

1. Push this repository to GitHub/GitLab.
2. Import the project in [Vercel](https://vercel.com).
3. Framework preset: **Vite** (Build command: `npm run build`, Output directory: `dist`).
4. Deploy.
