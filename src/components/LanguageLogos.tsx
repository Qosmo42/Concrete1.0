import React from 'react';
import type { SupportedLanguage } from '../shared/types.ts';

interface LanguageLogosProps {
  activeLanguage: SupportedLanguage;
  onSelectLanguage: (language: SupportedLanguage) => void;
}

interface LanguageSpec {
  name: SupportedLanguage;
  tagline: string;
  accent: string;
  icon: React.ReactNode;
}

const LANGUAGE_SPECS: LanguageSpec[] = [
  {
    name: 'Python',
    tagline: 'Readable logic & scripting',
    accent: 'text-amber-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <path
          d="M15.8 4C10.8 4 11.2 6.2 11.2 6.2V8.8H16V9.8H9.2C9.2 9.8 6 9.4 6 14.3C6 19.2 8.8 19 8.8 19H10.6V16.7C10.6 16.7 10.5 14 13.3 14H17.9C17.9 14 20.5 14 20.5 11.5V6.6C20.5 6.6 20.9 4 15.8 4Z"
          fill="#60A5FA"
        />
        <path
          d="M16.2 28C21.2 28 20.8 25.8 20.8 25.8V23.2H16V22.2H22.8C22.8 22.2 26 22.6 26 17.7C26 12.8 23.2 13 23.2 13H21.4V15.3C21.4 15.3 21.5 18 18.7 18H14.1C14.1 18 11.5 18 11.5 20.5V25.4C11.5 25.4 11.1 28 16.2 28Z"
          fill="#FBBF24"
        />
        <circle cx="13.4" cy="6.6" r="1" fill="#06060A" />
        <circle cx="18.6" cy="25.4" r="1" fill="#06060A" />
      </svg>
    ),
  },
  {
    name: 'Java',
    tagline: 'Object-oriented systems',
    accent: 'text-orange-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <path
          d="M11 21C11 21 9.2 22 12.2 22.6C15.8 23.3 17.7 23.2 21.7 22.3C21.7 22.3 22.8 23 24.3 23.5C15.2 27.3 3.7 23.3 11 21Z"
          fill="#FB923C"
        />
        <path
          d="M10.1 17.5C10.1 17.5 8.2 18.9 11.1 19.3C14.9 19.8 17.9 19.8 23.1 18.7C23.1 18.7 23.9 19.4 25 19.8C14.2 22.9 2.3 20 10.1 17.5Z"
          fill="#60A5FA"
        />
        <path
          d="M17.5 6C17.5 6 20 8.5 15.1 12.3C11.2 15.4 14.2 17.1 15.1 19.1C12.8 17 11.1 15.1 12.2 13.4C13.9 10.9 18.5 9.7 17.5 6Z"
          fill="#F97316"
        />
      </svg>
    ),
  },
  {
    name: 'C',
    tagline: 'Pointers & memory foundations',
    accent: 'text-sky-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <polygon points="16,3 27.5,9.5 27.5,22.5 16,29 4.5,22.5 4.5,9.5" fill="#1E3A8A" stroke="#60A5FA" strokeWidth="1.5" />
        <path
          d="M20.3 13.2C19.4 11.8 17.9 11 16.1 11C13 11 10.8 13.2 10.8 16C10.8 18.8 13 21 16.1 21C17.9 21 19.4 20.1 20.3 18.8"
          stroke="#F8FAFC"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: 'C++',
    tagline: 'High-performance algorithms',
    accent: 'text-indigo-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <polygon points="16,3 27.5,9.5 27.5,22.5 16,29 4.5,22.5 4.5,9.5" fill="#312E81" stroke="#A78BFA" strokeWidth="1.5" />
        <path
          d="M16.5 13.3C15.7 12.1 14.5 11.4 13 11.4C10.4 11.4 8.6 13.4 8.6 16C8.6 18.6 10.4 20.6 13 20.6C14.5 20.6 15.7 19.9 16.5 18.7"
          stroke="#F8FAFC"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M19.5 14V18M17.5 16H21.5M23.8 14V18M21.8 16H25.8" stroke="#C4B5FD" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'JavaScript',
    tagline: 'Interactive web logic',
    accent: 'text-yellow-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="24" height="24" rx="5" fill="#FACC15" />
        <path d="M14.5 14V21.2C14.5 22.8 13.5 23.6 12 23.6C11 23.6 10.2 23.1 9.7 22.3" stroke="#0B0B12" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M22.2 15.4C21.6 14.5 20.6 14.1 19.6 14.2C18.2 14.3 17.4 15.2 17.6 16.3C17.8 17.5 19.2 17.8 20.5 18.3C21.9 18.8 22.7 19.6 22.5 21.1C22.3 22.5 21.1 23.5 19.5 23.5C18.1 23.5 17 22.9 16.4 21.8" stroke="#0B0B12" strokeWidth="2.1" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'TypeScript',
    tagline: 'Type-safe frontend & APIs',
    accent: 'text-blue-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="24" height="24" rx="5" fill="#2563EB" />
        <path d="M9 14.5H15.5M12.25 14.5V23.2" stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M22.8 15.5C22.1 14.7 21.1 14.4 20 14.5C18.6 14.6 17.8 15.4 18 16.5C18.2 17.6 19.6 17.9 20.9 18.4C22.2 18.9 23 19.7 22.8 21.1C22.6 22.4 21.4 23.3 19.9 23.3C18.6 23.3 17.6 22.7 17 21.8" stroke="#F8FAFC" strokeWidth="2.1" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'HTML',
    tagline: 'Semantic document structure',
    accent: 'text-rose-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <path d="M6 5H26L24.2 24.5L16 27L7.8 24.5L6 5Z" fill="#EA580C" />
        <path d="M11 10.5H21L20.7 13.5H14.2L14.5 16.5H20.4L19.8 22L16 23.1L12.2 22L11.9 19H14.7L14.9 20.3L16 20.6L17.1 20.3L17.4 18.8H11.8L11 10.5Z" fill="#F8FAFC" />
      </svg>
    ),
  },
  {
    name: 'CSS',
    tagline: 'Layouts, styling & motion',
    accent: 'text-cyan-300',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
        <path d="M6 5H26L24.2 24.5L16 27L7.8 24.5L6 5Z" fill="#0284C7" />
        <path d="M11 10.5H21L20.5 13.4H14.3L14.5 15.8H20.3L19.7 22L16 23.1L12.3 22L12 19H14.8L15 20.2L16 20.5L17.1 20.2L17.3 18.3H12.1L11.8 15.8H17.6L17.8 13.4H11.3L11 10.5Z" fill="#F8FAFC" />
      </svg>
    ),
  },
];

export const LanguageLogos: React.FC<LanguageLogosProps> = ({
  activeLanguage,
  onSelectLanguage,
}) => {
  return (
    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:grid-cols-4">
      {LANGUAGE_SPECS.map((lang) => {
        const isSelected = activeLanguage === lang.name;
        return (
          <button
            key={lang.name}
            type="button"
            onClick={() => onSelectLanguage(lang.name)}
            className={`group flex items-center gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer ${
              isSelected
                ? 'border-violet-500/60 bg-violet-500/[0.08] shadow-[0_0_28px_-10px_rgba(124,58,237,0.65)]'
                : 'border-white/[0.08] bg-[#0C0C14]/80 hover:border-white/20 hover:bg-[#11111D]'
            }`}
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#07070D] transition-transform group-hover:scale-105">
              {lang.icon}
            </div>
            <div className="min-w-0">
              <div className={`font-display text-sm font-bold ${isSelected ? 'text-white' : 'text-slate-100'}`}>
                {lang.name}
              </div>
              <div className="mt-0.5 truncate text-xs text-slate-400">
                {lang.tagline}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
