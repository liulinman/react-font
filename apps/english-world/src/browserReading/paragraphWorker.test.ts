import { afterEach, expect, it, vi } from 'vitest';

const worker = import.meta.glob('../../../browser-reading-extension/background.js');
const learning = 'https://learn.example';
const origin = 'https://press.example:9443';
const host = 'https://press.example/*';
const extension = 'chrome-extension://test/';
const page = origin + '/articles/45?ref=politics&utm_source=email';
const article = { tab: { id: 1 }, frameId: 0, url: page };
type Sender = Partial<typeof article>;
type Reply = { ok?: boolean; siteId?: string; error?: string; data?: unknown; disconnected?: boolean; unsupported?: boolean };
type Receive = (m: object, s: Sender, reply: (result: Reply) => void) => boolean;
type Store = Record<string, unknown>;

afterEach(() => {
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
    return response(path.endsWith('/access') ? { authorized: true } : { ok: true });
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
  expect(payloads()).toEqual([{}, { text: 'One paragraph', requestId: 'r1' }]);
  expect(fetch.mock.calls[1][1]).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  fetch.mockImplementationOnce(async () => {
    session.readingSession = { origin: learning, accessToken: 'second', scope: 'paragraph-practice', practiceKey: 'two' };
    return response({ authorized: true });
  });
  expect((await route(generate)).disconnected).toBe(true);
  expect(payloads()).toHaveLength(3);
  expect((await init()).siteId).toBeFalsy();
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
