import { Link } from "react-router-dom";

function NotFound() {
  return (
    <main className="min-h-[85vh] bg-background flex items-center justify-center px-5 py-16">

      <div className="max-w-xl w-full text-center">

        {/* Illustration */}
        <div className="relative mb-8">

          <div className="text-[120px] sm:text-[160px] font-serif font-bold text-accent/10 leading-none select-none">
            404
          </div>

          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-accent/10 border border-accent/20 flex items-center justify-center text-5xl shadow-lg shadow-accent/5 rotate-12">
              🍽️
            </div>
          </div>

        </div>

        {/* Content */}
        <span className="text-accent text-xs font-bold tracking-[0.25em] uppercase">
          Oops! Wrong Kitchen
        </span>

        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-text mt-4">
          This Recipe Seems Lost
        </h1>

        <p className="text-muted text-sm sm:text-base leading-relaxed mt-4 max-w-md mx-auto">
          Looks like this page isn't on our menu.
          Don't worry, there's plenty of delicious recipes waiting for you.
        </p>

        {/* Button */}
        <Link
          to="/"
          className="inline-flex items-center justify-center gap-3 mt-9 px-8 py-3.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
        >
          <svg
            className="w-5 h-5 stroke-current fill-none"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>

          Back to Home
        </Link>

        <p className="text-muted/60 text-xs mt-10">
          Good food is never too far away. ✨
        </p>

      </div>

    </main>
  );
}

export default NotFound;
