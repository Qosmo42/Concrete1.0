import { Link } from "react-router-dom";

function Navbar() {
  return (
    <header className="sticky top-0 z-50 bg-card/90 backdrop-blur-xl border-b border-border shadow-sm">
      <nav className="max-w-7xl mx-auto px-6 md:px-10 py-4 flex justify-between items-center">

        <Link
          to="/"
          className="flex items-center gap-2.5 group"
        >
          <span className="text-3xl transition-transform duration-300 group-hover:rotate-12">
            🍳
          </span>

          <span className="font-serif font-bold text-2xl tracking-tight text-accent">
            Recipe<span className="text-text">Finder</span>
          </span>
        </Link>

        <Link
          to="/"
          className="px-5 py-2.5 rounded-full text-sm font-semibold text-text hover:text-accent hover:bg-background transition-all duration-300"
        >
          Home
        </Link>

      </nav>
    </header>
  );
}

export default Navbar;
