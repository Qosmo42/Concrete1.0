# Badbaado: features

[Summary](README.md) · [Overview](overview.md) · **Features** · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

### Citizen app

- Report a hazard with camera and GPS, with an offline queue that sends when the phone is back online
- Onboarding with national ID validation and SMS one-time codes
- Nearby hazards on a map with a live feed

### Proximity alerts

- Finds citizens within a radius of a report using PostGIS
- Sends push and SMS alerts in parallel

### Authority dashboard

- Live incident map, incident queue and KPI charts
- Responder assignment and status updates over WebSockets

### Trust and safety

- Four permission roles and an audit trail that records every action
- Bilingual error messages

## Technology stack

Python, Django, Django REST Framework, GeoDjango / PostGIS, Celery, Redis, Django Channels, Next.js, React Native (Expo), Docker, nginx

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
