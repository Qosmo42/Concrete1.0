# HelpHands Backend API Reference

Base URL: `http://localhost:8080/api`

All request and response bodies use `application/json`. Error messages are returned directly because `server.error.include-message=always` is enabled.

## Authentication & Authorization

- Protected routes require `Authorization: Bearer <token>`.
- Each `POST /api/auth/register` or `POST /api/auth/login` generates a new UUID token stored on the user's `account.token` column (rotating any previous token).
- Admin routes (`/api/admin/**`) require `ROLE_admin`.
- Public routes: `POST /api/auth/**`, `GET /api/opportunities`, `GET /api/help-requests`, `/error`.

## Models

### User

Password and token fields are omitted via `@JsonIgnore`.

```json
{
  "id": 1,
  "name": "Sample Volunteer",
  "email": "volunteer@example.com",
  "location": "Austin, TX",
  "role": "volunteer",
  "savedIds": ["harvest-food-drive"]
}
```

### Application

```json
{
  "id": 1,
  "userId": 1,
  "opportunityId": "harvest-food-drive",
  "status": "Confirmed",
  "note": "Available for the full morning shift.",
  "appliedAt": "2026-12-22T10:00:00Z"
}
```

### HelpRequest

`userId` and `pledgers` are hidden via `@JsonIgnore`; `supporters` is derived from `pledgers.size()`.

```json
{
  "id": 1,
  "title": "Need volunteers for weekend food packing",
  "category": "Food Relief",
  "location": "Austin, TX",
  "urgency": "High",
  "status": "In Review",
  "requesterName": "Sample Volunteer",
  "description": "Looking for 4 volunteers to sort produce boxes on Saturday morning.",
  "createdAt": "2026-12-22T10:00:00Z",
  "supporters": 1
}
```

## Endpoints

### `GET /api/health` (Public)

Returns `{ "status": "ok", "service": "helphands-backend", "database": "mysql|sqlite", "opportunities": 0, "helpRequests": 0, "timestamp": "..." }`.

### `POST /api/auth/register` (Public)

Validation constraints:
- `name`: `@NotBlank`
- `email`: `@Email`, `@NotBlank` (trimmed & lowercased)
- `password`: `@NotNull`, `@Size(min = 8)`
- `location`: optional string
- `role`: `@NotNull`, `@Pattern("volunteer|help-seeker")`

Responses:
- `200 OK`: `{ "token": "...", "user": { ... } }`
- `400 Bad Request`: validation failure
- `409 Conflict`: `"Email already registered"`

### `POST /api/auth/login` (Public)

Validation constraints:
- `email`: `@NotBlank` (trimmed & lowercased)
- `password`: `@NotBlank`

Responses:
- `200 OK`: `{ "token": "...", "user": { ... } }`
- `401 Unauthorized`: `"Wrong email or password"`

### `POST /api/auth/logout` (Authenticated)

Clears `account.token` so the current Bearer token can no longer be used, returning `{ "message": "Logged out" }`.

### `POST /api/auth/change-password` (Authenticated)

Body validation:
- `currentPassword`: `@NotBlank`
- `newPassword`: `@NotNull`, `@Size(min = 8)`

Verifies `currentPassword` against the stored BCrypt hash, updates the password, rotates the session token, and returns `{ "token": "...", "user": { ... } }` (`401 Unauthorized` if current password is wrong).

### `POST /api/contact` (Public)

Body validation:
- `name`: `@NotBlank`, `@Size(max = 120)`
- `email`: `@Email`, `@NotBlank`
- `subject`: `@NotBlank`, `@Size(max = 160)`
- `message`: `@NotBlank`, `@Size(min = 10, max = 2000)`

Saves and returns the created `ContactMessage`.

### `GET /api/me` (Authenticated)

Returns the current `User` object.

### `PATCH /api/me` (Authenticated)

Updates the authenticated user's profile (`name` required max 120, `location` optional max 160) and returns the updated `User`.

### `GET /api/opportunities` (Public)

Returns a JSON array of opportunity objects loaded from `opportunity.json`, with `availableSlots` overridden by the live `opportunity.available_slots` column value.

Optional query params:
- `category` (exact match, case-insensitive)
- `location` (substring match, case-insensitive)
- `search` (substring match across `title`, `shortDescription`, `category`, and `location`)

### `GET /api/opportunities/categories` (Public)

Returns a sorted JSON array of distinct opportunity categories.

### `GET /api/opportunities/{id}` (Public)

Returns a single opportunity JSON object with live `availableSlots`, or `404 Not Found` (`"Opportunity not found"`).

### `POST /api/saved/{id}` (Authenticated)

Toggles `{id}` in the user's `savedIds` set and returns the updated `Set<String>`.

### `GET /api/applications` (Authenticated)

Returns all `Application` records owned by the authenticated user.

### `POST /api/applications/{id}` (Authenticated)

Body validation:
- `note`: optional, `@Size(max = 1000)`

Behavior:
- Runs inside `@Transactional` with a `PESSIMISTIC_WRITE` row lock on the target `Opportunity`.
- Decrements `availableSlots` by 1 and creates an `Application` with status `Confirmed`.

Responses:
- `200 OK`: created `Application`
- `404 Not Found`: `"Opportunity not found"`
- `409 Conflict`: `"Already applied"` or `"This shift is full"`

### `DELETE /api/applications/{id}` (Authenticated)

Behavior:
- Runs inside `@Transactional` with a `PESSIMISTIC_WRITE` row lock on the target `Opportunity`.
- Deletes the user's application and increments `availableSlots` by 1.

Responses:
- `200 OK`: empty body
- `404 Not Found`: `"Opportunity not found"` or `"No application"`

### `GET /api/help-requests` (Public)

Returns all `HelpRequest` records. Supports optional query params `status` and `category` (exact match, case-insensitive).

### `GET /api/help-requests/mine` (Authenticated)

Returns all `HelpRequest` records created by the authenticated user.

### `GET /api/help-requests/{id}` (Public)

Returns a single `HelpRequest` record, or `404 Not Found` (`"Request not found"`).

### `POST /api/help-requests` (Authenticated)

Body validation:
- `title`: `@NotBlank`, `@Size(max = 200)`
- `category`: `@NotBlank`
- `description`: `@NotBlank`, `@Size(max = 2000)`
- `location`: `@NotBlank`
- `urgency`: `@NotBlank`

Sets `userId` and `requesterName` from the authenticated user and initializes `status` to `"In Review"`.

### `PATCH /api/help-requests/{id}` (Authenticated, owner only)

Updates a help request's `title`, `category`, `description`, `location`, and `urgency` while its status is `"In Review"`. Returns `403 Forbidden` if called by another user or `409 Conflict` if the request is no longer in review.

### `DELETE /api/help-requests/{id}` (Authenticated, owner or admin)

Deletes the specified help request (`403 Forbidden` if called by a non-owner non-admin, `404 Not Found` if missing).

### `POST /api/help-requests/{id}/pledge` (Authenticated)

Adds the authenticated user's ID to the request's `pledgers` set (idempotent per user) and returns the updated `HelpRequest`.

Responses:
- `200 OK`: updated `HelpRequest`
- `404 Not Found`: `"Request not found"`

### `DELETE /api/help-requests/{id}/pledge` (Authenticated)

Removes the authenticated user's ID from the request's `pledgers` set (idempotent) and returns the updated `HelpRequest`, or `404 Not Found`.

### `GET /api/admin/summary` (Admin)

Returns `{ "users": 0, "opportunities": 0, "applications": 0, "helpRequests": 0 }`.

### `GET /api/admin/users` (Admin)

Returns all `User` records across the platform (`password` and `token` remain hidden via `@JsonIgnore`).

### `GET /api/admin/contacts` (Admin)

Returns all submitted `ContactMessage` records.

### `GET /api/admin/applications` (Admin)

Returns all `Application` records across all users. Supports optional `?status=` filter (exact match, case-insensitive).

### `PATCH /api/admin/applications/{id}` (Admin)

Body validation:
- `status`: `@NotNull`, `@Pattern("Pending|Confirmed|Completed|Rejected|Withdrawn")`

Responses:
- `200 OK`: updated `Application`
- `400 Bad Request`: invalid status value
- `404 Not Found`: `"Application not found"`

### `PATCH /api/admin/help-requests/{id}` (Admin)

Body validation:
- `status`: `@NotNull`, `@Pattern("In Review|Active|Completed|Rejected")`

Responses:
- `200 OK`: updated `HelpRequest`
- `400 Bad Request`: invalid status value
- `404 Not Found`: `"Request not found"`
