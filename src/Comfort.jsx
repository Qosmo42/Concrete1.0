import React, { useEffect, useRef, useState } from 'react';
import '@fontsource/caveat/latin-500.css';
import kitten from './mochi-letter.png';
import { localDay } from './useJournal';

const themeKey = 'little-pause-theme';
const mailKey = 'little-pause-letter';
const themes = ['Auto', 'Morning', 'Sunset', 'Night'];

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Session only */ }
}

export function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now;
}

export function ThemePicker({ now }) {
  const [choice, setChoice] = useState(() => {
    const saved = read(themeKey);
    return themes.includes(saved) ? saved : 'Auto';
  });
  const hour = now.getHours();
  const automatic = hour < 6 || hour >= 20 ? 'Night' : hour >= 17 ? 'Sunset' : 'Morning';
  const active = choice === 'Auto' ? automatic : choice;
  useEffect(() => {
    document.documentElement.dataset.theme = active;
  }, [active]);
  const next = themes[(themes.indexOf(choice) + 1) % themes.length];
  const label = 'Theme: ' + (choice === 'Auto' ? 'Auto (' + active + ')' : choice) + '. Switch to ' + next;
  return <button className="theme-picker" title={label} aria-label={label} onClick={() => {
    setChoice(next);
    save(themeKey, next);
  }}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      {choice === 'Auto' ? <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></> :
        active === 'Night' ? <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/> :
        active === 'Sunset' ? <path d="M2 16h20M6 20h12M6 16a6 6 0 0 1 12 0M12 3v3M4 7l2 2M20 7l-2 2"/> :
        <><circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/></>}
    </svg>
  </button>;
}

const notes = [
  'I saved you the warm spot by the window. Come sit with me for a bit. We can watch the light move across the floor.',
  'I tried to catch a sunbeam today. I missed, so I took a nap in it instead. That turned out to be a very good plan.',
  'If your thoughts are all tangled up, we can leave the yarn alone tonight. I’ll sit beside you until it feels a little looser.',
  'You know how I turn around three times before I curl up? Sometimes it takes a few tries to get comfortable. Take your time, too.',
  'I heard you come in and my tail went straight up. That’s my way of saying I’m glad you’re here.',
  'I left a little paw print on this page. Now it’s already a bit messy, so you can write whatever you like.',
  'My favorite part of today was the quiet bit we spent together. Even if you only have a minute, that’s a whole minute with you.'
];

function lastLetter() {
  try {
    const item = JSON.parse(read(mailKey));
    if (typeof notes[item?.index] === 'string' && Number.isInteger(item.index)
      && /^\d{4}-\d{2}-\d{2}$/.test(item.next)) return item;
  } catch { /* Start fresh */ }
  return { index: -1, next: '' };
}

export function Letter({ now }) {
  const [last, setLast] = useState(lastLetter);
  const dialog = useRef(null);
  const unread = localDay(now) >= last.next;
  function open() {
    if (unread) {
      const next = new Date(now);
      next.setDate(next.getDate() + 2 + Math.floor(Math.random() * 3));
      const item = { index: (last.index + 1) % notes.length, next: localDay(next) };
      setLast(item);
      save(mailKey, JSON.stringify(item));
    }
    dialog.current.showModal();
  }
  return <>
    <button aria-label={unread ? 'New letter from Mochi' : 'Reread letter from Mochi'} className="envelope" onClick={open} aria-haspopup="dialog">
      <svg width="21" height="18" viewBox="0 0 24 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="1" y="2" width="22" height="16" rx="3"/><path d="m2 4 10 8 10-8"/>
        {unread && <circle cx="21" cy="3" r="3.5" stroke="none" fill="currentColor"/>}
      </svg>

    </button>
    <dialog className="letter" ref={dialog} aria-label="Letter from Mochi">
      <form method="dialog"><button aria-label="Close letter">×</button></form>
      <img src={kitten} alt="" width="116" />
      <p>Dear friend,</p>
      <p>{notes[last.index]}</p>
      <p>With love,<br/>Mochi ♡</p>
    </dialog>
  </>;
}
