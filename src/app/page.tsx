import { Bar, Foot } from '@/site/bar';
import { AUTHOR, REPO, SITE_BLURB, SITE_NAME, SITE_URL } from '@/site/site';
import { source } from '@/site/source';
import { Studio } from '@/site/studio';

/** What search engines read about the site and who made it. */
const facts = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_BLURB,
  applicationCategory: 'DesignApplication',
  operatingSystem: 'Any',
  isAccessibleForFree: true,
  license: `${REPO}/blob/main/LICENSE`,
  author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts) }} />
      <Bar page="home" />
      <main>
        <Studio source={source} />
      </main>
      <Foot />
    </>
  );
}
