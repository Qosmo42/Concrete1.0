import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Cloud, Cpu, ExternalLink, FolderOpen, PlayCircle, Plug, Server, Settings2, Sparkles } from 'lucide-react';
import { orchestratorApi } from '../orchestratorApi';
import type {
  DiscoveredModel,
  IntelligenceProvider,
  IntelligenceSettings,
  ModelPricing,
  ProviderPreset,
} from '../orchestratorTypes';
import { DeciplainMark, Orb } from './Identity';
import { DemoWalkthrough } from './DemoWalkthrough';
import './FirstRunGuide.css';
import { ARCHITECT, GUIDE } from '../roleNames';

// First-run guide: helps a new owner give the Guide (internal id luna) and the Architect (sol) a model each, from the
// same provider or from different ones, using the same provider settings as Settings > AI providers. It saves nothing
// on its own: every save goes through the normal provider and role endpoints. Checking a provider only lists its models;
// it never sends a message, so it proves the address and key are accepted for listing, not that a model will answer.

export const FIRST_RUN_GUIDE_KEY = 'deciplain.firstRunGuide';

type Step = 'welcome' | 'source' | 'connect' | 'models' | 'ready' | 'later' | 'demo';
type Source = 'local' | 'online' | 'custom' | 'existing';
// 'both': choosing for both roles (one model, or one per role from this provider). 'sol': the Guide is saved and the
// Architect gets its own provider.
type Target = 'both' | 'sol';

const LOCAL_PRESETS = ['ollama', 'lmstudio', 'llamacpp', 'vllm'];
const ONLINE_PRESETS = ['openrouter', 'openai', 'anthropic'];
const ONLINE_HINT: Record<string, string> = {
  openrouter: 'One key for many models, including some offered free.',
  openai: 'Models from OpenAI.',
  anthropic: 'Claude models from Anthropic.',
};

// Where to get what each choice needs. Links go to the vendor's own pages (checked 18 Dec 2026).
const PRESET_HELP: Record<string, { text: string; link: string; linkText: string; extra?: { link: string; linkText: string } }> = {
  openrouter: {
    text: 'Sign in at OpenRouter and create a key. Some models are offered free; they are marked in the next step.',
    link: 'https://openrouter.ai/settings/keys',
    linkText: 'Create an OpenRouter key',
    extra: { link: 'https://openrouter.ai/models?max_price=0', linkText: 'Free models' },
  },
  openai: {
    text: 'Create a key in your OpenAI account. OpenAI charges your account for use, at its own prices.',
    link: 'https://platform.openai.com/api-keys',
    linkText: 'Create an OpenAI key',
  },
  anthropic: {
    text: 'Create a key in your Claude Platform account. Anthropic charges your account for use, at its own prices.',
    link: 'https://platform.claude.com/settings/keys',
    linkText: 'Create an Anthropic key',
  },
  ollama: {
    text: 'Install Ollama, then download a model with "ollama pull" and a model name. No key needed.',
    link: 'https://ollama.com/download',
    linkText: 'Get Ollama',
  },
  lmstudio: {
    text: 'Install LM Studio, load a model and start its local server (in the app, or with "lms server start"). No key needed.',
    link: 'https://lmstudio.ai/download',
    linkText: 'Get LM Studio',
  },
  llamacpp: {
    text: 'Start the llama.cpp server with a model, then enter the address it prints, followed by /v1. No key needed.',
    link: 'https://github.com/ggml-org/llama.cpp',
    linkText: 'llama.cpp',
  },
  vllm: {
    text: 'Start it with "vllm serve" and a model name, then enter its address followed by /v1. No key needed.',
    link: 'https://docs.vllm.ai/en/stable/getting_started/quickstart/',
    linkText: 'vLLM quickstart',
  },
};

function portOf(url: string): string {
  try {
    const u = new URL(url);
    return u.port || (u.protocol === 'https:' ? '443' : '80');
  } catch {
    return '';
  }
}

const ExternalA: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a className="frg-link" href={href} target="_blank" rel="noopener noreferrer">
    {children} <ExternalLink size={11} aria-hidden="true" />
  </a>
);

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function isFreeListing(p: ModelPricing | null): boolean {
  return Boolean(p && Number(p.input_per_mtok) === 0 && Number(p.output_per_mtok) === 0);
}

function costLabel(provider: IntelligenceProvider | undefined, m: DiscoveredModel | undefined): string {
  if (provider?.billing === 'none') return 'Free · runs on your computer';
  if (!m?.pricing) return 'Cost not stated by the provider';
  if (isFreeListing(m.pricing)) return 'Free · as listed by the provider';
  return `${m.pricing.input_per_mtok} / ${m.pricing.output_per_mtok} USD per million tokens in / out · listed by the provider`;
}

function modelText(m: DiscoveredModel, provider: IntelligenceProvider | undefined): string {
  const name = m.display_name && m.display_name !== m.model_id ? `${m.display_name} (${m.model_id})` : m.model_id;
  if (provider?.billing === 'none') return name;
  if (isFreeListing(m.pricing)) return `${name} · free`;
  return name;
}

interface FirstRunGuideProps {
  open: boolean;
  onClose: (completed: boolean) => void;
  onCreateProject: () => void;
  onOpenFolder: () => void;
  onOpenAccounts: () => void;
  onOpenProviders: () => void;
}

export const FirstRunGuide: React.FC<FirstRunGuideProps> = ({
  open,
  onClose,
  onCreateProject,
  onOpenFolder,
  onOpenAccounts,
  onOpenProviders,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const [settings, setSettings] = useState<IntelligenceSettings | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [source, setSource] = useState<Source>('online');
  const [preset, setPreset] = useState<string>('openrouter');
  const [baseUrl, setBaseUrl] = useState<string | null>(null); // null: use the preset's address
  const [apiKey, setApiKey] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [customAdapter, setCustomAdapter] = useState<'openai_chat' | 'anthropic_messages'>('openai_chat');
  const [existingId, setExistingId] = useState('');
  const [providerId, setProviderId] = useState<string | null>(null);
  // The provider this guide saved during this visit, so a retry at a corrected address updates it instead of adding another.
  const [draft, setDraft] = useState<{ id: string; preset: string } | null>(null);
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [listUnavailable, setListUnavailable] = useState(false);
  // The provider was saved but did not list models: the model ID can be typed from its documentation instead.
  const [canTypeModel, setCanTypeModel] = useState(false);
  // The address a key was saved for during this visit; the key field empties once the keyring holds it.
  const [keySavedFor, setKeySavedFor] = useState<string | null>(null);
  const [sameModel, setSameModel] = useState(true);
  const [target, setTarget] = useState<Target>('both');
  const [solFrom, setSolFrom] = useState<'same' | 'other'>('same');
  const [demoFrom, setDemoFrom] = useState<Step>('welcome');
  const [lunaModel, setLunaModel] = useState('');
  const [solModel, setSolModel] = useState('');
  const [filter, setFilter] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setStep('welcome');
    setTarget('both');
    setSource('online');
    setPreset('openrouter');
    setSameModel(true);
    setSolFrom('same');
    setProviderId(null);
    setDraft(null);
    setKeySavedFor(null);
    orchestratorApi
      .getIntelligenceSettings()
      .then((s) => {
        setSettings(s);
        if (s.providers.length > 0) setExistingId(s.providers[0].id);
      })
      .catch((err) => setProblem(errorText(err, 'Could not read the provider settings.')));
  }, [open]);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    setProblem(null);
  }, [step]);

  const presets = useMemo(() => {
    const m: Record<string, ProviderPreset> = {};
    (settings?.presets || []).forEach((p) => {
      m[p.preset] = p;
    });
    return m;
  }, [settings]);

  const provider = useMemo(
    () => (settings?.providers || []).find((p) => p.id === providerId),
    [settings, providerId]
  );

  if (!open) return null;

  const chosenPreset = presets[preset];
  const shownUrl = baseUrl ?? chosenPreset?.base_url ?? '';

  const pickSource = (s: Source) => {
    setSource(s);
    setCanTypeModel(false);
    if (s === 'local') setPreset('ollama');
    if (s === 'online') setPreset('openrouter');
    if (s === 'custom') setPreset('custom_openai');
    setBaseUrl(s === 'custom' ? '' : null);
    setApiKey('');
    setKeySavedFor(null);
  };

  const listModels = async (pid: string, fresh: IntelligenceSettings) => {
    const res = await orchestratorApi.discoverModels(pid);
    const prov = fresh.providers.find((p) => p.id === pid);
    if (!res.ok || !res.models?.length) {
      const reason = res.error || res.note || 'The provider did not return a model list.';
      if (prov?.local || prov?.billing === 'none') {
        throw new Error(
          `Nothing answered at ${prov.base_url}. Start ${prov.label.replace(/ \(this computer\)$/, '')} and load a model, then check again.`
        );
      }
      if (res.supported === false) {
        setModels([]);
        setListUnavailable(true);
        setStep('models');
        return;
      }
      if (res.http_status === 401 || res.http_status === 403) {
        throw new Error(`${prov?.label || 'The provider'} refused the key (HTTP ${res.http_status}). Check the key and try again.`);
      }
      setCanTypeModel(true);
      const why = res.http_status ? `HTTP ${res.http_status}` : String(reason).slice(0, 160);
      throw new Error(`${prov?.label || 'The provider'} did not list its models (${why}).`);
    }
    const sorted = [...res.models].sort((a, b) => Number(isFreeListing(b.pricing)) - Number(isFreeListing(a.pricing)));
    setModels(sorted);
    setListUnavailable(false);
    setLunaModel('');
    setSolModel('');
    setFilter('');
    setFreeOnly(false);
    setStep('models');
  };

  const typeModelInstead = () => {
    setModels([]);
    setListUnavailable(true);
    setLunaModel('');
    setSolModel('');
    setCanTypeModel(false);
    setStep('models');
  };

  const connect = async () => {
    setBusy('connect');
    setProblem(null);
    setCanTypeModel(false);
    try {
      let fresh = settings as IntelligenceSettings;
      let pid: string;
      if (source === 'existing') {
        pid = existingId;
      } else {
        const p = presets[preset];
        const url = (baseUrl ?? p?.base_url ?? '').trim();
        if (!url) throw new Error('Enter the address of the service.');
        const adapter = source === 'custom' ? customAdapter : p?.adapter || 'openai_chat';
        const keyNeeded = source === 'online' || (source === 'custom' && apiKey.trim() !== '');
        // Reuse a provider already saved for this address instead of adding a duplicate.
        const same = fresh.providers.find((x) => x.base_url.replace(/\/+$/, '') === url.replace(/\/+$/, '') && x.adapter === adapter);
        if (source === 'online' && !apiKey.trim() && !same) throw new Error('Paste the API key from your account with this service.');
        if (source === 'custom' && !customLabel.trim()) throw new Error("Enter the provider's name, so you can recognise it later.");
        const label = source === 'custom' ? customLabel.trim() : p?.label || 'Provider';
        const presetKey = source === 'custom' ? (customAdapter === 'anthropic_messages' ? 'custom_anthropic' : 'custom_openai') : preset;
        const target = same || (draft && draft.preset === presetKey ? fresh.providers.find((x) => x.id === draft.id) : undefined);
        if (same && !apiKey.trim()) {
          pid = same.id;
        } else {
          const res = await orchestratorApi.saveProvider({
            provider_id: target ? target.id : null,
            label: target && target === same ? same.label : label,
            adapter,
            base_url: url,
            credential_source: keyNeeded ? 'keyring' : 'none',
            env_var: null,
            api_key: keyNeeded ? apiKey.trim() : null,
            billing: source === 'local' ? 'none' : 'provider',
            options: adapter === 'openai_chat' ? { ...(p?.options || {}) } : {},
            preset: presetKey,
            confirm_env_key_for_address: false,
          });
          fresh = res.settings;
          pid = res.provider_id;
          if (!same) setDraft({ id: pid, preset: presetKey });
          setKeySavedFor(keyNeeded ? url : null);
          setApiKey('');
        }
      }
      setSettings(fresh);
      setProviderId(pid);
      await listModels(pid, fresh);
    } catch (err) {
      setProblem(errorText(err, 'That did not work.'));
    } finally {
      setBusy(null);
    }
  };

  const visibleModels = models.filter(
    (m) =>
      (!freeOnly || isFreeListing(m.pricing)) &&
      (!filter.trim() || `${m.model_id} ${m.display_name || ''}`.toLowerCase().includes(filter.trim().toLowerCase()))
  );
  const hasFreeListings = provider?.billing !== 'none' && models.some((m) => isFreeListing(m.pricing));
  // For target 'sol' the single picker holds the Architect's model.
  const pickedLuna = target === 'both' ? lunaModel.trim() : '';
  const pickedSol = (target === 'sol' ? lunaModel : sameModel ? lunaModel : solModel).trim();
  const architectElsewhere = target === 'both' && !sameModel && solFrom === 'other';
  const canSave = target === 'sol' ? Boolean(pickedSol) : architectElsewhere ? Boolean(pickedLuna) : Boolean(pickedLuna && pickedSol);

  const payload = (id: string) => {
    const m = models.find((x) => x.model_id === id);
    return { model_id: id, display_name: m?.display_name || null, pricing: m?.pricing || null };
  };

  const assign = async () => {
    if (!providerId || !canSave) return;
    setBusy('assign');
    setProblem(null);
    try {
      if (target === 'sol') {
        const res = await orchestratorApi.assignRole('sol', providerId, payload(pickedSol));
        setSettings(res.settings);
        setStep('ready');
        return;
      }
      let res = await orchestratorApi.assignRole('luna', providerId, payload(pickedLuna));
      if (architectElsewhere) {
        // The Guide is saved; the Architect now gets its own provider, chosen from the start.
        setSettings(res.settings);
        setTarget('sol');
        setProviderId(null);
        setDraft(null);
        setModels([]);
        setLunaModel('');
        setSolModel('');
        setExistingId(res.settings.providers.find((p) => p.id !== providerId)?.id || res.settings.providers[0]?.id || '');
        pickSource('online');
        setStep('source');
        return;
      }
      res = await orchestratorApi.assignRole('sol', providerId, payload(pickedSol));
      setSettings(res.settings);
      setStep('ready');
    } catch (err) {
      setProblem(errorText(err, 'The models could not be saved.'));
    } finally {
      setBusy(null);
    }
  };

  const showDemo = () => {
    setDemoFrom(step);
    setStep('demo');
  };

  const finish = (then?: () => void) => {
    onClose(true);
    if (then) then();
  };

  const stepIndex = { welcome: 0, source: 1, connect: 2, models: 3, ready: 4, later: 0, demo: 0 }[step];
  const back: Partial<Record<Step, Step>> = {
    source: target === 'sol' ? undefined : 'welcome',
    connect: 'source',
    models: 'connect',
    later: 'welcome',
    demo: demoFrom,
  };
  const forRole = target === 'sol' ? `the ${ARCHITECT}'s model` : 'the models';
  const help = source === 'online' || source === 'local' ? PRESET_HELP[preset] : undefined;
  const portClash =
    source === 'local' && portOf(shownUrl) !== '' && portOf(shownUrl) === (window.location.port || (window.location.protocol === 'https:' ? '443' : '80'));

  const renderModelPicker = (id: string, value: string, onChange: (v: string) => void, label: string) => (
    <div className="frg-picker">
      <label htmlFor={id}>{label}</label>
      {listUnavailable ? (
        <input
          id={id}
          type="text"
          value={value}
          maxLength={200}
          placeholder="Model identifier, exactly as the provider names it"
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <select id={id} size={Math.min(8, Math.max(3, visibleModels.length))} value={value} onChange={(e) => onChange(e.target.value)}>
          {visibleModels.map((m) => (
            <option key={m.model_id} value={m.model_id}>
              {modelText(m, provider)}
            </option>
          ))}
        </select>
      )}
      {value && <small className="frg-cost">{costLabel(provider, models.find((m) => m.model_id === value))}</small>}
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      className="frg-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose(false);
      }}
    >
      <div className="frg-card">
        <div className="frg-top">
          {back[step] ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(back[step] as Step)} disabled={busy !== null}>
              <ArrowLeft size={14} aria-hidden="true" /> Back
            </button>
          ) : (
            <span />
          )}
          {stepIndex > 0 ? (
            <ol className="frg-steps" aria-label={`Step ${stepIndex} of 4`}>
              {[1, 2, 3, 4].map((n) => (
                <li key={n} className={n < stepIndex ? 'done' : n === stepIndex ? 'current' : ''} aria-hidden="true" />
              ))}
            </ol>
          ) : (
            <span />
          )}
          {step !== 'ready' && step !== 'later' && step !== 'demo' ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep('later')} disabled={busy !== null}>
              Skip for now
            </button>
          ) : (
            <span />
          )}
        </div>

        {step === 'welcome' && (
          <section className="frg-body frg-welcome">
            <DeciplainMark size={48} />
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              Welcome to Deciplain
            </h2>
            <p className="frg-lead">
              Two roles work on your projects with you. They are roles, not AI models: you choose the model behind each one,
              online, free or on your own computer, and they can be different.
            </p>
            <ul className="frg-roles">
              <li>
                <Orb kind="luna" size={34} />
                <span>
                  <strong>{GUIDE}</strong>
                  <small>Your conversational partner. Understands your requests, keeps the context, talks with you and coordinates.</small>
                </span>
              </li>
              <li>
                <Orb kind="sol" size={34} />
                <span>
                  <strong>{ARCHITECT}</strong>
                  <small>The engineering intelligence. Reasons, plans, delegates, reviews and verifies, only within the permissions you grant.</small>
                </span>
              </li>
            </ul>
            <div className="frg-actions">
              <button type="button" className="btn btn-secondary" onClick={showDemo}>
                <PlayCircle size={15} aria-hidden="true" /> See a demonstration
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setStep('source')}>
                Connect a model
              </button>
            </div>
            <p className="frg-foot">
              The demonstration is a recorded example and needs no key or account. Connecting a model takes about two
              minutes; nothing is sent to any service until you choose one.
            </p>
          </section>
        )}

        {step === 'source' && (
          <section className="frg-body">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              {target === 'sol' ? `Choose a provider for the ${ARCHITECT}` : 'Choose a provider'}
            </h2>
            {target === 'sol' && <p className="frg-lead">The {GUIDE}'s model is saved. The {ARCHITECT} can use any provider, online or local.</p>}
            <div className="frg-options" role="radiogroup" aria-label="Provider type">
              <button type="button" role="radio" aria-checked={source === 'online'} className="frg-option" onClick={() => pickSource('online')}>
                <Cloud size={18} aria-hidden="true" />
                <span>
                  <strong>Popular online provider</strong>
                  <small>OpenRouter, OpenAI or Anthropic, ready to use: paste an API key from your account. Free and paid models.</small>
                </span>
              </button>
              <button type="button" role="radio" aria-checked={source === 'custom'} className="frg-option" onClick={() => pickSource('custom')}>
                <Server size={18} aria-hidden="true" />
                <span>
                  <strong>Custom API provider</strong>
                  <small>Any other online service with an OpenAI- or Anthropic-compatible API, including third-party gateways and free providers.</small>
                </span>
              </button>
              <button type="button" role="radio" aria-checked={source === 'local'} className="frg-option" onClick={() => pickSource('local')}>
                <Cpu size={18} aria-hidden="true" />
                <span>
                  <strong>Local models</strong>
                  <small>Run models on this computer with Ollama, LM Studio, llama.cpp or vLLM. Optional; free and private.</small>
                </span>
              </button>
              {(settings?.providers.length || 0) > 0 && (
                <button type="button" role="radio" aria-checked={source === 'existing'} className="frg-option" onClick={() => pickSource('existing')}>
                  <Plug size={18} aria-hidden="true" />
                  <span>
                    <strong>Previously connected provider</strong>
                    <small>{settings?.providers.map((p) => p.label).join(', ')}</small>
                  </span>
                </button>
              )}
            </div>
            <p className="frg-foot">
              Your provider decides usage and cost. Deciplain sets no limits, never switches you from a free model to a paid one,
              and checking for models sends no message.
            </p>
            <div className="frg-actions">
              <button type="button" className="btn btn-primary" onClick={() => setStep('connect')} disabled={!settings}>
                Continue
              </button>
            </div>
          </section>
        )}

        {step === 'connect' && (
          <section className="frg-body">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              {source === 'local'
                ? 'Which program runs your models?'
                : source === 'online'
                ? 'Connect an online service'
                : source === 'custom'
                ? 'Connect a custom API provider'
                : 'Use a previously connected provider'}
            </h2>
            <form
              className="frg-form"
              onSubmit={(e) => {
                e.preventDefault();
                void connect();
              }}
            >
              {source === 'existing' && (
                <div className="frg-options" role="radiogroup" aria-label="Saved providers">
                  {settings?.providers.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={existingId === p.id} className="frg-option compact" onClick={() => setExistingId(p.id)}>
                      <span>
                        <strong>{p.label}</strong>
                        <small>{p.base_url}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {(source === 'local' || source === 'online') && (
                <div className="frg-options" role="radiogroup" aria-label="Program or service">
                  {(source === 'local' ? LOCAL_PRESETS : ONLINE_PRESETS)
                    .filter((id) => presets[id])
                    .map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={preset === id}
                        className="frg-option compact"
                        onClick={() => {
                          setPreset(id);
                          setBaseUrl(null);
                        }}
                      >
                        <span>
                          <strong>{presets[id].label.replace(/ \(this computer\)$/, '')}</strong>
                          <small>{source === 'local' ? presets[id].base_url : ONLINE_HINT[id]}</small>
                        </span>
                      </button>
                    ))}
                </div>
              )}

              {help && (
                <p className="frg-help">
                  {help.text} <ExternalA href={help.link}>{help.linkText}</ExternalA>
                  {help.extra && (
                    <>
                      {' · '}
                      <ExternalA href={help.extra.link}>{help.extra.linkText}</ExternalA>
                    </>
                  )}
                </p>
              )}

              {source === 'custom' && (
                <>
                  <p className="frg-help">
                    Any online service with an OpenAI- or Anthropic-compatible API: third-party gateways, free providers, hosted
                    open models. You don't need to run anything yourself; the details are in the provider's API documentation.
                  </p>
                  <label htmlFor="frg-label">Provider name</label>
                  <input id="frg-label" type="text" value={customLabel} maxLength={80} placeholder="For example: Example Gateway" onChange={(e) => setCustomLabel(e.target.value)} />
                  <label htmlFor="frg-adapter">API format</label>
                  <select id="frg-adapter" value={customAdapter} onChange={(e) => setCustomAdapter(e.target.value as 'openai_chat' | 'anthropic_messages')}>
                    <option value="openai_chat">OpenAI-compatible (Chat Completions): most providers</option>
                    <option value="anthropic_messages">Anthropic-compatible (Messages)</option>
                  </select>
                </>
              )}

              {(source === 'local' || source === 'custom') && (
                <>
                  <label htmlFor="frg-url">{source === 'custom' ? 'Base URL' : 'Address'}</label>
                  <input
                    id="frg-url"
                    type="url"
                    value={shownUrl}
                    maxLength={300}
                    placeholder="https://api.example.com/v1"
                    onChange={(e) => setBaseUrl(e.target.value)}
                  />
                  {source === 'custom' && (
                    <small className="frg-note">The API address from the provider's documentation, often ending in /v1.</small>
                  )}
                  {portClash && (
                    <small className="frg-note">
                      Deciplain itself uses port {portOf(shownUrl)}. Start this program on another port (for example with
                      &quot;--port 8001&quot;) and enter that address.
                    </small>
                  )}
                </>
              )}

              {(source === 'online' || source === 'custom') && (
                <>
                  <label htmlFor="frg-key">{source === 'online' ? 'API key' : 'API key (optional)'}</label>
                  <input
                    id="frg-key"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={apiKey}
                    maxLength={4096}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                  <small className="frg-note">
                    {keySavedFor && !apiKey && keySavedFor === shownUrl.trim()
                      ? 'Key saved in your system keyring for this address. A different address needs the key again.'
                      : `${source === 'custom' ? 'Leave empty only if this provider needs no key. ' : ''}Saved in your system keyring and only sent to this address. Deciplain never shows it again.`}
                  </small>
                </>
              )}

              {problem && (
                <p className="frg-problem" role="alert">
                  {problem}
                </p>
              )}
              <div className="frg-actions">
                {canTypeModel && providerId && (
                  <button type="button" className="btn btn-secondary" onClick={typeModelInstead} disabled={busy !== null}>
                    Enter a model ID instead
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={busy !== null || (source === 'existing' && !existingId)}>
                  {busy === 'connect' ? 'Checking…' : 'Check for models'}
                </button>
              </div>
            </form>
          </section>
        )}

        {step === 'models' && (
          <section className="frg-body">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              {target === 'sol' ? `Choose the ${ARCHITECT}'s model` : 'Choose the models'}
            </h2>
            <p className="frg-lead">
              {listUnavailable
                ? `${provider?.label || 'This provider'} did not list its models. Type the model ID exactly as the provider's documentation names it.`
                : `${models.length} model${models.length === 1 ? '' : 's'} available from ${provider?.label || 'the provider'}.`}
            </p>
            {!listUnavailable && models.length > 8 && (
              <div className="frg-filter">
                <input type="search" aria-label="Filter models" placeholder="Filter models" value={filter} onChange={(e) => setFilter(e.target.value)} />
                {hasFreeListings && (
                  <label className="frg-check">
                    <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> Free only
                  </label>
                )}
              </div>
            )}
            {target === 'both' && (
              <label className="frg-check">
                <input type="checkbox" checked={sameModel} onChange={(e) => setSameModel(e.target.checked)} /> Use the same model for the {GUIDE} and the {ARCHITECT}
              </label>
            )}
            {target === 'both' && !sameModel && (
              <div className="frg-options two" role="radiogroup" aria-label={`Where the ${ARCHITECT}'s model comes from`}>
                <button type="button" role="radio" aria-checked={solFrom === 'same'} className="frg-option compact" onClick={() => setSolFrom('same')}>
                  <span>
                    <strong>{ARCHITECT}: another model here</strong>
                    <small>From {provider?.label || 'this provider'}</small>
                  </span>
                </button>
                <button type="button" role="radio" aria-checked={solFrom === 'other'} className="frg-option compact" onClick={() => setSolFrom('other')}>
                  <span>
                    <strong>{ARCHITECT}: a different provider</strong>
                    <small>Chosen in the next step</small>
                  </span>
                </button>
              </div>
            )}
            <div className={target === 'sol' || sameModel || solFrom === 'other' ? 'frg-pickers single' : 'frg-pickers'}>
              {renderModelPicker(
                'frg-luna',
                lunaModel,
                setLunaModel,
                target === 'sol' ? ARCHITECT : sameModel ? 'Model for both' : GUIDE
              )}
              {target === 'both' && !sameModel && solFrom === 'same' && renderModelPicker('frg-sol', solModel, setSolModel, ARCHITECT)}
            </div>
            {target === 'both' && !sameModel && (
              <p className="frg-foot">A capable model usually suits the {ARCHITECT}, which plans and reviews; a faster one suits the {GUIDE}.</p>
            )}
            {problem && (
              <p className="frg-problem" role="alert">
                {problem}
              </p>
            )}
            <div className="frg-actions">
              <button type="button" className="btn btn-primary" onClick={() => void assign()} disabled={busy !== null || !canSave}>
                {busy === 'assign'
                  ? 'Saving…'
                  : architectElsewhere
                  ? `Save and choose the ${ARCHITECT}'s provider`
                  : target === 'sol'
                  ? `Use this model for the ${ARCHITECT}`
                  : 'Use these models'}
              </button>
            </div>
          </section>
        )}

        {step === 'ready' && (
          <section className="frg-body frg-welcome">
            <span className="frg-done" aria-hidden="true">
              <Check size={22} />
            </span>
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              Setup saved
            </h2>
            <p className="frg-lead">
              Your choices are saved. Listing models sends no message, so your first conversation is the first real test. If a model does not answer, the reply says why and you can change it in Settings.
            </p>
            <ul className="frg-roles">
              {(['luna', 'sol'] as const).map((r) => {
                const role = settings?.roles[r];
                return (
                  <li key={r}>
                    <Orb kind={r} size={30} />
                    <span>
                      <strong>{r === 'luna' ? GUIDE : ARCHITECT}</strong>
                      <small>
                        {role?.model_display_name || role?.model_id} · {role?.provider_label}
                      </small>
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="frg-actions stacked">
              <button type="button" className="btn btn-primary" onClick={() => finish(onCreateProject)}>
                <Sparkles size={15} aria-hidden="true" /> Start a project
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => finish(onOpenFolder)}>
                <FolderOpen size={15} aria-hidden="true" /> Open a folder
              </button>
            </div>
            <p className="frg-foot">
              Optional: {ARCHITECT} can hand file changes to Codex, Claude Code or Antigravity through your own signed-in accounts.{' '}
              <button type="button" className="frg-link" onClick={() => finish(onOpenAccounts)}>
                Connected accounts
              </button>
              {' · '}
              <button type="button" className="frg-link" onClick={() => finish(onOpenProviders)}>
                AI providers
              </button>
            </p>
          </section>
        )}
        {step === 'later' && (
          <section className="frg-body">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              Explore first, connect later
            </h2>
            <p className="frg-lead">
              Without a model you can look around and set up projects. The {GUIDE} and the {ARCHITECT} start working once a model
              is connected.
            </p>
            <div className="frg-options">
              <button type="button" className="frg-option plain" onClick={showDemo}>
                <PlayCircle size={18} aria-hidden="true" />
                <span>
                  <strong>See a demonstration</strong>
                  <small>A recorded, simulated run: planning, a failed test and its correction, an approval, and a safe stop.</small>
                </span>
              </button>
              <button type="button" className="frg-option plain" onClick={() => onClose(false)}>
                <FolderOpen size={18} aria-hidden="true" />
                <span>
                  <strong>Look around the app</strong>
                  <small>Open a folder or start a project. Nothing goes to an AI service until a model is connected and you send a message.</small>
                </span>
              </button>
              <button type="button" className="frg-option plain" onClick={() => { onClose(false); onOpenProviders(); }}>
                <Settings2 size={18} aria-hidden="true" />
                <span>
                  <strong>Connect a model later</strong>
                  <small>Settings › AI providers. This guide is also in Help.</small>
                </span>
              </button>
            </div>
          </section>
        )}

        {step === 'demo' && (
          <section className="frg-body">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>
              How Deciplain works
            </h2>
            <DemoWalkthrough headingId={titleId} compact />
            <div className="frg-actions">
              <button type="button" className="btn btn-secondary" onClick={() => onClose(false)}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setStep('source')}>
                Connect a model
              </button>
            </div>
          </section>
        )}
      </div>
    </dialog>
  );
};
