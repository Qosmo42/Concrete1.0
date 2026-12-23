import type {AppView} from '../types/andaaz';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({onNavigate}: FooterProps) {
  return (
    <footer className="border-t border-[#E0D4C2] bg-[#FAF6EF] mt-20 no-print">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="font-display text-lg font-medium text-[#30251F]">Andaaz Se</p>
          <p className="text-xs text-[#5D4E44] max-w-md leading-relaxed">
            Built to preserve spoken cooking intuition honestly. Live video jobs run through your
            configured FastAPI backend; sample recipes are always marked as Demo Mode.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap items-center gap-6 text-sm text-[#5D4E44]">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="hover:text-[#30251F] transition-colors cursor-pointer"
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="hover:text-[#30251F] transition-colors cursor-pointer"
          >
            Upload Video
          </button>
          <button
            type="button"
            onClick={() => onNavigate('recipe')}
            className="hover:text-[#30251F] transition-colors cursor-pointer"
          >
            Sample Recipe
          </button>
          <button
            type="button"
            onClick={() => onNavigate('timeline')}
            className="hover:text-[#30251F] transition-colors cursor-pointer"
          >
            Timeline
          </button>
        </nav>
      </div>
    </footer>
  );
}
