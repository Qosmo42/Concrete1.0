# Mokha India

## Employer access

Open https://mokha.web.app/#employer with a work Google account. New employers enter their contact details and account type, then their company name, city, branch and optional website. Google verifies the email. The mobile number is self-reported. Each business requires administrator approval before posting.

## Google One Tap

The public homepage requests a Google account suggestion once per page load after Firebase restores the session. Automatic account selection is off. Keep https://mokha.web.app in the OAuth web client authorized JavaScript origins. Browser settings, Google session state and previous dismissals affect visibility. Manual sign-in stays available.

## Firebase Hosting

The Firebase build serves the sample catalogue on mokha.web.app. Google sign-in creates a Firebase Authentication account on first use. The page uses Google profile information to display the name, email and optional photo. Bookmarks are local to the browser and separated by Firebase user ID. No Gmail access, birth date or availability is requested at sign-in.

Run `node firebase-test.mjs` to build and check the preview with simulated accounts. The production site loads its public Firebase settings from `/__/firebase/init.json`. Google must be enabled and mokha.web.app authorized in Firebase Authentication. To publish after verifying the GitHub commit, use `firebase deploy --only hosting --project mokha-b4646`.

Deploy reviewed Firestore rules before hosting with `firebase deploy --only firestore:rules --project mokha-b4646`. Nellore is the initial search city. Recently viewed jobs are kept on this device. Pay ranges use live listings only. The printable resume excludes date of birth. The Standard database is in Mumbai. The 23 examples accept private practice entries only.

Use a trusted project administrator account with IAM access to configure the owner field of private/admin with a verified Google email. Clients cannot write that document. The administrator checks the branch and recruiter through independent contact details, then reviews employer registrations and individual job listings before publication. Approved employers manage applications to their own listings. Candidates can save one search for in-app alerts.

Use Admin > Test Gmail to preview a labelled self-test. The owner must consent in Google to send. Interview invitations require a preview and explicit Gmail authorization by the employer. Enable the Gmail API and check OAuth consent and verification requirements before public rollout. Test with consenting accounts before accepting live applications.

Profiles contain self-reported birth date, city and weekly availability. Optional PDFs up to 640 KiB are private and only shared when explicitly attached to real applications. Withdrawal removes the attached copy. Review these prototype rules, data retention and PDF safety before a broad launch. File header checks do not scan for malware.

## Worker version

A single repository for a part-time job portal, with a browser client, a Cloudflare Worker, D1 migrations, Google sign-in and optional interview invitations through Gmail.

## Run with Node.js 24

- Run `node build.mjs` followed by `node test.mjs` to build and test.
- Run `node local.mjs` after the build. Open http://localhost:8174. The local database resets on restart.
- GitHub Actions builds and tests the app on pushes to main, pull requests and manual runs. The live backend requires a Worker with a DB binding. GitHub Pages alone cannot run it.
- Local tests use synthetic Google identities, a local signing key and SQLite. No actual Gmail message is sent.

## Google configuration

1. In an owner-controlled Google Cloud project, enable the Gmail API. Configure the OAuth consent screen and add test users while in testing.
2. Create a Web application OAuth client. Add the exact HTTPS site origin and, for development, http://localhost:8174 to authorized JavaScript origins. The app uses popup mode.
3. Set GOOGLE_CLIENT_ID in the hosting environment to the web client ID and redeploy. No client secret is needed. Set ADMIN_EMAIL privately to a verified Google account you control. Administrator access requires a verified Gmail or Google Workspace email.
4. Guest browsing works without configuration. Sign-in verifies the Google ID token server-side. New Google identities are separate from legacy profiles. The app does not automatically link accounts by email.
5. Gmail authorization is optional. Approved employers schedule an interview, preview the invitation, then choose Send with Gmail. The browser requests openid, email and gmail.send. The access token stays in memory. Check Sent before retrying a failed request. Complete Google verification as required before wider distribution.
6. The privacy and terms information provided to Google must reflect actual operations, including applicant data sharing, retention and deletion. Review eligibility and privacy before accepting real applicants.

## Contents

- index.html and google-ui.js contain the browser interface.
- worker.mjs and identity.mjs provide the API, authentication and access checks.
- google-jose.mjs is a bundled subset of jose 6.3.1 with jwtVerify and createRemoteJWKSet, built using esbuild 0.28.2. See jose-LICENSE.md.
- drizzle contains the database schema. Apply migrations in filename order. Keep the hosted database and secrets out of Git.
- Example jobs are for browsing only. Approve a test employer and create a new job for a full application test.
