import React from 'react';
import { Link } from 'react-router-dom';

export default function BrandLogo({ variant = 'dark', size = 'md', to = '/' }) {
  const isLight = variant === 'light';
  const markSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  const content = (
    <span className="inline-flex items-center gap-2.5 group">
      <span
        className={`${markSize} rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:scale-105 ${
          isLight
            ? 'bg-cream text-forest shadow-soft'
            : 'bg-forest text-cream shadow-soft'
        }`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5"
          aria-hidden="true"
        >
          <path
            d="M16 26.5C16 26.5 6 20.6 6 12.8C6 9.3 8.8 6.5 12.2 6.5C14.1 6.5 15.8 7.4 16 8.8C16.2 7.4 17.9 6.5 19.8 6.5C23.2 6.5 26 9.3 26 12.8C26 20.6 16 26.5 16 26.5Z"
            fill="currentColor"
            fillOpacity="0.22"
          />
          <path
            d="M16 25C16 25 7.5 19.8 7.5 13C7.5 10.1 9.8 7.8 12.6 7.8C14.2 7.8 15.4 8.6 16 9.7C16.6 8.6 17.8 7.8 19.4 7.8C22.2 7.8 24.5 10.1 24.5 13C24.5 19.8 16 25 16 25Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 15.5L15 18L19.8 12.8"
            stroke={isLight ? '#E58A42' : '#F2A66A'}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className={`font-display font-extrabold tracking-tight ${textSize} ${isLight ? 'text-white' : 'text-forest'}`}>
        Help<span className={isLight ? 'text-peach' : 'text-peach-600'}>Hands</span>
      </span>
    </span>
  );

  if (!to) return content;

  return (
    <Link to={to} className="inline-flex items-center focus:outline-none">
      {content}
    </Link>
  );
}
