import { CredentialList } from "@/components/portfolio-items";
import { LIMITS } from "@/lib/content";
import CardListForm from "./CardListForm";
import { TextField, type SectionProps } from "./shared";

export default function CredentialsSection(props: SectionProps) {
  return (
    <CardListForm
      {...props}
      field="credentials"
      pick={(content) => content.credentials}
      noun="sertifikat"
      limits={LIMITS.credentials}
      newCard={{ title: "", detail: "" }}
      note={(item) => item.detail}
      preview={(items) => <div className="credential-band"><CredentialList items={items} /></div>}
    >
      {(item, update) => (
        <>
          <TextField label="Nama sertifikat" value={item.title} max={LIMITS.credentialTitle} onChange={(title) => update({ title })} />
          <TextField
            label="Keterangan"
            hint="Masa berlaku atau penerbit, misalnya: 2023–2028, atau Esri Indonesia"
            value={item.detail}
            max={LIMITS.credentialDetail}
            onChange={(detail) => update({ detail })}
          />
        </>
      )}
    </CardListForm>
  );
}
