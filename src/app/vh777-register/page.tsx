import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import HowToSchema from '@/components/HowToSchema';
import FaqList from '@/components/FaqList';
import { BRAND_NAME, ROUTES, SITE_DOMAIN, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}${ROUTES.register}`;
const TITLE = 'VH777 Register: Create an Account in Pakistan (2026)';
const DESCRIPTION =
  'How to register on VH777 with a phone number or profile, password, 18+ agreement and optional referral. Fix “Please enter Profile”, SMS tasks and the first-deposit popup. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: ['VH777 register', 'VH777 registration', 'vh777 sign up', 'VH777 referral code', 'create VH777 account'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/VH777-game-register.webp`, alt: 'VH777 register screen' }],
  },
};

const steps = [
  { name: 'Open VH777', text: `Install or open VH777 from the download link on ${SITE_DOMAIN}, then tap Register.` },
  { name: 'Enter phone number or profile', text: 'Type the phone number or profile name in the first field. The form shows “Please enter Profile” if this field is empty.' },
  { name: 'Set and confirm a password', text: 'Enter a password, watch the strength meter, then type the same password again.' },
  { name: 'Confirm you are 18 or older', text: 'Leave the User Agreement box checked only if you are 18+ and accept the terms.' },
  { name: 'Submit Register', text: 'Tap Register. A success popup may offer a first-deposit gift. You can close it and explore the lobby first.' },
];

const faqs = [
  {
    q: 'Is VH777 registration free?',
    a: 'Yes. Creating the account does not require a deposit. A later deposit is optional and carries loss risk.',
  },
  {
    q: 'Do I need a referral code to register on VH777?',
    a: 'The register screen asks for phone or profile and password. Opening the app from a referral link can attach an invitation automatically. You do not need to invent a code.',
  },
  {
    q: 'Why does VH777 say Please enter Profile?',
    a: 'The first field is empty or incomplete. Enter the phone number or profile you want to use, then submit again.',
  },
  {
    q: 'Can I register with Google?',
    a: 'The register panel shows Binding registration with a Google button. If you use it, still remember which Google account you bound.',
  },
  {
    q: 'Does VH777 registration need an SMS OTP or CNIC?',
    a: 'The register form in this Pakistan build asks for phone number or profile, password, password confirmation, and the 18+ agreement. SMS verification appears later as a task-center item. Follow the live screens instead of a copied form from another VH777 website.',
  },
  {
    q: 'The phone number or profile is already registered. What now?',
    a: 'Do not open a second account. Go to VH777 login and use Forgot Password if you cannot sign in. If the account is not yours, contact in-app Customer Service.',
  },
  {
    q: 'Is the first-deposit gift required after VH777 register?',
    a: 'No. The success popup can show a first-deposit bonus of up to Rs 100,000 and a Deposit Now button. You can close it. A deposit is optional, and any bonus still follows the live promotion and turnover rules.',
  },
];

export default function RegisterPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'VH777 Register', url: PAGE_URL },
        ]}
      />
      <HowToSchema name="How to register on VH777" description={DESCRIPTION} steps={steps} url={PAGE_URL} totalTime="PT3M" />

      <article className="container mx-auto px-4 py-10 md:py-14 max-w-4xl">
        <p className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-accent">Home</Link> / VH777 Register
        </p>
        <h1 className="text-3xl md:text-5xl font-extrabold text-ink mb-4">VH777 Register in Pakistan</h1>
        <p className="text-lg text-muted leading-relaxed mb-6">
          VH777 register takes a phone number or profile and a password. The Pakistan form does not
          ask for a Bangladesh mobile number, and it does not use taka. Use your own details, keep
          the password private, and register only if you are 18 or older.
        </p>
        <ActionPair align="start" className="mb-8" />

        <div className="my-10 grid items-start gap-8 md:grid-cols-[220px_1fr]">
          <div className="relative mx-auto h-[360px] w-full max-w-[220px] overflow-hidden rounded-xl border border-line bg-secondary">
            <Image
              src="/VH777-game-register.webp"
              alt="VH777 register form with phone number, password and 18+ agreement"
              fill
              className="object-contain object-top"
              sizes="220px"
            />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-ink mb-4">VH777 registration steps</h2>
            <ol className="space-y-3">
              {steps.map((step, i) => (
                <li key={step.name} className="text-muted">
                  <strong className="text-accent">{i + 1}. {step.name}.</strong> {step.text}
                </li>
              ))}
            </ol>
          </div>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">What the register screen asks for</h2>
        <div className="overflow-x-auto rounded-xl border border-line mb-8">
          <table className="w-full text-left text-sm md:text-base">
            <thead className="bg-secondary text-accent">
              <tr>
                <th className="py-3 px-4">Field</th>
                <th className="py-3 px-4">What to enter</th>
              </tr>
            </thead>
            <tbody className="text-muted">
              <tr className="border-t border-line"><td className="py-3 px-4">Phone number / Profile</td><td className="py-3 px-4">Your own number or profile name</td></tr>
              <tr className="border-t border-line"><td className="py-3 px-4">Password</td><td className="py-3 px-4">A new password, not your wallet PIN</td></tr>
              <tr className="border-t border-line"><td className="py-3 px-4">Confirm password</td><td className="py-3 px-4">The same password again</td></tr>
              <tr className="border-t border-line"><td className="py-3 px-4">User Agreement</td><td className="py-3 px-4">18+ confirmation</td></tr>
            </tbody>
          </table>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">What this VH777 register form does not ask</h2>
        <p className="text-muted leading-relaxed mb-4">
          Some VH777 pages describe a different signup: a username, an SMS OTP on the register
          screen, a CNIC upload, and a 150% welcome bonus. The Pakistan register screen in this
          guide does not show those fields. It asks for a phone number or profile, a password, the
          same password again, and the 18+ user agreement. Google binding is optional on the same
          panel.
        </p>
        <p className="text-muted leading-relaxed mb-8">
          A referral link can attach an invitation when you open VH777 for the first time. You do
          not need to type a promo code on this form. If another page asks you to pay a fee before
          the account exists, stop and use the in-app Customer Service link instead.
        </p>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">After a successful VH777 registration</h2>
        <p className="text-muted leading-relaxed mb-4">
          The app may show “Congrats On Successful Registration” and a gift panel labelled First
          deposit bonus, with “Up to Rs 100,000.00” and a Deposit Now button. That figure is a
          campaign display. It is not cash already in the wallet, and it is not a promise that every
          deposit receives the top amount. Close the popup if you only wanted the account. If you
          later deposit, read the{' '}
          <Link href={ROUTES.deposit} className="text-accent hover:underline">deposit guide</Link> and
          the{' '}
          <Link href={ROUTES.bonus} className="text-accent hover:underline">bonus rules</Link> first.
        </p>
        <p className="text-muted leading-relaxed mb-8">
          The new-member task center can list Sign up an account, Mobile SMS verification, and Save
          desktop shortcut. The reward ranges on that popup are campaign ranges, not guaranteed
          payouts. Complete SMS verification only with a code sent to your own phone. Already have
          an account? Use{' '}
          <Link href={ROUTES.login} className="text-accent hover:underline">VH777 login</Link>.
        </p>

        <div className="relative mx-auto mb-10 h-[360px] w-full max-w-[220px] overflow-hidden rounded-xl border border-line bg-secondary">
          <Image
            src="/VH777-game-registration-bonus.webp"
            alt="VH777 successful registration gift popup"
            fill
            className="object-contain object-top"
            sizes="220px"
          />
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">VH777 registration problems</h2>
        <ul className="space-y-3 text-muted mb-10">
          <li>
            <strong className="text-ink">Please enter Profile:</strong> the first field is empty.
            Enter your phone number or profile name, then submit again.
          </li>
          <li>
            <strong className="text-ink">Passwords do not match:</strong> type the same password
            in both fields. Watch the strength meter, and do not reuse a wallet PIN.
          </li>
          <li>
            <strong className="text-ink">SMS code for the later task:</strong> use the code sent
            to your own number. If it does not arrive, wait, check the signal, then request it again
            from the task screen. Do not give the code to anyone on WhatsApp or Telegram.
          </li>
          <li>
            <strong className="text-ink">Account already exists:</strong> open Login instead of
            creating a second profile with the same phone number.
          </li>
          <li>
            <strong className="text-ink">Gift popup after register:</strong> closing it does not
            delete the account. Deposit only if you choose to, and only from the in-app deposit
            screen.
          </li>
        </ul>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">VH777 register FAQ</h2>
        <FaqList faqs={faqs} />
      </article>
    </>
  );
}
