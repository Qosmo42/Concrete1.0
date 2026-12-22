/**
 * Enhanced Chrome Apps — Background Service Worker
 *
 * 1. Intercepts navigations to `chrome://apps/` and redirects to the
 *    extension's enhanced Apps page (`apps/apps.html`).
 * 2. Supports a one-time bypass so the user can still open native
 *    `chrome://apps/` whenever needed (e.g. to uninstall an app).
 * 3. Opens the enhanced Apps page when the toolbar icon is clicked.
 */

const APPS_PAGE_URL = chrome.runtime.getURL('apps/apps.html');
const BYPASS_STORAGE_KEY = 'ecaBypassUntil';

function isNativeAppsUrl(url) {
  if (typeof url !== 'string') return false;
  return url === 'chrome://apps' || url === 'chrome://apps/' || url.startsWith('chrome://apps/?') || url.startsWith('chrome://apps/#');
}

async function shouldBypassRedirect() {
  try {
    const data = await chrome.storage.session.get(BYPASS_STORAGE_KEY);
    const until = Number(data?.[BYPASS_STORAGE_KEY] || 0);
    if (Date.now() < until) {
      await chrome.storage.session.remove(BYPASS_STORAGE_KEY);
      return true;
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab?.url;
  if (!isNativeAppsUrl(url)) return;
  if (changeInfo.status && changeInfo.status !== 'loading' && !changeInfo.url) return;

  if (await shouldBypassRedirect()) return;

  try {
    await chrome.tabs.update(tabId, { url: APPS_PAGE_URL });
  } catch (err) {
    console.warn('[Enhanced Chrome Apps] 重定向失败:', err);
  }
});

chrome.action.onClicked.addListener(async () => {
  try {
    const existing = await chrome.tabs.query({ url: APPS_PAGE_URL });
    if (existing.length > 0 && existing[0].id != null) {
      await chrome.tabs.update(existing[0].id, { active: true });
      if (existing[0].windowId != null) {
        await chrome.windows.update(existing[0].windowId, { focused: true });
      }
      return;
    }
    await chrome.tabs.create({ url: APPS_PAGE_URL });
  } catch (err) {
    console.warn('[Enhanced Chrome Apps] 打开页面失败:', err);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'OPEN_NATIVE_APPS') {
    (async () => {
      try {
        await chrome.storage.session.set({
          [BYPASS_STORAGE_KEY]: Date.now() + 8000,
        });
        await chrome.tabs.create({ url: 'chrome://apps/' });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }
  return false;
});
