/* Settings page (profile.html). Sections: preferences, notifications, avatar,
   shared accounts, YouTube client ID, logout. */

(function () {
  'use strict';

  const user = localStorage.getItem('charlotte-user');
  if (!user) {
    window.location.href = 'login.html';
    return;
  }

  const $ = (id) => document.getElementById(id);
  $('username').textContent = user;

  /* ---------- helpers ---------- */
  async function api(url, options, fallback) {
    const response = await fetch(url, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || fallback);
    return result;
  }

  const postJson = (url, body, fallback) => api(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }, fallback);

  async function whileDisabled(button, task) {
    button.disabled = true;
    try {
      await task();
    } finally {
      button.disabled = false;
    }
  }

  /* ---------- preferences ---------- */
  const textSize = $('textSize');
  const reducedMotion = $('reducedMotion');
  const compactLayout = $('compactLayout');
  const playfulExtras = $('playfulExtras');
  const reminderLeadDays = $('reminderLeadDays');
  const reminderTime = $('reminderTime');
  const preferencesStatus = $('preferencesStatus');
  const preferenceKey = 'charlotte-preferences-' + user;

  function readPreferencesForm() {
    return {
      textSize: textSize.value,
      reducedMotion: reducedMotion.checked,
      compactLayout: compactLayout.checked,
      playfulExtras: playfulExtras.checked,
      reminderLeadDays: Number(reminderLeadDays.value),
      reminderTime: reminderTime.value
    };
  }

  function applyPreferences(preferences) {
    if (!preferences) return;
    textSize.value = preferences.textSize || 'normal';
    reducedMotion.checked = Boolean(preferences.reducedMotion);
    compactLayout.checked = Boolean(preferences.compactLayout);
    playfulExtras.checked = preferences.playfulExtras !== false;
    reminderLeadDays.value = String(preferences.reminderLeadDays ?? 1);
    reminderTime.value = preferences.reminderTime || '09:00';
    const root = document.documentElement;
    root.dataset.textSize = textSize.value;
    root.dataset.reducedMotion = String(reducedMotion.checked);
    root.dataset.compactLayout = String(compactLayout.checked);
    const saved = { ...preferences, ...readPreferencesForm(), birthdayReminders: true };
    localStorage.setItem(preferenceKey, JSON.stringify(saved));
    window.dispatchEvent(new CustomEvent('charlotte-preferences', { detail: preferences }));
    // Message type kept as-is: the page shell listens for it when this page is framed.
    if (window.parent !== window) window.parent.postMessage({ type: 'charlotte-theme', preferences: saved }, location.origin);
    updateNotificationHelp();
  }

  try {
    applyPreferences(JSON.parse(localStorage.getItem(preferenceKey) || 'null'));
  } catch (e) {}

  fetch('/api/question-room?view=preferences&user=' + encodeURIComponent(user), { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then(applyPreferences)
    .catch(() => {});

  $('savePreferences').addEventListener('click', (event) => whileDisabled(event.currentTarget, async () => {
    preferencesStatus.textContent = 'Saving our settings…';
    try {
      const result = await postJson('/api/question-room', { action: 'preferences', user, preferences: readPreferencesForm() }, 'Could not save settings.');
      applyPreferences(result.preferences);
      preferencesStatus.textContent = 'Our settings are saved for this profile.';
    } catch (error) {
      preferencesStatus.textContent = error.message;
    }
  }));

  /* ---------- browser notifications ---------- */
  const notificationHelp = $('notificationHelp');
  const REMINDERS_ON = 'Browser reminders are enabled on this device.';
  const REMINDERS_DENIED = 'Browser notifications were not allowed. Our in-app reminders are still on.';

  function updateNotificationHelp() {
    if (!('Notification' in window)) {
      notificationHelp.textContent = 'This browser does not support system notifications. In-app reminders still appear.';
    } else if (Notification.permission === 'granted') {
      notificationHelp.textContent = 'Browser notifications are allowed on this device. Reminders will appear while our site is open.';
    } else if (Notification.permission === 'denied') {
      notificationHelp.textContent = 'Browser notifications are blocked in this device’s settings. In-app reminders still appear.';
    } else {
      notificationHelp.textContent = 'Allow browser notifications for alerts while the site is open. In-app reminders stay on either way.';
    }
  }

  updateNotificationHelp();

  $('enableNotifications').addEventListener('click', async () => {
    if (!('Notification' in window)) {
      preferencesStatus.textContent = 'This browser does not support notifications; in-app reminders remain on.';
      return;
    }
    try {
      if (window.parent !== window) {
        preferencesStatus.textContent = 'Asking this browser to allow reminders…';
        window.parent.postMessage({ type: 'request-browser-reminders' }, location.origin);
      } else {
        const permission = await Notification.requestPermission();
        preferencesStatus.textContent = permission === 'granted' ? REMINDERS_ON : REMINDERS_DENIED;
        updateNotificationHelp();
      }
    } catch (error) {
      preferencesStatus.textContent = 'This browser could not enable notifications here. We can check its notification settings.';
    }
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.type !== 'browser-reminder-permission') return;
    preferencesStatus.textContent = event.data.permission === 'granted' ? REMINDERS_ON : REMINDERS_DENIED;
    updateNotificationHelp();
  });

  /* ---------- profile picture ---------- */
  const avatar = $('avatar');
  const saveAvatar = $('saveAvatar');
  let selectedFile = null;

  fetch('/api/profile?user=' + encodeURIComponent(user))
    .then((res) => res.json())
    .then((json) => {
      if (json.url) avatar.src = json.url;
    })
    .catch(() => {});

  $('avatarInput').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    selectedFile = file;
    const reader = new FileReader();
    reader.onload = () => { avatar.src = reader.result; };
    reader.readAsDataURL(file);
  });

  saveAvatar.addEventListener('click', async () => {
    if (!selectedFile) {
      window.siteDialog.alert('Select a picture first');
      return;
    }
    saveAvatar.disabled = true;
    saveAvatar.textContent = 'Saving...';
    try {
      const data = new FormData();
      data.append('avatar', selectedFile);
      data.append('user', user);
      const json = await api('/api/profile', { method: 'POST', body: data }, 'Failed');
      if (json.url) {
        avatar.src = json.url;
        localStorage.setItem('charlotte-avatar-' + user, json.url);
      }
      window.siteDialog.alert('Profile picture saved!');
    } catch (e) {
      window.siteDialog.alert(e.message);
    } finally {
      saveAvatar.disabled = false;
      saveAvatar.textContent = 'Save profile picture';
    }
  });

  /* ---------- shared accounts ---------- */
  // To add a field to every account, add one line here: [key, label, placeholder, maxLength].
  const ACCOUNT_FIELDS = [
    ['name', 'Account name', 'TikTok', 100],
    ['platform', 'Platform', 'TikTok, YouTube…', 100],
    ['handle', 'Username or handle', '@name', 100],
    ['profileUrl', 'Profile link', 'https://…', 500],
    ['visibility', 'Privacy note', 'Public / private videos', 100],
    ['note', 'Note (optional)', 'Anything we should remember', 300]
  ];

  const sharedAccountsList = $('sharedAccountsList');
  const sharedAccountsStatus = $('sharedAccountsStatus');
  let sharedAccounts = [];

  function accountField(account, [key, labelText, placeholder, maxLength]) {
    const label = document.createElement('label');
    label.className = 'settings-row';
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = key === 'profileUrl' ? 'url' : 'text';
    input.dataset.field = key;
    input.maxLength = maxLength;
    input.placeholder = placeholder;
    input.value = account[key] || '';
    label.appendChild(input);
    return label;
  }

  function profileLink(rawUrl) {
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== 'https:') return null;
      const link = document.createElement('a');
      link.className = 'shared-account-open';
      link.href = url.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open profile ↗';
      return link;
    } catch (e) {
      return null;
    }
  }

  // Copy what is typed in the cards back into the array, so add/remove never lose unsaved edits.
  function syncAccountsFromDom() {
    sharedAccountsList.querySelectorAll('.shared-account').forEach((card, index) => {
      const account = sharedAccounts[index];
      if (!account) return;
      card.querySelectorAll('[data-field]').forEach((input) => {
        account[input.dataset.field] = input.value;
      });
    });
  }

  function renderSharedAccounts() {
    sharedAccountsList.replaceChildren();
    if (!sharedAccounts.length) {
      const empty = document.createElement('p');
      empty.className = 'settings-help';
      empty.textContent = 'No accounts saved yet.';
      sharedAccountsList.appendChild(empty);
    }
    sharedAccounts.forEach((account, index) => {
      const card = document.createElement('article');
      card.className = 'shared-account';
      card.dataset.id = account.id || '';
      const head = document.createElement('div');
      head.className = 'shared-account-head';
      const title = document.createElement('strong');
      title.textContent = account.name || 'Shared account';
      head.appendChild(title);
      const link = account.profileUrl ? profileLink(account.profileUrl) : null;
      if (link) head.appendChild(link);
      const remove = document.createElement('button');
      remove.className = 'remove-account';
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        syncAccountsFromDom();
        sharedAccounts.splice(index, 1);
        renderSharedAccounts();
      });
      head.appendChild(remove);
      const meta = document.createElement('p');
      meta.className = 'shared-account-meta';
      meta.textContent = account.updatedBy ? 'Last updated by ' + account.updatedBy + (account.updatedAt ? ' · ' + formatDateTime12h(account.updatedAt, { dateStyle: 'medium', timeStyle: 'short' }) : '') : 'Shared profile details';
      card.append(head, ...ACCOUNT_FIELDS.map((field) => accountField(account, field)), meta);
      sharedAccountsList.appendChild(card);
    });
  }

  async function loadSharedAccounts() {
    try {
      const result = await api('/api/shared-accounts', undefined, 'Could not load our accounts.');
      sharedAccounts = Array.isArray(result.accounts) ? result.accounts : [];
      renderSharedAccounts();
    } catch (error) {
      sharedAccountsList.replaceChildren();
      const message = document.createElement('p');
      message.className = 'settings-help';
      message.textContent = error.message;
      sharedAccountsList.appendChild(message);
    }
  }

  $('addSharedAccount').addEventListener('click', () => {
    syncAccountsFromDom();
    sharedAccounts.push({ id: crypto.randomUUID(), name: '', platform: '', handle: '', profileUrl: '', visibility: '', note: '' });
    renderSharedAccounts();
    sharedAccountsList.lastElementChild?.querySelector('input')?.focus();
  });

  $('saveSharedAccounts').addEventListener('click', (event) => whileDisabled(event.currentTarget, async () => {
    syncAccountsFromDom();
    const accounts = sharedAccounts.map((account) => {
      const entry = { id: account.id || '' };
      ACCOUNT_FIELDS.forEach(([key]) => {
        entry[key] = String(account[key] || '').trim();
      });
      return entry;
    });
    sharedAccountsStatus.textContent = 'Saving our shared accounts…';
    try {
      const result = await postJson('/api/shared-accounts', { accounts }, 'Could not save our accounts.');
      sharedAccounts = result.accounts || accounts;
      renderSharedAccounts();
      sharedAccountsStatus.textContent = 'Our shared account details are saved.';
    } catch (error) {
      sharedAccountsStatus.textContent = error.message;
    }
  }));

  loadSharedAccounts();

  /* ---------- YouTube client ID ---------- */
  const youtubeClientId = $('youtubeClientId');
  const youtubeClientStatus = $('youtubeClientStatus');

  api('/api/youtube-config', undefined, 'Could not load YouTube setup.')
    .then((result) => {
      youtubeClientId.value = result.clientId || '';
    })
    .catch((error) => {
      youtubeClientStatus.textContent = error.message;
    });

  $('saveYoutubeClientId').addEventListener('click', (event) => whileDisabled(event.currentTarget, async () => {
    youtubeClientStatus.textContent = 'Saving YouTube setup…';
    try {
      const result = await postJson('/api/youtube-config', { clientId: youtubeClientId.value.trim() }, 'Could not save YouTube setup.');
      youtubeClientId.value = result.clientId || '';
      youtubeClientStatus.textContent = result.clientId ? 'YouTube upload setup is saved for both of us.' : 'YouTube upload setup was cleared.';
    } catch (error) {
      youtubeClientStatus.textContent = error.message;
    }
  }));

  /* ---------- testing (dev login only) ---------- */
  // The section stays hidden for Alex, Chloe and signed-out visitors;
  // only the test login sees it, and only the test login can clear.
  const devTestingGroup = $('devTestingGroup');
  if (user === 'dev' && devTestingGroup) {
    devTestingGroup.hidden = false;
    const clearDevData = $('clearDevData');
    const devClearStatus = $('devClearStatus');
    clearDevData.addEventListener('click', (event) => whileDisabled(event.currentTarget, async () => {
      const confirmed = await window.siteDialog.confirm('Remove everything the test login created — bucket-list items, notes, wishes, songs, photos in the gallery index, moods and check-ins? Nothing Alex or Chloe made is touched.', {
        title: 'Clear my test data?',
        confirmText: 'Clear it',
        cancelText: 'Keep it',
        danger: true
      });
      if (!confirmed) return;
      devClearStatus.textContent = 'Clearing your test data…';
      try {
        const result = await postJson('/api/dev-clear', {}, 'Could not clear test data.');
        const removed = result.removed || {};
        const entries = Object.entries(removed);
        const total = entries.reduce((sum, [, count]) => sum + count, 0);
        const lines = [];
        if (total === 0) lines.push('Nothing of yours to clear.');
        else lines.push(`Cleared ${total} thing${total === 1 ? '' : 's'}: ` + entries.map(([store, count]) => `${store} (${count})`).join(', ') + '.');
        const workerRemoved = result.worker && result.worker.removed ? Object.entries(result.worker.removed) : [];
        if (workerRemoved.length) lines.push('Live room: ' + workerRemoved.map(([key, count]) => `${key} (${count})`).join(', ') + '.');
        const warnings = Array.isArray(result.warnings) ? result.warnings : [];
        devClearStatus.textContent = lines.join(' ') + (warnings.length ? ' Notes: ' + warnings.join(' ') : '');
      } catch (error) {
        devClearStatus.textContent = error.message;
      }
    }));
  }

  /* ---------- logout ---------- */
  $('logout').addEventListener('click', () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => {
      localStorage.removeItem('charlotte-user');
      window.location.href = 'login.html';
    });
  });
})();
