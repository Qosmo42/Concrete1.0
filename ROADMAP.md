# Roadmap

Ideas that are not built yet, except where marked.

- **F2. Proof of life.** The recipient sees "alive, last signal N min ago"; the world sees nothing. Needs a separate account per vault: a full viewing key of a shared wallet would show every vault's payments and memos.
- **F3. Funds release.** On release, send TAZ to a shielded address set by the owner. Only after an outgoing testnet transaction is proven. Operation recorded on disk before sending, one idempotency key per vault, testnet only.
- **F4. Threshold recipients, 2 of 3.** Built: optional checkbox when sealing a letter, with the `shamir-secret-sharing` package.

## Will not build
Mainnet, accounts, notifications, custody of real funds, trustless release.

## Later
- **Wallet-signature recovery.** Regain a lost owner page by proving control of the wallet that paid.
- **Mobile app.** Check-in reminders and one-tap payments.
- **Hosting.** A public instance with a real certificate and monitoring.
