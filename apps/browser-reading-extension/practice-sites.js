// Match patterns cannot restrict a port. Keep the origin (including port) and
// the current authorization in session storage, never in the article's DOM.
export function sitePattern(origin) {
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw new Error('请在普通网页开启练习。');
  return url.protocol + '//' + url.hostname + '/*';
}

export async function currentSite(origin) {
  const { readingSession, practiceSites = {} } = await chrome.storage.session.get(['readingSession', 'practiceSites']);
  const entry = practiceSites[origin];
  const siteId = readingSession?.scope === 'paragraph-practice' && readingSession.accessToken &&
    readingSession.practiceKey && entry?.key === readingSession.practiceKey ? entry.id : null;
  return { readingSession, practiceSites, siteId };
}

async function stopSite(origin, entry, sites, session) {
  const pattern = sitePattern(origin);
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map(tab => chrome.tabs.sendMessage(tab.id, { kind: 'practice-stop', siteId: entry.id })
    .catch(() => {})));
  await chrome.scripting.unregisterContentScripts({ ids: [entry.id] }).catch(() => {});
  // Never remove the English World connection permission or a port sibling's grant.
  if (session?.origin && sitePattern(session.origin) === pattern) return;
  if (Object.keys(sites).some(other => sitePattern(other) === pattern)) return;
  await chrome.permissions.remove({ origins: [pattern] }).catch(() => {});
}

// Serialize mutations so that competing popups / disconnects cannot drop another site's preference.
let changes = Promise.resolve();
function enqueue(change) {
  const result = changes.then(change);
  changes = result.catch(() => {});
  return result;
}

export function setPracticeSite({ origin, enabled, tabId }) {
  return enqueue(async () => {
    const pattern = sitePattern(origin);
    const { readingSession, practiceSites, siteId } = await currentSite(origin);
    if (!enabled) {
      const entry = practiceSites[origin];
      if (!entry) return;
      delete practiceSites[origin];
      await chrome.storage.session.set({ practiceSites });
      await stopSite(origin, entry, practiceSites, readingSession);
      return;
    }
    if (!readingSession?.accessToken || !readingSession.practiceKey || readingSession.scope !== 'paragraph-practice') {
      throw new Error('请先在账号设置中重新授权段落练习。');
    }
    if (!await chrome.permissions.contains({ origins: [pattern] })) throw new Error('请先授予本站权限。');
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || new URL(tab.url).origin !== origin) throw new Error('网页已更改，请重新打开菜单。');
    if (siteId) return;
    const id = 'ew-' + crypto.randomUUID();
    await chrome.scripting.registerContentScripts([{
      id, matches: [pattern], js: ['practice.js'], persistAcrossSessions: false, runAt: 'document_idle',
    }]);
    practiceSites[origin] = { id, key: readingSession.practiceKey };
    try {
      await chrome.storage.session.set({ practiceSites });
      const inject = tabId => chrome.scripting.executeScript({ target: { tabId }, files: ['practice.js'] });
      await inject(tabId);
      const tabs = await chrome.tabs.query({ url: pattern });
      await Promise.all(tabs.filter(other => other.id !== tabId && other.url && new URL(other.url).origin === origin)
        .map(other => inject(other.id).catch(() => {})));
    } catch {
      delete practiceSites[origin];
      await chrome.storage.session.set({ practiceSites });
      await stopSite(origin, { id }, practiceSites, readingSession);
      throw new Error('此页面无法开启练习，请在普通文章网页重试。');
    }
  });
}

export function removeInactiveSites() {
  return enqueue(async () => {
    const { readingSession, practiceSites } = await currentSite();
    for (const [origin, entry] of Object.entries(practiceSites)) {
      if (readingSession?.practiceKey === entry.key && readingSession?.scope === 'paragraph-practice' &&
          await chrome.permissions.contains({ origins: [sitePattern(origin)] })) continue;
      delete practiceSites[origin];
      await chrome.storage.session.set({ practiceSites });
      await stopSite(origin, entry, practiceSites, readingSession);
    }
  });
}
