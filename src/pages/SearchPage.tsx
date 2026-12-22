import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { PostCard } from '../components/PostCard';
import { PublicLayout } from '../components/PublicLayout';
import { SeoHead } from '../components/SeoHead';
import { Sidebar } from '../components/Sidebar';
import { useSiteData } from '../context/SiteDataContext';

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [inputVal, setInputVal] = useState(initialQuery);
  const { posts } = useSiteData();

  useEffect(() => {
    setInputVal(searchParams.get('q') || '');
  }, [searchParams]);

  const query = (searchParams.get('q') || '').trim().toLowerCase();

  const matches = useMemo(() => {
    if (!query) return posts;
    return posts.filter((post) => {
      const haystack = [
        post.title,
        post.excerpt,
        post.categoryName,
        post.tags.join(' '),
        post.promptBlocks.map((b) => `${b.label} ${b.prompt}`).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [posts, query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    if (trimmed) {
      setSearchParams({ q: trimmed });
    } else {
      setSearchParams({});
    }
  };

  return (
    <PublicLayout>
      <SeoHead
        title={query ? `Search: ${query}` : 'Search Articles'}
        description="Search AI video prompts, AI photo prompts, creator templates, and tech guides across Prem Editor."
      />

      <section className="border-b border-[#E4E5E9] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#111318]">
            Search Prem Editor
          </h1>
          <form onSubmit={handleSubmit} className="mt-5 flex flex-col sm:flex-row gap-2.5 max-w-2xl">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder="Search by keyword, prompt topic, or category..."
                aria-label="Search query"
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8] focus:bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>
          <p className="mt-3 text-xs text-[#6B7280] tabular-nums">
            {query
              ? `Found ${matches.length} ${matches.length === 1 ? 'result' : 'results'} for "${query}"`
              : `Showing all ${matches.length} published posts`}
          </p>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-8">
            {matches.length === 0 ? (
              <div className="bg-white border border-[#E4E5E9] rounded-lg p-12 text-center">
                <h2 className="font-display text-xl font-bold text-[#111318]">
                  No matching posts
                </h2>
                <p className="mt-2 text-sm text-[#555B66]">
                  Try broader terms like &ldquo;cinematic&rdquo;, &ldquo;portrait&rdquo;, &ldquo;templates&rdquo;, or &ldquo;smartphone&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="mt-5 px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {matches.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            )}
          </div>
          <div className="lg:col-span-4">
            <Sidebar />
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
