# Big Boss Digital Marketing — Lead Tracking App

A production-ready, mobile-first Lead Tracking CRM & Google Maps application built for **Big Boss Digital Marketing**.

## Features
- **Branded Experience**: Uses the official Big Boss Digital Marketing logo across the app, mobile header, sidebar, and PWA manifest, with live logo upload support in Settings.
- **Add, Track & Modify Leads**: Full pipeline stages (`New`, `Contacted`, `Qualified`, `Proposal Sent`, `Negotiation`, `Won`, `Lost`), priority tags (`Hot`, `Warm`, `Cold`), deal values, follow-up dates, and activity timeline.
- **All Leads on Google Maps**: Interactive map displaying every lead with GPS coordinates, status-colored pins, one-tap Call, WhatsApp, and Google Maps Directions. Supports Google Maps JavaScript API key (via `.env` or Settings) with an automatic OpenStreetMap/Leaflet fallback.
- **One-Tap Call & WhatsApp**: Direct `tel:` calling and pre-filled `wa.me` WhatsApp messaging with customizable templates and automatic activity logging.

## Commands
- Development (API + Frontend): `npm run dev`
- Typecheck: `npm run typecheck`
- Tests: `npm test`
- Production Build: `npm run build`
- Production Start: `npm start`
