"use client";

import { useCallback, useState, type ComponentType } from "react";
import { logout } from "@/app/admin/actions";
import type { Content } from "@/lib/content";
import ContactSection from "./ContactSection";
import CredentialsSection from "./CredentialsSection";
import ExperienceSection from "./ExperienceSection";
import ExpertiseSection from "./ExpertiseSection";
import HeroSection from "./HeroSection";
import LocationsSection from "./LocationsSection";
import ProjectsSection from "./ProjectsSection";
import { DirtyContext, type SectionProps } from "./shared";
import StripSection from "./StripSection";

type Section = {
  id: string;
  label: string;
  description: string;
  /** Garis ikon di kotak 20 × 20. */
  icon: string;
  count?: (content: Content) => number;
  Component: ComponentType<SectionProps>;
};

const SECTIONS: Section[] = [
  { id: "hero", label: "Bagian atas & foto", description: "Judul, paragraf, keterangan, dan tumpukan foto di awal halaman.", icon: "M3 4h14v12H3zM3 8h14M6 11.5h5", Component: HeroSection },
  { id: "strip", label: "Strip keahlian", description: "Teks berjalan di pita gelap bawah judul.", icon: "M2 7h16v6H2zM5 10h3M11 10h4", Component: StripSection },
  { id: "expertise", label: "02 / Expertise", description: "Kartu keahlian. Nomornya mengikuti urutan kartu.", icon: "M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z", count: (c) => c.expertise.length, Component: ExpertiseSection },
  { id: "projects", label: "03 / Projects", description: "Daftar proyek terpilih. Nomornya mengikuti urutan proyek.", icon: "M3 5h5l1.5 2H17v9H3z", count: (c) => c.projects.length, Component: ProjectsSection },
  { id: "locations", label: "04 / Locations", description: "Titik proyek di peta, beserta daftar di sampingnya.", icon: "M10 17.5s5.5-5 5.5-9a5.5 5.5 0 0 0-11 0c0 4 5.5 9 5.5 9zM10 10.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4", count: (c) => c.locations.length, Component: LocationsSection },
  { id: "experience", label: "05 / Experience", description: "Riwayat kerja dan pendidikan. Tampil sesuai urutan di sini.", icon: "M3 7h14v9H3zM7 7V4h6v3M3 11h14", count: (c) => c.experience.length, Component: ExperienceSection },
  { id: "credentials", label: "Credentials", description: "Daftar sertifikat di pita gelap bawah Experience. Nomornya mengikuti urutan.", icon: "M10 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM7.5 11.5l-1 6 3.5-2 3.5 2-1-6", count: (c) => c.credentials.length, Component: CredentialsSection },
  { id: "contact", label: "Contact", description: "Email dan link media sosial di akhir halaman.", icon: "M3 5h14v10H3zM3 6l7 5.5L17 6", count: (c) => c.socials.length, Component: ContactSection },
];

type PanelProps = SectionProps & { section: Section; hidden: boolean; onDirty: (id: string, change: number) => void };

function Panel({ section: { id, label, description, Component }, hidden, onDirty, ...props }: PanelProps) {
  const reportDirty = useCallback((change: number) => onDirty(id, change), [id, onDirty]);

  return (
    <section hidden={hidden}>
      <header className="admin-head">
        <h1 className="admin-title">{label}</h1>
        <p>{description}</p>
      </header>
      <div className="admin-body">
        <DirtyContext value={reportDirty}>
          <Component {...props} />
        </DirtyContext>
      </div>
    </section>
  );
}

export default function Dashboard({ initialContent }: { initialContent: Content }) {
  const [content, setContent] = useState(initialContent);
  const [activeId, setActiveId] = useState(SECTIONS[0].id);
  /** Jumlah formulir yang belum disimpan di tiap bagian. */
  const [dirtyForms, setDirtyForms] = useState<Record<string, number>>({});
  const onDirty = useCallback(
    (id: string, change: number) => setDirtyForms((forms) => ({ ...forms, [id]: (forms[id] ?? 0) + change })),
    [],
  );

  return (
    <div className="admin">
      <aside className="admin-menu">
        <p className="brand">AF<span>.</span></p>
        <nav aria-label="Menu admin">
          {SECTIONS.map(({ id, label, icon, count }) => (
            <button key={id} type="button" aria-current={activeId === id ? "page" : undefined} onClick={() => setActiveId(id)}>
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d={icon} /></svg>
              <span className="admin-menu-label">{label}</span>
              {dirtyForms[id] > 0 && <span className="admin-menu-dirty" role="img" aria-label="Belum disimpan" title="Belum disimpan" />}
              {count && <span className="admin-menu-count">{count(content)}</span>}
            </button>
          ))}
        </nav>
        <div className="admin-menu-end">
          <a href="/" target="_blank">Lihat web ↗</a>
          <form action={logout}>
            <button type="submit">Keluar</button>
          </form>
        </div>
      </aside>

      <main className="admin-main">
        {/* Semua bagian tetap terpasang agar perubahan yang belum disimpan tidak hilang saat pindah menu. */}
        {SECTIONS.map((section) => (
          <Panel key={section.id} section={section} hidden={activeId !== section.id} onDirty={onDirty} content={content} onSaved={setContent} />
        ))}
      </main>
    </div>
  );
}
