import { Download } from 'lucide-react'
import { Link } from 'react-router-dom'
import DeviceMockup from '@/components/landing/DeviceMockup'
import PosTerminal from '@/components/project/PosTerminal'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/constants/routes'
import type { Project } from '@/types/project'

function ProjectHero({ project }: { project: Project }) {
  const meta = [
    { label: 'Lĩnh vực', value: project.field },
    { label: 'Nền tảng', value: project.platform },
  ]
  const cover = project.screenshots[0]

  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#f1f8f2] via-[#f4f7ef] to-[#efe6d6]" />
      <div className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-brand-200/40 blur-3xl" />
      <div className="pointer-events-none absolute top-0 right-[8%] size-72 rounded-full bg-[#ffd9a0]/50 blur-3xl" />

      <div className="relative mx-auto max-w-[1440px] px-4 pt-6 pb-10 sm:px-6 lg:px-10">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to={ROUTES.HOME} />}>Trang chủ</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>Dự án</BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{project.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="mt-6 grid items-center gap-10 lg:grid-cols-[0.92fr_1.2fr] lg:gap-6">
          <div className="max-w-[620px]">
            <Badge
              variant="outline"
              className="h-auto rounded-full border-brand-200 bg-white/70 px-4 py-1.5 text-sm font-medium text-ink/80 shadow-sm"
            >
              Dự án tiêu biểu
            </Badge>

            <h1 className="mt-5 text-[34px] leading-[1.12] font-extrabold tracking-tight text-ink sm:text-[44px]">
              {project.name}
            </h1>
            <p className="mt-3 text-lg font-medium text-brand-700 sm:text-xl">{project.tagline}</p>

            <dl className="mt-7 grid gap-4 sm:grid-cols-2">
              {meta.map((m) => (
                <div key={m.label} className="rounded-xl border border-black/5 bg-white/80 px-4 py-3 shadow-sm">
                  <dt className="text-xs font-semibold tracking-wide text-ink/50 uppercase">{m.label}</dt>
                  <dd className="mt-1 font-semibold">{m.value}</dd>
                </div>
              ))}
              <div className="rounded-xl border border-black/5 bg-white/80 px-4 py-3 shadow-sm sm:col-span-2">
                <dt className="text-xs font-semibold tracking-wide text-ink/50 uppercase">Hạng mục</dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {project.scopes.map((scope) => (
                    <Badge key={scope} variant="secondary" className="h-auto px-3 py-1 text-[13px]">
                      {scope}
                    </Badge>
                  ))}
                </dd>
              </div>
            </dl>

            {project.downloadUrl && (
              <Button
                nativeButton={false}
                render={<a href={project.downloadUrl} download />}
                className="mt-7 h-auto gap-3 px-6 py-3.5 text-base font-semibold shadow-soft hover:-translate-y-0.5 hover:bg-brand-800"
              >
                <Download className="size-5" />
                Tải app {project.name}
              </Button>
            )}
          </div>

          {cover ? <PosTerminal src={cover.src} alt={`${project.name} – ${cover.title}`} eager /> : <DeviceMockup />}
        </div>
      </div>
    </section>
  )
}

export default ProjectHero
