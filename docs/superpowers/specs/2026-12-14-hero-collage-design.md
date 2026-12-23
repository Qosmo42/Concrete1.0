# Home hero: product collage with motion (short design)

Date: 2026-12-14 · Approved by owner in chat ("ok").

**Why:** the hero felt basic (text + a plain list). The site sells websites and apps, so the best illustration is the studio's own work. No era/vintage styling.

**Approaches:** (a) generated illustration scene with parallax layers — rejected: needs many images and says nothing about the product; (b) fashion-cover page — dropped by owner; (c) **floating collage of real demo screenshots + small UI fragments with intro, scroll-parallax and pointer tilt** — chosen.

**Design**
- Left: eyebrow, H1 "Not ordinary. By design.", lede, two buttons, £29 link (unchanged copy).
- Right (below the text on phones): stage with three device cards using existing `public/shots/` images (browser: essential-hero, dashboard: toy-chest-dashboard, phone: hearth-slice-clean-preview) and floating fragments: "Sample order · £24", "Booking request · Sat 10:30", "Stock low · 3 left", a cursor, and the £59 swing tag (link to prices). No stars, ratings or testimonials. Caption: "Fictional demo screens".
- Motion (GSAP, skipped under prefers-reduced-motion): intro — pieces fly in from scattered positions and settle (~1.3s); scroll — layers move at different speeds and fragments rotate (desktop ≥1024px only); pointer — whole stage tilts in 3D and layers shift by depth (fine pointer, ≥1024px).
- Colours 60/30/10 as before; fonts unchanged (Bricolage display, Hanken body).
- Generated images: none required. Optional later: one frosted-glass ribbon (21:9, transparent) behind the stage.
- The old hanging offers sign is removed; its four offers are already in the lede.

**Left to the builder:** exact card positions per breakpoint; image `sizes`.
