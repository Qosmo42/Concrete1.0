/**
 * Página de configurações do pacote, com abas por assunto.
 *
 * Coleta reúne tempos limite, caminho do navegador e concorrência.
 * Opções concentra o interruptor independente de fallback pelo
 * navegador. Lojas usa o seletor múltiplo com busca para as lojas
 * ativas. Mercado Livre guarda as credenciais do aplicativo no cofre
 * do DSH pelas rotas próprias e nunca expõe os valores na tela.
 *
 * @module dsh-placas-preco/client/settings
 */

import React from 'react';
import { Button, Checkbox, Input, SegmentedTabs, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client';

import { api, inputValue } from './api.js';
import { REDIRECT_URI } from './constants.js';
import { t } from './i18n.js';
import { createSearchableMultiSelect } from './searchable-multi-select.js';

const h = React.createElement;
const { useCallback, useEffect, useState } = React;
const SearchableMultiSelect = createSearchableMultiSelect({ React, Input, Checkbox, Button });

/**
 * Campo rotulado com ajuda opcional abaixo do controle.
 * @param {string} label
 * @param {string|null} hint
 * @param {object} control
 * @returns {object}
 */
function Field(label, hint, control) {
  return h('label', { style: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, marginBottom: 14 } },
    h('span', { style: { fontWeight: 600 } }, label),
    control,
    hint ? h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, hint) : null,
  );
}

/** Formulário de configurações do pacote. @param {object} props @returns {object} */
export function BundleSettings(props) {
  const [form, setForm] = useState(null);
  const [stores, setStores] = useState([]);
  const [checked, setChecked] = useState({});
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState('coleta');
  const [mlStatus, setMlStatus] = useState(null);
  const [mlClientId, setMlClientId] = useState('');
  const [mlClientSecret, setMlClientSecret] = useState('');
  const [mlCode, setMlCode] = useState('');
  const [mlMsg, setMlMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const config = await api('/config');
      setForm({
        timeoutDirectSegundos: config.timeoutDirectSegundos ?? 15,
        timeoutBrowserSegundos: config.timeoutBrowserSegundos ?? 60,
        concorrencia: config.concorrencia ?? 3,
        chromiumPath: config.chromiumPath ?? '',
        usarNavegador: config.usarNavegador !== false,
      });
      setStores(config.stores ?? []);
      const active = Array.isArray(config.lojasAtivas) && config.lojasAtivas.length > 0 ? new Set(config.lojasAtivas) : null;
      const next = {};
      for (const store of config.stores ?? []) {
        next[store.id] = active === null ? true : active.has(store.id);
      }
      setChecked(next);
      try {
        setMlStatus(await api('/mercadolivre/status'));
      } catch {
        setMlStatus(null);
      }
      setError('');
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveMlApp = useCallback(async () => {
    try {
      await api('/mercadolivre/credentials', { method: 'POST', body: { clientId: mlClientId, clientSecret: mlClientSecret } });
      setMlClientSecret('');
      setMlMsg(t('mlSavedApp'));
      setMlStatus(await api('/mercadolivre/status'));
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    }
  }, [mlClientId, mlClientSecret]);

  const exchangeMl = useCallback(async () => {
    try {
      await api('/mercadolivre/exchange', { method: 'POST', body: { code: mlCode } });
      setMlCode('');
      setMlStatus(await api('/mercadolivre/status'));
      setMlMsg(t('mlConnected'));
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    }
  }, [mlCode]);

  const mlAuthUrl = mlClientId.trim() !== ''
    ? `https://auth.mercadolivre.com.br/oauth?response_type=code&client_id=${encodeURIComponent(mlClientId.trim())}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`
    : null;

  const save = useCallback(async () => {
    if (!form) return;
    try {
      await api('/config', {
        method: 'POST',
        body: {
          timeoutDirectSegundos: Number(form.timeoutDirectSegundos),
          timeoutBrowserSegundos: Number(form.timeoutBrowserSegundos),
          concorrencia: Number(form.concorrencia),
          chromiumPath: form.chromiumPath,
          usarNavegador: form.usarNavegador === true,
          lojasAtivas: Object.keys(checked).filter((id) => checked[id]),
        },
      });
      setMsg(t('settingsSaved'));
      setError('');
    } catch (caught) {
      setError(caught?.message ?? t('loadError'));
    }
  }, [checked, form]);

  const tabItems = [
    { value: 'coleta', label: t('tabColeta'), id: 'placas-settings-tab-coleta', panelId: 'placas-settings-panel-coleta' },
    { value: 'opcoes', label: t('tabOpcoes'), id: 'placas-settings-tab-opcoes', panelId: 'placas-settings-panel-opcoes' },
    { value: 'lojas', label: t('tabLojas'), id: 'placas-settings-tab-lojas', panelId: 'placas-settings-panel-lojas' },
    { value: 'mercadolivre', label: t('tabMercadoLivre'), id: 'placas-settings-tab-mercadolivre', panelId: 'placas-settings-panel-mercadolivre' },
  ];
  const activeTab = tabItems.find((item) => item.value === tab) ?? tabItems[0];
  const selectedStoreIds = Object.keys(checked).filter((id) => checked[id]);

  function panelFor(content) {
    return h('div', {
      role: 'tabpanel',
      id: activeTab.panelId,
      'aria-labelledby': activeTab.id,
      style: { marginTop: 14 },
    }, content);
  }

  function coletaPanel() {
    return panelFor([
      Field(t('timeoutDirect'), null, h(Input, {
        value: String(form.timeoutDirectSegundos),
        onChange: (event) => setForm((current) => ({ ...current, timeoutDirectSegundos: inputValue(event) })),
      })),
      Field(t('timeoutBrowser'), null, h(Input, {
        value: String(form.timeoutBrowserSegundos),
        onChange: (event) => setForm((current) => ({ ...current, timeoutBrowserSegundos: inputValue(event) })),
      })),
      Field(t('concurrency'), t('concurrencyHint'), h(Input, {
        value: String(form.concorrencia),
        onChange: (event) => setForm((current) => ({ ...current, concorrencia: inputValue(event) })),
      })),
      Field(t('chromiumPath'), t('chromiumHint'), h(Input, {
        value: form.chromiumPath,
        placeholder: '/root/.cache/ms-playwright/.../chrome',
        onChange: (event) => setForm((current) => ({ ...current, chromiumPath: inputValue(event) })),
      })),
    ]);
  }

  function opcoesPanel() {
    return panelFor(
      h('section', null,
        h('h3', { style: { fontSize: 13, margin: '0 0 10px' } }, t('optionsReading')),
        Field(t('allowBrowser'), t('allowBrowserHint'), h(Switch, {
          checked: form.usarNavegador === true,
          label: t('allowBrowser'),
          onChange: () => setForm((current) => ({ ...current, usarNavegador: current.usarNavegador !== true })),
        })),
      ),
    );
  }

  function lojasPanel() {
    return panelFor(
      h(SearchableMultiSelect, {
        label: t('activeStores'),
        values: selectedStoreIds,
        options: stores.map((store) => ({ value: store.id, label: store.nome })),
        onChange: (values) => {
          const next = {};
          for (const store of stores) next[store.id] = values.includes(store.id);
          setChecked(next);
        },
        summary: (selected) => t('storesSelected').replace('{count}', String(selected.length)),
        placeholder: t('allStores'),
        searchLabel: t('searchStores'),
        emptyMessage: t('noStoresMatch'),
        clearLabel: t('clearStores'),
      }),
    );
  }

  function mercadoPanel() {
    return panelFor(
      h('section', null,
        h('p', { style: { margin: '0 0 8px', fontSize: 13 } }, t('mlIntro')),
        h('p', { role: 'status', style: { margin: '0 0 8px', fontSize: 13, fontWeight: 600 } },
          mlStatus?.connected ? `${t('mlConnected')}${mlStatus.userId ? `: ${mlStatus.userId}` : ''}` : t('mlNotConnected')),
        h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4 } }, t('mlRedirectLabel')),
        h('code', { style: { display: 'block', fontSize: 12, marginBottom: 12, wordBreak: 'break-all' } }, REDIRECT_URI),
        Field(t('mlClientId'), null, h(Input, { value: mlClientId, onChange: (event) => setMlClientId(inputValue(event)) })),
        Field(t('mlClientSecret'), t('mlSecretsNote'), h(Input, { type: 'password', value: mlClientSecret, onChange: (event) => setMlClientSecret(inputValue(event)) })),
        h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 } },
          h(Button, { onClick: () => void saveMlApp() }, t('mlSaveApp')),
          mlAuthUrl ? h('a', { href: mlAuthUrl, target: '_blank', rel: 'noreferrer', style: { fontSize: 13 } }, t('mlAuthorize')) : null,
        ),
        Field(t('mlCodeLabel'), t('mlHowCode'), h(Input, { value: mlCode, placeholder: t('mlCodePlaceholder'), onChange: (event) => setMlCode(inputValue(event)) })),
        h(Button, { onClick: () => void exchangeMl() }, t('mlExchange')),
        mlMsg ? h('span', { role: 'status', style: { marginLeft: 10, fontSize: 13 } }, mlMsg) : null,
      ),
    );
  }

  const children = [
    h('h2', { key: 'title', style: { fontSize: 16, margin: '0 0 4px' } }, t('settingsTitle')),
    h('p', { key: 'subtitle', style: { margin: '0 0 16px', color: 'var(--dsw-alias-label-secondary)', fontSize: 13 } }, t('settingsSubtitle')),
  ];
  if (error) {
    children.push(h('p', { key: 'error', role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)' } }, `${t('loadError')} ${error}`));
  }
  if (!form) {
    children.push(h('p', { key: 'loading' }, t('loading')));
  } else {
    children.push(
      h('div', { key: 'form' },
        h(SegmentedTabs, {
          items: tabItems,
          value: activeTab.value,
          onChange: setTab,
          label: t('settingsCategories'),
        }),
        tab === 'coleta' ? coletaPanel() : tab === 'opcoes' ? opcoesPanel() : tab === 'lojas' ? lojasPanel() : mercadoPanel(),
        h('div', { key: 'save-row', style: { marginTop: 16 } },
          h(Button, { key: 'save', onClick: () => void save() }, t('saveSettings')),
          msg ? h('span', { key: 'msg', role: 'status', style: { marginLeft: 10, fontSize: 13 } }, msg) : null,
        ),
      ),
    );
  }
  return h('div', {
    'data-plugin-settings': true,
    style: { padding: 16, color: 'var(--dsw-alias-label-primary)', maxWidth: 640 },
  }, children);
}
