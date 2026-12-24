import React from 'react';
import { LogOut, Menu } from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { initialsOf } from './sidebarConfig';

interface TopbarProps {
  title: string;
  navOpen: boolean;
  onOpenNav: () => void;
  canSearch: boolean;
  user: { name: string; roleName: string; avatarUrl?: string | null };
  onLogout: () => void;
}

/** Application header. Everything here is real: no decorative status badges or dummy notification dots. */
const Topbar: React.FC<TopbarProps> = ({ title, navOpen, onOpenNav, canSearch, user, onLogout }) => (
  <header className="flex-shrink-0 z-30 h-16 flex items-center gap-3 px-4 sm:px-6 lg:px-8 bg-white border-b border-slate-200">
    <button type="button" onClick={onOpenNav} aria-label="Open navigation menu" aria-expanded={navOpen} aria-controls="app-sidebar"
      className="lg:hidden -ml-1 p-2.5 rounded-xl text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
      <Menu size={22} />
    </button>

    <h1 className="hidden md:block text-[15px] font-semibold text-slate-800 whitespace-nowrap pr-4 mr-1 border-r border-slate-200">{title}</h1>

    <div className="flex-1 min-w-0 flex items-center">{canSearch && <GlobalSearch />}</div>

    <div className="flex items-center gap-3">
      <div className="hidden sm:block text-right leading-tight">
        <p className="text-sm font-semibold text-slate-800 max-w-[180px] truncate">{user.name}</p>
        <p className="text-[11px] text-slate-500 max-w-[180px] truncate">{user.roleName}</p>
      </div>
      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 text-white text-xs font-bold flex items-center justify-center overflow-hidden flex-shrink-0" aria-hidden="true">
        {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" /> : initialsOf(user.name)}
      </div>
      <button type="button" onClick={onLogout} aria-label="Sign out" title="Sign out"
        className="p-2.5 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
        <LogOut size={19} />
      </button>
    </div>
  </header>
);

export default Topbar;
