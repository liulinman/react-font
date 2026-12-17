import { afterEach, expect, it, vi } from 'vitest';
import script from '../../../browser-reading-extension/practice.js?raw';

const sentences = [
  'After Ashford reserved a lane for buses, the morning service reached the station early.',
  'The trains still left on the hour and half past, with a short walk to the platforms.',
  'On another route, the morning service began earlier and the last departure was later.',
  'The spacing between departures remained the same.',
];
const exercise = {
  sessionId: 'session', sentences,
  questions: [
    { id: 'first', type: 'single', stem: 'What did commuters gain?', options: ['Sleep', 'Money', 'Time', 'Comfort'] },
    { id: 'second', type: 'tfng', stem: 'The schedule expanded.', options: ['TRUE', 'FALSE', 'NOT GIVEN'] },
  ],
};
const results = [
  { id: 'first', choice: 1, key: 2, saved: false, why: '推断甲', refs: [0, 1] },
  { id: 'second', choice: 0, key: 0, saved: false, why: '推断乙', refs: [2, 3] },
];

type Message = { kind: string; payload?: { text?: string; saved?: boolean }; siteId: string };
type Listener = (message: Message) => void;
let receive: Listener | undefined;
const siteId = 'only-this-website';
const roots = new Map<Element, ShadowRoot>();
const highlights = new Map<string, Range[]>();
const row = (id: string) => document.getElementById(id)!;
const trigger = (id: string) => roots.get(row(id).querySelector('[data-ew-trigger]')!)!.querySelector('button')!;
const panel = () => roots.get(document.querySelector('[data-ew-practice]')!)!;
const click = (selector: string) => panel().querySelector<HTMLElement>(selector)!.click();
const star = (i: number) => panel().querySelectorAll<HTMLButtonElement>('.star')[i];

async function load(enabled = true) {
  document.body.innerHTML = '<h1>Unrelated title</h1><p id="a">After <em>Ashford</em>' +
    '<span hidden> DO NOT UPLOAD </span>' + sentences.join(' ').slice('After Ashford'.length) + '</p>' +
    '<p id="b">The next section contains new information. ' + sentences.join(' ') + '</p>' +
    '<div contenteditable="true"><p id="edit">' + sentences.join(' ') + '</p></div>';
  const attach = HTMLElement.prototype.attachShadow;
  vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, options) {
    expect(options.mode).toBe('closed');
    const shadow = attach.call(this, options);
    roots.set(this, shadow);
    return shadow;
  });
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ top: 40 }) });
  Object.defineProperty(document, 'adoptedStyleSheets', { configurable: true, writable: true, value: [] });
  const send = vi.fn(async (message: Message): Promise<unknown> => {
    switch (message.kind) {
      case 'practice/init': return { siteId: enabled ? siteId : null };
      case 'practice/generate': return { data: exercise };
      case 'practice/grade': return { data: { results: structuredClone(results) } };
      case 'practice/status': return { data: { savedIds: [] } };
      case 'practice/save': return { data: { saved: message.payload?.saved } };
    }
  });
  const chrome = { runtime: {
    sendMessage: send, onMessage: {
      addListener(fn: Listener) { receive = fn; },
      removeListener() { receive = undefined; },
    },
  } };
  const run = new Function('chrome', 'CSSStyleSheet', 'CSS', 'Highlight', script);
  run(chrome, class { replaceSync() {} }, { highlights }, function (...ranges: Range[]) { return ranges; });
  await Promise.resolve();
  await Promise.resolve();
  return send;
}

afterEach(() => {
  receive?.({ kind: 'practice-stop', siteId });
  document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
  roots.clear();
  highlights.clear();
  vi.restoreAllMocks();
});

async function answer() {
  row('a').focus();
  trigger('a').click();
  await vi.waitFor(() => expect(panel().querySelectorAll('fieldset')).toHaveLength(2));
  click('.tf label');
  click('label');
  click('fieldset:first-child label:nth-child(2)');
}

it('does not scan or modify a disabled origin', async () => {
  const send = await load(false);
  expect(row('a').hasAttribute('tabindex')).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
});

it('offers only one trigger, preserves text selection and sends just the visible chosen paragraph', async () => {
  const send = await load();
  expect(row('edit').hasAttribute('tabindex')).toBe(false);
  expect(document.querySelector('h1')!.hasAttribute('tabindex')).toBe(false);
  row('b').dispatchEvent(new Event('pointerover', { bubbles: true }));
  row('a').focus();
  expect(row('b').querySelector('[data-ew-trigger]')!.hasAttribute('hidden')).toBe(true);
  const host = row('a').querySelector<HTMLElement>('[data-ew-trigger]')!;
  row('a').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  expect(host.hidden).toBe(true);
  window.getSelection()!.selectAllChildren(row('a').querySelector('em')!);
  document.dispatchEvent(new Event('pointerup'));
  trigger('a').click();
  expect(window.getSelection()!.toString()).toBe('Ashford');
  expect(send).toHaveBeenCalledTimes(1);
  window.getSelection()!.removeAllRanges();
  document.dispatchEvent(new Event('selectionchange'));
  expect(host.hidden).toBe(false);
  trigger('a').click();
  expect(send).toHaveBeenLastCalledWith({
    kind: 'practice/generate', siteId, payload: { text: sentences.join(' '), requestId: expect.any(String) },
  });
  await vi.waitFor(() => expect(panel().querySelectorAll('label')).toHaveLength(7));
  expect(panel().textContent).not.toMatch(/答案正确|推断|收藏|看依据/);
  expect(panel().querySelector<HTMLButtonElement>('.submit')!.disabled).toBe(true);
  receive!({ kind: 'practice-stop', siteId });
  expect(document.querySelector('[data-ew-trigger],[data-ew-practice],p[tabindex]')).toBeNull();
});

it('retries the same generation, ignores late responses and retains per-paragraph progress', async () => {
  const send = await load();
  send.mockResolvedValueOnce({ error: '生成失败' });
  row('a').focus();
  trigger('a').click();
  await vi.waitFor(() => expect(panel().textContent).toContain('生成失败'));
  let resolve!: (value: unknown) => void;
  send.mockImplementationOnce(() => new Promise(accept => { resolve = accept; }));
  click('.status button');
  expect(send.mock.calls[2]).toEqual(send.mock.calls[1]);
  click('.collapse');
  trigger('a').click();
  expect(send).toHaveBeenCalledTimes(3);
  row('b').focus();
  trigger('b').click();
  await vi.waitFor(() => expect(panel().querySelectorAll('fieldset')).toHaveLength(2));
  click('.tf label');
  resolve({ data: { ...exercise, questions: [{ ...exercise.questions[0], stem: 'First article' }, exercise.questions[1]] } });
  await new Promise(accept => setTimeout(accept, 0));
  expect(panel().textContent).not.toContain('First article');
  row('a').focus();
  trigger('a').click();
  expect(panel().textContent).toContain('First article');
  expect(panel().querySelector('input:checked')).toBeNull();
  row('b').focus();
  trigger('b').click();
  expect(panel().querySelector('.tf input:checked')).not.toBeNull();
  expect(send).toHaveBeenCalledTimes(4);
});

it('submits both choices once, keeps them on failure and toggles native highlights without modifying links', async () => {
  const send = await load();
  await answer();
  send.mockResolvedValueOnce({ status: 503 });
  click('.submit');
  expect(send).toHaveBeenLastCalledWith({ kind: 'practice/grade', siteId, payload: { sessionId: 'session', answers: [1, 0] } });
  await vi.waitFor(() => expect(panel().textContent).toContain('重试提交'));
  expect(panel().querySelectorAll('input:checked')).toHaveLength(2);
  click('.submit');
  await vi.waitFor(() => expect(panel().querySelectorAll('.review')).toHaveLength(2));
  expect(panel().textContent).toContain('答对 1 / 2');
  expect(panel().textContent).toContain('推断甲');
  expect(panel().textContent).toContain('推断乙');
  click('.proof');
  expect(highlights.get('ew-practice-proof')?.[1].toString()).toBe(sentences[1]);
  click('.review+.review .proof');
  expect(highlights.get('ew-practice-proof')?.[0].toString()).toBe(sentences[2]);
  click('.review+.review .proof');
  expect(highlights.size).toBe(0);
  expect(row('a').querySelector('em')!.textContent).toBe('Ashford');
  expect(send.mock.calls.map(([m]) => m.kind)).toEqual(['practice/init', 'practice/generate', 'practice/grade', 'practice/grade']);
});

it('saves one question with an anchor only after grading, retries, undoes removal and syncs on focus', async () => {
  const send = await load();
  await answer();
  click('.submit');
  await vi.waitFor(() => expect(star(1)).toBeDefined());
  expect(panel().textContent).toContain('原文链接');
  send.mockResolvedValueOnce({ error: '网络错误' });
  star(1).click();
  star(1).click();
  expect(send).toHaveBeenCalledTimes(4);
  expect(send).toHaveBeenLastCalledWith({
    kind: 'practice/save', siteId, payload: { sessionId: 'session', questionId: 'second', saved: true },
    includeSource: true, anchor: 'a',
  });
  await vi.waitFor(() => expect(panel().textContent).toContain('网络错误'));
  expect(star(1).getAttribute('aria-pressed')).toBe('false');
  star(1).click();
  await vi.waitFor(() => expect(star(1).getAttribute('aria-pressed')).toBe('true'));
  expect(star(0).getAttribute('aria-pressed')).toBe('false');
  star(1).click();
  expect(send).toHaveBeenLastCalledWith({
    kind: 'practice/save', siteId, payload: { sessionId: 'session', questionId: 'second', saved: false },
  });
  await vi.waitFor(() => expect(panel().textContent).toContain('撤销'));
  click('.hint button');
  await vi.waitFor(() => expect(star(1).getAttribute('aria-pressed')).toBe('true'));
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(star(1).getAttribute('aria-pressed')).toBe('false'));
  expect(send.mock.calls.filter(([m]) => m.kind === 'practice/status')).toHaveLength(1);
  send.mockResolvedValueOnce({ disconnected: true });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(document.querySelector('[data-ew-practice]')).toBeNull());
  expect(row('a').hasAttribute('tabindex')).toBe(false);
});
