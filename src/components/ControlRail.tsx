import { RotateCcw } from 'lucide-react';

interface ControlRailProps {
  onReplay: () => void;
}

export function ControlRail({ onReplay }: ControlRailProps) {
  return (
    <div className="flex items-center justify-center">
      <button
        type="button"
        onClick={onReplay}
        className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-6 py-2.5 text-sm font-semibold text-[#070709] transition-colors duration-150 hover:bg-white focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]"
      >
        <RotateCcw className="h-4 w-4" />
        <span>Animation Again</span>
      </button>
    </div>
  );
}
