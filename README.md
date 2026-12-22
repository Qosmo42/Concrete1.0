# Pulse

**A heartbeat only you can send and nobody can see. When it stops, your letter opens.**

Zcash Build Weekend. Category I: Payments, Finance & Commerce. Challenge: Overpay "Open for Business".

> Testnet prototype. Do not rely on it in real danger.

**Status on December 20, 2026**

| Part | State |
|---|---|
| Real shielded check-in on testnet moves the deadline once | Works, transaction ids in `docs/NOTES.md` |
| Letter opens after real silence, with one card or two of three | Works on testnet |
| Exact cancel deletes the letter | Works on testnet, transaction id in `docs/NOTES.md` |
| Duress cancel | Works on testnet: two real payments with a rain phrase, recognised by a real Overpay answer, released the letter. Transaction ids in `docs/NOTES.md` |
| Overpay inference | Works since 20:26 (UTC+5) after an outage earlier that day. Direct alarm phrases are recognised, vague hints are often missed, see Project Limitations and `docs/OVERPAY_PROOF.md` |

## 1. Team

- Name: Takeshi (solo builder)
- Role: product, design and build with Claude Code

## 2. Project Description

**What problem does it solve?** A dead man's switch delivers a message when its owner stops checking in. The idea is old. The problem is that check-ins leave a trace: on a public chain anyone can see the schedule, and the day a person went silent.

**Who is it for?** People who need one message delivered if they cannot deliver it themselves, such as a journalist with sensitive work or a person leaving instructions to family.

**How does it work?**
1. The owner writes a letter. The browser encrypts it with a random key and splits the key into two halves.
2. Half A goes on a printed QR card for the recipient. Half B and the encrypted letter go to the server. Neither half alone reveals anything about the key.
3. The owner checks in with small shielded payments whose memo holds a one-time code.
4. After missed check-ins and a grace period, the server gives half B to whoever proves they hold the card. The letter opens in the recipient's browser.
   Optional: three recipients get one card each, and any two cards open the letter.
5. A cancel phrase deletes the letter. A phrase that fits the owner's secret alarm rule releases it instead, while the owner's screen looks the same.

**What is paid for, and where is the AI?** Each check-in is a payment for the service. Overpay's inference API compares an unrecognised cancel phrase with the alarm rule, and drafts a press statement in three languages after the recipient agrees.

## 3. Zcash Integration

- **Use:** every check-in and cancel is a shielded payment with an encrypted memo. Replace ZEC with a transparent currency and the product loses its purpose: the schedule becomes public.
- **Tools:** `@zcashlabs/zcash.js` 2.0.1 (light client and wallet), the public light server `testnet.zec.rocks`, ZIP 321 payment requests, Ironwood-only unified addresses.
- **Network:** testnet only. The app refuses to start on another network.

Who can see what:

| | Owner | Recipient | Our server | Overpay and the model provider | Public chain |
|---|---|---|---|---|---|
| Letter text | Yes | After release | Only if the recipient agrees to a press draft; kept in memory | Only if the recipient agrees to a press draft | No |
| Key half A | Once, when making the card | Yes | No | No | No |
| Key half B | Once, in the browser | After release | Yes | No | No |
| Check-in times | Yes | No | Yes | No | Not linked to a person or a vault |
| Amount and memo | Yes | No | Yes | Cancel phrase only, when it is not exact | No |
| Secret alarm rule | Yes | No | Yes | Yes, with an unrecognised cancel phrase | No |
| That a shielded transaction exists, its block, time and size | Yes | Yes | Yes | Yes | Yes |

The light server and any network observer can also see our server's connections. Anyone who opens a page shows their IP address to our server.

### How it protects the owner and the letter

| Threat | What Pulse does | Checked by |
|---|---|---|
| Our server stops, or the chain stalls | That time is added to the deadline. A letter opens only after the scanned chain itself passed the deadline and the grace period | `test/vault.test.js`, `test/reliability.test.js` |
| The computer running the server falls asleep | The letter does not open early: the time asleep is added to the deadline. Seen on December 20, 2026: after a real Mac sleep, the deadline of a test vault had moved from 16:59:04 to 17:30:21 | `test/vault.test.js`, `test/reliability.test.js` |
| A check-in memo is copied and sent again | The code is an HMAC of the vault, the action and a counter, and each counter works once | `test/core.test.js` |
| The same payment is found twice after a rescan | Each transaction output is counted once | `test/core.test.js`, `test/reliability.test.js` |
| Someone watches the owner cancel under pressure | Cancel and duress give byte-identical server responses, also during an AI outage | `test/e2e.test.js`, `test/pages.test.js` |
| A phrase or letter contains instructions for the AI | It is sent as quoted JSON data. Only the exact words DURESS, NORMAL or INJECTION are accepted, and the AI has no way to delete anything | `test/reliability.test.js` |
| The AI is down | Retry, keep the vault armed, say so on screen. No invented output | `test/reliability.test.js` |
| Secrets in logs or in the repository | Logs hold error codes only. `npm run scan` searches the log and the git history for the real secrets | `npm run scan` |

The injection tests check our handling, with simulated model answers. They do not prove that a model can never be fooled. A fooled model can do one of two things: release the letter to the card holder, or leave the vault unchanged.

### Code map

| Path | Purpose |
|---|---|
| `public/crypto.js` | Letter encryption, key split, one-time codes. Shared by the browser and Node |
| `public/shares.js` | 2-of-3 recipient cards |
| `src/vault.js` | State machine: armed, grace, released, cancelled. Pure functions |
| `src/engine.js` | Applies payments, resolves cancels, builds the owner's view |
| `src/loop.js` | Sync, process, recover from failures |
| `src/wallet.js` | Testnet wallet, the only place that issues addresses |
| `src/ai.js`, `src/overpay.js` | The only path to Overpay |
| `src/duress.js`, `src/press.js` | The two AI tasks |
| `src/server.js` | Pages and the JSON API |

## 4. Installation

- **Prerequisites:** Node.js 22.23.4 or newer in version 22 (developed with 22.24), or 24.22.1 or newer in version 24. Older releases get a security warning from the Zcash library. Internet access. No Rust and no build step.
- **Dependencies:** `@zcashlabs/zcash.js`, `@scure/bip39`, `qrcode`, `shamir-secret-sharing`, `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` (font files), `patch-package`.

```sh
npm ci
```

This also applies `patches/`: SDK 2.0.1 does not list light server protocol `v0.7.0`, which the testnet server reports. The patch adds that one value.

## 5. Running the Project

1. Create a file named `.env` in the project folder. The Overpay developer key is optional: leave the value empty and everything works except the AI features.
   ```sh
   echo 'OVERPAY_TOKEN=' > .env
   ```
2. Create the testnet wallet once. The seed is added to `.env` and is never printed.
   ```sh
   npm run init
   ```
3. Start the server and open http://localhost:3000 . Use `PORT=3100 npm start` if the port is taken.
   ```sh
   npm start
   ```

Optional: `npm run demo`, in a second terminal, creates three fictional vaults: one armed, one that opens after real silence, and one with three cards. It takes 6 to 10 minutes because it waits for the real deadline. The links are written to `data/demo-links.html`. If the server runs on another port, name it: `BASE=http://localhost:3100 npm run demo`.

### Send your own check-in

No testnet wallet is needed: a script plays the owner. Keep the server running and use a second terminal.

1. Create the owner wallet. The command prints its testnet address; the seed is added to `.env` and is never printed.
   ```sh
   node --env-file=.env scripts/owner-wallet.js init
   ```
2. Paste that address into the public faucet https://faucet.testnet.valargroup.dev and request TAZ. It is a third-party service with one payout per IP address every 24 hours. We have not tested a payout to this script's address, because our network had already used its daily limit. TAZ from any other testnet wallet works too. A check-in costs 0.001 TAZ plus a small network fee.
3. Create a fictional vault named `mine`: 30 minutes between check-ins, open after 1 missed check-in, 5 minutes of extra wait. Then look at its deadline.
   ```sh
   node scripts/demo-vault.js mine 30 1 5
   node scripts/open-vault.js mine
   ```
4. Send the check-in. The command waits until the faucet coins can be spent, pays, and prints the transaction id and block.
   ```sh
   node --env-file=.env scripts/owner-wallet.js checkin mine
   ```
5. Look again: `node scripts/open-vault.js mine` shows a later deadline and one check-in. The card is still refused, because the owner is alive.

On another port, add `BASE=http://localhost:3100` to the commands in steps 3 and 5, and `PORT=3100` to step 4.

Optional: `npm run start:phone` also serves the pages over HTTPS to phones on the same Wi-Fi, with a self-signed certificate. Use it only on a network you trust.

Keep `.env` and `data/` private. They hold the wallet seed and the vault records.

## 6. Testing

```sh
npm test
```

The automated tests use an injected clock, simulated payments and simulated AI answers. They need no internet, no funds and no key.

| Do | See |
|---|---|
| `npm test` | All tests pass |
| Seal a letter on the home page with a 5 minute interval and a 1 minute extra wait | A card for the recipient and an owner page |
| Open the card link at once | "This letter is sealed." |
| Pay the request on the owner page from a testnet wallet | A new beat, and the deadline moves once. Seen on testnet in about 46 seconds, see `docs/NOTES.md` |
| Send nothing until the deadline and the extra wait pass | The owner page shows a flat line, and the card link opens the letter |
| Tick "Use three recipients" when sealing, open one card and add the link of a second one | Two different cards open the letter after silence; one card, the same card twice or a card of another letter is refused |
| Change one character in the part after `#` of the card link | "There is no letter for this card." |
| Stop the server with `kill -9` and start it again | All vaults are still there and in the same state |
| `npm run scan` | "clean" for the server log, the tracked files and the git history |
| `npm run check:duress` | Four real Overpay answers with their cost, or an honest "AI unavailable" |

`npm run check:duress` can fail: two of its four phrases are hard on purpose, and the model answers them differently from run to run. In 7 real runs the vague hint was recognised 2 times, and the plain injection got the label INJECTION 2 times and NORMAL 5 times. Neither of those two labels releases or deletes anything.

`docs/OVERPAY_PROOF.md` lists the real Overpay order ids. Successful calls are added to its last table.

## 7. Project Limitations

Read these first.

- **The server decides when silence has happened.** A dishonest or broken server can release half B early, or never.
- Whoever holds both the card (or two of three cards) and half B can read the letter.
- Cancelling removes the ciphertext and half B from our storage. It is not forensic erasure.
- **The AI often misses a vague alarm.** With the rule "If I mention rain", three phrases that name rain were recognised in 30 of 30 real calls, but "it has been pouring outside since morning" only in 7 of 17. A missed alarm does not release the letter. Use the plain word from your rule.
- **Press drafts can be wrong.** In our first real run the Kazakh draft distorted the opening of the letter and left out the request to publish. A person must check every draft.
- Overpay was unavailable to us for most of December 20. It can happen again.
- A payment below the price still counts as a check-in, because it is a sign of life. The owner page shows the shortfall, but nothing enforces the full price.
- Our real check-ins and cancels were sent between two wallets that we both own.
- **If the AI is unavailable, a duress phrase cannot release the letter.** The vault stays closed, deletes nothing and retries until the AI answers. While that cancel is pending, silence does not release the letter either.
- A wrong AI answer on a duress phrase cannot be undone.
- The secret alarm rule is stored readable on our server, and it is sent with the phrase to Overpay and the model provider. An exact cancel phrase never goes to the AI.
- The cancel phrase reaches the server once when the vault is created; only a salted scrypt hash is stored. Later it travels inside a shielded memo, which the server can read.
- If an AI check takes longer than 30 seconds while the AI is marked available, a careful observer could tell a duress cancel from an exact one by its duration.
- The server holds the wallet seed and the check-in secrets, so it sees every check-in. The public chain does not.
- Whoever has the owner link can check in or cancel. A lost owner link cannot be recovered.
- An outage or a long gap between blocks delays a release. We chose a late letter over an early one.
- The SDK wallet is kept in memory, so after a restart the server scans again from its first block.
- This code has had no security review.

## Roadmap

Not built. Nothing here is claimed as working.

- **F2. Proof of life:** the recipient sees "alive, last signal N min ago" and the world sees nothing. Needs one account per vault, because a full viewing key of a shared wallet would show every vault's payments.
- **F3. Funds release:** on release, send TAZ to a shielded address chosen by the owner. Testnet only.
- **Wallet-signature recovery:** regain a lost owner page by proving control of the wallet that paid.
- **Mobile app:** check-in reminders and one-tap payments.
- **Hosting:** a public instance with a real certificate and monitoring.

## What was built and what was reused

- Built during Build Weekend: everything in `src/`, `public/`, `scripts/` and `test/`.
- The 2-of-3 split uses `shamir-secret-sharing` by Privy (Apache-2.0). Its authors publish audits by Cure53 and Zellic. We wrote no secret-sharing code of our own.
- Reused: the packages listed under Installation, under their own licences. The patch to `@zcashlabs/zcash.js` (MIT) is in `patches/`. See `THIRD_PARTY_NOTICES.md`.
- Pulse itself is under the MIT licence, see `LICENSE`.
- AI-generated code: most of the code, tests and documentation was written by Claude Code under the direction of Takeshi, and checked with the tests and the real testnet runs described above.
- AI-generated images: the envelope and wax seal in `public/assets/` were generated with ChatGPT (OpenAI image model) from prompts by Takeshi. Claude Code cut out their background and resized them.
