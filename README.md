# MAISON SÉLÈNE — Haute Joaillerie

> **Hackathon UI Design Submission** · Nocturnal luxury jewellery showcase built around editorial typography, tactile micro-interactions, GSAP/Lenis motion choreography, and a real-time Three.js 3D Ring Atelier.

**Live Production Demo:** https://maison-selene-tau.vercel.app/  
**Creator:** Mehul Chinna Swami · `mehulswami2006@gmail.com`

---

## Design Vision & Aesthetic Direction

Maison Sélène explores high-jewellery digital storytelling as an exercise in **nocturnal quietude and architectural precision**:

- **Dual Constant Surfaces — Obsidian (`#0b0a0c`) & Warm Travertine Ivory (`#f6f1e7`)** selectable via the top navigation toggle (`Obsidian` / `Ivory`, persisted in `localStorage`) across every section, navigation bar, drawer, and modal—accented with warm champagne gold / antique bronze (`#c9a76d` / `#8f6e39`), blush rose gold (`#cfa093` / `#a96d5e`), and subtle radial lighting.
- **Self-Hosted Editorial Typography** bundled via `@fontsource` so rendering stays consistent across environments without external font delays:
  - `Cormorant Garamond` (light & italic display headlines)
  - `Manrope` (tracked uppercase micro-labels & technical UI copy)
  - `Pinyon Script` (atelier signature flourishes)
- **Curated Editorial Photography** stored locally in `public/images/` with an automated build fallback pipeline (`scripts/ensure-images.mjs` + `handleImageFallback`).

---

## Key UI & Animation Highlights

1. **Entrance Curtain & Ambient Chrome**
   - Animated octagonal Place Vendôme crest curtain (`PreloaderCurtain.tsx`) with skip control.
   - Non-obscuring custom dual cursor (`CustomCursor.tsx`) featuring a `mix-blend-mode: difference` core dot, lagging orbital ring, and floating micro-tags beneath the pointer (`EXPLORE`, `DISCOVER`, `INSPECT`, `ORBIT`, `SALON`, `TRAY`).
   - Top `2px` champagne-to-rose scroll progress hairline, subtle SVG fractal-noise film grain overlay, and a procedural **Web Audio API Soundscape** toggle (`AmbientChrome.tsx`).

2. **Hero & Motion Choreography**
   - **Lenis** smooth inertia scrolling synchronized with **GSAP `ScrollTrigger`**.
   - Masked baseline clip-path headline reveals with continuous metallic shimmer on italic serif accents (`HeroSection.tsx`).
   - Celestial dust particle `<canvas>`, frosted architectural glass columns, mouse-driven radial spotlight, 3D perspective plate tilt, L-shaped corner reticles, and diagonal glass sheen sweeps.

3. **Editorial Showcase Sections**
   - **Marquee Band**: Infinite-scroll champagne & rose-gold luxury craft ticker (`MarqueeBand.tsx`, pauses on hover).
   - **01 / Curated Chapters**: Staggered 3-column chapter cards opening a 50/50 split narrative modal (`CuratedChapters.tsx`).
   - **02 / Signature Creations**: Filterable collection (`All`, `Colliers`, `Rings`, `Earrings`) with quick-save actions to the Curated Tray and detailed provenance modals (`SignaturePieces.tsx`).
   - **04 / Savoir-Faire**: Sticky goldsmith bench showcase paired with 4-stage craft cards (`SavoirFaireSection.tsx`).
   - **05 / Maison Manifesto**: Scroll-scrubbed word-by-word illumination over a parallax atelier backdrop (`ManifestoSection.tsx`).
   - **06 / Private Patrons & 07 / Private Correspondence**: Interactive patron testimonial carousel, dispatch signup, and giant stroked `MAISON SÉLÈNE` footer wordmark (`PatronsSection.tsx`, `CorrespondenceFooter.tsx`).

4. **03 / The Digital Atelier — Interactive 3D Ring Studio (`Atelier3DStudio.tsx`)**
   - Real-time **Three.js** WebGL PBR configurator using `RoomEnvironment` studio reflections and custom faceted crown/pavilion gemstone geometry.
   - Interactive controls for **Precious Metal** (`18K Champagne Gold`, `18K Rose Vermeil`, `Satin Platinum`, `Blackened Rhodium`), **Center Gemstone** (`D-IF White Diamond`, `Colombian Emerald`, `Pigeon-Blood Ruby`, `Midnight Sapphire`), **Setting Cut** (`Halo Pavé` vs `Solitaire`), **Illumination** (`Candlelit Salon`, `Parisian Daylight`, `Nocturne Rim`), **Camera Presets** (`3/4 Atelier`, `Crown Macro`, `Profile`), and **Inner Band Engraving**.
   - Scroll-safe `OrbitControls` (`enableZoom = false` with explicit zoom controls) so page scrolling never gets trapped over the 3D canvas, plus `IntersectionObserver` pausing when offscreen.

5. **Interactive Concierge Overlays (`Overlays.tsx`)**
   - Full-screen **Archive Search** (`Escape`-dismissible) with instant filtering by title, chapter, metal, or gemstone.
   - **Curated Tray** slide-over drawer with live estimated valuation and item management.
   - **Private Salon** booking modal that automatically attaches the active 3D ring specification and Curated Tray items.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | React 19 + TypeScript 5.7 |
| Build Tool | Vite 6 |
| Styling | Tailwind CSS v4 + Custom Keyframes |
| 3D WebGL | Three.js (`OrbitControls`, `RoomEnvironment`) |
| Animations | GSAP (`ScrollTrigger`) + Lenis Smooth Scroll |
| Fonts | `@fontsource/cormorant-garamond`, `@fontsource/manrope`, `@fontsource/pinyon-script` |
| Icons | Lucide React + Custom SVG Crests |
| Deployment | Vercel (`vercel.json`) |

---

## Project Structure

```text
maison-selene/
├── public/images/              # 12 curated luxury jewellery & atelier photographs
├── scripts/ensure-images.mjs   # Build-time asset check/download helper
├── src/
│   ├── components/
│   │   ├── AdaptiveNavbar.tsx
│   │   ├── AmbientChrome.tsx
│   │   ├── Atelier3DStudio.tsx
│   │   ├── CorrespondenceFooter.tsx
│   │   ├── CuratedChapters.tsx
│   │   ├── CustomCursor.tsx
│   │   ├── HeroSection.tsx
│   │   ├── ManifestoSection.tsx
│   │   ├── MarqueeBand.tsx
│   │   ├── Overlays.tsx
│   │   ├── PatronsSection.tsx
│   │   ├── PreloaderCurtain.tsx
│   │   ├── SavoirFaireSection.tsx
│   │   └── SignaturePieces.tsx
│   ├── data/collections.ts     # Chapters, signature pieces, craft stages, patron quotes
│   ├── App.tsx
│   ├── index.css               # Design tokens, metallic shimmer, button wipes, reticles
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
├── vercel.json
└── vite.config.ts
```

---

## Getting Started Locally

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build production bundle
npm run build

# Preview production bundle
npm run preview
```
