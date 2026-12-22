# Macmiil App: features

[Summary](README.md) · [Overview](overview.md) · **Features** · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

### Supermarket till

- Barcode scanning with several barcodes per item, and items sold by weight
- Cashier discounts, customer credit and returns
- Daily cash closing across cash and mobile money
- Receipts printed straight to the shop's receipt printer

### Offline desktop till

- A Tauri desktop till that keeps selling without internet
- Sales made offline wait on the computer and sync once the connection is back, each saved exactly once

### Purchasing and stock

- Purchase orders, receiving from suppliers, and supplier and customer returns
- Stock counts, batch and expiry tracking, and transfers between branches

### Accounting

- Double-entry accounting for supermarkets: chart of accounts, journals, cash and credit invoices, quotations, financial statements and currency revaluation

### Running the business

- Owner app with live sales and reporting across branches
- Granular staff permissions, HR and payroll
- Super-admin console for plans and modules per business

### Loyalty (optional module)

- Shoppers earn and redeem points with a QR code at the till
- Loyalty can be switched off entirely for commerce-only businesses

## Apps in the platform

| App | What it is for |
|---|---|
| Supermarket | Point of sale and back office for supermarkets |
| Iibiye | Retail and wholesale selling, stock, purchasing and books |
| Bakhaar | Stock-only inventory for central stores and branches |
| Mulkiile | Owner app: branches, staff and live sales |
| Desktop till | Offline-capable Tauri till for Windows |
| Super admin | Plans, modules and businesses on the platform |
| Macmiil Loyalty | Optional shopper wallet and QR points |

## Technology stack

Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL, Redis, Celery, React, TypeScript, Tailwind CSS, Tauri (Rust), Docker

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
