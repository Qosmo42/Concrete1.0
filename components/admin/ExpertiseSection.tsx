import { ExpertiseCard } from "@/components/portfolio-items";
import { LIMITS } from "@/lib/content";
import CardListForm from "./CardListForm";
import Sortable from "../Sortable";
import { ChoiceField, ListField, TextField, type SectionProps } from "./shared";

const ICONS = ["⌁", "⌖", "◌", "▤", "◎", "✳", "△", "▦", "◈", "≋", "⌂", "☼"];

export default function ExpertiseSection(props: SectionProps) {
  return (
    <CardListForm
      {...props}
      field="expertise"
      pick={(content) => content.expertise}
      noun="kartu"
      limits={LIMITS.expertise}
      newCard={{ icon: "◎", title: "", description: "", tags: [] }}
      note={(card) => card.tags.join(", ")}
      widePreview
      preview={(cards, _, move) => (
        <Sortable className="expertise-grid" onMove={move}>
          {cards.map((card, index) => <ExpertiseCard key={index} item={card} index={index} />)}
        </Sortable>
      )}
      icon={(card) => card.icon}
    >
      {(card, update) => (
        <>
          <ChoiceField
            label="Ikon"
            value={card.icon}
            // Ikon yang diatur lewat API bisa berada di luar daftar.
            options={[...new Set([...ICONS, card.icon])].map((icon) => ({ value: icon, content: <span className="admin-choice-icon">{icon}</span> }))}
            onChange={(icon) => update({ icon })}
          />
          <TextField label="Judul" value={card.title} max={LIMITS.expertiseTitle} onChange={(title) => update({ title })} />
          <TextField
            label="Deskripsi"
            multiline
            value={card.description}
            max={LIMITS.expertiseDescription}
            onChange={(description) => update({ description })}
          />
          <ListField label="Label alat" items={card.tags} {...LIMITS.expertiseTags} maxLength={LIMITS.listItem} onChange={(tags) => update({ tags })} />
        </>
      )}
    </CardListForm>
  );
}
