"use client";

import { useId, useRef, useState } from "react";
import { LIMITS } from "@/lib/content";
import { Field, SaveBar, TextField, useSave, type SectionProps } from "./shared";

const MAX_SIDE = 1600;

/** Foto ponsel sering melebihi batas unggah dan menyimpan lokasi GPS; menggambar ulang mengatasi keduanya. */
async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob gagal"))), "image/jpeg", 0.88);
  });
}

export default function PhotoUpload({ onSaved }: Pick<SectionProps, "onSaved">) {
  const fileId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const { status, setStatus, save } = useSave(onSaved);

  const upload = async () => {
    const form = new FormData();
    form.set("alt", alt);
    try {
      form.set("file", await shrinkPhoto(file!), "photo.jpg");
    } catch {
      setStatus({ error: "Foto tidak bisa dibaca. Gunakan JPG, PNG, atau WebP." });
      return;
    }
    if (!(await save("/api/photo", { method: "POST", body: form }))) return;
    setFile(null);
    setAlt("");
    inputRef.current!.value = "";
  };

  return (
    <form
      className="admin-card"
      onSubmit={(e) => {
        e.preventDefault();
        void upload();
      }}
    >
      <Field id={fileId} label="File foto" hint="JPG, PNG, atau WebP. Ukurannya diperkecil otomatis sebelum diunggah.">
        <input
          id={fileId}
          aria-describedby={`${fileId}-hint`}
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </Field>
      <TextField
        label="Keterangan foto"
        hint="Tampil di bawah foto, paling banyak dua baris. Pembaca layar membacakan seluruhnya."
        value={alt}
        max={LIMITS.alt}
        onChange={setAlt}
      />
      <SaveBar label="Unggah foto" status={status} dirty={file !== null} />
    </form>
  );
}
