# Security and data handling

Use synthetic inputs whenever possible. Treat transcripts, audio, replay traces and reports as sensitive. Never include credentials or customer data in a public issue.

Run adapters against isolated, resettable test systems. BoliDiff can replay the same request repeatedly. A localhost endpoint can still call external services.

The offline demo makes no network requests. The optional Sarvam command uploads audio. The OpenAI adapter sends transcript text on each attempt. Review your data handling requirements before enabling either integration.

Report security issues privately through [GitHub private vulnerability reporting](https://github.com/Jatin-Dev-Je/bolidiff/security/advisories/new). Include a synthetic reproduction, affected commit and expected impact.
