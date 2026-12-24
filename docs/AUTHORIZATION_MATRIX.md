# Authorization Matrix

## Roles and gates

| Actor                                | Public pages                  | Participant routes/data                                                          | Admin business routes/data                                                 |
| ------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Guest                                | Published public content only | Redirect to login                                                                | Redirect to login                                                          |
| Unverified participant               | Public content                | Redirect to verification                                                         | Forbidden/role denied                                                      |
| Verified participant                 | Public content                | Own registrations only; draft/revision mutations subject to policy and readiness | Forbidden                                                                  |
| Unverified admin                     | Public content                | Forbidden                                                                        | Redirect to verification                                                   |
| Verified admin without confirmed 2FA | Public content                | Forbidden                                                                        | Redirect to shared security enrollment; cannot enter admin business routes |
| Verified admin with confirmed 2FA    | Public content                | Participant-only routes remain forbidden                                         | Admin routes, with policy authorization                                    |

## Protected areas

| Area                                                                                  | Server-side protection                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Participant dashboard and registration list/detail                                    | `auth`, `verified`, `role:participant`; owner scoping and `RegistrationPolicy`                                                                          |
| Draft edit/submit, members, documents                                                 | Participant middleware; registration/member/document policies; scoped route binding; readiness checked by service at mutation time                      |
| Admin dashboard, events, competitions, requirements, registrations, content, activity | `auth`, `verified`, `role:admin`, `admin.2fa`; resource policies in controllers                                                                         |
| Admin private document download                                                       | Admin middleware, registration/document policies, requested document must belong to registration, private disk allowlist, throttled route, audit event  |
| Shared security enrollment/password confirmation                                      | Authenticated shared settings/Fortify endpoints; deliberately outside admin business middleware; sensitive Fortify routes require password confirmation |
| Public event/competition/announcement/timeline                                        | Publication scopes and explicit DTOs; unpublished/future announcements are inaccessible                                                                 |

Registration review routes allow only submitted-state approval/rejection when the competition is explicitly unlimited with null quota; revision also requires a configured deadline. All routes require confirmed admin 2FA and resource authorization. CSV export is not implemented. UI visibility does not grant access.

This matrix is based on route and policy source review. Full HTTP authorization regression tests require PostgreSQL and should be rerun locally.
