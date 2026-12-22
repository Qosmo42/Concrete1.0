// app/components/sections/how-it-works.tsx
import { UserPlus, MapPin, Rocket } from "lucide-react";

const steps = [
  { icon: UserPlus, title: "ثبت‌نام کن", desc: "با شماره موبایل ثبت‌نام کن و هویتت رو با کد ملی تأیید کن." },
  { icon: MapPin, title: "ساختمانت رو انتخاب کن", desc: "آدرس و واحدت رو وارد کن تا به محله و همسایه‌هات متصل بشی." },
  { icon: Rocket, title: "شروع کن", desc: "از تمام امکانات کوی یار استفاده کن — ارتباط، خدمات، اطلاع‌رسانی." },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="py-20 bg-surface">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="inline-block text-xs font-bold text-ink-900 bg-zing-200 rounded-pill px-3 py-1 mb-3 ring-1 ring-zing-400/40">
            چطور کار می‌کند
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-ink-900 mb-4">
            فقط ۳ قدم تا محله‌ی هوشمند
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-8 relative">
          {/* خط اتصال — گرادیان جیغ */}
          <div className="hidden md:block absolute top-8 right-[16.66%] left-[16.66%] h-px bg-gradient-to-l from-zing-300 via-brand-300 to-zing-300" />

          {steps.map((step, i) => (
            <div key={step.title} className="relative text-center">
              <div className="relative inline-flex items-center justify-center size-16 rounded-full bg-brand-600 text-white shadow-lg mb-6 z-10 ring-4 ring-zing-200/60">
                <step.icon className="size-7" />
                <span className="absolute -top-1 -right-1 size-6 rounded-full bg-zing-300 text-ink-900 text-xs font-extrabold grid place-items-center ring-2 ring-white">
                  {i + 1}
                </span>
              </div>
              <h3 className="text-xl font-bold text-ink-900 mb-2">{step.title}</h3>
              <p className="text-sm text-ink-500 leading-relaxed max-w-xs mx-auto">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}