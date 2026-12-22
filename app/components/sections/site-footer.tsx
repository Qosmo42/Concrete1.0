// app/components/sections/site-footer.tsx
import Link from "next/link";
import { Home, Send, Mail } from "lucide-react";

const links = {
  محصول: [
    { label: "امکانات", href: "#features" },
    { label: "چطور کار می‌کند", href: "#how-it-works" },
    { label: "نظرات", href: "#testimonials" },
  ],
  شرکت: [
    { label: "درباره ما", href: "#" },
    { label: "تماس با ما", href: "#" },
    { label: "فرصت‌های شغلی", href: "#" },
  ],
  پشتیبانی: [
    { label: "سوالات متداول", href: "#" },
    { label: "حریم خصوصی", href: "#" },
    { label: "شرایط استفاده", href: "#" },
  ],
};

export function SiteFooter() {
  return (
    <footer className="bg-ink-900 text-ink-300 mt-20">
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <div className="inline-flex items-center gap-2 mb-4">
              <span className="size-9 rounded-lg bg-zing-300 text-ink-900 grid place-items-center shadow-zing">
                <Home className="size-5" />
              </span>
              <span className="font-display font-extrabold text-lg text-white">
                کوی یار
              </span>
            </div>
            <p className="text-sm leading-relaxed">
              پلتفرم محله‌ای برای ارتباط همسایه‌ها و مدیریت هوشمند ساختمان
            </p>
            <div className="flex items-center gap-2 mt-4">
              <a
                href="#"
                className="size-9 grid place-items-center rounded-md bg-white/5 hover:bg-zing-300 hover:text-ink-900 transition"
                aria-label="تلگرام"
              >
                <Send className="size-4" />
              </a>
              <a
                href="#"
                className="size-9 grid place-items-center rounded-md bg-white/5 hover:bg-zing-300 hover:text-ink-900 transition"
                aria-label="ایمیل"
              >
                <Mail className="size-4" />
              </a>
            </div>
          </div>

          {/* Link columns */}
          {Object.entries(links).map(([title, items]) => (
            <div key={title}>
              <h4 className="text-white font-semibold text-sm mb-3">{title}</h4>
              <ul className="space-y-2">
                {items.map((l) => (
                  <li key={l.label}>
                    <Link
                      href={l.href}
                      className="text-sm hover:text-zing-300 transition-colors"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-zing-300/20 mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <p>© {new Date().getFullYear()} کوی یار — تمامی حقوق محفوظ است.</p>
          <p className="text-ink-500">ساخته شده با ❤️ در ایران</p>
        </div>
      </div>
    </footer>
  );
}