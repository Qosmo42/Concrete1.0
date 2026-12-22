
# HAI+ Laravel Development Rules

## 1. Core Development Principles

- Implement the smallest complete change that satisfies the task.
- Prioritize correctness, security, simplicity, and token efficiency.
- Reuse existing components, services, utilities, and architectural patterns.
- Preserve working functionality and existing security controls.
- Never invent business requirements.
- Do not expand the task beyond its requested scope.
- Default to local development.
- Never access production, commit, push, or deploy without explicit permission.

## 2. Execution Modes

Default execution mode: TARGETED FIX.

The current task determines the execution scope.

### MODE 1: TARGETED FIX (DEFAULT)

Use for feature implementation, bug fixes, UI changes, frontend slicing, copywriting, and backend improvements.

Rules:

- Implement only the explicitly requested changes.
- Use Graphify for targeted navigation.
- Read only directly relevant files, functions, and dependencies.
- Read only relevant PRD sections when business requirements are needed.
- Do not read the entire PRD or design documentation for minor changes.
- Avoid full-codebase scans and broad exploratory searches.
- Do not audit unrelated modules.
- Do not repeat previous inspections.
- Do not recheck completed features unless required by the current change.
- Do not introduce unrelated refactoring or optimization.
- Do not perform speculative improvements.
- Do not load unrelated skills.
- Do not execute tests, lint, builds, migrations, browser testing, or regression testing unless explicitly requested.
- Do not automatically refresh the entire Graphify graph.
- Preserve all backend security and database safety requirements.
- Stop immediately after the requested implementation is complete.

Untested changes must be reported as implemented, not verified.

### MODE 2: VALIDATION

Activate only when explicitly requested.

Use for targeted verification of implemented features.

Rules:

- Validate only affected functionality.
- Inspect only relevant files, endpoints, and dependencies.
- Run targeted tests only.
- Follow database isolation requirements.
- Follow applicable API security requirements.
- Do not run full regression unless explicitly requested.
- Do not audit unrelated features.
- Update Graphify only when relevant.
- Report actual validation results and blockers.

### MODE 3: FULL AUDIT

Activate only when explicitly requested.

Use for release preparation, comprehensive security review, and full regression testing.

Rules:

- Perform comprehensive review of the requested scope.
- Follow the complete Laravel API testing workflow.
- Run targeted tests followed by full regression.
- Review authorization, ownership, validation, side effects, and security.
- Refresh Graphify as required.
- Report actual commands, results, coverage gaps, and blockers.
- Do not deploy without explicit permission.

## 3. Scope Control

### STRICT FE ONLY

When a task is frontend-only:

- Modify only relevant frontend files and components.
- Use existing API contracts.
- Use existing design system and reusable components.
- Do not modify backend, controllers, services, models, API contracts, migrations, or database structure.
- Do not inspect backend implementation unless explicitly required to resolve a direct dependency.
- Report missing backend functionality as a blocker.
- Do not implement fake functionality or bypass backend validation.
- Do not perform backend audits.

### BACKEND ONLY

When a task is backend-only:

- Modify only relevant routes, controllers, services, models, middleware, policies, validation, and database requirements.
- Do not modify frontend files.
- Preserve API compatibility where possible.
- Do not change unrelated endpoints.
- Do not audit unrelated backend modules.
- Preserve security and ownership restrictions.

### TARGETED FULLSTACK

When frontend and backend changes are explicitly requested:

- Modify only directly affected frontend and backend components.
- Preserve existing API contracts where possible.
- Do not expand into unrelated modules.
- Report breaking changes or dependencies briefly.

## 4. Token Efficiency Rules

These rules apply to all execution modes.

- Use concise reasoning and concise output.
- Prefer targeted Graphify queries over broad codebase searches.
- Read only relevant source ranges when possible.
- Do not repeatedly read unchanged files.
- Do not repeatedly load the same skill during one task.
- Do not read unrelated documentation.
- Do not scan vendor, node_modules, generated assets, runtime storage, or unrelated directories.
- Avoid unnecessary command execution.
- Avoid duplicate verification.
- Avoid excessive planning for straightforward fixes.
- Do not generate lengthy implementation plans unless requested.
- Do not create additional documentation unless requested.
- Do not add dependencies unless explicitly approved.
- Do not ask unnecessary clarification questions.
- If requirements are sufficiently clear, implement directly.
- If blocked by a security risk, destructive operation, or unresolved business requirement, report the blocker briefly.
- Do not continue searching unrelated files after the requested change is complete.

Token efficiency must not weaken authorization, validation, privacy, database integrity, or security.

## 5. Project Workflow

1. Identify the requested scope and execution mode.
2. Use Graphify to locate relevant source files.
3. Read only the necessary implementation and requirements.
4. Load only applicable skills.
5. Implement the smallest complete change.
6. Perform validation only when authorized by the selected execution mode.
7. Report the result concisely.
8. Stop.

Project references:

- PRD: `design/reference/PRD_HAIapp.pdf`
- Design system: `DESIGN.md`
- UI reference: `hai-plus.figcraft`
- Project skills: `.agents/skills/`
- Graphify index: `graphify-out/graph.json`

Reference rules:

- Read only relevant PRD sections.
- Use DESIGN.md only when needed for UI decisions.
- Use hai-plus.figcraft as a read-only design reference.
- Mockup values do not establish business rules.
- Do not modify design assets unless explicitly requested.
- Report missing or conflicting requirements instead of inventing them.

## 6. Antislop

Antislop is a filter, not a style guide.

Its purpose is to prevent generic AI slop in generated UI, copy, and code without prescribing aesthetics.

Default project preference: DURING.

Follow the installed Antislop skill's original mode resolution rules.

Mode priority:

1. Explicit session instruction.
2. Resolved global or project preference, when supported by the installed skill.
3. Ask only if no valid mode is resolved.

Do not ask repeatedly when the mode is already resolved.

Announce the active mode once using the installed skill's required wording and actual preference source.

Installed skill paths:

### Core Filter

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop/SKILL.md`

### UI / Visual

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop-ui/SKILL.md`

### Copywriting

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop-copywriting/SKILL.md`

### Human / People

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop-human/SKILL.md`

### Mobile Layout

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop-layoutmobile/SKILL.md`

### Code Comments

`C:/Users/genji/.codex/plugins/cache/anti-slop/antislop/4.0.1/skills/antislop-code/SKILL.md`

Rules:

- Use the core filter according to its installed instructions.
- Load only matching supplementary skills.
- Do not load all Antislop skills for every task.
- Do not install duplicate project copies.
- Do not perform unrelated Antislop audits.
- Follow explicit session overrides.

## 7. Ponytail

Use the enabled Ponytail plugin for concise and minimal implementation.

Installed skill:

`C:/Users/genji/.codex/plugins/cache/ponytail/ponytail/5.3.3/skills/ponytail/SKILL.md`

Review skill:

`C:/Users/genji/.codex/plugins/cache/ponytail/ponytail/5.3.3/skills/ponytail-review/SKILL.md`

Rules:

- Follow documented activation and level requirements.
- Prefer existing code over new abstractions.
- Implement the smallest complete solution.
- Avoid unnecessary architecture changes.
- Avoid speculative optimization.
- Do not duplicate existing utilities or components.
- Do not weaken security, validation, accessibility, or existing tests.
- Use the review skill only when requested or required by the selected validation mode.
- Do not automatically perform a full review after minor fixes.

## 8. Caveman

Use Caveman when available.

Rules:

- Follow the installed skill instructions.
- Use concise communication.
- Avoid unnecessary narration.
- Avoid repetitive explanations.
- Keep progress reports and final reports short.
- Do not sacrifice correctness or security for brevity.
- Do not search for or install Caveman if unavailable unless explicitly requested.

## 9. Frontend Skills

Project frontend skills:

- `.agents/skills/design-taste-frontend/`
- `.agents/skills/taste-skill/`
- `.agents/skills/web-design-guidelines/`

Load skills selectively based on the task.

### Major UI or Layout Changes

Use relevant frontend design skills for:

- New pages.
- Frontend slicing.
- Dashboard layouts.
- Responsive layout changes.
- Form redesign.
- Modal design.
- Navigation changes.
- Significant UX improvements.

### Minor UI Changes

For minor changes such as:

- Text replacement.
- Label changes.
- Icon replacement.
- Spacing adjustments.
- Small alignment fixes.
- Existing dropdown styling.

Reuse existing design system and components.

Do not load all frontend skills or reread the entire design reference unless necessary.

## 10. HAI+ Frontend Rules

- Preserve the existing HAI+ visual identity.
- Use a minimal, clean, professional interface.
- Preserve the intended desktop layout.
- Preserve bottom navigation for Member KOL where applicable.
- Ensure responsive desktop, tablet, and mobile layouts.
- Do not redesign unrelated pages.
- Maintain consistent typography, colors, spacing, borders, and component states.
- Use existing icons and design tokens.
- Preserve keyboard accessibility and visible focus states.
- Use semantic form labels.
- Preserve existing validation messages.
- Do not expose private data through frontend state, storage, or URLs.
- Do not rely on frontend validation as the only security control.
- Do not create fake production data to hide missing API functionality.
- Preserve working functionality.

## 11. Backend API Security

These rules are mandatory in every execution mode whenever applicable to the requested change.

### Database Identifiers

- Use Laravel `id()` and `foreignId()->constrained()` for domain PK/FK in MySQL.
- Keep `BIGINT UNSIGNED` on both sides of each numeric relationship.
- Framework session and queue string keys follow their native formats.
- Give each domain resource exposed by REST, downloads, or exports an immutable lowercase UUID v4 `public_id`.
- Apply `NOT NULL` and `UNIQUE` constraints.
- Generate UUIDs automatically.
- Validate UUID v4 format in route and payload identifiers.
- Resolve UUIDs within authorized queries.
- Retain numeric identifiers for internal joins, audit storage, and transactions.
- Backfill existing resources without rekeying or removing rows.

### Authentication and Authorization

- Require authentication for protected endpoints.
- Apply role-based authorization.
- Scope member reads, writes, exports, and downloads to the authenticated owner.
- Verify nested resources belong to the requested parent.
- Signed URLs and UUIDs must remain subject to authorization and ownership checks.
- Admin Operational must only receive data and actions permitted by the PRD.
- Never bypass authentication or authorization for frontend convenience.
- Preserve CSRF protection.
- Preserve secure session handling and session rotation where applicable.
- Use HTTPS-only session cookies in production.

### Input Validation and Data Integrity

- Validate all applicable server-side inputs.
- Write only explicitly allowed fields.
- Preserve foreign key and uniqueness constraints.
- Use transactions for related state changes.
- Preserve idempotency for check-ins and point credits.
- Prevent duplicate submissions where business rules require uniqueness.
- Do not rely on disabled frontend buttons as the only duplicate prevention.
- Preserve relevant concurrency protection.
- Do not silently overwrite existing user records.

### API Responses and Exports

- Whitelist response and CSV fields.
- Expose public identifiers as `id` and in relationship fields.
- Keep internal numeric PK/FK out of public API responses.
- Never expose credentials, private file keys, or unnecessary personal data.
- Protect private media access.
- Prevent cross-account exports and downloads.
- Prevent CSV injection in applicable CSV fields.
- Return generic error responses for denied, missing, or failed resources.
- Preserve useful validation fields and rate-limit headers.
- Keep stack traces, SQL, sensitive payloads, and credentials out of API errors and database-error logs.

### Rate Limiting

- Apply named rate limiters to public and authenticated API traffic.
- Preserve tighter limits for login and uploads.
- Do not weaken existing rate limits.

### Migration Safety

- Describe relevant migration risks, locks, and breaking changes.
- Preserve existing data.
- Never delete or overwrite user data without approval.
- Do not execute destructive migrations.
- Do not execute migrations unless explicitly authorized.
- Identify directly relevant conflicting data before applying new constraints.
- Report migration blockers concisely.

## 12. Graphify

Official source:

`https://github.com/Graphify-Labs/graphify`

Installed CLI:

`C:/Users/genji/.local/bin/graphify.exe`

Recorded installed version: `0.9.112`

Installed skill:

`C:/Users/genji/AppData/Roaming/uv/tools/graphifyy/Lib/site-packages/graphify/skill-codex.md`

Additional references:

`skills/codex/references/`

### Targeted Graphify Usage

When `graphify-out/graph.json` exists, use targeted queries to locate relevant files and dependencies.

Examples:

    graphify query "<specific question>"
    graphify explain "<symbol>"
    graphify path "<A>" "<B>"
    graphify affected "<symbol>"

Rules:

- Use Graphify for structural navigation.
- Query only the current task.
- Do not perform broad graph exploration.
- Do not repeatedly query the same information.
- Inspect relevant source locations before modifying code.
- Fall back to targeted source search if Graphify lacks the answer.
- Graphify does not establish PRD semantics or business requirements.
- Graphify does not prove runtime behavior.
- Graphify may not represent all dynamic Laravel relationships.
- Do not rely on the graph as the sole source of correctness.

### Graphify Refresh Policy

TARGETED FIX:

- Do not automatically refresh the entire graph.
- Report if structural changes may leave the graph outdated.
- Update only when explicitly requested or directly necessary and authorized.

VALIDATION:

- Refresh when relevant to the requested validation.

FULL AUDIT:

- Refresh Graphify as part of the authorized audit workflow.

### Graphify Commands

Initial local AST workflow:

    graphify extract . --code-only --no-cluster
    graphify cluster-only . --no-label

Graph update:

    graphify update .

Offline update:

    graphify update . --no-cluster
    graphify cluster-only . --no-label

Run these commands only when authorized by the execution mode or explicit task instructions.

Configuration:

- `.graphifyrc`
- `.graphifyignore`
- `.gitignore`

Generated outputs:

- `graphify-out/graph.json`
- `graphify-out/GRAPH_REPORT.md`
- `graphify-out/graph.html`

### Graphify Security

- Keep Graphify local.
- Never upload project code without authorization.
- Do not enable external semantic extraction without permission.
- Exclude secrets, credentials, environment files, dependencies, runtime storage, generated assets, and database files.
- Do not bypass exclusions to repair a sparse graph.
- Inspect new sensitive paths before authorized rebuilds.
- Preserve existing Git hooks.
- Do not install Git hooks without explicit permission.

## 13. Laravel API Testing

Project testing skill:

`.agents/skills/laravel-api-testing/SKILL.md`

The skill remains discoverable and read-only.

Testing workflow depends on the selected execution mode.

### TARGETED FIX

- Do not automatically run tests.
- Do not automatically create or modify test files.
- Do not execute full regression.
- Preserve existing tests and testing infrastructure.
- Report implementation as untested.
- Report relevant validation requirements or blockers briefly.

### VALIDATION

- Read the relevant API testing skill instructions.
- Identify affected endpoints.
- Verify testing database isolation before executing tests that may mutate data.
- Run targeted tests for affected functionality.
- Create or modify relevant tests only when requested or necessary for the authorized validation.
- Do not run unrelated tests.
- Do not run full regression unless requested.
- Report actual results.

### FULL AUDIT

- Read relevant PRD and API contracts.
- Inspect affected routes, controllers, models, services, middleware, policies, and validation.
- Identify affected endpoints and business requirements.
- Verify testing database isolation.
- Create or update relevant automated feature tests.
- Run targeted tests.
- Analyze failures and root causes.
- Run full regression.
- Report actual results, uncovered scenarios, and blockers.

## 14. Testing Database Isolation

Mandatory whenever testing is executed.

Before tests that may mutate data:

    php artisan test --filter=TestingDatabaseIsolationTest

Preserve the existing database isolation infrastructure.

- `phpunit.xml` forces testing mode.
- Use SQLite `:memory:` for isolated testing.
- Preserve an empty testing database URL.
- `tests/TestCase.php` must reject cached or unsafe configuration before providers boot.
- Map configured SQL connections to SQLite memory as implemented.
- Preserve disabled Redis connections during isolated testing.
- Re-audit directly relevant explicit or dynamic connections when introduced.
- Re-audit directly relevant external side effects when introduced.
- Never run automated tests against production databases.
- Never run destructive tests against development databases.
- Use factories and controlled test data.
- Fake external services when appropriate.
- Never expose credentials or secrets.

Do not weaken isolation guards to make tests pass.

## 15. API Test Coverage

When testing is explicitly authorized, cover applicable scenarios within the requested scope:

- Successful requests.
- Authentication.
- Role-based authorization.
- Resource ownership.
- Cross-account access.
- Valid and invalid signed links.
- Request validation.
- UUID generation and constraints.
- Malformed and internal identifiers.
- Invalid or missing resources.
- JSON response contracts.
- Database persistence.
- Write field allowlists.
- Business logic.
- Duplicate submissions.
- Relevant concurrency cases.
- Relevant edge cases.
- Rate limiting.
- Error handling and redaction.

Use the existing PHPUnit or Pest framework.

Laravel HTTP feature tests:

`tests/Feature/Api/`

Do not use curl or Postman as the default automated API testing method.

## 16. Testing Commands

Run only when authorized.

Targeted testing:

    php artisan test --filter=TestClassName

API feature testing:

    php artisan test tests/Feature/Api

Full regression:

    php artisan test

Rules:

- Verify database isolation first.
- Do not execute full regression in TARGETED FIX.
- Do not modify business logic merely to make tests pass.
- Do not remove or weaken assertions to hide failures.
- Do not skip failed tests without justification.
- Do not claim tests passed without execution.
- Report incomplete testing as incomplete.
- Report actual blockers when applicable.

## 17. Review Policy

TARGETED FIX:

- No automatic full code review.
- Inspect only dependencies necessary to implement the requested change safely.
- Preserve relevant security controls.
- Stop after implementation.

VALIDATION:

- Review affected functionality only.
- Check applicable correctness, authorization, ownership, validation, and side effects.

FULL AUDIT:

- Use the applicable Ponytail review skill.
- Review the requested audit scope comprehensively.
- Identify security issues, regressions, and coverage gaps.
- Do not claim release readiness when unresolved blockers exist.

## 18. Database and User Data Safety

Mandatory in all execution modes.

- Never access production databases without explicit authorization.
- Never expose database credentials.
- Never delete existing user data without permission.
- Never overwrite existing user data without permission.
- Never automatically resolve duplicate records by deleting rows.
- Never execute destructive commands.
- Never bypass constraints or validation to make an implementation succeed.
- Preserve existing user records and relationships.
- Report relevant data conflicts as blockers.
- Do not run migrations unless explicitly authorized.
- Use safe, targeted, read-only inspection when necessary to resolve a direct implementation dependency.

## 19. Git and Deployment

- Development locally by default.
- Do not initialize Git without permission.
- Do not create branches without permission.
- Do not stage files unless requested.
- Do not commit unless requested.
- Do not push unless requested.
- Do not merge branches unless requested.
- Do not deploy unless requested.
- Do not access production servers unless explicitly authorized.
- Preserve existing repository configuration and hooks.
- Do not modify unrelated Git settings.
- Do not assume the repository state from outdated documentation.

## 20. Plugin and Skill Management

- Use installed plugins and skills.
- Do not reinstall existing plugins.
- Do not create duplicate skill copies.
- Do not install additional dependencies without approval.
- Do not execute unreviewed installation scripts.
- Load only skills relevant to the current task.
- Follow original skill activation rules.
- Installed plugin cache versions may change after upgrades.
- If a recorded skill path has moved, resolve it through the enabled plugin's catalog and manifest.
- Verify the official source before updating references.
- Do not silently substitute an unrelated skill.
- Do not perform plugin installation checks unless required by the task.
- Never claim a plugin was successfully executed based only on file presence.

## 21. Command Restrictions

In TARGETED FIX mode, do not automatically execute:

- Full codebase scans.
- Global security audits.
- Full regression tests.
- Unit tests.
- Integration tests.
- End-to-end tests.
- Browser testing.
- Lint commands.
- Build commands.
- Database migrations.
- Database seeders.
- Full Graphify rebuilds.
- Dependency installation.
- Git commits.
- Git pushes.
- Deployment commands.

These activities require explicit authorization or an applicable execution mode.

Do not circumvent restrictions using alternative commands.

## 22. Reporting Format

Keep reports concise.

### TARGETED FIX Report

Status: IMPLEMENTED / PARTIAL / BLOCKED

Changes:
- Brief description of completed changes.

Files:
- Modified file paths.

Blockers:
- Relevant unresolved dependencies, if any.

Validation:
- Not executed unless explicitly authorized.

Do not include unrelated recommendations, lengthy technical explanations, or speculative improvements.

### VALIDATION Report

Status: PASS / FAIL / PARTIAL / BLOCKED

Scope:
- Affected features or endpoints.

Results:
- Tests executed.
- Passed.
- Failed.
- Skipped, if applicable.

Blockers:
- Relevant failure or coverage gaps.

### FULL AUDIT Report

Status: PASS / FAIL / PARTIAL / BLOCKED

Include:

- Scope reviewed.
- Commands executed.
- Endpoints tested.
- Test files created or modified.
- Total tests executed.
- Passed tests.
- Failed tests.
- Skipped tests.
- Root causes of failures.
- Remaining issues.
- Modified files.
- Relevant uncovered scenarios.
- Release blockers.

Do not claim verification, successful execution, or release readiness without evidence.

## 23. Final Execution Directive

Default to TARGETED FIX.

Implement the requested task directly.

Do not perform unrelated inspections.

Do not repeat completed work.

Do not expand the scope.

Do not execute unauthorized testing or deployment.

Preserve existing security and data integrity.

Report blockers honestly.

Keep output concise.

Stop after the requested work is complete.