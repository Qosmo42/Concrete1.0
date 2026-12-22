import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ChevronLeft, ChevronRight, Moon, Play, Pause,
  Bookmark, Highlighter, List, Search,
  Timer, Check, MoreVertical, X, Copy, Underline, Languages, Loader2
} from 'lucide-react';
import { Book, Annotation, AppSettings, CharacterGlossaryEntry, TRANSLATION_LANGUAGES } from '../types';
import {
  splitTextIntoChunks,
  saveTtsPosition,
  LOCAL_MALE_VOICE_URI,
  LOCAL_FEMALE_VOICE_URI,
  DEFAULT_BACKGROUND_VOICE_URI,
  isLocalPresetVoiceUri,
  isCapacitorNative,
} from '../utils/ttsUtils';
import { translateTextDirect } from '../utils/nativeApiFallback';
import {
  useAudioPlayerActions,
  useAudioPlayerState,
} from '../contexts/AudioPlayerContext';

interface ReaderViewProps {
  book: Book;
  onClose: () => void;
  onUpdateBookProgress: (bookId: string, page: number, progress: number, notes?: Annotation[], bookmarks?: number[]) => void;
  onRenameBook?: (bookId: string, newTitle: string, newAuthor: string) => void;
  onDeleteBook?: (bookId: string) => void;
  accentColor: string;
  settings?: AppSettings;
  onStartTranslateBook?: (book: Book, langCode: string, langLabel: string) => void;
  isTranslatingThisBook?: boolean;
  translationProgressLabel?: string;
}

export default function ReaderView({
  book,
  onClose,
  onUpdateBookProgress,
  onRenameBook,
  onDeleteBook,
  accentColor,
  onStartTranslateBook,
  isTranslatingThisBook = false,
  translationProgressLabel,
}: ReaderViewProps) {
  const audioState = useAudioPlayerState();
  const audioActions = useAudioPlayerActions();

  const isThisBookActiveAudio = audioState.activeAudioBook?.id === book.id;
  const isPlaying = isThisBookActiveAudio && audioState.isPlaying;
  const isTtsConnecting = isThisBookActiveAudio && audioState.isTtsConnecting;
  const ttsErrorMessage = isThisBookActiveAudio ? audioState.ttsErrorMessage : null;
  const highlightedPhraseIndex = isThisBookActiveAudio ? audioState.highlightedPhraseIndex : null;
  const sleepTimeLeft = audioState.sleepTimeLeft;
  const selectedSleepDuration = audioState.selectedSleepDuration;
  const speechSpeed = audioState.speechSpeed;
  const speechPitch = audioState.speechPitch;
  const selectedVoiceUri = audioState.selectedVoiceUri;
  const voices = audioState.voices;
  const neuralVoices = audioState.neuralVoices;
  const resolvedMaleVoice = audioState.resolvedMaleVoice;
  const resolvedFemaleVoice = audioState.resolvedFemaleVoice;

  // Navigation & Screen HUD
  const [currentPage, setCurrentPage] = useState(() =>
    isThisBookActiveAudio ? audioState.currentPage : book.currentPage
  );
  const [showHUD, setShowHUD] = useState(true);
  const [textAlignment] = useState<'left' | 'center' | 'justify'>('justify');
  const [fontSize] = useState(16);
  const [lineHeight] = useState(1.6);
  const [marginSize] = useState<number>(16);

  // Annotation, Notes & Bookmarks
  const [annotations, setAnnotations] = useState<Annotation[]>(book.notes || []);
  const [bookmarks, setBookmarks] = useState<number[]>(book.bookmarks || []);
  const [selectedText, setSelectedText] = useState('');
  const [showAnnotationCreator, setShowAnnotationCreator] = useState(false);
  const [activeNoteComment, setActiveNoteComment] = useState('');
  const [activeHighlightColor, setActiveHighlightColor] = useState('yellow');
  const [activeAnnotationType, setActiveAnnotationType] = useState<'highlight' | 'underline' | 'strikethrough'>('highlight');

  // Search inside book
  const [showBookSearch, setShowBookSearch] = useState(false);
  const [bookSearchQuery, setBookSearchQuery] = useState('');
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);

  // Night Mode / Moon Options & Battery Saver Mode
  const [showMoonOptions, setShowMoonOptions] = useState(false);
  const [isBatterySaverActive, setIsBatterySaverActive] = useState(false);

  // Translation state (per-page cache + character glossary for gender consistency)
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);
  const [translateLang, setTranslateLang] = useState(TRANSLATION_LANGUAGES[0]);
  const [translatedPagesCache, setTranslatedPagesCache] = useState<Record<number, string>>({});
  const [glossaryCache, setGlossaryCache] = useState<CharacterGlossaryEntry[]>([]);
  const [showTranslatedPage, setShowTranslatedPage] = useState(false);
  const [isTranslatingPage, setIsTranslatingPage] = useState(false);
  const [translatePageError, setTranslatePageError] = useState<string | null>(null);

  useEffect(() => {
    setTranslatedPagesCache({});
    setGlossaryCache([]);
    setShowTranslatedPage(false);
    setTranslatePageError(null);
  }, [book.id, translateLang.code]);

  const handleTranslateCurrentPage = async () => {
    const existing = translatedPagesCache[currentPage];
    if (existing) {
      setShowTranslatedPage(true);
      setShowTranslateMenu(false);
      return;
    }
    const rawPageText = book.content[currentPage - 1] || '';
    if (!rawPageText.trim()) return;
    setIsTranslatingPage(true);
    setTranslatePageError(null);
    try {
      let data: any = null;
      let lastErrMsg = 'Erro ao traduzir';
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (isCapacitorNative()) {
            const translatedText = await translateTextDirect(rawPageText, translateLang.label);
            data = { translatedText, glossary: glossaryCache };
            break;
          }
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: rawPageText,
              targetLanguage: translateLang.label,
              glossary: glossaryCache,
            }),
          });
          const rawText = await res.text();
          let parsed: any = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : null;
          } catch {
            throw new Error('Conexão instável durante a tradução. Tente novamente.');
          }
          if (!res.ok || !parsed) {
            throw new Error(parsed?.error || 'Erro ao traduzir');
          }
          data = parsed;
          break;
        } catch (e: any) {
          const msg = typeof e?.message === 'string' ? e.message : 'Erro ao traduzir';
          lastErrMsg = /expected pattern|unexpected token|json/i.test(msg)
            ? 'Conexão instável durante a tradução. Tente novamente.'
            : msg;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      }
      if (!data) {
        throw new Error(lastErrMsg);
      }
      setTranslatedPagesCache((prev) => ({
        ...prev,
        [currentPage]: data.translatedText || '',
      }));
      if (Array.isArray(data.glossary)) {
        setGlossaryCache(data.glossary);
      }
      setShowTranslatedPage(true);
      setShowTranslateMenu(false);
    } catch (err: any) {
      setTranslatePageError(err?.message || 'Erro ao traduzir');
    } finally {
      setIsTranslatingPage(false);
    }
  };

  // Voice Selector Popup & Side Drawer
  const [showVoiceSelector, setShowVoiceSelector] = useState(false);
  const [showSideDrawer, setShowSideDrawer] = useState<'index' | 'bookmarks' | 'settings' | null>(null);

  // Layout Zoom & Rename Modal
  const [scaleFactor, setScaleFactor] = useState(1.0);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState(book.title);
  const [newAuthor, setNewAuthor] = useState(book.author);

  const readerContentRef = useRef<HTMLDivElement>(null);
  const prevAudioPageRef = useRef<number>(audioState.currentPage);
  const lastSyncedRef = useRef<{
    page: number;
    notesLen: number;
    notesRef: Annotation[];
    bookmarksLen: number;
    bookmarksRef: number[];
  }>({
    page: book.currentPage,
    notesLen: (book.notes || []).length,
    notesRef: book.notes || [],
    bookmarksLen: (book.bookmarks || []).length,
    bookmarksRef: book.bookmarks || [],
  });

  useEffect(() => {
    setNewTitle(book.title);
    setNewAuthor(book.author);
  }, [book.title, book.author]);

  // Reset local reader UI state if user switches to a different book
  useEffect(() => {
    setAnnotations(book.notes || []);
    setBookmarks(book.bookmarks || []);
    setCurrentPage(isThisBookActiveAudio ? audioState.currentPage : book.currentPage);
    lastSyncedRef.current = {
      page: isThisBookActiveAudio ? audioState.currentPage : book.currentPage,
      notesLen: (book.notes || []).length,
      notesRef: book.notes || [],
      bookmarksLen: (book.bookmarks || []).length,
      bookmarksRef: book.bookmarks || [],
    };
  }, [book.id]);

  // Follow auto-advancing page when global audio player is reading THIS book
  useEffect(() => {
    if (!isThisBookActiveAudio) return;
    if (prevAudioPageRef.current !== audioState.currentPage) {
      prevAudioPageRef.current = audioState.currentPage;
      setCurrentPage(audioState.currentPage);
    }
  }, [isThisBookActiveAudio, audioState.currentPage]);

  // Synchronize book progress/notes/bookmarks back to parent ONLY when actually changed
  useEffect(() => {
    const prev = lastSyncedRef.current;
    const changed =
      prev.page !== currentPage ||
      prev.notesLen !== annotations.length ||
      prev.notesRef !== annotations ||
      prev.bookmarksLen !== bookmarks.length ||
      prev.bookmarksRef !== bookmarks;

    if (!changed) return;

    lastSyncedRef.current = {
      page: currentPage,
      notesLen: annotations.length,
      notesRef: annotations,
      bookmarksLen: bookmarks.length,
      bookmarksRef: bookmarks,
    };

    const calcProgress = Math.round(((currentPage - 1) / (book.totalPages - 1 || 1)) * 100);
    onUpdateBookProgress(book.id, currentPage, calcProgress, annotations, bookmarks);
  }, [currentPage, annotations, bookmarks, book.id, book.totalPages, onUpdateBookProgress]);

  // Memoize current page chunks so sentence highlighting is fast
  const currentPageSentences = useMemo(() => {
    return splitTextIntoChunks(book.content[currentPage - 1] || '', 200);
  }, [book.content, currentPage]);

  // In-book search matches across all pages
  const searchMatches = useMemo(() => {
    const query = bookSearchQuery.trim().toLowerCase();
    if (!query || query.length < 2) return [];

    const results: { page: number; snippet: string; indexInPage: number }[] = [];
    book.content.forEach((pageText, pageIdx) => {
      if (!pageText) return;
      const lowerText = pageText.toLowerCase();
      let pos = lowerText.indexOf(query);
      while (pos !== -1) {
        const start = Math.max(0, pos - 30);
        const end = Math.min(pageText.length, pos + query.length + 30);
        const snippet =
          (start > 0 ? '...' : '') +
          pageText.substring(start, end) +
          (end < pageText.length ? '...' : '');
        results.push({
          page: pageIdx + 1,
          snippet,
          indexInPage: pos,
        });
        pos = lowerText.indexOf(query, pos + 1);
      }
    });

    return results;
  }, [bookSearchQuery, book.content]);

  // Sort device voices so Portuguese Siri and Portuguese voices appear at the top
  const sortedVoices = useMemo(() => {
    return [...voices].sort((a, b) => {
      const aPt = a.lang.toLowerCase().startsWith('pt');
      const bPt = b.lang.toLowerCase().startsWith('pt');
      const aSiri = a.name.toLowerCase().includes('siri');
      const bSiri = b.name.toLowerCase().includes('siri');

      if (aPt && aSiri && !(bPt && bSiri)) return -1;
      if (!(aPt && aSiri) && bPt && bSiri) return 1;

      if (aPt && !bPt) return -1;
      if (!aPt && bPt) return 1;

      if (aSiri && !bSiri) return -1;
      if (!aSiri && bSiri) return 1;

      return a.name.localeCompare(b.name);
    });
  }, [voices]);

  const jumpToPage = (targetPage: number) => {
    const safePage = Math.max(1, Math.min(book.totalPages || 1, targetPage));
    setCurrentPage(safePage);
    saveTtsPosition(book.id, safePage, 0);
    if (isThisBookActiveAudio) {
      prevAudioPageRef.current = safePage;
      audioActions.seekToPage(safePage, 0, true);
    }
  };

  const handlePlayOrPause = () => {
    if (isThisBookActiveAudio) {
      if (isPlaying) {
        audioActions.pause();
      } else {
        audioActions.play();
      }
    } else {
      // Starting playback on this book cleanly stops any previous book
      audioActions.playBook(book, currentPage, 0);
    }
  };

  const handleSkipSeconds = (seconds: number) => {
    const delta = seconds > 0 ? 1 : -1;
    if (isThisBookActiveAudio) {
      audioActions.skipSentences(delta);
    } else {
      const nextPage = Math.max(1, Math.min(book.totalPages || 1, currentPage + delta));
      jumpToPage(nextPage);
    }
  };

  // Text Selection for Highlights & Notes
  const handleTextSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      setSelectedText(selection.toString());
      setShowAnnotationCreator(true);
    }
  };

  const handleQuickHighlight = () => {
    if (!selectedText.trim()) return;
    const newAnnotation: Annotation = {
      id: Math.random().toString(36).substr(2, 9),
      page: currentPage,
      text: selectedText,
      color: activeHighlightColor,
      type: 'highlight',
      createdAt: new Date().toISOString(),
    };
    setAnnotations((prev) => [...prev, newAnnotation]);
    setSelectedText('');
    setShowAnnotationCreator(false);
    window.getSelection()?.removeAllRanges();
  };

  const handleQuickUnderline = () => {
    if (!selectedText.trim()) return;
    const newAnnotation: Annotation = {
      id: Math.random().toString(36).substr(2, 9),
      page: currentPage,
      text: selectedText,
      color: activeHighlightColor,
      type: 'underline',
      createdAt: new Date().toISOString(),
    };
    setAnnotations((prev) => [...prev, newAnnotation]);
    setSelectedText('');
    setShowAnnotationCreator(false);
    window.getSelection()?.removeAllRanges();
  };

  const handleCopyText = () => {
    if (!selectedText) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(selectedText)
          .then(() => {
            alert('Texto copiado com sucesso!');
            setSelectedText('');
            setShowAnnotationCreator(false);
            window.getSelection()?.removeAllRanges();
          })
          .catch(() => fallbackCopy(selectedText));
      } else {
        fallbackCopy(selectedText);
      }
    } catch {
      fallbackCopy(selectedText);
    }
  };

  const fallbackCopy = (text: string) => {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
      alert('Texto copiado com sucesso!');
    } catch (err) {
      console.error('Fallback copy failed', err);
    }
    document.body.removeChild(textArea);
    setSelectedText('');
    setShowAnnotationCreator(false);
    window.getSelection()?.removeAllRanges();
  };

  const handleAddAnnotation = () => {
    if (!selectedText.trim()) return;
    const newAnnotation: Annotation = {
      id: Math.random().toString(36).substr(2, 9),
      page: currentPage,
      text: selectedText,
      comment: activeNoteComment.trim() ? activeNoteComment.trim() : undefined,
      color: activeHighlightColor,
      type: activeAnnotationType,
      createdAt: new Date().toISOString(),
    };
    setAnnotations((prev) => [...prev, newAnnotation]);
    setSelectedText('');
    setActiveNoteComment('');
    setShowAnnotationCreator(false);
    window.getSelection()?.removeAllRanges();
  };

  const toggleBookmark = () => {
    if (bookmarks.includes(currentPage)) {
      setBookmarks((prev) => prev.filter((p) => p !== currentPage));
    } else {
      setBookmarks((prev) => [...prev, currentPage]);
    }
  };

  const renderHighlightedContent = () => {
    const rawText = book.content[currentPage - 1];
    if (!rawText) return '';

    const pageAnnotations = annotations.filter((ann) => ann.page === currentPage);
    const searchMatch = bookSearchQuery.trim();

    if (isPlaying && highlightedPhraseIndex !== null) {
      return (
        <p className="leading-relaxed whitespace-pre-wrap">
          {currentPageSentences.map((sentence, idx) => {
            const isHighlighted = idx === highlightedPhraseIndex;
            return (
              <span
                key={idx}
                className={`transition-all duration-300 rounded px-0.5 ${
                  isHighlighted
                    ? 'bg-purple-500/30 text-purple-900 dark:text-purple-100 font-medium shadow-[0_0_8px_rgba(168,85,247,0.4)]'
                    : ''
                }`}
              >
                {sentence}{' '}
              </span>
            );
          })}
        </p>
      );
    }

    if (pageAnnotations.length === 0 && !searchMatch) {
      return <p className="leading-relaxed whitespace-pre-wrap">{rawText}</p>;
    }

    type Segment = {
      start: number;
      end: number;
      type: 'search' | 'annotation';
      ann?: Annotation;
    };
    const segments: Segment[] = [];

    if (searchMatch.length >= 2) {
      try {
        const escaped = searchMatch.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(escaped, 'gi');
        let match;
        while ((match = regex.exec(rawText)) !== null) {
          segments.push({
            start: match.index,
            end: match.index + match[0].length,
            type: 'search',
          });
        }
      } catch (e) {
        console.error('Regex search error:', e);
      }
    }

    pageAnnotations.forEach((ann) => {
      if (ann.text && ann.text.trim()) {
        try {
          const escaped = ann.text.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(escaped, 'gi');
          let match;
          while ((match = regex.exec(rawText)) !== null) {
            segments.push({
              start: match.index,
              end: match.index + match[0].length,
              type: 'annotation',
              ann,
            });
          }
        } catch (e) {
          console.error('Regex annotation error:', e);
        }
      }
    });

    segments.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      return b.end - b.start - (a.end - a.start);
    });

    const nonOverlapping: Segment[] = [];
    let lastEnd = 0;
    for (const seg of segments) {
      if (seg.start >= lastEnd) {
        nonOverlapping.push(seg);
        lastEnd = seg.end;
      }
    }

    const elements: React.ReactNode[] = [];
    let currentIndex = 0;

    nonOverlapping.forEach((seg, idx) => {
      if (seg.start > currentIndex) {
        elements.push(
          <span key={`text-${currentIndex}`}>
            {rawText.substring(currentIndex, seg.start)}
          </span>
        );
      }

      const matchStr = rawText.substring(seg.start, seg.end);

      if (seg.type === 'search') {
        elements.push(
          <mark
            key={`search-${idx}`}
            className="bg-amber-400 dark:bg-amber-500/40 text-black dark:text-amber-100 rounded px-1 font-semibold ring-2 ring-amber-400/30 shadow-[0_0_12px_rgba(245,158,11,0.5)]"
          >
            {matchStr}
          </mark>
        );
      } else if (seg.type === 'annotation' && seg.ann) {
        const color = seg.ann.color;
        const type = seg.ann.type;
        let styleClass = '';
        if (type === 'highlight') {
          const bgColors: Record<string, string> = {
            yellow: 'bg-yellow-400/30 text-yellow-950 dark:text-yellow-100 border-b border-yellow-400/30',
            blue: 'bg-blue-400/30 text-blue-950 dark:text-blue-100 border-b border-blue-400/30',
            green: 'bg-emerald-400/30 text-emerald-950 dark:text-emerald-100 border-b border-emerald-400/30',
            pink: 'bg-pink-400/30 text-pink-950 dark:text-pink-100 border-b border-pink-400/30',
            purple: 'bg-purple-400/30 text-purple-950 dark:text-purple-100 border-b border-purple-400/30',
          };
          styleClass = bgColors[color] || bgColors.yellow;
        } else if (type === 'underline') {
          const borderColors: Record<string, string> = {
            yellow: 'border-b-2 border-yellow-400',
            blue: 'border-b-2 border-blue-400',
            green: 'border-b-2 border-emerald-400',
            pink: 'border-b-2 border-pink-400',
            purple: 'border-b-2 border-purple-400',
          };
          styleClass = borderColors[color] || borderColors.yellow;
        } else if (type === 'strikethrough') {
          const lineColors: Record<string, string> = {
            yellow: 'line-through decoration-yellow-400 decoration-2',
            blue: 'line-through decoration-blue-400 decoration-2',
            green: 'line-through decoration-emerald-400 decoration-2',
            pink: 'line-through decoration-pink-400 decoration-2',
            purple: 'line-through decoration-purple-400 decoration-2',
          };
          styleClass = lineColors[color] || lineColors.yellow;
        }

        elements.push(
          <span
            key={`ann-${idx}`}
            className={`px-0.5 rounded ${styleClass} cursor-help transition-all`}
            title={seg.ann.comment ? `Nota: ${seg.ann.comment}` : undefined}
          >
            {matchStr}
          </span>
        );
      }

      currentIndex = seg.end;
    });

    if (currentIndex < rawText.length) {
      elements.push(
        <span key="text-suffix">{rawText.substring(currentIndex)}</span>
      );
    }

    return (
      <p className="leading-relaxed whitespace-pre-wrap relative select-text">
        {elements}
        {pageAnnotations.length > 0 && (
          <span className="block mt-4 pt-4 border-t border-white/5 text-[11px] text-gray-500 italic select-none">
            * Contém {pageAnnotations.length} destaque(s) nesta página.
          </span>
        )}
      </p>
    );
  };

  const formatSleepTimer = () => {
    if (sleepTimeLeft === null) return '';
    const m = Math.floor(sleepTimeLeft / 60);
    const s = sleepTimeLeft % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const isMalePresetSelected = selectedVoiceUri === LOCAL_MALE_VOICE_URI;
  const isFemalePresetSelected = selectedVoiceUri === LOCAL_FEMALE_VOICE_URI;
  const effectiveVoiceUri = selectedVoiceUri || DEFAULT_BACKGROUND_VOICE_URI;

  return (
    <div
      className="app-shell z-50 flex flex-col bg-gray-50 dark:bg-[#07070b] select-text animate-fade-in text-gray-800 dark:text-gray-200"
      style={{
        transform: `scale(${scaleFactor})`,
        transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      {/* Background vector glass blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-blue-500/10 blur-[100px] animate-pulse" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-purple-500/10 blur-[100px] animate-pulse" />
      </div>

      {/* 1. Header Control Panel HUD */}
      {showHUD && (
        <header className="liquid-glass border-b border-white/10 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 flex items-center justify-between z-40 relative animate-slide-down">
          <div className="flex items-center gap-4">
            <button onClick={onClose} className="p-2 -ml-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition" title="Voltar">
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              onClick={() => {
                setShowBookSearch(!showBookSearch);
                if (showBookSearch) setBookSearchQuery('');
              }}
              className={`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition ${showBookSearch ? 'bg-white/10 text-white' : ''}`}
              title="Pesquisar no livro"
            >
              <Search className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {/* Botão de Traduzir */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowTranslateMenu(!showTranslateMenu);
                  setShowMoonOptions(false);
                }}
                className={`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex items-center justify-center relative ${
                  showTranslateMenu || showTranslatedPage || isTranslatingThisBook ? 'bg-white/10 text-white' : ''
                }`}
                title="Traduzir"
              >
                {isTranslatingPage || isTranslatingThisBook ? (
                  <Loader2 className="w-5 h-5 animate-spin" style={{ color: accentColor }} />
                ) : (
                  <Languages className="w-5 h-5" />
                )}
              </button>

              {showTranslateMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowTranslateMenu(false)} />
                  <div className="absolute right-0 top-11 z-50 w-64 bg-[#09090f] border border-white/10 rounded-2xl shadow-2xl p-3.5 text-white flex flex-col gap-3 animate-scale-up">
                    <div className="grid grid-cols-2 gap-1.5">
                      {TRANSLATION_LANGUAGES.map((lang) => {
                        const active = translateLang.code === lang.code;
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => setTranslateLang(lang)}
                            className={`py-1.5 px-2 rounded-xl text-xs font-medium transition ${
                              active
                                ? 'text-white shadow-sm'
                                : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/5'
                            }`}
                            style={active ? { backgroundColor: accentColor } : undefined}
                          >
                            {lang.label}
                          </button>
                        );
                      })}
                    </div>

                    {translatePageError && (
                      <p className="text-[11px] text-red-400">{translatePageError}</p>
                    )}

                    <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
                      <button
                        type="button"
                        onClick={handleTranslateCurrentPage}
                        disabled={isTranslatingPage}
                        className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                        style={{ backgroundColor: accentColor }}
                      >
                        {isTranslatingPage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Traduzir Página</span>
                      </button>

                      {onStartTranslateBook && (
                        <button
                          type="button"
                          onClick={() => {
                            onStartTranslateBook(book, translateLang.code, translateLang.label);
                            setShowTranslateMenu(false);
                          }}
                          disabled={isTranslatingThisBook}
                          className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 border border-white/10 text-white flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                        >
                          {isTranslatingThisBook && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>
                            {isTranslatingThisBook && translationProgressLabel
                              ? `Traduzindo ${translationProgressLabel}`
                              : 'Traduzir Livro'}
                          </span>
                        </button>
                      )}

                      {translatedPagesCache[currentPage] && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowTranslatedPage((v) => !v);
                            setShowTranslateMenu(false);
                          }}
                          className="w-full py-1.5 px-3 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/10 text-gray-300 border border-white/5 transition"
                        >
                          {showTranslatedPage ? 'Ver Original' : 'Ver Tradução'}
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Botão de Lista / Navegação */}
            <button
              onClick={() => setShowSideDrawer(showSideDrawer === 'index' ? null : 'index')}
              className={`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition ${showSideDrawer === 'index' ? 'bg-white/10 text-white' : ''}`}
              title="Páginas e Marcadores"
            >
              <List className="w-5 h-5" />
            </button>

            {/* Botão de Lua (Timer de Leitura e Economia de Bateria) */}
            <div className="relative">
              <button
                onClick={() => setShowMoonOptions(!showMoonOptions)}
                className={`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex items-center justify-center relative ${
                  showMoonOptions || isBatterySaverActive || sleepTimeLeft !== null ? 'bg-white/10 text-amber-300' : ''
                }`}
                title="Opções Noturnas (Timer / Economia de Bateria)"
              >
                <Moon className="w-5 h-5" />
                {sleepTimeLeft !== null && (
                  <span className="absolute -top-1 -right-1 px-1 bg-amber-500 text-black font-mono font-bold text-[9px] rounded-full">
                    {formatSleepTimer()}
                  </span>
                )}
              </button>

              {showMoonOptions && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMoonOptions(false)} />
                  <div className="absolute right-0 top-11 z-50 w-72 bg-[#09090f] border border-white/10 rounded-2xl shadow-2xl p-4 text-white flex flex-col gap-3 animate-scale-up">
                    <div className="border-b border-white/10 pb-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold flex items-center gap-1.5 text-white">
                          <Timer className="w-4 h-4 text-amber-400" />
                          Timer de Leitura
                        </span>
                        {sleepTimeLeft !== null && (
                          <span className="text-[10px] font-mono bg-amber-400/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-400/30">
                            {formatSleepTimer()}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-400 mb-2.5">
                        Defina o tempo para encerrar a leitura e o áudio automaticamente:
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { label: 'Off', mins: null },
                          { label: '5 min', mins: 5 },
                          { label: '10 min', mins: 10 },
                          { label: '15 min', mins: 15 },
                          { label: '30 min', mins: 30 },
                          { label: '60 min', mins: 60 },
                        ].map((opt) => {
                          const isSelected =
                            (opt.mins === null && sleepTimeLeft === null) ||
                            (opt.mins !== null && selectedSleepDuration === opt.mins);
                          return (
                            <button
                              key={opt.label}
                              onClick={() => audioActions.setSleepTimer(opt.mins)}
                              className={`py-1.5 px-2 rounded-xl text-xs font-medium transition ${
                                isSelected
                                  ? 'bg-amber-400 text-black font-bold shadow-md'
                                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/5'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <button
                        onClick={() => {
                          setShowMoonOptions(false);
                          setIsBatterySaverActive(true);
                        }}
                        className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 hover:border-white/20 transition text-left group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500/20 transition">
                            <Moon className="w-4 h-4" />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-white">Modo Economia de Bateria</span>
                            <span className="text-[10px] text-gray-400">Deixa a tela preta (leitura continua)</span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => setShowSideDrawer(showSideDrawer === 'settings' ? null : 'settings')}
              className={`p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex items-center justify-center ${showSideDrawer === 'settings' ? 'bg-white/10 text-white' : ''}`}
              title="Configurações de Leitura"
            >
              <span className="font-serif font-bold text-lg leading-none" style={{ display: 'inline-block', width: '20px', height: '20px' }}>A</span>
            </button>
          </div>
        </header>
      )}

      {/* Search overlay inside book */}
      {showBookSearch && showHUD && (
        <div className="p-3 bg-[#09090f] border-b border-white/10 animate-fade-in flex flex-col gap-2 relative z-30">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-gray-400 ml-1 flex-shrink-0" />
            <input
              type="text"
              value={bookSearchQuery}
              onChange={(e) => {
                setBookSearchQuery(e.target.value);
                setCurrentMatchIndex(0);
              }}
              placeholder="Pesquisar palavra ou frase no livro..."
              className="flex-1 bg-transparent border-none text-sm text-white focus:outline-none focus:ring-0 placeholder-gray-500"
              autoFocus
            />
            {bookSearchQuery && (
              <button
                onClick={() => {
                  setBookSearchQuery('');
                  setCurrentMatchIndex(0);
                }}
                className="text-[10px] text-gray-400 px-2 py-1 rounded bg-white/5 hover:text-white"
              >
                Limpar
              </button>
            )}
          </div>

          {searchMatches.length > 0 && (
            <div className="flex flex-col gap-2 mt-1 max-h-52 overflow-y-auto no-scrollbar border-t border-white/10 pt-2">
              <div className="flex justify-between items-center text-[10px] text-amber-300 font-mono px-1">
                <span>{searchMatches.length} ocorrência(s) encontrada(s)</span>
                <div className="flex items-center gap-1">
                  <button
                    disabled={currentMatchIndex === 0}
                    onClick={() => {
                      const nextIdx = Math.max(0, currentMatchIndex - 1);
                      setCurrentMatchIndex(nextIdx);
                      const match = searchMatches[nextIdx];
                      if (match) jumpToPage(match.page);
                    }}
                    className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 text-white"
                    title="Ocorrência anterior"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span>{currentMatchIndex + 1}/{searchMatches.length}</span>
                  <button
                    disabled={currentMatchIndex >= searchMatches.length - 1}
                    onClick={() => {
                      const nextIdx = Math.min(searchMatches.length - 1, currentMatchIndex + 1);
                      setCurrentMatchIndex(nextIdx);
                      const match = searchMatches[nextIdx];
                      if (match) jumpToPage(match.page);
                    }}
                    className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 text-white"
                    title="Próxima ocorrência"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {searchMatches.map((match, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setCurrentMatchIndex(idx);
                    jumpToPage(match.page);
                  }}
                  className={`w-full text-left p-2.5 rounded-xl text-xs border transition flex flex-col gap-0.5 ${
                    currentPage === match.page && idx === currentMatchIndex
                      ? 'bg-amber-500/20 border-amber-500/40 text-white'
                      : 'bg-white/5 border-white/5 text-gray-300 hover:bg-white/10'
                  }`}
                >
                  <span className="font-mono text-[10px] text-amber-400 font-bold">Página {match.page}</span>
                  <span className="text-gray-300 text-[11px] line-clamp-2 italic">"{match.snippet}"</span>
                </button>
              ))}
            </div>
          )}

          {bookSearchQuery.trim().length >= 2 && searchMatches.length === 0 && (
            <div className="text-xs text-gray-400 py-2 text-center">
              Nenhuma ocorrência encontrada para "{bookSearchQuery}".
            </div>
          )}
        </div>
      )}

      {/* 2. Primary Immersive Reading Stage Content */}
      <main
        ref={readerContentRef}
        onClick={() => setShowHUD(!showHUD)}
        onMouseUp={handleTextSelection}
        className="flex-1 overflow-y-auto no-scrollbar py-12 px-6 flex flex-col justify-between cursor-pointer max-w-3xl mx-auto w-full transition-all duration-300"
        style={{
          fontSize: `${fontSize}px`,
          lineHeight: lineHeight,
          paddingLeft: `${marginSize}px`,
          paddingRight: `${marginSize}px`,
          textAlign: textAlignment as any,
        }}
      >
        <div className="select-text">
          {showTranslatedPage && translatedPagesCache[currentPage] ? (
            <div className="whitespace-pre-wrap leading-relaxed">
              {translatedPagesCache[currentPage]}
            </div>
          ) : (
            renderHighlightedContent()
          )}
        </div>

        <div className="mt-12 text-center select-none flex items-center justify-between border-t border-gray-100 dark:border-white/5 pt-4 text-[10px] font-mono text-gray-500">
          <span>{book.format} eBook Document</span>
          <span>Página {currentPage} de {book.totalPages}</span>
          <span>{Math.round(((currentPage - 1) / (book.totalPages - 1 || 1)) * 100)}% lido</span>
        </div>
      </main>

      {/* Floating page turn chevrons */}
      {showHUD && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (currentPage > 1) jumpToPage(currentPage - 1);
            }}
            disabled={currentPage === 1}
            className="fixed left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/60 text-white border border-white/10 shadow-2xl z-40 transition hover:scale-110 active:scale-95 disabled:opacity-20 disabled:pointer-events-none"
            title="Página Anterior"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              if (currentPage < book.totalPages) jumpToPage(currentPage + 1);
            }}
            disabled={currentPage === book.totalPages}
            className="fixed right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/60 text-white border border-white/10 shadow-2xl z-40 transition hover:scale-110 active:scale-95 disabled:opacity-20 disabled:pointer-events-none"
            title="Próxima Página"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      {/* Floating Toolbar annotation selector popup */}
      {showAnnotationCreator && (
        <div
          className="fixed z-50 left-1/2 -translate-x-1/2 bottom-36 liquid-glass p-4 rounded-2xl shadow-2xl border border-white/20 animate-scale-up max-w-sm w-[90%]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex justify-between items-center mb-3">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider font-mono">Ações de Seleção</span>
            <button onClick={() => setShowAnnotationCreator(false)} className="p-1 rounded-full text-gray-400 hover:bg-white/10 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-xs text-gray-300 line-clamp-2 bg-white/5 p-2 rounded-lg italic mb-3 select-text">
            "{selectedText}"
          </p>

          <div className="grid grid-cols-3 gap-2 mb-4 mt-2">
            <button
              onClick={handleQuickHighlight}
              className="flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl bg-yellow-400/10 hover:bg-yellow-400/20 border border-yellow-400/20 hover:border-yellow-400/40 text-gray-200 transition"
              title="Marcar Texto"
            >
              <Highlighter className="w-4 h-4 text-yellow-300" />
              <span className="text-[9px] font-medium leading-none">Marcador</span>
            </button>
            <button
              onClick={handleQuickUnderline}
              className="flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl bg-blue-400/10 hover:bg-blue-400/20 border border-blue-400/20 hover:border-blue-400/40 text-gray-200 transition"
              title="Sublinhar Texto"
            >
              <Underline className="w-4 h-4 text-blue-300" />
              <span className="text-[9px] font-medium leading-none">Sublinhar</span>
            </button>
            <button
              onClick={handleCopyText}
              className="flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl bg-purple-400/10 hover:bg-purple-400/20 border border-purple-400/20 hover:border-purple-400/40 text-gray-200 transition"
              title="Copiar Texto"
            >
              <Copy className="w-4 h-4 text-purple-300" />
              <span className="text-[9px] font-medium leading-none">Copiar</span>
            </button>
          </div>

          <div className="border-t border-white/5 my-3 pt-3">
            <span className="text-[9px] font-bold text-gray-500 uppercase tracking-wider font-mono block mb-2">Personalizar Nota ou Cor</span>
            <div className="flex gap-2.5 items-center mb-3">
              <span className="text-[10px] text-gray-400 font-mono">Cor:</span>
              {['yellow', 'blue', 'green', 'pink', 'purple'].map((col) => {
                const bgClass = {
                  yellow: 'bg-yellow-400',
                  blue: 'bg-blue-400',
                  green: 'bg-emerald-400',
                  pink: 'bg-pink-400',
                  purple: 'bg-purple-400',
                }[col as 'yellow' | 'blue' | 'green' | 'pink' | 'purple'];

                return (
                  <button
                    key={col}
                    onClick={() => setActiveHighlightColor(col)}
                    className={`w-6 h-6 rounded-full ${bgClass} border-2 hover:scale-110 transition ${activeHighlightColor === col ? 'border-white ring-2 ring-blue-500/30' : 'border-transparent'}`}
                  />
                );
              })}
            </div>

            <div className="flex gap-2 mb-3">
              {[
                { id: 'highlight' as const, label: 'Marca-texto' },
                { id: 'underline' as const, label: 'Sublinhar' },
                { id: 'strikethrough' as const, label: 'Rachar' },
              ].map((type) => (
                <button
                  key={type.id}
                  onClick={() => setActiveAnnotationType(type.id)}
                  className={`flex-1 py-1 px-2 rounded-lg text-[10px] border transition ${
                    activeAnnotationType === type.id
                      ? 'bg-white/15 border-white/40 text-white'
                      : 'bg-transparent border-white/5 text-gray-400'
                  }`}
                >
                  {type.label}
                </button>
              ))}
            </div>

            <textarea
              value={activeNoteComment}
              onChange={(e) => setActiveNoteComment(e.target.value)}
              placeholder="Adicionar nota pessoal (opcional)..."
              className="w-full text-xs bg-white/5 rounded-lg border border-white/10 p-2 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 h-16 no-scrollbar mb-3 resize-none"
            />

            <button
              onClick={handleAddAnnotation}
              className="w-full py-2 bg-blue-500 text-white text-xs font-semibold rounded-xl hover:brightness-110 transition"
              style={{ backgroundColor: accentColor }}
            >
              Adicionar com Comentário
            </button>
          </div>
        </div>
      )}

      {/* 3. Bottom Player HUD / TTS controls */}
      {showHUD && (
        <footer className="liquid-glass border-t border-white/10 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] z-40 relative flex flex-col gap-2 animate-slide-up select-none">
          {ttsErrorMessage && (
            <div className="flex items-center justify-between bg-red-500/20 border border-red-500/30 rounded-xl px-3 py-2 text-[11px] text-red-200 mb-2">
              <span className="flex-1 text-left">{ttsErrorMessage}</span>
              <button onClick={() => audioActions.clearError()} className="text-red-400 hover:text-white ml-2 transition font-mono font-bold">✕</button>
            </div>
          )}

          <div className="flex items-center gap-3 w-full">
            <button
              id="tts-play-button"
              onClick={handlePlayOrPause}
              className="rounded-full text-white shadow-xl hover:scale-105 active:scale-95 transition-all duration-300 relative z-10 flex items-center justify-center w-12 h-12 flex-shrink-0"
              style={{ backgroundColor: accentColor }}
              title={isPlaying ? 'Pausar' : 'Reproduzir'}
            >
              {isPlaying && isTtsConnecting && (
                <span className="absolute inset-0 rounded-full border-2 border-white/60 border-t-transparent animate-spin pointer-events-none" />
              )}
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <div className="relative">
                <button
                  onClick={() => setShowVoiceSelector(!showVoiceSelector)}
                  className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0"
                  title="Mais Opções"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {showVoiceSelector && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowVoiceSelector(false)} />
                    <div className="absolute bottom-14 left-0 mt-2 w-72 rounded-2xl bg-[#09090f]/95 backdrop-blur-xl border border-white/10 z-20 shadow-2xl p-4 flex flex-col gap-3">
                      <div>
                        <div className="text-[10px] font-mono text-gray-400 font-bold uppercase tracking-wider mb-2">Velocidade</div>
                        <div className="flex justify-between items-center bg-white/5 rounded-xl p-1">
                          {[0.75, 1.0, 1.25, 1.5, 2.0].map((s) => (
                            <button
                              key={s}
                              onClick={() => audioActions.setSpeed(s)}
                              className={`px-2.5 py-1 rounded-lg text-xs transition ${speechSpeed === s ? 'bg-white/20 text-white font-bold' : 'text-gray-400 hover:text-white'}`}
                            >
                              {s}x
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-gray-400 font-bold uppercase tracking-wider mb-2">
                          <span>Tom (Pitch)</span>
                          <span className="text-white">{speechPitch.toFixed(1)}</span>
                        </div>
                        <div className="flex justify-between items-center bg-white/5 rounded-xl p-1">
                          {[0.8, 0.9, 1.0, 1.1, 1.2].map((p) => (
                            <button
                              key={p}
                              onClick={() => audioActions.setPitch(p)}
                              className={`px-2.5 py-1 rounded-lg text-xs transition ${Math.abs(speechPitch - p) < 0.05 ? 'bg-white/20 text-white font-bold' : 'text-gray-400 hover:text-white'}`}
                            >
                              {p.toFixed(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-mono text-gray-400 font-bold uppercase tracking-wider mb-2">Vozes de Leitura</div>
                        <div className="flex flex-col gap-1 max-h-56 overflow-y-auto pr-1 no-scrollbar">
                          <div className="text-[9px] font-mono text-emerald-400/90 uppercase tracking-wider px-2 pt-1 pb-1">
                            Vozes Naturais
                          </div>
                          {neuralVoices.map((nv) => {
                            const uri = `neural:${nv.id}`;
                            const isSelected = effectiveVoiceUri === uri;
                            return (
                              <button
                                key={uri}
                                onClick={() => {
                                  audioActions.setVoiceUri(uri);
                                  setShowVoiceSelector(false);
                                }}
                                className={`w-full text-left px-2 py-2 rounded-xl text-xs transition flex items-center justify-between ${isSelected ? 'text-white font-medium bg-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                              >
                                <span className="truncate max-w-[200px]">{nv.name}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-white flex-shrink-0" />}
                              </button>
                            );
                          })}

                          <div className="text-[9px] font-mono text-gray-500 uppercase tracking-wider px-2 pt-2 pb-1">
                            Vozes Locais
                          </div>

                          {/* Local Male Preset */}
                          <button
                            onClick={() => {
                              audioActions.setVoiceUri(LOCAL_MALE_VOICE_URI);
                              setShowVoiceSelector(false);
                            }}
                            className={`w-full text-left px-2 py-2 rounded-xl text-xs transition flex items-center justify-between ${isMalePresetSelected ? 'text-white font-medium bg-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                          >
                            <div className="min-w-0 pr-2">
                              <span className="block truncate">Masculina</span>
                              {resolvedMaleVoice && (
                                <span className="block text-[9px] text-gray-500 truncate">
                                  {resolvedMaleVoice.name}
                                </span>
                              )}
                            </div>
                            {isMalePresetSelected && <Check className="w-3.5 h-3.5 text-white flex-shrink-0" />}
                          </button>

                          {/* Local Female Preset */}
                          <button
                            onClick={() => {
                              audioActions.setVoiceUri(LOCAL_FEMALE_VOICE_URI);
                              setShowVoiceSelector(false);
                            }}
                            className={`w-full text-left px-2 py-2 rounded-xl text-xs transition flex items-center justify-between ${isFemalePresetSelected ? 'text-white font-medium bg-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                          >
                            <div className="min-w-0 pr-2">
                              <span className="block truncate">Feminina</span>
                              {resolvedFemaleVoice && (
                                <span className="block text-[9px] text-gray-500 truncate">
                                  {resolvedFemaleVoice.name}
                                </span>
                              )}
                            </div>
                            {isFemalePresetSelected && <Check className="w-3.5 h-3.5 text-white flex-shrink-0" />}
                          </button>

                          <div className="text-[9px] font-mono text-gray-500 uppercase tracking-wider px-2 pt-2 pb-1">
                            Dispositivo
                          </div>
                          {sortedVoices.map((v, index) => {
                            const isSelected =
                              !isLocalPresetVoiceUri(selectedVoiceUri) &&
                              selectedVoiceUri === v.voiceURI;
                            return (
                              <button
                                key={v.voiceURI || index}
                                onClick={() => {
                                  audioActions.setVoiceUri(v.voiceURI);
                                  setShowVoiceSelector(false);
                                }}
                                className={`w-full text-left px-2 py-2 rounded-xl text-xs transition flex items-center justify-between ${isSelected ? 'text-white font-medium bg-white/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                              >
                                <span className="truncate max-w-[200px]">{v.name} ({v.lang})</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-white flex-shrink-0" />}
                              </button>
                            );
                          })}
                          {sortedVoices.length === 0 && (
                            <div className="text-xs text-gray-500 text-center py-2">Nenhuma voz local encontrada no dispositivo.</div>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <button
                onClick={() => handleSkipSeconds(-10)}
                className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0 flex items-center justify-center"
                title="Retroceder 10s"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M16 5l-10 7 10 7V5z" />
                </svg>
              </button>

              <button
                onClick={() => handleSkipSeconds(10)}
                className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition flex-shrink-0 flex items-center justify-center"
                title="Avançar 10s"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M8 5v14l10-7-10-7z" />
                </svg>
              </button>
            </div>

            <div className="flex-1 flex items-center gap-2 px-1">
              <input
                type="range"
                min={1}
                max={book.totalPages}
                value={currentPage}
                onChange={(e) => jumpToPage(parseInt(e.target.value))}
                className="w-full h-1.5 bg-gray-200 dark:bg-white/10 rounded-full appearance-none cursor-pointer focus:outline-none focus:ring-0"
                style={{
                  background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${((currentPage - 1) / (book.totalPages - 1 || 1)) * 100}%, rgba(255,255,255,0.1) ${((currentPage - 1) / (book.totalPages - 1 || 1)) * 100}%, rgba(255,255,255,0.1) 100%)`,
                }}
              />

              <button
                onClick={toggleBookmark}
                className={`p-1.5 rounded-lg transition-all duration-300 flex-shrink-0 flex items-center justify-center ${
                  bookmarks.includes(currentPage)
                    ? 'text-amber-400 bg-amber-400/20 border border-amber-400/30 shadow-[0_0_8px_rgba(251,191,36,0.3)]'
                    : 'text-gray-400 hover:text-white hover:bg-white/10 border border-transparent'
                }`}
                title={bookmarks.includes(currentPage) ? 'Remover dos marcadores' : 'Adicionar esta página aos marcadores'}
              >
                <Bookmark className={`w-3.5 h-3.5 ${bookmarks.includes(currentPage) ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center px-2 mt-1 mb-1 text-xs text-gray-400 font-normal">
            <span className="truncate max-w-[70%]">{book.title}</span>
            <span>Pág. {currentPage} de {book.totalPages}</span>
          </div>
        </footer>
      )}

      {/* 4. Index / Bookmarks side navigation panel drawer */}
      {showSideDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-md animate-fade-in"
          onClick={() => setShowSideDrawer(null)}
        >
          <div
            className="w-80 h-full liquid-glass border-l border-white/20 p-6 shadow-2xl flex flex-col justify-between animate-slide-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex justify-between items-center mb-6">
                <h4 className="font-display font-semibold text-lg text-white">Navegação</h4>
                <button onClick={() => setShowSideDrawer(null)} className="p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex gap-1 bg-white/5 rounded-xl p-1 mb-6 border border-white/5">
                {[
                  { id: 'index' as const, label: 'Páginas' },
                  { id: 'bookmarks' as const, label: 'Marcadores' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setShowSideDrawer(tab.id)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
                      showSideDrawer === tab.id
                        ? 'bg-white/10 text-white shadow-sm'
                        : 'bg-transparent text-gray-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="overflow-y-auto max-h-[65vh] no-scrollbar pr-1 flex flex-col gap-2">
                {showSideDrawer === 'index' && (
                  <div className="grid grid-cols-4 gap-2">
                    {book.content.map((_, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          jumpToPage(i + 1);
                          setShowSideDrawer(null);
                        }}
                        className={`py-2 rounded-lg text-xs font-mono border transition ${
                          currentPage === i + 1
                            ? 'bg-blue-500 border-blue-500 text-white'
                            : 'bg-white/5 border-white/5 text-gray-300 hover:bg-white/10'
                        }`}
                        style={{
                          backgroundColor: currentPage === i + 1 ? accentColor : undefined,
                          borderColor: currentPage === i + 1 ? accentColor : undefined,
                        }}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                )}

                {showSideDrawer === 'bookmarks' && (
                  <div className="flex flex-col gap-2">
                    {bookmarks.map((p) => (
                      <button
                        key={p}
                        onClick={() => {
                          jumpToPage(p);
                          setShowSideDrawer(null);
                        }}
                        className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 text-left border border-white/5 transition group"
                      >
                        <div className="flex items-center gap-2">
                          <Bookmark className="w-4 h-4 text-amber-400 fill-amber-400" />
                          <span className="text-xs font-medium text-white">Página {p} marcada</span>
                        </div>
                        <ChevronLeft className="w-4 h-4 text-gray-500 transform rotate-180 group-hover:text-white transition" />
                      </button>
                    ))}
                    {bookmarks.length === 0 && (
                      <p className="text-xs text-gray-500 text-center py-6">Nenhuma página adicionada aos marcadores.</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-white/5 pt-4">
              <p className="text-[10px] uppercase font-mono tracking-wider text-gray-500 mb-3 text-left">Zoom da página</p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setScaleFactor((prev) => Math.max(0.8, prev - 0.1))}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 hover:bg-white/10 text-xs font-semibold"
                >
                  A-
                </button>
                <span className="text-xs text-white font-mono flex-1 text-center">{Math.round(scaleFactor * 100)}%</span>
                <button
                  onClick={() => setScaleFactor((prev) => Math.min(1.2, prev + 0.1))}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-300 hover:bg-white/10 text-xs font-semibold"
                >
                  A+
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rename Book Modal */}
      {isRenaming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in" onClick={() => setIsRenaming(false)}>
          <div className="liquid-glass rounded-3xl p-6 w-full max-w-sm border border-white/20 animate-scale-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-semibold text-lg text-white mb-2">Editar Metadados</h3>
            <p className="text-xs text-gray-400 mb-4">Atualize o título e o nome do autor do livro.</p>

            <div className="flex flex-col gap-3 mb-5">
              <div>
                <label className="text-[10px] uppercase font-bold tracking-wider text-gray-400 block mb-1">Título</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-base focus:outline-none focus:border-blue-500 animate-scale-up"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold tracking-wider text-gray-400 block mb-1">Autor</label>
                <input
                  type="text"
                  value={newAuthor}
                  onChange={(e) => setNewAuthor(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-base focus:outline-none focus:border-blue-500 animate-scale-up"
                />
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setIsRenaming(false)}
                className="px-4 py-2 rounded-xl text-xs bg-white/5 text-gray-300 hover:bg-white/10 transition"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (newTitle.trim() && onRenameBook) {
                    onRenameBook(book.id, newTitle.trim(), newAuthor.trim());
                    setIsRenaming(false);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs text-white font-medium hover:brightness-110 transition"
                style={{ backgroundColor: accentColor }}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modo Economia de Bateria */}
      {isBatterySaverActive && (
        <div
          onClick={() => setIsBatterySaverActive(false)}
          className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center p-6 cursor-pointer select-none text-center animate-fade-in"
        >
          <div className="flex flex-col items-center gap-3 opacity-30 hover:opacity-100 transition duration-500">
            <Moon className="w-10 h-10 text-amber-300 animate-pulse" />
            <span className="text-sm font-mono text-gray-400 font-medium">
              Modo Economia de Bateria Ativo
            </span>
            <span className="text-xs text-gray-500 max-w-xs">
              {isPlaying ? 'A leitura continua normalmente em segundo plano.' : 'A leitura está pausada.'}
            </span>
            <span className="text-[10px] text-gray-600 border border-white/10 px-3 py-1 rounded-full mt-2">
              Toque em qualquer lugar da tela para sair
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
