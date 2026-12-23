import Link from "next/link";

export default function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 sm:grid-cols-2 md:grid-cols-3">
        <div>
          <h2 className="text-xl font-bold text-white">
            CampusMart
          </h2>

          <p className="mt-3 text-sm leading-relaxed">
            Your trusted campus marketplace. Discover
            products and support student businesses.
          </p>
        </div>

        <div>
          <h3 className="font-semibold text-white">
            Quick Links
          </h3>

          <div className="mt-3 flex flex-col gap-2 text-sm">
            <Link href="/" className="hover:text-white">
              Home
            </Link>

            <Link href="/products" className="hover:text-white">
              Products
            </Link>

            <Link href="/vendors" className="hover:text-white">
              Vendors
            </Link>
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-white">
            Support
          </h3>

          <div className="mt-3 flex flex-col gap-2 text-sm">
            <Link href="/help" className="hover:text-white">
              Help Centre
            </Link>

            <Link href="/login" className="hover:text-white">
              Login
            </Link>

            <Link href="/register" className="hover:text-white">
              Create Account
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-700 px-6 py-5 text-center text-sm">
        &copy; 2026 CampusMart. All rights reserved.
      </div>
    </footer>
  );
}