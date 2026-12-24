// Hotkeys go to the page in the active tab
chrome.commands.onCommand.addListener(async cmd => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.tabs.sendMessage(tab.id, { cmd }).catch(() => {});
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const tabId = sender.tab?.id;
  // Pages ask which tab they are, to pick up a recording/playback that was running in this tab
  if (m.hello) return reply(tabId ?? null);
  if ('badge' in m && tabId != null) {
    chrome.action.setBadgeText({ tabId, text: m.badge });
    chrome.action.setBadgeBackgroundColor({ tabId, color: m.badge === 'REC' ? '#c62a2f' : '#1f7a4d' });
  }
});

// Closing the tab that was recording or playing ends it
chrome.tabs.onRemoved.addListener(async tabId => {
  const { recording, run } = await chrome.storage.local.get(['recording', 'run']);
  if (recording?.tabId === tabId) chrome.storage.local.remove('recording');
  if (run?.tabId === tabId) chrome.storage.local.remove('run');
});
