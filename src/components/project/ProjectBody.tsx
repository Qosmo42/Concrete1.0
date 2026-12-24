import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import ProjectGallery from '@/components/project/ProjectGallery'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Project } from '@/types/project'

function SectionHeading({ eyebrow, children }: { eyebrow: string; children: ReactNode }) {
  return (
    <div className="mb-7">
      <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">{eyebrow}</p>
      <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-[30px]">{children}</h2>
    </div>
  )
}

function ProjectBody({ project }: { project: Project }) {
  return (
    <div className="mx-auto max-w-[1440px] space-y-16 px-4 py-14 sm:px-6 lg:px-10">
      {/* Tổng quan */}
      <section className="grid gap-6 lg:grid-cols-[0.6fr_1.4fr] lg:gap-12">
        <SectionHeading eyebrow="Tổng quan">Một máy tính bảng cho cả nhà hàng</SectionHeading>
        <p className="border-l-4 border-brand-500 pl-5 text-[17px] leading-relaxed text-ink/80">{project.overview}</p>
      </section>

      {/* Bài toán */}
      <section>
        <SectionHeading eyebrow="Bài toán">Những gì quán cần giải quyết</SectionHeading>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {project.problems.map(({ text, icon: Icon }, i) => (
            <Card key={text} className="gap-3 px-5 py-5 shadow-card ring-black/5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
                  <Icon className="size-5" />
                </span>
                <span className="text-3xl font-extrabold text-black/[.06]">{String(i + 1).padStart(2, '0')}</span>
              </div>
              <p className="text-[15px] leading-relaxed text-ink/80">{text}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Giải pháp */}
      <section>
        <SectionHeading eyebrow="Giải pháp">Chúng tôi đã xây dựng</SectionHeading>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {project.solutions.map(({ title, icon: Icon, items }) => (
            <Card key={title} className="gap-4 py-5 shadow-card ring-black/5 transition hover:-translate-y-0.5 hover:shadow-soft">
              <CardHeader className="flex items-center gap-3 px-5">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <Icon className="size-5" />
                </span>
                <CardTitle className="text-lg font-bold">{title}</CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                <ul className="space-y-2.5">
                  {items.map((item) => (
                    <li key={item} className="flex gap-2.5 text-[15px] leading-relaxed text-ink/80">
                      <Check className="mt-1 size-4 shrink-0 text-brand-600" strokeWidth={2.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Hình ảnh thực tế */}
      {project.screenshots.length > 0 && (
        <section>
          <SectionHeading eyebrow="Hình ảnh thực tế">Ứng dụng đang chạy tại quán</SectionHeading>
          <ProjectGallery name={project.name} screenshots={project.screenshots} />
        </section>
      )}
    </div>
  )
}

export default ProjectBody
