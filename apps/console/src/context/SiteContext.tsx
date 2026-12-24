import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, SiteItem } from '../lib/api';

const STORAGE_KEY = 'omnidesk_active_site_id';

interface SiteContextValue {
  sites: SiteItem[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;
  selectedSiteId: string; // 'all' or site UUID
  selectedSite: SiteItem | null;
  setSelectedSiteId: (nextSiteId: string) => void;
  navigateWithSite: (path: string, siteId: string) => void;
  refreshSites: () => void;
}

const SiteContext = createContext<SiteContextValue | null>(null);

function readInitialSiteId(search: string): string {
  try {
    const params = new URLSearchParams(search);
    const fromUrl = params.get('siteId');
    if (fromUrl && fromUrl.trim()) return fromUrl.trim();
    const fromStorage = localStorage.getItem(STORAGE_KEY);
    if (fromStorage && fromStorage.trim()) return fromStorage.trim();
  } catch {
    // ignore storage errors
  }
  return 'all';
}

export function SiteProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isLoginPage = location.pathname.startsWith('/login');

  const [selectedSiteId, setSelectedSiteIdState] = useState<string>(() =>
    readInitialSiteId(location.search),
  );

  // Respect explicit URL ?siteId= changes (e.g., deep links or browser back/forward)
  useEffect(() => {
    if (isLoginPage) return;
    const params = new URLSearchParams(location.search);
    const urlSiteId = params.get('siteId');
    if (urlSiteId && urlSiteId !== selectedSiteId) {
      setSelectedSiteIdState(urlSiteId);
      try {
        localStorage.setItem(STORAGE_KEY, urlSiteId);
      } catch {
        // ignore
      }
    }
  }, [location.search, isLoginPage]);

  const { data, isLoading, isFetching, isSuccess, isError, error } = useQuery({
    queryKey: ['sites'],
    queryFn: () => apiFetch<{ items: SiteItem[] }>('/api/v1/sites'),
    enabled: !isLoginPage,
    staleTime: 10_000,
    retry: 1,
  });

  const sites = data?.items || [];

  const setSelectedSiteId = useCallback(
    (nextId: string) => {
      const normalized = nextId && nextId.trim() ? nextId.trim() : 'all';
      setSelectedSiteIdState(normalized);
      try {
        if (normalized === 'all') localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, normalized);
      } catch {
        // ignore
      }
      if (!isLoginPage) {
        const params = new URLSearchParams(location.search);
        if (normalized === 'all') params.delete('siteId');
        else params.set('siteId', normalized);
        const nextSearch = params.toString();
        navigate(
          { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '' },
          { replace: true },
        );
      }
    },
    [isLoginPage, location.pathname, location.search, navigate],
  );

  const navigateWithSite = useCallback(
    (targetPath: string, siteId: string) => {
      const normalized = siteId && siteId.trim() ? siteId.trim() : 'all';
      setSelectedSiteIdState(normalized);
      try {
        if (normalized === 'all') localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, normalized);
      } catch {
        // ignore
      }
      const [pathAndQuery, hashPart] = targetPath.split('#');
      const qIdx = pathAndQuery.indexOf('?');
      const pathname = qIdx >= 0 ? pathAndQuery.slice(0, qIdx) : pathAndQuery;
      const rawQuery = qIdx >= 0 ? pathAndQuery.slice(qIdx + 1) : '';
      const params = new URLSearchParams(rawQuery);
      if (normalized === 'all') params.delete('siteId');
      else params.set('siteId', normalized);
      const qs = params.toString();
      navigate(`${pathname}${qs ? `?${qs}` : ''}${hashPart ? `#${hashPart}` : ''}`);
    },
    [navigate],
  );

  // Auto-recovery if stored/URL siteId no longer exists (e.g., after demo cleanup or site deletion)
  useEffect(() => {
    if (!isSuccess || isLoading || isLoginPage) return;
    if (selectedSiteId !== 'all' && !sites.some((s) => s.id === selectedSiteId)) {
      setSelectedSiteId('all');
    }
  }, [isSuccess, isLoading, isLoginPage, selectedSiteId, sites, setSelectedSiteId]);

  const selectedSite = useMemo(
    () => (selectedSiteId === 'all' ? null : sites.find((s) => s.id === selectedSiteId) || null),
    [selectedSiteId, sites],
  );

  const refreshSites = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['sites'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
    qc.invalidateQueries({ queryKey: ['overview-counts'] });
    qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
  }, [qc]);

  const value = useMemo<SiteContextValue>(
    () => ({
      sites,
      isLoading,
      isFetching,
      isError,
      error: error instanceof Error ? error : null,
      selectedSiteId: selectedSite ? selectedSite.id : 'all',
      selectedSite,
      setSelectedSiteId,
      navigateWithSite,
      refreshSites,
    }),
    [sites, isLoading, isFetching, isError, error, selectedSite, setSelectedSiteId, navigateWithSite, refreshSites],
  );

  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSiteContext(): SiteContextValue {
  const ctx = useContext(SiteContext);
  if (!ctx) {
    throw new Error('useSiteContext must be used inside <SiteProvider>');
  }
  return ctx;
}
