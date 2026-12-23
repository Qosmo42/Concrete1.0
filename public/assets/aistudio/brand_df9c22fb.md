# Anisa's Hair, Nail & Beauty Salon: Brand Identity & Digital Design System

Technology-agnostic. This document defines identity, direction, layout, type, components and experience. Choose any implementation stack; follow the values consistently.

## 0. Asset Analysis (what the supplied assets tell us)

- **Logo ("Anisa's")**: Black hand-brushed script wordmark with a double cyan swoosh (a bold #009EE0 band over a thinner teal line) running through the letters, a small magenta/purple daisy-like flower dotting the "i", and a grey all-caps sans subtitle "HAIR, NAIL & BEAUTY SALON". It is supplied on a transparent/white canvas. Always render this asset itself. Never retype the wordmark in a font. The Instagram avatar version sits on black; on the website use the white-canvas version only.
- **Instagram portfolio**: Long stiletto and almond nails with rhinestones, 3D flowers, bows and gold foil; soft French tips; hot-pink watercolour "Nails By [Name]" discs used as a recurring prop (Anisa, Melissa, Lee, Erin); sleek straight hair, bouncy curls, glossy bob, burgundy colour, sleek bun; a lash close-up. Photos are phone-shot, mixed lighting, mostly portrait ratios.
- **Google Business**: 4.6★ from 91 reviews, 073 172 8925, No 5, Cache Center, 1 Onyx St, Mayberry Park, Alberton, 1448. Nail photos credited to individual nail techs ("Nails by Dumi"), which shows a multi-specialist salon.
- **Hours shown on Google**: Mon and Sun closed; Tue–Thu 8am–6pm; Fri 8am–6pm; Sat 7am–5pm. Friday and Saturday were flagged "hours might differ" because of Christmas and Boxing Day. Treat Fri/Sat hours as needing owner confirmation and build the hours block so it is easy to edit, with a "Public holiday hours may differ" note.

## 1. Brand Identity & Creative Direction

**Personality**: Warm, lively, neighbourhood-trusted. A beauty counter with a playful edge: confident and talented, never clinical or intimidating. The brush-script logo gives it a handwritten, personal signature, as though each stylist signs their work.

**Desired perception**: A reliable, welcoming local studio in Mayberry Park where real craftsmanship meets fair, transparent pricing and seasonal specials. A team of specialists under one roof.

**Visual aesthetic**: A crisp white canvas that makes the logo and the client photography the stars. Cyan is the structural accent (echoing the swoosh), and magenta is a rare, high-energy punctuation (echoing the flower). Photography carries the colour: pinks, golds, glossy blacks, rich burgundy.

**What "clean" means here**: White and #F6F7F9 bands, hairline dividers, large photos with ample margin, short text blocks. Nothing is airy for its own sake; every gap exists to let nail art and hair finishes be inspected.

**Influences**: The logo's flowing swoosh (use its curve as the only decorative motif, e.g. a single thin cyan curved divider above the footer or hero), Instagram highlights (Nailed it, Hair, Lashes, Specials), and Google Business client work.

**Differentiation**: Lead with local proof (4.6★ / 91 reviews, exact Cache Centre location, direct call/WhatsApp), real work (not stock), and the cyan + magenta + black contrast instead of the beige spa template.

**Avoid**: Cold luxury-spa minimalism; dark neon-club layouts; generic stock portraits; cluttered promo-flyer collages; pastel "pink salon" clichés that ignore the cyan half of the identity.

**Intended website experience**: The visitor lands on a bright hero with the Anisa's logo, a clear one-line promise, a booking/call button, and one strong real photo (stiletto nails or a glossy hair finish). Within one scroll they see the five service areas, real work, review proof, and a clear map/hours block. Everything needed to book is reachable in one tap.

## 2. Brand Voice & Tone

- **Communication style**: Speak directly and warmly like a stylist you already know. Make services, hours, specials and directions to Cache Centre in Mayberry Park effortless to grasp.
- **Tone of content**: Friendly, encouraging and grounded in real results. Pair concise service descriptions with clear calls to call, WhatsApp or visit.
- **Trust, expertise and value**: State verified proof plainly (4.6★, 91 Google reviews, dedicated specialists, seasonal and Men's Month specials). Avoid exaggerated claims ("best in town", "ultimate luxury") and keyword stuffing.

## 3. Colour System

| Role | HEX | Use |
|---|---|---|
| Primary | #009EE0 | Links, active states, focus rings, filter highlights, swoosh-style accents |
| Secondary / Text | #111111 | Headings, body, primary buttons, footer/booking banner |
| Accent | #E6007E | Specials badges, star ratings, one key booking highlight per view |
| Background | #FFFFFF | Main canvas |
| Surface | #F6F7F9 | Alternate section bands, tables, form containers |
| Secondary text | #52565A | Captions, addresses, labels (matches the logo's grey subtitle) |
| Border/divider | #E2E6EA | Hairlines, input outlines |
| Tint, magenta | #FDEAF3 | Limited-time specials badges |
| Tint, cyan | #EAF7FD | Active filters, info callouts |

**Balance**: ~70% light neutral, 20% charcoal (#111111 text, buttons, footer), 10% cyan and magenta combined. Magenta stays rarer than cyan.

**Light/dark**: Pages are light. An optional #111111 footer or booking banner is the only dark section.

**Contrast (WCAG AA minimum)**: #111111 on #FFFFFF/#F6F7F9/#EAF7FD/#FDEAF3; #FFFFFF on #111111 or #E6007E. Do **not** set body-size text in #009EE0 on white (it falls below AA for small text): use #009EE0 for large text, icons, borders and focus rings, and use #111111 text with a cyan underline for links where small. Magenta text (#E6007E) on #FDEAF3 is for short bold badge labels only; verify contrast and enlarge or darken if it fails.

**Section rhythm**: Alternate #FFFFFF and #F6F7F9 bands, no heavy borders between them.

**Photography colour note**: The Instagram "Nails By" discs are hot pink. They sit close to #E6007E, so they harmonise. Do not add any additional pinks, purples or gradients to the UI.

## 4. Typography System

- **Headings**: Plus Jakarta Sans, 600 and 700.
- **Body**: Inter, 400, 500, 600.
- **Micro-accent (optional)**: Caveat or Pacifico, only for rare short phrases (e.g. "Nailed it"). Never for the brand name; never for paragraphs.
- **Hierarchy**: H1 40–52px; H2 28–36px; H3 20–24px; H4 17–18px; H5 15–16px; H6 14px uppercase, +0.06em.
- **Body** 16px/400, line-height 1.6. **Supporting** 13–14px, line-height 1.45 (captions, addresses, hours). **Nav** 14–15px/500. **Buttons** 15px/600, line-height 1.0.
- **Line heights**: Headings 1.12–1.25. **Letter spacing**: Headings −0.025em to −0.01em; body 0; labels +0.06em.

**Personality**: Plus Jakarta Sans is friendly and geometric, so it sits comfortably beside the brush script without competing. Inter keeps prices, hours and addresses highly legible. The script lives in the logo; the type system stays calm so the logo is the one expressive voice.

## 5. Layout & Composition

- **Widths**: Fluid with responsive gutters; 1200px max; 720px for text-heavy blocks (FAQ, story).
- **Section spacing**: 72–96px desktop, 48–64px mobile.
- **Grid**: 12 columns. Hero is an asymmetric 7/5 split (text and CTA left, a real photo right). Featured service blocks are 2-column. Portfolio and reviews use 3 columns. Avoid repeating 4-box rows.
- **Alignment**: Left-aligned editorial flow. Centre only for a standalone hero headline or the final booking call-out.
- **Image-to-text**: ~50/50 in featured services; text-led in service/pricing menus; visual-led in galleries.
- **Responsive**: Multi-column desktop → balanced 2-column tablet → single-column mobile with generous tap targets.
- **Visual rhythm**: Vary section structure deliberately: split hero → service index list with thin dividers → large two-up feature (nails) → mixed-ratio gallery → review strip → specials band on #FDEAF3 tint → location + hours with map. No two consecutive sections share a layout. One thin curved cyan swoosh-style divider may appear once or twice as the signature flourish. Use nothing else decorative.

## 6. Photography & Visual Asset Direction

- **Style**: Authentic, well-lit client work (nails, toes, hair, lashes, waxing, make-up) and real salon moments. The existing photos are phone-shot with mixed quality: use the strongest first, and group weaker ones in the gallery rather than in hero positions.
- **Composition**: Tight on craftsmanship, sheen and detail; keep safe margins around fingertips, hair ends and eyes.
- **Ratios**: 4:5 or 1:1 for nail/lash/hair close-ups; 4:3 or 16:9 for interiors and wide banners. Many source photos are portrait, so default to 4:5.
- **Framing**: Frameless or 12px rounded corners; subtle captions where helpful (e.g. stylist credit such as "Nails by Dumi", service type).
- **Cropping**: Preserve original composition; never stretch or distort; never cut fingertips, eyes, or the logo swoosh. Stiletto nails are long, so avoid square crops that clip the nail tips.
- **Pairing**: Match each service block with real salon work of that category.
- **"Nails By" discs**: These branded pink discs are a lovely recurring motif and show individual specialists. Feature them in the Nails gallery as a "meet the nail team" cue; the disc text must remain fully readable.
- **Gallery**: Filters: All, Nails & Toes, Hair, Lashes, Wax & Make-up. Mixed-ratio (masonry-style) grid with a keyboard-accessible lightbox. Make filter labels honest: only show a category tab if it has real photos.
- **Before/after**: Side-by-side or slider with matching lighting and clear labels, only where genuine pairs exist.
- **Promo graphics**: Men's Month and seasonal flyers go on #FFFFFF, uncropped.
- **Logo on photos**: Never place the logo over busy photography; keep it on white.
- **Prioritise authentic photography over stock imagery.**

## 7. Video & Motion Direction

- **Placement**: Inline service reel strip or a transformation spotlight below the services.
- **Hero**: Default is a static photo + logo for instant load. A subtle muted background loop only if compressed and high resolution.
- **Reels**: Short vertical (9:16) clips of nail detailing, lash application, hair finishes, in a clean card strip with visible play controls and captions. Landscape salon walkthroughs at 16:9.
- **Posters**: Sharp, well-lit frames in the salon palette.
- **Autoplay**: Muted ambient loops only; reels start on user tap with sound controlled by the user.
- **Motion**: Subtle and refined. Ease-out hovers, gentle fade/translate-up entrances, one-time reveals, no parallax or scroll-jacking. Honour reduced-motion settings (replace with instant states). Lazy-load video for mobile performance.

## 8. UI & Component Design Language

- **Buttons**: 48px height (40px compact), 22–24px horizontal padding, 8px radius. Primary: solid #111111, white text. Secondary: 1.5px outline in #111111 or #009EE0. Magenta fills are reserved for one highlighted booking/specials action.
- **Navigation**: Sticky 72px bar; isolated logo left; 4–5 links (Services, Gallery, Specials, Reviews, Visit); one booking CTA. Whisper-soft shadow only when sticky.
- **Mobile menu**: Full-height slide-over with 48px+ targets and quick Call / Directions links.
- **Content containers**: Borderless bands or a single 1px #E2E6EA hairline. Do not box every paragraph.
- **Services menu**: Accessible accordions per category (Nails & Toes, Hair, Waxing, Lashes, Make-up) with service name, short description and price. Only show prices the salon supplies.
- **Forms**: 46px inputs, 1px #E2E6EA border, visible labels, 2px #009EE0 focus ring.
- **Gallery**: 12px gaps, subtle hover zoom, keyboard-accessible lightbox.
- **Badges**: 6px radius tags in #F6F7F9, #EAF7FD or #FDEAF3; magenta text only on the specials tint.
- **Modals**: Soft dark backdrop, centered white sheet, 12px radius, clear close control, Escape to close.
- **Reviews**: Genuine Google review highlights with reviewer names and star ratings, headed by "4.6★ · 91 Google reviews". Use real review text only, never invented.
- **Footer**: #111111 or #F6F7F9. Address (No. 5, Cache Centre, 1 Onyx St, Mayberry Park, Alberton, 1448), phone 073 172 8925, hours, Instagram @anisas_salon, map link.
- **Interactive controls**: Click-to-call, WhatsApp, Directions.
- **Radii**: 6px tags, 8px buttons/inputs, 12px media/modals. **Borders**: 1px #E2E6EA. **Shadows**: flat by default. **Hover**: −2px lift or slight tint/opacity change. **Focus**: always-visible 2px #009EE0 outline. **Transitions**: 150–250ms ease-out.

## 9. Interaction & Experience Principles

- **Navigation**: One-tap jumps to Services, Gallery, Specials, and Visit/Directions.
- **Scrolling**: Natural, no scroll-jacking.
- **Hover**: Immediate, subtle confirmation on links, buttons and gallery items.
- **Gallery**: Instant filtering, smooth lightbox.
- **Transitions/loading**: Clean, instant switches; lazy-loaded media with reserved aspect ratios to prevent layout shift.
- **CTAs**: Booking/calling (073 172 8925) and Google Maps directions always one tap away.
- **Mobile**: Thumb-friendly controls; optional sticky bottom bar (Call / Directions / Book).
- **Hours**: Display open/closed clearly. The salon is closed Sunday and Monday. Include a holiday-hours note.
- **Accessibility**: High contrast, semantic labels, full keyboard navigation, alt text describing each work photo, reduced-motion support.

## 10. Design Tokens & Measurements

- **Containers**: 1200px max / 720px narrow.
- **Section spacing**: 48, 64, 72, 96px.
- **Spacing scale**: 4, 8, 12, 16, 24, 32, 48, 64px.
- **Radii**: 6 (tags), 8 (buttons/inputs), 12 (media/modals), 9999 (avatars/pills only).
- **Buttons**: 48px default, 40px compact. Inputs: 46px.
- **Type scale**: 12, 14, 16, 18, 20, 24, 32, 40, 52px.
- **Grid gaps**: 12 (tight galleries), 24 (standard), 32–48 (split features).
- **Aspect ratios**: 1:1, 4:5, 4:3, 16:9, 9:16.
- **Durations**: 150ms micro, 250ms UI, 400ms reveal.
- **Easing**: cubic-bezier(0.22, 1, 0.36, 1) and ease-out.
- **Breakpoints**: 480, 768, 1024, 1280px.

## 11. Design Principles: Do's & Don'ts

- Do keep strict consistency with #009EE0, #E6007E, #111111 and the isolated "Anisa's" logo.
- Do lead with real local proof and real client photography.
- Do keep the hierarchy: Hero → Services → Portfolio & Reviews → Specials → Location & Hours.
- Do use whitespace so the work can be examined.
- Do keep it fast and mobile-first.
- Don't use generic AI-style or cookie-cutter spa layouts.
- Don't use heavy gradients, neon glows or heavy drop shadows.
- Don't repeat identical card layouts or box every block.
- Don't add decorative extras (confetti, floating stickers, extra shapes).
- Don't crop nails, faces, eyes or logo text.
- Don't write exaggerated or keyword-stuffed copy.
- Don't retype or recolour the logo.
- Don't use dark backgrounds behind the logo; the supplied logo is designed for white.

## 12. Overall Design Direction

The finished website for Anisa's Hair, Nail & Beauty Salon should feel like stepping into a vibrant, well-organised neighbourhood beauty studio in Mayberry Park: crisp and airy on the white canvas, anchored by the black script logo, cyan swoosh and magenta flower, and filled with genuine client results backed by 91 Google reviews. Every visitor should be able to browse Nails & Toes, Hair, Waxing, Lashes and Make-up, check current specials, view real work, and call or get directions to Cache Centre within seconds.
