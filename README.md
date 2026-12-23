# Maison Sorel — Interior Design Studio

A minimal, warm and editorial website for an interior designer.
Built with **Next.js 16 (App Router)**, **Tailwind CSS v4** and **TypeScript**.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000

Production build: `npm run build` then `npm start`.

## Routes

| Route                 | Page                                              |
| --------------------- | ------------------------------------------------- |
| `/`                   | Home: hero, story, selected works, materials, process |
| `/projects`           | Portfolio with category filter                    |
| `/projects/[slug]`    | Project case study (6 projects, statically built) |
| `/services`           | Services, process and FAQ                         |
| `/studio`             | About, principles and team                        |
| `/journal`            | Blog list                                         |
| `/journal/[slug]`     | Article                                           |
| `/contact`            | Enquiry form and studio details                   |

## Make it yours

- **All text, projects, images and contact details** live in `lib/data.ts`.
- **Colours and fonts** are set at the top of `app/globals.css` (`@theme`).
- Fonts load from Google Fonts via `next/font` (Cormorant Garamond + Manrope).
- Photos are placeholders from Unsplash. If any image fails to load, a warm
  arch illustration shows in its place. Replace them with your own photos
  (put files in `/public` and use paths like `/projects/linden-1.jpg`).

## Contact form

The form in `components/ContactForm.tsx` only shows a thank-you message.
To actually receive enquiries, connect `handleSubmit` to a form service
(Formspree, Resend, etc.) or a Next.js route handler.

## Structure

```
app/            routes (App Router), layout, page transition template
components/     Header, Footer, Frame (image + fallback), Reveal (scroll animation),
                WorksList (cursor-follow preview), ProjectGrid, ContactForm, ...
lib/data.ts     all site content
```
