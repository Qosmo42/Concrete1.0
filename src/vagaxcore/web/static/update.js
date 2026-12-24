// One update notice per page: the banner on Hoje, a small badge everywhere else.
document.addEventListener('DOMContentLoaded', () => {
  const DISMISSED = 'vagaxcore_dismissed_update';
  const RELEASES = 'https://github.com/Taresu/vagaxcore/releases';
  const byId = (id) => document.getElementById(id);
  const banner = byId('update-banner');
  const badge = byId('update-badge');
  const summary = byId('update-summary');

  const stored = (key) => { try { return localStorage.getItem(key); } catch (_err) { return null; } };
  const store = (key, value) => { try { localStorage.setItem(key, value); } catch (_err) { /* private mode */ } };
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = text;
    return el;
  };
  const getJson = async (url, options) => {
    const res = await fetch(url, options);
    return { ok: res.ok, data: await res.json() };
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function say(text) {
    if (summary) summary.textContent = text;
    else if (banner) { banner.replaceChildren(make('div', '', text)); banner.hidden = false; }
  }

  async function follow() {
    let result = null;
    for (let i = 0; i < 600; i += 1) {
      await wait(1000);
      try {
        const { ok, data } = await getJson('/api/update/status');
        if (!ok) continue;
        if (data.state === 'error') { say(data.error); return false; }
        if (data.state === 'restarting') say('Instalando a nova versão. O VagaXcore vai reiniciar sozinho...');
        if (data.state === 'idle') { result = data.last_result; break; }
      } catch (_err) {
        say('Instalando a nova versão. Isso pode levar alguns minutos...');
      }
    }
    if (result && result.ok) { window.location.reload(); return true; }
    say(result && result.restored
      ? `Não foi possível atualizar. A v${result.previous_version} continua funcionando e seus dados estão intactos.`
      : 'Não foi possível confirmar a atualização. Veja a janela do VagaXcore.');
    return false;
  }

  async function apply(button) {
    button.disabled = true;
    say('Baixando e verificando a nova versão...');
    try {
      const { ok, data } = await getJson('/api/update', { method: 'POST' });
      if (!ok) say(data.error || 'Não foi possível atualizar.');
      else if (await follow()) return;
    } catch (_err) {
      say('Não foi possível falar com o VagaXcore. Ele está aberto?');
    }
    button.disabled = false;
  }

  function showBanner(info, notes) {
    const actions = make('div', 'update-banner-actions', '');
    if (info.can_update) {
      const update = make('button', 'btn btn-sm btn-primary', 'Atualizar agora');
      update.type = 'button';
      update.addEventListener('click', () => apply(update));
      actions.append(update);
    }
    const link = make('a', 'btn btn-sm', 'Ver novidades');
    Object.assign(link, { href: notes, target: '_blank', rel: 'noopener noreferrer' });
    const hide = make('button', 'btn btn-sm', 'Ocultar');
    hide.type = 'button';
    hide.addEventListener('click', () => {
      store(DISMISSED, info.latest_version);
      banner.hidden = true;
      if (badge) badge.hidden = false;
    });
    actions.append(link, hide);
    const message = make('div', '', '');
    message.append(make('strong', '', `Nova versão disponível: v${info.latest_version}`));
    message.append(` (você está na v${info.current_version}).`);
    if (!info.can_update) message.append(' Para atualizar, use no computador: ', make('code', '', info.update_command));
    banner.replaceChildren(message, actions);
    banner.hidden = false;
  }

  function showSettings(info, notes) {
    const button = document.querySelector('[data-update-apply]');
    const available = Boolean(info.update_available);
    button.hidden = !(available && info.can_update);
    byId('update-manual').hidden = !available || info.can_update;
    byId('update-command').textContent = info.update_command;
    byId('update-notes').href = notes;
    if (available) summary.textContent = `Nova versão disponível: v${info.latest_version} (você está na v${info.current_version}).`;
    else if (!info.enabled) summary.textContent = `Versão instalada: v${info.current_version}. A verificação automática está desativada.`;
    else if (!info.latest_version) summary.textContent = `Versão instalada: v${info.current_version}. Não foi possível consultar o GitHub agora.`;
    else summary.textContent = `Você está na versão mais recente (v${info.current_version}).`;
  }

  async function refresh(force) {
    const { ok, data: info } = await getJson(`/api/update-check${force ? '?force=1' : ''}`);
    if (!ok) return;
    const notes = String(info.release_url || '').startsWith(RELEASES) ? info.release_url : RELEASES;
    if (summary) { showSettings(info, notes); return; }
    if (!info.update_available) return;
    if (banner && stored(DISMISSED) !== info.latest_version) showBanner(info, notes);
    else if (badge) badge.hidden = false;
  }

  if (summary) {
    const apply_ = document.querySelector('[data-update-apply]');
    apply_.addEventListener('click', () => apply(apply_));
    const check = byId('btn-update-check');
    check.addEventListener('click', async () => {
      check.disabled = true;
      summary.textContent = 'Verificando...';
      try { await refresh(true); } catch (_err) { summary.textContent = 'Não foi possível verificar agora.'; }
      check.disabled = false;
    });
  }
  refresh(false).catch(() => { /* offline or page opened from disk */ });
});
