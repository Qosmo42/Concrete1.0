import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Server } from 'lucide-react';
import { orchestratorApi } from '../orchestratorApi';
import type {
  CostClass,
  CredentialSource,
  DiscoveredModel,
  IntelligenceProvider,
  IntelligenceRole,
  IntelligenceSettings,
  ModelPricing,
  ProviderPreset,
  ProviderSavePayload,
  RoleModelPayload,
} from '../orchestratorTypes';
import { Orb } from './Identity';
import './SystemControls.css';
import './ConnectedAccounts.css';
import './ProvidersView.css';
import { ARCHITECT, GUIDE } from '../roleNames';

// Which provider and model each role uses. Owner-level, like Connected Accounts. Keys go to the system keyring and are
// never shown again. Deciplain sets no budgets or limits here: providers bill their users directly.

type Role = 'luna' | 'sol';
const ROLES: { role: Role; name: string; job: string }[] = [
  { role: 'luna', name: GUIDE, job: 'Conversation and coordination' },
  { role: 'sol', name: ARCHITECT, job: 'Planning, engineering and review' },
];

const COST_VIEW: Record<CostClass, { label: string; badge: string }> = {
  free: { label: 'Free', badge: 'badge-slate' },
  paid: { label: 'May charge', badge: 'badge-slate' },
  unknown: { label: 'Cost not stated', badge: 'badge-slate' },
};

const KEY_VIEW: Record<string, { label: string; badge: string }> = {
  keyring: { label: 'Key saved', badge: 'badge-green' },
  environment: { label: 'Key from environment', badge: 'badge-green' },
  not_required: { label: 'No key needed', badge: 'badge-slate' },
  not_configured: { label: 'Key needed', badge: 'badge-amber' },
  endpoint_changed: { label: 'Enter the key again for the new address', badge: 'badge-amber' },
  keyring_unavailable: { label: 'Keyring locked', badge: 'badge-amber' },
  missing: { label: 'Key needed', badge: 'badge-amber' },
};

const ADAPTER_LABEL: Record<string, string> = {
  openai_chat: 'OpenAI-compatible',
  anthropic_messages: 'Anthropic Messages',
  floodgate: 'FloodGate',
};

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

interface ProviderForm {
  provider_id: string | null;
  preset: string;
  label: string;
  adapter: 'openai_chat' | 'anthropic_messages';
  base_url: string;
  credential_source: CredentialSource;
  env_var: string;
  api_key: string;
  billing: 'provider' | 'none';
  stream_usage: boolean;
  max_tokens_field: string;
  confirm_env_key_for_address: boolean;
}

const EMPTY_FORM: ProviderForm = {
  provider_id: null,
  preset: 'custom_openai',
  label: '',
  adapter: 'openai_chat',
  base_url: '',
  credential_source: 'none',
  env_var: '',
  api_key: '',
  billing: 'provider',
  stream_usage: false,
  max_tokens_field: 'max_tokens',
  confirm_env_key_for_address: false,
};

function formFromPreset(p: ProviderPreset): ProviderForm {
  return {
    ...EMPTY_FORM,
    preset: p.preset,
    label: p.preset.startsWith('custom') ? '' : p.label,
    adapter: p.adapter,
    base_url: p.base_url,
    credential_source: p.credential_required ? 'keyring' : 'none',
    billing: p.billing,
    stream_usage: Boolean(p.options.stream_usage),
    max_tokens_field: p.options.max_tokens_field || 'max_tokens',
  };
}

function formFromProvider(p: IntelligenceProvider): ProviderForm {
  return {
    ...EMPTY_FORM,
    provider_id: p.id,
    preset: p.preset || (p.adapter === 'anthropic_messages' ? 'custom_anthropic' : 'custom_openai'),
    label: p.label,
    adapter: p.adapter === 'anthropic_messages' ? 'anthropic_messages' : 'openai_chat',
    base_url: p.base_url,
    credential_source: p.credential_source,
    env_var: p.credential_env_var || '',
    billing: p.billing,
    stream_usage: Boolean(p.options.stream_usage),
    max_tokens_field: p.options.max_tokens_field || 'max_tokens',
  };
}

interface RoleForm {
  role: Role;
  provider_id: string;
  model_id: string;
  cost_class: '' | CostClass;
  price_in: string;
  price_out: string;
  listed_pricing: ModelPricing | null;
  fb_provider: string;
  fb_model: string;
  fb_cost_class: '' | CostClass;
}

function priceText(p: ModelPricing | null): string {
  if (!p) return '';
  const who = p.source === 'provider_listed' ? 'listed by the provider' : 'entered by you';
  return `${p.input_per_mtok} / ${p.output_per_mtok} USD per million tokens in / out (${who})`;
}

export const ProvidersView: React.FC = () => {
  const [data, setData] = useState<IntelligenceSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'warn'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [providerForm, setProviderForm] = useState<ProviderForm | null>(null);
  const [roleForm, setRoleForm] = useState<RoleForm | null>(null);
  const [discovered, setDiscovered] = useState<Record<string, { models: DiscoveredModel[]; error: string | null }>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await orchestratorApi.getIntelligenceSettings());
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err, 'Could not load the provider settings.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const providersById = useMemo(() => {
    const m: Record<string, IntelligenceProvider> = {};
    (data?.providers || []).forEach((p) => {
      m[p.id] = p;
    });
    return m;
  }, [data]);

  const keyView = (p: IntelligenceProvider) => {
    const c = data?.credentials[p.id];
    if (!c) return KEY_VIEW.missing;
    if (c.usable && c.status !== 'not_required') return KEY_VIEW[c.status] || KEY_VIEW.keyring;
    if (c.status === 'not_required' || !p.credential_required) return KEY_VIEW.not_required;
    return KEY_VIEW[c.status] || KEY_VIEW.missing;
  };

  const run = async (tag: string, fn: () => Promise<void>) => {
    setBusy(tag);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err, 'That did not work.') });
    } finally {
      setBusy(null);
    }
  };

  const saveProvider = () =>
    run('provider', async () => {
      if (!providerForm) return;
      const f = providerForm;
      const payload: ProviderSavePayload = {
        provider_id: f.provider_id,
        label: f.label.trim(),
        adapter: f.adapter,
        base_url: f.base_url.trim(),
        credential_source: f.credential_source,
        env_var: f.credential_source === 'environment' ? f.env_var.trim() : null,
        api_key: f.credential_source === 'keyring' && f.api_key.trim() ? f.api_key.trim() : null,
        billing: f.billing,
        options:
          f.adapter === 'openai_chat'
            ? { stream_usage: f.stream_usage, max_tokens_field: f.max_tokens_field }
            : {},
        preset: f.preset,
        confirm_env_key_for_address: f.confirm_env_key_for_address,
      };
      const res = await orchestratorApi.saveProvider(payload);
      setData(res.settings);
      setProviderForm(null);
      setNotice({ tone: 'success', text: `${payload.label} saved.` });
    });

  const removeProvider = (id: string) =>
    run(`remove:${id}`, async () => {
      const res = await orchestratorApi.removeProvider(id);
      setData(res.settings);
      setConfirmRemove(null);
      setNotice({ tone: 'success', text: res.key_removed ? 'Provider removed, and its key deleted from the keyring.' : 'Provider removed.' });
    });

  const discover = (providerId: string) =>
    run(`discover:${providerId}`, async () => {
      const res = await orchestratorApi.discoverModels(providerId);
      setDiscovered((d) => ({ ...d, [providerId]: { models: res.models || [], error: res.ok ? null : res.error || 'The provider did not return a model list.' } }));
    });

  const startRoleEdit = (role: Role, r: IntelligenceRole) => {
    setRoleForm({
      role,
      provider_id: r.provider || data?.providers[0]?.id || '',
      model_id: r.model_id || '',
      cost_class: r.cost_class && r.cost_class !== 'unknown' && !(r.provider && providersById[r.provider]?.billing === 'none') ? r.cost_class : '',
      price_in: r.pricing?.source === 'user_entered' ? r.pricing.input_per_mtok : '',
      price_out: r.pricing?.source === 'user_entered' ? r.pricing.output_per_mtok : '',
      listed_pricing: r.pricing?.source === 'provider_listed' ? r.pricing : null,
      fb_provider: r.fallback_provider || '',
      fb_model: r.fallback_model_id || '',
      fb_cost_class: '',
    });
  };

  const saveRole = () =>
    run('role', async () => {
      if (!roleForm) return;
      const f = roleForm;
      let pricing: ModelPricing | null = null;
      if (f.price_in.trim() !== '' && f.price_out.trim() !== '') {
        pricing = { input_per_mtok: f.price_in.trim(), output_per_mtok: f.price_out.trim(), source: 'user_entered' };
      } else if (f.listed_pricing) {
        pricing = f.listed_pricing;
      }
      const model: RoleModelPayload = { model_id: f.model_id.trim(), cost_class: f.cost_class || null, pricing };
      const fallback: RoleModelPayload | null = f.fb_model.trim()
        ? { model_id: f.fb_model.trim(), provider: f.fb_provider || f.provider_id, cost_class: f.fb_cost_class || null }
        : null;
      const res = await orchestratorApi.assignRole(f.role, f.provider_id, model, fallback);
      setData(res.settings);
      setRoleForm(null);
      setNotice({ tone: 'success', text: `${f.role === 'sol' ? ARCHITECT : GUIDE} now uses ${model.model_id}.` });
    });

  const clearRole = (role: Role) =>
    run(`clear:${role}`, async () => {
      const res = await orchestratorApi.clearRole(role);
      setData(res.settings);
      setRoleForm(null);
    });

  const presets = data?.presets || [];

  const renderRoleForm = (f: RoleForm) => {
    const disc = discovered[f.provider_id];
    const prov = providersById[f.provider_id];
    return (
      <form
        className="account-connect provider-form"
        onSubmit={(e) => {
          e.preventDefault();
          void saveRole();
        }}
      >
        <label htmlFor="role-provider">Provider</label>
        <select
          id="role-provider"
          value={f.provider_id}
          onChange={(e) => setRoleForm({ ...f, provider_id: e.target.value, listed_pricing: null })}
        >
          {(data?.providers || []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <label htmlFor="role-model">Model</label>
        <div className="provider-inline">
          <input
            id="role-model"
            type="text"
            value={f.model_id}
            maxLength={200}
            placeholder="Model identifier, exactly as the provider names it"
            onChange={(e) => setRoleForm({ ...f, model_id: e.target.value, listed_pricing: null })}
          />
          {prov && prov.adapter !== 'floodgate' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy !== null}
              onClick={() => void discover(f.provider_id)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {busy === `discover:${f.provider_id}` ? 'Asking…' : 'Discover models'}
            </button>
          )}
        </div>
        {disc?.error && <p className="system-control-note">{disc.error} You can still type the model identifier.</p>}
        {disc && disc.models.length > 0 && (
          <select
            aria-label="Models listed by the provider"
            value=""
            onChange={(e) => {
              const m = disc.models.find((x) => x.model_id === e.target.value);
              if (m) setRoleForm({ ...f, model_id: m.model_id, listed_pricing: m.pricing });
            }}
          >
            <option value="">Choose from {disc.models.length} listed models…</option>
            {disc.models.map((m) => (
              <option key={m.model_id} value={m.model_id}>
                {m.display_name ? `${m.display_name} — ${m.model_id}` : m.model_id}
              </option>
            ))}
          </select>
        )}
        {f.listed_pricing && <p className="system-control-note">{priceText(f.listed_pricing)}</p>}
        {prov?.billing === 'none' ? (
          <p className="system-control-note">You said this provider never charges, so this model counts as free.</p>
        ) : (
          <>
            <label htmlFor="role-cost">Cost of this model</label>
            <select
              id="role-cost"
              value={f.cost_class}
              onChange={(e) => setRoleForm({ ...f, cost_class: e.target.value as RoleForm['cost_class'] })}
            >
              <option value="">Not stated</option>
              <option value="free">Free (for example a free model or free tier)</option>
              <option value="paid">May charge</option>
            </select>
            <details className="tech-details">
              <summary>Prices for cost estimates (optional)</summary>
              <div className="tech-details-body provider-inline">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Input price, USD per million tokens"
                  placeholder="Input, USD per 1M tokens"
                  value={f.price_in}
                  onChange={(e) => setRoleForm({ ...f, price_in: e.target.value })}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Output price, USD per million tokens"
                  placeholder="Output, USD per 1M tokens"
                  value={f.price_out}
                  onChange={(e) => setRoleForm({ ...f, price_out: e.target.value })}
                />
              </div>
            </details>
          </>
        )}
        <details className="tech-details">
          <summary>Fallback model (optional)</summary>
          <div className="tech-details-body account-connect">
            <p className="system-control-note">
              Used only when the main model fails. A free model never falls back to one that may charge.
            </p>
            <select
              aria-label="Fallback provider"
              value={f.fb_provider || f.provider_id}
              onChange={(e) => setRoleForm({ ...f, fb_provider: e.target.value })}
            >
              {(data?.providers || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Fallback model"
              placeholder="Fallback model identifier (leave empty for none)"
              value={f.fb_model}
              onChange={(e) => setRoleForm({ ...f, fb_model: e.target.value })}
            />
            <select
              aria-label="Cost of the fallback model"
              value={f.fb_cost_class}
              onChange={(e) => setRoleForm({ ...f, fb_cost_class: e.target.value as RoleForm['fb_cost_class'] })}
            >
              <option value="">Cost not stated</option>
              <option value="free">Free</option>
              <option value="paid">May charge</option>
            </select>
          </div>
        </details>
        <p className="system-control-note">Saving asks you to confirm on this device. Project permissions stay as they are.</p>
        <div className="account-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null || !f.provider_id || !f.model_id.trim()}>
            {busy === 'role' ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRoleForm(null)}>
            Cancel
          </button>
          {data?.roles[f.role]?.configured && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void clearRole(f.role)}>
              Remove assignment
            </button>
          )}
        </div>
      </form>
    );
  };

  const renderProviderForm = (f: ProviderForm) => {
    const editing = Boolean(f.provider_id);
    const original = editing ? providersById[f.provider_id as string] : null;
    const addressChanged = Boolean(original && original.base_url !== f.base_url.trim());
    return (
      <form
        className="account-connect provider-form"
        onSubmit={(e) => {
          e.preventDefault();
          void saveProvider();
        }}
      >
        {!editing && (
          <>
            <label htmlFor="prov-preset">Start from</label>
            <select
              id="prov-preset"
              value={f.preset}
              onChange={(e) => {
                const p = presets.find((x) => x.preset === e.target.value);
                if (p) setProviderForm(formFromPreset(p));
              }}
            >
              {presets.map((p) => (
                <option key={p.preset} value={p.preset}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="system-control-note">A starting point only: every field can be changed.</p>
          </>
        )}
        <label htmlFor="prov-label">Name</label>
        <input id="prov-label" type="text" maxLength={80} value={f.label} onChange={(e) => setProviderForm({ ...f, label: e.target.value })} />
        <label htmlFor="prov-adapter">Protocol</label>
        <select
          id="prov-adapter"
          value={f.adapter}
          onChange={(e) => setProviderForm({ ...f, adapter: e.target.value as ProviderForm['adapter'] })}
        >
          <option value="openai_chat">OpenAI-compatible (Chat Completions)</option>
          <option value="anthropic_messages">Anthropic Messages</option>
        </select>
        <label htmlFor="prov-url">Address</label>
        <input
          id="prov-url"
          type="text"
          value={f.base_url}
          placeholder={f.adapter === 'openai_chat' ? 'https://api.example.com/v1' : 'https://api.anthropic.com'}
          onChange={(e) => setProviderForm({ ...f, base_url: e.target.value })}
        />
        <p className="system-control-note">
          {f.adapter === 'openai_chat'
            ? 'Include the version part the provider documents, for example /v1. Plain http:// is accepted only for this computer.'
            : 'Requests go to this address followed by /v1/messages.'}
        </p>
        <label htmlFor="prov-key-source">Key</label>
        <select
          id="prov-key-source"
          value={f.credential_source}
          onChange={(e) => setProviderForm({ ...f, credential_source: e.target.value as CredentialSource })}
        >
          <option value="none">No key needed</option>
          <option value="keyring">Saved in the system keyring</option>
          <option value="environment">From an environment variable</option>
        </select>
        {f.credential_source === 'keyring' && (
          <>
            <input
              type="password"
              autoComplete="off"
              aria-label="API key"
              value={f.api_key}
              placeholder={editing && !addressChanged ? 'Leave empty to keep the saved key' : 'Paste the key'}
              onChange={(e) => setProviderForm({ ...f, api_key: e.target.value })}
            />
            {addressChanged && (
              <p className="system-control-note">
                The address changed, so the saved key will not be sent to it. Paste the key again if it belongs to the new address.
              </p>
            )}
          </>
        )}
        {f.credential_source === 'environment' && (
          <>
            <input
              type="text"
              aria-label="Environment variable name"
              placeholder="VARIABLE_NAME"
              value={f.env_var}
              onChange={(e) => setProviderForm({ ...f, env_var: e.target.value.toUpperCase() })}
            />
            <label className="provider-check">
              <input
                type="checkbox"
                checked={f.confirm_env_key_for_address}
                onChange={(e) => setProviderForm({ ...f, confirm_env_key_for_address: e.target.checked })}
              />
              <span>This variable holds the key for this address</span>
            </label>
          </>
        )}
        <label className="provider-check">
          <input
            type="checkbox"
            checked={f.billing === 'none'}
            onChange={(e) => setProviderForm({ ...f, billing: e.target.checked ? 'none' : 'provider' })}
          />
          <span>This provider never charges me (for example a model on this computer)</span>
        </label>
        {f.adapter === 'openai_chat' && (
          <details className="tech-details">
            <summary>Compatibility</summary>
            <div className="tech-details-body account-connect">
              <label className="provider-check">
                <input
                  type="checkbox"
                  checked={f.stream_usage}
                  onChange={(e) => setProviderForm({ ...f, stream_usage: e.target.checked })}
                />
                <span>Ask for token counts in streamed replies (turn off if the service rejects it)</span>
              </label>
              <label htmlFor="prov-max-field">Output limit field</label>
              <select
                id="prov-max-field"
                value={f.max_tokens_field}
                onChange={(e) => setProviderForm({ ...f, max_tokens_field: e.target.value })}
              >
                <option value="max_tokens">max_tokens</option>
                <option value="max_completion_tokens">max_completion_tokens</option>
                <option value="omit">Do not send a limit</option>
              </select>
            </div>
          </details>
        )}
        <p className="system-control-note">Saving asks you to confirm on this device. Keys are never shown again.</p>
        <div className="account-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null || !f.label.trim() || !f.base_url.trim()}>
            {busy === 'provider' ? 'Saving…' : editing ? 'Save changes' : 'Add provider'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProviderForm(null)}>
            Cancel
          </button>
        </div>
      </form>
    );
  };

  return (
    <div className="page-container system-controls connected-accounts" data-testid="ai-providers">
      <header className="system-controls-heading">
        <h1>AI providers</h1>
        <p>
          Choose the provider and model for each role, independently: a popular online provider, any other online service
          with a compatible API, or a model on this computer. Deciplain sets no budgets, caps or message limits; each provider bills you directly under its own terms.
        </p>
      </header>

      {loadError && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{loadError}</span>
        </div>
      )}
      {notice && (
        <div className={`banner banner-${notice.tone}`} role={notice.tone === 'danger' ? 'alert' : 'status'}>
          <span className="break-anywhere">{notice.text}</span>
        </div>
      )}

      {data && (
        <section className="card" aria-labelledby="roles-title" data-testid="roles-card">
          <div className="card-header">
            <h2 id="roles-title" className="card-title">
              <span>Roles</span>
            </h2>
          </div>
          <ul className="account-list">
            {ROLES.map(({ role, name, job }) => {
              const r = data.roles[role];
              const prov = r?.provider ? providersById[r.provider] : null;
              const kv = prov ? keyView(prov) : null;
              return (
                <li key={role} className="account-row" data-testid={`role-row-${role}`}>
                  <div className="account-row-main">
                    <Orb kind={role} size={28} />
                    <div className="account-row-text">
                      <strong>{name}</strong>
                      <small>
                        {r?.configured
                          ? `${r.model_display_name && r.model_display_name !== r.model_id ? `${r.model_display_name} · ` : ''}${r.model_id} on ${r.provider_label}`
                          : `${job} · not configured`}
                      </small>
                    </div>
                    {r?.configured && r.cost_class && <span className={`badge ${COST_VIEW[r.cost_class].badge}`}>{COST_VIEW[r.cost_class].label}</span>}
                    {kv && kv.badge !== 'badge-slate' && <span className={`badge ${kv.badge}`}>{kv.label}</span>}
                  </div>
                  {r?.configured && (
                    <p className="account-row-detail">
                      {job}
                      {r.fallback_model_id ? ` · fallback ${r.fallback_model_id}` : ''}
                      {r.pricing ? ` · ${priceText(r.pricing)}` : ''}
                      {r.experimental ? ' · experimental' : ''}
                    </p>
                  )}
                  {roleForm?.role === role ? (
                    renderRoleForm(roleForm)
                  ) : (
                    <div className="account-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy !== null || data.providers.length === 0}
                        title={data.providers.length === 0 ? 'Add a provider first.' : undefined}
                        onClick={() => startRoleEdit(role, r)}
                      >
                        {r?.configured ? 'Change' : 'Choose a model'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {data && (
        <section className="card" aria-labelledby="providers-title" data-testid="providers-card">
          <div className="card-header">
            <h2 id="providers-title" className="card-title">
              <span>Providers</span>
            </h2>
          </div>
          {data.providers.length === 0 && <p className="system-control-note">No provider yet. Add one to choose models.</p>}
          <ul className="account-list">
            {data.providers.map((p) => {
              const kv = keyView(p);
              const usedBy = ROLES.filter(({ role }) => data.roles[role]?.provider === p.id || data.roles[role]?.fallback_provider === p.id);
              return (
                <li key={p.id} className="account-row" data-testid={`provider-row-${p.id}`}>
                  <div className="account-row-main">
                    <Server size={18} aria-hidden="true" />
                    <div className="account-row-text">
                      <strong>
                        {p.label}
                        {usedBy.length > 0 && <span className="account-in-use">{usedBy.map((u) => u.name).join(' and ')}</span>}
                      </strong>
                      <small>
                        {ADAPTER_LABEL[p.adapter] || p.adapter} · {p.origin}
                        {p.billing === 'none' ? ' · you said it never charges' : ''}
                      </small>
                    </div>
                    <span className={`badge ${kv.badge}`}>{kv.label}</span>
                  </div>
                  {providerForm?.provider_id === p.id ? (
                    renderProviderForm(providerForm)
                  ) : confirmRemove === p.id ? (
                    <div className="account-confirm">
                      <p>
                        Remove {p.label}? {p.credential_source === 'keyring' ? 'Its key is deleted from the keyring. ' : ''}
                        Roles that use it must be changed first.
                      </p>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void removeProvider(p.id)}>
                        {busy === `remove:${p.id}` ? 'Removing…' : 'Remove'}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(null)}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    p.adapter !== 'floodgate' && (
                      <div className="account-actions">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={() => setProviderForm(formFromProvider(p))}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => setConfirmRemove(p.id)}>
                          Remove
                        </button>
                      </div>
                    )
                  )}
                </li>
              );
            })}
          </ul>
          {providerForm && !providerForm.provider_id ? (
            renderProviderForm(providerForm)
          ) : (
            <div className="account-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy !== null}
                onClick={() => setProviderForm(presets[0] ? formFromPreset(presets[0]) : { ...EMPTY_FORM })}
              >
                Add a provider
              </button>
            </div>
          )}
        </section>
      )}

      {data && (
        <section className="card" aria-labelledby="providers-rules">
          <div className="card-header">
            <h2 id="providers-rules" className="card-title">
              <span>How providers are used</span>
            </h2>
          </div>
          <ul className="account-rules">
            <li>No budgets, spending caps, message limits or recurring cost prompts. Your providers apply their own limits.</li>
            <li>Keys stay in the system keyring, tied to the address they were saved for. They are never shown again or exported.</li>
            <li>A free model never falls back to one that may charge.</li>
            <li>Costs are shown as reported by the provider, estimated from listed or entered prices, or as unknown. Never guessed.</li>
            <li>Changing a provider or model does not widen what any project is allowed to do.</li>
            <li>{data.availability_note}</li>
          </ul>
        </section>
      )}
    </div>
  );
};

export default ProvidersView;
