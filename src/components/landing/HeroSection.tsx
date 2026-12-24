import { Download, Headphones, Monitor, Send, Smartphone } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { APP_DOWNLOAD_URL, SECTION_IDS, SHOW_APP_DOWNLOAD } from '@/constants/landing'
import DeviceMockup from './DeviceMockup'

const HIGHLIGHTS = [
  { label: 'Thiết kế theo yêu cầu', icon: Monitor },
  { label: 'Web & Mobile', icon: Smartphone },
  { label: 'Hỗ trợ vận hành', icon: Headphones },
]

function HeroSection() {
  return (
    <section className="relative overflow-hidden">
      {/* background */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#f1f8f2] via-[#f4f7ef] to-[#efe6d6]" />
      <div className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-brand-200/40 blur-3xl" />
      <div className="pointer-events-none absolute top-0 right-[8%] size-72 rounded-full bg-[#ffd9a0]/50 blur-3xl" />
      <div className="pointer-events-none absolute right-[-5%] bottom-0 size-80 rounded-full bg-brand-300/30 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_75%_100%,rgba(205,165,110,.45),transparent_70%)]" />

      <div className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-4 pt-8 pb-10 sm:px-6 lg:grid-cols-[0.92fr_1.2fr] lg:gap-4 lg:px-10 lg:pt-6 lg:pb-8">
        <div className="max-w-[600px]">
          <Badge
            variant="outline"
            className="h-auto rounded-full border-brand-200 bg-white/70 px-4 py-1.5 text-sm font-medium text-ink/80 shadow-sm"
          >
            Giải pháp phần mềm theo yêu cầu
          </Badge>

          <h1 className="mt-5 text-[32px] leading-[1.15] font-extrabold tracking-tight text-ink sm:text-[40px] xl:text-[44px]">
            Thiết kế phần mềm
            <br className="hidden sm:block" /> quản lý bán hàng theo
            <br className="hidden sm:block" />{' '}
            <span className="text-[0.8em] xl:whitespace-nowrap">cách doanh nghiệp của bạn vận hành</span>
          </h1>

          <p className="mt-5 text-base leading-relaxed text-ink/75 sm:text-[17px]">
            Phát triển ứng dụng quản lý bán hàng cho nhà hàng, quán nhậu, quán cà phê, cửa hàng điện nước và nhiều mô
            hình kinh doanh khác.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            {HIGHLIGHTS.map(({ label, icon: Icon }) => (
              <Badge
                key={label}
                variant="outline"
                className="h-auto gap-2.5 rounded-lg border-black/5 bg-white/80 px-4 py-2.5 text-[15px] font-medium text-ink shadow-sm"
              >
                <Icon className="size-5! text-brand-600" />
                {label}
              </Badge>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap gap-4">
            <Button
              nativeButton={false}
              render={<a href={`#${SECTION_IDS.CONTACT}`} />}
              className="h-auto gap-3 px-6 py-3.5 text-base font-semibold shadow-soft hover:-translate-y-0.5 hover:bg-brand-800"
            >
              <Send className="size-5" />
              Liên hệ tư vấn ngay
            </Button>
            {SHOW_APP_DOWNLOAD && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={APP_DOWNLOAD_URL} download="biendong.apk" />}
                className="h-auto gap-3 border-2 border-brand-700 bg-white/70 px-6 py-3 text-base font-semibold text-ink hover:bg-brand-50"
              >
                <span className="grid size-6 place-items-center rounded-full bg-brand-700 text-white">
                  <Download className="size-3.5" />
                </span>
                Tải app
              </Button>
            )}
          </div>
        </div>

        <DeviceMockup />
      </div>
    </section>
  )
}

export default HeroSection
