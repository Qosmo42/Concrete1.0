import {
  BookOpen,
  CheckCircle2,
  GitCompareArrows,
  Search,
  Terminal,
} from 'lucide-react';
import type { Route } from '@/lib/router';

export interface BottomNavProps {
  route: Route;
}

interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: typeof BookOpen;
  isActive: (route: Route) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'learn',
    label: '学ぶ',
    href: '#/chapters',
    icon: BookOpen,
    isActive: (r) =>
      r.page === 'home' || r.page === 'chapters' || r.page === 'chapter',
  },
  {
    id: 'compare',
    label: '比較',
    href: '#/compare',
    icon: GitCompareArrows,
    isActive: (r) => r.page === 'compare',
  },
  {
    id: 'search',
    label: '調べる',
    href: '#/glossary',
    icon: Search,
    isActive: (r) => r.page === 'glossary' || r.page === 'sources',
  },
  {
    id: 'lab',
    label: '試す',
    href: '#/lab',
    icon: Terminal,
    isActive: (r) => r.page === 'lab',
  },
  {
    id: 'quiz',
    label: 'クイズ',
    href: '#/quiz',
    icon: CheckCircle2,
    isActive: (r) => r.page === 'quiz',
  },
];

export function BottomNav({ route }: BottomNavProps) {
  return (
    <nav
      aria-label="メインナビゲーション"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const active = item.isActive(route);
          const Icon = item.icon;
          return (
            <a
              key={item.id}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] no-underline transition-colors ${
                active
                  ? 'font-semibold text-primary'
                  : 'font-medium text-text-muted hover:text-text'
              }`}
            >
              <Icon
                className={`h-5 w-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
