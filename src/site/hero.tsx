'use client';

import { useEffect, useState } from 'react';
import { Dices } from 'lucide-react';

import { RimLight, type Shape } from '@/light/rim-light';

import { Title } from './title';

/** Agent Parts' three accents. The halo drifts from one to the next while the soft side travels round. */
const ACCENTS = ['#ff8a7e', '#f5b544', '#6ee7a0'];
const HOLD = 9000;
/** Shapes with room for the title inside, and how long each stays. */
const TURNS: Shape[] = ['ring', 'squircle', 'hexagon', 'blob', 'pill'];
const STAY = 6000;

/** Where the soft side starts, in CSS degrees, and the seconds it takes to go once round. */
const SOFT = 180;
const TURN = 36;
/** The colour takes a step this often, in milliseconds. */
const BEAT = 80;

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const accentAt = (time: number) => {
  const at = (time / HOLD) % ACCENTS.length;
  const from = ACCENTS[Math.floor(at)];
  const to = ACCENTS[(Math.floor(at) + 1) % ACCENTS.length];
  const t = at % 1;
  const eased = t * t * (3 - 2 * t);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * eased)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

export function Hero({ onSurprise }: { onSurprise: () => void }) {
  // The soft side is the clock. It waits off screen, in a hidden tab and where less motion is asked for, and so does the rest.
  const [beat, setBeat] = useState(0);
  const time = beat * BEAT;
  const [narrow, setNarrow] = useState(false);
  /** It has been drawn once, so there is something to fade in. */
  const [lit, setLit] = useState(false);

  useEffect(() => {
    const phone = window.matchMedia('(max-width: 700px)');
    const fit = () => setNarrow(phone.matches);
    fit();
    phone.addEventListener('change', fit);
    return () => phone.removeEventListener('change', fit);
  }, []);

  return (
    <section className="hero">
      <div className="hero-art" data-lit={lit}>
        <RimLight
          shape={TURNS[Math.floor(time / STAY) % TURNS.length]}
          morph={1600}
          {...(narrow ? { width: 980, height: 1160, blur: 36 } : { width: 1240, height: 720, blur: 46 })}
          y={-1.4}
          tilt={0}
          line={9}
          soft={SOFT}
          halo={80}
          tint={78}
          grain={7}
          top="#121212"
          bottom="#121212"
          glow={accentAt(time)}
          rim="#f2f2f2"
          turn={TURN}
          onTurn={(soft) => {
            if (!lit) setLit(true);
            const now = Math.floor((((soft - SOFT) / 360) * TURN * 1000) / BEAT);
            if (now !== beat) setBeat(now);
          }}
        />
      </div>
      <div className="hero-words">
        <Title lines={['Glowing shapes', 'for dark pages']} />
        <p>Take one as a prompt for your&nbsp;AI, as code or as a picture.</p>
        <div className="hero-keys">
          <a className="key" data-main href="#make">
            Make one
          </a>
          <button type="button" className="key" onClick={onSurprise}>
            <Dices aria-hidden />
            Surprise me
          </button>
        </div>
      </div>
    </section>
  );
}
