# Hussein Abou Rida — portfolio
## Visual identity
Set the work against a continuous midnight sky. The opening uses a custom H monogram, the developer's full name, and a tilted ice giant with a moon. Project imagery takes the foreground after the introduction.

## Color and type
Use #04060F as the ground, #F6F9FF for main text, #B0BDD8 for secondary text and #9FCCFF for directional cues. Space Grotesk carries the large names and section headings, Manrope carries reading and controls, and JetBrains Mono labels small controls and filters. Keep display text at or below 96px with tracking no tighter than -0.04em.

## Composition
Use a centered 1260px reading area with 6vw gutters. The hero uses two columns above 767px. On phones the planet sits below the links. Use a horizontal divider between chapters, a single project preview with its selector, and a contact form that stacks on small screens. Keep all five skills filters accessible.

## Motion
Run the WebGL renderer only when visible. Angular position controls the moon and cloud displacement. Pointer position tilts the disk, scroll moves the camera, and the next project wipes across the previous preview. Use brief easing for interactive states. Preserve a static view for reduced motion, pause and graphics fallback. Controls must remain accessible by keyboard.

## Artwork provenance
The graphics in orbit.ts, Stars.tsx, StillPlanet.tsx, Header.tsx, About.tsx and the contact horizon are locally authored. The three PNGs under public/projects came from Hussein's original portfolio. They show CYVEX, Cybot and Nightfall Snow.
