import React, { useEffect, useRef } from 'react';
import { Home, Search, Languages, Settings } from 'lucide-react';

export type AppTab = 'library' | 'search' | 'translated' | 'settings';

interface LiquidGlassTabBarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  accentColor: string;
  isVisible?: boolean;
}

export default function LiquidGlassTabBar({ activeTab, setActiveTab, accentColor, isVisible = true }: LiquidGlassTabBarProps) {
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;

    const updateNavHeight = () => {
      const height = Math.round(el.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty('--nav-height', `${height}px`);
      }
    };

    updateNavHeight();
    const observer = new ResizeObserver(updateNavHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const tabs = [
    { id: 'library' as const, icon: Home, label: 'Biblioteca' },
    { id: 'search' as const, icon: Search, label: 'Pesquisar' },
    { id: 'translated' as const, icon: Languages, label: 'Traduzir' },
    { id: 'settings' as const, icon: Settings, label: 'Configurações' }
  ];


  return (
    <div 
      className={`absolute bottom-[max(12px,calc(env(safe-area-inset-bottom)-8px))] left-1/2 -translate-x-1/2 z-50 w-full max-w-xs px-4 transition-all duration-300 ${
        isVisible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-24 pointer-events-none'
      }`}
    >
      <div 
        ref={navRef}
        className="liquid-glass rounded-full px-5 py-2.5 flex items-center justify-around transition-all duration-300 shadow-xl border border-black/[0.08] dark:border-white/5 text-gray-700 dark:text-gray-200"
        style={{
          boxShadow: `0 4px 20px rgba(0, 0, 0, 0.08), inset 0 1px 1px rgba(255, 255, 255, 0.1), 0 0 1px 1px ${accentColor}15`
        }}
      >
        {tabs.map((tab) => {
          const IconComponent = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              id={`tab-button-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="relative p-2 rounded-full transition-all duration-300 group focus:outline-none"
              title={tab.label}
            >
              {/* Highlight background on active */}
              {isActive && (
                <div 
                  className="absolute inset-0 rounded-full scale-105 opacity-15 blur-[1px] transition-all duration-500"
                  style={{ backgroundColor: accentColor }}
                />
              )}
              
              <IconComponent
                className="w-5.5 h-5.5 stroke-[1.5] transition-all duration-300 relative z-10"
                style={{
                  color: isActive ? accentColor : 'currentColor',
                  transform: isActive ? 'scale(1.1)' : 'scale(1.0)',
                  filter: isActive ? `drop-shadow(0 0 4px ${accentColor}30)` : 'none',
                }}
              />
              
              {/* Touch ripple/reflection dot on hover */}
              <span 
                className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{ backgroundColor: accentColor }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
