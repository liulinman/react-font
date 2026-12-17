import { api, connection } from './connection.js';
import { currentSite, removeInactiveSites, setPracticeSite } from './practice-sites.js';

const menu = 'english-world-context-meaning';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: menu,
    title: 'English World · 查本句含义',
    contexts: ['selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session' || !changes.readingSession) return;
  void removeInactiveSites();
  const { oldValue, newValue } = changes.readingSession;
  if (oldValue?.accessToken && oldValue.accessToken !== newValue?.accessToken) {
    void chrome.tabs.query({}).then(tabs => Promise.all(tabs.map(tab =>
      chrome.tabs.sendMessage(tab.id, { kind: 'reading-reset' }).catch(() => {}))));
  }
});
chrome.permissions.onRemoved.addListener(() => { void removeInactiveSites(); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== menu || tab?.id == null) return;
  try {
    const [script] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [info.frameId ?? 0] },
      files: ['content.js'],
    });
    await chrome.tabs.sendMessage(tab.id, {
      kind: 'read-selection', selected: info.selectionText,
    }, { documentId: script.documentId });
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' }).catch(() => {});
    await chrome.action.setTitle({
      tabId: tab.id, title: '此页面无法读取选词。请在普通网页正文中重试。',
    }).catch(() => {});
  }
});

// Mirror the API's source checks before sending anything. A regular query
// like ?author=Sam is not an auth field. Inspect encoded redirect URLs too.
function carriesCredentials(address) {
  if (/https?:\/\/[^/?#\s]*@/i.test(address) ||
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(address) ||
      /\/(?:access[_-]?token|token|password|secret|auth|session|jsessionid|phpsessid|asp\.?net[_-]?sessionid|sessid|api[_-]?key)[/:=]/i.test(address) ||
      /\bbearer[\s+]+[a-z0-9_-]+/i.test(address)) return true;
  for (const match of address.matchAll(/[?&#;!]([^?&#;=]+)=/g)) {
    const key = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/token|secret|password|passwd|credential|signature|apikey|accesskey|authorization|session(?:id|key)$|sessid$/.test(key) ||
        /^(?:session(?:id|key)?|jsessionid|phpsessid|aspnetsessionid|sessid|auth(?:code|key|user)?|code|sig|jwt|sid|key|ticket|xamz.*|xgoog.*)$/.test(key)) return true;
  }
  return false;
}

// The address comes from Chrome, never from the article's own links or title.
function articleLink(value, anchor) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 4096) return;
    let decoded = value;
    for (let depth = 0; depth < 4; depth++) {
      if (carriesCredentials(decoded)) return;
      if (!/%[a-f0-9]{2}/i.test(decoded)) break;
      if (depth === 3) return;
      decoded = decodeURIComponent(decoded);
    }
    for (const [name, content] of [...url.searchParams]) {
      if (/^(?:expires|exp)$/i.test(name) && /^\d{10,13}$/.test(content) &&
          Number(content) * (content.length < 13 ? 1000 : 1) <= Date.now()) return;
      if (/^(?:utm_.+|fbclid|gclid|msclkid)$/i.test(name)) url.searchParams.delete(name);
    }
    if (!url.hash && typeof anchor === 'string' && /^[\w-]{1,64}$/.test(anchor)) url.hash = anchor;
    if (url.href.length <= 4096) return url.href;
  } catch { /* The question remains saveable without a link. */ }
}

const practiceActions = ['practice/init', 'practice/generate', 'practice/generation', 'practice/grade', 'practice/save', 'practice/status', 'practice/library'];
const generationErrors = new Map([
  ['LEARNING_PRACTICE_TIMEOUT', '出题超时，结果尚未确认，可能已消耗 AI 额度。请勿连续重试。'],
  ['LEARNING_PRACTICE_QUALITY', '题目未通过质量检查，请重试或换一段正文。'],
  ['LEARNING_PRACTICE_FORMAT', '出题服务返回格式异常，请稍后重试。'],
  ['LEARNING_PRACTICE_LENGTH', '生成达到输出上限，请缩短段落后重试。'],
  ['LEARNING_PRACTICE_UNAVAILABLE', '出题服务暂不可用，请稍后重试。'],
]);

async function practice(message, sender) {
  const origin = new URL(sender.url).origin;
  const { readingSession, siteId } = await currentSite(origin);
  if (message.kind === 'practice/init') return { siteId };
  if (!siteId || siteId !== message.siteId) return { disconnected: true };
  const { origin: learningSite, accessToken } = readingSession;
  const call = (path, body) => api(learningSite, path, body, accessToken);
  const { sessionId, requestId, text, answers, questionId, saved } = message.payload ?? {};
  try {
    let payload;
    if (message.kind === 'practice/generate') {
      // No article text leaves the browser before the server confirms the scope.
      const access = await call('practice/access', {});
      if (access?.authorized !== true) return { unsupported: true };
      if ((await currentSite(origin)).siteId !== siteId) return { disconnected: true };
      payload = { text, requestId };
      // Older sites reject unknown fields. Negotiate before sending the text once.
      if (access.supportsDeferred === true) payload.deferred = true;
    } else if (message.kind === 'practice/generation') {
      payload = { requestId };
    } else if (message.kind === 'practice/grade') {
      payload = { sessionId, answers };
    } else if (message.kind === 'practice/save') {
      payload = { sessionId, questionId, saved };
      if (saved && message.includeSource) payload.url = articleLink(sender.url, message.anchor);
    } else if (message.kind === 'practice/library') {
      await chrome.tabs.create({ url: learningSite + '/englishWorld/reading-practices?mode=practice&source=personal&view=favorites' });
      return {};
    } else {
      payload = { sessionId };
    }
    const data = await call(message.kind, payload);
    if ((await currentSite(origin)).siteId !== siteId) return { disconnected: true };
    if (message.kind === 'practice/generate' && !payload.deferred && data?.pending === true) return { unsupported: true };
    return { data };
  } catch (error) {
    if (error.name === 'TimeoutError' && ['practice/generate', 'practice/generation'].includes(message.kind)) {
      return { error: generationErrors.get('LEARNING_PRACTICE_TIMEOUT') };
    }
    if (generationErrors.has(error.errorCode)) {
      return { status: error.status, error: generationErrors.get(error.errorCode) };
    }
    if ([401, 403].includes(error.status)) {
      if ((await currentSite(origin)).siteId === siteId) {
        if (error.status === 401) await chrome.storage.session.remove('readingSession');
        else await chrome.storage.session.set({ readingSession: { origin: learningSite, accessToken } });
      }
      return { disconnected: true };
    }
    if ([200, 404, 405].includes(error.status) && message.kind === 'practice/generate') return { unsupported: true };
    throw error;
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.kind === 'set-practice-site' && sender.url?.startsWith(chrome.runtime.getURL(''))) {
    setPracticeSite(message).then(() => reply({ ok: true }), error => reply({ error: error.message }));
    return true;
  }
  if (sender.tab && sender.frameId === 0 && practiceActions.includes(message?.kind)) {
    practice(message, sender).then(reply, error => reply({ status: error.status, error: error.message }));
    return true;
  }
  if (!sender.tab || !['explain', 'save-v3', 'open-settings'].includes(message?.kind)) return;
  (async () => {
    if (message.kind === 'open-settings') {
      await chrome.runtime.openOptionsPage();
      return {};
    }
    const { origin, accessToken } = await connection();
    if (!origin || !accessToken) return { disconnected: true };
    const data = await api(origin, message.kind, message.payload, accessToken);
    return { data };
  })().then(reply, (error) => reply({
    status: error.status,
    disconnected: error.status === 401,
    expired: error.status === 404 && message.kind === 'save-v3',
    error: error.message || '暂时无法连接，请重试',
  }));
  return true;
});
