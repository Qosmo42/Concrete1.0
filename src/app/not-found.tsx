import Link from 'next/link';

import { Bar } from '@/site/bar';
import { Horizon } from '@/site/horizon';
import { Title } from '@/site/title';

export default function NotFound() {
  return (
    <div className="about">
      <Horizon />
      <Bar />
      <main>
        <Title lines={['This page isn’t here']} />
        <p className="about-role">The link may be old, or have a typo in it.</p>
        <div className="about-keys">
          <Link className="key" data-main href="/">
            Go to Rim Light
          </Link>
        </div>
      </main>
    </div>
  );
}
