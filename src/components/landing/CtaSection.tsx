import { Separator } from '@/components/ui/separator'
import { SECTION_IDS } from '@/constants/landing'

function ChartIllustration() {
  return (
    <svg className="hidden h-[92px] w-[140px] lg:block" viewBox="0 0 140 92" fill="none" aria-hidden="true">
      <path
        d="M22 10 h88 a6 6 0 0 1 6 6 v52 h-100 v-52 a6 6 0 0 1 6 -6Z"
        fill="#e8f5ec"
        stroke="#fff"
        strokeWidth="3"
        transform="skewX(-8) translate(10 0)"
      />
      <rect x="22" y="70" width="104" height="8" rx="3" fill="#d6e6dc" transform="skewX(-8) translate(10 0)" />
      <g transform="translate(46 24)">
        <rect x="0" y="26" width="9" height="16" rx="1.5" fill="#1b7543" />
        <rect x="13" y="18" width="9" height="24" rx="1.5" fill="#1b7543" />
        <rect x="26" y="10" width="9" height="32" rx="1.5" fill="#1b7543" />
        <rect x="39" y="2" width="9" height="40" rx="1.5" fill="#1b7543" />
        <path d="M-4 20 L12 10 L24 14 L44 -4" stroke="#2a8f56" strokeWidth="3" strokeLinecap="round" />
        <path d="M38 -6 L46 -5 L45 3" stroke="#2a8f56" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle cx="116" cy="16" r="14" fill="#2a8f56" stroke="#fff" strokeWidth="3" />
      <path d="m109 16 5 5 9-10" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CtaSection() {
  return (
    <section id={SECTION_IDS.CONTACT} className="mx-auto max-w-[1440px] scroll-mt-20 px-4 pt-2 pb-10 sm:px-6">
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-r from-[#0f4a2e] via-[#14603b] to-[#1d7a4b] px-6 py-8 text-white shadow-soft sm:px-10 lg:py-6">
        <div className="pointer-events-none absolute -top-20 -right-20 size-72 rounded-full bg-white/5" />
        <div className="pointer-events-none absolute right-40 -bottom-32 size-72 rounded-full bg-white/5" />

        <div className="relative grid items-center gap-6 lg:grid-cols-[auto_1.15fr_auto_1fr] lg:gap-7">
          <ChartIllustration />

          <h2 className="text-[22px] leading-snug font-bold sm:text-[25px]">
            Bạn cần một phần mềm quản lý
            <br className="hidden sm:block" /> riêng cho cửa hàng của mình?
          </h2>

          <Separator orientation="vertical" className="hidden h-14 bg-white/25 lg:block" />

          <p className="text-[14.5px] leading-relaxed text-white/85">
            Hãy chia sẻ nhu cầu của bạn. Chúng tôi sẽ tư vấn giải pháp phù hợp, thiết kế chức năng và báo giá theo ngân
            sách.
          </p>
        </div>
      </div>
    </section>
  )
}

export default CtaSection
