(() => {
  if (globalThis.englishWorldReadingCard) return;
  globalThis.englishWorldReadingCard = true;

  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  const stylesheet = new CSSStyleSheet();
  stylesheet.replaceSync(`
    :host { all: initial; position: fixed; z-index: 2147483647; width: min(404px, calc(100vw - 24px)); }
    * { box-sizing: border-box; }
    .card {
      --ew-accent: #2563eb; --ew-accent-soft: #eff6ff; --ew-surface: #fff;
      --ew-surface-muted: #f8fafc; --ew-text: #182235; --ew-text-secondary: #52647c;
      --ew-border: #dfe7f2; --ew-success: #13734b; --ew-warning: #93510a; --ew-danger: #b3322e;
      --ew-radius-sm: 8px; --ew-radius-md: 12px;
      display: flex; flex-direction: column; isolation: isolate; overflow: hidden; color-scheme: light;
      max-height: calc(100dvh - 24px); border: 1px solid var(--ew-border); border-radius: var(--ew-radius-md);
      background: var(--ew-surface); box-shadow: 0 12px 38px #172c501c, 0 3px 10px #172c500d;
      color: var(--ew-text); font: 14px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
      text-align: start; overflow-wrap: anywhere; white-space: normal;
    }
    .card:focus { outline: none; }
    p, h2, blockquote { margin: 0; }
    svg { width: 1em; height: 1em; fill: currentColor; flex-shrink: 0; }
    button, textarea { font: inherit; color: inherit; }
    button {
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      min-height: 36px; padding: 6px 14px; border: 1px solid var(--ew-border); border-radius: var(--ew-radius-sm);
      background: var(--ew-surface); font-weight: 550; line-height: 1.45;
    }
    button:hover { background: var(--ew-surface-muted); }
    button.primary { background: var(--ew-accent); color: white; border-color: transparent; }
    button.primary:hover { background: #1d4ed8; }
    button.replace { background: var(--ew-danger); color: white; border-color: transparent; }
    button.replace:hover { background: #982d26; }
    button:disabled { opacity: .65; cursor: wait; }
    button:focus-visible, a:focus-visible, textarea:focus-visible { outline: 2px solid var(--ew-accent); outline-offset: 2px; }
    header, .pronunciation, .note-heading, .source, .actions, .notice, .feedback { display: flex; align-items: center; gap: 8px; }
    header { padding: 16px 16px 8px 20px; flex-shrink: 0; }
    h2 { min-width: 0; font-size: 26px; font-weight: 700; line-height: 1.22; letter-spacing: -.4px;
      max-height: 2.44em; overflow: auto; }
    .form { font-size: 13px; font-weight: 400; color: var(--ew-text-secondary); }
    .badge { margin-left: auto; white-space: nowrap; font-size: 12px; font-weight: 550; color: var(--ew-success);
      display: inline-flex; gap: 5px; align-items: center; }
    .badge:empty, footer:empty, p:empty, .notice:empty, .actions:empty { display: none; }
    .icon { width: 32px; min-height: 32px; flex: none; padding: 0; border: 0; color: var(--ew-text-secondary); font-size: 15px; }
    .close { margin-left: auto; }
    .badge:not(:empty) + .close { margin-left: 4px; }
    .sound { border-radius: 50%; background: var(--ew-accent-soft); color: var(--ew-accent); font-size: 17px; }
    .sound:hover { background: #dbeafe; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .body { overflow: auto; overscroll-behavior: contain; padding: 0 20px 16px; min-height: 0; }
    .pronunciation { color: var(--ew-text-secondary); font-size: 15px; gap: 10px; flex-wrap: wrap; }
    .pronunciation + p, .state { font-size: 13px; color: var(--ew-text-secondary); margin-top: 4px; }
    .meaning { display: flex; align-items: baseline; gap: 10px; margin: 12px 0 14px; font-weight: 600; font-size: 18px; }
    .meaning span { flex: none; background: var(--ew-accent-soft); color: #1d56c9; padding: 2px 7px;
      border-radius: 5px; font-size: 12px; font-weight: 500; }
    blockquote { border-left: 3px solid #a7c6fa; padding: 1px 0 1px 12px; font-size: 16px; line-height: 1.55; }
    mark { color: #1649b6; background: #e7f0ff; font-weight: 650; border-radius: 3px; }
    .translation { margin-top: 5px; color: var(--ew-text-secondary); font-size: 14px; }
    .source { margin-top: 12px; font-size: 12px; color: var(--ew-text-secondary); gap: 9px; }
    .source > span { flex: none; }
    .source a { display: inline-flex; align-items: center; gap: 5px; color: var(--ew-text-secondary);
      min-width: 0; text-decoration: none; }
    .source a:hover { color: var(--ew-accent); text-decoration: underline; }
    .source a span { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
    .source a svg { order: 1; }
    .note-heading { margin-top: 16px; border-top: 1px solid var(--ew-border); padding-top: 14px; font-size: 13px; font-weight: 600; }
    .note-heading span { margin-left: auto; font-size: 12px; font-weight: 400; color: var(--ew-text-secondary); }
    textarea { display: block; width: 100%; height: 72px; min-height: 56px; resize: vertical; max-height: 200px;
      border: 1px solid var(--ew-border); border-radius: var(--ew-radius-sm); padding: 9px 11px;
      margin-top: 7px; background: var(--ew-surface-muted); }
    textarea:focus { background: white; }
    textarea::placeholder { color: var(--ew-text-secondary); }
    footer { padding: 0 20px 16px; flex: none; max-height: 50dvh; overflow: auto; }
    .card.overflow footer:not(:empty) { border-top: 1px solid var(--ew-border); padding-top: 12px; }
    .actions { justify-content: flex-end; flex-wrap: wrap; }
    .notice { margin-bottom: 12px; font-weight: 550; color: var(--ew-warning); align-items: baseline; }
    .notice svg, .feedback svg { flex: none; align-self: flex-start; margin-top: 3px; font-size: 16px; }
    .notice p { margin-top: 3px; font-size: 13px; color: var(--ew-text-secondary); font-weight: 400; }
    .feedback { color: var(--ew-danger); font-size: 13px; }
    .feedback:not(:empty) + .actions:not(:empty) { margin-top: 10px; }
    .success { color: var(--ew-success); font-size: 14px; }
    @media (max-height: 440px) {
      header { padding-block: 8px; } h2 { font-size: 21px; max-height: 1.22em; }
      .notice { margin-bottom: 6px; } footer { padding-bottom: 10px; }
    }
  `);
  // Ant Design Icons, outlined. Bundle paths for this isolated content script.
  /* MIT LICENSE

Copyright (c) 2018-present Ant UED, https://xtech.antfin.com/

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
  const paths = {
    'close': ["M799.86 166.31c.02 0 .04.02.08.06l57.69 57.7c.04.03.05.05.06.08a.12.12 0 010 .06c0 .03-.02.05-.06.09L569.93 512l287.7 287.7c.04.04.05.06.06.09a.12.12 0 010 .07c0 .02-.02.04-.06.08l-57.7 57.69c-.03.04-.05.05-.07.06a.12.12 0 01-.07 0c-.03 0-.05-.02-.09-.06L512 569.93l-287.7 287.7c-.04.04-.06.05-.09.06a.12.12 0 01-.07 0c-.02 0-.04-.02-.08-.06l-57.69-57.7c-.04-.03-.05-.05-.06-.07a.12.12 0 010-.07c0-.03.02-.05.06-.09L454.07 512l-287.7-287.7c-.04-.04-.05-.06-.06-.09a.12.12 0 010-.07c0-.02.02-.04.06-.08l57.7-57.69c.03-.04.05-.05.07-.06a.12.12 0 01.07 0c.03 0 .05.02.09.06L512 454.07l287.7-287.7c.04-.04.06-.05.09-.06a.12.12 0 01.07 0z"],
    'sound': ["M625.9 115c-5.9 0-11.9 1.6-17.4 5.3L254 352H90c-8.8 0-16 7.2-16 16v288c0 8.8 7.2 16 16 16h164l354.5 231.7c5.5 3.6 11.6 5.3 17.4 5.3 16.7 0 32.1-13.3 32.1-32.1V147.1c0-18.8-15.4-32.1-32.1-32.1zM586 803L293.4 611.7l-18-11.7H146V424h129.4l17.9-11.7L586 221v582zm348-327H806c-8.8 0-16 7.2-16 16v40c0 8.8 7.2 16 16 16h128c8.8 0 16-7.2 16-16v-40c0-8.8-7.2-16-16-16zm-41.9 261.8l-110.3-63.7a15.9 15.9 0 00-21.7 5.9l-19.9 34.5c-4.4 7.6-1.8 17.4 5.8 21.8L856.3 800a15.9 15.9 0 0021.7-5.9l19.9-34.5c4.4-7.6 1.7-17.4-5.8-21.8zM760 344a15.9 15.9 0 0021.7 5.9L892 286.2c7.6-4.4 10.2-14.2 5.8-21.8L878 230a15.9 15.9 0 00-21.7-5.9L746 287.8a15.99 15.99 0 00-5.8 21.8L760 344z"],
    'export': ["M880 912H144c-17.7 0-32-14.3-32-32V144c0-17.7 14.3-32 32-32h360c4.4 0 8 3.6 8 8v56c0 4.4-3.6 8-8 8H184v656h656V520c0-4.4 3.6-8 8-8h56c4.4 0 8 3.6 8 8v360c0 17.7-14.3 32-32 32zM770.87 199.13l-52.2-52.2a8.01 8.01 0 014.7-13.6l179.4-21c5.1-.6 9.5 3.7 8.9 8.9l-21 179.4c-.8 6.6-8.9 9.4-13.6 4.7l-52.4-52.4-256.2 256.2a8.03 8.03 0 01-11.3 0l-42.4-42.4a8.03 8.03 0 010-11.3l256.1-256.3z"],
    'check-circle': ["M699 353h-46.9c-10.2 0-19.9 4.9-25.9 13.3L469 584.3l-71.2-98.8c-6-8.3-15.6-13.3-25.9-13.3H325c-6.5 0-10.3 7.4-6.5 12.7l124.6 172.8a31.8 31.8 0 0051.7 0l210.6-292c3.9-5.3.1-12.7-6.4-12.7z", "M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372z"],
    'info-circle': ["M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372z", "M464 336a48 48 0 1096 0 48 48 0 10-96 0zm72 112h-48c-4.4 0-8 3.6-8 8v272c0 4.4 3.6 8 8 8h48c4.4 0 8-3.6 8-8V456c0-4.4-3.6-8-8-8z"],
    'plus': ["M482 152h60q8 0 8 8v704q0 8-8 8h-60q-8 0-8-8V160q0-8 8-8z", "M192 474h672q8 0 8 8v60q0 8-8 8H160q-8 0-8-8v-60q0-8 8-8z"],
  };

  function icon(name, parent) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '64 64 896 896');
    svg.setAttribute('aria-hidden', 'true');
    for (const data of paths[name]) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', data);
      svg.append(path);
    }
    parent.prepend(svg);
  }

  let host;
  let close;

  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function visibleSelectionText(block, range) {
    const before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(range.startContainer, range.startOffset);
    let text = '';
    let start = 0;

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.data.replace(/[\r\n\t\f]/g, ' ');
        if (node === range.startContainer) start += range.startOffset;
        else if (before.comparePoint(node, node.length) <= 0) start += node.length;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE ||
          node.matches('[hidden], [aria-hidden="true"], script, style, template, noscript, input, textarea, select')) return;
      const style = getComputedStyle(node);
      if (style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility) ||
          style.contentVisibility === 'hidden') return;
      if (node.tagName === 'BR') {
        text += ' ';
        if (before.comparePoint(node, 0) <= 0) start++;
        return;
      }
      for (const child of node.childNodes) visit(child);
    }

    visit(block);
    return { text, start };
  }

  function selectedContext(expected) {
    const selection = window.getSelection();
    const word = selection?.toString().trim();
    if (!selection?.rangeCount || !word || word !== expected?.trim() ||
        !/^[A-Za-z]+(?:['’\-][A-Za-z]+)*['’]?$/.test(word)) return null;
    const range = selection.getRangeAt(0);
    let block = range.commonAncestorContainer;
    if (block.nodeType !== Node.ELEMENT_NODE) block = block.parentElement;
    if (!block || block.closest('input, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return null;
    const heading = block.closest('h1, h2, h3, h4, h5, h6, [role="heading"]');
    while (block.parentElement && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
    const visible = visibleSelectionText(block, range);
    const { text } = visible;
    const rawSelection = selection.toString();
    const start = visible.start + rawSelection.length - rawSelection.trimStart().length;
    if (text.slice(start, start + word.length) !== word ||
        /[\p{L}\p{N}’'-]/u.test(text[start - 1] ?? '') || /[\p{L}\p{N}’'-]/u.test(text[start + word.length] ?? '')) return null;
    let sentenceStart = 0;
    for (const part of segmenter.segment(text)) {
      if (/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs)\.$/i.test(part.segment.trim())) continue;
      const end = part.index + part.segment.trimEnd().length;
      if (sentenceStart <= start && start + word.length <= end) {
        const context = (text.slice(sentenceStart, start) + '<target>' + word + '</target>' + text.slice(start + word.length, end)).trim();
        if (context.length > 1000) return null;
        return {
          payload: {
            englishWord: word, context, ...(heading && { contextKind: 'fragment' }),
            url: location.href, title: document.title.slice(0, 500),
          },
          rect: range.getBoundingClientRect(),
        };
      }
      sentenceStart = part.index + part.segment.length;
    }
    return null;
  }

  function queryFailure(result) {
    if (result?.status === 429) return '查词太频繁，请稍等片刻后重试。';
    if (!(result?.status >= 500) && typeof result?.error === 'string' && /\p{Script=Han}/u.test(result.error)) {
      return result.error;
    }
    return '暂时查不到这个词，请稍后重试。';
  }

  function button(parent, label, style, handler) {
    const node = element('button', label, parent);
    node.type = 'button';
    node.className = style;
    node.onclick = handler;
    return node;
  }

  function renderContext(body, draft, payload) {
    const dictionary = draft.mode === 'dictionary';
    const meaning = element('div', '', body);
    meaning.className = 'meaning';
    element('span', dictionary ? '常见释义' : '本句词义', meaning);
    element('p', draft.meaning, meaning);
    const quote = element('blockquote', '', body);
    quote.lang = 'en';
    element('span', dictionary ? '原文片段' : '原句', quote).className = 'sr';
    // Use the original selection, even if the same spelling occurs more than once.
    const { context, englishWord } = payload;
    const start = context.indexOf('<target>');
    const sentence = draft.sentence;
    if (context.replace('<target>', '').replace('</target>', '') === sentence &&
        sentence.slice(start, start + englishWord.length) === englishWord) {
      quote.append(sentence.slice(0, start));
      element('mark', englishWord, quote);
      quote.append(sentence.slice(start + englishWord.length));
    } else {
      quote.append(sentence);
    }
    if (!dictionary) {
      element('span', '整句译文', quote).className = 'sr';
      element('p', draft.sentenceTranslation || '暂无整句译文', quote).className = 'translation';
    }
    let source;
    try { source = new URL(draft.source.url); } catch { return; }
    if (!['https:', 'http:'].includes(source.protocol) || source.username || source.password) return;
    const row = element('div', '', body);
    row.className = 'source';
    element('span', '原文来源', row);
    const link = element('a', '', row);
    link.href = source.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = source.href;
    element('span', draft.source.title || source.hostname, link);
    icon('export', link);
  }

  function show(selected) {
    close?.();
    const selection = selectedContext(selected);
    const focusBefore = document.activeElement;
    const current = host = document.createElement('div');
    document.documentElement.append(current);
    const root = current.attachShadow({ mode: 'closed' });
    root.adoptedStyleSheets = [stylesheet];
    const card = element('section', '', root);
    card.className = 'card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'English World 语境查词');
    const header = element('header', '', card);
    const title = element('h2', selection?.payload.englishWord ?? '语境查词', header);
    const badge = element('span', '', header);
    badge.className = 'badge';
    const dismiss = button(header, '', 'icon close', () => close(true));
    dismiss.setAttribute('aria-label', '关闭');
    dismiss.title = '关闭 (Esc)';
    icon('close', dismiss);
    const body = element('div', '', card);
    body.className = 'body';
    body.setAttribute('aria-live', 'polite');
    const footer = element('footer', '', card);
    let speech = null;
    let noteDraft = null;
    let cancelConfirmation = null;
    const active = () => host === current && current.isConnected;

    function stopSpeech() {
      if (!speech) return;
      speech = null;
      globalThis.speechSynthesis?.cancel();
    }

    function place() {
      const rect = selection?.rect;
      const width = current.offsetWidth;
      card.classList.toggle('overflow', body.scrollHeight > body.clientHeight + 1);
      const height = current.offsetHeight;
      const clamp = (value, max) => Math.max(12, Math.min(value, max - 12));
      const below = (rect?.bottom ?? 2) + 10;
      const above = rect?.top - height - 10;
      let top = below;
      let left = rect?.left ?? 12;
      if (below + height > innerHeight - 12) {
        if (above >= 12) top = above;
        else if (rect?.right + 20 + width <= innerWidth) left = rect.right + 10;
        else if (rect?.left >= width + 22) left = rect.left - width - 10;
      }
      current.style.left = `${clamp(left, innerWidth - width)}px`;
      current.style.top = `${clamp(top, innerHeight - height)}px`;
    }
    const observer = new ResizeObserver(place);
    observer.observe(card);
    observer.observe(body);
    window.addEventListener('resize', place);
    close = (restore = false) => {
      stopSpeech();
      observer.disconnect();
      window.removeEventListener('resize', place);
      current.remove();
      host = undefined;
      close = undefined;
      if (restore && focusBefore instanceof HTMLElement) focusBefore.focus({ preventScroll: true });
    };
    root.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key !== 'Escape' || event.isComposing) return;
      if (cancelConfirmation) cancelConfirmation();
      else close(true);
    });
    card.tabIndex = -1;
    card.focus({ preventScroll: true });

    function state(message, action, handler) {
      body.replaceChildren();
      footer.replaceChildren();
      element('p', message, body).className = 'state';
      if (action) button(footer, action, 'primary', handler);
    }

    function connect(parent) {
      button(parent, '连接 English World', 'primary',
        () => void chrome.runtime.sendMessage({ kind: 'open-settings' }));
    }

    function collected() {
      badge.textContent = '已在词库';
      icon('check-circle', badge);
    }

    function renderEditor(draft) {
      if (!draft.supportsNoteReplacement) {
        element('p', '服务端尚未支持新版查重，暂时无法保存。', footer).className = 'feedback';
        return;
      }
      let existing = draft.wordExists || draft.saved;
      let token = draft.previewToken;
      let busy = false;
      let editing = false;
      const noteLabel = element('label', '', body);
      const labelText = element('strong', '', noteLabel);
      noteLabel.className = 'note-heading';
      noteLabel.htmlFor = 'word-note';
      const hint = element('span', '', noteLabel);
      const note = element('textarea', '', body);
      note.id = 'word-note';
      note.setAttribute('aria-label', '单词笔记');
      note.name = 'note';
      note.autocomplete = 'off';
      note.maxLength = 4000;
      note.value = noteDraft ?? draft.explanation ?? '';
      const notice = element('div', '', footer);
      notice.className = 'notice';
      notice.setAttribute('role', 'alert');
      const feedback = element('p', '', footer);
      feedback.className = 'feedback';
      feedback.setAttribute('role', 'status');
      const actions = element('div', '', footer);
      actions.className = 'actions';

      function editable(message = '') {
        editing = true;
        cancelConfirmation = null;
        note.disabled = false;
        note.readOnly = false;
        note.placeholder = existing ? '写下用于替换原笔记的新内容…' : '记录这个词的用法或你的理解…';
        labelText.textContent = existing ? '本次笔记' : '单词笔记';
        hint.textContent = existing ? '仅可覆盖笔记' : '可选';
        notice.replaceChildren();
        feedback.textContent = message;
        actions.replaceChildren();
        if (existing) return button(actions, '更新笔记', 'primary', confirmReplacement);
        const add = button(actions, '加入词库', 'primary', () => submit('create'));
        icon('plus', add);
        return add;
      }

      function valid() {
        if (note.value.length > 4000 || (existing && !note.value.trim())) {
          feedback.textContent = note.value.length > 4000 ? '笔记最多 4000 个字符。' : '请先填写新笔记，原笔记不会被清空。';
          note.focus();
          return false;
        }
        return true;
      }

      function confirmReplacement() {
        if (busy || !valid()) return;
        feedback.textContent = '';
        notice.replaceChildren();
        icon('info-circle', notice);
        const question = element('div', `词库中已有「${draft.lemma}」，要覆盖原笔记吗？`, notice);
        element('p', '仅替换笔记，保留释义、原文出处和学习记录。', question);
        editing = false;
        note.readOnly = true;
        actions.replaceChildren();
        cancelConfirmation = () => editable().focus({ preventScroll: true });
        const cancel = button(actions, '保留原笔记', '', cancelConfirmation);
        button(actions, '确认覆盖笔记', 'replace', () => submit('replaceNote'));
        // Leave the proposed text in view even after a long sentence or on short screens.
        body.scrollTop = body.scrollHeight;
        note.scrollTop = 0;
        cancel.focus({ preventScroll: true });
      }

      function refresh(message) {
        note.disabled = false;
        note.readOnly = false;
        feedback.textContent = message;
        button(actions, '重新查询', 'primary', query);
      }

      async function submit(action) {
        if (busy || !valid()) return;
        busy = true;
        editing = false;
        cancelConfirmation = null;
        noteDraft = note.value;
        note.disabled = true;
        notice.replaceChildren();
        actions.replaceChildren();
        feedback.textContent = '';
        button(actions, '正在保存…', 'primary', null).disabled = true;
        const result = await chrome.runtime.sendMessage({
          kind: 'save-v3', payload: { action, previewToken: token, note: noteDraft },
        }).catch(() => null);
        if (!active()) return;
        busy = false;
        actions.replaceChildren();
        if (result?.disconnected) {
          feedback.textContent = '连接已失效，请重新连接后再查询。';
          note.disabled = false;
          note.readOnly = false;
          button(actions, '重新查询', '', query);
          connect(actions);
          return;
        }
        if (result?.expired) return refresh('释义预览已过期，请重新查询。');
        const data = result?.data;
        if (data?.status === 'stale') return refresh('词条或笔记已发生变化，请重新查询后再决定。');
        if (action === 'create' && data?.status === 'duplicate') {
          existing = true;
          collected();
          editable();
          if (!data.previewToken) {
            editing = false;
            actions.replaceChildren();
            return refresh('单词已在词库，请重新查询后再更新笔记。');
          }
          token = data.previewToken;
          confirmReplacement();
          return;
        }
        if ((action === 'create' && data?.status === 'created') ||
            (action === 'replaceNote' && data?.status === 'note_replaced')) {
          collected();
          note.disabled = false;
          note.readOnly = true;
          labelText.textContent = '单词笔记';
          hint.textContent = '';
          feedback.classList.add('success');
          feedback.textContent = action === 'replaceNote' ? '笔记已更新，其他内容已保留。'
            : draft.mode === 'dictionary' ? '已加入词库，片段已保存。' : '已加入词库，本句已保存。';
          icon('check-circle', feedback);
          dismiss.focus({ preventScroll: true });
          return;
        }
        const error = result?.status < 500 && /\p{Script=Han}/u.test(result?.error) ? result.error : '保存失败，请重试。';
        editable(error);
      }

      note.addEventListener('input', () => {
        noteDraft = note.value;
        if (editing) feedback.textContent = '';
      });
      editable();
    }

    async function query() {
      stopSpeech();
      state('正在查词…');
      const result = await chrome.runtime.sendMessage({ kind: 'explain', payload: selection.payload })
        .catch(() => null);
      if (!active()) return;
      if (result?.disconnected) {
        state('连接账号后即可查词。');
        connect(footer);
        return;
      }
      if (!result?.data) return state(queryFailure(result), '重试查询', query);
      const draft = result.data;
      title.textContent = draft.lemma;
      badge.replaceChildren();
      if (draft.wordExists || draft.saved) collected();
      body.replaceChildren();
      footer.replaceChildren();
      const pronunciation = element('div', '', body);
      pronunciation.className = 'pronunciation';
      element('span', draft.phonetic || '暂无音标', pronunciation);
      const sound = button(pronunciation, '', 'icon sound', null);
      sound.setAttribute('aria-label', `播放 ${draft.lemma} 的发音`);
      sound.title = '播放发音';
      element('span', '播放发音', sound).className = 'sr';
      icon('sound', sound);
      if (draft.lemma !== selection.payload.englishWord) {
        element('span', `原文选词 · ${selection.payload.englishWord}`, pronunciation).className = 'form';
      }
      const soundStatus = element('p', '', body);
      soundStatus.setAttribute('role', 'status');
      sound.onclick = async () => {
        sound.disabled = true;
        soundStatus.textContent = '正在准备英语发音…';
        try {
          stopSpeech();
          const synth = globalThis.speechSynthesis;
          if (!synth || !globalThis.SpeechSynthesisUtterance) throw new Error('此浏览器不支持朗读');
          let voices = synth.getVoices();
          if (!voices.length) {
            await new Promise(resolve => {
              const finish = () => { clearTimeout(timer); synth.removeEventListener('voiceschanged', finish); resolve(); };
              const timer = setTimeout(finish, 2000);
              synth.addEventListener('voiceschanged', finish, { once: true });
            });
            voices = synth.getVoices();
          }
          if (!active()) return;
          const voice = voices.find(v => /^en-GB$/i.test(v.lang)) || voices.find(v => /^en(?:-|$)/i.test(v.lang));
          if (!voice) throw new Error('未找到英语语音，请在系统中启用英语语音后重试');
          const utterance = new SpeechSynthesisUtterance(draft.lemma);
          utterance.lang = voice.lang;
          utterance.voice = voice;
          const finish = (message) => {
            if (speech !== utterance) return;
            speech = null;
            if (active()) soundStatus.textContent = message;
          };
          utterance.onend = () => finish('');
          utterance.onerror = () => finish('发音播放失败，请点击播放发音重试。');
          speech = utterance;
          soundStatus.textContent = '正在播放英语发音';
          synth.speak(utterance);
        } catch (error) {
          stopSpeech();
          if (active()) soundStatus.textContent = error.message || '发音播放失败，请重试。';
        } finally {
          if (active()) sound.disabled = false;
        }
      };
      renderContext(body, draft, selection.payload);
      renderEditor(draft);
    }

    if (selection) void query();
    else state('请在网页中选中一个完整的英文单词。');
    place();
  }

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.kind === 'reading-reset') close?.();
    if (message?.kind === 'read-selection') {
      show(message.selected);
      reply({ shown: true });
    }
  });
})();
