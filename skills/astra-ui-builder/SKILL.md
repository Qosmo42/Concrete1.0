---
name: astra-ui-builder
description: Build clean, responsive frontend interfaces with GPT-6.3 Astra while following the project's existing design system.
---

# Astra UI Builder

GPT-6.3 Astra excels at frontend design when you give it real constraints instead of vague style lectures:

1. **Inspect existing tokens first.** Read the project's CSS variables, Tailwind config, typography, and component primitives before writing markup.
2. **Design for three viewports:** Mobile (375px), tablet (768px), and desktop (1440px) — no horizontal overflow, no clipped controls.
3. **Cover all states:** Loading, empty, error, hover/focus-visible keyboard states, and long text truncation.
4. **Verify visually.** Capture or inspect the rendered result after edits and repeat the exact user flow to confirm layout stability.
