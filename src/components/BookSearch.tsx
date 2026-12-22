import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Search, ExternalLink, BookOpen, Loader2, RotateCcw, X } from 'lucide-react';
import { isCapacitorNative } from '../utils/ttsUtils';
import { fetchBookSummaryDirect, searchBooksDirect } from '../utils/nativeApiFallback';

interface BookSearchResult {
  id: string;
  title: string;
  author: string;
  format: string;
  source: string;
  url: string;
  coverUrl?: string;
  year?: number;
  language?: string;
  directAccess?: boolean;
}

interface BookSummary {
  summary: string | null;
  title?: string;
  subtitle?: string;
  source?: string;
}

interface BookSearchProps {
  accentColor: string;
}

const SEARCH_ROW_HEIGHT = 104;
const SEARCH_ROW_GAP = 12;
const SEARCH_VIRTUALIZE_THRESHOLD = 20;

const QUICK_SUGGESTIONS = [
  'Machado de Assis',
  'Dom Casmurro',
  'Dracula',
  'Júlio Verne',
  'Sherlock Holmes',
];

const SearchResultCard = React.memo(function SearchResultCard({
  item,
  accentColor,
}: {
  item: BookSearchResult;
  accentColor: string;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="w-full h-[104px] flex items-center justify-between p-3 rounded-2xl bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 border border-black/[0.07] dark:border-white/5 hover:border-black/15 dark:hover:border-white/15 text-left transition duration-300 group overflow-hidden"
    >
      <div className="flex items-center gap-3 pr-3 min-w-0 flex-1">
        <div
          className="w-12 h-16 rounded-xl bg-black/[0.04] dark:bg-white/5 border border-black/[0.08] dark:border-white/10 overflow-hidden flex items-center justify-center flex-shrink-0"
          style={{ color: accentColor }}
        >
          {item.coverUrl && !imgError ? (
            <img
              src={item.coverUrl}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <BookOpen className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <span className="font-semibold text-gray-900 dark:text-white transition truncate text-sm">
            {item.title}
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {item.author}
            {item.year ? ` • ${item.year}` : ''}
          </span>
          <div className="flex items-center gap-1.5 mt-1 flex-wrap overflow-hidden max-h-5">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/5 border border-black/[0.06] dark:border-white/5 text-gray-700 dark:text-gray-300 whitespace-nowrap">
              {item.format}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/15 text-blue-600 dark:text-blue-300 whitespace-nowrap">
              {item.source}
            </span>
            {item.language && (
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                {item.language}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex-shrink-0 flex items-center gap-2">
        <span className="hidden sm:inline text-xs text-gray-500 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white font-medium transition">
          {item.directAccess ? 'Baixar' : 'Abrir'}
        </span>
        <div className="p-2 rounded-xl bg-black/[0.05] dark:bg-white/5 group-hover:bg-black/10 dark:group-hover:bg-white/10 text-gray-500 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-white transition">
          <ExternalLink className="w-4 h-4" />
        </div>
      </div>
    </a>
  );
});

const BookSearch = React.memo(function BookSearch({ accentColor }: BookSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [summary, setSummary] = useState<BookSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [selectedSource, setSelectedSource] = useState<string>('Todos');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeAbortRef = useRef<AbortController | null>(null);
  const summaryAbortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [visibleRange, setVisibleRange] = useState<{ start: number; end: number }>({ start: 0, end: 25 });

  const availableSources = useMemo(() => {
    const counts = new Map<string, number>();
    results.forEach((r) => counts.set(r.source, (counts.get(r.source) || 0) + 1));
    return ['Todos', ...Array.from(counts.keys())];
  }, [results]);

  const filteredResults = useMemo(() => {
    if (selectedSource === 'Todos') return results;
    return results.filter((r) => r.source === selectedSource);
  }, [results, selectedSource]);

  const updateVisibleRange = useCallback(() => {
    const scroller = scrollContainerRef.current;
    const listEl = listContainerRef.current;
    if (!scroller || !listEl || filteredResults.length <= SEARCH_VIRTUALIZE_THRESHOLD) return;

    const listTop = listEl.offsetTop;
    const scrollTop = scroller.scrollTop;
    const viewportHeight = scroller.clientHeight;
    const stride = SEARCH_ROW_HEIGHT + SEARCH_ROW_GAP;
    const overscan = 4;

    const start = Math.max(0, Math.floor((scrollTop - listTop) / stride) - overscan);
    const end = Math.min(filteredResults.length, Math.ceil((scrollTop - listTop + viewportHeight) / stride) + overscan);

    setVisibleRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, [filteredResults.length]);

  useEffect(() => {
    updateVisibleRange();
    const scroller = scrollContainerRef.current;
    if (!scroller || filteredResults.length <= SEARCH_VIRTUALIZE_THRESHOLD) return;

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateVisibleRange();
      });
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [filteredResults.length, updateVisibleRange]);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      summaryAbortRef.current?.abort();
    };
  }, []);

  const executeSearch = useCallback(async (searchTerm: string) => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) return;

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    summaryAbortRef.current?.abort();
    const summaryController = new AbortController();
    summaryAbortRef.current = summaryController;
    setSummary(null);
    setSummaryLoading(true);
    if (isCapacitorNative()) {
      fetchBookSummaryDirect(trimmed)
        .then((data: BookSummary | null) => {
          if (summaryController === summaryAbortRef.current && data?.summary) {
            setSummary(data);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (summaryController === summaryAbortRef.current) {
            setSummaryLoading(false);
          }
        });
    } else {
      fetch(`/api/books/summary?q=${encodeURIComponent(trimmed)}`, {
        signal: summaryController.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: BookSummary | null) => {
          if (summaryController === summaryAbortRef.current && data?.summary) {
            setSummary(data);
          }
        })
        .catch(() => {
          // Ignore abort or transient summary errors
        })
        .finally(() => {
          if (summaryController === summaryAbortRef.current) {
            setSummaryLoading(false);
          }
        });
    }

    setLoading(true);
    setError(null);
    setSearched(true);
    setSelectedSource('Todos');

    try {
      if (isCapacitorNative()) {
        const directResults = await searchBooksDirect(trimmed);
        if (controller === activeAbortRef.current) {
          setResults(directResults);
        }
      } else {
        const res = await fetch(`/api/books/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        setResults(Array.isArray(data?.results) ? data.results : []);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' && controller !== activeAbortRef.current) {
        return;
      }
      if (err?.name === 'AbortError') {
        setError('A busca demorou mais que o esperado. Tente novamente.');
      } else {
        setError('Ocorreu um erro ao realizar a busca. Por favor, tente novamente.');
      }
    } finally {
      clearTimeout(timeoutId);
      if (controller === activeAbortRef.current) {
        setLoading(false);
      }
    }
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(query);
  };

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto no-scrollbar px-4 md:px-8 pt-[calc(1.25rem+env(safe-area-inset-top))] max-w-4xl mx-auto w-full select-text pb-[calc(var(--nav-height,60px)+var(--miniplayer-offset,0px)+28px+env(safe-area-inset-bottom))]"
    >
      {/* Intro Banner */}
      <div className="mb-5 text-center max-w-xl mx-auto">
        <h2 className="font-display font-bold text-2xl text-gray-900 dark:text-white tracking-tight">
          Buscar Obras
        </h2>
      </div>

      {/* Search Input Container */}
      <form onSubmit={handleSearch} className="mb-4 max-w-2xl mx-auto">
        <div className="relative flex items-center bg-black/[0.04] dark:bg-white/5 border border-black/10 dark:border-white/10 rounded-full pl-4 pr-1.5 py-1 focus-within:border-black/25 dark:focus-within:border-white/25 transition duration-300">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Digite o título, autor ou palavra-chave..."
            className="flex-1 min-w-0 bg-transparent border-none text-base text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-0 pr-2 py-2.5"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Limpar busca"
              className="w-7 h-7 mr-1.5 rounded-full text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/10 transition flex items-center justify-center flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            aria-label="Buscar"
            className="w-10 h-10 rounded-full font-medium text-white bg-blue-500 hover:bg-blue-600 transition flex items-center justify-center flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>
        </div>
      </form>

      {/* Quick Suggestions */}
      {!searched && (
        <div className="flex flex-wrap justify-center gap-2 mb-6 max-w-2xl mx-auto">
          {QUICK_SUGGESTIONS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                executeSearch(term);
              }}
              className="px-3 py-1.5 rounded-full text-xs bg-black/[0.04] dark:bg-white/5 hover:bg-black/[0.08] dark:hover:bg-white/10 border border-black/[0.08] dark:border-white/10 text-gray-700 dark:text-gray-300 transition"
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {/* Results Workspace */}
      <div className="max-w-2xl mx-auto">
        {searched && (summaryLoading || summary?.summary) && (
          <div className="mb-4 liquid-glass rounded-2xl p-4 border border-black/[0.08] dark:border-white/10 text-left">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 flex-shrink-0" style={{ color: accentColor }} />
                <span className="font-display font-semibold text-xs text-gray-900 dark:text-white truncate">
                  {summary?.title ? `Sinopse • ${summary.title}` : 'Sinopse'}
                </span>
              </div>
              {summary?.subtitle && (
                <span className="text-[10px] text-gray-500 dark:text-gray-400 truncate max-w-[140px]">
                  {summary.subtitle}
                </span>
              )}
            </div>
            {summaryLoading && !summary?.summary ? (
              <div className="space-y-1.5 py-1 animate-pulse">
                <div className="h-2.5 w-full rounded bg-black/[0.06] dark:bg-white/10" />
                <div className="h-2.5 w-11/12 rounded bg-black/[0.06] dark:bg-white/10" />
                <div className="h-2.5 w-2/3 rounded bg-black/[0.06] dark:bg-white/10" />
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-200">
                {summary?.summary}
              </p>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: accentColor }} />
            <span className="text-sm text-gray-400 font-medium">Buscando em Open Library, Archive e Gutenberg...</span>
          </div>
        ) : error ? (
          <div className="text-center py-10 bg-red-500/10 border border-red-500/20 rounded-2xl p-6 flex flex-col items-center gap-3">
            <span className="text-sm text-red-600 dark:text-red-300">{error}</span>
            <button
              type="button"
              onClick={() => executeSearch(query)}
              className="px-4 py-2 rounded-xl bg-black/[0.06] dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-xs text-gray-900 dark:text-white flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Tentar novamente
            </button>
          </div>
        ) : results.length > 0 ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
              <h3 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider font-mono">
                Resultados ({filteredResults.length})
              </h3>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {availableSources.map((src) => {
                  const active = selectedSource === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSelectedSource(src)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-medium whitespace-nowrap border transition ${
                        active
                          ? 'text-white border-transparent'
                          : 'bg-black/[0.04] dark:bg-white/5 text-gray-600 dark:text-gray-400 border-black/[0.08] dark:border-white/10 hover:text-gray-900 dark:hover:text-white'
                      }`}
                      style={active ? { backgroundColor: accentColor } : undefined}
                    >
                      {src}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredResults.length > SEARCH_VIRTUALIZE_THRESHOLD ? (
              <div
                ref={listContainerRef}
                className="relative w-full"
                style={{ height: `${filteredResults.length * (SEARCH_ROW_HEIGHT + SEARCH_ROW_GAP) - SEARCH_ROW_GAP}px` }}
              >
                <div
                  className="flex flex-col gap-3 absolute left-0 right-0"
                  style={{ top: `${visibleRange.start * (SEARCH_ROW_HEIGHT + SEARCH_ROW_GAP)}px` }}
                >
                  {filteredResults.slice(visibleRange.start, visibleRange.end).map((item) => (
                    <SearchResultCard key={item.id} item={item} accentColor={accentColor} />
                  ))}
                </div>
              </div>
            ) : (
              filteredResults.map((item) => (
                <SearchResultCard key={item.id} item={item} accentColor={accentColor} />
              ))
            )}
          </div>
        ) : searched ? (
          <div className="text-center py-16 bg-black/[0.03] dark:bg-white/5 rounded-2xl border border-black/[0.06] dark:border-white/5 px-4">
            <p className="text-gray-700 dark:text-gray-300 text-sm font-medium">Nenhum livro encontrado para "{query}".</p>
            <p className="text-xs text-gray-500 mt-1">Tente buscar pelo título original, sobrenome do autor ou termos mais curtos.</p>
          </div>
        ) : (
          <div className="text-center py-20">
            <div className="w-16 h-16 bg-black/[0.04] dark:bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4 border border-black/[0.06] dark:border-white/5">
              <Search className="w-6 h-6 text-gray-500 dark:text-gray-400" />
            </div>
            <p className="text-gray-600 dark:text-gray-400 text-sm font-medium">Digite um termo acima para iniciar a busca</p>
            <p className="text-xs text-gray-500 mt-1">Ou toque em uma das sugestões rápidas acima</p>
          </div>
        )}
      </div>
    </div>
  );
});

export default BookSearch;
