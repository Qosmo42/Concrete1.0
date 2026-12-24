import { useState } from 'react'
import PosTerminal from '@/components/project/PosTerminal'
import { cn } from '@/lib/utils'
import type { ProjectScreenshot } from '@/types/project'

function ProjectGallery({ name, screenshots }: { name: string; screenshots: ProjectScreenshot[] }) {
  const [active, setActive] = useState(0)
  const current = screenshots[active]
  if (!current) return null

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr] lg:gap-10">
      <div className="flex gap-3 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0" role="tablist">
        {screenshots.map((shot, i) => (
          <button
            key={shot.src}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => setActive(i)}
            className={cn(
              'min-w-[220px] rounded-xl border px-4 py-3.5 text-left transition lg:min-w-0',
              i === active
                ? 'border-brand-300 bg-brand-50 shadow-sm'
                : 'border-black/5 bg-white hover:border-brand-200 hover:bg-brand-50/50',
            )}
          >
            <span className={cn('block font-semibold', i === active ? 'text-brand-700' : 'text-ink')}>
              {shot.title}
            </span>
            <span className="mt-1 block text-sm leading-snug text-ink/65">{shot.caption}</span>
          </button>
        ))}
      </div>

      <PosTerminal src={current.src} alt={`${name} – màn hình ${current.title}`} />
    </div>
  )
}

export default ProjectGallery
