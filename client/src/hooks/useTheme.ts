import { useEffect } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { useMediaQuery } from './useMediaQuery';

/**
 * 主题同步：将 Zustand 中的主题偏好（浅色/深色/跟随系统）解析为实际主题，
 * 并写入 <html data-theme>，由 CSS 变量完成零刷新换肤。
 */
export function useTheme() {
  const mode = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolved: 'light' | 'dark' = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolved);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0B0E14' : '#F5F6F8');
  }, [resolved]);

  return { mode, resolved, setTheme };
}

/** 仅读取当前实际主题（不写 DOM），供图表等组件使用 */
export function useResolvedTheme(): 'light' | 'dark' {
  const mode = useUIStore((s) => s.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  return mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
}
