/**
 * Cartão de uma placa: menor preço, loja da oferta, menor preço já
 * visto e campo de preço alvo com destaque quando abaixo do alvo.
 * @module dsh-placas-preco/client/board-card
 */

import React from 'react';
import { Button, Input } from '@deepseek-ai/dsh-client-ui-primitives/client';

import { formatBRL, formatCollectedAt } from './api.js';
import { t } from './i18n.js';

const h = React.createElement;

/** Formata o dia `YYYY-MM-DD` da série diária como dia e mês com ano curto. @param {string} day @returns {string} */
function formatSeriesDay(day) {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(2, 4)}`;
}

/** Formata um percentual absoluto em pt-BR. @param {number} value @returns {string} */
function formatPercent(value) {
  const text = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  return `${text}%`;
}

/** Converte os pontos diários em pontos de linha no espaço 100 por 32 do mini gráfico. @param {{ cents: number }[]} series @returns {string} */
function sparklinePoints(series) {
  const values = series.map((point) => point.cents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return series
    .map((point, index) => {
      const x = series.length > 1 ? (index / (series.length - 1)) * 100 : 50;
      const y = max === min ? 16 : 28 - ((point.cents - min) / (max - min)) * 24;
      return `${Number(x.toFixed(1))},${Number(y.toFixed(1))}`;
    })
    .join(' ');
}

/**
 * @param {object} board
 * @param {object} summary dados derivados da placa
 * @param {object} actions
 * @returns {object}
 */
export function BoardCard(board, summary, actions) {
  const { best, target, draft, msg, storesById, boardOffers = [], series = [], expanded = false } = summary;
  const bestStore = best ? storesById.get(best.storeId) : undefined;
  const bestPrice = best ? best.pixCentavos ?? best.cardCentavos : null;
  const below = target !== null && bestPrice !== null && bestPrice < target;
  const children = [
    h('div', { key: 'head', style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
      h('span', { style: { fontWeight: 600, fontSize: 15 } }, board.nome),
      below ? h('span', { style: { color: 'var(--dsw-alias-state-business-primary)', fontWeight: 700, fontSize: 12 } }, t('belowTarget')) : null,
    ),
    h('div', { key: 'make', style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, marginTop: 2 } }, board.fabricante),
  ];
  if (best) {
    children.push(
      h('div', { key: 'price', style: { marginTop: 8 } },
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, marginRight: 8 } },
          best.pixCentavos !== null && best.pixCentavos !== undefined ? t('pixPrice') : t('cardPrice')),
        h('span', { style: { fontSize: 20, fontWeight: 700 } }, formatBRL(bestPrice)),
      ),
    );
    if (best.pixCentavos !== null && best.pixCentavos !== undefined && best.cardCentavos !== null && best.cardCentavos !== undefined && best.cardCentavos !== best.pixCentavos) {
      children.push(h('div', { key: 'card', style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, `${t('cardPrice')}: ${formatBRL(best.cardCentavos)}`));
    }
    const storeLine = [
      bestStore ? bestStore.nome : best.storeId,
      best.sellerName && best.sellerName !== (bestStore ? bestStore.nome : '') ? best.sellerName : '',
      best.via === 'browser' ? t('viaBrowser') : best.via === 'api' ? t('viaApi') : t('viaDirect'),
    ].filter(Boolean).join(' · ');
    children.push(h('div', { key: 'store', style: { fontSize: 13, marginTop: 4 } }, storeLine));
    if (best.url) {
      children.push(h('a', { key: 'link', href: best.url, target: '_blank', rel: 'noreferrer', style: { fontSize: 13 } }, t('viewOffer')));
    }
  } else {
    children.push(h('div', { key: 'empty', style: { marginTop: 8, color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, t('noOffer')));
  }
  if (summary.lowestSeen !== null) {
    children.push(h('div', { key: 'lowest', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 6 } }, `${t('lowestSeen')}: ${formatBRL(summary.lowestSeen)}`));
  }
  const offersRegionId = `placas-offers-${board.id}`;
  if (boardOffers.length > 0) {
    children.push(
      h('div', { key: 'offersToggle', style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 } },
        h(Button, {
          variant: 'ghost',
          'aria-expanded': expanded,
          'aria-controls': offersRegionId,
          onClick: () => actions.onToggleOffer(board.id),
        }, expanded ? t('hideOffers') : t('showOffers')),
        h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, String(boardOffers.length)),
      ),
    );
    if (expanded) {
      const rows = boardOffers.map((offer, index) => {
        const store = storesById.get(offer.storeId);
        const price = offer.pixCentavos ?? offer.cardCentavos;
        const storeLabel = [
          store ? store.nome : offer.storeId,
          offer.sellerName && offer.sellerName !== (store ? store.nome : '') ? offer.sellerName : '',
          offer.via === 'browser' ? t('viaBrowser') : offer.via === 'api' ? t('viaApi') : t('viaDirect'),
        ].filter(Boolean).join(' · ');
        const dateLabel = formatCollectedAt(offer.collectedAt);
        return h('div', {
          key: `${offer.storeId}-${index}`,
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            padding: '6px 0',
            borderTop: index > 0 ? '1px solid var(--dsw-alias-border-l1)' : undefined,
          },
        },
          h('div', null,
            h('div', { style: { fontSize: 13 } }, storeLabel),
            dateLabel ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, dateLabel) : null,
          ),
          h('div', { style: { textAlign: 'right' } },
            h('div', { style: { fontSize: 13 } },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, marginRight: 6 } },
                offer.pixCentavos !== null && offer.pixCentavos !== undefined ? t('pixPrice') : t('cardPrice')),
              h('strong', { style: { fontWeight: 700 } }, formatBRL(price)),
              index === 0
                ? h('span', { style: { color: 'var(--dsw-alias-state-business-primary)', fontWeight: 700, fontSize: 12, marginLeft: 6 } }, t('bestOffer'))
                : null,
            ),
            offer.url ? h('a', { href: offer.url, target: '_blank', rel: 'noreferrer', style: { fontSize: 12 } }, t('viewOffer')) : null,
          ),
        );
      });
      children.push(h('section', { key: 'offersRegion', id: offersRegionId, 'aria-label': t('allOffers'), style: { marginTop: 4 } }, rows));
    }
  }
  if (series.length >= 2) {
    const lowestPoint = series.reduce((acc, point) => (point.cents < acc.cents ? point : acc), series[0]);
    const last = series[series.length - 1];
    const variation = last.deltaCents === null || last.deltaCents === 0
      ? t('noVariation')
      : `${t('variationLabel')}: ${last.deltaCents > 0 ? '+' : '-'}${formatBRL(Math.abs(last.deltaCents))} (${formatPercent(Math.abs(last.deltaPercent ?? 0))})`;
    children.push(
      h('div', { key: 'history', style: { marginTop: 10 } },
        h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('historyTitle')),
        h('svg', {
          viewBox: '0 0 100 32',
          preserveAspectRatio: 'none',
          'aria-hidden': true,
          style: { display: 'block', width: '100%', height: 48, marginTop: 6 },
        }, h('polyline', {
          points: sparklinePoints(series),
          fill: 'none',
          stroke: 'var(--dsw-alias-state-business-primary)',
          strokeWidth: 1.5,
        })),
        h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginTop: 4 } },
          `${t('historyLowest')}: ${formatBRL(lowestPoint.cents)} (${formatSeriesDay(lowestPoint.day)}) · ${variation}`),
      ),
    );
  }
  children.push(
    h('div', { key: 'target', style: { display: 'flex', gap: 8, alignItems: 'end', marginTop: 10, flexWrap: 'wrap' } },
      h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
        t('targetLabel'),
        h(Input, {
          value: draft,
          placeholder: t('targetPlaceholder'),
          onChange: (event) => actions.onDraft(board.id, typeof event === 'string' ? event : event?.target?.value ?? ''),
          onKeyDown: (event) => {
            if (event?.key === 'Enter') {
              event.preventDefault?.();
              actions.onSave(board.id);
            }
          },
        }),
      ),
      h(Button, { onClick: () => actions.onSave(board.id), disabled: actions.saving }, t('save')),
      target !== null
        ? h(Button, { variant: 'ghost', onClick: () => actions.onClear(board.id), disabled: actions.saving }, t('clearTarget'))
        : null,
      h(Button, { variant: 'ghost', onClick: () => actions.onRefreshBoard(board.id), disabled: actions.boardBusy }, t('refreshBoard')),
    ),
  );
  if (msg?.text) {
    children.push(h('div', { key: 'msg', style: { fontSize: 12, marginTop: 6, color: msg.ok ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-state-error-primary)' } }, msg.text));
  }
  return h('section', {
    key: board.id,
    style: {
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: 12,
      padding: 14,
      background: 'var(--dsw-alias-bg-layer-1)',
      marginBottom: 10,
    },
  }, children);
}
