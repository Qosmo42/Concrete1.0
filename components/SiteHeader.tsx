"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

const OpenMapModal = dynamic(() => import("./OpenMapModal"), { ssr: false });

const NAV_LINKS = [
  { href: "#about", label: "About" },
  { href: "#expertise", label: "Expertise" },
  { href: "#projects", label: "Projects" },
  { href: "#project-map", label: "Project Map" },
  { href: "#experience", label: "Experience" },
];

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openMap, setOpenMap] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const showMap = () => {
    closeMenu();
    setOpenMap(true);
  };

  return (
    <>
      <header className="site-header">
        <a className="brand" href="#home" onClick={closeMenu}>AF<span>.</span></a>
        <button type="button" className="menu-toggle" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
        <nav className={`nav ${menuOpen ? "open" : ""}`} aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={closeMenu}>{link.label}</a>
          ))}
          <button type="button" className="nav-cta" onClick={showMap}>Open Maps</button>
        </nav>
      </header>

      {openMap && <OpenMapModal onClose={() => setOpenMap(false)} />}
    </>
  );
}
