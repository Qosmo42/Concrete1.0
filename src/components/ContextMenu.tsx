import React, { useState } from 'react';
import {
  BookOpen,
  Play,
  Headphones,
  Edit2,
  Image as ImageIcon,
  Info,
  Share2,
  Download,
  FolderInput,
  Heart,
  Pin,
  PinOff,
  Trash2,
  X,
  Check,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { Book } from '../types';

interface ContextMenuProps {
  book: Book;
  onClose: () => void;
  onOpen: () => void;
  onContinue: () => void;
  onTTS: () => void;
  onRename: (newTitle: string, newAuthor: string) => void;
  onChangeCover: (emoji: string, color: string) => void;
  onViewInfo: () => void;
  onShare: () => void;
  onExport: () => void;
  onMoveToCollection: (collection: string) => void;
  onToggleFavorite: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  collections: string[];
  accentColor: string;
}

export default function ContextMenu({
  book,
  onClose,
  onOpen,
  onContinue,
  onTTS,
  onRename,
  onChangeCover,
  onViewInfo,
  onShare,
  onExport,
  onMoveToCollection,
  onToggleFavorite,
  onTogglePin,
  onDelete,
  collections,
  accentColor,
}: ContextMenuProps) {
  const [panel, setPanel] = useState<'main' | 'rename' | 'cover' | 'collection' | 'delete'>('main');
  const [newTitle, setNewTitle] = useState(book.title);
  const [newAuthor, setNewAuthor] = useState(book.author);
  const [selectedEmoji, setSelectedEmoji] = useState(book.coverEmoji);
  const [selectedColor, setSelectedColor] = useState(book.coverColor);

  const emojis = ['📖', '🌟', '🎻', '⚔️', '💻', '🧠', '🔮', '🪐', '🌿', '📜', '✒️', '🎨'];
  const gradients = [
    'from-sky-400 to-indigo-600',
    'from-amber-500 to-amber-900',
    'from-rose-500 to-red-900',
    'from-emerald-500 to-teal-800',
    'from-purple-500 to-pink-700',
    'from-slate-600 to-slate-900',
  ];

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim()) {
      onRename(newTitle.trim(), newAuthor.trim());
      setPanel('main');
    }
  };

  const handleCoverSubmit = () => {
    onChangeCover(selectedEmoji, selectedColor);
    setPanel('main');
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="liquid-glass-premium rounded-t-[2rem] sm:rounded-3xl w-full sm:max-w-sm max-h-[85vh] overflow-y-auto no-scrollbar shadow-2xl border border-black/10 dark:border-white/15 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-gray-400/50 dark:bg-white/20" />
        </div>

        {/* Book Header Preview */}
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/10 flex items-center gap-3.5">
          <div className="w-12 h-16 rounded-xl shadow-lg relative overflow-hidden flex-shrink-0 flex items-center justify-center">
            {book.coverImage ? (
              <img
                src={book.coverImage}
                alt={book.title}
                className="absolute inset-0 w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className={`absolute inset-0 bg-gradient-to-br ${book.coverColor} flex items-center justify-center text-2xl`}>
                {book.coverEmoji}
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-white/25 pointer-events-none" />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-display font-bold text-sm text-gray-900 dark:text-white leading-snug line-clamp-2">
              {book.title}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
              {book.author || 'Autor Desconhecido'}
            </p>
            <div className="flex items-center gap-1.5 mt-1.5">
              <span className="text-[9px] uppercase tracking-wider font-mono font-semibold px-1.5 py-0.5 rounded-md bg-black/[0.06] dark:bg-white/10 text-gray-700 dark:text-gray-200">
                {book.format}
              </span>
              <span className="text-[10px] text-gray-500 dark:text-gray-400 font-mono">
                {book.currentPage}/{book.totalPages} • {book.progress}%
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-black/[0.05] dark:bg-white/10 text-gray-600 dark:text-gray-300 hover:bg-black/10 dark:hover:bg-white/15 transition flex-shrink-0"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-panels */}
        {panel === 'rename' && (
          <form onSubmit={handleRenameSubmit} className="p-5 flex flex-col gap-3.5">
            <button
              type="button"
              onClick={() => setPanel('main')}
              className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white w-fit"
            >
              <ChevronLeft className="w-4 h-4" />
              Voltar
            </button>
            <h4 className="font-display font-bold text-base text-gray-900 dark:text-white">
              Editar título e autor
            </h4>

            <div className="flex flex-col gap-2.5">
              <div>
                <label className="text-[10px] uppercase font-mono font-semibold tracking-wider text-gray-500 dark:text-gray-400 block mb-1">
                  Título
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/10 border border-black/10 dark:border-white/15 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-mono font-semibold tracking-wider text-gray-500 dark:text-gray-400 block mb-1">
                  Autor
                </label>
                <input
                  type="text"
                  value={newAuthor}
                  onChange={(e) => setNewAuthor(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/10 border border-black/10 dark:border-white/15 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPanel('main')}
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-black/[0.05] dark:bg-white/10 text-gray-700 dark:text-gray-200 transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold text-white transition shadow-md"
                style={{ backgroundColor: accentColor }}
              >
                Salvar
              </button>
            </div>
          </form>
        )}

        {panel === 'cover' && (
          <div className="p-5 flex flex-col gap-3.5">
            <button
              type="button"
              onClick={() => setPanel('main')}
              className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white w-fit"
            >
              <ChevronLeft className="w-4 h-4" />
              Voltar
            </button>
            <h4 className="font-display font-bold text-base text-gray-900 dark:text-white">
              Alterar capa
            </h4>

            <div className="flex justify-center py-1">
              <div className={`w-16 h-22 rounded-xl bg-gradient-to-br ${selectedColor} flex items-center justify-center text-3xl shadow-xl relative overflow-hidden`}>
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-white/25" />
                {selectedEmoji}
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {emojis.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setSelectedEmoji(em)}
                  className={`p-2 rounded-xl text-lg transition ${
                    selectedEmoji === em
                      ? 'bg-black/10 dark:bg-white/20 ring-1 ring-black/20 dark:ring-white/40 scale-105'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/5'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {gradients.map((grad) => (
                <button
                  key={grad}
                  type="button"
                  onClick={() => setSelectedColor(grad)}
                  className={`h-9 rounded-xl bg-gradient-to-br ${grad} transition ${
                    selectedColor === grad ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.02]' : 'opacity-85 hover:opacity-100'
                  }`}
                />
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPanel('main')}
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-black/[0.05] dark:bg-white/10 text-gray-700 dark:text-gray-200 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCoverSubmit}
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold text-white transition shadow-md"
                style={{ backgroundColor: accentColor }}
              >
                Aplicar
              </button>
            </div>
          </div>
        )}

        {panel === 'collection' && (
          <div className="p-5 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setPanel('main')}
              className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white w-fit"
            >
              <ChevronLeft className="w-4 h-4" />
              Voltar
            </button>
            <h4 className="font-display font-bold text-base text-gray-900 dark:text-white">
              Mover para coleção
            </h4>
            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto no-scrollbar">
              {collections.map((col) => {
                const active = book.collection === col;
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      onMoveToCollection(col);
                      setPanel('main');
                    }}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-medium transition ${
                      active
                        ? 'bg-black/[0.08] dark:bg-white/15 text-gray-900 dark:text-white'
                        : 'bg-black/[0.03] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/10 text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    <span>{col}</span>
                    {active && <Check className="w-4 h-4" style={{ color: accentColor }} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {panel === 'delete' && (
          <div className="p-5 flex flex-col gap-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-red-500 dark:text-red-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-display font-bold text-base text-gray-900 dark:text-white">
                Excluir livro?
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                "{book.title}" será removido da sua biblioteca.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPanel('main')}
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-black/[0.05] dark:bg-white/10 text-gray-700 dark:text-gray-200 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
                className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-red-500 hover:bg-red-600 text-white transition shadow-md active:scale-95"
              >
                Excluir
              </button>
            </div>
          </div>
        )}

        {panel === 'main' && (
          <div className="p-4 flex flex-col gap-3">
            {/* Primary Quick Actions */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => { onOpen(); onClose(); }}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl text-white font-semibold text-xs shadow-md active:scale-95 transition"
                style={{ backgroundColor: accentColor }}
              >
                <BookOpen className="w-4 h-4" />
                <span>Abrir</span>
              </button>

              <button
                type="button"
                onClick={() => { onContinue(); onClose(); }}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-black/[0.05] dark:bg-white/10 hover:bg-black/[0.08] dark:hover:bg-white/15 text-gray-900 dark:text-white font-semibold text-xs active:scale-95 transition"
              >
                <Play className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                <span>Continuar</span>
              </button>

              <button
                type="button"
                onClick={() => { onTTS(); onClose(); }}
                className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-black/[0.05] dark:bg-white/10 hover:bg-black/[0.08] dark:hover:bg-white/15 text-gray-900 dark:text-white font-semibold text-xs active:scale-95 transition"
              >
                <Headphones className="w-4 h-4 text-purple-500 dark:text-purple-400" />
                <span>Ouvir</span>
              </button>
            </div>

            {/* Pin & Favorite Toggle Row */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { onTogglePin(); onClose(); }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs font-semibold transition border active:scale-95 ${
                  book.isPinned
                    ? 'text-white border-transparent shadow-sm'
                    : 'bg-black/[0.04] dark:bg-white/5 border-black/[0.06] dark:border-white/10 text-gray-800 dark:text-gray-200 hover:bg-black/[0.07] dark:hover:bg-white/10'
                }`}
                style={book.isPinned ? { backgroundColor: accentColor } : undefined}
              >
                {book.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                <span>{book.isPinned ? 'Desafixar' : 'Fixar no topo'}</span>
              </button>

              <button
                type="button"
                onClick={() => { onToggleFavorite(); onClose(); }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs font-semibold transition border active:scale-95 ${
                  book.isFavorite
                    ? 'bg-red-500/15 text-red-500 dark:text-red-400 border-red-500/25'
                    : 'bg-black/[0.04] dark:bg-white/5 border-black/[0.06] dark:border-white/10 text-gray-800 dark:text-gray-200 hover:bg-black/[0.07] dark:hover:bg-white/10'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${book.isFavorite ? 'fill-current' : ''}`} />
                <span>{book.isFavorite ? 'Favoritado' : 'Favoritar'}</span>
              </button>
            </div>

            {/* Grouped Settings Rows */}
            <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.05]">
              {[
                { label: 'Renomear', icon: Edit2, color: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', action: () => setPanel('rename'), chevron: true },
                { label: 'Alterar capa', icon: ImageIcon, color: 'bg-sky-500/15 text-sky-600 dark:text-sky-400', action: () => setPanel('cover'), chevron: true },
                { label: 'Coleção', icon: FolderInput, color: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400', action: () => setPanel('collection'), chevron: true, meta: book.collection },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={row.action}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                  >
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 ${row.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-medium text-gray-800 dark:text-gray-100 flex-1">
                      {row.label}
                    </span>
                    {row.meta && (
                      <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[90px]">
                        {row.meta}
                      </span>
                    )}
                    {row.chevron && <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.05]">
              {[
                { label: 'Compartilhar', icon: Share2, color: 'bg-blue-500/15 text-blue-600 dark:text-blue-400', action: () => { onShare(); onClose(); } },
                { label: 'Exportar JSON', icon: Download, color: 'bg-orange-500/15 text-orange-600 dark:text-orange-400', action: () => { onExport(); onClose(); } },
                { label: 'Detalhes', icon: Info, color: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400', action: () => { onViewInfo(); onClose(); } },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={row.action}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition text-left"
                  >
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 ${row.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-medium text-gray-800 dark:text-gray-100 flex-1">
                      {row.label}
                    </span>
                  </button>
                );
              })}

              {/* Destructive Action directly below Detalhes */}
              <button
                type="button"
                onClick={() => setPanel('delete')}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-red-500/10 transition text-left"
              >
                <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 bg-red-500/15 text-red-600 dark:text-red-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-semibold text-red-600 dark:text-red-400 flex-1">
                  Excluir livro
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
