import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import HowToSchema from '@/components/HowToSchema';
import FaqList from '@/components/FaqList';
import { BRAND_NAME, ROUTES, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}${ROUTES.deposit}`;
const TITLE = 'How to Deposit Money in VH777: EasyPaisa QR, JazzCash & PK Wallet';
const DESCRIPTION =
  'Deposit money in VH777 in Pakistan. EasyPaisa QR, JazzCash and PK wallet steps, Rs 100 to Rs 50,000 range shown in the app, first-deposit promotion, and delayed-credit help. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'deposit money in VH777',
    'VH777 deposit',
    'VH777 EasyPaisa',
    'VH777 JazzCash',
    'VH777 PK wallet',
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/VH777-game-deposit.webp`, alt: 'VH777 deposit screen' }],
  },
};

const steps = [
  { name: 'Log in to VH777', text: 'Open the app and sign in. Check that the balance in the header is the account you intend to fund.' },
  { name: 'Open Deposit', text: 'Tap Deposit. Review the payment methods before you choose an amount.' },
  { name: 'Choose a method', text: 'Select EasyPaisa QR, JazzCash, or PK wallet. A +1% badge may appear when that promotion is active.' },
  { name: 'Choose the amount', text: 'Pick a preset or type an amount. The screen currently shows Min 100.00 and Max 50,000.00.' },
  { name: 'Pay only the details in the app', text: 'Complete the QR or wallet payment using the instructions on that order. Do not pay a personal number sent on chat.' },
  { name: 'Confirm the credit', text: 'Return to VH777 and refresh the balance. Save the receipt until the deposit shows as successful.' },
];

const faqs = [
  {
    q: 'What is the minimum deposit in VH777?',
    a: 'The deposit screen currently shows a minimum of Rs 100 and a maximum of Rs 50,000. Confirm the live field before you pay, because limits can change.',
  },
  {
    q: 'Which payment methods does VH777 show in Pakistan?',
    a: 'The deposit screen lists EasyPaisa QR, JazzCash and PK wallet. Use only the methods that appear on your own deposit page.',
  },
  {
    q: 'Why do deposit tiles show extra amounts?',
    a: 'Each amount tile can show a promotional extra under the deposit figure. That extra follows the deposit promotion rules, including first-deposit and each-deposit tasks. It is not free withdrawable cash.',
  },
  {
    q: 'My VH777 deposit is not showing. What now?',
    a: 'Confirm the wallet payment succeeded, wait, and refresh. If it is still missing, open Message Center and send support the amount, time, method and receipt. Do not pay again to “release” the first payment.',
  },
];

export default function DepositPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Deposit Money in VH777', url: PAGE_URL },
        ]}
      />
      <HowToSchema name="How to deposit money in VH777" description={DESCRIPTION} steps={steps} url={PAGE_URL} totalTime="PT5M" image={`${SITE_URL}/VH777-game-deposit.webp`} />

      <article className="container mx-auto px-4 py-10 md:py-14 max-w-4xl">
        <p className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-accent">Home</Link> / Deposit money in VH777
        </p>
        <h1 className="text-3xl md:text-5xl font-extrabold text-ink mb-4">
          How to Deposit Money in VH777
        </h1>
        <p className="text-lg text-muted leading-relaxed mb-6">
          VH777 deposits in this Pakistan build use EasyPaisa QR, JazzCash and PK wallet. The steps
          below follow the deposit screen, including the amount range and the promotion box. Deposit
          only money you can afford to lose.
        </p>
        <ActionPair align="start" className="mb-8" />

        <div className="my-10 grid items-start gap-8 md:grid-cols-[240px_1fr]">
          <div className="relative mx-auto h-[380px] w-full max-w-[240px] overflow-hidden rounded-xl border border-line bg-secondary">
            <Image
              src="/VH777-game-deposit.webp"
              alt="VH777 deposit page with EasyPaisa QR, JazzCash, PK wallet and amount tiles"
              fill
              className="object-contain object-top"
              sizes="240px"
            />
          </div>
          <div className="space-y-4 text-muted leading-relaxed">
            <h2 className="text-2xl font-bold text-ink">What the VH777 deposit screen shows</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Payment methods: EasyPaisa QR, JazzCash, PK wallet.</li>
              <li>Amount tiles: 100, 300, 500, 1,000, 3,000, 5,000, 10,000, 30,000 and 50,000.</li>
              <li>Custom amount field: Rs Min 100.00 to Max 50,000.00. Some VH777 pages publish a Rs 150 minimum or a Rs 100,000 wallet cap. Use the live field on your deposit screen.</li>
              <li>Deposit promotion box with a countdown, including first deposit and each-deposit tasks.</li>
            </ul>
            <p>
              Bonus figures printed under the amount tiles are campaign displays from the screenshot.
              They can change. Read the promotion rules in the app before you choose a larger amount
              just to chase the extra.
            </p>
          </div>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">VH777 deposit steps</h2>
        <ol className="space-y-4 mb-10">
          {steps.map((step, i) => (
            <li key={step.name} className="bg-secondary rounded-xl p-4 border border-line">
              <h3 className="text-accent font-bold mb-1">Step {i + 1}: {step.name}</h3>
              <p className="text-muted">{step.text}</p>
            </li>
          ))}
        </ol>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">EasyPaisa QR, JazzCash and PK wallet</h2>
        <div className="space-y-4 text-muted leading-relaxed mb-8">
          <p>
            <strong className="text-ink">EasyPaisa QR:</strong> select EasyPaisa QR, confirm the
            amount, scan or follow the QR instructions on the order, then pay from your own EasyPaisa
            account. Keep the receipt.
          </p>
          <p>
            <strong className="text-ink">JazzCash:</strong> select JazzCash, confirm the amount,
            and complete the JazzCash payment exactly as the order screen describes.
          </p>
          <p>
            <strong className="text-ink">PK wallet:</strong> use this only when it is listed on
            your deposit page, and only with the details that order displays.
          </p>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">Deposit promotion rules</h2>
        <p className="text-muted leading-relaxed mb-8">
          The promotion panel says deposits automatically join the listed activities. One line shows
          a first-deposit reward when the deposit is at least Rs 100. Another shows a 1% reward on
          each deposit of at least Rs 100. Those rewards usually sit behind turnover before they
          become withdrawable. See the{' '}
          <Link href={ROUTES.bonus} className="text-accent hover:underline">bonus guide</Link> and the{' '}
          <Link href={ROUTES.withdraw} className="text-accent hover:underline">withdraw guide</Link>.
        </p>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">Deposit safety</h2>
        <ul className="list-disc pl-5 space-y-2 text-muted mb-10">
          <li>Never share your EasyPaisa or JazzCash PIN, OTP, or VH777 password.</li>
          <li>Do not send money to a person who says they are an agent.</li>
          <li>If the credited amount does not match, contact in-app support with proof.</li>
          <li>Reload questions are also listed in the Message Center FAQ.</li>
        </ul>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">VH777 deposit FAQ</h2>
        <FaqList faqs={faqs} />
      </article>
    </>
  );
}
