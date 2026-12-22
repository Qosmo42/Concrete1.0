import Link from "next/link";
import { BedDouble } from "lucide-react";

const destinations = ["Goa", "Udaipur", "Jaipur", "Munnar"];

export default function Footer() {
  return (
    <footer className="border-t border-stone-200 bg-sand">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-3">
        <div>
          <p className="flex items-center gap-2 text-lg font-semibold text-ink">
            <BedDouble className="h-6 w-6 text-brand" />
            StayNest
          </p>
          <p className="mt-3 max-w-xs text-sm text-muted">
            Find and book hotels with clear prices and instant confirmation.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-ink">Explore</h4>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li><Link href="/hotels" className="hover:text-ink">All hotels</Link></li>
            <li><Link href="/my-bookings" className="hover:text-ink">My bookings</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-ink">Popular destinations</h4>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            {destinations.map((d) => (
              <li key={d}>
                <Link href={`/hotels?destination=${d}`} className="hover:text-ink">{d}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-stone-200 py-4 text-center text-xs text-muted">
        © {new Date().getFullYear()} StayNest. A portfolio project.
      </div>
    </footer>
  );
}