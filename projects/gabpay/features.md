# GabPay: features

[Summary](README.md) · [Overview](overview.md) · **Features** · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

### Organizer studio

- Weddings with budgets per currency, isolated from each other
- Gift categories with per-card prices and quantities

### Print-ready cards

- A4 PDF batches of unique one-use QR cards
- Each card reserves its price against the budget, with batch release

### Name check

- A guest scans a card and confirms the receiver's registered name before sending

### Safety by design

- One-use tokens kept out of server logs, with only their hashes stored
- Tested against a mocked provider so no live financial action runs in tests

## Technology stack

Python, Django, Next.js, TypeScript, QR codes, PDF generation

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
