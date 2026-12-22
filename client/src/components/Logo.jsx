import React from 'react';

export function HuddleUpLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="w-8 h-8 rounded-[10px] bg-[#8B5CF6] flex items-center justify-center shadow-xs relative">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M6.5 5.5V18.5M17.5 5.5V18.5M6.5 12H17.5"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.3" fill="#A3E635" />
        </svg>
      </div>
      {!compact && (
        <span className="text-[20px] font-bold tracking-[-0.03em] text-[#F4F4F5]">
          HuddleUp
        </span>
      )}
    </div>
  );
}

export function UserAvatar({ name = 'User', color = '#8B5CF6', size = 'md', online = false }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-11 h-11 text-sm'
        : 'w-9 h-9 text-xs';

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${sizeClasses} rounded-full text-white font-semibold flex items-center justify-center shadow-xs ring-2 ring-[#21212E]`}
        style={{ backgroundColor: color }}
      >
        {initials || 'U'}
      </div>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#A3E635] ring-2 ring-[#111118]" />
      )}
    </div>
  );
}
