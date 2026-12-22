# DESIGN.md: ui.shadcn

## Website
https://ui.shadcn.com/

## Overview
ui.shadcn is a design system that provides beautifully designed, accessible components built on Radix UI and Tailwind CSS. It's designed to be easily composable and customizable.

## Design Principles

### Accessibility First
- All components use semantic HTML and ARIA labels where needed
- Keyboard navigation is supported out of the box
- Color contrast meets WCAG AA standards

### Component Composition
- Small, focused components that can be composed together
- Each component has a single responsibility
- Easy to customize via Tailwind utility classes or props

### Progressive Enhancement
- Components work without JavaScript when possible
- Hydrated interactions enhance, not block, the experience
- Fallback states are provided for all interactive elements

## Component Library

### Button
```jsx
import { Button } from "@/components/ui/button";

<Button variant="default">Default</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="destructive">Destructive</Button>
```

### Input
```jsx
import { Input } from "@/components/ui/input";

<Input placeholder="Enter text" />
```

### Dialog
```jsx
import { Dialog } from "@/components/ui/dialog";

<Dialog>
  <DialogTrigger>Open dialog</DialogTrigger>
  <DialogContent>Content</DialogContent>
</Dialog>
```

## Layout & Spacing

- Uses Tailwind CSS configuration with a 4-step spacing scale (0, 1, 2, 3 → 0, 4, 8, 12px)
- Max-width constraints for content area
- Responsive breakpoints: sm (640px), md (768px), lg (1024px), xl (1280px), 2xl (1536px)
- Gap utilities consistent across component layout

## Color System

- Tailwind default color palette extended with custom shades
- Primary: blue-500, Secondary: gray-600, Accent: amber-500
- Neutral palette from slate-50 to slate-900
- Color variables respect system preference (light/dark mode)

## Typography

- Font family: Inter as default, with system UI fallback
- Scale: sm (0.875rem), base (1rem), lg (1.125rem), xl (1.25rem), 2xl (1.5rem)
- Line height: relaxed for readability (1.5-1.75 depending on size)
- Headings use incremental scale with proper hierarchy

## Dark Mode

- Prefers-color-scheme media query for automatic dark mode
- Tailwind `dark:` variant for manual overrides
- Color palette extends to dark mode with appropriate contrast

## Implementation Notes

- All components are built on [Radix UI](https://www.radix-ui.com/) primitives
- Tailwind CSS just-in-time mode for zero bloat
- Components are framework-agnostic - can be used with React, Vue, or vanilla JS
- TypeScript types provided for all components
- Tested with Jest and React Testing Library

## Accessibility Checklist

- [ ] Focus visible on all interactive elements
- [ ] ARIA labels where semantic HTML is insufficient
- [ ] Keyboard operable (no mouse-only interactions)
- [ ] Color contrast: minimum AA for text, AAA for large text
- [ ] Reduced motion support
- [ ] Screen reader compatible markup
