// Copy and claims for the login experience, kept in one place so marketing text can be
// reviewed and changed without touching components.

/**
 * Certifications and compliance claims are OFF until the organisation can evidence them.
 * Flip a flag to true only when a current certificate / audit report exists.
 * While false, the UI shows accurate, non-certification wording instead.
 */
export const VERIFIED_CERTIFICATIONS = {
  hipaa: false,
  iso27001: false,
  soc2: false,
  gdpr: false,
} as const;

/**
 * Optional hero photograph. Put a licensed image at public/images/login-hero.jpg
 * (suggested 1600x1800, healthcare professional framed toward the right, cool teal tones)
 * and set this to '/images/login-hero.jpg'. While null, a built-in clinical-network
 * illustration is shown and no image request is made.
 */
export const HERO_IMAGE_SRC: string | null = null;

export const BRAND = {
  name: 'WaruWenJo',
  product: 'Admin Portal',
  badge: 'Medical Field Force CRM',
  footer: 'WaruWenJo Medical Tourism Platform',
} as const;

export const HERO = {
  lineOne: 'Manage Your',
  lineTwo: 'Medical Network',
  description:
    'Streamline patient journeys, hospital partnerships, and specialist operations from one secure admin hub.',
} as const;

export type StatIcon = 'users' | 'hospital' | 'uptime' | 'security';

export interface StatItem {
  icon: StatIcon;
  value: string;
  label: string;
}

/** Headline figures are marketing copy supplied by the business; verify before publishing. */
export const getStats = (): StatItem[] => [
  { icon: 'users', value: '2,400+', label: 'Patient Leads' },
  { icon: 'hospital', value: '120+', label: 'Partner Hospitals' },
  { icon: 'uptime', value: '98.9%', label: 'Uptime SLA' },
  VERIFIED_CERTIFICATIONS.hipaa
    ? { icon: 'security', value: 'HIPAA', label: 'Compliant & Secure' }
    : { icon: 'security', value: 'Secure', label: 'Role-based access & encrypted sessions' },
];

export const getTrustBadges = (): string[] => [
  VERIFIED_CERTIFICATIONS.hipaa ? 'HIPAA Certified' : 'Security Focused',
  VERIFIED_CERTIFICATIONS.iso27001 ? 'ISO 27001' : 'Data Protection',
  VERIFIED_CERTIFICATIONS.soc2 ? 'SOC 2 Type II' : 'Role-Based Access',
  VERIFIED_CERTIFICATIONS.gdpr ? 'GDPR Ready' : 'Privacy Ready',
];

export const LOGIN_COPY = {
  heading: 'Secure CRM Access',
  subtitle: 'Sign in with your CRM credentials',
  emailLabel: 'Email / Login ID',
  emailPlaceholder: 'admin@waruwenjo.com',
  passwordLabel: 'Password',
  submit: 'Access CRM Dashboard',
  submitting: 'Signing in…',
  // Only claims the app actually supports: sessions run over HTTPS and access is role-gated.
  notice: 'Connections are encrypted and access is limited to authorised CRM users.',
} as const;

/** sessionStorage key used to show a one-time message on the login page (e.g. after a password reset). */
export const AUTH_NOTICE_KEY = 'wl-auth-notice';
