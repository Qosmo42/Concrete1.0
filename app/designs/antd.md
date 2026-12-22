# DESIGN.md: antd

## Website
https://ant.design/index-cn

## Overview
Ant Design (antd) is a design system and UI framework implemented for React. It provides a complete set of high-quality components and demos for enterprise-level products.

## Design Principles

### Ant Design Core Values

1. **Natural** - Elements follow natural reading patterns and spatial relationships
2. **Certain** - Clear visual hierarchy and predictable interactions
3. **Meaningful** - Every element serves a purpose and conveys intent
4. **Clear** - Unambiguous visual communication, minimal cognitive load

### Design Token System

Ant Design uses a comprehensive token system that includes:

- **Color tokens** - 10 primary colors with light/dark shades, grays, and semantic colors (success, warning, error)
- **Typography tokens** - Font families, sizes, line heights, weights across 6 levels
- **Spacing tokens** - 8-point grid system: 0, 4, 8, 12, 16, 24, 32, 48 pixels
- **Border radius tokens** - 0, 2, 4, 8, 16 pixels for different element types
- **Shadow tokens** - Elevation shadows with 8 levels (0-7)

## Component Library Overview

### General Components

- **Button** - Primary, dashed, text variants with loading state
- **Icon** - SVG-based icon component with customizable size and color
- **Typography** - Heading, paragraph, markup rendering

### Layout Components

- **Grid** - 24-column responsive grid system
- **Row/Col** - Flexible layout helpers
- **Container** - Centered content container with max-width

### Navigation

- **Menu** - Horizontal/vertical navigation with submenus
- **Breadcrumb** - Trail navigation for hierarchical paths
- **Pagination** - Page navigation with prev/next

### Data Entry

- **Input** - Text, password, number, search inputs with validation
- **Select** - Single and multiple selection with search
- **Rate** - Rating component with half-star support

### Feedback

- **Alert** - Dismissable and persistent alert messages
- **Message** - Toast notifications
- **Modal** - Modal dialog with various sizes

### Data Display

- **Table** - Feature-rich data table with sorting, filtering, pagination
- **Tree** - Hierarchical data display
- **Progress** - Progress bar with striped and circular modes

## Layout & Spacing

- **8px grid system** - All dimensions multiples of 8 pixels
- **Row gutter**: 24px between columns
- **Column gutter**: 24px between rows
- **Container max-width**: 1280px at lg breakpoint, responsive down

## Color System

### Primary Colors (10 shades each)
- Primary: `#1677ff` (blue-500 equivalent)
- Secondary: `#1890ff`
- Volcano: `#ff5c29`
- Gold: `#fadb14`
- Geekblue: `#2f54eb`

### Grayscale
- **Grey** tokens: `--ant-gray-1` (darkest) to `--ant-gray-9` (lightest)
- **Use cases**: backgrounds, borders, text opacity

### Semantic Colors
- **Success**: `#52c41a`
- **Warning**: `#faad14`
- **Error**: `#f5222d`
- **Info**: `16777215` (blue)

## Dark Mode

- `dark` class on `<html>` or `data-theme="dark"` attribute
- Color tokens automatically adjust via CSS variables
- Manual toggle via theme provider or hook

## TypeScript Support

- Full TypeScript types for all components
- Prop interfaces with reasonable defaults
- Generic types for data display components
- Event handlers properly typed

## Accessibility

- Screen reader friendly markup
- Focus management for modals and dialogs
- Keyboard navigation support
- Color contrast meets WCAG AA
- Reduced motion support

## Performance

- Tree-shakable components
- Lazy loading support
- Minimal CSS output (only used classes)
- Component render performance optimized
