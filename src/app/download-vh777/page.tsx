import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import DownloadButton from '@/components/DownloadButton';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import HowToSchema from '@/components/HowToSchema';
import FaqList from '@/components/FaqList';
import { APP_OS, APP_VERSION, BRAND_NAME, ROUTES, SITE_DOMAIN, SITE_URL } from '@/lib/constants';

const PAGE_URL = `${SITE_URL}${ROUTES.download}`;
const TITLE = 'Download VH777 APK for Android and iPhone (2026)';
const DESCRIPTION =
  'Download VH777 Game in Pakistan. Android APK install steps, iPhone Add to Home Screen guide, unknown-sources safety, and what to do if the app will not install. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    'download VH777',
    'VH777 APK download',
    'VH777 game download',
    'vh777 apk',
    'VH777 iOS',
    'VH777 install',
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: `${SITE_URL}/feature/og-image.webp`, width: 1200, height: 630, alt: TITLE }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const androidSteps = [
  { name: 'Open the VH777 download link', text: `Start on ${SITE_DOMAIN} and tap Download VH777. Use this link instead of an APK forwarded on WhatsApp or Telegram.` },
  { name: 'Allow the download', text: 'Wait until the file finishes. If the browser warns that the file type is uncommon, continue only if you started from this guide.' },
  { name: 'Allow installs from this source', text: 'Android may ask you to allow installs from the browser or file manager. Turn that permission on for this install, then turn it off later if you prefer.' },
  { name: 'Install and open VH777', text: 'Open the downloaded file, tap Install, then Open. Register a new account or log in with your phone number or profile.' },
];

const faqs = [
  {
    q: 'Is the VH777 APK free?',
    a: 'Yes. The download is free. Games that use a PKR balance are optional and can lose money.',
  },
  {
    q: 'Why is VH777 not on Google Play?',
    a: 'This Pakistan build is shared as a direct Android package and as a mobile web app. That is why install permission matters, and why the source of the file matters.',
  },
  {
    q: 'Can I install VH777 on iPhone?',
    a: 'Yes, as a Home Screen web app. Open the link in Safari, use Share, then Add to Home Screen, and confirm Add. An Android APK will not install on iOS.',
  },
  {
    q: 'What if VH777 will not install?',
    a: 'Free up storage, download the file again, and confirm the install permission is on for the app that opened the file. Restart the phone if the installer stalls.',
  },
];

export default function DownloadPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Download VH777', url: PAGE_URL },
        ]}
      />
      <HowToSchema
        name="How to download and install VH777 on Android"
        description={DESCRIPTION}
        steps={androidSteps}
        url={PAGE_URL}
        totalTime="PT5M"
        image={`${SITE_URL}/VH777-game-menu.webp`}
      />

      <article className="container mx-auto px-4 py-10 md:py-14 max-w-4xl">
        <p className="text-sm text-muted mb-4">
          <Link href="/" className="hover:text-accent">Home</Link> / Download VH777
        </p>
        <h1 className="text-3xl md:text-5xl font-extrabold text-ink mb-4">
          Download VH777 APK for Android and iPhone
        </h1>
        <p className="text-lg text-muted leading-relaxed mb-6">
          This is the VH777 download guide for Pakistan. Android players install the APK. iPhone
          players add VH777 to the Home Screen. Version label: {APP_VERSION}. Android requirement
          commonly listed for this type of build: {APP_OS}. Confirm the live download screen before
          you install.
        </p>
        <div className="mb-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <DownloadButton size="lg" label="DOWNLOAD VH777" />
          <Link href={ROUTES.register} className="inline-flex items-center font-semibold text-accent hover:underline">
            Next: VH777 register →
          </Link>
        </div>

        <div className="grid md:grid-cols-[220px_1fr] gap-8 items-start mb-12">
          <div className="relative mx-auto h-[360px] w-full max-w-[220px] overflow-hidden rounded-xl border border-line bg-secondary">
            <Image
              src="/VH777-game-download-app-bonus.webp"
              alt="VH777 download app bonus prompt"
              fill
              className="object-contain object-top"
              sizes="220px"
            />
          </div>
          <div className="space-y-4 text-muted leading-relaxed">
            <h2 className="text-2xl md:text-3xl font-bold text-ink">Before you download VH777</h2>
            <p>
              Search results for VH777 download are full of mirror pages with different file sizes
              and version numbers. Those numbers disagree with each other, so this guide does not
              invent a size. Check the file your download button provides.
            </p>
            <p>
              A download popup in the app can advertise a gift for installing, sometimes with a
              daily gift pack. That message is a campaign. It is not cash in your wallet until the
              app credits it and any task rules are met.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>Use a stable connection and keep spare storage free.</li>
              <li>Do not install a “mod”, “unlimited balance”, or “hack” APK.</li>
              <li>Adults 18+ only.</li>
            </ul>
          </div>
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">Install VH777 on Android</h2>
        <ol className="space-y-4 mb-10">
          {androidSteps.map((step, i) => (
            <li key={step.name} className="bg-secondary rounded-xl p-4 border border-line">
              <h3 className="text-accent font-bold mb-1">
                Step {i + 1}: {step.name}
              </h3>
              <p className="text-muted">{step.text}</p>
            </li>
          ))}
        </ol>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">Install VH777 on iPhone</h2>
        <p className="text-muted leading-relaxed mb-4">
          iPhone does not install an APK. Open the VH777 link in Safari, then follow the Home Screen
          steps. The app prompt uses Speed App or Add to main screen, then the iOS Share sheet.
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-muted mb-6">
          <li>Open the VH777 link in Safari and tap Speed App or Add to main screen.</li>
          <li>Tap the Share button, then choose Add to Home Screen.</li>
          <li>Confirm the name VH777 and tap Add.</li>
          <li>Open the new Home Screen icon, then register or log in.</li>
        </ol>
        <div className="mb-10 mx-auto max-w-md rounded-xl overflow-hidden border border-line">
          <Image
            src="/vh777-ios-install.webp"
            alt="How to install VH777 on iPhone: Speed App, Share, Add to Home Screen, and confirm Add"
            width={864}
            height={1152}
            className="w-full h-auto"
          />
        </div>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-4">VH777 on Android, iPhone and desktop</h2>
        <div className="space-y-4 text-muted leading-relaxed mb-6">
          <p>
            <strong className="text-ink">Android:</strong> install the APK from the download link
            on {SITE_DOMAIN}. After install, register or log in with the phone number or profile and
            password. The lobby, deposit screen and withdraw screen are the same account tools shown
            in this guide.
          </p>
          <p>
            <strong className="text-ink">iPhone:</strong> there is no App Store install and no APK.
            Add VH777 to the Home Screen from Safari, then register or log in from that icon.
          </p>
          <p>
            <strong className="text-ink">Windows or Mac:</strong> a desktop browser can open the
            same web lobby. There is no separate VH777 Windows installer in the Pakistan results we
            checked, and unknown EXE files should be ignored. Wallet payments still happen from your
            own EasyPaisa, JazzCash or bank app, using only the details shown on the VH777 order.
          </p>
        </div>
        <p className="text-muted leading-relaxed mb-4">
          One account keeps the same PKR balance across the phone and the browser. New players should{' '}
          <Link href={ROUTES.register} className="text-accent hover:underline">register</Link>. Returning
          players should use the{' '}
          <Link href={ROUTES.login} className="text-accent hover:underline">VH777 login</Link> page.
          Payment steps are on the{' '}
          <Link href={ROUTES.deposit} className="text-accent hover:underline">deposit guide</Link> and{' '}
          <Link href={ROUTES.withdraw} className="text-accent hover:underline">withdraw guide</Link>.
        </p>
        <p className="text-muted leading-relaxed mb-10">
          Some download pages advertise a fixed APK size or version number. Those figures disagree
          across directories, so check the file your download button provides before you install.
        </p>

        <h2 className="text-2xl md:text-3xl font-bold text-ink mb-6">VH777 download FAQ</h2>
        <FaqList faqs={faqs} />
      </article>
    </>
  );
}
