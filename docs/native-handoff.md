# MickeyRadio native client handoff

The future Android app should use Kotlin, Jetpack Compose, AndroidX Media3 and Android Auto media APIs. It is not being built in this milestone.

## Working foundation
TanStack Start and React 19 web app; Lovable Cloud PostgreSQL, private storage and Cloud Auth. Shared station registry, root-owned HTML audio player, Media Session metadata, saved queue/progress, sample content, live Planet Money RSS ingestion, real publisher playback and home-PC Kokoro narration through the authenticated worker job API. Dark charcoal interface, pale sage primary action, Manrope headings and DM Sans body text; original station artwork served from CDN.

## Native-ready work still required
Complete and test the OAuth media API documented in media-client-api.md. Keep script preparation, personalization, station configuration, job coordination and scheduling in Cloud; render speech on the home PC. The worker API in worker-api.md is not a listening API. Retrieve browsing metadata and available actions dynamically. Native code must hold no service credentials or AI-provider keys.

Verify signed URL refresh, HTTP ranges, simultaneous playback conflict policy, private-title/lock-screen privacy, offline downloads and authenticated API access on an actual Android device. Android Auto microphone capture is experimental and not a dependency.

A comprehensive Claude Code implementation prompt must be based on the eventual actual API, not the planned endpoints here.
