import Link from "next/link";
import { BedDouble } from "lucide-react";

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-stone-200 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold text-ink">
          <BedDouble className="h-6 w-6 text-brand" />
          StayNest
        </Link>

        <div className="flex items-center gap-6 text-sm font-medium text-muted">
          <Link href="/hotels" className="transition hover:text-ink">Hotels</Link>
          <Link href="/my-bookings" className="transition hover:text-ink">My Bookings</Link>
        </div>
      </nav>
    </header>
  );
}