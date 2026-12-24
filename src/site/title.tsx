import { Fragment, type CSSProperties } from 'react';

/** A headline whose words come in one after another. Read out, it is still one line. */
export function Title({ lines }: { lines: string[] }) {
  const words = lines.flatMap((line, i) => line.split(' ').map((word, j) => ({ word, starts: i > 0 && !j })));
  return (
    <h1 aria-label={lines.join(' ')}>
      {words.map(({ word, starts }, n) => (
        <Fragment key={n}>
          {n > 0 && ' '}
          {starts && <br />}
          <span className="word" aria-hidden style={{ '--n': n } as CSSProperties}>
            {word}
          </span>
        </Fragment>
      ))}
    </h1>
  );
}
