import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card'
import { BUSINESS_MODELS, SECTION_IDS } from '@/constants/landing'

function BusinessModelsSection() {
  return (
    <section id={SECTION_IDS.MODELS} className="mx-auto max-w-[1440px] scroll-mt-20 px-4 pt-6 pb-6 sm:px-6 lg:px-10">
      <div className="flex items-center justify-center gap-4 sm:gap-6">
        <span className="hidden h-0.5 w-12 bg-brand-600 sm:block" />
        <h2 className="text-center text-2xl font-bold tracking-tight sm:text-[30px]">
          Phù hợp với nhiều <span className="text-brand-600">mô hình kinh doanh</span>
        </h2>
        <span className="hidden h-0.5 w-12 bg-brand-600 sm:block" />
      </div>

      <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {BUSINESS_MODELS.map(({ title, description, image, icon: Icon }) => (
          <Card
            key={title}
            className="gap-0 rounded-2xl py-0 shadow-card ring-black/5 transition hover:-translate-y-1 hover:shadow-soft"
          >
            <div className="relative aspect-[232/84] bg-gradient-to-br from-brand-100 to-brand-300">
              <img src={image} alt={title} className="size-full object-cover" />
              <span className="absolute top-[56%] left-[7%] grid aspect-square w-[23%] max-w-16 place-items-center rounded-full bg-white text-brand-600 shadow-md">
                <Icon className="size-1/2" strokeWidth={2.2} />
              </span>
            </div>
            <CardContent className="px-4 pt-7 pb-5 sm:px-5">
              <CardTitle className="text-base font-bold sm:text-[17px]">{title}</CardTitle>
              <CardDescription className="mt-1.5 text-[13px] leading-relaxed text-ink/70 sm:text-sm">
                {description}
              </CardDescription>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  )
}

export default BusinessModelsSection
