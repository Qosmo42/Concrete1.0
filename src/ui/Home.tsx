import { useEffect, useRef } from 'preact/hooks';
import QRCode from 'qrcode';
import { APP_NAME } from '../config';
import { CATEGORIES, categoryLabel } from '../data/categories';
import type { Card, Settings } from '../types';
import {
  homeFeaturedCards,
  homeFeaturedTitle,
  maskedCardNumber,
  monogramFor,
  resolveCardBrand,
  resolveCardColor
} from '../lib/cards';
import { byName, searchCards } from '../lib/search';
import { cardGradient, contrastText, plural } from '../lib/utils';
import { BrandPattern } from './BrandPattern';
import { Icon } from './Icon';

interface HomeProps {
  cards: Card[];
  settings: Settings;
  query: string;
  collapsed: string[];
  onQuery: (query: string) => void;
  onToggleCollapsed: (id: string) => void;
  onOpenCard: (card: Card) => void;
  onToggleFavorite: (card: Card) => void;
  onAdd: (prefillName?: string) => void;
  onOpenSettings: () => void;
  onAddDemo?: () => void;
}

export function Home({
  cards,
  settings,
  query,
  collapsed,
  onQuery,
  onToggleCollapsed,
  onOpenCard,
  onToggleFavorite,
  onAdd,
  onOpenSettings,
  onAddDemo
}: HomeProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        onQuery('');
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onQuery]);

  const toggleCollapsed = (id: string) => onToggleCollapsed(id);

  const featured = homeFeaturedCards(cards, settings, 3);
  const trimmedQuery = query.trim();
  const results = trimmedQuery ? searchCards(cards, trimmedQuery) : [];
  const groups = CATEGORIES.map((cat) => ({
    cat,
    cards: cards.filter((c) => c.category === cat.id).sort(byName)
  })).filter((g) => g.cards.length > 0);

  return (
    <div class="screen home">
      <header class="home-head">
        <div class="home-title">
          <h1>{APP_NAME}</h1>
          {cards.length > 0 && <p class="home-count">{plural(cards.length, 'карта', 'карты', 'карт')}</p>}
        </div>
        <button type="button" class="icon-btn" onClick={onOpenSettings} aria-label="Настройки">
          <Icon name="settings" size={23} />
        </button>
      </header>

      <div class="search-wrap">
        <div class="search-field">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            placeholder="Магазин или номер карты"
            aria-label="Поиск карт"
            value={query}
            onInput={(e) => onQuery((e.target as HTMLInputElement).value)}
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
          />
          {query && (
            <button
              type="button"
              class="search-clear"
              aria-label="Очистить поиск"
              onClick={() => {
                onQuery('');
                inputRef.current?.focus();
              }}
            >
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
      </div>

      {cards.length === 0 ? (
        <EmptyState onAdd={onAdd} onAddDemo={onAddDemo} />
      ) : trimmedQuery ? (
        <section class="search-results" aria-live="polite">
          {results.length > 0 ? (
            <>
              <div class="section-head">
                <h2>Найдено</h2>
                <span class="count">{results.length}</span>
              </div>
              <CardList cards={results} onOpenCard={onOpenCard} onToggleFavorite={onToggleFavorite} />
            </>
          ) : (
            <div class="no-results">
              <div class="no-results-icon" aria-hidden="true">
                <Icon name="search" size={26} />
              </div>
              <p>
                Ничего не нашлось по запросу <strong>«{trimmedQuery}»</strong>.
              </p>
              <button type="button" class="btn btn-secondary" onClick={() => onAdd(trimmedQuery)}>
                <Icon name="plus" size={18} />
                Добавить карту
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          {featured.length > 0 && (
            <section class="featured-section" aria-label={homeFeaturedTitle(settings.homeMode)}>
              <div class="section-head">
                <h2>{homeFeaturedTitle(settings.homeMode)}</h2>
                <span class="count">{featured.length}</span>
              </div>
              <div class="featured-grid" role="list">
                {featured.map((card) => (
                  <FeaturedCard
                    key={card.id}
                    card={card}
                    onOpen={() => onOpenCard(card)}
                    onToggleFavorite={() => onToggleFavorite(card)}
                  />
                ))}
              </div>
            </section>
          )}

          {groups.map(({ cat, cards: list }) => {
            const isCollapsed = collapsed.includes(cat.id);
            return (
              <section class="category-section" key={cat.id}>
                <button
                  type="button"
                  class="section-head section-toggle"
                  onClick={() => toggleCollapsed(cat.id)}
                  aria-expanded={!isCollapsed}
                >
                  <h2>{cat.label}</h2>
                  <span class="count">{list.length}</span>
                  <span class={`chevron ${isCollapsed ? 'is-collapsed' : ''}`} aria-hidden="true">
                    <Icon name="chevron-down" size={18} />
                  </span>
                </button>
                {!isCollapsed && (
                  <CardList cards={list} onOpenCard={onOpenCard} onToggleFavorite={onToggleFavorite} />
                )}
              </section>
            );
          })}
        </>
      )}

      <button type="button" class="fab" onClick={() => onAdd()} aria-label="Добавить карту">
        <Icon name="plus" size={26} />
      </button>
    </div>
  );
}

function CardList({
  cards,
  onOpenCard,
  onToggleFavorite
}: {
  cards: Card[];
  onOpenCard: (card: Card) => void;
  onToggleFavorite: (card: Card) => void;
}) {
  return (
    <div class="card-list">
      {cards.map((card) => (
        <CardRow key={card.id} card={card} onOpen={() => onOpenCard(card)} onToggleFavorite={() => onToggleFavorite(card)} />
      ))}
    </div>
  );
}

function CardRow({
  card,
  onOpen,
  onToggleFavorite
}: {
  card: Card;
  onOpen: () => void;
  onToggleFavorite: () => void;
}) {
  const color = resolveCardColor(card);
  const brand = resolveCardBrand(card);
  const fg = contrastText(color);
  return (
    <div class="card-row">
      <button type="button" class="card-row-main" onClick={onOpen}>
        <span class="card-mark" style={{ background: cardGradient(color), color: fg }} aria-hidden="true">
          <BrandPattern brand={brand} opacity={0.3} />
          <span class="card-mark-text">{monogramFor(card)}</span>
        </span>
        <span class="card-row-text">
          <span class="card-row-name">{card.name}</span>
          <span class="card-row-sub">
            {categoryLabel(card.category)} · {maskedCardNumber(card)}
          </span>
        </span>
      </button>
      <button
        type="button"
        class={`star-btn ${card.favorite ? 'is-fav' : ''}`}
        onClick={onToggleFavorite}
        aria-label={card.favorite ? `Убрать «${card.name}» из избранного` : `Добавить «${card.name}» в избранное`}
        aria-pressed={card.favorite}
      >
        <Icon name="star" size={20} filled={card.favorite} />
      </button>
    </div>
  );
}

function FeaturedCard({
  card,
  onOpen,
  onToggleFavorite
}: {
  card: Card;
  onOpen: () => void;
  onToggleFavorite: () => void;
}) {
  const color = resolveCardColor(card);
  const brand = resolveCardBrand(card);
  const fg = contrastText(color);
  const isQr = card.code.sym === 'qr';
  return (
    <div class="featured-card" role="listitem" style={{ background: cardGradient(color), color: fg }}>
      <BrandPattern brand={brand} opacity={0.26} />
      <button type="button" class="featured-open" onClick={onOpen} aria-label={`Открыть карту ${card.name}`}>
        <span class="featured-head">
          <span class="featured-mark" aria-hidden="true">
            {monogramFor(card)}
          </span>
          <span class="featured-info">
            <span class="featured-name">{card.name}</span>
            <span class="featured-sub">{categoryLabel(card.category)}</span>
          </span>
        </span>
        <span class="featured-foot">
          <span class="featured-meta">
            <span class="featured-chip" aria-hidden="true" />
            <span class="featured-number">{maskedCardNumber(card)}</span>
          </span>
          {isQr ? (
            <QrThumb value={card.code.value} />
          ) : (
            <span class="featured-open-icon" aria-hidden="true">
              <Icon name="chevron-right" size={18} />
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        class="featured-star"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        aria-label={card.favorite ? `Убрать «${card.name}» из избранного` : `Добавить «${card.name}» в избранное`}
        aria-pressed={card.favorite}
      >
        <Icon name="star" size={16} filled={card.favorite} />
      </button>
    </div>
  );
}

/** Миниатюра QR на главной: только для карт с QR-кодом, сам код открывается в карточке. */
function QrThumb({ value }: { value: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    QRCode.toCanvas(canvas, value, {
      width: 112,
      margin: 0,
      errorCorrectionLevel: 'L',
      color: { dark: '#111114', light: '#ffffff' }
    }).catch((e) => {
      if (!cancelled) console.warn('Не удалось построить миниатюру QR-кода', e);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);
  return (
    <span class="featured-qr" aria-hidden="true">
      <canvas ref={canvasRef} width={112} height={112} />
    </span>
  );
}

function EmptyState({ onAdd, onAddDemo }: { onAdd: (prefillName?: string) => void; onAddDemo?: () => void }) {
  return (
    <div class="empty">
      <div class="empty-art" aria-hidden="true">
        <span class="empty-card c1" />
        <span class="empty-card c2" />
        <span class="empty-card c3">
          <Icon name="barcode" size={30} />
        </span>
      </div>
      <h2>Добавьте первую карту</h2>
      <p>
        Отсканируйте штрих-код или QR, загрузите фото либо введите номер вручную. Карты будут работать
        без интернета.
      </p>
      <button type="button" class="btn btn-primary" onClick={() => onAdd()}>
        <Icon name="plus" size={18} />
        Добавить карту
      </button>
      {onAddDemo && (
        <button type="button" class="link-btn" onClick={onAddDemo}>
          Загрузить демо-карты для примера
        </button>
      )}
    </div>
  );
}
