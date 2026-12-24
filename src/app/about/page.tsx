import Link from 'next/link';

import { Bar } from '@/site/bar';
import { Horizon } from '@/site/horizon';
import { AUTHOR, shareMeta } from '@/site/site';
import { Title } from '@/site/title';

export const metadata = shareMeta(
  'About Rim Light',
  `Designed and built by ${AUTHOR.name}, product designer and design engineer.`,
  '/about',
);

export default function Page() {
  return (
    <div className="about">
      <Horizon />
      <Bar page="about" />
      <main>
        <Title lines={[AUTHOR.name]} />
        <p className="about-role">Product designer and design engineer</p>
        <div className="about-words">
          <p>
            Rim Light started with a picture of a white ring, sharp at the top and blurred at the bottom. I wanted to
            know how to make one.
          </p>
          <p>
            A single blur can’t do it, because the blur has to change as it goes round the ring. So I built a tool that
            draws it and <Link href="/#made">shows each step</Link>. The first version only made rings. Now there are
            eight shapes, and a button that surprises you.
          </p>
          <p>
            The look comes from <a href="https://agentsparts.com">Agent Parts</a>, my free UI components for
            human-in-the-loop AI. I also made <a href="https://filtersui.com">FiltersUI</a>, filters for search pages.
          </p>
        </div>
        <div className="about-keys">
          <a className="key" data-main href={AUTHOR.url}>
            Visit eugenesanu.com
          </a>
          <a className="key" href={`${AUTHOR.url}/contact/`}>
            Get in touch
          </a>
        </div>
      </main>
    </div>
  );
}
