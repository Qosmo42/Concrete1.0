import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { 
  Search, SlidersHorizontal, Plus, BookOpen, Clock, Heart, Pin,
  Folder, CheckCircle2, Upload, X, MoreVertical
} from 'lucide-react';
import { Book, UserProfile } from '../types';
import ContextMenu from './ContextMenu';
import { useAudioPlayerActions } from '../contexts/AudioPlayerContext';
import { parseBookFile } from '../utils/bookParser';
import { fetchBookSynopsis } from '../utils/bookSynopsis';
import { YUBOOKS_BRAND_ICON } from '../assets/logo';

interface LibraryProps {
  books: Book[];
  onOpenBook: (book: Book) => void;
  onUpdateBooks: (updater: Book[] | ((prev: Book[]) => Book[])) => void;
  userProfile: UserProfile;
  onChangeProfile: () => void;
  onUpdateProfile: (name: string, avatar: string) => void;
  collections: string[];
  onCreateCollection: (name: string) => void;
  accentColor: string;
  onDeleteBook?: (bookId: string) => void;
  translatingBookId?: string | null;
  translationProgress?: { completed: number; total: number } | null;
}

type SortOption = 'title' | 'author' | 'importDate' | 'lastReadDate' | 'totalPages' | 'fileSizeNum';

const LIBRARY_VIRTUALIZE_THRESHOLD = 18;
const GRID_GAP_PX = 24; // Tailwind gap-6
const CARD_METADATA_EST_PX = 76;

const getResponsiveColumnCount = (width: number): number => {
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 640) return 3;
  return 2;
};

const LazyCoverImage = React.memo(function LazyCoverImage({
  src,
  alt,
  fallbackColor,
  fallbackEmoji,
}: {
  src: string;
  alt: string;
  fallbackColor: string;
  fallbackEmoji: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldLoad, setShouldLoad] = useState<boolean>(
    () => typeof IntersectionObserver === 'undefined'
  );
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (shouldLoad) return;
    const node = containerRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full">
      {(!shouldLoad || !loaded) && (
        <>
          <div className={`absolute inset-0 bg-gradient-to-br ${fallbackColor} opacity-80`} />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-4xl drop-shadow-md select-none opacity-60">
              {fallbackEmoji}
            </span>
          </div>
        </>
      )}
      {shouldLoad && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 w-full h-full object-cover z-0 transition-all duration-500 group-hover:scale-105 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  );
});

const BookCard = React.memo(function BookCard({
  book,
  accentColor,
  onOpenBook,
  onOpenContextMenu,
  isTranslating,
  translationLabel,
}: {
  book: Book;
  accentColor: string;
  onOpenBook: (book: Book) => void;
  onOpenContextMenu: (book: Book) => void;
  isTranslating?: boolean;
  translationLabel?: string;
}) {
  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenContextMenu(book);
      }}
      className="group flex flex-col cursor-pointer transition-all duration-300 relative"
    >
      {/* Book Cover Wrapper */}
      <div
        onClick={() => onOpenBook(book)}
        className="relative aspect-[3/4] w-full rounded-2xl bg-gradient-to-br shadow-md group-hover:shadow-xl group-hover:-translate-y-1.5 transition-all duration-300 overflow-hidden flex items-center justify-center flex-shrink-0"
      >
        {/* Gloss Highlight overlay simulating glass reflection */}
        <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/20 z-10 pointer-events-none" />

        {book.coverImage ? (
          <LazyCoverImage
            src={book.coverImage}
            alt={book.title}
            fallbackColor={book.coverColor}
            fallbackEmoji={book.coverEmoji}
          />
        ) : (
          <>
            {/* Backdrop Cover Gradient */}
            <div className={`absolute inset-0 bg-gradient-to-br ${book.coverColor} opacity-90`} />

            {/* Mini Apple-like glass reflection effect at top corner */}
            <div className="absolute top-0 left-0 right-0 h-[40%] bg-gradient-to-b from-white/20 to-transparent skew-y-6 -translate-y-6 origin-top-left" />

            {/* Icon/Emoji */}
            <span className="text-5xl md:text-6xl drop-shadow-lg relative z-10 select-none group-hover:scale-110 transition-transform duration-500">
              {book.coverEmoji}
            </span>
          </>
        )}

        {/* Pinned badge indicator */}
        {book.isPinned && (
          <div
            className="absolute top-2 left-2 w-6 h-6 rounded-full shadow-md z-10 flex items-center justify-center text-white backdrop-blur-md"
            style={{ backgroundColor: `${accentColor}dd` }}
            title="Fixado no topo"
          >
            <Pin className="w-3 h-3 fill-white" />
          </div>
        )}

        {/* Bookmark ribbon indicator (if bookmarked or favorite) */}
        {book.isFavorite && (
          <div className="absolute top-0 right-3 w-4 h-6 bg-red-500 rounded-b-md shadow-md z-10 flex items-center justify-center">
            <Heart className="w-2.5 h-2.5 text-white fill-white" />
          </div>
        )}

        {/* Reading Status indicator tag */}
        <div className="absolute bottom-2 left-2 z-10">
          <span className="text-[9px] font-mono tracking-wider font-semibold px-1.5 py-0.5 rounded bg-black/40 text-white backdrop-blur-md">
            {book.format}
          </span>
        </div>

        {/* Translating status banner on cover */}
        {isTranslating && (
          <div className="absolute inset-x-2 bottom-8 z-20 flex items-center justify-center">
            <span
              className="text-[9px] font-semibold px-2 py-0.5 rounded-full text-white shadow-md backdrop-blur-md truncate max-w-full"
              style={{ backgroundColor: `${accentColor}e6` }}
            >
              Tradução em andamento
            </span>
          </div>
        )}

        {/* Page progress badge */}
        {book.currentPage > 1 && (
          <div className="absolute bottom-2 right-2 z-10">
            <span className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white/20 text-white backdrop-blur-md">
              pág. {book.currentPage}
            </span>
          </div>
        )}

        {/* Quick-action three-dots options button on cover */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenContextMenu(book);
          }}
          className="absolute top-2 right-2 p-1.5 rounded-full bg-black/40 text-white hover:bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity z-20 focus:outline-none"
          title="Opções do livro"
        >
          <MoreVertical className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Metadata & Title */}
      <div className="mt-3 flex-1 min-w-0">
        <div className="flex items-start justify-between gap-1 w-full">
          <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onOpenBook(book)}>
            <h4 className="font-display font-medium text-xs text-gray-800 dark:text-gray-100 truncate group-hover:text-blue-400 transition-colors">
              {book.title}
            </h4>
            <p className="text-[10px] text-gray-400 truncate mt-0.5">
              {book.author}
            </p>
          </div>

          {/* Always-visible three-dots button for easy access */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenContextMenu(book);
            }}
            className="p-1 rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition flex-shrink-0 focus:outline-none"
            title="Opções do livro"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Indicator / Translating Label */}
        {isTranslating ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 w-full">
            <span className="text-[10px] font-semibold truncate" style={{ color: accentColor }}>
              Tradução em andamento
            </span>
            {translationLabel && (
              <span className="text-[9px] text-gray-500 dark:text-gray-400 font-mono flex-shrink-0">
                {translationLabel}
              </span>
            )}
          </div>
        ) : (
          <div className="mt-2.5 flex items-center gap-2 w-full">
            <div className="flex-1 bg-gray-200 dark:bg-white/10 h-1 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${book.progress}%`,
                  backgroundColor: accentColor
                }}
              />
            </div>
            <span className="text-[9px] text-gray-400 font-mono font-medium">
              {book.progress}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
});

const Library = React.memo(function Library({
  books,
  onOpenBook,
  onUpdateBooks,
  userProfile,
  onChangeProfile,
  onUpdateProfile,
  collections,
  onCreateCollection,
  accentColor,
  onDeleteBook,
  translatingBookId,
  translationProgress,
}: LibraryProps) {
  const audioActions = useAudioPlayerActions();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('lastReadDate');
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  
  // Filtering states
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'favorites' | 'notStarted' | 'inProgress' | 'completed' | string>('all');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [showNewCollectionModal, setShowNewCollectionModal] = useState(false);

  // Direct file import states
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatusMessage, setImportStatusMessage] = useState('');

  const handleTriggerFileImport = useCallback(() => {
    if (!isImporting) {
      fileInputRef.current?.click();
    }
  }, [isImporting]);

  const handleRealFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportStatusMessage(`Analisando metadados de "${file.name}"...`);

    try {
      const newBook = await parseBookFile(file, setImportStatusMessage);
      onUpdateBooks((prev) => [newBook, ...prev]);
      // Automatically fetch and lock a brief synopsis in the background
      void fetchBookSynopsis(newBook.title).then((syn) => {
        if (!syn) return;
        onUpdateBooks((prev) =>
          prev.map((b) =>
            b.id === newBook.id && b.title === newBook.title ? { ...b, synopsis: syn } : b
          )
        );
      });
      alert(`Parabéns! "${newBook.title}" foi importado com sucesso na sua biblioteca local com ${newBook.totalPages} páginas de leitura fluida.`);
    } catch (err: any) {
      console.error(err);
      alert(`Erro ao importar o eBook: ${err.message || 'Ocorreu um erro ao decodificar as fontes.'}`);
    } finally {
      setIsImporting(false);
      setImportStatusMessage('');
      if (e.target) e.target.value = '';
    }
  };
  
  // Book detail context states
  const [activeContextMenuBook, setActiveContextMenuBook] = useState<Book | null>(null);
  const [selectedInfoBook, setSelectedInfoBook] = useState<Book | null>(null);
  const [synopsisLoadingId, setSynopsisLoadingId] = useState<string | null>(null);
  const fetchedSynopsisKeysRef = useRef<Set<string>>(new Set());

  const liveContextMenuBook = useMemo(
    () =>
      activeContextMenuBook
        ? books.find((b) => b.id === activeContextMenuBook.id) || activeContextMenuBook
        : null,
    [activeContextMenuBook, books]
  );

  const liveInfoBook = useMemo(
    () =>
      selectedInfoBook
        ? books.find((b) => b.id === selectedInfoBook.id) || selectedInfoBook
        : null,
    [selectedInfoBook, books]
  );

  useEffect(() => {
    if (!liveInfoBook) return;
    if (liveInfoBook.synopsis && liveInfoBook.synopsis.trim().length > 0) return;
    const key = `${liveInfoBook.id}|${liveInfoBook.title.trim().toLowerCase()}`;
    if (fetchedSynopsisKeysRef.current.has(key)) return;
    fetchedSynopsisKeysRef.current.add(key);

    const bookId = liveInfoBook.id;
    const targetTitle = liveInfoBook.title;
    setSynopsisLoadingId(bookId);
    void fetchBookSynopsis(targetTitle)
      .then((syn) => {
        if (!syn) return;
        onUpdateBooks((prev) =>
          prev.map((b) =>
            b.id === bookId && b.title === targetTitle ? { ...b, synopsis: syn } : b
          )
        );
      })
      .finally(() => {
        setSynopsisLoadingId((curr) => (curr === bookId ? null : curr));
      });
  }, [liveInfoBook, onUpdateBooks]);

  const handleOpenContextMenu = useCallback((book: Book) => {
    setActiveContextMenuBook(book);
  }, []);

  // Virtualization refs & state
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const [gridMetrics, setGridMetrics] = useState<{ cols: number; rowHeight: number }>({
    cols: 2,
    rowHeight: 280,
  });
  const [visibleRowRange, setVisibleRowRange] = useState<{ startRow: number; endRow: number }>({
    startRow: 0,
    endRow: 6,
  });

  // 1. Sorting options handler (pinned books always come first)
  const sortedBooks = useMemo(() => {
    return [...books].sort((a, b) => {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'author') return a.author.localeCompare(b.author);
      if (sortBy === 'importDate') return b.importDate.localeCompare(a.importDate);
      if (sortBy === 'lastReadDate') return b.lastReadDate.localeCompare(a.lastReadDate);
      if (sortBy === 'totalPages') return b.totalPages - a.totalPages;
      if (sortBy === 'fileSizeNum') {
        const getBytes = (sizeStr: string) => {
          const val = parseFloat(sizeStr);
          if (sizeStr.includes('MB')) return val * 1024 * 1024;
          if (sizeStr.includes('KB')) return val * 1024;
          return val;
        };
        return getBytes(b.fileSize) - getBytes(a.fileSize);
      }
      return 0;
    });
  }, [books, sortBy]);

  // 3. Search and filter engine
  const filteredAndSortedBooks = useMemo(() => {
    return sortedBooks.filter((book) => {
      // Apply Search Query
      const matchesSearch = searchQuery.trim() === '' || 
        book.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.format.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.content.some(pageText => pageText.toLowerCase().includes(searchQuery.toLowerCase())) ||
        book.notes.some(note => note.text.toLowerCase().includes(searchQuery.toLowerCase()) || (note.comment && note.comment.toLowerCase().includes(searchQuery.toLowerCase())));

      if (!matchesSearch) return false;

      // Apply Filters
      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'favorites') return book.isFavorite;
      if (selectedFilter === 'notStarted') return book.status === 'Não Iniciado';
      if (selectedFilter === 'inProgress') return book.status === 'Em Andamento';
      if (selectedFilter === 'completed') return book.status === 'Concluído';
      
      // If it's a custom collection
      return book.collection === selectedFilter;
    });
  }, [sortedBooks, searchQuery, selectedFilter]);

  const totalGridItems = filteredAndSortedBooks.length + 1; // +1 for persistent import card
  const shouldVirtualizeGrid = totalGridItems > LIBRARY_VIRTUALIZE_THRESHOLD;

  const updateGridMetricsAndRange = useCallback(() => {
    const scroller = scrollContainerRef.current;
    const gridEl = gridContainerRef.current;
    if (!scroller || !gridEl) return;

    const width = gridEl.clientWidth;
    if (width <= 0) return;

    const cols = getResponsiveColumnCount(window.innerWidth);
    const cardWidth = Math.max(80, (width - GRID_GAP_PX * (cols - 1)) / cols);
    const estimatedRowHeight = Math.ceil((cardWidth * 4) / 3 + CARD_METADATA_EST_PX + GRID_GAP_PX);

    setGridMetrics((prev) =>
      prev.cols === cols && prev.rowHeight === estimatedRowHeight
        ? prev
        : { cols, rowHeight: estimatedRowHeight }
    );

    if (!shouldVirtualizeGrid) return;

    const totalRows = Math.ceil(totalGridItems / cols);
    const gridTop = gridEl.offsetTop;
    const scrollTop = scroller.scrollTop;
    const viewportHeight = scroller.clientHeight;
    const overscanRows = 2;

    const startRow = Math.max(0, Math.floor((scrollTop - gridTop) / estimatedRowHeight) - overscanRows);
    const endRow = Math.min(
      totalRows,
      Math.ceil((scrollTop - gridTop + viewportHeight) / estimatedRowHeight) + overscanRows
    );

    setVisibleRowRange((prev) =>
      prev.startRow === startRow && prev.endRow === endRow ? prev : { startRow, endRow }
    );
  }, [shouldVirtualizeGrid, totalGridItems]);

  useEffect(() => {
    if (!shouldVirtualizeGrid) return;
    updateGridMetricsAndRange();

    const scroller = scrollContainerRef.current;
    const gridEl = gridContainerRef.current;
    if (!scroller || !gridEl) return;

    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateGridMetricsAndRange();
      });
    };

    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(gridEl);
    scroller.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [shouldVirtualizeGrid, updateGridMetricsAndRange]);

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = Math.min(img.width, img.height);
        canvas.width = 250;
        canvas.height = 250;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const offsetX = (img.width - size) / 2;
          const offsetY = (img.height - size) / 2;
          ctx.drawImage(img, offsetX, offsetY, size, size, 0, 0, 250, 250);
          const croppedBase64 = canvas.toDataURL('image/jpeg', 0.85);
          onUpdateProfile(userProfile.name, croppedBase64);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // 5. Context Menu Handlers
  const handleRename = (bookId: string, newTitle: string, newAuthor: string) => {
    const existingBook = books.find((b) => b.id === bookId);
    const titleChanged =
      existingBook && existingBook.title.trim().toLowerCase() !== newTitle.trim().toLowerCase();

    onUpdateBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? {
              ...b,
              title: newTitle,
              author: newAuthor,
              ...(titleChanged ? { synopsis: undefined } : {}),
            }
          : b
      )
    );
    audioActions.syncBookMeta(bookId, newTitle, newAuthor);

    if (titleChanged) {
      const nextKey = `${bookId}|${newTitle.trim().toLowerCase()}`;
      fetchedSynopsisKeysRef.current.add(nextKey);
      setSynopsisLoadingId(bookId);
      void fetchBookSynopsis(newTitle)
        .then((syn) => {
          onUpdateBooks((prev) =>
            prev.map((b) =>
              b.id === bookId && b.title === newTitle ? { ...b, synopsis: syn || undefined } : b
            )
          );
        })
        .finally(() => {
          setSynopsisLoadingId((curr) => (curr === bookId ? null : curr));
        });
    }
  };

  const handleChangeCover = (bookId: string, emoji: string, color: string) => {
    onUpdateBooks((prev) => prev.map((b) => b.id === bookId ? { ...b, coverEmoji: emoji, coverColor: color } : b));
  };

  const handleMoveToCollection = (bookId: string, collectionName: string) => {
    onUpdateBooks((prev) => prev.map((b) => b.id === bookId ? { ...b, collection: collectionName } : b));
  };

  const handleToggleFavorite = (bookId: string) => {
    onUpdateBooks((prev) => prev.map((b) => b.id === bookId ? { ...b, isFavorite: !b.isFavorite } : b));
  };

  const handleTogglePin = (bookId: string) => {
    onUpdateBooks((prev) => prev.map((b) => b.id === bookId ? { ...b, isPinned: !b.isPinned } : b));
  };

  const handleDelete = (bookId: string) => {
    setActiveContextMenuBook(null);
    if (onDeleteBook) {
      onDeleteBook(bookId);
    } else {
      onUpdateBooks((prev) => prev.filter((b) => b.id !== bookId));
      audioActions.syncBookDeleted(bookId);
    }
  };

  const totalRows = Math.ceil(totalGridItems / gridMetrics.cols);
  const sliceStartIndex = shouldVirtualizeGrid ? visibleRowRange.startRow * gridMetrics.cols : 0;
  const sliceEndIndex = shouldVirtualizeGrid ? Math.min(totalGridItems, visibleRowRange.endRow * gridMetrics.cols) : totalGridItems;
  const visibleBooks = filteredAndSortedBooks.slice(
    sliceStartIndex,
    Math.min(filteredAndSortedBooks.length, sliceEndIndex)
  );
  const showImportCardInSlice = sliceEndIndex > filteredAndSortedBooks.length;

  return (
    <div
      ref={scrollContainerRef}
      className="w-full flex-1 overflow-y-auto no-scrollbar pb-[calc(var(--nav-height,60px)+var(--miniplayer-offset,0px)+28px+env(safe-area-inset-bottom))] pt-3 px-4 md:px-8 max-w-7xl mx-auto"
    >
      {/* 1. Header Brand Logo & Title */}
      <div className="flex justify-between items-center mb-6 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center flex-shrink-0">
            <img
              src={YUBOOKS_BRAND_ICON}
              alt="YuBooks"
              loading="eager"
              decoding="sync"
              className="w-9 h-9 object-contain select-none pointer-events-none drop-shadow-sm"
            />
          </div>
          <h1 className="font-display font-bold text-xl text-gray-900 dark:text-white tracking-tight leading-none whitespace-nowrap">
            YuBooks
          </h1>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-1.5">
          {/* Search Toggle Button */}
          <button
            id="search-toggle-button"
            onClick={() => {
              setShowSearch(!showSearch);
              if (showSearch) setSearchQuery('');
            }}
            className="p-2.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 transition-all duration-300 relative"
            style={{
              background: showSearch ? 'rgba(128, 128, 128, 0.14)' : 'transparent',
            }}
            title="Pesquisar livros"
          >
            <Search className="w-5 h-5 stroke-[1.5]" />
          </button>

          {/* Sort Dropdown Selector */}
          <div className="relative">
            <button
              id="sort-menu-button"
              onClick={() => setShowSortDropdown(!showSortDropdown)}
              className="p-2.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 border border-transparent transition-all duration-300"
              style={{
                background: showSortDropdown ? 'rgba(128, 128, 128, 0.14)' : 'transparent',
              }}
              title="Ordenar biblioteca"
            >
              <SlidersHorizontal className="w-5 h-5 stroke-[1.5]" />
            </button>
            
            {showSortDropdown && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowSortDropdown(false)} />
                <div className="absolute right-0 mt-2 w-56 rounded-2xl liquid-glass border border-white/25 z-20 shadow-2xl overflow-hidden p-2 animate-scale-up">
                  <p className="text-[10px] text-gray-400 uppercase tracking-wider font-mono px-3 py-1.5 border-b border-white/5">Ordenar por</p>
                  <div className="flex flex-col gap-0.5 mt-1">
                    {[
                      { value: 'title', label: 'Nome do Livro' },
                      { value: 'author', label: 'Autor' },
                      { value: 'importDate', label: 'Data de Importação' },
                      { value: 'lastReadDate', label: 'Última Leitura' },
                      { value: 'totalPages', label: 'Total de Páginas' },
                      { value: 'fileSizeNum', label: 'Tamanho do Arquivo' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => {
                          setSortBy(opt.value as SortOption);
                          setShowSortDropdown(false);
                        }}
                        className={`w-full text-left px-3 py-2.5 rounded-xl text-xs transition-all ${
                          sortBy === opt.value 
                            ? 'font-medium text-white' 
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                        style={{
                          backgroundColor: sortBy === opt.value ? accentColor : 'transparent'
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Instant Search Bar overlay */}
      {showSearch && (
        <div className="mb-6 animate-fade-in">
          <div className="liquid-glass rounded-2xl p-2 flex items-center gap-3 border border-white/10">
            <Search className="w-5 h-5 text-gray-400 ml-2 flex-shrink-0" />
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar por título, autor, conteúdo do PDF, anotações..."
              className="w-full bg-transparent border-none text-base text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-0"
              autoFocus
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="p-1.5 hover:bg-white/10 rounded-full text-gray-400 text-xs transition"
              >
                Limpar
              </button>
            )}
          </div>
          {searchQuery && (
            <p className="text-xs text-gray-500 font-mono mt-1.5 ml-2">
              Encontrados {filteredAndSortedBooks.length} livro(s) com "{searchQuery}"
            </p>
          )}
        </div>
      )}

      {/* 3. Horizontal Categories Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar mb-8 pb-1 scroll-smooth">
        {[
          { id: 'all', label: 'Biblioteca', icon: BookOpen },
          { id: 'favorites', label: 'Favoritos', icon: Heart },
          { id: 'inProgress', label: 'Lendo', icon: Clock },
          { id: 'completed', label: 'Concluídos', icon: CheckCircle2 },
          ...collections.map(col => ({ id: col, label: col, icon: Folder }))
        ].map((tab) => {
          const Icon = tab.icon;
          const isSelected = selectedFilter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSelectedFilter(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-300 border focus:outline-none ${
                isSelected
                  ? 'text-white border-transparent'
                  : 'bg-black/[0.04] dark:bg-white/5 text-gray-700 dark:text-gray-200 border-black/[0.08] dark:border-white/[0.08]'
              }`}
              style={{
                backgroundColor: isSelected ? accentColor : undefined,
                boxShadow: isSelected ? `0 4px 12px ${accentColor}30` : 'none'
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        
        {/* Create new collection button */}
        <button
          onClick={() => setShowNewCollectionModal(true)}
          className="flex items-center justify-center p-2.5 rounded-full border border-dashed border-gray-400 dark:border-gray-500 hover:border-gray-800 dark:hover:border-white hover:bg-black/5 dark:hover:bg-white/5 transition focus:outline-none"
          title="Nova Coleção"
        >
          <Plus className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
        </button>
      </div>

      {/* 4. Shelf / Books Grid Layout */}
      {filteredAndSortedBooks.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6 mb-8">
          {/* Single book-shaped "+" import card */}
          <div 
            onClick={handleTriggerFileImport}
            className="group flex flex-col cursor-pointer transition-all duration-300 relative"
          >
            <div className="relative aspect-[3/4] w-full rounded-2xl border border-dashed border-gray-400 dark:border-white/25 hover:border-gray-700 dark:hover:border-white bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col items-center justify-center p-4">
              <div 
                className="p-4 rounded-full liquid-glass group-hover:scale-110 transition-transform duration-300"
              >
                <Plus className="w-6 h-6 text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white" />
              </div>
              <span className="text-xs font-medium text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white mt-4 font-display">
                Importar Livro
              </span>
              <span className="text-[9px] text-gray-500 mt-1">
                PDF, EPUB, MOBI, TXT...
              </span>
            </div>
          </div>
        </div>
      ) : shouldVirtualizeGrid ? (
        <div
          ref={gridContainerRef}
          className="relative w-full mb-8"
          style={{ height: `${totalRows * gridMetrics.rowHeight}px` }}
        >
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6 absolute left-0 right-0"
            style={{ top: `${visibleRowRange.startRow * gridMetrics.rowHeight}px` }}
          >
            {visibleBooks.map((book) => {
              const isCardTranslating =
                Boolean(translatingBookId && book.id === translatingBookId) || Boolean(book.isTranslating);
              const trLabel =
                translatingBookId && book.id === translatingBookId && translationProgress
                  ? `${translationProgress.completed}/${translationProgress.total}`
                  : book.translatedPagesCount
                    ? `${book.translatedPagesCount}/${book.totalPages}`
                    : undefined;
              return (
                <BookCard
                  key={book.id}
                  book={book}
                  accentColor={accentColor}
                  onOpenBook={onOpenBook}
                  onOpenContextMenu={handleOpenContextMenu}
                  isTranslating={isCardTranslating}
                  translationLabel={trLabel}
                />
              );
            })}

            {/* 5. Persistent "+" Button Card */}
            {showImportCardInSlice && (
              <div
                onClick={handleTriggerFileImport}
                className="group flex flex-col cursor-pointer transition-all duration-300 relative"
              >
                <div className="relative aspect-[3/4] w-full rounded-2xl border border-dashed border-gray-400 dark:border-white/25 hover:border-gray-700 dark:hover:border-white bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col items-center justify-center p-4">
                  <div className="p-4 rounded-full liquid-glass group-hover:scale-110 transition-transform duration-300">
                    <Plus className="w-6 h-6 text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white" />
                  </div>
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white mt-4 font-display">
                    Importar Livro
                  </span>
                  <span className="text-[9px] text-gray-500 mt-1">
                    PDF, EPUB, MOBI, TXT...
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div ref={gridContainerRef} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6 mb-8">
          {filteredAndSortedBooks.map((book) => {
            const isCardTranslating =
              Boolean(translatingBookId && book.id === translatingBookId) || Boolean(book.isTranslating);
            const trLabel =
              translatingBookId && book.id === translatingBookId && translationProgress
                ? `${translationProgress.completed}/${translationProgress.total}`
                : book.translatedPagesCount
                  ? `${book.translatedPagesCount}/${book.totalPages}`
                  : undefined;
            return (
              <BookCard
                key={book.id}
                book={book}
                accentColor={accentColor}
                onOpenBook={onOpenBook}
                onOpenContextMenu={handleOpenContextMenu}
                isTranslating={isCardTranslating}
                translationLabel={trLabel}
              />
            );
          })}

          {/* 5. Persistent "+" Button Card */}
          <div
            onClick={handleTriggerFileImport}
            className="group flex flex-col cursor-pointer transition-all duration-300 relative"
          >
            <div className="relative aspect-[3/4] w-full rounded-2xl border border-dashed border-gray-400 dark:border-white/25 hover:border-gray-700 dark:hover:border-white bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col items-center justify-center p-4">
              <div className="p-4 rounded-full liquid-glass group-hover:scale-110 transition-transform duration-300">
                <Plus className="w-6 h-6 text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white" />
              </div>
              <span className="text-xs font-medium text-gray-600 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white mt-4 font-display">
                Importar Livro
              </span>
              <span className="text-[9px] text-gray-500 mt-1">
                PDF, EPUB, MOBI, TXT...
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 6. Context Menu Integration */}
      {liveContextMenuBook && (
        <ContextMenu
          book={liveContextMenuBook}
          onClose={() => setActiveContextMenuBook(null)}
          onOpen={() => onOpenBook(liveContextMenuBook)}
          onContinue={() => onOpenBook(liveContextMenuBook)}
          onTTS={() => {
            audioActions.playBook(liveContextMenuBook, liveContextMenuBook.currentPage);
            onOpenBook(liveContextMenuBook);
          }}
          onRename={(newTitle, newAuthor) => handleRename(liveContextMenuBook.id, newTitle, newAuthor)}
          onChangeCover={(emoji, color) => handleChangeCover(liveContextMenuBook.id, emoji, color)}
          onViewInfo={() => setSelectedInfoBook(liveContextMenuBook)}
          onShare={() => {
            alert(`Ficha Técnica:\n\nTítulo: ${liveContextMenuBook.title}\nAutor: ${liveContextMenuBook.author}\nTamanho: ${liveContextMenuBook.fileSize}\nProgresso: ${liveContextMenuBook.progress}% lido`);
          }}
          onExport={() => {
            // Mock file export download
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(liveContextMenuBook, null, 2));
            const downloadAnchor = document.createElement('a');
            downloadAnchor.setAttribute("href",     dataStr);
            downloadAnchor.setAttribute("download", `${liveContextMenuBook.title}.json`);
            document.body.appendChild(downloadAnchor);
            downloadAnchor.click();
            downloadAnchor.remove();
          }}
          onMoveToCollection={(col) => handleMoveToCollection(liveContextMenuBook.id, col)}
          onToggleFavorite={() => handleToggleFavorite(liveContextMenuBook.id)}
          onTogglePin={() => handleTogglePin(liveContextMenuBook.id)}
          onDelete={() => handleDelete(liveContextMenuBook.id)}
          collections={['Geral', ...collections]}
          accentColor={accentColor}
        />
      )}

      {/* 7. New Collection Modal */}
      {showNewCollectionModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md">
          <div className="liquid-glass rounded-3xl p-6 w-full max-w-sm border border-white/20 animate-scale-up">
            <h3 className="font-display font-semibold text-lg text-gray-900 dark:text-white mb-1">Nova Coleção</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">Crie uma pasta personalizada para organizar seus eBooks.</p>
            
            <input 
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="Ex: Fantasia, Estudos, Desenvolvimento"
              className="w-full px-4 py-2.5 rounded-xl bg-black/[0.04] dark:bg-white/5 border border-black/10 dark:border-white/10 text-gray-900 dark:text-white text-base focus:outline-none focus:border-blue-500 mb-4"
              autoFocus
            />

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => {
                  setNewCollectionName('');
                  setShowNewCollectionModal(false);
                }}
                className="px-4 py-2 rounded-xl text-xs bg-black/[0.06] dark:bg-white/5 text-gray-700 dark:text-gray-300 hover:bg-black/10 dark:hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (newCollectionName.trim()) {
                    onCreateCollection(newCollectionName.trim());
                    setSelectedFilter(newCollectionName.trim());
                    setNewCollectionName('');
                    setShowNewCollectionModal(false);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs text-white font-medium hover:brightness-110 transition"
                style={{ backgroundColor: accentColor }}
              >
                Criar Pasta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Book Info Metadata Modal */}
      {liveInfoBook && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md" onClick={() => setSelectedInfoBook(null)}>
          <div className="liquid-glass rounded-3xl p-6 w-full max-w-md border border-black/10 dark:border-white/20 animate-scale-up" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-4">
              <h3 className="font-display font-semibold text-lg text-gray-900 dark:text-white">Ficha de Metadados</h3>
              <button onClick={() => setSelectedInfoBook(null)} className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-4 mb-6">
              <div className={`w-20 h-28 rounded-xl bg-gradient-to-br ${liveInfoBook.coverColor} flex items-center justify-center text-4xl shadow-lg relative overflow-hidden flex-shrink-0`}>
                {liveInfoBook.coverImage ? (
                  <img
                    src={liveInfoBook.coverImage}
                    alt={liveInfoBook.title}
                    className="absolute inset-0 w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  liveInfoBook.coverEmoji
                )}
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-white/25 pointer-events-none" />
              </div>
              <div className="min-w-0 flex-1 h-28 flex flex-col overflow-hidden">
                <h4 className="font-display font-bold text-base text-gray-900 dark:text-white truncate">{liveInfoBook.title}</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">Autor: {liveInfoBook.author}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">ID: {liveInfoBook.id}</p>
                <div className="mt-1 flex-1 min-h-0 overflow-y-auto no-scrollbar">
                  {liveInfoBook.synopsis ? (
                    <p className="text-[10.5px] leading-snug text-gray-600 dark:text-gray-300">
                      {liveInfoBook.synopsis}
                    </p>
                  ) : synopsisLoadingId === liveInfoBook.id ? (
                    <div className="space-y-1 pt-0.5 animate-pulse">
                      <div className="h-2 w-full rounded bg-black/[0.08] dark:bg-white/10" />
                      <div className="h-2 w-4/5 rounded bg-black/[0.08] dark:bg-white/10" />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs border-t border-black/[0.06] dark:border-white/5 pt-4">
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Formato do Arquivo</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{liveInfoBook.format}</p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Tamanho do Arquivo</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{liveInfoBook.fileSize}</p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Total de Páginas</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{liveInfoBook.totalPages} páginas</p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Coleção Vinculada</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{liveInfoBook.collection}</p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Data de Importação</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{liveInfoBook.importDate}</p>
              </div>
              <div>
                <p className="text-gray-500 dark:text-gray-400 font-mono text-[10px] uppercase">Último Acesso</p>
                <p className="text-gray-900 dark:text-white font-medium mt-0.5">{new Date(liveInfoBook.lastReadDate).toLocaleDateString()}</p>
              </div>
            </div>
            
            <button
              onClick={() => setSelectedInfoBook(null)}
              className="w-full mt-6 py-2.5 rounded-xl text-xs font-semibold text-white text-center transition hover:brightness-110"
              style={{ backgroundColor: accentColor }}
            >
              Fechar Detalhes
            </button>
          </div>
        </div>
      )}

      {/* 9. Hidden Direct File Picker + Processing Overlay */}
      <input
        ref={fileInputRef}
        type="file"
        id="real-file-picker"
        accept=".pdf,.epub,.mobi,.azw3,.txt,.docx"
        className="hidden"
        onChange={handleRealFileImport}
      />

      {isImporting && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-lg flex flex-col items-center justify-center p-6 text-center select-none animate-fade-in">
          <div
            className="p-5 rounded-3xl text-white mb-5 animate-pulse flex items-center justify-center border border-white/10"
            style={{
              backgroundColor: `${accentColor}30`,
              boxShadow: `0 0 40px ${accentColor}20`,
            }}
          >
            <Upload className="w-10 h-10 text-white animate-bounce" />
          </div>
          <h4 className="font-display font-bold text-white text-lg tracking-tight">Processando eBook</h4>
          <p className="text-sm text-gray-300 mt-2 max-w-xs leading-relaxed">{importStatusMessage}</p>
          <div className="w-48 h-1 bg-white/10 rounded-full mt-6 overflow-hidden">
            <div
              className="h-full rounded-full animate-progress"
              style={{ backgroundColor: accentColor, width: '60%' }}
            />
          </div>
        </div>
      )}
    </div>
  );
});

export default Library;
