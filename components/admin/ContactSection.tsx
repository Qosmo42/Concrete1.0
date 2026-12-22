import { useState } from "react";
import { ContactLinks } from "@/components/portfolio-items";
import { LIMITS, toWebUrl } from "@/lib/content";
import CardListForm from "./CardListForm";
import { patchContent, SaveBar, TextField, useSave, type SectionProps } from "./shared";

type EmailFormProps = SectionProps & { email: string; setEmail: (email: string) => void };

function EmailForm({ content, onSaved, email, setEmail }: EmailFormProps) {
  const { status, save } = useSave(onSaved);

  return (
    <form
      className="admin-card"
      onSubmit={async (e) => {
        e.preventDefault();
        const saved = await save(...patchContent({ email }));
        if (saved) setEmail(saved.email);
      }}
    >
      <TextField label="Email" value={email} max={LIMITS.email} onChange={setEmail} />
      <SaveBar label="Simpan email" status={status} dirty={email !== content.email} />
    </form>
  );
}

export default function ContactSection(props: SectionProps) {
  // Disimpan di sini agar pratinjau ikut menampilkan email yang sedang diketik.
  const [email, setEmail] = useState(props.content.email);

  return (
    <CardListForm
      {...props}
      field="socials"
      pick={(content) => content.socials}
      noun="media sosial"
      limits={LIMITS.socials}
      newCard={{ title: "", url: "" }}
      note={(social) => social.url.replace(/^https:\/\/(www\.)?/, "")}
      preview={(socials) => <ContactLinks email={email} socials={socials} />}
      before={
        <>
          <EmailForm {...props} email={email} setEmail={setEmail} />
          <h2 className="admin-subtitle">Media sosial</h2>
        </>
      }
    >
      {(social, update) => (
        <>
          <TextField
            label="Nama"
            hint="Misalnya: Instagram, GitHub, YouTube, atau WhatsApp"
            value={social.title}
            max={LIMITS.socialTitle}
            onChange={(title) => update({ title })}
          />
          <TextField
            label="Link"
            hint={
              social.url && !toWebUrl(social.url.trim())
                ? "Link belum benar. Salin alamat profil dari browser, misalnya https://instagram.com/nama"
                : "Alamat profil. Untuk WhatsApp: https://wa.me/628123456789"
            }
            value={social.url}
            max={LIMITS.socialUrl}
            onChange={(url) => update({ url })}
          />
        </>
      )}
    </CardListForm>
  );
}
