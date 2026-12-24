# Integrating OpenModmail into your own application

OpenModmail is built so other systems can read and drive it. Everything below exists today.

## HTTP API

- Create an API key in the dashboard (**Settings > API**) and send `Authorization: Bearer omk_...`.
- Each key has **scopes** (for example `tickets.read`, `tickets.reply`), so an integration only gets what it needs.
- Endpoints, pagination and errors: [API reference](../api/README.md). The interactive OpenAPI reference is at `/api/docs` on your instance.

Example: list open threads

```bash
curl -H "Authorization: Bearer $OMK_KEY" "https://support.example.com/api/v1/tickets?status=OPEN"
```

## Webhooks

Subscribe to events (`ticket.created`, `message.created`, ...) and receive signed `POST` requests. Verify the `sha256=` HMAC signature before trusting a payload. See [Webhooks](../api/webhooks.md), including the warning that `message.created` can contain internal notes.

## Common patterns

| Goal                                      | Use                                           |
| ----------------------------------------- | --------------------------------------------- |
| Post new threads to Slack or another chat | Webhook `ticket.created` to a small relay     |
| Create a thread from your own system      | API: create thread endpoint with a scoped key |
| Mirror replies into a CRM                 | Webhook `message.created`                     |
| Build your own reporting                  | API: list threads and analytics endpoints     |

## Customizing and extending

You may fork, modify and extend OpenModmail under the [license](../../LICENSE): keep the credit, keep the notices, and do not sell the software itself. Branding changes are described in [Branding](../configuration/branding.md) and [BRANDING.md](../../BRANDING.md). The code is a TypeScript monorepo; see [Architecture](../development/architecture.md).

## What does not exist yet

There is no plugin system and no first-party Slack, email or CRM connector. Use webhooks and the API to build them.
