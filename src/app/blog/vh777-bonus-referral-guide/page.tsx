import type { Metadata } from 'next';
import Link from 'next/link';
import BlogArticle, { Callout, Figure, TableWrap } from '@/components/BlogArticle';
import BlogPostSchema from '@/components/BlogPostSchema';
import BreadcrumbSchema from '@/components/BreadcrumbSchema';
import { BRAND_NAME, ROUTES, SITE_URL } from '@/lib/constants';

const SLUG = 'vh777-bonus-referral-guide';
const PAGE_URL = `${SITE_URL}/blog/${SLUG}`;
const TITLE = 'VH777 Bonus, Lucky Draw and Referral Guide';
const DESCRIPTION =
  'VH777 bonus guide for Pakistan: registration gift, download reward, task center, first deposit promotion, lucky draw, lucky wheel and invite referral rules. 18+ only.';

export const metadata: Metadata = {
  title: { absolute: `${TITLE} | ${BRAND_NAME}` },
  description: DESCRIPTION,
  keywords: ['VH777 bonus', 'VH777 referral', 'VH777 lucky draw', 'VH777 invite code', 'VH777 welcome bonus'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    siteName: BRAND_NAME,
    type: 'article',
    images: [{ url: `${SITE_URL}/VH777-game-invite-bonus-wheel.webp`, alt: TITLE }],
  },
};

export default function BonusPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: 'Home', url: SITE_URL },
          { name: 'Blog', url: `${SITE_URL}/blog` },
          { name: TITLE, url: PAGE_URL },
        ]}
      />
      <BlogPostSchema title={TITLE} description={DESCRIPTION} slug={SLUG} image={`${SITE_URL}/VH777-game-invite-bonus-wheel.webp`} datePublished="2026-12-19" omitBreadcrumb />
      <BlogArticle
        title={TITLE}
        subtitle="What the VH777 offer screens actually show, and why a bonus balance is not the same as withdrawable cash."
        heroImage="/VH777-game-invite-bonus-wheel.webp"
        heroAlt="VH777 invite bonus wheel"
        readTime="10 min read"
        published="December 2026"
        related={[
          { href: ROUTES.register, label: 'VH777 register' },
          { href: ROUTES.deposit, label: 'Deposit money in VH777' },
          { href: ROUTES.withdraw, label: 'Withdraw from VH777' },
          { href: ROUTES.review, label: 'VH777 review 2026' },
        ]}
      >
        <p>
          VH777 bonus searches usually mix three different things: a sign-up gift, a deposit
          promotion, and referral or invite rewards. The app shows all three, but each one has its
          own button and its own conditions. Amounts on banners change. The screenshots below are
          examples of the offer layout, not a promise that the same rupee figure will be live today.
        </p>

        <h2>Offer types on VH777</h2>
        <TableWrap>
          <table>
            <thead>
              <tr>
                <th>Offer</th>
                <th>Where it appears</th>
                <th>What to check</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Download gift</td><td>Download popup</td><td>Whether the gift is credited, and any daily pack rules</td></tr>
              <tr><td>Registration gift</td><td>After successful register</td><td>First deposit requirement and the Deposit Now prompt</td></tr>
              <tr><td>Task center</td><td>New member tasks</td><td>Sign up, SMS verification, desktop shortcut</td></tr>
              <tr><td>Deposit promotion</td><td>Deposit page</td><td>First deposit and each-deposit tasks, plus countdown</td></tr>
              <tr><td>Lucky draw</td><td>Draw result screen</td><td>Whether the prize is bonus credit or withdrawable balance</td></tr>
              <tr><td>Invite wheel</td><td>Invite panel</td><td>Free draws, invitation code, subordinate activity</td></tr>
              <tr><td>Mission wheel</td><td>Lucky wheel</td><td>Lucky points from weekly deposit missions</td></tr>
            </tbody>
          </table>
        </TableWrap>

        <h2>Registration and task rewards</h2>
        <p>
          After register, VH777 can show “Congrats On Successful Registration” and a gift panel
          labelled First deposit bonus, with “Up to Rs 100,000.00” and Deposit Now. You can close
          that popup. The top figure is a campaign ceiling, not a confirmed credit and not a 150%
          match. The task center lists Sign up an account, Mobile SMS verification, and Save desktop
          shortcut, with reward ranges such as Rs 17.00–2,777.00. Those ranges are displays on the
          task card. Complete SMS verification only on your own number.
        </p>
        <Figure
          src="/VH777-game-task-center.webp"
          alt="VH777 new member task center"
          caption="Task center rewards are tied to listed actions, not automatic cash."
        />

        <h2>Deposit bonuses</h2>
        <p>
          The deposit page can mark methods with +1% and show extra amounts under each tile. The
          promotion box lists a first-deposit reward and a smaller reward on later deposits when
          the amount meets the minimum shown. Read{' '}
          <Link href={ROUTES.deposit}>how to deposit</Link> before you raise the amount only to
          chase a tile.
        </p>
        <Figure
          src="/VH777-game-registration-bonus.webp"
          alt="VH777 first deposit gift after registration"
          caption="A registration gift often points straight to the first deposit."
        />

        <h2>Lucky draw and lucky wheel</h2>
        <p>
          Lucky Draw shows prize amounts after chests open. The Mission Lucky Wheel uses lucky
          points. The wheel screen shows current lucky points, a Draw button, and weekly missions
          such as total deposits that award points. Points are not the same as PKR in your wallet.
        </p>
        <Figure
          src="/VH777-game-lucky-wheel.webp"
          alt="VH777 mission lucky wheel and deposit missions"
          caption="Lucky points come from missions, including deposit totals."
        />

        <h2>VH777 referral and invite code</h2>
        <p>
          The invite panel shows an invitation code, free draws, My subordinates, and Invite friend,
          Win bonus. A referral link opened before registration can attach that invitation. Rewards
          depend on the invited player meeting the current rules. Sharing a code does not guarantee
          a payout, and invited friends should be adults who choose to join.
        </p>
        <p>
          Open VH777 from the register link on this site if you want the invitation attached. Do not
          buy “guaranteed referral income” packages from strangers.
        </p>
        <Figure
          src="/VH777-game-lucky-draw.webp"
          alt="VH777 lucky draw prize screen"
          caption="A lucky draw result still has to pass wallet and turnover rules."
        />

        <Callout title="Turnover comes before withdrawal">
          <p>
            Bonus credit, draw prizes and invite rewards usually need valid bets before cashout.
            The withdraw page shows Remaining Turnover. If that number is not cleared, withdrawable
            balance can stay at 0. See the <Link href={ROUTES.withdraw}>withdraw guide</Link>.
          </p>
        </Callout>

        <h2>How to use VH777 offers without chasing them</h2>
        <ul>
          <li>Read the live rule on the offer, including expiry.</li>
          <li>Do not deposit only because a countdown is running.</li>
          <li>Ignore anyone who asks for a fee to unlock a bonus.</li>
          <li>Stop if the offer is pushing you past your budget.</li>
        </ul>
      </BlogArticle>
    </>
  );
}
