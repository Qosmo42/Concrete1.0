import Link from 'next/link';

import { GitHubMark, Mark } from './mark';
import { AUTHOR, REPO, SITE_NAME } from './site';

export function Bar({ page }: { page?: 'home' | 'about' | 'bento' }) {
  return (
    <header className="bar">
      <Link className="brand" href="/">
        <Mark />
        {SITE_NAME}
      </Link>
      <nav className="bar-keys">
        <Link className="key" href="/bento" aria-current={page === 'bento' ? 'page' : undefined}>
          Bento
        </Link>
        <Link className="key" href="/about" aria-current={page === 'about' ? 'page' : undefined}>
          About
        </Link>
        <a className="key" href={REPO} target="_blank" rel="noreferrer">
          <GitHubMark />
          <span>GitHub</span>
        </a>
      </nav>
    </header>
  );
}

export function Foot() {
  return (
    <footer className="foot">
      <Mark />
      <p>
        By <a href={AUTHOR.url}>{AUTHOR.name}</a>, in the look of <a href="https://agentsparts.com">Agent Parts</a>
      </p>
    </footer>
  );
}
