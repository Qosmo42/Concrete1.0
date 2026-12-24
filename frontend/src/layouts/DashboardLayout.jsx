import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  FileCheck2,
  Heart,
  Bell,
  UserCircle2,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import Avatar from '../components/Avatar';
import { useApp } from '../context/AppContext';

export const DASHBOARD_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'upcoming', label: 'Upcoming Events', icon: CalendarDays },
  { id: 'applications', label: 'Applications', icon: FileCheck2 },
  { id: 'saved', label: 'Saved Wishlist', icon: Heart },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile Settings', icon: UserCircle2 },
];

export default function DashboardLayout({ activeTab, onTabChange, children }) {
  const { user, unreadCount, savedIds, applications, logout } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();
  const hours = Number(user.hoursLogged) || 0;

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const getBadge = (id) => {
    if (id === 'notifications' && unreadCount > 0) return unreadCount;
    if (id === 'saved' && savedIds.length > 0) return savedIds.length;
    if (id === 'applications' && applications.length > 0) return applications.length;
    return null;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-6 py-6 flex items-center justify-between border-b border-cream-200">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden h-8 w-8 rounded-full hover:bg-cream-200 flex items-center justify-center"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Dashboard navigation">
        {DASHBOARD_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          const badge = getBadge(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onTabChange(id);
                setDrawerOpen(false);
              }}
              className={`w-full flex items-center justify-between px-4 py-2.5 rounded-2xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-forest text-white shadow-soft'
                  : 'text-charcoal-500 hover:bg-sage-50 hover:text-forest'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.8} />
                {label}
              </span>
              {badge !== null && (
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    isActive
                      ? 'bg-peach text-forest-900'
                      : id === 'notifications'
                      ? 'bg-peach-100 text-peach-600'
                      : 'bg-cream-200 text-charcoal-500'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 space-y-3 border-t border-cream-200">
        <div className="rounded-2xl bg-gradient-to-br from-forest to-forest-800 p-4 text-white">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-peach mb-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Gold Steward Tier
          </div>
          <p className="text-xs text-sage-100 leading-relaxed">
            {hours >= 50
              ? 'You unlocked verified community steward perks!'
              : `${50 - hours} more hours to reach Gold Steward.`}
          </p>
          <div className="mt-2.5 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-peach transition-all"
              style={{ width: `${Math.min(100, Math.round((hours / 50) * 100))}%` }}
            />
          </div>
        </div>

        <Link
          to="/"
          className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-charcoal-500 hover:bg-cream-200 hover:text-forest transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Website
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 shrink-0 flex-col bg-white border-r border-cream-300/80 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-charcoal-900/40 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-elevated z-10 animate-fade-in">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 glass-surface border-b border-cream-300/80 px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden h-10 w-10 rounded-full bg-white border border-cream-300 flex items-center justify-center text-forest"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-medium text-charcoal-400">Volunteer Hub</p>
              <h1 className="font-display text-lg font-bold text-charcoal truncate capitalize">
                {DASHBOARD_TABS.find((t) => t.id === activeTab)?.label || 'Overview'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onTabChange('notifications')}
              aria-label="View notifications"
              className="relative h-10 w-10 rounded-full bg-white border border-cream-300 hover:border-forest/30 flex items-center justify-center text-charcoal-500 transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-peach-500 ring-2 ring-white" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onTabChange('profile')}
              className="flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full bg-white border border-cream-300 hover:border-forest/30 transition-colors"
            >
              <Avatar src={user.avatar} name={user.name} size="sm" />
              <span className="hidden sm:block text-sm font-medium text-charcoal max-w-[120px] truncate">
                {user.name}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
