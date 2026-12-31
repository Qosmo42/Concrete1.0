---
name: astra-motion-check
description: Inspect and refine 2D/3D animations, CSS transitions, WebGL, or Blender scenes frame by frame with GPT-6.3 Astra.
---

# Astra Motion Check

When building or debugging code-driven animations:

1. **Describe physical motion, not buzzwords.** Specify easing, weight, contact points, and timing in milliseconds or frame numbers.
2. **Check frame-to-frame continuity.** Inspect sequential rendered frames (or use `video_read` on a screen capture) to catch teleporting elements, layout shifts, or sliding contact points.
3. **Respect `prefers-reduced-motion`.** Always provide a calm fallback for motion-sensitive users.
4. **Keep 60fps discipline.** Animate compositor-only properties (`transform`, `opacity`) rather than triggering layout thrash (`top`, `left`, `width`, `height`).
