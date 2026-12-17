import { afterEach, expect, it, vi } from 'vitest';
import html from '../../../browser-reading-extension/options.html?raw';

const options = import.meta.glob('../../../browser-reading-extension/options.js');

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([false, true])('explains how to recover only if the site returned lookup-only access (practice=%s)', async (practice) => {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  const origin = 'https://learn.example';
  const redirect = 'https://test.chromiumapp.org/english-world';
  let readingSession: Record<string, unknown> = { origin, accessToken: 'old-test-session' };
  // jsdom lacks SubtleCrypto. This case only checks the permission returned by the site.
  vi.stubGlobal('crypto', {
    getRandomValues: crypto.getRandomValues.bind(crypto),
    randomUUID: () => 'fixture-key',
    subtle: { digest: async () => new ArrayBuffer(32) },
  });
  vi.stubGlobal('chrome', {
    runtime: { getManifest: () => ({ version: 'test' }) },
    storage: {
      local: { get: async () => ({ origin }), set: vi.fn() },
      session: {
        get: async () => ({ readingSession }),
        set: async (next: { readingSession: Record<string, unknown> }) => { readingSession = next.readingSession; },
      },
    },
    permissions: { request: async () => true },
    identity: {
      getRedirectURL: () => redirect,
      launchWebAuthFlow: async ({ url }: { url: string }) => {
        const params = new URL(url).searchParams;
        expect(params.get('scope')).toBe('paragraph-practice');
        return redirect + '?code=sample&state=' + params.get('state');
      },
    },
  });
  vi.stubGlobal('fetch', async (url: string) => {
    const data = url.endsWith('/exchange')
      ? { accessToken: 'new-test-session', ...(practice && { scope: 'paragraph-practice' }) }
      : {};
    return new Response(JSON.stringify({ code: 200, data }));
  });
  await Object.values(options)[0]();
  const submit = document.querySelector<HTMLButtonElement>('button[type=submit]')!;
  await vi.waitFor(() => expect(submit.disabled).toBe(false));
  expect(submit.textContent).toBe('重新授权');
  submit.click();
  await vi.waitFor(() => expect(readingSession.accessToken).toBe('new-test-session'));
  await vi.waitFor(() => expect(submit.disabled).toBe(false));
  const feedback = document.querySelector('#feedback')!.textContent;
  if (practice) {
    expect(feedback).toBe('');
    expect(document.querySelector('#status-detail')!.textContent).toContain('已支持查词和段落练习');
    expect(readingSession.practiceKey).toBeTruthy();
  } else {
    expect(feedback).toMatch(/授权窗口.*Shift.*刷新/);
    expect(readingSession.practiceKey).toBeUndefined();
  }
});
