"use client";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Music2, Sparkle, Utensils, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { useExplorer } from "@/hooks/use-explorer";
import { neighbors } from "@/lib/countries";
import { photoBySlug } from "@/lib/photos";
import type { Country } from "@/lib/types";

function PostcardStory({ country: c, standalone = false }: { country: Country; standalone?: boolean }) {
  const { open } = useExplorer();
  const photo = photoBySlug[c.slug];
  const translation = c.greetingTranslation ?? (c.slug === "ghana" ? "Happy holidays" : "Merry Christmas");
  const { previous, next } = neighbors(c.slug);
  return <>
    <div className="story-cover">
      <Image src={`/images/${c.slug}.webp`} alt={photo.alt} fill sizes={standalone ? "(max-width: 900px) 100vw, 860px" : "(max-width: 580px) 100vw, 580px"} preload={standalone} loading={standalone ? undefined : "eager"}/>
      <div className="story-cover-copy">
        <p className="eyebrow"><Image src={`/flags/${c.countryCode.toLowerCase()}.svg`} width={24} height={18} alt=""/>{c.place ? `${c.continent} · ${c.place}` : c.continent}</p>
        {standalone ? <h1>{c.name}</h1> : <Dialog.Title>{c.name}</Dialog.Title>}
        <p className="greeting">{c.greeting}{c.greeting !== translation && <small> · {translation}</small>}</p>
      </div>
    </div>
    <div className="story-body">
      <p className="dates"><CalendarDays size={16}/>{c.celebrationDates.join("  /  ")}</p>
      <h2>{c.headline}</h2>
      {standalone ? <p>{c.description}</p> : <Dialog.Description>{c.description}</Dialog.Description>}
      {Boolean(c.traditions?.length) && <section><h3><Sparkle size={17}/> Traditions</h3><ul className="traditions">{c.traditions?.map(item => <li key={item}>{item}</li>)}</ul></section>}
      {Boolean(c.foods?.length) && <section><h3><Utensils size={17}/> At the table</h3><ul className="foods">{c.foods?.map(food => <li key={food}>{food}</li>)}</ul></section>}
      {c.musicAndCelebrations && <section><h3><Music2 size={17}/> Music & celebrations</h3><p>{c.musicAndCelebrations}</p></section>}
      <aside><h3><Sparkle size={17}/> A detail worth remembering</h3><p>{c.interestingFact}</p></aside>
      <details><summary>Sources and photo credit</summary><ul>{c.sources.map(([label, href]) => <li key={href}><a href={href} target="_blank" rel="noreferrer">{label}</a></li>)}<li><a href={photo.source} target="_blank" rel="noreferrer">{photo.credit} · {photo.license}</a></li></ul></details>
      {!standalone && <Link className="story-link" href={`/explore/${c.slug}`}>Open full postcard <ArrowUpRight size={14}/></Link>}
    </div>
    <div className="story-neighbors">
      {[{ target: previous, label: "Previous", Icon: ArrowLeft }, { target: next, label: "Next", Icon: ArrowRight }].map(({ target, label, Icon }) => {
        const content = <><Icon size={17}/><span><small>{label}</small>{target.name}</span></>;
        return standalone ? <Link key={label} href={`/explore/${target.slug}`}>{content}</Link> : <button key={label} onClick={() => open(target)}>{content}</button>;
      })}
    </div>
  </>;
}

export function CountryDetails() {
  const { selected, close } = useExplorer();
  const [last, setLast] = useState<Country | null>(null);
  if (selected && selected !== last) setLast(selected);
  const current = selected ?? last;
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const invoker = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (selected && panel.current) panel.current.scrollTop = 0;
  }, [selected]);
  return <Dialog.Root open={Boolean(selected)} onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className="story-panel" ref={panel}
        onOpenAutoFocus={event => { event.preventDefault(); invoker.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; button.current?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); if (invoker.current?.isConnected) invoker.current.focus({ preventScroll: true }); }}>
        <Dialog.Close ref={button} className="dialog-close story-close" aria-label="Close country details"><X size={20}/></Dialog.Close>
        {current && <PostcardStory country={current} />}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function StandaloneCountry({ country }: { country: Country }) {
  const { mark } = useExplorer();
  useEffect(() => { mark(country.slug); }, [country.slug, mark]);
  return <article className="standalone-card"><PostcardStory country={country} standalone /></article>;
}
