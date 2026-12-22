# LifeOS Design Brief
**File:** DESIGN.md  
**Version:** 1.0  
**Status:** Design specification — implementation must follow this document  
**Platforms:** Responsive web + mobile  
**Audience:** Individual users  
**Product:** Personal productivity, planning and finance workspace

> **Hard visual constraint: NO PURPLE.** Do not use purple, violet, lavender, lilac, plum, magenta-violet, or purple-tinted gradients in backgrounds, text, borders, icons, charts, illustrations, focus states, or decorative effects. This applies to light and dark themes, hover states, loading states, and third-party components.

---

## 1. Design principles

### 1.1 Clarity before density
LifeOS contains several data-heavy domains. Each screen must answer one primary question and establish a clear hierarchy: page title, key status or metric, primary action, then supporting detail. Show advanced filters and secondary controls only when they are relevant. Never solve density by shrinking text below comfortable reading sizes.

**Why:** Users should understand what needs attention in seconds, especially on a phone.

### 1.2 Calm, trustworthy utility
Use warm neutrals, deep ink, teal and restrained semantic colors. Use color to communicate meaning, not decoration. Financial values, deadlines and completion states must be visually distinct without making the interface feel alarmist.

**Why:** The product handles personal routines and financial information. It should feel dependable and composed, not playful, gamified or like a trading terminal.

### 1.3 Functional polish
Every visible control must have a defined action and state. Use subtle motion, precise spacing, consistent components, helpful empty states and immediate feedback. No decorative control may look interactive if it does nothing.

**Why:** Premium quality comes from predictable behavior and careful detail, not visual effects alone.

---

## 2. Visual direction

### Mood
**Quiet confidence / editorial productivity.** Think of a well-designed personal studio: focused, organized, warm, precise and quietly optimistic. Use generous whitespace, crisp typography, compact but breathable data cards, thin dividers and restrained color.

### Reference qualities
Use these as qualities to learn from, not screens to copy:
- Linear: disciplined hierarchy, clear density and keyboard-friendly interaction.
- Notion: approachable organization and readable content structure.
- Apple Health: restrained progress visualization and clear summaries.
- Modern financial dashboards: legible amounts, strong tabular numerals and transparent category breakdowns.

### What to avoid
- Any purple-family hue or purple-tinted gradient.
- Neon gradients, glassmorphism everywhere, glowing borders or heavy blur.
- Excessive rounded pills and oversized cards.
- Dashboard walls of charts with no decision value.
- Tiny grey text, low-contrast metadata and unlabeled icons.
- Confetti for routine actions; reserve celebratory motion for meaningful milestones and make it dismissible.
- Fake data presented as real data.
- Different visual styles between web and mobile.
- Using red as a general accent; reserve it for destructive or urgent states.

### Signature visual motif
A **deep teal navigation rail**, warm off-white canvas, white content surfaces, ink typography and small emerald indicators. Use a thin amber accent only for attention or upcoming deadlines. The result should feel distinctive without depending on gradients.

---

## 3. Design tokens

Tokens are the source of truth. Implement them as CSS variables / theme tokens. Do not introduce arbitrary one-off values without documenting the reason.

### 3.1 Color palette

#### Light theme

| Token | Hex | Usage |
|---|---|---|
| canvas | #F6F7F4 | App background; warm neutral, reduces starkness |
| surface | #FFFFFF | Cards, dialogs, menus and panels |
| surface-subtle | #EEF2EF | Secondary panels, selected row backgrounds |
| surface-hover | #F1F5F2 | Hovered interactive surfaces |
| ink | #172522 | Primary text; deep green-black for softer contrast than pure black |
| ink-secondary | #53635E | Secondary text and descriptions |
| ink-muted | #71807A | Metadata; never use for essential text below 14px |
| border | #DDE5E0 | Default separators and outlines |
| border-strong | #B9C9C0 | Stronger outlines and table boundaries |
| brand | #176B5B | Primary brand action, active navigation, key links |
| brand-hover | #125748 | Hover/pressed primary action |
| brand-soft | #E4F1EC | Selected states and subtle brand surfaces |
| brand-ink | #10483E | Text/icons on brand-soft surfaces |
| teal-secondary | #2D8C7B | Secondary chart series and supporting emphasis |
| success | #237A50 | Success text, completion and positive outcomes |
| success-soft | #E8F5EC | Success background |
| warning | #A76512 | Caution and approaching limits |
| warning-soft | #FFF3DE | Warning background |
| danger | #B43B36 | Errors, destructive actions and overdue critical states |
| danger-soft | #FCEBE9 | Error background |
| info | #286B91 | Informational messages and neutral system notices |
| info-soft | #EAF3F8 | Informational background |
| accent-amber | #D69A32 | Small highlight, focus on upcoming events; never large fills |
| chart-1 | #176B5B | Primary series |
| chart-2 | #D69A32 | Secondary series |
| chart-3 | #397CA5 | Tertiary series |
| chart-4 | #7B8C55 | Fourth series |
| chart-5 | #C4774C | Fifth series |

**Palette rationale:** Teal communicates stability and forward motion without the corporate coldness of saturated blue. Warm off-white gives long sessions a softer canvas. Emerald is reserved for positive progress; amber signals attention; red is reserved for risk and destructive states. Chart colors are deliberately separated by hue and must also use labels/patterns so color is never the only encoding.

#### Dark theme

| Token | Hex | Usage |
|---|---|---|
| canvas | #101A17 | App background |
| surface | #17231F | Cards and panels |
| surface-subtle | #202F29 | Secondary surfaces |
| surface-hover | #263831 | Hovered surfaces |
| ink | #F1F5F2 | Primary text |
| ink-secondary | #B7C5BE | Secondary text |
| ink-muted | #91A39A | Metadata |
| border | #2B3C34 | Default borders |
| border-strong | #40564B | Strong borders |
| brand | #55B39C | Primary action and active navigation |
| brand-hover | #70C5AD | Hover/pressed action |
| brand-soft | #203D34 | Selected surfaces |
| brand-ink | #BCE8D9 | Text on brand-soft |
| success | #69C58E | Success states |
| success-soft | #1D3829 | Success background |
| warning | #E7B35E | Warning text |
| warning-soft | #3B2E1C | Warning background |
| danger | #F07D73 | Error text |
| danger-soft | #402523 | Error background |
| info | #78B6D8 | Informational text |
| info-soft | #1D3440 | Informational background |
| accent-amber | #E7B35E | Small attention accent |

Dark theme chart colors: #55B39C, #E7B35E, #78B6D8, #A5B77A, #E09A76. Maintain the same chart series identity between themes.

### 3.2 Typography

**Primary typeface: Inter.** Use Inter because its open shapes, neutral character and strong screen legibility suit dense dashboards, forms and financial figures. Use system fallbacks: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.

**Numerical data:** Enable tabular numerals (`font-variant-numeric: tabular-nums`) for currency, dates, counters and tables so values align during updates.

| Style | Size / line height | Weight | Usage |
|---|---:|---:|---|
| Display | 36 / 44 px | 650 | Welcome headline, rare hero use |
| H1 | 30 / 38 px | 650 | Page title |
| H2 | 24 / 32 px | 600 | Main section title |
| H3 | 20 / 28 px | 600 | Card or panel heading |
| H4 | 16 / 24 px | 600 | Subsection heading |
| Body large | 16 / 24 px | 400 | Intro and prominent descriptions |
| Body | 14 / 22 px | 400 | Standard interface text |
| Label | 13 / 18 px | 550 | Form labels, table headings |
| Caption | 12 / 16 px | 450 | Metadata only |
| Metric | 28 / 36 px | 650 | KPI and finance totals |
| Metric compact | 22 / 28 px | 650 | Small cards |

Avoid ultra-light weights. Do not use all-caps for long labels. Do not reduce essential mobile body text below 14px.

### 3.3 Spacing scale

Use a 4px base grid.

| Token | Value | Typical use |
|---|---:|---|
| space-1 | 4px | Icon-to-label micro gap |
| space-2 | 8px | Tight component spacing |
| space-3 | 12px | Form and list spacing |
| space-4 | 16px | Standard component padding |
| space-5 | 20px | Compact card padding |
| space-6 | 24px | Standard card / section gap |
| space-8 | 32px | Large section gap |
| space-10 | 40px | Page group separation |
| space-12 | 48px | Major layout separation |
| space-16 | 64px | Desktop page breathing room |

Default page padding: 32px desktop, 24px tablet, 16px mobile. Card padding: 24px desktop, 20px tablet, 16px mobile.

### 3.4 Radius

| Token | Value | Usage |
|---|---:|---|
| radius-xs | 4px | Small labels and compact controls |
| radius-sm | 8px | Inputs, buttons, menus |
| radius-md | 12px | Cards and popovers |
| radius-lg | 16px | Large panels and dialogs |
| radius-xl | 20px | Onboarding/marketing surfaces only |
| radius-pill | 999px | Chips and avatars only |

Avoid rounding every container to a pill. Prefer 12px cards and 8px controls.

### 3.5 Shadows and elevation

- **shadow-1:** `0 1px 2px rgba(23,37,34,.06), 0 1px 1px rgba(23,37,34,.03)` — cards and resting surfaces.
- **shadow-2:** `0 6px 18px rgba(23,37,34,.08)` — menus, popovers and hover lift.
- **shadow-3:** `0 16px 40px rgba(23,37,34,.14)` — modal/dialog overlay.
- **focus-ring:** 2px solid #286B91 with 2px offset; use a visible dual-tone ring when needed against colored surfaces.

Prefer borders over shadows for large surfaces. In dark theme, use subtle borders and elevation sparingly; avoid black shadow halos.

### 3.6 Motion

- Micro interaction: 120–160ms.
- Popover/menu: 160–200ms.
- Page transition: 180–240ms.
- Use ease-out for entering and ease-in for exiting.
- Respect `prefers-reduced-motion`; replace movement with instant state changes or a minimal fade.
- Never animate financial totals in a way that changes their perceived value or delays reading.

---

## 4. Screen inventory

### Public and account
1. **Welcome / landing** — explain the value proposition and guide to sign up or log in.
2. **Sign up** — create an account.
3. **Login** — authenticate an existing user.
4. **Email verification** — confirm account ownership.
5. **Forgot password** — request a reset.
6. **Reset password** — set a new password.
7. **Onboarding: profile** — name and basic profile.
8. **Onboarding: preferences** — currency, timezone, theme and week start.
9. **Onboarding: first steps** — create a first task, habit or event; skippable.

### Core application
10. **Dashboard / Today** — daily overview and quick actions.
11. **Tasks** — list, board and filters.
12. **Task detail / editor** — create or edit task, subtasks and metadata.
13. **Calendar** — day, week and month planning.
14. **Event detail / editor** — create or edit event, recurrence and reminder.
15. **Finance overview** — cash-flow summary, accounts and budgets.
16. **Transactions** — searchable transaction history.
17. **Transaction editor** — add or edit income/expense.
18. **Accounts** — personal account list and balances.
19. **Budgets** — category budgets and utilization.
20. **Habits** — today's habit checklist and habit overview.
21. **Habit detail / editor** — schedule, history and streak.
22. **Goals** — goals and milestone overview.
23. **Goal detail / editor** — goal timeline and milestones.
24. **Reports / Insights** — productivity, habits and finance reports.
25. **Notifications** — reminders and system notices.
26. **Search / command palette** — find records and trigger quick actions.

### Preferences and support
27. **Settings overview** — settings navigation.
28. **Profile and preferences** — personal details and locale.
29. **Appearance** — theme and density preferences.
30. **Notification settings** — reminder channels and quiet hours.
31. **Security and sessions** — password, active sessions and account security.
32. **Data and privacy** — export, deletion and privacy controls.
33. **Help / feedback** — FAQs, support and report an issue.
34. **Not found / access denied** — safe recovery for invalid or unauthorized routes.

---

## 5. Core user flows

### 5.1 First-time setup
1. User opens Welcome.
2. Selects Create account.
3. Enters email and password; client validates format and password policy.
4. Server creates account and sends verification.
5. User verifies email.
6. User signs in and enters onboarding.
7. Enters name, currency, timezone and theme preference.
8. Sees optional first-step setup: add a task, event or habit.
9. Lands on Dashboard with real records or helpful empty states.
10. User can skip optional setup without losing required preferences.

**Failure paths:** Existing email, weak password, expired verification, network interruption, verification link already used. Explain the issue and provide a safe retry/resend path.

### 5.2 Create and complete a task
1. User selects Add task from Dashboard or Tasks.
2. Task editor opens with title focused.
3. User enters title; optionally description, due date, priority, category and subtasks.
4. User saves.
5. System validates and persists.
6. Task appears in the task list and dashboard if relevant.
7. User marks it complete.
8. Completion status updates in dashboard and reports.
9. User can undo immediately or reopen from task detail.

### 5.3 Schedule an event
1. User opens Calendar.
2. Selects a date/time slot or Add event.
3. Event editor opens with selected date/time prefilled when applicable.
4. User enters title, start/end time and optional details.
5. User chooses recurrence and reminder if needed.
6. System validates end time after start time and displays overlap information.
7. User saves.
8. Event appears in calendar and upcoming dashboard list.
9. Reminder is scheduled only if the delivery channel is supported and permission/configuration exists.

### 5.4 Record a transaction and manage a budget
1. User opens Finance or uses quick action.
2. Selects Income or Expense.
3. Enters amount, date, category and account; optional note/payment method.
4. System validates amount, currency and required fields.
5. User saves.
6. Transaction history and finance summary update.
7. Related category budget utilization recalculates.
8. If threshold is crossed, show an in-app warning; do not imply a bank alert.
9. User can edit or delete with confirmation; totals recalculate from source transactions.

### 5.5 Track a habit
1. User opens Habits and selects Create habit.
2. Enters title, category and schedule.
3. Saves habit.
4. Habit appears on scheduled days.
5. User marks today's habit complete.
6. A dated habit log is saved.
7. Streak and completion history recalculate.
8. User can undo or correct an accidental check-in.
9. Changing frequency must not rewrite historical logs.

### 5.6 Review reports
1. User opens Reports.
2. Chooses report domain: productivity, habits or finance.
3. Selects a date range.
4. System queries saved records and computes aggregates.
5. Charts, totals and comparisons update.
6. User can drill into the relevant source list.
7. If data is insufficient, show a useful empty state and a link to the relevant create action.

### 5.7 Security and account management
1. User opens Settings → Security.
2. User chooses password change or session management.
3. Sensitive action requires current session and re-authentication where appropriate.
4. System completes the action and confirms it.
5. For export/deletion, user sees scope and consequences before confirmation.
6. Deletion uses a verified server-side process and clearly explains any grace period.

---

## 6. Per-screen layout specifications

### 6.1 Shared application shell
- **Desktop:** left navigation rail (240px expanded / 72px collapsed), top bar, scrollable content canvas. Main content max width 1440px.
- **Tablet:** compact rail or collapsible drawer; top bar retains title and primary action.
- **Mobile:** top app bar with page title and contextual action; bottom navigation for Dashboard, Tasks, Calendar, Finance and More. Secondary modules live under More. Use safe-area insets.
- **Top bar:** breadcrumbs or title, global search, notifications, profile menu.
- **Primary action:** one clearly dominant action per screen, usually top-right desktop and floating/toolbar action mobile.
- **Navigation:** active state uses brand-soft background and brand text/icon, never color alone.

### 6.2 Dashboard / Today
**Purpose:** Answer “What matters today?”
- Header: greeting, date, short contextual line.
- Primary action: Add task.
- First row: KPI cards for open tasks, completed today, habits done and upcoming events.
- Main column: Today's priorities and agenda.
- Secondary column: habit check-in and finance snapshot.
- Lower section: weekly progress and recent activity.
- Components: KPI card, task row, agenda list, habit check item, mini chart, quick action menu.
- Do not display empty metric cards as zeros without explaining that the user has no data yet.

### 6.3 Tasks
- Header with title, count and Add task.
- Filter row: status, priority, date, category; search.
- View switch: List / Board.
- Main content: grouped task rows or status columns.
- Row content: checkbox, title, due date, priority, category, overflow menu.
- Task detail opens as a side panel on desktop and full-screen sheet/page on mobile.
- Primary action: Add task.
- Secondary: bulk complete/archive only when selection exists.

### 6.4 Task editor/detail
- Title field first and visually dominant.
- Description, status, priority and due date grouped logically.
- Subtasks in a dedicated section.
- Optional category and estimate in collapsible details.
- Footer: Save primary, Cancel secondary; Delete in overflow with confirmation.
- Show inline validation adjacent to the field.

### 6.5 Calendar
- Header with date range, Today, previous/next, view selector and Add event.
- Month view prioritizes date scanning; week/day views prioritize time blocks.
- Event colors use restrained category markers, not full saturated blocks.
- Current time indicator and selected date are clearly visible.
- Conflict warning appears inline and does not prevent intentional overlap unless product rules require it.
- Mobile defaults to agenda/list view with a compact date strip; month grid remains available.

### 6.6 Event editor/detail
- Title, date, start/end time first.
- Recurrence and reminder grouped below.
- Location, description and category as optional details.
- Show timezone context when event time ambiguity is possible.
- Save, Cancel and Delete actions.
- Recurrence edit must ask whether to edit this event, this and future events, or the full series.

### 6.7 Finance overview
- Header includes period selector and Add transaction.
- Top summary: income, expenses, net cash flow.
- Main section: cash-flow trend with explicit labels and selected period.
- Supporting sections: spending by category, budget progress and account balances.
- Use tabular numerals and currency symbol/code; negative values include clear sign and semantic label.
- Avoid implying linked-bank verification if transactions are manual.

### 6.8 Transactions
- Header with Add transaction.
- Filter/search row: period, type, category, account.
- Table on desktop; stacked transaction rows on mobile.
- Each row: merchant/title, category, date, account and amount.
- Amount alignment is consistent; income/expense is not communicated by color alone.
- Transaction editor opens in modal/side panel desktop, full-screen mobile.

### 6.9 Accounts
- Header with Add account.
- Account cards show account name, type, currency and user-entered balance.
- Clearly label balances as manually maintained unless linked data is verified.
- Account detail includes transaction list and edit/archive controls.

### 6.10 Budgets
- Header with period selector and Create budget.
- Summary of total planned budget and total spent.
- Category rows show spent / limit, progress bar and remaining amount.
- Threshold states: normal, approaching, exceeded.
- Do not rely on color alone; include text such as “82% used”.
- Edit budget in a focused form.

### 6.11 Habits
- Header with date and Add habit.
- Today's scheduled habits as a checklist.
- Weekly completion overview and streak summaries.
- Habit rows include icon, title, schedule hint, completion control and streak.
- Completed state is clear but not overly celebratory.
- Empty state explains how to create the first habit.

### 6.12 Habit detail/editor
- Name, category, frequency and reminder.
- Calendar heatmap/history with accessible text alternative.
- Streak and completion rate summaries.
- Dated check-in history.
- Frequency changes affect future schedule only; preserve historical records.

### 6.13 Goals
- Header with Add goal.
- Goal cards show title, due date, progress and next milestone.
- Group active, completed and archived goals.
- Progress must be based on explicit milestones or user-defined progress, not invented automation.

### 6.14 Goal detail/editor
- Goal title and outcome description.
- Target date and progress summary.
- Milestone list with add, edit, complete and reorder.
- Timeline/activity history.
- Completion confirmation and reopen action.

### 6.15 Reports / Insights
- Header and date-range selector.
- Tabs or segmented control for Productivity, Habits and Finance.
- Each report has one headline metric, one trend visualization and supporting breakdown.
- Charts include title, date range, axis labels, legend and text summary.
- Drill-down links to source records.
- Avoid combining unrelated measures on one axis.

### 6.16 Notifications
- Header with unread count and mark all read.
- Group by Today / Earlier.
- Each notification has icon, title, concise detail, timestamp and destination.
- Empty state explains that reminders and updates appear here.
- Notification preferences link is visible.

### 6.17 Search / command palette
- Search field with keyboard shortcut hint.
- Group results by Tasks, Events, Transactions, Habits and Goals.
- Show clear empty and no-results states.
- Quick actions are labeled and keyboard selectable.
- Escape closes; Enter opens selected result.

### 6.18 Settings
- Settings navigation list on desktop; grouped settings pages on mobile.
- Profile, Preferences, Appearance, Notifications, Security, Data & Privacy, Help.
- Each page has a clear title, short explanation and save behavior.
- Use explicit save buttons for multi-field forms; autosave only when state and confirmation are clear.

### 6.19 Account and security screens
- Profile page: avatar, name, email and locale.
- Appearance: light/dark/system with live preview.
- Notifications: channels, quiet hours and permission status.
- Security: password change, active sessions, sign out other sessions where supported.
- Data & Privacy: export, delete account, policy links.
- Destructive actions separated visually from ordinary preferences.

### 6.20 Authentication and onboarding
- Centered narrow form on neutral background; no marketing clutter.
- Brand mark and concise heading.
- One primary action per step.
- Password visibility control with accessible name.
- Inline errors and clear password requirements.
- Progress indicator for onboarding; allow skipping optional setup.
- Do not place financial or personal sample data in onboarding preview unless explicitly labeled as example.

---

## 7. Component library

All components must use tokens and have documented behavior. Icons use one consistent outline icon set (Lucide-style). Use 20px icons in navigation, 16px in controls and 14px only for dense metadata. Icon-only buttons require accessible names and tooltips on desktop.

### 7.1 Navigation and layout
- **AppShell:** desktop, tablet, mobile variants; expanded/collapsed navigation.
- **SidebarItem:** default, hover, active, focus, disabled; icon + label + optional count.
- **BottomNavItem:** default, active, focus; icon + short label.
- **TopBar:** title, breadcrumbs, search, notifications, profile.
- **PageHeader:** title, description, actions; compact mobile variant.
- **SectionHeader:** title, optional helper text, optional action.
- **ResponsiveGrid:** 12-column desktop, 8-column tablet, 4-column mobile.
- **Divider:** subtle and strong variants.

### 7.2 Actions and inputs
- **Button:** primary (brand fill), secondary (surface + border), tertiary (text), danger, icon-only. Sizes: sm 32px, md 40px, lg 48px. States: default, hover, pressed, focus, loading, disabled.
- **IconButton:** 32/40/44px hit area; tooltip; accessible label.
- **TextInput:** default, focused, filled, error, disabled, read-only; leading/trailing icon; helper/error text.
- **TextArea:** same states; character count when limited.
- **Select / Combobox:** closed, open, selected, empty, loading, error, disabled; keyboard navigation.
- **DatePicker:** date, range, month; keyboard accessible.
- **TimePicker:** 12/24-hour locale-aware input.
- **Checkbox:** unchecked, checked, indeterminate, disabled, focus.
- **RadioGroup:** selected/unselected, disabled, focus.
- **Switch:** on/off, disabled, focus; label always visible.
- **SegmentedControl:** selected/unselected, focus; avoid for more than 4–5 choices.
- **SearchField:** idle, focused, typing, results, no results, loading.
- **FilterChip:** default, selected, removable, disabled.
- **FormField:** label, required marker, input, hint and error.

### 7.3 Data display
- **Card:** default, interactive, selected, elevated; consistent 12px radius.
- **MetricCard:** label, value, trend, optional comparison, loading/empty.
- **DataTable:** header, sortable column, selected row, hover, empty, loading; responsive stacked-row mode.
- **ListRow:** default, hover, selected, completed, overdue, disabled.
- **StatusBadge:** neutral, success, warning, danger, info; text + optional icon.
- **PriorityIndicator:** low, medium, high, urgent; always paired with text or accessible label.
- **ProgressBar:** default, success, warning, danger; determinate and indeterminate.
- **Avatar:** image, initials, fallback; sizes 24/32/40.
- **Tooltip:** short nonessential explanation; never the only place essential information appears.
- **Popover / DropdownMenu:** open/closed, keyboard focus, disabled item, destructive item.
- **Tabs:** selected/unselected, focus; responsive overflow behavior.
- **Pagination:** first/previous/next/last, disabled, current page.

### 7.4 Domain components
- **TaskItem:** checkbox, title, due date, priority, category, menu; open/completed/overdue.
- **TaskBoardColumn:** title, count, task cards, drop target.
- **SubtaskList:** add, reorder, complete, empty.
- **CalendarGrid:** month/week/day, today, selected date, event marker, overflow.
- **CalendarEventBlock:** category marker, title, time, conflict state.
- **AgendaItem:** time, title, duration, category.
- **TransactionRow:** title, category, date, account, amount, income/expense.
- **TransactionTypeSwitch:** income/expense with explicit text.
- **AccountCard:** name, type, currency, balance, manual/linked label.
- **BudgetProgress:** amount spent, limit, remaining, threshold status.
- **HabitCheckItem:** unchecked, checked, missed, not scheduled, disabled.
- **StreakBadge:** current streak and unit; avoid flame-only communication.
- **HabitHeatmap:** daily status, keyboard navigation, text summary.
- **GoalCard:** title, due date, progress, next milestone.
- **MilestoneItem:** pending, complete, overdue.
- **ChartCard:** title, description, chart, legend, accessible data summary.
- **NotificationItem:** unread/read, timestamp, destination.
- **QuickActionMenu:** task, event, transaction, habit; disabled while submitting.

### 7.5 Feedback and overlays
- **Toast:** success, info, warning, error; dismissible; short-lived but errors remain long enough to read.
- **InlineAlert:** info, warning, error, success; persistent until resolved or dismissed.
- **Dialog:** confirmation, form, destructive; focus trap and return focus.
- **Drawer / Sheet:** side panel desktop, bottom/full-screen sheet mobile.
- **Skeleton:** card, row, chart and page; shape mirrors final layout.
- **EmptyState:** icon/illustration, title, explanation, primary action.
- **ErrorState:** plain-language message, retry and support route.
- **OfflineBanner:** offline, reconnecting, sync pending.
- **UndoAction:** shown after reversible completion/deletion where safe.

### 7.6 Component state contract
Every interactive component must define: default, hover (pointer devices), focus-visible, pressed, disabled, loading (where applicable), success (where applicable), error (where applicable), and selected/active (where applicable). Components must not rely on color alone to communicate state.

---

## 8. Screen states

### Global state rules
- **Loading:** use skeletons matching the final layout. Avoid a full-screen spinner for ordinary data fetches.
- **Empty:** explain why there is no content and provide the next useful action.
- **Error:** plain language, preserve user input, show Retry when retry is safe.
- **Success:** concise confirmation; update the affected content immediately.
- **Offline:** persistent but unobtrusive banner; disable only actions that cannot safely be queued. Never claim a write succeeded until confirmed by the server or safely queued.

| Key screen | Empty | Loading | Error | Success | Offline |
|---|---|---|---|---|---|
| Dashboard | Welcome checklist and create-first-item actions; no fake metrics | KPI and section skeletons | Section-level retry; keep other sections visible | Updated cards and brief toast after quick action | Show last fetched data with stale label; disable unsafe refresh-dependent actions |
| Tasks | “No tasks yet” with Add task | Row skeletons | Inline list error + retry; preserve filters | New/updated task appears; completion can be undone | Show cached tasks if available; mark changes pending only if queued |
| Task editor | N/A; blank form is the creation state | Load record fields | Field errors and save error; retain draft | Close or return with updated task | Keep draft locally in current session; clearly mark unsaved |
| Calendar | No events for selected range with Add event | Calendar skeleton/grid placeholder | Retry event fetch; preserve selected date | Event appears in correct slot | Show cached calendar with last-updated timestamp; do not promise reminders offline |
| Event editor | Blank form | Load event | Validation and save failure inline | Return to calendar with event | Preserve draft and indicate unsaved state |
| Finance overview | Explain no transactions; Add transaction | Summary and chart skeletons | Show failed section separately; retry | Totals and charts recalculate | Show cached values with stale warning; block unsupported writes |
| Transactions | “No transactions yet” + Add transaction | Table/row skeletons | Retry and preserve filters | New transaction at top of sorted list | Cached history read-only unless safe queueing is implemented |
| Accounts / Budgets | Guided create-first-account/budget state | Card/row skeletons | Retry affected section | Balance/budget values update | Mark cached data stale; no false bank sync status |
| Habits | Prompt to create first habit | Habit item skeletons | Retry history/schedule load | Check-in updates streak and history | If check-in is queued, label pending; otherwise require reconnection |
| Goals | “Create your first goal” | Goal card skeletons | Retry and preserve filters | Progress/milestone updates | Cached read-only view; edits clearly unsaved |
| Reports | Explain that more activity is needed | Chart skeletons | Retry report query | New period/data reflected | Show last generated period and stale notice |
| Notifications | “You're all caught up” | Notification row skeletons | Retry list; do not lose unread state | Read state and count update | Show cached notices; pause remote actions |
| Settings | Defaults with clear explanation | Form skeleton or local shell | Field-level save errors | Saved confirmation | Keep edits as draft; do not silently discard |
| Auth / onboarding | Empty form / first step | Submit button loading | Inline error and retry/resend | Route to next step | Explain connection required; do not imply account creation succeeded |

---

## 9. Responsive behaviour

### Breakpoints
- **Mobile:** 0–639px.
- **Tablet:** 640–1023px.
- **Desktop:** 1024–1439px.
- **Wide desktop:** 1440px and above.

Use content-driven layout changes rather than merely scaling desktop components down.

### Mobile
- Single-column content.
- Bottom navigation for five primary destinations; More menu for secondary modules.
- 16px page gutters; 16px card padding.
- 44×44px minimum touch target (prefer 48px for primary actions).
- Tables become stacked rows or horizontally scroll only when preserving column relationships is essential; provide clear scroll affordance.
- Calendar defaults to agenda with compact date selector.
- Dialogs become full-screen pages or bottom sheets depending on task complexity.
- Keep primary action reachable with one hand where practical.
- Respect safe-area insets and virtual keyboard; focused fields must remain visible.
- No hover-only affordances.

### Tablet
- Compact side navigation or drawer.
- Two-column dashboard where space allows.
- Finance and reports can use two-column card grids.
- Calendar week view remains available; month grid adapts cell content.
- Side panels may become modal sheets.
- Page gutters 24px.

### Desktop
- Persistent sidebar; collapsible to icon rail.
- Dashboard uses 12-column grid; avoid excessive max-width.
- Tables show full metadata and keyboard shortcuts.
- Task/event details use side panels when context should remain visible.
- Hover states and tooltips available, but keyboard focus must be equivalent.
- Page gutters 32px; content max width 1440px.

### Responsive acceptance checks
- Test widths: 360, 390, 768, 1024, 1280 and 1440px.
- No unintended horizontal overflow.
- No clipped dialogs or hidden primary actions.
- Forms remain usable with mobile keyboard open.
- Charts reflow and retain labels/legends.
- Navigation and active state remain understandable at every breakpoint.

---

## 10. Accessibility

Target **WCAG 2.2 AA** for all core workflows.

### 10.1 Contrast
Use WCAG contrast calculations against actual rendered surfaces:
- Normal text: at least 4.5:1.
- Large text (18pt regular or 14pt bold and above): at least 3:1.
- UI components, borders needed to identify controls, and meaningful graphical objects: at least 3:1 against adjacent colors.
- Focus indicators: clearly visible and at least 3:1 contrast against adjacent colors.
- Do not use muted metadata colors for required instructions, form labels or essential values.
- Validate both themes; do not assume a color that passes in light mode passes in dark mode.

### 10.2 Keyboard interaction
- All actions reachable without a pointer.
- Logical tab order follows visual reading order.
- Visible focus ring on every interactive element.
- Enter/Space activates buttons and controls appropriately.
- Escape closes dialogs, menus, popovers and command palette where safe.
- Arrow keys operate menus, radio groups, tabs, date grids and listbox options according to ARIA patterns.
- Do not trap focus except inside modal dialogs; restore focus to the invoking control when closed.
- Provide skip-to-content link.
- Avoid positive tabindex values.

### 10.3 Screen readers and ARIA
- Use semantic landmarks: header, nav, main, aside and footer where appropriate.
- One descriptive H1 per page; headings must be nested logically.
- Every input has a persistent programmatic label; placeholders are not labels.
- Associate hint and error text with inputs using described-by relationships.
- Use `aria-live="polite"` for non-urgent save status and dynamic summary updates.
- Use `role="alert"` sparingly for urgent errors.
- Icon-only buttons require descriptive accessible names.
- Charts need a concise text summary and an accessible data table or equivalent.
- Progress bars expose current value, minimum, maximum and label.
- Status badges include text; color is supplementary.
- Calendar events expose date, time and title; keyboard navigation must be documented.
- Decorative icons are hidden from assistive technology.
- Announce task completion and habit check-in without moving focus unexpectedly.

### 10.4 Motion, zoom and touch
- Respect reduced-motion preference.
- Do not use flashing or rapid pulsing.
- Support browser zoom to 200% without loss of core content or functionality.
- Touch targets minimum 44×44 CSS pixels; spacing prevents adjacent accidental taps.
- Do not encode meaning solely through color, shape, position or sound.

### 10.5 Accessible financial and chart presentation
- Amounts include currency and semantic context (Income, Expense, Balance).
- Negative values are announced clearly; do not rely on red text or a minus sign alone.
- Chart legends and data points have readable names and values.
- Tables are available for all decision-relevant chart data.
- Date ranges and timezone context are explicit.

---

## 11. Content and interaction writing

- Use concise, direct language: “Add task”, “Save changes”, “No transactions yet”.
- Explain what happened and what the user can do next.
- Avoid blame: say “We couldn't save your task” rather than “You failed”.
- Use consistent terms: Task, Event, Transaction, Habit, Goal, Budget.
- Distinguish “Delete” from “Archive”; explain irreversible actions.
- Use localized date, time and currency formatting.
- Do not promise a reminder was delivered; say it is scheduled only when the delivery service confirms scheduling.
- Never describe manual financial records as bank-synced.

---

## 12. Design QA and handoff checklist

Before a screen is accepted:
- [ ] No purple-family colors or purple-tinted gradients in any state.
- [ ] Uses documented tokens; no unexplained one-off colors or spacing.
- [ ] One clear primary action.
- [ ] Desktop, tablet and mobile layouts specified and tested.
- [ ] Loading, empty, error, success and offline behavior defined.
- [ ] All controls have real behavior and accessible names.
- [ ] Keyboard and focus order verified.
- [ ] Contrast verified in light and dark themes.
- [ ] Forms preserve user input after recoverable failures.
- [ ] Charts have labels and accessible text/table alternatives.
- [ ] No fabricated values or misleading financial sync indicators.
- [ ] Reduced-motion preference respected.
- [ ] Destructive actions require confirmation.
- [ ] Screens use the shared component library consistently.

## 13. Implementation instruction

**Follow `DESIGN.md` on every UI task.** Before implementing or modifying a screen:
1. Read this document and identify the relevant screen, components, tokens and states.
2. Reuse existing components where they meet this specification.
3. If a required component is missing, add it to the shared library rather than creating a one-off visual pattern.
4. Implement functional behavior and all relevant states, not just the happy-path screenshot.
5. Verify responsive layouts, accessibility and the no-purple rule before marking the task complete.
6. If a product requirement conflicts with this design brief, document the conflict and resolve it explicitly; do not silently invent a new visual system.

**Non-negotiable:** Purple is not an approved brand or semantic color. If a third-party library introduces purple defaults, override them with the documented tokens.
