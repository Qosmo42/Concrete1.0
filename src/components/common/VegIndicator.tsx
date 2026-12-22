import React from 'react';

interface VegIndicatorProps {
  isVeg: boolean;
  showLabel?: boolean;
}

export const VegIndicator: React.FC<VegIndicatorProps> = ({ isVeg, showLabel = false }) => {
  return (
    <span
      className="inline-flex items-center gap-1.5"
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
    >
      <span
        className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] border-[1.5px] shrink-0 ${
          isVeg ? 'border-[#2E6F4E]' : 'border-[#9B3426]'
        }`}
        aria-hidden="true"
      >
        {isVeg ? (
          <span className="w-2 h-2 rounded-full bg-[#2E6F4E]" />
        ) : (
          <span
            className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-[#9B3426]"
          />
        )}
      </span>
      {showLabel && (
        <span className={`text-xs font-medium ${isVeg ? 'text-[#2E6F4E]' : 'text-[#9B3426]'}`}>
          {isVeg ? 'Veg' : 'Non-Veg'}
        </span>
      )}
    </span>
  );
};
