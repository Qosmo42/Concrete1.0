"use client";

import { useState } from "react";
import Image from "next/image";
import FieldNotes from "@/components/FieldNotes";
import { HeroCopy } from "@/components/portfolio-items";
import { LIMITS } from "@/lib/content";
import PhotoUpload from "./PhotoUpload";
import { Field, IconButton, isSame, ListField, patchContent, SaveBar, TextField, useSave, WithPreview, type SectionProps } from "./shared";

export default function HeroSection({ content, onSaved }: SectionProps) {
  const [hero, setHero] = useState(content.hero);
  const [photos, setPhotos] = useState(content.photos);
  const { status, save } = useSave(onSaved);
  const heroChanged = !isSame(hero, content.hero);
  const photosChanged = !isSame(photos, content.photos);

  const submit = async () => {
    // Kirim yang berubah saja: daftar foto lama dari tab lain akan menghapus foto yang baru diunggah.
    const saved = await save(
      ...patchContent({
        ...(heroChanged && { hero }),
        ...(photosChanged && { photos: photos.map(({ id, alt }) => ({ id, alt })) }),
      }),
    );
    if (!saved) return;
    setHero(saved.hero);
    setPhotos(saved.photos);
  };

  return (
    <WithPreview
      wide
      preview={
        <div className="hero">
          <div inert><HeroCopy hero={hero} /></div>
          <div className="hero-visual"><div className="visual-grid" /><FieldNotes photos={photos} /></div>
        </div>
      }
    >
      <form
        className="admin-card"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField label="Judul" value={hero.title} max={LIMITS.title} onChange={(title) => setHero({ ...hero, title })} />
        <TextField
          label="Judul miring"
          hint="Tampil hijau dan miring setelah judul."
          value={hero.titleEmphasis}
          max={LIMITS.titleEmphasis}
          onChange={(titleEmphasis) => setHero({ ...hero, titleEmphasis })}
        />
        <TextField label="Paragraf" multiline value={hero.lead} max={LIMITS.lead} onChange={(lead) => setHero({ ...hero, lead })} />
        <ListField
          label="Keterangan kecil"
          items={hero.meta}
          {...LIMITS.meta}
          maxLength={LIMITS.listItem}
          onChange={(meta) => setHero({ ...hero, meta })}
        />
        <Field
          id="photos"
          label="Tumpukan foto"
          hint={photos.length ? "Foto pertama tampil paling depan." : "Belum ada foto. Halaman utama menampilkan lanskap pengisi."}
          group="group"
        >
          <ol className="admin-items">
            {photos.map((photo, index) => (
              <li key={photo.id} className="admin-item admin-item-head">
                <Image src={photo.url} alt="" width={84} height={60} className="admin-thumb" />
                <input
                  type="text"
                  aria-label={`Keterangan foto ${index + 1}`}
                  value={photo.alt}
                  maxLength={LIMITS.alt}
                  required
                  onChange={(e) => setPhotos(photos.with(index, { ...photo, alt: e.target.value }))}
                />
                <IconButton
                  icon="up"
                  label={`Naikkan foto ${index + 1}`}
                  disabled={index === 0}
                  onClick={() => setPhotos(photos.toSpliced(index - 1, 2, photo, photos[index - 1]))}
                />
                <IconButton icon="remove" label={`Hapus foto ${index + 1}`} onClick={() => setPhotos(photos.toSpliced(index, 1))} />
              </li>
            ))}
          </ol>
        </Field>
        <SaveBar status={status} dirty={heroChanged || photosChanged} />
      </form>

      <h2 className="admin-subtitle">Tambah foto</h2>

      {content.photos.length < LIMITS.photos.max ? (
        <PhotoUpload
          onSaved={(saved) => {
            onSaved(saved);
            // Tambahkan ke draf, agar perubahan yang belum disimpan tidak hilang. Foto baru dari tab lain ikut masuk.
            const added = saved.photos.filter(({ id }) => !content.photos.some((photo) => photo.id === id));
            setPhotos((draft) => [...draft, ...added]);
          }}
        />
      ) : (
        <p className="admin-hint">Sudah {LIMITS.photos.max} foto. Hapus salah satu, lalu simpan, untuk menambah yang baru.</p>
      )}
    </WithPreview>
  );
}
