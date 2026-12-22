import Link from "next/link";
import { BrandMarkIcon } from "./icons";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-border bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="space-y-3 md:col-span-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-foreground"
          >
            <BrandMarkIcon className="text-primary" />
            <span className="text-base font-semibold tracking-tight">
              LingkarKarya Club
            </span>
          </Link>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Ruang keanggotaan dan forum diskusi kurasi untuk founder indie,
            studio kreatif, dan kreator digital Indonesia yang membangun
            pendapatan berulang.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
            Platform
          </h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <Link href="/konten" className="hover:text-foreground">
                Perpustakaan Konten
              </Link>
            </li>
            <li>
              <Link href="/forum" className="hover:text-foreground">
                Forum Diskusi
              </Link>
            </li>
            <li>
              <Link href="/langganan" className="hover:text-foreground">
                Paket Langganan
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-xs font-semibold tracking-wider text-foreground uppercase">
            Akun Anggota
          </h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <Link href="/login" className="hover:text-foreground">
                Masuk / Switcher Demo
              </Link>
            </li>
            <li>
              <Link href="/member" className="hover:text-foreground">
                Dashboard Member
              </Link>
            </li>
            <li>
              <span className="text-xs text-muted-foreground/80">
                Data demo tersimpan lokal di browser
              </span>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p>© {year} LingkarKarya Club. Semua hak dilindungi.</p>
          <p>Membership &amp; Komunitas Kreatif Indonesia</p>
        </div>
      </div>
    </footer>
  );
}
