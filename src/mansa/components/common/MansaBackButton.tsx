import React from "react";
import { ChevronLeft } from "lucide-react";

interface MansaBackButtonProps {
  onBack?: () => void;
  ariaLabel?: string;
  preferHistory?: boolean;
  className?: string;
}

export const MansaBackButton: React.FC<MansaBackButtonProps> = ({
  onBack,
  ariaLabel = "Retour",
  preferHistory = false,
  className = "",
}) => {
  const handleBack = () => {
    if (preferHistory && typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    onBack?.();
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={ariaLabel}
      className={`flex size-9 shrink-0 items-center justify-center rounded-full border border-[#222429] bg-[#111214] text-white transition-colors hover:bg-[#222429] active:bg-[#222429] ${className}`}
    >
      <ChevronLeft className="size-4 stroke-[1.75]" aria-hidden="true" />
    </button>
  );
};
