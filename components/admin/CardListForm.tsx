"use client";

import { useState, type ReactNode } from "react";
import type { Content } from "@/lib/content";
import { IconButton, isSame, patchContent, SaveBar, useSave, WithPreview, type SectionProps } from "./shared";

type Card = { title: string } & Record<string, string | string[] | number[]>;

type CardListFormProps<T> = SectionProps & {
  /** Nama daftar di API. */
  field: "expertise" | "projects" | "locations" | "experience" | "credentials" | "socials";
  pick: (content: Content) => T[];
  /** Sebutan satu item, huruf kecil. */
  noun: string;
  limits: { min: number; max: number };
  newCard: T;
  icon?: (card: T) => ReactNode;
  /** Ringkasan singkat di bawah judul. */
  note: (card: T) => string;
  /** Tampilan di halaman utama. `index` adalah kartu yang sedang dibuka, atau kartu pertama. */
  preview: (cards: T[], index: number, move: (from: number, to: number) => void) => ReactNode;
  /** Pratinjau selebar halaman di atas formulir, dan bisa diklik. */
  widePreview?: boolean;
  /** Formulir lain yang tampil di atas daftar. */
  before?: ReactNode;
  children: (card: T, update: (changes: Partial<T>) => void) => ReactNode;
};

const isComplete = (card: Card) => Object.values(card)
    .flat()
    .every((value) => (typeof value === "string" ? value.trim() : Number.isFinite(value)));

/** Daftar kartu yang dibuka satu per satu, bisa diurutkan, ditambah, dan dihapus. */
export default function CardListForm<T extends Card>({
  content,
  onSaved,
  field,
  pick,
  noun,
  limits,
  newCard,
  icon,
  note,
  preview,
  widePreview,
  before,
  children,
}: CardListFormProps<T>) {
  const [cards, setCards] = useState(pick(content));
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const { status, setStatus, save } = useSave(onSaved);
  const Noun = noun[0].toUpperCase() + noun.slice(1);

  const move = (from: number, to: number) => {
    const order = [...cards.keys()].toSpliced(from, 1).toSpliced(to, 0, from);
    setCards(order.map((index) => cards[index]));
    if (openIndex !== null) setOpenIndex(order.indexOf(openIndex));
  };

  const remove = (index: number) => {
    setCards(cards.toSpliced(index, 1));
    setOpenIndex(null);
  };

  const submit = async () => {
    // Isian kartu yang tertutup tidak ada di halaman, jadi browser tidak bisa memeriksanya.
    const incomplete = cards.findIndex((card) => !isComplete(card));
    if (incomplete !== -1) {
      setOpenIndex(incomplete);
      setStatus({ error: `${Noun} ${incomplete + 1} belum lengkap.` });
      return;
    }
    const saved = await save(...patchContent({ [field]: cards }));
    if (saved) setCards(pick(saved));
  };

  return (
    <WithPreview preview={preview(cards, openIndex ?? 0, move)} wide={widePreview}>
      {before}
      <form
        className="admin-list-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <ol className="admin-items">
          {cards.map((card, index) => {
            const open = openIndex === index;
            return (
              <li key={index} className="admin-item">
                <div className="admin-item-head">
                  <button type="button" className="admin-item-toggle" aria-expanded={open} onClick={() => setOpenIndex(open ? null : index)}>
                    <span className="admin-item-tile">{icon ? icon(card) : index + 1}</span>
                    <span className="admin-item-text">
                      <span className="admin-item-title">{card.title || `${Noun} baru`}</span>
                      <span className="admin-item-note">{note(card)}</span>
                    </span>
                  </button>
                  <IconButton icon="up" label={`Naikkan ${noun} ${index + 1}`} disabled={index === 0} onClick={() => move(index, index - 1)} />
                  <IconButton
                    icon="remove"
                    label={`Hapus ${noun} ${index + 1}`}
                    disabled={cards.length <= limits.min}
                    onClick={() => remove(index)}
                  />
                </div>

                {open && (
                  <div className="admin-item-body">
                    {children(card, (changes) => setCards(cards.with(index, { ...card, ...changes })))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="admin-items-end">
          <button
            type="button"
            className="admin-plain"
            disabled={cards.length >= limits.max}
            onClick={() => {
              setCards([...cards, newCard]);
              setOpenIndex(cards.length);
            }}
          >
            + Tambah {noun}
          </button>
          <span className="admin-hint">{cards.length} dari maksimal {limits.max}</span>
        </div>
        <SaveBar status={status} dirty={!isSame(cards, pick(content))} />
      </form>
    </WithPreview>
  );
}
