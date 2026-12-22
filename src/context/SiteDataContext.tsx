import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TAGS,
  SAMPLE_POSTS,
} from '../data/seedData';
import {
  fetchCategories,
  fetchPublicPosts,
  fetchSiteSettings,
  fetchTags,
} from '../services/cms';
import type { Category, Post, SiteSettings, Tag } from '../types';

interface SiteDataContextValue {
  posts: Post[];
  categories: Category[];
  tags: Tag[];
  settings: SiteSettings;
  loading: boolean;
  usingSampleData: boolean;
  refreshPublicData: () => Promise<void>;
}

const SiteDataContext = createContext<SiteDataContextValue | null>(null);

export const SiteDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [posts, setPosts] = useState<Post[]>(SAMPLE_POSTS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [tags, setTags] = useState<Tag[]>(DEFAULT_TAGS);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [usingSampleData, setUsingSampleData] = useState(true);

  const refreshPublicData = useCallback(async () => {
    setLoading(true);
    try {
      const [dbPosts, dbCategories, dbTags, dbSettings] = await Promise.all([
        fetchPublicPosts(80),
        fetchCategories(),
        fetchTags(),
        fetchSiteSettings(),
      ]);

      if (dbPosts.length > 0) {
        setPosts(dbPosts);
        setUsingSampleData(false);
      } else {
        setPosts(SAMPLE_POSTS);
        setUsingSampleData(true);
      }

      if (dbCategories.length > 0) {
        setCategories(dbCategories);
      } else {
        setCategories(DEFAULT_CATEGORIES);
      }

      if (dbTags.length > 0) {
        setTags(dbTags);
      } else {
        setTags(DEFAULT_TAGS);
      }

      if (dbSettings) {
        setSettings(dbSettings);
      } else {
        setSettings(DEFAULT_SITE_SETTINGS);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicData();
  }, [refreshPublicData]);

  return (
    <SiteDataContext.Provider
      value={{
        posts,
        categories,
        tags,
        settings,
        loading,
        usingSampleData,
        refreshPublicData,
      }}
    >
      {children}
    </SiteDataContext.Provider>
  );
};

export function useSiteData(): SiteDataContextValue {
  const ctx = useContext(SiteDataContext);
  if (!ctx) {
    throw new Error('useSiteData must be used inside SiteDataProvider');
  }
  return ctx;
}
