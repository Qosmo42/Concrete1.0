import { ProjectCard } from "@/components/portfolio-items";
import { LIMITS } from "@/lib/content";
import CardListForm from "./CardListForm";
import Sortable from "../Sortable";
import { ListField, TextField, type SectionProps } from "./shared";

export default function ProjectsSection(props: SectionProps) {
  return (
    <CardListForm
      {...props}
      field="projects"
      pick={(content) => content.projects}
      noun="proyek"
      limits={LIMITS.projects}
      newCard={{ type: "", title: "", description: "", tags: [] }}
      note={(project) => project.type}
      widePreview
      preview={(projects, _, move) => (
        <Sortable className="project-list" onMove={move}>
          {projects.map((project, index) => <ProjectCard key={index} project={project} index={index} />)}
        </Sortable>
      )}
    >
      {(project, update) => (
        <>
          <TextField
            label="Jenis dan lokasi"
            hint="Teks kecil di atas judul, misalnya: HYDROPOWER · INDONESIA"
            value={project.type}
            max={LIMITS.projectType}
            onChange={(type) => update({ type })}
          />
          <TextField label="Judul" value={project.title} max={LIMITS.projectTitle} onChange={(title) => update({ title })} />
          <TextField
            label="Deskripsi"
            multiline
            value={project.description}
            max={LIMITS.projectDescription}
            onChange={(description) => update({ description })}
          />
          <ListField label="Label" items={project.tags} {...LIMITS.projectTags} maxLength={LIMITS.listItem} onChange={(tags) => update({ tags })} />
        </>
      )}
    </CardListForm>
  );
}
