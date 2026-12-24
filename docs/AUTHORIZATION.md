# Authorization

Phase 8 route/role summary: see [AUTHORIZATION_MATRIX.md](AUTHORIZATION_MATRIX.md). Admin business routes retain verified admin plus confirmed 2FA middleware; shared Fortify enrollment remains outside this group.

## Administrator management routes

`routes/admin.php` groups all admin business functions behind `auth`, `verified`, `role:admin`, and `admin.2fa`. Resource mutations additionally call the corresponding Laravel policy. The shared security settings and Fortify enrollment routes remain outside the business group so an administrator can complete required 2FA enrollment. Admin document downloads require both registration and document view policies and enforce parent/child IDs.

## Roles and enforcement

The only supported account roles are `participant` and `admin`. `UserRole` is a string-backed enum, the PostgreSQL check constraint permits only those values, the default is participant, and roles are not mass assignable. Registration accepts no role assignment. The `role` middleware uses `tryFrom` against the raw role value and returns 403 for unknown or mismatched roles.

Authorization is server-side. Frontend role data is for presentation only. Admin authorization requires both the admin role and confirmed Fortify two-factor authentication (`User::canAccessAdministration()`).

## Permission matrix

| Capability                           | Guest                        | Unverified participant/admin | Verified participant                                                                                             | Verified admin without confirmed 2FA | Verified admin with confirmed 2FA |
| ------------------------------------ | ---------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------------------- |
| Public event information             | Published public information | Published public information | Published public information                                                                                     | Published public information         | Published public information      |
| Participant dashboard                | Login redirect               | Verification redirect        | Allow                                                                                                            | Deny                                 | Deny                              |
| Admin dashboard                      | Login redirect               | Verification redirect        | Deny                                                                                                             | Deny / security setup redirect       | Allow                             |
| View a registration                  | Deny                         | Deny                         | Own registration only                                                                                            | Deny                                 | Admin policy allows               |
| Create/edit participant registration | Deny                         | Deny                         | Own drafts only when the competition is ready; current policy gates block activation pending organizer decisions | Deny                                 | No participant route access       |
| Review/approve/reject registration   | Deny                         | Deny                         | Deny                                                                                                             | Deny                                 | Admin policy allows future action |
| View registration document metadata  | Deny                         | Deny                         | Own registration only                                                                                            | Deny                                 | Admin policy allows               |
| Delete account                       | Disabled                     | Disabled                     | Disabled                                                                                                         | Disabled                             | Disabled                          |

Policies do not create controllers or expose APIs. Administrative policy abilities are groundwork only; controllers and workflow actions must still enforce middleware and validation.

Participant dashboard aggregates and recent/action-required registration records are queried only by the authenticated participant's user id. Public schedules and announcements continue to use published event/competition scopes. Frontend route visibility is presentation only; registration detail, edit, and document download requests still pass their existing ownership policies.

## Middleware and route protection

- `role:participant` and `role:admin` use `EnsureUserHasRole`.
- `admin.2fa` uses `EnsureAdminHasConfirmedTwoFactor`.
- `/dashboard` is named `dashboard` for Starter Kit compatibility and requires `auth`, `verified`, and participant role.
- `/admin` is named `admin.dashboard` and requires `auth`, `verified`, admin role, and confirmed 2FA.
- Shared dashboard navigation links select `/dashboard` for participants and `/admin` for administrators. The backend still rejects administrators on the participant-only route.
- Fortify's auth, signed verification, password confirmation, CSRF, and throttling middleware remain enabled.
- Authenticated, verified participants and administrators can open `GET /settings/security` without a fresh password confirmation. Fortify's enable, confirm, QR, setup key, and recovery endpoints remain protected by `auth` and `password.confirm`; stale JSON requests receive Laravel's password-confirmation response (423). Guests remain redirected by `auth`, and unverified users by `verified`.
- An administrator without confirmed 2FA is redirected from `/admin` to security setup and cannot access management policies. Enrollment uses Fortify's normal confirmation timestamp; no application bypass is used. The Fortify disable endpoint returns 403 for an administrator.
- The 403 explicitly produced by application middleware in this 2FA flow is the administrator's forbidden disable request. Role mismatches are also forbidden. A reported browser 403 without its Network request cannot be attributed to a particular endpoint; inspect method, URL, and route before treating it as the expected disable guard.

## Policies and resource ownership

Policies exist for Event, Competition, Registration, RegistrationMember, RegistrationDocument, Announcement, and Timeline models. Participants can view only registrations they own and member/document records derived from those registrations. During Phase 5 participants can mutate only their own draft/revision registrations and members/documents while the availability service permits it. They cannot alter review state, approve/reject, modify submitted records, or access documents through public storage URLs. Download routes authorize against the owning registration.

Published event information is public. Draft/unpublished data is hidden from guests and participants. Admin policy access to draft configuration requires confirmed 2FA. Event and competition deletion is denied to preserve historical records. Announcement and timeline management abilities are admin-only and 2FA-gated.

## Pending rules and safeguards

- Registration withdrawal and post-deadline revision rules remain unavailable pending organizer confirmation.
- Account deletion is disabled because participant-data retention and deletion rules are not established and Phase 2 foreign keys preserve historical registrations.
- No admin accounts are seeded. Provision each administrator deliberately with the Artisan command.
- Admin account recovery needs an operator identity-verification procedure; there is no public 2FA bypass.
- Production SMTP, HTTPS, secure deployment secrets, and host/proxy configuration remain deployment prerequisites.
