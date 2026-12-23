import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import HowToSchema from '@/components/HowToSchema';
import FaqList from '@/components/FaqList';
import { BRAND_NAME, ROUTES, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}${ROUTES.withdraw}`;
const TITLE = 'How to Withdraw Money from VH777 to EasyPaisa, JazzCash or Bank';
const DESCRIPTION =
  'Withdraw money from VH777 in Pakistan. Set the withdrawal password, add EasyPaisa, JazzCash, PKpay or bank, clear remaining turnover, and avoid fake release fees. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'withdraw money from VH777',
    'VH777 withdrawal',
    'VH777 cashout',
    'VH777 EasyPaisa withdraw',
    'VH777 JazzCash withdraw',
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/VH777-game-withdrawal.webp`, alt: 'VH777 withdrawal screen' }],
  },
};

const steps = [
  { name: 'Set a withdrawal password', text: 'If the app asks, create a 6-digit withdrawal password and confirm it. This password protects cashouts and is separate from login.' },
  { name: 'Add a receiving account', text: 'Open Receiving account and add PKpay wallet, EasyPaisa, JazzCash, or Bank (PKR) in your own name.' },
  { name: 'Check withdrawable balance', text: 'Open Request withdrawal. Compare Withdrawable balance with Remaining Turnover. A balance can show while cashout is still locked.' },
  { name: 'Enter the amount and confirm', text: 'Add a withdrawal account if the form asks, enter the amount, and tap Confirm withdrawal.' },
  { name: 'Wait for review', text: 'The screen says betting tasks must be completed first, and valid-bet calculation may have a 10-minute delay. Track the request in withdrawal records.' },
];

const faqs = [
  {
    q: 'Why is my VH777 withdrawable balance 0?',
    a: 'The withdraw screen can show Withdrawable 0.00 while Remaining Turnover is still above zero. Finish the required valid bets and wait for the turnover figure to update.',
  },
  {
    q: 'Which accounts can receive a VH777 withdrawal?',
    a: 'The receiving account screen lists PKpay wallet, EasyPaisa, JazzCash and Bank (PKR). Add one account before you withdraw.',
  },
  {
    q: 'What is the VH777 withdrawal password?',
    a: 'It is a separate 6-digit password used to protect withdrawals. The app asks you to set it before cashout. Do not reuse a wallet PIN, and do not share it.',
  },
  {
    q: 'Someone asked me to pay a fee to release my VH777 withdrawal.',
    a: 'Do not pay. A request for tax, unlock, or release money on WhatsApp or Telegram is a scam pattern. Use in-app Customer Service only.',
  },
];

export default function WithdrawPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Withdraw Money from VH777', url: PAGE_URL },
        ]}
      />
      <HowToSchema name="How to withdraw money from VH777" description={DESCRIPTION} steps={steps} url={PAGE_URL} totalTime="PT6M" />

      <article className="container mx-auto px-4 py-10 md:py-14 max-w-4xl">
        <p className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-accent">Home</Link> / Withdraw money from VH777
        </p>
        <h1 className="text-3xl md:text-5xl font-extrabold text-ink mb-4">
          How to Withdraw Money from VH777
        </h1>
        <p className="text-lg text-muted leading-relaxed mb-6">
          A VH777 withdrawal needs three things: a withdrawal password, a receiving account, and
          turnover that the app accepts. Cashout is not instant just because a game or lucky draw
          showed a win.
        </p>
        <ActionPair align="start" className="mb-8" />

        <h2 className="text-2xl md:text-3xl font-bold text-ink mt-10 mb-4">1. Set the withdrawal password</h2>
        <p className="text-muted leading-relaxed mb-4">
          The first cashout flow says you must set a withdrawal password for the safety of your
          funds. Enter a new 6-digit password, confirm it, and submit. The warning on that screen is
          worth keeping: this password protects withdrawals, so keep it to yourself.
        </p>
        <div className="relative mx-auto mb-10 h-[380px] w-full max-w-[240px] overflow-hidden rounded-xl border border-line bg-secondary">
          <Image
            src="/VH777-game-withdrawal-password.webp"
            alt="VH777 withdrawal password setup with 6-digit PIN boxes"
            fill
            className="object-contain object-top"
            sizes="240px"
          />
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">2. Add a receiving account</h2>
        <p className="text-muted leading-relaxed mb-4">
          Receiving account starts at 0/1. Add one of these, using details in your own name:
        </p>
        <ul className="list-disc pl-5 space-y-2 text-muted mb-6">
          <li>PKpay wallet</li>
          <li>EasyPaisa</li>
          <li>JazzCash</li>
          <li>Bank (PKR)</li>
        </ul>
        <div className="relative mx-auto mb-10 h-[380px] w-full max-w-[240px] overflow-hidden rounded-xl border border-line bg-secondary">
          <Image
            src="/VH777-game-receiving-account.webp"
            alt="VH777 receiving account options for PKpay, EasyPaisa, JazzCash and bank"
            fill
            className="object-contain object-top"
            sizes="240px"
          />
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">3. Request the withdrawal</h2>
        <ol className="space-y-4 mb-8">
          {steps.map((step, i) => (
            <li key={step.name} className="bg-secondary rounded-xl p-4 border border-line">
              <h3 className="text-accent font-bold mb-1">Step {i + 1}: {step.name}</h3>
              <p className="text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
        <div className="relative mx-auto mb-10 h-[380px] w-full max-w-[240px] overflow-hidden rounded-xl border border-line bg-secondary">
          <Image
            src="/VH777-game-withdrawal.webp"
            alt="VH777 request withdrawal screen with withdrawable balance and remaining turnover"
            fill
            className="object-contain object-top"
            sizes="240px"
          />
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">Turnover, delays and failed cashouts</h2>
        <div className="space-y-4 text-muted leading-relaxed mb-8">
          <p>
            The reminder on the withdraw page is direct: complete the betting tasks before you can
            withdraw, and valid-bet calculation may have a 10-minute delay. Refresh after that
            window before you assume the request failed.
          </p>
          <p>
            Common blocks are a missing receiving account, unfinished turnover, a wrong withdrawal
            password, or account details that do not match. Check those before you submit a second
            request.
          </p>
          <p>
            Message Center includes Cashout Questions. Use that FAQ and 24/7 chat with the request
            time and amount. If you still need to fund the account, use the{' '}
            <Link href={ROUTES.deposit} className="text-accent hover:underline">deposit guide</Link>.
          </p>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">VH777 withdraw FAQ</h2>
        <FaqList faqs={faqs} />
      </article>
    </>
  );
}
