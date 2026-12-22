import { TimelineItem } from "@/components/portfolio-items";
import { LIMITS } from "@/lib/content";
import CardListForm from "./CardListForm";
import Sortable from "../Sortable";
import { TextField, type SectionProps } from "./shared";

export default function ExperienceSection(props: SectionProps) {
  return (
    <CardListForm
      {...props}
      field="experience"
      pick={(content) => content.experience}
      noun="riwayat"
      limits={LIMITS.experience}
      newCard={{ date: "", title: "", role: "", description: "" }}
      note={(item) => item.date}
      widePreview
      preview={(items, _, move) => (
        <Sortable className="timeline" onMove={move}>
          {items.map((item, index) => <TimelineItem key={index} item={item} />)}
        </Sortable>
      )}
    >
      {(item, update) => (
        <>
          <TextField
            label="Waktu"
            hint="Misalnya: MAR 2024 — PRESENT, atau EDUCATION"
            value={item.date}
            max={LIMITS.experienceDate}
            onChange={(date) => update({ date })}
          />
          <TextField label="Perusahaan atau gelar" value={item.title} max={LIMITS.experienceTitle} onChange={(title) => update({ title })} />
          <TextField label="Peran atau kampus" value={item.role} max={LIMITS.experienceRole} onChange={(role) => update({ role })} />
          <TextField
            label="Deskripsi"
            multiline
            value={item.description}
            max={LIMITS.experienceDescription}
            onChange={(description) => update({ description })}
          />
        </>
      )}
    </CardListForm>
  );
}
