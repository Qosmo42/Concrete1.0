'use client';

import { useEffect, useState } from 'react';
import { Menu, X, Phone } from 'lucide-react';

const LINKS = [
  { href: '#home', label: 'Home' },
  { href: '#products', label: 'Products' },
  { href: '#about', label: 'About' },
  { href: '#contact', label: 'Contact' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`navbar${scrolled ? ' scrolled' : ''}`}>
      <div className="container nav-inner">
        <a href="#home" className="brand">
          <span className="brand-mark" aria-hidden="true">
            HE
          </span>
          <span className="brand-text">
            <span className="brand-name">
              Hindustan <em>Enterprises</em>
            </span>
            <span className="brand-sub">All Product Advertiser</span>
          </span>
        </a>

        <nav className={`nav-links${open ? ' open' : ''}`} aria-label="Main navigation">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)}>
              {l.label}
            </a>
          ))}
          <a href="#contact" className="nav-cta" onClick={() => setOpen(false)}>
            <Phone size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
            Get in Touch
          </a>
        </nav>

        <button
          type="button"
          className="nav-toggle"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
    </header>
  );
}
