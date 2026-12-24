# 0006. HeroUI v3 and Tailwind CSS 4 for UI

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

We want accessible, consistent components without building a design system, and styling that's
quick to change. Existing projects already use HeroUI and Tailwind.

## Decision

Use [HeroUI v3](https://heroui.com) components (built on React Aria, so keyboard and screen-reader
support is included) and [Tailwind CSS 4](https://tailwindcss.com) for layout and styling. Use
`.tsx` everywhere with strict TypeScript.

## Alternatives considered

- **shadcn/ui**: popular, but copies component code into the project to maintain.
- **MUI / Chakra**: complete, but heavier and with their own styling systems.
- **HeroUI v2**: what older projects use; v3 drops the provider and Framer Motion and uses
  compound components.

## Consequences

- Components follow v3's compound style (`Card.Header`, `Alert.Title`) and use `onPress`.
- HeroUI links use the app router through `RouterProvider` in `Root.tsx`.
- Upgrading HeroUI majors may require code changes; Dependabot groups minor updates only.
