import React, { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  Bell,
  Heart,
  LayoutDashboard,
  LogOut,
  ArrowRight,
  Mail,
  MapPin,
  Phone,
  Instagram,
  Twitter,
  Linkedin,
  Youtube,
  Sparkles,
  Database,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import Button from '../components/ui/Button';
import Avatar from '../components/Avatar';
import { useApp } from '../context/AppContext';
import { api } from '../api';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/opportunities', label: 'Opportunities' },
  { to: '/help-request', label: 'Help Request' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact' },
];

export default function MainLayout() {
  const { isAuthenticated, user, unreadCount, logout, savedIds, addToast } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [dbStatus, setDbStatus] = useState(null);
  const location = useLocation();

  const isHome = location.pathname === '/';

  useEffect(() => {
    let active = true;
    api('/health')
      .then((res) => {
        if (active) setDbStatus((res?.database || 'connected').toUpperCase());
      })
      .catch(() => {
        if (active) setDbStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleNewsletter = (e) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) {
      addToast('Please enter a valid email address.', { type: 'warning' });
      return;
    }
    addToast('You are subscribed to our weekly neighborhood impact digest.', {
      title: 'Welcome aboard!',
      type: 'success',
    });
    setNewsletterEmail('');
  };

  const navIsLightText = isHome && !scrolled && !mobileOpen;

  return (
    <div className="min-h-screen flex flex-col bg-cream text-charcoal">
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          scrolled || mobileOpen || !isHome
            ? 'glass-surface border-b border-cream-300/80 shadow-soft py-3'
            : 'bg-gradient-to-b from-charcoal-900/45 to-transparent py-5'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <BrandLogo variant={navIsLightText ? 'light' : 'dark'} />

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                    navIsLightText
                      ? isActive
                        ? 'bg-white/20 text-white backdrop-blur-sm'
                        : 'text-white/90 hover:text-white hover:bg-white/10'
                      : isActive
                      ? 'bg-sage-100 text-forest font-semibold'
                      : 'text-charcoal-500 hover:text-forest hover:bg-cream-200/80'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5">
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard?tab=saved"
                  aria-label="Saved opportunities"
                  className={`relative h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
                    navIsLightText
                      ? 'text-white hover:bg-white/15'
                      : 'text-charcoal-500 hover:text-forest hover:bg-sage-50'
                  }`}
                >
                  <Heart className="h-[18px] w-[18px]" />
                  {savedIds.length > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-4 min-w-[16px] px-1 rounded-full bg-peach text-forest-900 text-[10px] font-bold flex items-center justify-center">
                      {savedIds.length}
                    </span>
                  )}
                </Link>
                <Link
                  to="/dashboard?tab=notifications"
                  aria-label="Notifications"
                  className={`relative h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
                    navIsLightText
                      ? 'text-white hover:bg-white/15'
                      : 'text-charcoal-500 hover:text-forest hover:bg-sage-50'
                  }`}
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {unreadCount > 0 && (
                    <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-peach-500 ring-2 ring-white" />
                  )}
                </Link>
                <Link
                  to="/dashboard"
                  className={`inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full border transition-all ${
                    navIsLightText
                      ? 'bg-white/15 border-white/25 text-white hover:bg-white/25 backdrop-blur-md'
                      : 'bg-white border-cream-300 text-charcoal hover:border-forest/30 shadow-sm'
                  }`}
                >
                  <Avatar src={user.avatar} name={user.name} size="sm" className="ring-1 ring-sage-200" />
                  <span className="text-sm font-medium max-w-[110px] truncate">
                    {(user.name || 'Volunteer').split(' ')[0]}
                  </span>
                </Link>
              </>
            ) : (
              <>
                <Button
                  to="/login"
                  variant={navIsLightText ? 'outline-light' : 'ghost'}
                  size="sm"
                >
                  Log in
                </Button>
                <Button
                  to="/register"
                  variant={navIsLightText ? 'peach' : 'primary'}
                  size="sm"
                >
                  Join Free
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className={`lg:hidden h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
              navIsLightText
                ? 'text-white bg-white/15 backdrop-blur-sm'
                : 'text-forest bg-sage-50 hover:bg-sage-100'
            }`}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="lg:hidden mt-3 border-t border-cream-300 bg-cream-50/98 backdrop-blur-xl px-4 py-5 animate-fade-in">
            <nav className="flex flex-col gap-1" aria-label="Mobile">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `px-4 py-3 rounded-2xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-forest text-white'
                        : 'text-charcoal-600 hover:bg-sage-100'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>

            <div className="mt-4 pt-4 border-t border-cream-300 flex flex-col gap-2.5">
              {isAuthenticated ? (
                <>
                  <Link
                    to="/dashboard"
                    className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white border border-cream-300"
                  >
                    <span className="flex items-center gap-3">
                      <Avatar src={user.avatar} name={user.name} size="md" />
                      <span>
                        <span className="block text-sm font-semibold text-charcoal">
                          {user.name}
                        </span>
                        <span className="block text-xs text-charcoal-400">
                          {user.hoursLogged} hrs logged
                        </span>
                      </span>
                    </span>
                    <LayoutDashboard className="h-4 w-4 text-forest" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium text-charcoal-500 hover:bg-cream-200"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <Button to="/login" variant="secondary" className="w-full">
                    Log in
                  </Button>
                  <Button to="/register" variant="primary" className="w-full">
                    Join Free
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-forest-900 text-cream-100 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">
            <div className="lg:col-span-4 space-y-5">
              <BrandLogo variant="light" size="lg" />
              <p className="text-sm text-sage-200/90 leading-relaxed max-w-sm">
                Connecting compassionate neighbors with trusted local nonprofits. Discover
                meaningful shifts, request community help, and celebrate real impact together.
              </p>
              <div className="flex items-center gap-2.5">
                {[
                  { Icon: Instagram, label: 'Instagram' },
                  { Icon: Twitter, label: 'Twitter' },
                  { Icon: Linkedin, label: 'LinkedIn' },
                  { Icon: Youtube, label: 'YouTube' },
                ].map(({ Icon, label }) => (
                  <a
                    key={label}
                    href="#footer-social"
                    onClick={(e) => {
                      e.preventDefault();
                      addToast(`Opening HelpHands on ${label} (demo link).`, { type: 'info' });
                    }}
                    aria-label={label}
                    className="h-9 w-9 rounded-full bg-white/10 hover:bg-peach hover:text-forest-900 flex items-center justify-center transition-colors"
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2">
              <h4 className="font-display text-sm font-bold text-white uppercase tracking-wider mb-4">
                Platform
              </h4>
              <ul className="space-y-2.5 text-sm text-sage-200/85">
                <li>
                  <Link to="/opportunities" className="hover:text-peach transition-colors">
                    Explore Shifts
                  </Link>
                </li>
                <li>
                  <Link to="/help-request" className="hover:text-peach transition-colors">
                    Request Help
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard" className="hover:text-peach transition-colors">
                    Volunteer Hub
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-peach transition-colors">
                    Become a Volunteer
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-2">
              <h4 className="font-display text-sm font-bold text-white uppercase tracking-wider mb-4">
                Organization
              </h4>
              <ul className="space-y-2.5 text-sm text-sage-200/85">
                <li>
                  <Link to="/about" className="hover:text-peach transition-colors">
                    Our Story
                  </Link>
                </li>
                <li>
                  <Link to="/about#team" className="hover:text-peach transition-colors">
                    Leadership Team
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-peach transition-colors">
                    Partner With Us
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-peach transition-colors">
                    Contact Support
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-peach">
                <Sparkles className="h-3.5 w-3.5" />
                Weekly Good News Digest
              </div>
              <p className="text-sm text-sage-200/85">
                One inspiring story and 3 curated weekend opportunities delivered every Thursday.
              </p>
              <form onSubmit={handleNewsletter} className="flex items-center gap-2">
                <input
                  type="email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="you@community.org"
                  className="flex-1 min-w-0 rounded-full bg-white/10 border border-white/15 px-4 py-2.5 text-sm text-white placeholder:text-sage-200/60 focus:outline-none focus:border-peach"
                />
                <Button type="submit" variant="peach" size="md">
                  Subscribe
                </Button>
              </form>
              <div className="flex flex-wrap gap-x-5 gap-y-2 pt-2 text-xs text-sage-200/75">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-peach" /> hello@helphands.org
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-peach" /> (512) 555-0148
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-peach" /> Austin, TX
                </span>
              </div>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-sage-200/65">
            <div className="flex flex-wrap items-center gap-3">
              <p>© {new Date().getFullYear()} HelpHands Community Volunteering Platform. All rights reserved.</p>
              {dbStatus && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                    dbStatus === 'offline'
                      ? 'bg-white/5 border-white/15 text-sage-200/70'
                      : 'bg-forest-700/80 border-sage-400/30 text-sage-100'
                  }`}
                >
                  <Database className="h-3 w-3 text-peach" />
                  {dbStatus === 'offline' ? 'API Offline' : `${dbStatus} Connected`}
                </span>
              )}
            </div>
            <div className="flex items-center gap-5">
              <Link to="/about" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <Link to="/about" className="hover:text-white transition-colors">
                Volunteer Safety
              </Link>
              <Link to="/contact" className="hover:text-white transition-colors">
                Accessibility
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
