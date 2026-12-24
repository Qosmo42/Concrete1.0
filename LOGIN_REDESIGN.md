# Login redesign: notes

Entry point: `components/AdminLogin.tsx` (route unchanged; `App.tsx` untouched).
Presentation: `components/login/*` (BrandHeader, HealthcareHero, HeroVisual, HealthcareStats, TrustIndicators, SecureLoginCard, LoginForm, SecurityNotice, LoginFooter, BackgroundDecor) + `login.css` (all classes prefixed `wl-`).
Copy and claims: `components/login/loginContent.ts`.

## Authentication is unchanged
The 328-line logic block of `AdminLogin` (session check, `supabase.auth.signInWithPassword`, `loginSchema` validation, `getMyCrmAccess` role/active gate with sign-out, error mapping, `onLoginSuccess`) is byte-identical to the original.

## You need to do two things
1. **Hero photograph.** No photo was supplied and none can be invented. Add a licensed image at `public/images/login-hero.jpg` (about 1600x1800, healthcare professional framed toward the right, cool teal tones) and set `HERO_IMAGE_SRC = '/images/login-hero.jpg'` in `loginContent.ts`. Until then a built-in clinical-network illustration is shown and no image request is made.
2. **Claims.** `VERIFIED_CERTIFICATIONS` (HIPAA, ISO 27001, SOC 2, GDPR) are all `false`, so the UI shows "Security Focused / Data Protection / Role-Based Access / Privacy Ready" and the fourth stat reads "Secure". Set a flag to `true` only when you hold current evidence. The figures 2,400+, 120+ and 98.9% are the business's own copy and are not verifiable from the code; confirm them before publishing.

The old "access attempts are logged" text was removed because nothing in the login flow logs attempts.
