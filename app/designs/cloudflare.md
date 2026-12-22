# DESIGN.md: cloudflare

## Website
https://www.cloudflare.com/

## Overview
Cloudflare's design system focuses on reliability, security, and developer experience. The design language reflects Cloudflare's mission to help build a better internet.

## Design Principles

### Security-First Mindset
- Visual design reinforces trust and safety
- Clear communication of security states and warnings
- Consistent patterns that reduce user error

### Reliability by Design
- Stable, predictable interaction patterns
- Clear loading and error states
- Graceful degradation when services are unavailable

### Developer Experience
- Consistent component APIs and behaviors
- Comprehensive documentation and examples
- Focus on reducing cognitive load for developers

## Color System

### Primary Palette
- **Cloud Blue**: `#0f62fe` - Primary brand color, used for links, primary actions
- **Cloud Gray**: `#26272b` - Dark mode background, primary text
- **Cloud Light**: `#fafbfc` - Light mode background
- **Alert Orange**: `#f89e1e` - Warnings and important notifications
- **Alert Red**: `#e62828` - Errors and destructive actions

### Color Usage
- Primary actions: Cloud Blue
- Destructive/alert actions: Alert Red
- Warnings: Alert Orange
- Success: implied green tones
- Backgrounds: Cloud Light (light), Cloud Gray (dark)
- Text: Cloud Gray (primary), muted grays for secondary text

## Layout & Spacing

- **40px base grid** - Many spacings are multiples of 40px
- **Header height**: 64px
- **Card padding**: consistent vertical rhythm
- **Maximum width**: 1280px for content areas
- **Horizontal spacing**: 16px-48px between elements

## Typography

- **System font stack** - Optimal rendering across platforms
- **Headings**: Clear hierarchy with appropriate sizes
- **Monospace**: Used for code and terminal-like interfaces
- **Size scale**: 12px-40px range for most UI text
- **Line height**: 1.5 for body text, variable for headings

## Component Categories

### Infrastructure Components

- **Page** - Full-page layout with header/content/footer
- **Layout** - Structured page composition
- **Card** - Content container with elevated appearance

### Navigation

- **Navbar** - Top navigation bar with branding and links
- **Breadcrumb** - Path navigation
- **Pagination** - Content pagination

### Data Entry

- **Input** - Text input with clear icons and validation states
- **Select** - Searchable dropdown
- **Checkbox** - Binary selection with clear visual state
- **Radio** - Option selection from mutually exclusive choices

### Data Display

- **Table** - Data tables with sorting, filtering, pagination
- **Alert** - Inline and banner alert messages
- **Modal** - Centered dialog for important actions

### Feedback

- **Progress** - Loading indicators
- **Tooltip** - Hover/focus helper text
- **Notification** - System-level messages

## Dark Mode

- Supports `prefers-color-scheme` media query
- Color tokens switch between light/dark variants
- Manual toggle available in account settings
- Consistent color palette across modes

## Responsive Design

- Mobile-first breakpoint strategy
- Breakpoints: sm (640px), md (768px), lg (1024px), xl (1280px)
- Navigation collapses to hamburger menu on mobile
- Grid adapts from 12 columns to full width

## Accessibility

- Color contrast: minimum AA throughout
- Focus indicators on all interactive elements
- Keyboard-navigable menus and dialogs
- Screen reader friendly error messages
- Reduced motion preference respected

## Implementation

- Built with React and TypeScript
- CSS modules or styled-components for styling
- Components are independently versioned
- Comprehensive test coverage
- Regular design system updates aligned with product changes
