import { AlertTriangle, Armchair, Droplets, HandHelping, Utensils } from 'lucide-react';
import { GestureClassConfig, GestureClassId } from '../types/caregesture';

interface ManualRequestButtonsProps {
  gestures: GestureClassConfig[];
  onTrigger: (gestureId: GestureClassId) => void;
  compact?: boolean;
}

const ICONS: Partial<Record<GestureClassId, React.ComponentType<{ className?: string }>>> = {
  assistance: HandHelping,
  water: Droplets,
  food: Utensils,
  comfort: Armchair,
  discomfort: AlertTriangle,
};

export function ManualRequestButtons({
  gestures,
  onTrigger,
  compact = false,
}: ManualRequestButtonsProps) {
  const actionable = gestures.filter((g) => !g.isNeutral && g.enabled);

  return (
    <div
      className={`grid gap-3 ${
        compact
          ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
      }`}
    >
      {actionable.map((g) => {
        const Icon = ICONS[g.id] ?? HandHelping;
        const isDiscomfort = g.id === 'discomfort';
        return (
          <button
            key={g.id}
            type="button"
            onClick={() => onTrigger(g.id)}
            className={`group flex flex-col items-start justify-between text-left rounded-xl border transition-colors cursor-pointer ${
              compact ? 'p-3.5 min-h-[76px]' : 'p-4 min-h-[96px]'
            } ${
              isDiscomfort
                ? 'bg-red-50/50 border-red-200 hover:bg-red-50 hover:border-red-300'
                : 'bg-white border-slate-200 hover:border-[#0D7A75] hover:bg-[#F4FAFA]'
            }`}
          >
            <Icon
              className={`w-5 h-5 mb-2.5 transition-colors ${
                isDiscomfort ? 'text-red-700' : 'text-[#0D7A75]'
              }`}
            />
            <div>
              <div className="text-[13.5px] font-semibold text-slate-900">
                {g.label}
              </div>
              {!compact && (
                <div className="text-[12px] text-slate-500 mt-0.5 line-clamp-1">
                  Send manual request
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
