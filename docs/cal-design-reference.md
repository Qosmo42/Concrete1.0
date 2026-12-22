# Cal.com Design System Analysis

> Source: https://cal.com/  
> Measured: May 16, 2026  
> Analysis by DesignMD

---

## 1. Visual Theme & Atmosphere

Cal.com's design system is built on a foundation of utilitarian clarity and typographic confidence. The aesthetic is starkly monochrome, using a constrained palette of black, white, and grays to create a focused, product-centric experience. There is a deliberate absence of decorative color, which places emphasis squarely on the content, UI components, and the distinctive heading font. The atmosphere is functional and direct, communicating efficiency and trustworthiness without superfluous design elements.

The signature visual element is the high-contrast typography, pairing the geometric, slightly condensed "Cal Sans" for large headings with a neutral sans-serif for body text. This creates a strong hierarchy and brand voice. Layouts are open and structured with generous whitespace, using soft shadows and subtle borders to lift interactive elements like cards and buttons off the page. The design feels less like a marketing site and more like a well-crafted application, prioritizing usability and legibility above all else. No significant motion or gradients are detected; the focus is on a static, stable, and predictable user interface.

### Key Characteristics

- **Monochrome Palette:** A strict palette of `#ffffff`, `#000000`, and a few grays like `#f4f4f4` and `#898989` defines the entire interface.
- **Typographic Contrast:** Bold, expressive "Cal Sans" headings (at sizes like `48px` and `64px`) are paired with clean, readable sans-serif body copy.
- **Functional Minimalism:** The design avoids ornamentation, focusing on clear presentation of UI elements and product features.
- **Card-Based UI:** Content is organized into cards with soft `12px` border-radii and subtle `rgba(36, 36, 36, 0.05) 0px 4px 8px 0px` shadows.
- **Generous Whitespace:** Ample padding and margins are used to separate sections and elements, preventing a cluttered feel.
- **Subtle Depth:** Elevation is used sparingly to distinguish interactive layers, primarily through soft box-shadows rather than color changes.
- **Iconography as Utility:** Icons are simple, filled, and monochrome, serving purely functional roles within UI mockups and feature lists.

## 2. Color Palette & Roles

### Primary

- **Black (#000000 / #242424)** — The primary action color, used for all main call-to-action buttons, primary text, and the brand logo.

### Neutral Scale

- **Text (#292929)** — The standard color for most body copy and component text, offering high contrast on white backgrounds.
- **Text Secondary (#898989)** — Used for secondary information, captions, and placeholder text to de-emphasize it from primary content.
- **Background (#ffffff)** — The primary background for the entire site and the surface color for most cards and containers.
- **Background Off-White (#f4f4f4)** — A subtle off-white used for larger page sections to create a gentle distinction from the pure white cards.

### Surface & Borders

- **Border Subtle (#e5e7eb)** — A light gray used for borders on cards, inputs, and dividers.
- **Surface Muted (#e0e0e0)** — Used as a background for interactive elements like selected dates in the calendar UI.

## 3. Typography Rules

- **Font Family**:
  - **Headings**: `Cal Sans`, `Cal Sans UI Variable Light`, `sans-serif`
  - **Body**: `Inter`, `sans-serif`
  - **Monospace**: `monospace`

- **Hierarchy**:

| Role       | Font       | Size | Weight | Line Height | Letter Spacing | Notes                                    |
| :--------- | :--------- | :--- | :----- | :---------- | :------------- | :--------------------------------------- |
| Display    | Cal Sans   | 64px | 400    | 1.2         | Normal         | Reserved for the main page hero heading. |
| H1         | Cal Sans   | 48px | 400    | 1.2         | Normal         | Primary section headings.                |
| H2         | Cal Sans   | 24px | 400    | 1.3         | -0.2px         | Sub-section headings.                    |
| H3         | sans-serif | 20px | 500    | 1.4         | Normal         | Card titles and minor headings.          |
| H4         | sans-serif | 18px | 500    | 1.4         | -0.2px         | Emphasized text or small titles.         |
| Body       | sans-serif | 16px | 400    | 1.5         | Normal         | Default body text for paragraphs.        |
| Body Small | sans-serif | 14px | 400    | 1.5         | Normal         | Secondary text, descriptions.            |
| Caption    | sans-serif | 12px | 400    | 1.5         | Normal         | UI labels, legal text, metadata.         |

- **Principles**:
  - **High Contrast Hierarchy**: A clear distinction is made between the expressive `Cal Sans` for grabbing attention in headings and the neutral `sans-serif` for readable body copy.
  - **Limited Weights**: The system primarily relies on `400` (Regular) and `500` (Medium) weights, avoiding thin or extra-bold styles for a consistent, clean look.
  - **Readability First**: Line heights are generous (1.5 for body text) to ensure paragraphs are easy to read, even in long-form content.
  - **Variable Font Usage**: The detection of `Cal Sans UI Variable Light` with a `300` weight suggests the use of variable font features for fine-tuned typographic control in specific contexts.

## 4. Component Stylings

### Buttons

The system uses high-contrast, clear buttons. Primary actions are solid black, while secondary actions are light gray or white. Hover states are subtle, typically involving a slight change in background color or opacity.

#### Primary Button

Used for the most important actions, like "Get started" or "Sign up".

```css
.btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 12px 24px;
  font-size: 14px;
  font-weight: 500;
  color: #ffffff;
  background-color: #000000;
  border: 1px solid #000000;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.2s ease;
}

.btn-primary:hover {
  background-color: #292929;
}

.btn-primary:disabled {
  background-color: #898989;
  cursor: not-allowed;
}
```

<details>
<summary>Secondary Button</summary>

Used for less critical actions, often paired with a primary button.

```css
.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 12px 24px;
  font-size: 14px;
  font-weight: 500;
  color: #000000;
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.2s ease;
}

.btn-secondary:hover {
  background-color: #f4f4f4;
}

.btn-secondary:disabled {
  color: #898989;
  background-color: #f4f4f4;
  cursor: not-allowed;
}
```

</details>
### Cards & Containers
Cards are the primary method for grouping content. They are clean, with generous padding, soft corners, and a subtle shadow to lift them from the background.

```css
.card {
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 24px;
  box-shadow: rgba(36, 36, 36, 0.05) 0px 4px 8px 0px;
}

.card-testimonial {
  background-color: #f4f4f4;
  border: none;
  border-radius: 12px;
  padding: 20px;
}
```

### Inputs & Forms

Form elements are clean and minimal, with clear states for focus and interaction.

```css
.form-label {
  display: block;
  font-size: 14px;
  font-weight: 500;
  color: #292929;
  margin-bottom: 8px;
}

.text-input {
  width: 100%;
  padding: 10px 14px;
  font-size: 14px;
  color: #101010;
  background-color: #ffffff;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.text-input::placeholder {
  color: #898989;
}

.text-input:focus {
  outline: none;
  border-color: #292929;
  box-shadow: 0 0 0 2px rgba(41, 41, 41, 0.2);
}
```

### Navigation

The main navigation is simple and uncluttered, prioritizing key user actions.

```css
.nav-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24px 0;
  background-color: #ffffff;
}

.nav-link {
  font-size: 14px;
  font-weight: 500;
  color: #292929;
  text-decoration: none;
  padding: 8px 12px;
  transition: color 0.2s ease;
}

.nav-link:hover {
  color: #000000;
}
```

### Links

Standard text links are understated, relying on context and subtle cues rather than color.

```css
.link {
  color: #101010;
  text-decoration: none;
  border-bottom: 1px solid #e0e0e0;
  transition: border-color 0.2s ease;
}

.link:hover {
  border-bottom-color: #101010;
}
```

### Badges

Badges are used to tag items or display status, using a muted background and pill shape.

```css
.badge {
  display: inline-block;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 500;
  color: #292929;
  background-color: #f4f4f4;
  border-radius: 100px;
}
```

## 5. Layout Principles

- **Spacing System**: The system is based on a 4px unit. The primary scale is: `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`, `96px`.
  - **Usage Context**:
    - `4px`: Micro-spacing, icon-to-text gaps.
    - `8px`: Gaps between related inline elements, small component padding.
    - `12px`: Padding for smaller components like buttons and badges.
    - `16px`: Standard paragraph margins.
    - `24px`: Standard padding for cards and containers.
    - `32px`: Gaps between distinct components or cards.
    - `48px`: Gaps between larger content sections.
    - `96px`: Vertical padding for major page sections.

- **Grid & Container**:
  _Note: container widths and column counts are not extracted from the source. The values below are reasonable defaults inferred from the visible layout density._
  - **Max Width**: `1200px`
  - **Columns**: 12
  - **Gutter**: `24px`
  - **Section Padding**: `96px` (vertical), `24px` (horizontal)

- **Whitespace Philosophy**: Whitespace is a primary design tool. It is used generously to create a calm, organized, and focused user experience. Large margins between sections guide the user's eye, and consistent internal padding within components establishes a predictable rhythm.

- **Border Radius Scale**:
  - `100px`: Pill-shaped elements like badges.
  - `29px`: (Inferred) Avatars or specific circular UI elements.
  - `12px`: The default radius for larger containers and cards.
  - `8px`: The default radius for buttons and inputs.
  - `4px`: For small, nested elements like tags or date markers.

## 6. Depth & Elevation

Depth is applied subtly to create a clear hierarchy of layers. Shadows are soft and diffuse, suggesting elevation without being visually heavy. The z-index values provide a clear stacking order for interactive elements.

| Level  | Treatment                                                                                    | Use                                               |
| :----- | :------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| z-0    | `box-shadow: none;`                                                                          | Base page background, flat text.                  |
| z-1    | `box-shadow: rgba(36, 36, 36, 0.05) 0px 4px 8px 0px;`                                        | Default state for cards and interactive panels.   |
| z-2    | `box-shadow: rgba(36, 36, 36, 0.7) 0px 1px 5px -4px, rgba(36, 36, 36, 0.1) 0px 4px 8px 0px;` | Hovered cards, active UI elements.                |
| z-3    | _(As z-2 with higher z-index)_                                                               | Dropdown menus, tooltips.                         |
| z-4+   | _(As z-2 with higher z-index)_                                                               | Modals, pop-overs, critical overlays.             |
| z-9999 | _(As z-2 with higher z-index)_                                                               | System-level elements like banners or installers. |

### Shadow Philosophy

Shadows are used functionally, not decoratively. Their purpose is to signal that an element is interactive or sits on a layer above the main content. The standard shadow is a single, soft, gray shadow that provides just enough depth to lift a card off the `#f4f4f4` or `#ffffff` background. Heavier shadows are reserved for transient elements like modals to draw user focus.

## 7. Do's and Don'ts

### Do

- Use `Cal Sans` for all headings `24px` or larger.
- Use `#000000` or `#242424` for all Primary Buttons.
- Apply a `12px` border-radius to all primary content Cards.
- Use the spacing scale: `8px`, `16px`, `24px`, `32px`, `48px`, `96px`.
- Ensure all body text is `#292929` or darker on `#ffffff` backgrounds.
- Use `#898989` only for secondary or placeholder text.
- Use `100px` border-radius for pill-shaped Badges.
- Apply the standard `rgba(36, 36, 36, 0.05) 0px 4px 8px 0px` shadow to Cards.
- Keep form inputs clean with a `1px` `#e0e0e0` border.
- Use `sans-serif` at `16px` with a `1.5` line-height for all paragraphs.

### Don't

- Never use colors outside the provided monochrome palette for UI.
- Don't use a border-radius other than `8px` or `12px` on major components.
- Never use `Cal Sans` for body copy smaller than `24px`.
- Don't introduce spacing values like `18px` or `30px`.
- Never put `#898989` text on an `#e5e7eb` background; its contrast fails.
- Don't apply shadows to static, non-interactive text blocks.
- Don't use a font-weight other than `400` or `500` for body text.
- Avoid borders thicker than `1px` on inputs and cards.
- Don't use underlined links; use a bottom border on `.link` components instead.
- Never use a shadow heavier than `rgba(36, 36, 36, 0.1) 0px 4px 8px 0px` on static cards.

## 8. Responsive Behavior

- **Breakpoints**:

| Breakpoint Name | Width          | Key Changes                                                                                                        |
| :-------------- | :------------- | :----------------------------------------------------------------------------------------------------------------- |
| Mobile          | < 809px        | Single-column layout. Navigation collapses to a hamburger menu. Font sizes decrease. Padding is reduced to `24px`. |
| Tablet          | 810px - 1199px | Two or three-column layouts become possible. Full navigation bar is restored. Card grids reflow.                   |
| Desktop         | > 1200px       | Full width layout within the `1200px` max-width container. Multi-column layouts are standard.                      |

- **Touch Targets**:
  - All buttons and interactive elements must have a minimum height of `44px`.
  - Ensure at least `8px` of space between tappable elements.

- **Collapsing Strategy**:
  - **Navigation**: The top-level links collapse into a hamburger menu icon on mobile. The "Get started" CTA remains visible.
  - **Cards**: Card grids stack vertically into a single column on mobile.
  - **Typography**: `Display` and `H1` font sizes are reduced on mobile to prevent overflow and maintain hierarchy.
  - **Padding**: Section padding is reduced from `96px` to `48px` on mobile. Card padding is reduced from `24px` to `20px`.
  - **Forms**: Inputs take up the full width of the container on mobile.

## 9. Agent Prompt Guide

- **Quick Color Reference**:
  - **Primary Action / Text**: `#000000`
  - **Secondary Text**: `#898989`
  - **Background**: `#ffffff`
  - **Off-White Background**: `#f4f4f4`
  - **Borders**: `#e5e7eb`

- **Iteration Guide**:
  1.  **CTAs**: Always use the Primary Button style: `background-color: #000000`, `color: #ffffff`, `border-radius: 8px`.
  2.  **Headings**: Use `Cal Sans` for anything `24px` or larger. Use `sans-serif` for everything else.
  3.  **Body Text**: Default to `16px` `sans-serif` at `400` weight with `1.5` line height.
  4.  **Spacing**: Use values from the 4px scale: `4, 8, 12, 16, 24, 32, 48, 96`. Default gap between cards is `32px`.
  5.  **Borders**: Use `12px` radius for cards, `8px` for buttons/inputs.
  6.  **Cards**: Default card is `background: #ffffff`, `padding: 24px`, `border-radius: 12px`, with the standard soft shadow.
  7.  **Shadows**: Use `rgba(36, 36, 36, 0.05) 0px 4px 8px 0px` for all static cards.
  8.  **Inputs**: Use a `1px` `#e0e0e0` border and an `8px` border-radius.
  9.  **Contrast**: Never use `#898989` text on light gray backgrounds like `#e5e7eb`.
  10. **Mobile**: Below `809px`, stack all grids into a single column and reduce section padding to `48px`.
  11. **Color**: Do not introduce new colors. Stick to the monochrome palette.
