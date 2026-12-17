import { sitePattern, currentSite } from './practice-sites.js';

const toggle = document.querySelector('#practice-toggle');
const site = document.querySelector('#site');
const status = document.querySelector('#message');
const settings = document.querySelector('#settings');
settings.onclick = () => chrome.runtime.openOptionsPage();
let origin, tabId;

async function refresh() {
  const { readingSession, siteId } = await currentSite(origin);
  const connected = !!readingSession?.accessToken;
  toggle.disabled = !origin || !connected || !readingSession.practiceKey || readingSession.scope !== 'paragraph-practice';
  toggle.setAttribute('aria-checked', String(!!siteId));
  settings.textContent = connected ? '账号设置' : '连接账号';
  status.className = '';
  if (!connected) status.textContent = '请先连接学习账号。';
  else if (!origin) status.textContent = '请在普通网页打开此菜单。';
  else if (toggle.disabled) status.textContent = '请在账号设置中重新授权，或连接支持练习的学习站点。查词仍可使用。';
  else status.textContent = siteId ? '已开启。移到英文段落末尾，点击「练这段」。' : '';
}

function report(message) {
  status.className = 'error';
  status.textContent = message;
}

toggle.onclick = async () => {
  const enabled = toggle.getAttribute('aria-checked') !== 'true';
  toggle.disabled = true;
  status.textContent = enabled ? '正在开启…' : '正在关闭…';
  try {
    if (enabled && !await chrome.permissions.request({ origins: [sitePattern(origin)] })) {
      await refresh();
      return report('未授予本站权限，练习保持关闭。');
    }
    const result = await chrome.runtime.sendMessage({ kind: 'set-practice-site', origin, tabId, enabled });
    await refresh();
    if (!result?.ok) report(result?.error || '未能切换，请刷新网页后重试。');
  } catch {
    await refresh();
    report('未能切换，请检查本站权限后重试。');
  }
};

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (/^https?:\/\//.test(tab?.url)) {
    origin = new URL(tab.url).origin;
    site.textContent = new URL(origin).host;
    tabId = tab.id;
  }
  await refresh();
}

init().catch(() => report('无法读取当前网页，请重新打开菜单。'));
