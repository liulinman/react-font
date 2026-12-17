import { afterEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import html from '../../../browser-reading-extension/popup.html?raw';

const popup = import.meta.glob('../../../browser-reading-extension/popup.js');
const origin = 'https://press.example:9443';
const lookup = { accessToken: 'test-only' };
const practice = { ...lookup, scope: 'paragraph-practice', practiceKey: 'current' };
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!;
const message = () => document.querySelector('#message')!.textContent;

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function load(readingSession: object | null, url = origin + '/article?private=1') {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  const openOptionsPage = vi.fn(async () => {});
  const request = vi.fn(async () => true);
  let practiceSites = {};
  const sendMessage = vi.fn(async ({ enabled }: { enabled: boolean }) => {
    practiceSites = enabled ? { [origin]: { key: 'current', id: 'this-site' } } : {};
    return { ok: true };
  });
  vi.stubGlobal('chrome', {
    runtime: { openOptionsPage, sendMessage },
    tabs: { query: async () => [{ id: 42, url }] },
    storage: { session: { get: async () => ({ readingSession, practiceSites }) } },
    permissions: { request },
  });
  await Object.values(popup)[0]();
  return { toggle: button('practice-toggle'), openOptionsPage, request, sendMessage };
}

it.each([
  { session: null, label: '连接账号' },
  { session: lookup, label: '去授权' },
  { session: { ...lookup, scope: 'paragraph-practice' }, label: '去授权' },
])('offers $label instead of an unusable switch when practice access is missing', async ({ session, label }) => {
  const { toggle, openOptionsPage, request, sendMessage } = await load(session);
  const connect = await screen.findByRole('button', { name: label });
  expect(connect).toBe(button('connect'));
  expect(screen.queryByRole('switch')).toBeNull();
  expect(toggle.disabled).toBe(true);
  connect.click();
  expect(openOptionsPage).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
});

it('keeps the settings link and limits the switch to the current origin', async () => {
  const { toggle, openOptionsPage, request, sendMessage } = await load(practice);
  await vi.waitFor(() => expect(toggle.disabled).toBe(false));
  expect(screen.getByRole('switch', { checked: false })).toBe(toggle);
  expect(document.querySelector('#site')!.textContent).toBe('press.example:9443');
  expect(document.body.textContent).not.toContain('private=1');
  expect(request).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();

  toggle.click();
  expect(toggle.disabled).toBe(true);
  await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
  expect(request).toHaveBeenCalledWith({ origins: ['https://press.example/*'] });
  const command = { kind: 'set-practice-site', origin, tabId: 42 };
  expect(sendMessage).toHaveBeenNthCalledWith(1, { ...command, enabled: true });
  expect(document.body.textContent).toContain('练这段');

  toggle.click();
  await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'));
  expect(request).toHaveBeenCalledTimes(1);
  expect(sendMessage).toHaveBeenNthCalledWith(2, { ...command, enabled: false });
  expect(sendMessage).toHaveBeenCalledTimes(2);
  button('settings').click();
  expect(openOptionsPage).toHaveBeenCalledTimes(1);
});

it('keeps practice off and allows a retry after host permission is denied', async () => {
  const { toggle, request, sendMessage } = await load(practice);
  await vi.waitFor(() => expect(toggle.disabled).toBe(false));
  request.mockResolvedValueOnce(false);
  toggle.click();
  await vi.waitFor(() => expect(toggle.disabled).toBe(false));
  expect(message()).toMatch(/权限|授权|允许/);
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(sendMessage).not.toHaveBeenCalled();
  toggle.click();
  await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
  expect(request).toHaveBeenCalledTimes(2);
});

it('cannot request host access on a browser page', async () => {
  const { toggle, request, sendMessage } = await load(practice, 'chrome://extensions/');
  expect(toggle.disabled).toBe(true);
  toggle.click();
  expect(request).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
});

it('shows the upload boundary before enabling, with collection details available on demand', async () => {
  const { toggle, request, sendMessage } = await load(practice);
  await vi.waitFor(() => expect(toggle.disabled).toBe(false));
  expect(message()).toMatch(/本机.*\s+.*练这段.*学习站点和 AI/);
  const more = screen.getByRole('button', { name: '隐私说明' });
  const privacy = document.getElementById(more.getAttribute('aria-controls')!)!;
  expect(privacy.hidden).toBe(true);
  more.click();
  expect(more.getAttribute('aria-expanded')).toBe('true');
  expect(privacy.hidden).toBe(false);
  expect(privacy.textContent).toMatch(/收藏.*作答记录.*原文链接/);
  more.click();
  expect(more.getAttribute('aria-expanded')).toBe('false');
  expect(privacy.hidden).toBe(true);
  expect(request).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
});

it('keeps the real switch state after the extension rejects a change', async () => {
  const { toggle, sendMessage } = await load(practice);
  await vi.waitFor(() => expect(toggle.disabled).toBe(false));
  sendMessage.mockResolvedValueOnce({ ok: false });
  toggle.click();
  await vi.waitFor(() => expect(message()).toContain('重试'));
  expect(toggle.disabled).toBe(false);
  expect(toggle.getAttribute('aria-checked')).toBe('false');
});
