import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Camera,
  Database,
  History,
  Home,
  Menu,
  Settings,
  Sliders,
  X,
} from 'lucide-react';
import { AppPage } from '../types/caregesture';

interface LayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  pendingCount: number;
  hasActiveModel: boolean;
  datasetCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: string;
}> = [
  { id: 'overview', label: 'Overview', icon: Home, section: 'Workspace' },
  { id: 'live', label: 'Live Detection', icon: Camera, section: 'Workspace' },
  { id: 'caregiver', label: 'Caregiver Dashboard', icon: Bell, section: 'Care' },
  { id: 'history', label: 'Request History', icon: History, section: 'Care' },
  { id: 'dataset', label: 'Dataset Collection', icon: Database, section: 'ML Pipeline' },
  { id: 'training', label: 'Model Training', icon: Sliders, section: 'ML Pipeline' },
  { id: 'evaluation', label: 'Model Evaluation', icon: BarChart3, section: 'ML Pipeline' },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'System' },
];

const PAGE_TITLES: Record<AppPage, { section: string; title: string }> = {
  overview: { section: 'Workspace', title: 'Overview' },
  live: { section: 'Workspace', title: 'Live Gesture Detection' },
  caregiver: { section: 'Care', title: 'Caregiver Dashboard' },
  history: { section: 'Care', title: 'Request History' },
  dataset: { section: 'ML Pipeline', title: 'Dataset Collection' },
  training: { section: 'ML Pipeline', title: 'Model Training' },
  evaluation: { section: 'ML Pipeline', title: 'Model Evaluation' },
  settings: { section: 'System', title: 'Settings' },
};

export function Layout({
  activePage,
  onNavigate,
  pendingCount,
  hasActiveModel,
  datasetCount,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const meta = PAGE_TITLES[activePage];
  const sections = ['Workspace', 'Care', 'ML Pipeline', 'System'];

  const handleNav = (id: AppPage) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="flex items-center gap-2.5 text-left group cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-[#0D7A75] text-white flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </span>
          <span className="text-[17px] font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            CareGesture
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-6" aria-label="Primary navigation">
        {sections.map((section) => {
          const items = NAV_ITEMS.filter((item) => item.section === section);
          return (
            <div key={section}>
              <div className="px-3 mb-2 text-[11px] font-medium text-slate-400 tracking-wide">
                {section}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNav(item.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-[#EEF6F6] text-[#0D7A75]'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#0D7A75]' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'caregiver' && pendingCount > 0 && (
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-800">
                            {pendingCount}
                          </span>
                        )}
                        {item.id === 'dataset' && datasetCount > 0 && (
                          <span className="font-mono tabular-nums text-[11px] text-slate-400">
                            {datasetCount}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Honest Prototype Notice Footer */}
      <div className="p-4 border-t border-slate-100 shrink-0 bg-slate-50/70">
        <p className="text-[11.5px] leading-relaxed text-slate-500">
          Internship prototype only. Not a medical device. Do not use for emergency alerts or clinical decisions.
        </p>
        <p className="mt-2 text-[11px] text-slate-400 tabular-nums">
          Local storage · {hasActiveModel ? 'Model ready' : 'No model trained'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9FB] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] h-full z-10">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Breadcrumb Bar (Contract: single-row, crisp, minimal) */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {meta.section}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activePage !== 'live' && (
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="px-4 py-2 rounded-lg bg-[#0D7A75] hover:bg-[#0A625E] text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Live Camera
              </button>
            )}
            {activePage === 'live' && (
              <button
                type="button"
                onClick={() => onNavigate('caregiver')}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Caregiver View{pendingCount > 0 ? ` (${pendingCount})` : ''}
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
