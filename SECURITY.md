# Security review for a classroom deployment

## Trust and isolation

- Passwords use independent random salts, PBKDF2-HMAC-SHA256 at 200,000 iterations and constant-time comparison. HS256 tokens carry issue and expiry times for 24 hours. The server validates the signature, algorithm, expiry and active account, then constructs storage prefixes from the verified identity. IDs are validated separately. The client uses sessionStorage. Logout removes that browser copy. A stolen token can still be usable until expiry, deactivation or secret rotation.
- Local mode generates .data/local-secret. Keep this folder private and out of Git. A live JWT_SECRET belongs in the repository’s Actions secrets. CloudFormation masks the input with NoEcho. Principals allowed to read Lambda configuration or change deployment code can still expose it. Restrict administrative access, use MFA, protect main and review dependencies and workflow changes.
- Signup is open. An account email and password do not prove mailbox ownership. SES verification proves an address to the AWS account. It does not authenticate the app user. A malicious registrant could claim somebody else’s address. The application restricts destinations to the registered address, uses a fixed sender and fixed message templates, and checks both SES identities. Live public operation would need independent address ownership verification and stronger enrollment controls.
- Per five minutes the app limits signup to 15 attempts per IP, login to 40 per IP and 12 per address. Email actions have a one-minute per-address/action cooldown and a shared 12-per-hour IP limit. Summaries have a 20-per-hour address cap. Distributed abuse, storage cost and deliberate lockout remain possible. Use a dedicated student account and synthetic data.

## Data and output

The application and artifact buckets block public access. Source downloads by the coordinator use version IDs. Five-minute links are bearer capabilities. Never log URLs, headers, passwords or tokens. A leaked upload URL might remain usable until it expires even after application cancellation. Completion checks ownership, ordered part sizes, ETags, object length and version. Object metadata and profile statistics may be sensitive.

The expression registry has no user-program execution. Regex is restricted to a 128-character subset with at most one variable repetition, a bounded width budget and 1,024-character candidate limit. Groups, alternatives and backreferences are rejected. Formula cells in spreadsheets are rejected. HTML output escapes dynamic content. CSV export prefixes risky values and resolves reserved header collisions. Negative numbers may display as text. Only the original immutable source preserves exact input bytes. Keep spreadsheets in protected mode.

## Operational controls

Each function has a separate execution role. The deployment role can pass the named service role to CloudFormation. That service role can manage application IAM roles and regional resources. This is a privileged trust boundary. Never grant write access to an untrusted repository. The application logs exception categories and request or message identifiers. Review access to S3, log groups, history versions and dead letters. Security and permissions have had local checks only. No penetration test or compliance certification is claimed.
