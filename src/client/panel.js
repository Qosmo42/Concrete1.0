/**
 * Página principal do painel de preços, na barra lateral.
 * Lê o estado salvo ao abrir e só busca preços quando o usuário
 * aperta atualizar. A raiz rola por dentro porque o conteúdo é
 * maior que a altura da janela.
 * @module dsh-placas-preco/client/panel
 */

import React from 'react';
import { Button, IconRefreshOutlineRegular, IconSettingsOutlineRegular, Input, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client';

import { api, centsToInput, dailyLowestSeries, formatCollectedAt, inputToCents, inputValue, offersForBoard } from './api.js';
import { BoardCard } from './board-card.js';
import { PACKAGE_NAME } from './constants.js';
import { t } from './i18n.js';

const h = React.createElement;
const { useCallback, useEffect, useMemo, useState } = React;
const RefreshIcon = IconRefreshOutlineRegular || IconSettingsOutlineRegular;

/** Desenha o ícone da placa mãe usado na barra lateral. */
export function PanelIcon() {
  return h(
    'svg',
    { viewBox: '0 0 64 64', width: 22, height: 22, 'aria-hidden': true, style: { display: 'block' } },
    h('rect', { x: 6, y: 10, width: 52, height: 44, rx: 4, fill: 'none', stroke: 'currentColor', strokeWidth: 3 }),
    h('rect', { x: 14, y: 18, width: 18, height: 12, fill: 'none', stroke: 'currentColor', strokeWidth: 3 }),
    h('path', { d: 'M40 18h10M14 42h36M14 48h24', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' }),
  );
}

/** Rota para as configurações do pacote, sem lançar quando indisponível. @param {object} ctx @returns {boolean} */
function openSettings(ctx) {
  try {
    const navigation = ctx && typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : undefined;
    if (!navigation || typeof navigation.openBundle !== 'function') return false;
    if (navigation.openBundle(PACKAGE_NAME) === false) return false;
    const started = Date.now();
    const step = () => {
      const root = document.querySelector('[data-plugin-settings]');
      if (root) {
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (Date.now() - started < 3000) setTimeout(step, 150);
    };
    setTimeout(step, 200);
    return true;
  } catch {
    return false;
  }
}

/** Página do painel com cartões por placa e estado das lojas. @param {object} props @returns {object} */
export function Panel(props) {
  const appCtx = props?.appCtx;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [refreshingBoardId, setRefreshingBoardId] = useState(null);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState({});
  const [messages, setMessages] = useState({});
  const [expanded, setExpanded] = useState({});
  const [settingsMsg, setSettingsMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const state = await api('/state');
      setData(state);
      setError('');
      setDrafts((current) => {
        const next = { ...current };
        for (const board of state.boards ?? []) {
          if (next[board.id] === undefined) {
            const target = state.targets?.[board.id];
            next[board.id] = target ? centsToInput(target) : '';
          }
        }
        return next;
      });
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      await api('/refresh', { method: 'POST', body: {} });
      await load();
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    } finally {
      setBusy(false);
    }
  }, [load]);

  const refreshBoard = useCallback(async (boardId) => {
    setRefreshingBoardId(boardId);
    try {
      await api('/refresh-board', { method: 'POST', body: { boardId } });
      await load();
      setMessages((current) => ({ ...current, [boardId]: { text: t('boardRefreshed'), ok: true } }));
    } catch (caught) {
      setMessages((current) => ({ ...current, [boardId]: { text: caught?.message ?? t('loadError'), ok: false } }));
    } finally {
      setRefreshingBoardId(null);
    }
  }, [load]);

  const saveTarget = useCallback(async (boardId, clear) => {
    const cents = clear ? null : inputToCents(drafts[boardId] ?? '');
    if (cents === undefined) {
      setMessages((current) => ({ ...current, [boardId]: { text: t('invalidTarget'), ok: false } }));
      return;
    }
    setSavingTarget(true);
    try {
      await api('/target', { method: 'POST', body: { boardId, centavos: cents } });
      setMessages((current) => ({
        ...current,
        [boardId]: { text: cents === null ? t('targetCleared') : t('targetSaved'), ok: true },
      }));
      setDrafts((current) => ({ ...current, [boardId]: cents === null ? '' : centsToInput(cents) }));
      await load();
    } catch (caught) {
      setMessages((current) => ({ ...current, [boardId]: { text: caught?.message ?? t('loadError'), ok: false } }));
    } finally {
      setSavingTarget(false);
    }
  }, [drafts, load]);

  const summaries = useMemo(() => {
    if (!data) return [];
    const storesById = new Map((data.stores ?? []).map((store) => [store.id, store]));
    const byBoard = new Map();
    for (const offer of data.offers ?? []) {
      const current = byBoard.get(offer.boardId);
      const price = offer.pixCentavos ?? offer.cardCentavos;
      const currentPrice = current ? current.pixCentavos ?? current.cardCentavos : null;
      if (!current || (price !== null && currentPrice !== null && price < currentPrice)) {
        byBoard.set(offer.boardId, offer);
      }
    }
    const lowestByBoard = new Map();
    for (const item of data.history ?? []) {
      const current = lowestByBoard.get(item.boardId);
      if (current === undefined || item.pixCentavos < current) lowestByBoard.set(item.boardId, item.pixCentavos);
    }
    const needle = query.trim().toLowerCase();
    return (data.boards ?? [])
      .filter((board) => needle === '' || board.nome.toLowerCase().includes(needle))
      .map((board) => {
        const best = byBoard.get(board.id) ?? null;
        return {
          board,
          best,
          target: data.targets?.[board.id] ?? null,
          draft: drafts[board.id] ?? '',
          msg: messages[board.id] ?? null,
          lowestSeen: lowestByBoard.get(board.id) ?? null,
          boardOffers: offersForBoard(data.offers ?? [], board.id),
          series: dailyLowestSeries(data.history ?? [], board.id, 30),
          expanded: Boolean(expanded[board.id]),
          storesById,
          price: best ? best.pixCentavos ?? best.cardCentavos : null,
        };
      })
      .sort((a, b) => {
        if (a.price !== null && b.price !== null) return a.price - b.price;
        if (a.price !== null) return -1;
        if (b.price !== null) return 1;
        return a.board.nome.localeCompare(b.board.nome);
      });
  }, [data, drafts, messages, expanded, query]);

  const headerActions = h(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 } },
    h(Tooltip, { label: busy ? t('refreshing') : t('refresh'), side: 'bottom' },
      h(Button, {
        variant: 'ghost',
        'aria-label': busy ? t('refreshing') : t('refresh'),
        disabled: busy,
        icon: h(RefreshIcon, { size: 18 }),
        onClick: () => void refresh(),
      }),
    ),
    h(Tooltip, { label: t('openSettings'), side: 'bottom' },
      h(Button, {
        variant: 'ghost',
        'aria-label': t('openSettings'),
        'data-plugin-settings-shortcut': true,
        icon: h(IconSettingsOutlineRegular, { size: 18 }),
        onClick: () => {
          if (!openSettings(appCtx)) setSettingsMsg(t('settingsUnavailable'));
        },
      }),
    ),
  );

  const children = [
    h('div', { key: 'header', style: { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' } },
      h('div', null,
        h('h1', { style: { fontSize: 18, margin: '0 0 4px' } }, t('title')),
        h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, t('subtitle')),
      ),
      headerActions,
    ),
  ];
  if (settingsMsg) {
    children.push(h('p', { key: 'settingsmsg', role: 'status', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 13 } }, settingsMsg));
  }
  if (busy) {
    children.push(h('p', { key: 'busy', role: 'status', style: { fontSize: 13 } }, t('collectingHint')));
  }
  if (error) {
    children.push(
      h('div', { key: 'error', role: 'alert', style: { marginTop: 10 } },
        h('span', { style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 13 } }, `${t('loadError')} ${error}`),
        h(Button, { variant: 'ghost', onClick: () => void load(), style: { marginLeft: 8 } }, t('retry')),
      ),
    );
  }
  if (!data && !error) {
    children.push(h('p', { key: 'loading', style: { marginTop: 16 } }, t('loading')));
  }
  if (data) {
    children.push(
      h('div', { key: 'search', style: { marginTop: 14, marginBottom: 12 } },
        h(Input, {
          value: query,
          placeholder: t('searchPlaceholder'),
          'aria-label': t('searchPlaceholder'),
          onChange: (event) => setQuery(inputValue(event)),
        }),
      ),
    );
    if ((data.offers ?? []).length === 0 && Object.keys(data.storeStatus ?? {}).length === 0) {
      children.push(h('p', { key: 'norun', style: { fontSize: 13 } }, t('noRunYet')));
    }
    for (const summary of summaries) {
      children.push(BoardCard(summary.board, summary, {
        saving: savingTarget,
        boardBusy: busy || refreshingBoardId !== null,
        onRefreshBoard: (boardId) => void refreshBoard(boardId),
        onToggleOffer: (boardId) => setExpanded((current) => ({ ...current, [boardId]: !current[boardId] })),
        onDraft: (boardId, value) => setDrafts((current) => ({ ...current, [boardId]: value })),
        onSave: (boardId) => void saveTarget(boardId, false),
        onClear: (boardId) => void saveTarget(boardId, true),
      }));
    }
    const lastGoodByStore = new Map();
    for (const item of data.history ?? []) {
      const current = lastGoodByStore.get(item.storeId);
      if (!current || String(item.at) > current) lastGoodByStore.set(item.storeId, item.at);
    }
    const storeRows = (data.stores ?? []).map((store) => {
      const status = data.storeStatus?.[store.id];
      const label =
        store.id === 'mercadolivre' && status?.status === 'blocked'
          ? `${store.nome}: ${t('statusBlocked')}. ${t('blockedApiV2')}`
          : `${store.nome}: ${
              status?.status === 'ok'
                ? `${t('statusOk')} (${status.via === 'api' ? t('viaApi') : status.via === 'browser' ? t('viaBrowser') : t('viaDirect')})`
                : status?.status === 'blocked'
                  ? t('statusBlocked')
                  : status?.status === 'error'
                    ? `${t('statusError')}${status.reason ? ` (${status.reason})` : ''}${lastGoodByStore.get(store.id) ? ` · ${t('lastGoodAt')} ${formatCollectedAt(lastGoodByStore.get(store.id))}` : ''}`
                    : status?.status === 'empty'
                      ? t('statusEmpty')
                      : t('noRunYet')
            }`;
      return h('div', { key: store.id, style: { fontSize: 13, padding: '3px 0' } }, label);
    });
    children.push(
      h('section', { key: 'stores', style: { marginTop: 16 } },
        h('h2', { style: { fontSize: 14, margin: '0 0 6px' } }, t('storeStates')),
        storeRows,
      ),
    );
  }
  return h('main', {
    style: {
      padding: 16,
      color: 'var(--dsw-alias-label-primary)',
      background: 'var(--dsw-alias-bg-base)',
      height: '100%',
      maxHeight: '100%',
      overflowY: 'auto',
      boxSizing: 'border-box',
    },
  }, children);
}
