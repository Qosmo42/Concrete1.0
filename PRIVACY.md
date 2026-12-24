# Privacy

Last updated December 20, 2026

SkimpCode runs on your Mac. You don't need a SkimpCode account, and usage sharing is off unless you turn it on.

## What stays on your Mac

Your projects, conversations, settings, Autopilot memory and receipts are stored in files on your Mac. API keys you save are encrypted with a key held in your macOS Keychain.

## What goes to model providers

When you use a hosted model, such as Claude, Codex, Gemini, OpenRouter or Cerebras, SkimpCode sends that provider your prompt and the context the task needs. That can include code, file names, command output and recent messages. When Skimmer uses a subscription, the provider's own app on your Mac sends the request under your login, and SkimpCode never reads that login. The provider's own privacy policy applies. Free models can have different data terms, so check them before sending private code. Models you run locally, for example with Ollama, don't need this.

## Screen, camera and microphone

Autopilot uses these only after you grant access in macOS. To act on your screen, it sends screenshots to the model you chose. Hand tracking runs on your Mac. If a live session needs to see you, it sends a single still to that model, and camera images aren't saved. Voice is handled on your Mac or by the voice provider you select.

## Other connections

The app checks GitHub for updates. Home widgets and apps you connect contact those services directly. Each service sees your IP address, as with any web request.

## Website analytics

skimpcode.com uses Cloudflare Web Analytics to measure aggregate page views and load performance without cookies, cross-site tracking, or personal profiles (and skips script injection for visitors from the EU).

We also count visits with Pulse, our own analytics, which runs on Railway. It records the page, the address of the page that linked here, the time, and your device type and operating system. Your IP address and browser details are turned into a code that changes every day, so we can count visitors without knowing who they are. Pulse doesn't save the IP address or use cookies, and the counter doesn't run when your device is set to a European time zone.

The Mac app itself does not load website analytics.

## Usage sharing

Sharing scorecards is opt-in and leaves out your source code. Set `DO_NOT_TRACK=1` to block it entirely.

## Deleting your data

Delete conversations in the app, or remove SkimpCode's data folder from your Mac. Data held by a provider has to be deleted with that provider.

## Contact

Open an issue at [github.com/gentianmevlani/skimpcode](https://github.com/gentianmevlani/skimpcode/issues). Issues are public, so leave out personal details.
