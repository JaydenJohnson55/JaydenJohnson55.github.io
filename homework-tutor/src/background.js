// Clicking the toolbar button or the buddy shares that page and opens the
// tutor. Chrome grants access to that one tab only, unless the student has
// turned on "Keep my buddy on every page".
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

const share = (tabId) => chrome.storage.session.set({ shared: { tabId, at: Date.now() } });

async function showBuddy(tabId, state = 'idle') {
  const { look, spot } = await chrome.storage.local.get(['look', 'spot']);
  await chrome.scripting.executeScript({ target: { tabId }, files: ['board.js'] });
  await chrome.tabs.sendMessage(tabId, { type: 'buddy', look, spot, state });
}

chrome.action.onClicked.addListener((tab) => {
  // Opening the panel has to happen first, while the click still counts.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  share(tab.id);
  showBuddy(tab.id).catch(() => {}); // Chrome's own pages can't be shared
});

chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab) return;
  if (m.type === 'buddy-moved') chrome.storage.local.set({ spot: { x: Number(m.x), y: Number(m.y) } });
  if (m.type === 'buddy-click') {
    chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(console.error);
    share(sender.tab.id);
  }
});

async function everywhere(tabId) {
  const { everyPage } = await chrome.storage.local.get('everyPage');
  if (!everyPage || !(await chrome.permissions.contains({ origins: ['<all_urls>'] }))) return;
  await showBuddy(tabId);
  await share(tabId);
}
chrome.tabs.onActivated.addListener(({ tabId }) => everywhere(tabId).catch(() => {}));
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === 'complete' && tab.active) everywhere(tabId).catch(() => {});
});
