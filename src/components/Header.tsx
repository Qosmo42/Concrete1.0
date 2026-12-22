import { Download, Loader2 } from 'lucide-react';

interface HeaderProps {
  isExporting: boolean;
  exportProgress: number;
  onExportVideo: () => void;
  onCancelExport: () => void;
}

export function Header({
  isExporting,
  exportProgress,
  onExportVideo,
  onCancelExport,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#050505]/88 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-8 px-6 py-4 lg:px-10">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          className="whitespace-nowrap shrink-0 font-sans text-lg font-semibold tracking-tight text-[#F5F5F7] transition-opacity hover:opacity-80"
        >
          Google Archive
        </a>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 text-sm font-medium text-[#A1A1AA] md:flex"
        >
          <a
            href="#film"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#F5F5F7]"
          >
            Film
          </a>
          <a
            href="#chapters"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#F5F5F7]"
          >
            Chapters
          </a>
          <a
            href="#timeline"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#F5F5F7]"
          >
            Timeline
          </a>
          <a
            href="#ecosystem"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#F5F5F7]"
          >
            Ecosystem
          </a>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={isExporting ? onCancelExport : onExportVideo}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#F5F5F7] px-4 py-2 text-xs font-semibold text-[#050505] transition-all hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050505]"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span className="font-mono tabular-nums">
                  Exporting MP4 {Math.round(exportProgress * 100)}%
                </span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Export MP4</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
