---
name: de-slopify-designs
description: Create product-specific, intentional interfaces instead of generic AI templates for UI, UX, visual design, frontend polish, and design review; prefer clear hierarchy, purposeful details, real content, and accessible interactions over decorative defaults.
license: MIT
metadata: {audience: designers-and-developers, origin: custom}
---

# De-slopify designs

For UI, UX flow, landing page, dashboard, component, visual system.

## Goal
Designed for this product, users, content—not a generic AI template.

## Before implementation
1. Identify product, users, task, content hierarchy.
2. Inspect existing visual language before new patterns.
3. Unfamiliar/complex: research GitHub open-source projects first; compare approaches, architecture, licenses, trade-offs; pick best fit over reinventing wheel.
4. Prefer smallest coherent design system solving task.

## Design rules
- Every visual choice has a job; drop decoration not improving comprehension, trust, navigation, delight.
- Hierarchy before ornament: clear headings, readable body, meaningful grouping, obvious primary actions.
- Real product language/content; no vague marketing copy or placeholder cards.
- Avoid default AI aesthetics unless product calls for them: excessive gradients, glow, glassmorphism, giant rounded cards, arbitrary pills, neon accents, decorative blobs, uniform dashboard grids.
- No icons, badges, animations, charts, empty states just to look complete.
- Typography, spacing, color, borders, radius, motion = one consistent system; fewer deliberate values beat many arbitrary ones.
- Intentional responsive behavior; don't merely stack desktop columns on mobile.
- Accessibility: semantic structure, keyboard navigation, visible focus, readable contrast, useful labels, reduced-motion support, touch targets.
- Reuse existing components/conventions before new ones.

## Review before finishing
At realistic content lengths + relevant viewport sizes, ask:
1. New user tells screen purpose within seconds?
2. Primary action obvious without competing decoration?
3. Product-specific details rather than generic template?
4. Spacing/typography consistent, easy to scan?
5. Anything only because AI designs commonly include it?
6. Usable with long text, empty data, errors, keyboard input, narrow screens?
7. Existing project patterns reused where appropriate?

Remove failures. Finished design: quieter, clearer, more specific—not merely more decorated.

## Source
Inspired by "How to de-slopify your designs" (UX Collective): https://uxdesign.cc/how-to-de-slopify-your-designs-4c40c57c1dc9

## Scope
Guides design decisions; no required framework, component library, icon set, CSS methodology.
