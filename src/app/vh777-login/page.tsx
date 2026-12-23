import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import HowToSchema from '@/components/HowToSchema';
import FaqList from '@/components/FaqList';
import { BRAND_NAME, ROUTES, SITE_DOMAIN, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}${ROUTES.login}`;
const TITLE = 'VH777 Login: Sign In with Phone or Profile (2026)';
const DESCRIPTION =
  'VH777 login guide for Pakistan. Sign in with phone number or profile and password, use Forgot Password, remember the account, and fix a failed login. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: ['VH777 login', 'vh777 login', 'VH777 sign in', 'VH777 forgot password', 'VH777 account'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/VH777-game-login.webp`, alt: 'VH777 login screen' }],
  },
};

const steps = [
  { name: 'Open VH777', text: 'Launch the installed app or the Home Screen icon, then open Login.' },
  { name: 'Enter phone number or profile', text: 'Use the same phone number or profile you registered with.' },
  { name: 'Enter the password', text: 'Type the login password. Use the eye icon if you need to check what you typed.' },
  { name: 'Tap Login', text: 'If the details match, the lobby opens. Remember account password is optional and should stay off on a shared phone.' },
];

const faqs = [
  {
    q: 'What do I enter on the VH777 login screen?',
    a: 'The login field says Phone number/Profile. Enter that identifier and your password, then tap Login.',
  },
  {
    q: 'What if I forgot my VH777 password?',
    a: 'Tap Forgot Password on the login panel and follow the recovery steps for your registered phone or profile. Do not give the new password to anyone who messages you.',
  },
  {
    q: 'Can I log in with Google?',
    a: 'The login panel shows Quick login with a Google button. Use the same Google account you bound during registration.',
  },
  {
    q: 'Login failed. What should I check?',
    a: 'Check caps lock, the phone or profile spelling, and whether you are on the real VH777 app. If it still fails, use Forgot Password or in-app Customer Service.',
  },
];

export default function LoginPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'VH777 Login', url: PAGE_URL },
        ]}
      />
      <HowToSchema name="How to log in to VH777" description={DESCRIPTION} steps={steps} url={PAGE_URL} totalTime="PT2M" />

      <article className="container mx-auto px-4 py-10 md:py-14 max-w-4xl">
        <p className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-accent">Home</Link> / VH777 Login
        </p>
        <h1 className="text-3xl md:text-5xl font-extrabold text-ink mb-4">VH777 Login</h1>
        <p className="text-lg text-muted leading-relaxed mb-6">
          VH777 login uses the phone number or profile and the password from registration. The login
          card also shows Customer Service, Forgot Password, Remember account password, and Google
          quick login.
        </p>
        <ActionPair align="start" className="mb-8" />

        <div className="my-10 grid items-start gap-8 md:grid-cols-[220px_1fr]">
          <div className="relative mx-auto h-[360px] w-full max-w-[220px] overflow-hidden rounded-xl border border-line bg-secondary">
            <Image
              src="/VH777-game-login.webp"
              alt="VH777 login form with phone or profile, password, and Google quick login"
              fill
              className="object-contain object-top"
              sizes="220px"
            />
          </div>
          <ol className="space-y-4">
            {steps.map((step, i) => (
              <li key={step.name} className="bg-secondary rounded-xl p-4 border border-line">
                <h2 className="text-accent font-bold mb-1">Step {i + 1}: {step.name}</h2>
                <p className="text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">VH777 login problems</h2>
        <ul className="space-y-3 text-muted mb-8">
          <li><strong className="text-ink">Wrong password:</strong> use Forgot Password instead of guessing until the account locks.</li>
          <li><strong className="text-ink">Wrong profile:</strong> try the phone number if the profile name fails, or the reverse.</li>
          <li><strong className="text-ink">Lookalike page:</strong> a copied login form is a common way to steal passwords. Open VH777 from your installed icon or from {SITE_DOMAIN}.</li>
          <li><strong className="text-ink">Shared phone:</strong> turn off Remember account password and log out after play.</li>
        </ul>

        <p className="text-muted leading-relaxed mb-8">
          No account yet? Follow{' '}
          <Link href={ROUTES.register} className="text-accent hover:underline">VH777 register</Link>.
          Need the app first? Use the{' '}
          <Link href={ROUTES.download} className="text-accent hover:underline">download guide</Link>.
        </p>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">VH777 login FAQ</h2>
        <FaqList faqs={faqs} />
      </article>
    </>
  );
}
