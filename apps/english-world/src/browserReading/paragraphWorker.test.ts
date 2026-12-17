import { afterEach, expect, it, vi } from 'vitest';

const worker = import.meta.glob('../../../browser-reading-extension/background.js');
const learning = 'https://learn.example';
const origin = 'https://press.example:9443';
const host = 'https://press.example/*';
const extension = 'chrome-extension://test/';
const page = origin + '/articles/45?ref=politics&utm_source=email';
const article = { tab: { id: 1 }, frameId: 0, url: page };
const deferredAccess = { authorized: true, supportsDeferred: true };
type Sender = Partial<typeof article>;
type Reply = { ok?: boolean; siteId?: string; error?: string; data?: unknown; disconnected?: boolean; unsupported?: boolean };
type Receive = (m: object, s: Sender, reply: (result: Reply) => void) => boolean;
type Store = Record<string, unknown>;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup(scoped = true) {
  let receive!: Receive;
  const session: Store = {
    readingSession: { origin: learning, accessToken: 'local-test', ...(scoped && { scope: 'paragraph-practice', practiceKey: 'one' }) },
  };
  const event = { addListener: vi.fn() };
  const registered = vi.fn();
  const removed = vi.fn();
  const applied = vi.fn();
  const sent = vi.fn(async () => ({}));
  const tabs = [{ id: 1, url: page }, { id: 2, url: 'https://press.example/other' }];
  const changed = vi.fn();
  const chrome = {
    runtime: {
      getURL: (path: string) => extension + path, onInstalled: event,
      onMessage: { addListener: (listener: Receive) => { receive = listener; } },
    },
    storage: {
      local: { get: async () => ({ origin: learning }) },
      session: {
        get: async () => structuredClone(session),
        set: async (changes: Store) => Object.assign(session, structuredClone(changes)),
        remove: async (name: string) => delete session[name],
      },
      onChanged: { addListener: changed },
    },
    permissions: { contains: async () => true, remove: async () => true, onRemoved: event },
    scripting: { registerContentScripts: registered, unregisterContentScripts: removed.mockResolvedValue(undefined), executeScript: applied },
    tabs: { get: async () => tabs[0], query: async () => tabs, sendMessage: sent },
    contextMenus: { onClicked: event },
  };
  vi.stubGlobal('chrome', chrome);
  const response = (data: unknown, status = 200) => new Response(JSON.stringify({ code: status, data }), { status });
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    expect(options.method).toBe('POST');
    return response(path.endsWith('/access') ? deferredAccess : { ok: true });
  });
  vi.stubGlobal('fetch', fetch);
  await Object.values(worker)[0]();
  const route = (message: object, sender: Sender = article) =>
    new Promise<Reply>(resolve => { if (!receive(message, sender, resolve)) resolve({}); });
  const optIn = (enabled: boolean) => route({ kind: 'set-practice-site', origin, enabled, tabId: 1 }, { url: extension + 'popup.html' });
  const init = (url = page) => route({ kind: 'practice/init' }, { ...article, url });
  const payloads = () => fetch.mock.calls.map(([, options]) => JSON.parse(options.body as string));
  return { registered, removed, applied, sent, fetch, session, optIn, route, init, changed, response, payloads };
}

it('keeps word lookup available to a legacy authorization without granting any practice capability', async () => {
  const { optIn, init, route, fetch, registered } = await setup(false);
  expect((await optIn(true)).error).toContain('授权');
  expect(registered).not.toHaveBeenCalled();
  expect((await init()).siteId).toBeFalsy();
  expect((await route({ kind: 'practice/generate', payload: { text: 'private' } })).disconnected).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
  await route({ kind: 'explain', payload: { englishWord: 'bank' } });
  expect(fetch.mock.calls[0][0]).toBe(learning + '/api/browser-reading/explain');
});

it('requires an extension page to opt in, enforces exact origins and clears scripts and state on disable', async () => {
  const { route, optIn, init, fetch, registered, removed, applied, sent } = await setup();
  await route({ kind: 'set-practice-site', origin, tabId: 1, enabled: true });
  expect(registered).not.toHaveBeenCalled();
  expect(await optIn(true)).toEqual({ ok: true });
  const { siteId } = await init();
  expect(siteId).toBeTruthy();
  expect(registered).toHaveBeenCalledWith([expect.objectContaining({
    id: siteId, js: ['practice.js'], matches: [host], persistAcrossSessions: false,
  })]);
  expect(applied).toHaveBeenCalledTimes(1);
  expect((await init('https://press.example/other')).siteId).toBeFalsy();
  expect((await init('https://unrelated.example')).siteId).toBeFalsy();
  await optIn(false);
  expect(removed).toHaveBeenCalledWith({ ids: [siteId] });
  expect(sent).toHaveBeenCalledWith(1, { kind: 'practice-stop', siteId });
  expect((await init()).siteId).toBeFalsy();
  expect(fetch).not.toHaveBeenCalled();
});

it('checks access before sending only the selected text and binds the reply to the same grant', async () => {
  const { route, optIn, init, fetch, session, response, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const generate = { kind: 'practice/generate', siteId, payload: { text: 'One paragraph', requestId: 'r1', url: page, title: 'private' } };
  await route(generate);
  expect(fetch.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['access', 'generate']);
  expect(payloads()).toEqual([{}, { text: 'One paragraph', requestId: 'r1', deferred: true }]);
  expect(fetch.mock.calls[1][1]).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  fetch.mockImplementationOnce(async () => {
    session.readingSession = { origin: learning, accessToken: 'second', scope: 'paragraph-practice', practiceKey: 'two' };
    return response({ authorized: true });
  });
  expect((await route(generate)).disconnected).toBe(true);
  expect(payloads()).toHaveLength(3);
  expect((await init()).siteId).toBeFalsy();
});

it.each([undefined, false, 'true'])('keeps the original payload and timeout when supportsDeferred is %s', async supportsDeferred => {
  const { route, optIn, init, fetch, response, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const timeouts = vi.spyOn(AbortSignal, 'timeout');
  const payload = { text: 'One paragraph', requestId: 'r1' };
  const data = { sessionId: 'legacy' };
  fetch.mockResolvedValueOnce(response({ authorized: true, supportsDeferred })).mockResolvedValueOnce(response(data));
  expect(await route({ kind: 'practice/generate', siteId, payload: { ...payload, deferred: true } })).toEqual({ data });
  expect(payloads()).toEqual([{}, payload]);
  expect(timeouts.mock.calls).toEqual([[70000], [70000]]);
});

it('does not poll an unadvertised pending response or resubmit after a failed deferred request', async () => {
  const { route, optIn, init, fetch, response, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const payload = { text: 'One paragraph', requestId: 'r1' };
  const generate = { kind: 'practice/generate', siteId, payload };
  fetch.mockResolvedValueOnce(response({ authorized: true })).mockResolvedValueOnce(response({ pending: true }));
  expect(await route(generate)).toEqual({ unsupported: true });
  fetch.mockResolvedValueOnce(response(deferredAccess)).mockResolvedValueOnce(response({}, 400));
  expect(await route(generate)).toMatchObject({ status: 400 });
  expect(payloads()).toEqual([{}, payload, {}, { ...payload, deferred: true }]);
});

it('uses short generation requests and polls only by id under the original grant', async () => {
  const { route, optIn, init, fetch, session, response, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const timeouts = vi.spyOn(AbortSignal, 'timeout');
  const payload = { requestId: 'r1', text: 'One paragraph', url: page, title: 'private' };
  const check = { kind: 'practice/generation', siteId, payload };
  fetch.mockResolvedValueOnce(response(deferredAccess)).mockResolvedValueOnce(response({ pending: true }));
  expect(await route({ kind: 'practice/generate', siteId, payload })).toEqual({ data: { pending: true } });
  fetch.mockResolvedValueOnce(response({ sessionId: 's' }));
  expect(await route(check)).toEqual({ data: { sessionId: 's' } });
  expect(fetch.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['access', 'generate', 'generation']);
  expect(payloads()).toEqual([{}, { text: payload.text, requestId: 'r1', deferred: true }, { requestId: 'r1' }]);
  await route({ kind: 'explain', payload: { englishWord: 'bank' } });
  expect(timeouts.mock.calls).toEqual([[70000], [20000], [20000], [70000]]);
  fetch.mockImplementationOnce(async () => {
    session.readingSession = { origin: learning, accessToken: 'second', scope: 'paragraph-practice', practiceKey: 'two' };
    return response({ sessionId: 'private' });
  });
  expect(await route(check)).toEqual({ disconnected: true });
  expect(await route(check)).toEqual({ disconnected: true });
  expect(fetch).toHaveBeenCalledTimes(5);
});

it('reports a timed out poll without resubmitting the paragraph and stops on revoked access', async () => {
  const { route, optIn, init, fetch, response, session, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const check = { kind: 'practice/generation', siteId, payload: { requestId: 'r1' } };
  fetch.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
  expect((await route(check)).error).toMatch(/超时.*可能已消耗.*额度.*请勿连续重试/);
  fetch.mockResolvedValueOnce(response({}, 401));
  expect((await route(check)).disconnected).toBe(true);
  expect(session.readingSession).toBeUndefined();
  expect(payloads()).toEqual([{ requestId: 'r1' }, { requestId: 'r1' }]);
});

it.each([
  ['TIMEOUT', /超时.*可能已消耗.*额度.*请勿连续重试/],
  ['QUALITY', /质量检查.*换一段/],
  ['FORMAT', /格式异常/],
  ['LENGTH', /输出上限.*缩短/],
  ['UNAVAILABLE', /暂不可用/],
])('explains the safe %s code on initial generation and status checks', async (reason, hint) => {
  const { route, optIn, init, fetch, response } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const failure = () => new Response(JSON.stringify({
    code: 503, message: 'Internal server error', errorCode: 'LEARNING_PRACTICE_' + reason,
  }), { status: 503 });
  fetch.mockResolvedValueOnce(response(deferredAccess)).mockResolvedValueOnce(failure()).mockResolvedValueOnce(failure());
  const payload = { text: 'One paragraph', requestId: 'r1' };
  expect((await route({ kind: 'practice/generate', siteId, payload })).error).toMatch(hint);
  expect((await route({ kind: 'practice/generation', siteId, payload })).error).toMatch(hint);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('does not send a paragraph to a revoked or unsupported backend', async () => {
  const { route, optIn, init, fetch, response, payloads, session } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const generate = { kind: 'practice/generate', siteId, payload: { text: 'private' } };
  fetch.mockResolvedValueOnce(response({}, 404));
  expect((await route(generate)).unsupported).toBe(true);
  fetch.mockResolvedValueOnce(response({}, 401));
  expect((await route(generate)).disconnected).toBe(true);
  expect(session.readingSession).toBeUndefined();
  expect(payloads()).toEqual([{}, {}]);
});

it('unregisters scripts and clears private content on logout even if a page is already open', async () => {
  const { session, optIn, init, changed, removed, sent } = await setup();
  await optIn(true);
  const { siteId } = await init();
  delete session.readingSession;
  changed.mock.calls[0][0]({ readingSession: { oldValue: {} } }, 'session');
  await vi.waitFor(() => expect(removed).toHaveBeenCalledWith({ ids: [siteId] }));
  expect(sent).toHaveBeenCalledWith(1, expect.objectContaining({ kind: 'practice-stop', siteId }));
  expect(session.practiceSites).toEqual({});
});

it('uses the real sender article and a stable paragraph id on explicit save only', async () => {
  const { route, optIn, init, payloads } = await setup();
  await optIn(true);
  const { siteId } = await init();
  const id = { sessionId: 's', questionId: 'q' };
  const save = (url: string, saved = true) => route({
    kind: 'practice/save', siteId, includeSource: true, anchor: 'paragraph-1',
    payload: { ...id, saved, url: 'https://forged.example', title: 'private' },
  }, { ...article, url });
  await save(page);
  await save(page + '#existing-router');
  await save(page + '&Access_Token=private');
  await save(page + '#login?code=private');
  await save(page + '&next=%252F%253Faccess_token%253Dsample');
  await save(page + '&redirect=https%3A%2F%2Fuser%40site');
  await save(page + '&expires=1000000000');
  const sessions = ['/article?app_session_id=demo', '/article?siteSessionKey=demo', '/article;jsessionid=demo', '/article?PHPSESSID=demo', '/article?ASP.NET_SessionId=demo',
    '/article?next=https%3A%2F%2Fexample.com%2Farticle%3Bjsessionid%3Ddemo'];
  for (const path of sessions) await save(origin + path);
  await save(page + '&author=Sam');
  await save(page, false);
  await route({ kind: 'practice/grade', siteId, payload: { sessionId: 's', answers: [2, 0], url: page } });
  expect(payloads()).toEqual([
    { ...id, saved: true, url: origin + '/articles/45?ref=politics#paragraph-1' },
    { ...id, saved: true, url: origin + '/articles/45?ref=politics#existing-router' },
    { ...id, saved: true },
    { ...id, saved: true },
    { ...id, saved: true },
    { ...id, saved: true },
    { ...id, saved: true },
    ...sessions.map(() => ({ ...id, saved: true })),
    { ...id, saved: true, url: origin + '/articles/45?ref=politics&author=Sam#paragraph-1' },
    { ...id, saved: false },
    { sessionId: 's', answers: [2, 0] },
  ]);
});
