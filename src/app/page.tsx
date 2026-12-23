import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import ActionPair from '@/components/ActionPair';
import FaqList from '@/components/FaqList';
import ScreenshotGallery from '@/components/ScreenshotGallery';
import {
  APP_OS,
  APP_VERSION,
  BRAND_NAME,
  DOWNLOAD_APP_URL,
  HOME_LOGO_PATH,
  LOGO_PATH,
  ROUTES,
  SITE_DOMAIN,
  SITE_URL,
} from '@/lib/constants';

export const metadata: Metadata = {
  title: {
    absolute: 'VH777 APK Download Pakistan 2026',
  },
  description:
    'VH777 Game APK download for Pakistan. Slots, cards, fishing, mini games and sports, with EasyPaisa QR, JazzCash and PK wallet deposits and withdrawals. Guide on vh777.org.pk.',
  keywords: [
    'vh777',
    'VH777',
    'VH777 game',
    'VH777 APK',
    'VH777 download',
    'VH777 Pakistan',
    'VH777 login',
    'VH777 register',
    'vh777.org.pk',
  ],
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: 'VH777 APK Download Pakistan 2026',
    description:
      'VH777 Game guide for Pakistan: download, register, login, deposit and withdraw in PKR.',
    url: SITE_URL,
    siteName: BRAND_NAME,
    locale: 'en_PK',
    type: 'website',
    images: [
      {
        url: `${SITE_URL}/feature/og-image.webp`,
        width: 1200,
        height: 630,
        alt: 'VH777 APK Download Pakistan',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VH777 APK Download Pakistan 2026',
    description: 'Download VH777 and follow the Pakistan register, deposit and withdraw guide.',
    images: [`${SITE_URL}/feature/og-image.webp`],
  },
};

const appInfo = [
  { label: 'App Name', value: 'VH777 Game' },
  { label: 'Also searched as', value: 'vh777, VH 777, VH777 APK' },
  { label: 'Category', value: 'Slots, Cards, Mini Games, Fishing, Lottery, Sports' },
  { label: 'Version', value: APP_VERSION },
  { label: 'Android', value: APP_OS },
  { label: 'iPhone', value: 'Add to Home Screen from Safari' },
  { label: 'Language', value: 'English (in-app language switch)' },
  { label: 'Deposit methods', value: 'EasyPaisa QR, JazzCash, PK wallet' },
  { label: 'Withdraw methods', value: 'EasyPaisa, JazzCash, PKpay, Bank (PKR)' },
  { label: 'Deposit range shown', value: 'Rs 100 to Rs 50,000' },
  { label: 'Price', value: 'Free to download' },
  { label: 'Age', value: '18+ only' },
];

const screenshots = [
  { src: '/VH777-game-menu.webp', alt: 'VH777 lobby menu with slots, cards, fishing and sports', title: 'Lobby menu' },
  { src: '/VH777-game-deposit.webp', alt: 'VH777 deposit screen with EasyPaisa QR, JazzCash and PK wallet', title: 'Deposit' },
  { src: '/VH777-game-register.webp', alt: 'VH777 register screen with phone number and password', title: 'Register' },
  { src: '/VH777-game-login.webp', alt: 'VH777 login screen with phone or profile and password', title: 'Login' },
  { src: '/VH777-game-withdrawal.webp', alt: 'VH777 withdrawal screen showing turnover before cashout', title: 'Withdraw' },
  { src: '/VH777-game-lucky-wheel.webp', alt: 'VH777 mission lucky wheel and lucky points', title: 'Lucky wheel' },
  { src: '/VH777-game-message-center.webp', alt: 'VH777 message center and 24/7 customer service', title: 'Support' },
];

const faqs = [
  {
    q: 'What is VH777?',
    a: 'VH777, also searched as vh777 or VH777 Game, is a mobile gaming lobby used in Pakistan for slots, cards, mini games, fishing, lottery-style titles and sports. Players register with a phone number or profile, then manage a PKR balance.',
  },
  {
    q: 'How do I download the VH777 APK?',
    a: `Open ${SITE_DOMAIN}, use the download button, install the Android package if your phone asks for permission, then register or log in. iPhone users add VH777 to the Home Screen from Safari. Full steps are on the download page.`,
  },
  {
    q: 'How do I register on VH777?',
    a: 'Open Register, enter your phone number or profile, set and confirm a password, confirm you are 18 or older, and submit. A referral link can attach an invitation when you open the app for the first time.',
  },
  {
    q: 'How do I log in to VH777?',
    a: 'Open Login, enter the phone number or profile and password, then tap Login. Use Forgot Password on the same screen if you cannot sign in. Google quick login is also shown on the login panel.',
  },
  {
    q: 'How do I deposit money in VH777?',
    a: 'Log in, open Deposit, choose EasyPaisa QR, JazzCash or PK wallet, pick an amount, and complete the payment shown in the app. The deposit screen currently shows a range of Rs 100 to Rs 50,000. Confirm the live limits before you pay.',
  },
  {
    q: 'How do I withdraw from VH777?',
    a: 'Set a withdrawal password, add a receiving account in your own name, check that withdrawable balance and remaining turnover allow a cashout, then submit the request. The withdraw screen says betting tasks must be completed first, and valid-bet calculation can take about 10 minutes.',
  },
  {
    q: 'Is VH777 free to download?',
    a: 'Yes. Downloading and registering does not require a fee. Real-money play is optional and can result in loss. Bonuses shown in the app are promotional and follow the rules on that offer.',
  },
  {
    q: 'Is VH777 on Google Play or the App Store?',
    a: 'VH777 is distributed outside the main app stores. Android users install an APK from a trusted link. iPhone users follow the in-browser Add to Home Screen steps. Avoid modified APK files.',
  },
  {
    q: 'What should I do if a VH777 deposit is not credited?',
    a: 'Confirm the wallet payment succeeded, wait and refresh the balance, then contact in-app Customer Service with the amount, time, method and transaction proof. Never send a second payment to a private number.',
  },
  {
    q: 'Is VH777 legal in Pakistan?',
    a: 'Online real-money gaming in Pakistan is restricted, and rules can change. This site is an independent guide, not a licence. Adults should check current local rules, treat play as entertainment, and never use money needed for living costs.',
  },
];

export default function HomePage() {
  const schemaData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: BRAND_NAME,
        url: SITE_URL,
        logo: `${SITE_URL}${LOGO_PATH}`,
        description:
          'VH777 Pakistan guide for APK download, register, login, deposits and withdrawals.',
        areaServed: { '@type': 'Country', name: 'Pakistan', alternateName: 'PK' },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: BRAND_NAME,
        alternateName: ['vh777', 'VH777 Game', 'VH 777'],
        publisher: { '@id': `${SITE_URL}/#organization` },
        inLanguage: ['en', 'ur'],
      },
      {
        '@type': 'SoftwareApplication',
        name: 'VH777 Game',
        operatingSystem: 'Android, iOS web app',
        applicationCategory: 'GameApplication',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'PKR' },
        downloadUrl: `${SITE_URL}${ROUTES.download}`,
        softwareVersion: APP_VERSION,
        image: `${SITE_URL}${LOGO_PATH}`,
        author: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
      />

      <section className="relative overflow-visible px-3 pb-3 pt-3 max-md:flex max-md:min-h-[calc(100svh-3.6rem-5.5rem)] max-md:flex-col md:px-6 md:pb-14 md:pt-5">
        <div
          className="relative overflow-hidden rounded-[1.75rem] border border-line bg-secondary shadow-[0_12px_40px_rgba(27,31,26,0.08)] max-md:flex max-md:flex-1 max-md:flex-col md:rounded-[2.25rem]"
          style={{
            background:
              'linear-gradient(135deg, #ffffff 0%, #f7fbef 48%, #eef8df 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 82% 28%, rgba(140,255,42,0.22), transparent 46%), radial-gradient(ellipse at 8% 90%, rgba(47, 125, 10, 0.08), transparent 50%)',
            }}
          />
          <div className="container relative mx-auto grid items-center gap-4 px-4 py-4 max-md:flex max-md:flex-1 max-md:flex-col max-md:justify-center md:gap-8 md:px-10 md:py-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10 lg:py-14">
            <div className="max-w-2xl">
              <div className="flex items-center gap-3 lg:block">
                <h1 className="min-w-0 flex-1 text-ink">
                  <span className="block text-4xl font-extrabold tracking-tight sm:text-6xl md:text-7xl">
                    VH777
                  </span>
                  <span className="mt-1 block text-lg font-bold leading-tight sm:mt-3 sm:text-3xl md:text-4xl">
                    APK Download Pakistan 2026
                  </span>
                </h1>
                <div className="shrink-0 rounded-2xl bg-white p-1.5 shadow-[0_8px_20px_rgba(27,31,26,0.12)] lg:hidden">
                  <Image
                    src={HOME_LOGO_PATH}
                    alt="VH777 official game logo"
                    width={360}
                    height={360}
                    className="h-20 w-20 rounded-xl object-contain sm:h-24 sm:w-24"
                    priority
                    unoptimized
                  />
                </div>
              </div>
              <p className="mt-3 max-w-xl text-sm leading-snug text-muted sm:text-base sm:leading-relaxed md:mt-5 md:text-lg">
                <span className="md:hidden">
                  VH777 is a mobile lobby for slots, cards, fishing, mini games and sports. Register
                  or play, then use EasyPaisa, JazzCash or PK wallet. Adults 18+.
                </span>
                <span className="hidden md:inline">
                  VH777 is a mobile lobby for Pakistani players who want slots, cards, fishing, mini
                  games and sports in one wallet. Register or play, fund with EasyPaisa QR, JazzCash
                  or PK wallet, then withdraw after binding a receiving account. This guide covers
                  the trusted path, login, payments and safety checks for adults 18+.
                </span>
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 md:mt-7 md:flex md:flex-wrap md:items-center">
                <Link
                  href={ROUTES.register}
                  className="inline-flex h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-extrabold uppercase tracking-wide text-[#0a1f1c] hover:brightness-105 md:h-12 md:px-7"
                >
                  Register
                </Link>
                <a
                  href={DOWNLOAD_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Play ${BRAND_NAME}`}
                  className="inline-flex h-11 items-center justify-center rounded-full border border-line bg-secondary px-5 text-sm font-bold text-ink hover:border-accent hover:text-accent md:h-12 md:px-7"
                >
                  Play
                </a>
              </div>
              <div className="mt-3 grid max-w-lg grid-cols-3 gap-2 sm:gap-3 md:mt-7">
                {[
                  { n: 'PKR', l: 'Local wallets' },
                  { n: '5.0+', l: 'Android' },
                  { n: '18+', l: 'Players only' },
                ].map((s) => (
                  <div
                    key={s.l}
                    className="rounded-2xl border border-line bg-secondary px-1.5 py-2 text-center shadow-sm md:px-2 md:py-4"
                  >
                    <div className="text-lg font-extrabold text-ink md:text-2xl">{s.n}</div>
                    <div className="mt-0.5 text-[11px] text-muted md:mt-1 md:text-sm">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="hidden justify-center lg:flex lg:justify-end">
              <div className="rounded-[1.75rem] bg-white p-3 shadow-[0_12px_32px_rgba(27,31,26,0.12)] md:p-4">
                <Image
                  src={HOME_LOGO_PATH}
                  alt="VH777 official game logo"
                  width={360}
                  height={360}
                  className="h-64 w-64 rounded-[1.35rem] object-contain lg:h-72 lg:w-72"
                  priority
                  unoptimized
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-10 px-4 bg-secondary">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-2xl md:text-3xl font-bold text-ink text-center mb-6">
            VH777 Download Info
          </h2>
          <dl className="overflow-hidden rounded-xl border border-line md:hidden">
            {appInfo.map((row, i) => (
              <div key={row.label} className={`px-4 py-3 ${i % 2 === 0 ? 'bg-primary' : 'bg-secondary'}`}>
                <dt className="text-sm font-semibold text-accent">{row.label}</dt>
                <dd className="mt-1 text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="w-full text-left">
              <tbody>
                {appInfo.map((row, i) => (
                  <tr key={row.label} className={i % 2 === 0 ? 'bg-primary' : 'bg-secondary'}>
                    <th className="w-1/3 px-6 py-3 font-semibold text-accent">{row.label}</th>
                    <td className="px-6 py-3 text-ink">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-center text-sm text-gray-500">
            Limits, bonus tiles and payment buttons can change. Always confirm the live screen before you pay.
          </p>
          <ActionPair className="mt-6" />
        </div>
      </section>

      <section className="py-12 md:py-16 px-4">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-6">What is VH777 Game?</h2>
          <div className="space-y-4 text-lg text-muted leading-relaxed">
            <p>
              <Link href="/" className="text-accent hover:underline font-semibold">
                VH777
              </Link>{' '}
              is a mobile gaming lobby that Pakistani players open for short sessions across several
              categories. The side menu groups titles under Hot, Slot, Cards, Mini Games, Fishing,
              Lottery and Sports, with Offer Center tiles for Event, Mission, Spins and VIP.
            </p>
            <p>
              Most Pakistan search results for vh777 are short APK directory pages. They often mix
              this Pakistan build with unrelated Bangladesh casino sites that use bKash, Nagad and
              taka. Those pages do not match the screens in this guide. The VH777 lobby shown here
              uses PKR, EasyPaisa QR, JazzCash, PK wallet, and receiving accounts labelled PKpay,
              EasyPaisa, JazzCash and Bank (PKR).
            </p>
            <p>
              {SITE_DOMAIN} is an independent guide. It explains how to download VH777, create an
              account, log in, deposit, read bonus rules, and request a withdrawal. It does not
              operate the games, hold player balances, or promise winnings.
            </p>
          </div>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4 bg-secondary">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-6">
            Why people search VH777 in Pakistan
          </h2>
          <ul className="space-y-3 text-lg text-muted">
            {[
              'Download intent: VH777 APK, VH777 Game download, and latest 2026 install steps.',
              'Account intent: VH777 register, VH777 login, forgot password, and referral code at sign-up.',
              'Payment intent: deposit with EasyPaisa or JazzCash, and withdraw to a wallet or bank in PKR.',
              'Trust intent: VH777 review, and whether VH777 is real or fake before installing an APK.',
              'Offer intent: registration gift, first deposit bonus, lucky draw, lucky wheel and invite rewards.',
            ].map((item) => (
              <li key={item} className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-6">How to start with VH777</h2>
          <ol className="space-y-4">
            {[
              `Open ${SITE_DOMAIN} and tap Download VH777. Android users install the app; iPhone users add it to the Home Screen.`,
              'Register with a phone number or profile, a password, and the 18+ confirmation. Or log in if you already have an account.',
              'Check the lobby, task center and offer tiles before you deposit. Campaign amounts change.',
              'If you choose to add funds, open Deposit, select EasyPaisa QR, JazzCash or PK wallet, and pay only the details shown in the app.',
              'Before a cashout, set the withdrawal password, bind your own receiving account, and clear the remaining turnover shown on the withdraw screen.',
              'Keep play inside a budget you can afford to lose. Stop if it stops being entertainment.',
            ].map((step, i) => (
              <li key={step} className="flex gap-4 bg-secondary rounded-xl p-4 border border-line">
                <span className="flex-shrink-0 w-8 h-8 rounded-full bg-accent text-ink font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="text-muted leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
          <ActionPair className="mt-8" />
          <p className="text-center mt-4">
            <Link href={ROUTES.download} className="text-accent hover:underline font-semibold">
              Full install guide
            </Link>
          </p>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4 bg-secondary">
        <div className="container mx-auto max-w-5xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-4">
            VH777 games inside the lobby
          </h2>
          <p className="text-muted text-center max-w-2xl mx-auto mb-10">
            The menu screenshot is the reliable catalog list. Competitor pages sometimes add titles
            that are not visible here. Use the categories the app actually shows.
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { title: 'Hot', text: 'The default shelf for titles the lobby is pushing right now.' },
              { title: 'Slot', text: 'Reel games opened from the Slot tile. Results are chance-based.' },
              { title: 'Cards', text: 'Card tables grouped together so you can switch without leaving the app.' },
              { title: 'Mini Games', text: 'Short rounds for players who want a quick session.' },
              { title: 'Fishing', text: 'Arcade fishing titles listed beside the other lobby categories.' },
              { title: 'Lottery & Sports', text: 'Lottery-style games and a Sports tile sit in the same menu.' },
            ].map((item) => (
              <article key={item.title} className="bg-secondary rounded-xl border border-line p-5">
                <h3 className="text-lg font-bold text-accent mb-2">{item.title}</h3>
                <p className="text-muted text-sm leading-relaxed">{item.text}</p>
              </article>
            ))}
          </div>
          <p className="text-muted text-center max-w-3xl mx-auto mt-8 leading-relaxed">
            The lobby screenshot also shows tiles such as Fortune Gems 3, plus Offer Center buttons
            for Event, Mission, Spins and VIP. Other VH777 pages list Super Ace, Aviator, Teen Patti
            or PSL match betting as if they were confirmed on this build. Open the category in the
            app before you treat a title as available.
          </p>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4">
        <div className="container mx-auto max-w-5xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-4">
            VH777 bonuses, lucky draw and invite rewards
          </h2>
          <p className="text-muted text-center max-w-2xl mx-auto mb-10">
            These offers appear on real app screens. Treat every figure as a campaign display, not
            guaranteed cash. Turnover rules decide whether bonus funds can be withdrawn.
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                title: 'Registration gift',
                text: 'After a successful register, the app can show a first-deposit gift and a Deposit Now button.',
                img: '/VH777-game-registration-bonus.webp',
                alt: 'VH777 registration bonus popup with first deposit offer',
              },
              {
                title: 'Task center',
                text: 'New-member tasks include sign up, mobile SMS verification, and saving a desktop shortcut.',
                img: '/VH777-game-task-center.webp',
                alt: 'VH777 task center with sign up, SMS verification and desktop shortcut tasks',
              },
              {
                title: 'Download gift',
                text: 'A download prompt can advertise an instant gift and a daily gift pack. Read the live terms before you treat it as balance.',
                img: '/VH777-game-download-app-bonus.webp',
                alt: 'VH777 download app bonus popup',
              },
              {
                title: 'Lucky draw',
                text: 'Lucky Draw chests show prize amounts after a draw. A result on screen is not a withdrawal.',
                img: '/VH777-game-lucky-draw.webp',
                alt: 'VH777 lucky draw result screen',
              },
              {
                title: 'Invite wheel',
                text: 'The invite panel shows free draws, an invitation code, and subordinates. Rewards depend on qualifying activity.',
                img: '/VH777-game-invite-bonus-wheel.webp',
                alt: 'VH777 invite bonus wheel with invitation code',
              },
              {
                title: 'Mission lucky wheel',
                text: 'Lucky points come from weekly deposit missions. Silver Wheel needs a points balance before a draw.',
                img: '/VH777-game-lucky-wheel.webp',
                alt: 'VH777 mission lucky wheel with deposit missions',
              },
            ].map((item) => (
              <article
                key={item.title}
                className="flex items-start gap-3 bg-secondary rounded-xl border border-line p-3 md:p-4"
              >
                <div className="relative w-20 h-32 md:w-24 md:h-40 flex-shrink-0 rounded-lg overflow-hidden border border-line">
                  <Image src={item.img} alt={item.alt} fill className="object-cover object-top" sizes="96px" />
                </div>
                <div className="min-w-0 flex-1 pt-1">
                  <h3 className="text-base md:text-lg font-bold text-accent mb-1.5 leading-snug">{item.title}</h3>
                  <p className="text-muted text-sm leading-relaxed">{item.text}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="text-center mt-8">
            <Link href={ROUTES.bonus} className="text-accent hover:underline font-semibold">
              VH777 bonus and referral guide →
            </Link>
          </p>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4 bg-secondary">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-6">
            EasyPaisa, JazzCash and PK wallet on VH777
          </h2>
          <div className="space-y-4 text-lg text-muted leading-relaxed">
            <p>
              The deposit screen lists <strong className="text-ink">EasyPaisa QR</strong>,{' '}
              <strong className="text-ink">JazzCash</strong> and{' '}
              <strong className="text-ink">PK wallet</strong>. Amount tiles run from Rs 100 to Rs
              50,000, and the custom field repeats that range. Some method cards show a small +1%
              badge when that promotion is on.
            </p>
            <p>
              Withdrawals use a separate receiving-account list: PKpay wallet, EasyPaisa, JazzCash
              and Bank (PKR). Add the account before you request cash. The name and number should
              belong to you.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6 mt-8">
            <Link
              href={ROUTES.deposit}
              className="bg-secondary rounded-xl p-6 border border-line hover:border-accent block"
            >
              <h3 className="text-xl font-bold text-accent mb-2">Deposit money in VH777</h3>
              <p className="text-muted text-sm">
                Method cards, amount limits, first-deposit promotion, and what to do if credit is delayed.
              </p>
            </Link>
            <Link
              href={ROUTES.withdraw}
              className="bg-secondary rounded-xl p-6 border border-line hover:border-accent block"
            >
              <h3 className="text-xl font-bold text-accent mb-2">Withdraw money from VH777</h3>
              <p className="text-muted text-sm">
                Withdrawal password, receiving account, remaining turnover, and scam-fee warnings.
              </p>
            </Link>
          </div>
        </div>
      </section>

      <section className="py-12 md:py-16 bg-secondary overflow-hidden">
        <div className="container mx-auto px-4 mb-10">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-3">
            VH777 app screenshots
          </h2>
          <p className="text-muted text-center max-w-2xl mx-auto mb-8">
            Lobby, deposit, register, login, withdraw, lucky wheel and support screens from the Pakistan build.
          </p>
        </div>
        <ScreenshotGallery shots={screenshots} />
      </section>

      <section className="py-12 md:py-16 px-4">
        <div className="container mx-auto max-w-5xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-10">
            VH777 account tools players actually use
          </h2>
          <div className="grid md:grid-cols-2 gap-5">
            {[
              {
                title: 'Register and login',
                text: 'Both screens accept a phone number or profile plus a password. Register asks you to confirm the password and the 18+ user agreement. Login offers Remember password, Forgot Password and Google quick login.',
              },
              {
                title: 'Message Center',
                text: 'Support, Notice and Marquee sit in one inbox. 24/7 customer service chat is the place for deposit or cashout tickets. Prefer that chat over random WhatsApp numbers.',
              },
              {
                title: 'Withdrawal password',
                text: 'The app asks for a separate 6-digit withdrawal password before funds can move. Keep it different from the login password and do not share it.',
              },
              {
                title: 'Turnover lock',
                text: 'The withdraw page can show Withdrawable 0.00 while Remaining Turnover is still open. Valid bets may take about 10 minutes to count.',
              },
            ].map((f, i) => (
              <div key={f.title} className="bg-secondary rounded-xl p-6 border border-line">
                <h3 className="text-xl font-bold text-accent mb-2">
                  {i + 1}. {f.title}
                </h3>
                <p className="text-muted leading-relaxed">{f.text}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 justify-center mt-8">
            <Link href={ROUTES.register} className="text-accent hover:underline font-semibold">
              VH777 register steps →
            </Link>
            <Link href={ROUTES.login} className="text-accent hover:underline font-semibold">
              VH777 login steps →
            </Link>
          </div>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4 bg-secondary">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-10">VH777 pros and cons</h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-secondary rounded-xl p-6 border border-line">
              <h3 className="text-xl font-bold text-accent mb-4">Pros</h3>
              <ul className="space-y-2 text-muted text-sm">
                <li>• One lobby for slots, cards, mini games, fishing, lottery and sports</li>
                <li>• Pakistan payment labels: EasyPaisa, JazzCash, PK wallet and bank</li>
                <li>• Phone or profile login, plus a separate withdrawal password</li>
                <li>• In-app Message Center with cashout and reload FAQs</li>
                <li>• iPhone users can add the web app to the Home Screen</li>
              </ul>
            </div>
            <div className="bg-secondary rounded-xl p-6 border border-line">
              <h3 className="text-xl font-bold text-accent mb-4">Cons</h3>
              <ul className="space-y-2 text-muted text-sm">
                <li>• Real-money games can lose the full amount you deposit</li>
                <li>• Bonus tiles and gift amounts change and usually need turnover</li>
                <li>• Not listed on Google Play or the Apple App Store</li>
                <li>• Withdrawal stays locked until betting tasks and review are done</li>
                <li>• Lookalike sites and modified APKs are common for this brand name</li>
              </ul>
            </div>
          </div>
          <p className="text-center mt-8">
            <Link href={ROUTES.review} className="text-accent hover:underline font-semibold">
              Read the VH777 Game review 2026 →
            </Link>
          </p>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4">
        <div className="container mx-auto max-w-4xl">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-6">Stay safe on VH777</h2>
          <ul className="space-y-3 text-muted">
            {[
              `Start from ${SITE_DOMAIN} and the download button on this site. Ignore APK files sent on WhatsApp, Telegram or random Facebook pages.`,
              'Never share your login password, withdrawal password, SMS code, or wallet PIN.',
              'Pay only the account or QR shown inside the VH777 deposit screen.',
              'Withdraw only to EasyPaisa, JazzCash, PKpay or a bank account in your own name.',
              'No one from support should ask you to pay a tax, unlock fee or release charge to receive a withdrawal.',
              'Adults 18+ only. Set a loss limit before the first deposit.',
            ].map((item) => (
              <li key={item} className="flex gap-3">
                <span className="text-accent font-bold">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6">
            <Link href={ROUTES.safety} className="text-accent hover:underline">
              Is VH777 real or fake in Pakistan? →
            </Link>
          </p>
        </div>
      </section>

      <section className="py-12 md:py-16 px-4 overflow-visible">
        <div className="container mx-auto max-w-3xl overflow-visible">
          <h2 className="text-3xl md:text-4xl font-bold text-ink text-center mb-10">
            VH777 frequently asked questions
          </h2>
          <FaqList faqs={faqs} />
          <p className="text-center text-gray-500 text-sm mt-8">
            Need help with this guide? Visit{' '}
            <Link href="/contact-us" className="text-accent hover:underline">
              Contact Us
            </Link>{' '}
            or use the in-app Message Center for account and payment issues.
          </p>
        </div>
      </section>

      <section className="py-14 px-4 bg-secondary">
        <div className="container mx-auto max-w-2xl text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-ink mb-4">Ready to open VH777?</h2>
          <p className="text-muted mb-8">
            Register on VH777 or play from {SITE_DOMAIN}. Adults 18+ only.
          </p>
          <ActionPair />
          <p className="mt-4">
            <Link href={ROUTES.login} className="text-accent hover:underline font-semibold">
              Already registered? VH777 login
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
