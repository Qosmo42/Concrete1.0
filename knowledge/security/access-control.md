# Identity and access control

## Single sign-on
The Nimbus console and APIs support single sign-on through SAML 2.0 and OpenID Connect identity providers. User provisioning and deprovisioning are automated through SCIM.

## Role-based access control
Nimbus provides role-based access control with predefined and custom roles scoped to organisations, projects and individual endpoints. Multi-factor authentication can be enforced for all console users.

## Audit logging
Every administrative action and API key event is recorded in an immutable audit log that is retained for one year. Audit logs can be streamed to the customer's SIEM in near real time through a syslog or HTTPS log export.
