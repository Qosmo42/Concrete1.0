"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pickActiveSection } from "@/lib/scrollSpy";

const LINKS = [
  { href: "#huruf", label: "Huruf hiragana" },
  { href: "#tanya", label: "Kata tanya" },
  { href: "#waktu", label: "Keterangan waktu" },
  { href: "#angka", label: "Angka" },
  { href: "#kalender", label: "Hari, bulan, tanggal" },
  { href: "#jam", label: "Jam dan menit" },
  { href: "#posisi", label: "Posisi" },
  { href: "#partikel", label: "Partikel & kata ganti" },
  { href: "#kerja", label: "Kata kerja" },
  { href: "#sifat", label: "Kata sifat" },
  { href: "#benda", label: "Kosakata kata benda" },
  { href: "#verbsering", label: "Kata kerja sering muncul" },
  { href: "#latihan", label: "Latihan" },
  { href: "#ujian", label: "Contoh Ujian N5" },
];

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("#huruf");

  useEffect(() => {
    document.body.classList.toggle("open", open);
    return () => {
      document.body.classList.remove("open");
    };
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("main section")
    );
    if (sections.length === 0) return;

    let raf = 0;
    const compute = () => {
      raf = 0;
      const doc = document.documentElement;
      const canScroll = doc.scrollHeight > window.innerHeight + 4;
      const isAtBottom =
        canScroll && window.innerHeight + window.scrollY >= doc.scrollHeight - 2;

      const id = pickActiveSection(
        sections.map((section) => ({
          id: section.id,
          top: section.getBoundingClientRect().top,
        })),
        120,
        isAtBottom
      );
      if (!id) return;
      const hash = `#${id}`;
      setActive((prev) => (prev === hash ? prev : hash));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };

    compute();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <header>
        <button
          id="menu"
          aria-label="Buka menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          ☰
        </button>
        <strong>N5 Jepang</strong>
      </header>
      <div id="overlay" onClick={() => setOpen(false)} />
      <nav aria-label="Daftar bagian">
        <div className="brand">
          <b>ひらがな</b>
          <span>Cheat sheet &amp; latihan N5</span>
        </div>
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={active === link.href ? "active" : undefined}
            onClick={() => setOpen(false)}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
