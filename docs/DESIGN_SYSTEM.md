# Design System

The Phase 9.6 festival cover uses a warm paper surface with a purple masthead, local display typography and a static gold strip. The cover and four discipline prints replace the former CSS illustrations on the landing page. Partner logos retain their colors on white surfaces. See [landing page design](LANDING_PAGE_DESIGN.md).

## Direction

The public website uses a light-first Neo-Brutalism and Memphis geometric identity refined with a creative festival editorial rhythm. Expressive type and asymmetric composition remain; warm whitespace, selective borders, and softer workspace surfaces prevent repetitive boxed layouts.

## Tokens

Use the existing centralized Tailwind v4 tokens in `resources/css/app.css`:

| Token         | Value     | Use                                       |
| ------------- | --------- | ----------------------------------------- |
| Anchor Purple | `#5B4B9A` | Primary brand surfaces and links          |
| Deep Purple   | `#37265F` | Main headings, hero/footer backgrounds    |
| Gold          | `#FBB83B` | Primary actions and high-contrast accents |
| Lavender      | `#E6E1F5` | Secondary sections and CTF-adjacent cards |
| Dark Ink      | `#22353B` | Text, borders, and hard shadows           |
| Bright Violet | `#8F1EAE` | Decorative accents                        |
| Airy Blue     | `#B5E8F2` | Secondary decorative surfaces             |
| White         | `#FFFFFF` | Main background and light cards           |

Display typography uses locally configured Archivo Black; body typography uses Plus Jakarta Sans. The public content width is capped at 80rem. Use borders and shadows selectively: public campaign sections may use strong shapes, while forms and management panels favor a fine border, rounded corners, and restrained shadow.

## Components and motifs

Gold, purple, and white buttons use tactile press states. Competition cards map to purple (CTF), gold (Hackathon), lavender (Band), and blue (MLBB), with original CSS geometric shapes and type symbols. The user-provided transparent PLAI logo is paired with the COLLECTIVA wordmark. A vector/optimized version and official usage guidance remain outstanding. No photos are fabricated or downloaded.

## Responsive and accessible behavior

Layouts adapt from a single-column mobile composition to multi-column desktop sections. Decorative details are reduced on narrow screens. The layout includes a skip link, semantic landmarks, visible focus outlines, a button-controlled mobile nav, native `details` FAQ disclosure, text labels for statuses, and `aria-hidden` geometric decoration. Motion is limited to the marquee and short tactile transitions; `prefers-reduced-motion` disables them. Public date formatting uses Indonesian locale and `Asia/Jakarta`.

Color combinations are chosen for legible text (dark ink on light/gold, white on deep purple). Recheck contrast if new brand combinations are introduced. This document is not a formal WCAG audit.

## Participant dashboard

Participant pages use a restrained app shell with desktop sidebar, compact top bar, and collapsible mobile navigation. Light surfaces, subtle borders, and the existing PLAI wordmark support a friendly companion feel. Registration states use the shared Indonesian label mapping and text in addition to semantic color. Settings retain the shared app shell.

## Phase 9.8.1 Four Arenas

Homepage arena cards use the existing purple, gold, lavender, and sky-blue
identity. `ArenaBadge` supplies reusable geometric marks, while `home.css`
contains responsive arena layouts. GSAP motion is progressive enhancement only;
content remains visible without JavaScript and reduced-motion users receive no
decorative loops.

# Administrator interface

The administrator shell uses a distinct deep-purple sidebar, light content area, responsive mobile navigation, visible active links, status flash region, skip link, and readable management forms/tables. It reuses central brand tokens and official PLAI logo. Administrative screens favor clear data and low decoration; publication and review controls retain server authorization. No full accessibility audit is claimed.

# Phase 9.0.1 page system

The public About, FAQ, and Contact pages reuse the public layout, hero treatments, typography, color tokens, and geometric decoration. FAQ interactions use native `<details>/<summary>` controls for keyboard support without adding a dependency. Public navigation marks the current destination, including competition and announcement detail routes.


## Phase 9.8.7

Phase 9.8.7 adds shared motion timing tokens and a festival authentication layout. The public hero uses the owner-supplied mascot artwork.
