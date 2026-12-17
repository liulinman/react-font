import { sitePattern, currentSite } from './practice-sites.js';

const toggle = document.querySelector('#practice-toggle');
const state = document.querySelector('#state');
const site = document.querySelector('#site');
const status = document.querySelector('#message');
const settings = document.querySelector('#settings');
const connect = document.querySelector('#connect');
const more = document.querySelector('#more');
const privacy = document.querySelector('#privacy');
let origin, tabId;

function show(kind, text) {
  document.body.dataset.state = kind;
  status.textContent = text;
}

settings.onclick = connect.onclick = () => chrome.runtime.openOptionsPage()
  .catch(() => show('error', '未能打开账号设置，请重试。'));

more.onclick = () => {
  privacy.hidden = !privacy.hidden;
  more.setAttribute('aria-expanded', String(!privacy.hidden));
};

async function refresh() {
  const { readingSession, siteId } = await currentSite(origin);
  const connected = !!readingSession?.accessToken;
  const authorized = connected && !!readingSession.practiceKey && readingSession.scope === 'paragraph-practice';
  toggle.hidden = toggle.disabled = !origin || !authorized;
  toggle.setAttribute('aria-checked', String(!!siteId));
  state.textContent = toggle.hidden ? '' : siteId ? '已开启' : '已关闭';
  connect.hidden = authorized;
  connect.textContent = connected ? '去授权' : '连接账号';
  settings.hidden = !authorized;

  if (!connected) return show('connect', '连接学习账号后，即可开启本站练习。');
  if (!authorized) return show('authorize', '当前只能查词。请在账号设置中\n点击「重新授权」，允许段落练习。');
  if (!origin) return show('unavailable', '请打开一篇网页文章，再来开启段落练习。');
  if (siteId) return show('on', '将鼠标移到英文段落，点段末的「练这段」');
  show('off', '开启后在本机识别本站英文段落。\n点「练这段」才将该段发给学习站点和 AI。');
}

toggle.onclick = async () => {
  const enabled = toggle.getAttribute('aria-checked') !== 'true';
  toggle.disabled = true;
  show('busy', enabled ? '正在开启…' : '正在关闭…');
  let error;
  try {
    if (enabled && !await chrome.permissions.request({ origins: [sitePattern(origin)] })) {
      error = '未获得本站权限。再次开启练习时，请允许扩展访问本站。';
    } else {
      const result = await chrome.runtime.sendMessage({ kind: 'set-practice-site', origin, tabId, enabled });
      if (!result?.ok) error = result?.error || '未能切换，请刷新网页后重试。';
    }
  } catch {
    error = '未能切换，请检查本站权限后重试。';
  }
  await refresh().catch(unavailable);
  if (error && !toggle.hidden) show('error', error);
};

function unavailable() {
  toggle.hidden = toggle.disabled = true;
  state.textContent = '';
  settings.hidden = false;
  show('error', '无法读取当前状态，请重新打开菜单。');
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (/^https?:\/\//.test(tab?.url)) {
    const url = new URL(tab.url);
    origin = url.origin;
    site.textContent = url.host;
    tabId = tab.id;
  }
  await refresh();
}

init().catch(unavailable);
