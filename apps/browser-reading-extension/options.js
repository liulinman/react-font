import { api, connection, siteOrigin } from './connection.js';

const form = document.querySelector('form');
const field = document.querySelector('#origin');
const status = document.querySelector('#status');
const statusTitle = document.querySelector('#status-title');
const statusDetail = document.querySelector('#status-detail');
const originHint = document.querySelector('#origin-hint');
const feedback = document.querySelector('#feedback');
const disconnect = document.querySelector('#disconnect');
const submit = form.querySelector('button[type=submit]');
document.querySelector('#version').textContent = `v${chrome.runtime.getManifest().version}`;
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

async function refresh() {
  const { origin, accessToken, scope, practiceKey } = await connection();
  const connected = Boolean(accessToken);
  if (origin) field.value = origin;
  field.readOnly = connected;
  disconnect.hidden = !connected;
  submit.textContent = connected ? '重新授权' : '连接账号';
  originHint.textContent = connected ? '如需切换站点，请先断开连接。' : '填写你登录 English World 时使用的网址。';
  status.dataset.state = connected ? 'connected' : 'disconnected';
  statusTitle.textContent = connected ? '已连接' : '尚未连接';
  statusDetail.textContent = !connected ? '登录并授权后即可在网页查词。'
    : scope === 'paragraph-practice' && practiceKey ? '已支持查词和段落练习。在阅读网页的工具栏中开启练习。'
    : '当前可查词。点「重新授权」，选择「允许查词、收词和段落练习」。';
}

function showFeedback(message = '', isError = false) {
  feedback.dataset.error = String(isError);
  feedback.textContent = message;
}

function busy(value) {
  field.disabled = value;
  submit.disabled = value;
  disconnect.disabled = value;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  busy(true);
  showFeedback('正在请求授权…');
  try {
    const origin = siteOrigin(field.value);
    const pattern = new URL(origin);
    const granted = await chrome.permissions.request({ origins: [`${pattern.protocol}//${pattern.hostname}/*`] });
    if (!granted) throw new Error('需要授予访问该网站的权限');
    const verifier = random();
    const state = random();
    const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const redirect = chrome.identity.getRedirectURL('english-world');
    const page = new URL('/englishWorld/browser-reading/connect', origin);
    page.search = new URLSearchParams({ redirect, challenge, state, scope: 'paragraph-practice' });
    const final = new URL(await chrome.identity.launchWebAuthFlow({ url: page.href, interactive: true }));
    if (final.origin + final.pathname !== redirect || final.searchParams.get('state') !== state) {
      throw new Error('扩展授权响应无效');
    }
    const previous = await connection();
    const { accessToken, scope } = await api(origin, 'exchange', { code: final.searchParams.get('code'), verifier });
    if (!accessToken) throw new Error('扩展授权响应无效');
    if (previous.accessToken) {
      try {
        await api(previous.origin, 'revoke', {}, previous.accessToken);
      } catch (error) {
        await api(origin, 'revoke', {}, accessToken).catch(() => {});
        throw error;
      }
    }
    await chrome.storage.local.set({ origin });
    // Never reuse an opt-in or a page's exercise after reauthorizing, even on the same host.
    const readingSession = { origin, accessToken };
    if (scope === 'paragraph-practice') Object.assign(readingSession, { scope, practiceKey: crypto.randomUUID() });
    await chrome.storage.session.set({ readingSession });
    await refresh();
    showFeedback(scope === 'paragraph-practice' ? ''
      : '本次仅授权了查词。请重新授权，在授权窗口按 ⌘ + Shift + R（Windows 或 Linux 用 Ctrl + Shift + R）刷新。若仍没有段落练习，请确认学习站点支持此功能。');
  } catch (error) {
    showFeedback(error.message || '连接失败，请重试。', true);
  } finally {
    busy(false);
  }
});

disconnect.addEventListener('click', async () => {
  busy(true);
  showFeedback('正在断开连接…');
  try {
    const { origin, accessToken } = await connection();
    await chrome.storage.session.remove('readingSession');
    await refresh();
    if (accessToken) await api(origin, 'revoke', {}, accessToken);
    showFeedback();
  } catch (error) {
    showFeedback('请检查连接状态。若已在本机断开，服务器端撤销可能尚未完成。', true);
  } finally {
    busy(false);
  }
});

refresh().then(() => busy(false), () => {
  status.dataset.state = 'unknown';
  statusTitle.textContent = '暂时无法读取连接状态';
  statusDetail.textContent = '刷新此页后重试。';
});
