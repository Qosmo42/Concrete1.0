# PLAI COLLECTIVA Entity Relationship Diagram

```mermaid
erDiagram
    USERS {
        bigint id PK
        string role
    }
    EVENTS {
        bigint id PK
        string slug UK
        smallint year UK
        string status
    }
    COMPETITIONS {
        bigint id PK
        bigint event_id FK
        string slug
        string registration_type
        string status
    }
    COMPETITION_REQUIREMENTS {
        bigint id PK
        bigint competition_id FK
        string name
        string type
        string applies_to
    }
    REGISTRATIONS {
        bigint id PK
        bigint competition_id FK
        bigint user_id FK
        bigint reviewed_by FK
        string registration_code UK
        string status
    }
    REGISTRATION_MEMBERS {
        bigint id PK
        bigint registration_id FK
        string full_name
        string member_role
    }
    REGISTRATION_DOCUMENTS {
        bigint id PK
        bigint registration_id FK
        bigint competition_id FK
        bigint competition_requirement_id FK
        bigint registration_member_id FK
        string disk
        string file_path
    }
    TIMELINES {
        bigint id PK
        bigint event_id FK
        bigint competition_id FK
        string title
    }
    ANNOUNCEMENTS {
        bigint id PK
        bigint event_id FK
        bigint competition_id FK
        string slug
        string status
    }
    ADMIN_AUDITS {
        bigint id PK
        bigint user_id FK
        string action
        string subject_type
        bigint subject_id
        jsonb metadata
        timestamptz created_at
    }

    EVENTS ||--o{ COMPETITIONS : contains
    EVENTS ||--o{ TIMELINES : schedules
    EVENTS ||--o{ ANNOUNCEMENTS : publishes
    COMPETITIONS ||--o{ COMPETITION_REQUIREMENTS : configures
    COMPETITIONS ||--o{ REGISTRATIONS : receives
    COMPETITIONS ||--o{ TIMELINES : schedules
    COMPETITIONS ||--o{ ANNOUNCEMENTS : contextualizes
    USERS ||--o{ REGISTRATIONS : owns
    USERS o|--o{ REGISTRATIONS : reviews
    USERS o|--o{ ADMIN_AUDITS : performs
    REGISTRATIONS ||--o{ REGISTRATION_MEMBERS : includes
    REGISTRATIONS ||--o{ REGISTRATION_DOCUMENTS : stores_metadata
    COMPETITION_REQUIREMENTS ||--o{ REGISTRATION_DOCUMENTS : requested_by
    REGISTRATION_MEMBERS o|--o{ REGISTRATION_DOCUMENTS : may_attach_to
```

Composite foreign keys enforce that a registration document's requirement belongs to the same competition as its registration, an attached member belongs to that registration, and a competition-specific timeline/announcement belongs to the same event. Nullable competition/member references represent event-wide content and registration-level documents respectively.
