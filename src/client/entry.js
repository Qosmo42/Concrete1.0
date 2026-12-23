/**
 * Ponto de entrada do cliente empacotado pelo bundler da skill.
 * O bundle gerado registra este módulo no carregador do DSH com o
 * mesmo id do pacote e devolve inject e apply para o host.
 * @module dsh-placas-preco/client/entry
 */

import { NS, PACKAGE_NAME, PANEL_ID } from './constants.js';
import { setTranslate, t } from './i18n.js';
import { pt } from './locales.js';
import { Panel, PanelIcon } from './panel.js';
import { BundleSettings } from './settings.js';
import React from 'react';

const h = React.createElement;

/** Serviços do host de que o cliente depende. */
export const inject = ['slots', 'locale'];

/**
 * Registra dicionário e componentes nos slots do host.
 * @param {object} ctx contexto do cliente
 */
export function apply(ctx) {
  setTranslate(ctx.locale.bind(NS));
  ctx.effect(() => ctx.locale.register(NS, { pt }), 'placas-preco: dicionários');
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: PANEL_ID, order: 30, locale: NS, label: () => t('panel') },
      PanelIcon,
    ),
  );
  ctx.slots.inject('main', () =>
    ctx.slots.register(
      { name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ appCtx: ctx }) },
      Panel,
    ),
  );
  ctx.slots.inject('plugins.bundle.config', () =>
    ctx.slots.register(
      { name: 'plugins.bundle.config', key: PACKAGE_NAME, locale: NS },
      (props) => h(BundleSettings, { ...(props || {}), ctx }),
    ),
  );
}
