// app/components/sections/stats-bar.tsx
import { Users, Building2, MapPin, MessageSquare } from "lucide-react";

const stats = [
  { icon: Users, value: "+۱۰هزار", label: "کاربر فعال" },
  { icon: Building2, value: "+۵۰۰", label: "ساختمان" },
  { icon: MapPin, value: "+۱۲۰", label: "محله" },
  { icon: MessageSquare, value: "+۵۰هزار", label: "پیام همسایگی" },
];

export function StatsBar() {
  return (
    <section className="border-y border-ink-200 bg-zing-50 relative">
      {/* نوار جیغ بالای بخش */}
      <div className="h-1 w-full bg-gradient-to-l from-zing-300 via-zing-400 to-brand-400" />
      <div className="max-w-6xl mx-auto px-4 py-10">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {stats.map((s) => (
            <div key={s.label} className="text-center group">
              <div className="inline-flex items-center justify-center size-12 rounded-lg bg-zing-200 text-brand-700 mb-3 ring-1 ring-zing-400/40 transition group-hover:bg-zing-300 group-hover:shadow-zing">
                <s.icon className="size-6" />
              </div>
              <p className="text-2xl font-extrabold text-ink-900">{s.value}</p>
              <p className="text-sm text-ink-600 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}