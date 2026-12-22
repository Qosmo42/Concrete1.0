# LifeOS Application Improvement Blueprint
**File:** `PRODUCT_IMPROVEMENT_PLAN.md`  
**Version:** 1.0  
**Status:** Product, UX and engineering improvement plan  
**Scope:** Existing LifeOS repository; responsive web application  
**Design authority:** `DESIGN.md` remains the visual source of truth  
**Non-negotiable:** No purple, violet, lavender, lilac, plum or purple-tinted gradients anywhere in the product.

---

## 1. Executive direction

Improve the existing LifeOS application in place. Do not replace the current stack or rebuild every screen from scratch. Preserve working functionality, Supabase integration, authentication, existing modules and useful components while making the product easier to understand, faster to operate, more consistent, more accessible and more trustworthy.

The product should feel like one coherent personal operating system—not a collection of unrelated dashboards. The experience should help a person answer three questions quickly:

1. What needs my attention now?
2. What is the next useful action?
3. Am I making progress across the areas I care about?

**Product experience target:** calm, focused, dependable, responsive and action-oriented. Premium quality comes from hierarchy, speed, consistency, clear feedback and trustworthy data—not from visual effects or excessive animation.

## 2. Repository review: observed starting point

The following are direct observations from the current repository files reviewed for this plan:

| Area | Current implementation observed | Improvement implication |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4 | Keep the stack; standardize patterns before adding dependencies. |
| Data/auth | Supabase client, Supabase Auth and a central LifeOS context | Preserve existing integration; improve data lifecycle, errors and domain boundaries incrementally. |
| App shell | Shared `ShellLayout` with grouped navigation, search, profile menu and mobile tabs | Refine navigation consistency, active states, search behavior and mobile information architecture. |
| Screens | Dashboard, Tasks, Calendar, Projects, Finance, Habits & Goals, Insights, Notifications and Settings | Improve each module through a shared interaction and state contract. |
| Motion/visuals | Motion animations, ripple layer and a procedural Three.js wisteria canopy in the auth/transition experience | Reduce decorative cost; make motion optional, brief and non-blocking. |
| Design tokens | Existing Fernly/forest-green CSS variables in `src/index.css` | Map the implementation to the exact tokens in `DESIGN.md`; avoid parallel competing palettes. |
| Navigation color | `ShellLayout.tsx` includes a violet `#7c3aed` calendar tab color and a separate pink `#db2777` habits/goals color | Remove the violet value and use semantic design tokens. Audit every route and state for prohibited hues. |
| Data model | Supabase schema includes users' tasks, events, projects, transactions, budgets, accounts, habits and goals | Improve reporting integrity and historical tracking; do not infer historical data from current-state fields. |

This is a source-level review, not a claim that the production app has been run or performance-tested. Confirm every finding against the current branch before implementation.

## 3. Product and UX principles

### 3.1 One coherent workspace
- Use the same page header, spacing, surface, form, table, filter, dialog and feedback patterns across modules.
- Keep global navigation stable; module-specific controls belong inside the page.
- Use consistent language: Task, Event, Project, Transaction, Budget, Habit and Goal.
- Avoid separate visual identities for Finance, Calendar or Habits.

### 3.2 Make the next action obvious
- Every screen has one primary action.
- Put the most useful information before secondary detail.
- Default filters and views should answer the common use case without configuration.
- Reduce repeated navigation for frequent actions with a consistent Quick Add entry point.
- Avoid empty KPI cards, decorative charts and controls that do not perform an action.

### 3.3 Trust before delight
- Never show invented, stale or placeholder information as live user data.
- Show when data is loading, stale, unsaved, queued or unavailable.
- A success toast must only appear after the operation is confirmed or safely queued.
- Explain destructive actions and provide undo when it is safe.
- Never imply bank syncing, reminders or background work unless the relevant service confirms it.

### 3.4 Progressive disclosure
- Keep common fields visible and advanced fields grouped under optional details.
- Show filters in a compact row; move less-used filters into a filter popover on narrow screens.
- Use detail drawers on desktop and full-screen sheets/pages on mobile.
- Keep onboarding short and skippable after required account preferences.

### 3.5 Accessible by default
- Target WCAG 2.2 AA.
- Keyboard access and visible focus are required, not optional polish.
- Never use color alone to convey status, priority, category or chart meaning.
- Respect reduced motion and browser zoom.

## 4. Experience architecture and navigation

### 4.1 Recommended primary navigation

Keep the existing modules, but group them around user intent:

- **Today:** Dashboard / daily overview.
- **Plan:** Tasks, Calendar, Projects.
- **Money:** Finance.
- **Growth:** Habits & Goals.
- **Review:** Insights / Reports.
- **Inbox:** Notifications.
- **Preferences:** Settings and account.

Desktop may show these as grouped sidebar items. Mobile should expose no more than five destinations in the persistent bottom bar; secondary areas belong in a clearly labeled More sheet. Do not hide a frequently used feature behind multiple nested menus.

### 4.2 Shared application shell

Standardize the shell with:
- A predictable page title and short optional description.
- One primary action in the header.
- Global search with a clear keyboard interaction.
- Notifications with unread count and destination.
- Profile menu with account and theme controls.
- Sidebar active state driven by the shared brand token—not per-route hardcoded colors.
- Mobile bottom navigation with consistent icon size, label, active indicator and touch target.
- A single content scroll container and predictable focus/scroll reset on navigation.

### 4.3 Search and Quick Add

**Global search**
- Search tasks, events, projects, transactions, habits and goals.
- Group results by entity type and show useful context (date, status, category).
- Support keyboard navigation, Enter to open, Escape to close and a clear no-results state.
- Debounce remote queries if search becomes server-backed.
- Do not silently truncate results without a “See all results” path.

**Quick Add**
- Provide one consistent entry point from the app shell and Dashboard.
- Actions: task, event, transaction, habit and goal.
- Prefill date/context when opened from Calendar or a relevant module.
- Preserve form input after recoverable errors.
- Prevent duplicate submissions while saving.

## 5. Screen-by-screen improvement plan

### 5.1 Dashboard / Today — highest UX priority

**Goal:** Answer “What matters today?” without scrolling through a wall of metrics.

Recommended order:
1. Greeting, current date and a concise daily context line.
2. Primary action: Add task; secondary quick actions available nearby.
3. Today summary: open priorities, next event, habits due and budget signal—only when real data exists.
4. Two-column desktop content: Today's priorities and agenda as the main area; habits and finance snapshot as supporting panels.
5. Recent activity and weekly trend below the primary work area.

Improvements:
- Make task rows actionable: complete, open details and edit through a clear menu.
- Sort by urgency and relevance, not arbitrary creation order.
- Show overdue items separately and calmly.
- Provide a useful first-run state with real create actions.
- Let users hide/reorder low-value dashboard sections only after the core layout is clear.
- Charts must answer a question and link to their underlying records.

Acceptance:
- A user can identify the next task and next event within a few seconds.
- No metric is presented as meaningful when the user has no underlying records.
- Every quick action works and updates the relevant dashboard section.

### 5.2 Tasks

- Default to a clean list view with sensible grouping (Today, Upcoming, Overdue, Later, Completed).
- Keep search, status, priority and date filters easy to scan.
- Preserve filter state when opening and closing a task detail panel.
- Add a clear empty state, no-results state and recoverable load/save errors.
- Use a completion checkbox with an accessible name and immediate undo.
- Make due date, priority and project visible without overcrowding the row.
- Board view must support keyboard alternatives to drag-and-drop.
- Confirm archive/delete separately; avoid destructive actions in the primary row click target.

### 5.3 Calendar

- Default mobile to agenda view; desktop may default to week or month based on available width.
- Keep Today, previous/next, view switch and Add event consistently positioned.
- Event creation from a date/time slot must prefill the selected time.
- Validate end time, timezone and recurrence.
- Detect overlaps and explain them without silently moving an event.
- Recurring edits must clarify whether they affect one event, future events or the full series.
- Do not claim reminders are delivered unless a configured delivery provider confirms scheduling.

### 5.4 Projects

- Show project name, outcome, due date, status and task completion in a concise overview.
- Provide a focused project detail view with milestones/tasks and recent activity.
- Keep project tasks connected to the main task system; avoid duplicate task sources.
- Support archive separately from delete.
- Empty projects should guide the user to add the first meaningful task or milestone.

### 5.5 Finance

- Lead with period-aware income, expenses and net cash flow.
- Clearly show currency and period in every summary.
- Distinguish manual records from linked accounts.
- Transactions should support search, type, date, category and account filters.
- Use clear amount entry, validation and confirmation.
- Budgets should show spent, limit, remaining and threshold in text as well as a progress bar.
- Recalculate summaries from transaction records or a verified aggregation—not separately edited display totals.
- Add safe CSV export only after export scope and privacy behavior are tested.
- Never describe this module as a bank, accounting or investment-advice product.

### 5.6 Habits & Goals

- Separate daily habit check-in from longer-term goal progress.
- Show only habits scheduled for the selected day.
- Store each completion as a dated log; do not rely only on a mutable `completed_today` boolean or short recent-dots array for history.
- Make undo/correction possible without corrupting past days.
- Calculate streaks and completion rates from dated logs and the habit schedule.
- Goals need explicit milestones or user-defined progress; do not invent progress.
- Make missed, not scheduled and completed states distinguishable without color alone.

### 5.7 Insights / Reports

- Start with three clear report domains: Productivity, Habits and Finance.
- Every report includes date range, headline metric, trend, supporting breakdown and a link to source records.
- Explain insufficient data rather than rendering misleading empty charts.
- Provide accessible summaries and data-table alternatives.
- Ensure comparisons use equivalent periods and consistent definitions.

### 5.8 Notifications

- Group notices by date and show unread/read state.
- Each notification should navigate to the relevant task, event or record.
- Mark as read only when the user action makes that state clear.
- Provide mark all read and clear-read actions with appropriate feedback.
- Distinguish in-app notifications from email/push delivery settings.

### 5.9 Settings and account

- Organize settings into Profile, Preferences, Appearance, Notifications, Security, Data & Privacy and Help.
- Make save behavior explicit; show dirty/unsaved state for forms.
- Confirm destructive actions and require re-authentication for sensitive operations where appropriate.
- Provide clear theme options: light, dark and system.
- Keep privacy/export/deletion flows understandable and verifiable.

## 6. Design system implementation improvements

Use `DESIGN.md` as the source of truth. This plan does not introduce a second visual language.

### 6.1 Tokens and theming
- Map existing CSS variables to the documented canvas, surface, ink, border, brand, success, warning, danger and info tokens.
- Remove route-specific color literals from navigation and components.
- Use semantic variables for charts, badges, progress, focus and selected states.
- Audit both light and dark themes, including hover, pressed, focus, disabled, loading and error states.
- Explicitly search the codebase for prohibited purple-family values and names; check third-party component defaults too.

### 6.2 Component contracts
Create or standardize shared components before restyling every screen:
- AppShell, SidebarItem, BottomNavItem, TopBar, PageHeader, SectionHeader.
- Button, IconButton, FormField, TextInput, TextArea, Select, DatePicker, Checkbox, Switch, SegmentedControl.
- Card, MetricCard, DataTable, ListRow, StatusBadge, PriorityIndicator, ProgressBar.
- Dialog, Drawer/Sheet, Toast, InlineAlert, Skeleton, EmptyState, ErrorState, OfflineBanner.
- TaskItem, AgendaItem, TransactionRow, BudgetProgress, HabitCheckItem, GoalCard, ChartCard.

Each interactive component defines default, hover, focus-visible, pressed, disabled and loading states where applicable. It must have a documented keyboard interaction and accessible name.

### 6.3 Interaction consistency
- Use consistent button sizes and hierarchy.
- Use one confirmation pattern for destructive actions.
- Use one toast/inline alert system.
- Use one form validation style.
- Use the same drawer/sheet behavior across task, event and transaction detail.
- Avoid nested clickable controls and ambiguous row click targets.

## 7. Functional and data improvements

These are product/engineering recommendations to validate against the live schema and current implementation before changing data.

### P0 — Data integrity
1. **Dated habit history:** introduce a dedicated habit log table with user ID, habit ID, completion date, status and timestamps; add uniqueness rules to prevent duplicate daily check-ins.
2. **Consistent dates:** use database date/timestamp types instead of loosely formatted text where feasible; define timezone handling explicitly.
3. **Financial integrity:** derive totals from canonical transactions; validate currency, sign/type and amount boundaries.
4. **Ownership:** ensure every user-owned record has a user ID and correct foreign-key behavior.
5. **RLS:** test cross-user reads, inserts, updates and deletes for every user-owned table.
6. **Auditability:** log sensitive account and data actions without storing secrets or unnecessary personal information.

### P1 — Reliability
- Standardize async action results and error mapping.
- Distinguish validation errors, permission errors, network errors and server errors.
- Preserve user input on failure.
- Prevent double submit and race conditions.
- Provide retry only for operations that are safe to retry.
- Invalidate or update relevant cached state after mutations.
- Avoid reporting success before Supabase confirms persistence.
- Ensure logout clears user-specific state and subscriptions.
- Handle session expiry without losing an in-progress draft where safe.

### P2 — Productivity improvements
- Task templates and recurring tasks after recurrence rules are defined.
- Recurring events with explicit series editing.
- Calendar conflict review.
- Bulk actions for tasks and transactions where they are safe and discoverable.
- Saved filters/views for frequent workflows.
- CSV export for user-owned data.
- Optional PWA install and push notifications after permission and delivery behavior are implemented.
- Keyboard shortcuts documented in a command palette.

### P3 — Intelligent assistance (later)
- Weekly summaries grounded in saved user records.
- Suggested task prioritization with a clear explanation.
- Natural-language quick capture.
- Planning suggestions that require user confirmation before creating or changing records.
- No autonomous financial actions, investment recommendations or silent changes to user schedules.

## 8. Performance and technical quality

Keep the current React + TypeScript + Vite + Supabase architecture unless measurement shows a concrete reason to change it.

Priorities:
- Measure real page performance before optimizing by intuition.
- Lazy-load secondary screens and heavy visual modules.
- Avoid loading Three.js/WebGL on routes that do not need it.
- Defer or remove nonessential decorative animation on low-power devices and under reduced-motion settings.
- Keep the app usable if WebGL fails, is blocked or is unavailable.
- Avoid large global context updates that rerender every screen for unrelated changes; split domain state or selectors incrementally when profiling confirms a problem.
- Paginate large histories and use server-side filtering for growing datasets.
- Add database indexes for actual query patterns after reviewing query plans.
- Avoid fetching the same domain data repeatedly during navigation.
- Use skeletons shaped like the content instead of blocking full-page spinners.
- Add error boundaries around screen-level areas.
- Keep secrets and Supabase service-role credentials out of browser bundles.
- Add automated typecheck, lint and production build checks to CI.

### Performance acceptance targets (proposed)
These are targets to measure, not current claims:
- Lighthouse Performance: 90+ on representative production routes where feasible.
- Lighthouse Accessibility: 95+.
- Core Web Vitals: aim for LCP ≤ 2.5s, INP ≤ 200ms and CLS ≤ 0.1 at the 75th percentile.
- Avoid shipping the Three.js scene to authenticated screens if it is not required.
- Keep common navigation and local interactions responsive under realistic mobile CPU/network throttling.

## 9. Responsive and accessibility requirements

Use the breakpoints and tokens already defined in `DESIGN.md`.

### Mobile
- One-column layouts and 16px page gutters.
- Minimum 44×44px touch targets.
- Bottom navigation remains reachable and respects safe-area insets.
- Tables become stacked records where possible.
- Complex editors use full-screen sheets/pages.
- Keyboard must not cover the active form field or primary action.
- No hover-only actions.

### Tablet
- Compact navigation or drawer.
- Two-column layout only when each column remains readable.
- Filters wrap or collapse without clipping.
- Side panels become modal sheets when width is insufficient.

### Desktop
- Persistent collapsible sidebar.
- Clear content max-width and consistent page padding.
- Detail drawers preserve list context.
- Keyboard focus must match hover affordances.

### Accessibility checklist
- WCAG 2.2 AA contrast: normal text ≥ 4.5:1; large text and meaningful UI graphics ≥ 3:1.
- Visible focus indicator on every interactive element.
- Logical tab order, Escape behavior and focus restoration for overlays.
- Semantic headings and landmarks.
- Persistent labels for all fields; errors linked to inputs.
- Announce save, completion and validation feedback without unexpectedly moving focus.
- Charts include a summary and table alternative.
- Support 200% zoom and reduced motion.
- Do not rely on color alone for status or priority.

## 10. Delivery roadmap

### Phase 0 — Baseline and safety
- Capture screenshots and behavior of all existing routes.
- Record current build/typecheck/lint status.
- Inventory existing reusable components and design tokens.
- Audit purple-family colors, hardcoded route colors and third-party defaults.
- Confirm Supabase schema, RLS and browser environment variables.
- Add or verify automated checks before large refactors.

**Exit criteria:** a reproducible baseline and prioritized issue list; no feature behavior is removed.

### Phase 1 — Design foundation and shell
- Align CSS variables with `DESIGN.md`.
- Remove route-specific color literals.
- Standardize typography, spacing, surfaces, focus and motion.
- Refine desktop sidebar, mobile bottom navigation, page header and global search.
- Add shared empty/loading/error/success/offline patterns.

**Exit criteria:** every route uses the same visual system and shell behavior; no purple-family values remain in active UI code.

### Phase 2 — Core daily workflows
- Improve Dashboard, Tasks and Calendar.
- Standardize task/event editors and validation.
- Improve Quick Add and search.
- Add undo and reliable mutation feedback.

**Exit criteria:** create, edit, complete, delete/archive and search workflows work end-to-end on desktop and mobile.

### Phase 3 — Finance and personal growth
- Improve Finance, Transactions, Accounts and Budgets.
- Add dated habit logs and correct streak/history calculations.
- Improve Goals and milestone flows.
- Validate aggregate calculations against source records.

**Exit criteria:** financial totals reconcile; habit history is date-based; edits and corrections preserve data integrity.

### Phase 4 — Insights, settings and polish
- Improve reports and accessible chart alternatives.
- Complete notification and settings flows.
- Verify security/session and privacy flows.
- Optimize route loading and heavy visual effects.

**Exit criteria:** all modules have consistent states and documented responsive behavior; no misleading data or delivery claims.

### Phase 5 — Release hardening
- Run responsive, keyboard, screen-reader and contrast checks.
- Run cross-user RLS tests.
- Run end-to-end tests for all core journeys.
- Test reduced motion, offline/network failure and session expiry.
- Verify production build and deployment configuration.

**Exit criteria:** all release gates in Section 12 pass.

## 11. Prioritized backlog

| Priority | Work item | Why it matters | Depends on |
|---|---|---|---|
| P0 | Remove violet route color and audit all UI colors | Enforces existing brand constraint | Token audit |
| P0 | Align CSS variables with DESIGN.md | Prevents competing design systems | Design token mapping |
| P0 | Standardize shell and page headers | Improves navigation and consistency everywhere | Shared components |
| P0 | Add consistent loading/empty/error/success states | Makes the product understandable and trustworthy | State contract |
| P0 | Verify RLS isolation and auth state cleanup | Protects personal user data | Supabase test setup |
| P0 | Date-based habit logs | Enables trustworthy streaks and reports | Schema migration |
| P1 | Improve Dashboard and Quick Add | Highest-frequency daily workflow | Shell foundation |
| P1 | Improve Tasks and Calendar workflows | Core planning value | Shared forms/drawers |
| P1 | Reconcile Finance aggregates | Prevents misleading totals | Canonical transaction rules |
| P1 | Search keyboard UX and useful results | Reduces navigation friction | Search component |
| P1 | Responsive and accessibility remediation | Makes core use reliable on mobile and assistive tech | Shared components |
| P2 | Reports drill-down and accessible data tables | Makes insights actionable | Reliable aggregates |
| P2 | Recurrence, saved views and bulk actions | Reduces repetitive work | Stable domain models |
| P3 | AI summaries and planning suggestions | Adds value after data quality is reliable | Consent and confirmation UX |

## 12. Definition of done and release gates

A screen or feature is not complete because it looks good in one screenshot. It is complete only when:

- [ ] It follows `DESIGN.md` tokens and layout rules.
- [ ] No purple, violet, lavender, lilac, plum or purple-tinted gradient appears in any state.
- [ ] Existing working behavior is preserved unless a change is explicitly approved.
- [ ] Primary, secondary and destructive actions work as labeled.
- [ ] Loading, empty, error, success and offline/unsaved states are implemented where relevant.
- [ ] Forms validate and preserve input after recoverable errors.
- [ ] Duplicate submissions and unsafe retries are prevented.
- [ ] Desktop, tablet and mobile layouts are verified at 360, 390, 768, 1024, 1280 and 1440px.
- [ ] No clipped content or unintended horizontal overflow.
- [ ] Keyboard navigation, focus visibility, Escape behavior and focus restoration work.
- [ ] Contrast is checked in light and dark themes.
- [ ] Charts have labels, summaries and accessible alternatives.
- [ ] User data access is protected by RLS and tested across users.
- [ ] No secrets are exposed in client code.
- [ ] Typecheck, lint, production build and relevant automated tests pass.
- [ ] Performance is measured on representative mobile and desktop routes.
- [ ] Reduced-motion preference is respected.

## 13. Product metrics to track

Establish a baseline before setting final targets. Track:
- Time from app open to first meaningful action.
- Task creation completion rate and median time to create.
- Task completion rate and overdue task rate.
- Calendar event creation success and conflict frequency.
- Habit check-in consistency and correction rate.
- Finance transaction entry success and reconciliation errors.
- Search success rate (result opened after query).
- Error rate for create/update/delete operations.
- Mobile layout defects and accessibility issues.
- Weekly active use across core modules.

Do not optimize for time spent in the app. Optimize for users completing meaningful work with less friction.

## 14. Implementation instructions for coding agents

Before changing code:
1. Read `DESIGN.md` and this file completely.
2. Inspect the current implementation and preserve existing working functionality.
3. Identify the exact screen, component, data flow and tests affected.
4. Implement one coherent phase or vertical slice at a time.
5. Reuse shared components and semantic tokens; do not add one-off visual systems.
6. Do not add a new dependency unless there is a clear, documented need.
7. Do not invent sample values or silently change database semantics.
8. For schema changes, provide a migration, rollback considerations and RLS policies/tests.
9. Run typecheck, lint, build and relevant tests; report failures honestly.
10. Verify light/dark, mobile/tablet/desktop, keyboard and reduced-motion behavior.
11. Summarize files changed, user-visible improvements, tests run and remaining risks.

**First implementation slice recommended:** Phase 0 plus Phase 1, followed by Dashboard + Tasks. Do not attempt a full-app redesign in one oversized change.
