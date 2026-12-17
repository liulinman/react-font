import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

const script = readFileSync(resolve(process.cwd(), '../browser-reading-extension/content.js'), 'utf8');
const boot = new Function('chrome', 'CSSStyleSheet', 'ResizeObserver', script);
const marker = globalThis as typeof globalThis & { englishWorldReadingCard?: boolean };

afterEach(() => {
  document.querySelectorAll('[data-test-extension-card]').forEach((node) => node.remove());
  document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
  delete marker.englishWorldReadingCard;
  vi.restoreAllMocks();
});

function openCard(html: string, selected = 'bank', tag = 'p') {
  const paragraph = document.createElement(tag);
  paragraph.innerHTML = html;
  document.body.append(paragraph);
  const range = document.createRange();
  range.selectNodeContents(paragraph.querySelector('b:last-child')!);
  range.getBoundingClientRect = () => new DOMRect(30, 50, 10, 10);
  window.getSelection()!.addRange(range);

  let show!: (message: { kind: string; selected: string }, sender: null, reply: () => void) => void;
  let root!: ShadowRoot;
  const attach = HTMLElement.prototype.attachShadow;
  vi.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, options) {
    this.setAttribute('data-test-extension-card', '');
    root = attach.call(this, options);
    return root;
  });
  const sendMessage = vi.fn();
  let resolveQuery!: (value: unknown) => void;
  sendMessage.mockImplementationOnce(() => new Promise((accept) => { resolveQuery = accept; }));
  boot({ runtime: { sendMessage, onMessage: { addListener: (callback: typeof show) => { show = callback; } } } },
    class { replaceSync() {} }, class { observe() {} disconnect() {} });
  show({ kind: 'read-selection', selected }, null, () => {});
  return { root, sendMessage, resolveQuery };
}

it('anchors the second visible word and excludes hidden text from the request', () => {
  const { root, sendMessage } = openCard('From the bank, we saw the <span hidden>private metadata </span>river <b>bank</b>.');
  expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'explain',
    payload: expect.objectContaining({ context: 'From the bank, we saw the river <target>bank</target>.' }),
  }));
  root.querySelector('button')!.click();
});

it('separates words across a line break and ignores a query that completes after dismissal', async () => {
  const { root, sendMessage, resolveQuery } = openCard('We rested by the river<br><b>bank</b>.');
  expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    payload: expect.objectContaining({ context: 'We rested by the river <target>bank</target>.' }),
  }));
  root.querySelector('button')!.click();
  resolveQuery({ data: { meaning: '河岸' } });
  await Promise.resolve();
  expect(root.host.isConnected).toBe(false);
  expect(root.textContent).not.toContain('河岸');
});

it('marks a heading as a fragment and presents common meanings without a sentence translation', async () => {
  const { root, sendMessage, resolveQuery } = openCard('Key <b>Considerations</b>.', 'Considerations', 'h2');
  expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    payload: expect.objectContaining({ context: 'Key <target>Considerations</target>.', contextKind: 'fragment' }),
  }));
  resolveQuery({ data: { mode: 'dictionary', lemma: 'consideration', meaning: '考虑；注意事项',
    sentence: 'Key Considerations.', source: { url: 'https://example.test' }, wordExists: true, saved: false,
  } });
  await vi.waitFor(() => expect(root.textContent).toContain('常见释义'));
  expect(root.textContent).toContain('原文片段');
  expect(root.textContent).toContain('考虑；注意事项');
  expect(root.textContent).not.toContain('整句译文');
});

it('shows a Chinese retry message for an internal server error and lets the reader retry', async () => {
  const { root, sendMessage, resolveQuery } = openCard('We rested by the river <b>bank</b>.');
  resolveQuery({ error: 'Internal server error', status: 503 });
  await vi.waitFor(() => expect(root.textContent).toContain('暂时查不到这个词'));
  expect(root.textContent).not.toContain('Internal server error');
  const retry = [...root.querySelectorAll('button')].find(button => button.textContent === '重试查询');
  expect(retry).toBeDefined();
  sendMessage.mockResolvedValueOnce({ error: '测试查询失败' });
  retry!.click();
  expect(sendMessage).toHaveBeenCalledTimes(2);
});

const bank = {
  mode: 'context', lemma: 'bank', meaning: '河岸', phonetic: '/bæŋk/',
  sentence: 'We rested by the river bank.', sentenceTranslation: '我们在河岸边休息。',
  source: { url: 'https://example.test/river', title: 'River walk' },
  explanation: '这里指河流的岸边。', previewToken: 'preview',
  wordExists: true, saved: false, supportsNoteReplacement: true,
};

async function lookup(overrides: Partial<typeof bank> = {}) {
  const { root, sendMessage, resolveQuery } = openCard('We rested by the river <b>bank</b>.');
  resolveQuery({ data: { ...bank, ...overrides } });
  await vi.waitFor(() => expect(root.textContent).toContain(bank.meaning));
  const button = (label: string) => Array.from(root.querySelectorAll('button'))
    .find(button => button.textContent?.trim() === label)!;
  const edit = (value: string) => {
    const input = root.querySelector('textarea')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return { root, sendMessage, button, edit };
}

it.each([false, true])('requires explicit confirmation even for an already saved citation (%s)', async (saved) => {
  const { root, sendMessage, button, edit } = await lookup({ saved });
  expect(root.textContent).toContain('已在词库');
  expect(button('加入词库')).toBeUndefined();
  edit('新的用法笔记');
  button('更新笔记').click();
  expect(root.textContent).toContain('覆盖');
  button('保留原笔记').click();
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(root.querySelector('textarea')!.value).toBe('新的用法笔记');
  button('更新笔记').click();
  sendMessage.mockResolvedValueOnce({ data: { status: 'note_replaced', wordId: 7 } });
  const confirm = button('确认覆盖笔记');
  confirm.click();
  confirm.click();
  await vi.waitFor(() => expect(root.textContent).toContain('笔记已更新'));
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(sendMessage).toHaveBeenLastCalledWith({
    kind: 'save-v3', payload: { action: 'replaceNote', previewToken: 'preview', note: '新的用法笔记' },
  });
});

it('catches a new duplicate at save time and uses only the refreshed confirmation token', async () => {
  const { root, sendMessage, button, edit } = await lookup({ wordExists: false });
  edit('悬崖下的河岸');
  sendMessage.mockResolvedValueOnce({ data: { status: 'duplicate', previewToken: 'checked' } });
  button('加入词库').click();
  await vi.waitFor(() => expect(button('确认覆盖笔记')).toBeDefined());
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(root.querySelector('textarea')!.value).toBe('悬崖下的河岸');
  sendMessage.mockResolvedValueOnce({ data: { status: 'stale' } });
  button('确认覆盖笔记').click();
  await vi.waitFor(() => expect(button('重新查询')).toBeDefined());
  expect(sendMessage).toHaveBeenLastCalledWith({
    kind: 'save-v3', payload: { action: 'replaceNote', previewToken: 'checked', note: '悬崖下的河岸' },
  });
  expect(root.textContent).not.toContain('笔记已更新');
  sendMessage.mockResolvedValueOnce({ data: { ...bank, previewToken: 'refreshed' } });
  button('重新查询').click();
  await vi.waitFor(() => expect(root.querySelector('textarea')?.value).toBe('悬崖下的河岸'));
  expect(button('确认覆盖笔记')).toBeUndefined();
});

it('rejects blank replacement, cancels confirmation with Escape and keeps the draft after a failed write', async () => {
  const { root, sendMessage, button, edit } = await lookup();
  edit('  ');
  button('更新笔记').click();
  expect(button('确认覆盖笔记')).toBeUndefined();
  expect(sendMessage).toHaveBeenCalledTimes(1);
  edit('仅替换笔记');
  button('更新笔记').click();
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(root.host.isConnected).toBe(true);
  expect(button('确认覆盖笔记')).toBeUndefined();
  button('更新笔记').click();
  sendMessage.mockRejectedValueOnce(new Error('offline'));
  button('确认覆盖笔记').click();
  await vi.waitFor(() => expect(root.textContent).toContain('保存失败'));
  expect(root.querySelector('textarea')!.value).toBe('仅替换笔记');
  expect(root.querySelector('textarea')!.disabled).toBe(false);
});

it('never falls back to legacy append on older servers', async () => {
  const { button, root, sendMessage } = await lookup({ supportsNoteReplacement: false });
  expect(root.textContent).toContain('服务端');
  expect(button('更新笔记')).toBeUndefined();
  expect(button('加入词库')).toBeUndefined();
  expect(sendMessage).toHaveBeenCalledTimes(1);
});
