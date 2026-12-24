import { ArrowRight } from 'lucide-react'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { FEATURES, PROCESS_STEPS, SECTION_IDS } from '@/constants/landing'
import { cn } from '@/lib/utils'

function FeaturesProcessSection() {
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-10">
      <div className="space-y-10">
        <div id={SECTION_IDS.FEATURES} className="scroll-mt-20">
          <h2 className="text-2xl font-bold tracking-tight sm:text-[26px]">Tính năng nổi bật</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {FEATURES.map(({ title, description, icon: Icon }) => (
              <Card
                key={title}
                size="sm"
                className="items-center gap-0 px-4 py-6 text-center shadow-card ring-black/[.07] transition hover:-translate-y-0.5 hover:ring-brand-200"
              >
                <Icon className="size-9 text-brand-600" strokeWidth={2} />
                <CardTitle className="mt-3 text-[15px] leading-tight font-bold">{title}</CardTitle>
                <CardDescription className="mt-2 text-[13px] leading-snug text-ink/65">{description}</CardDescription>
              </Card>
            ))}
          </div>
        </div>

        <Separator />

        <div id={SECTION_IDS.PROCESS} className="scroll-mt-20">
          <h2 className="text-2xl font-bold tracking-tight sm:text-[26px]">Quy trình triển khai</h2>
          <ol className="mt-7 grid grid-cols-2 gap-y-7 sm:grid-cols-5 sm:gap-y-0">
            {PROCESS_STEPS.map(({ title, icon: Icon }, i) => {
              const isLast = i === PROCESS_STEPS.length - 1
              return (
                <li key={title} className={cn('relative px-1 text-center', isLast && 'col-span-2 sm:col-span-1')}>
                  <div className="mx-auto grid size-[62px] place-items-center rounded-full bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                    <Icon className="size-7" />
                  </div>
                  <p className="mt-3 text-[15px] leading-snug font-medium">
                    {i + 1}. {title}
                  </p>
                  {!isLast && (
                    <ArrowRight className="absolute top-[23px] right-0 hidden size-4 translate-x-1/2 text-brand-600 sm:block" />
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </section>
  )
}

export default FeaturesProcessSection
