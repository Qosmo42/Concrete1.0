import type { Dict } from './lib/i18n'
export interface NavItem { path: string; key: keyof Dict & `nav_${string}`; icon: string }
export const NAV: NavItem[] = [
  { path: '/', key: 'nav_dashboard', icon: '▦' },
  { path: '/time', key: 'nav_time', icon: '⏱' },
  { path: '/materials', key: 'nav_materials', icon: '▣' },
  { path: '/tools', key: 'nav_tools', icon: '🔧' },
  { path: '/tomorrow', key: 'nav_tomorrow', icon: '☑' },
  { path: '/ohm', key: 'nav_ohm', icon: 'Ω' },
  { path: '/notifications', key: 'nav_notif', icon: '🔔' },
  { path: '/history', key: 'nav_history', icon: '▤' },
  { path: '/settings', key: 'nav_settings', icon: '⚙' },
]
