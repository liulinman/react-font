// Dynamically registered only on opted-in sites. Match patterns ignore ports,
// so wait for a local, exact-origin check before inspecting the document.
(() => {
  if (globalThis.englishWorldPractice) return;
  globalThis.englishWorldPractice = true;
  chrome.runtime.sendMessage({ kind: 'practice/init' }).then(({ siteId }) => {
    if (siteId) start(siteId);
    else delete globalThis.englishWorldPractice;
  }).catch(() => { delete globalThis.englishWorldPractice; });

  function start(siteId) {
    const generationWaitMs = 210_000;
    const pollIntervalMs = 2_500;
    const quotaHint = '今日 AI 使用额度已用完，请联系管理员调整或等待额度恢复。';
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host{all:initial!important;color-scheme:light!important}
      :host([hidden]){display:none!important}
      :host([data-panel]){display:block!important;clear:both!important}
      *{box-sizing:border-box}
      button,.panel,.notice{font:14px/1.52 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft Yahei",sans-serif;letter-spacing:normal;text-align:left}
      button{background:transparent;color:#315c9c;cursor:pointer;border:none;border-radius:7px;padding:5px 7px;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:5px}
      button:hover{background:#edf3fe}
      button:focus-visible,label:has(:focus-visible){outline:2px solid #2563eb;outline-offset:2px}
      button:disabled{cursor:default;opacity:.66}
      .trigger{margin-inline-start:8px;padding:4px 10px;background:#eff5ff;color:#225ac4;font-weight:570;font-size:13px;line-height:20px;vertical-align:middle;user-select:none}
      .trigger:hover{background:#deebff}
      .panel,.notice{margin:8px auto 18px;max-width:900px;box-shadow:0 4px 20px #1938600b;background:white;color:#172940;border:1px solid #d5dfef;border-radius:13px;overflow-wrap:anywhere;container-type:inline-size}
      .notice{padding:14px 18px}
      header,footer,.meta,.answers,.answer,.hint,.status{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
      header{background:#f8fafe;border-bottom:1px solid #e3e9f1;padding:11px 20px;border-radius:13px 13px 0 0}
      h2,h3,p,fieldset,legend{margin:0;padding:0;min-width:0;border:0}
      h2{font-size:16px;font-weight:650;outline:none}
      svg{width:17px;height:17px;stroke:currentColor;stroke-width:1.8;fill:none;stroke-linejoin:round;stroke-linecap:round;flex-shrink:0}
      header svg,.n,.meta b{color:#225ac4}
      small,footer,.meta,.collapse,.hint{font-size:13px;color:#53647c}
      .collapse,.star,.submit{margin-left:auto}
      .content{padding:16px 21px}
      fieldset+fieldset{margin-top:19px}
      legend,h3{width:100%;font-size:16px;line-height:1.45;font-weight:580}
      .n{margin-right:6px}
      .choices{margin-top:10px;display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
      .tf{grid-template-columns:repeat(3,minmax(0,1fr))}
      label{position:relative;display:flex;border-radius:8px;border:1px solid #d7dfeb;padding:9px 12px;cursor:pointer;align-items:center;gap:9px;background:white;line-height:1.36;min-height:43px;font-size:14px}
      label:hover{background:#f7f9fd;border-color:#becde2}
      input{opacity:0;position:absolute;width:1px;height:1px}
      .letter{width:21px;height:21px;flex-shrink:0;display:grid;place-items:center;font-size:12px;font-weight:600;color:#53647c;background:#edf1f6;border-radius:50%}
      .tf label{justify-content:center;font-size:13px;font-weight:580}
      .tf .letter{width:15px;height:15px;border:1px solid #b6c2d2;background:white}
      label:has(:checked){color:#174fae;background:#eff5ff;border-color:#5689e3}
      label:has(:checked) .letter{background:#225ac4;color:white}
      .tf label:has(:checked) .letter{border:4px solid #225ac4;background:white}
      footer{margin-top:16px;gap:12px}
      .submit{background:#225ac4;color:white;padding:9px 17px;font-weight:580}
      .submit:hover{background:#184ca9}
      .submit:disabled{background:#e9eef6;color:#52647b;opacity:1}
      .reviewed{padding-block:0 14px}
      .reviewed footer{margin:0;padding-top:13px;border-top:1px solid #e3e9f1}
      .review{padding:14px 0 18px}
      .review+.review{border-top:1px solid #e2e8ef}
      .meta{margin-bottom:6px;gap:7px}
      .meta button{font-size:13px}
      .star{color:#475e78}
      .star:hover,.star[aria-pressed=true]{background:#fff7e4;color:#915605}
      .star[aria-pressed=true] svg{fill:#ffca47;color:#cf8908}
      .proof[aria-pressed=true]{background:#fff2c6;color:#795115}
      .answers{gap:6px 20px;margin:12px 0 10px}
      .single .answers{align-items:flex-start;flex-direction:column}
      .answer{color:#087456;align-items:baseline;flex-wrap:nowrap;font-weight:550}
      .answer span{display:inline-flex;gap:4px;align-items:center;white-space:nowrap;background:#e9f7f0;padding:3px 7px;border-radius:6px;font-size:12px}
      .answer svg{width:14px;height:14px}
      .wrong{color:#b0382f}
      .wrong span{background:#fff0ef}
      .explanation{color:#526176;line-height:1.72}
      .hint{max-width:100%;gap:6px}
      .hint button,.status button{font-size:13px}
      .error{color:#aa3129}
      .status:not(:empty){margin-block:10px}
      @container(max-width:560px){
        .choices:not(.tf){grid-template-columns:1fr}
        .content,header{padding-inline:14px}
        .tf label{font-size:12px;padding:7px;gap:5px}
        .meta{gap:4px}.meta button{padding:4px;font-size:12px}
      }
      @container(max-width:340px){.tf{grid-template-columns:1fr}.meta small{display:none}}
    `);
    const icons = {
      pen: 'M5 14l-1 5 5-1L20 7l-4-4zM14 5l4 4M13 20h8',
      book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M6 9h2m-2 4h2',
      star: 'M12 2.5l3 6.2 6.9 1-5 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-5-4.8 6.9-1z',
      proof: 'M14 5l4 4M7 17l-2 4h6L21 9l-6-6L5 15zM3 21h17',
      check: 'm5 12 4.5 4.5L19 7', cross: 'M6 6l12 12M18 6 6 18',
      forward: 'M4 12h15m-6-6 6 6-6 6', up: 'm6 15 6-6 6 6',
    };
    const groups = new Map();
    const abort = new AbortController();
    const { signal } = abort;
    const selector = 'p,[role=paragraph]';
    const excluded = 'script,style,textarea,input,button,select,noscript,template,pre,code,svg,nav,aside,footer,form,h1,h2,h3,h4,h5,h6,[role=heading],[role=textbox],[hidden],[aria-hidden=true],[contenteditable]:not([contenteditable=false])';
    const highlight = 'ew-practice-proof';
    const proofSheet = new CSSStyleSheet();
    proofSheet.replaceSync('::highlight(' + highlight + ') { background-color: #ffebad; color: #172940; }');
    let active, focused, syncTimer, selecting = false;

    function node(parent, tag, cls, text) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text) el.textContent = text;
      parent.append(el);
      return el;
    }

    function icon(parent, name) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.setAttribute('d', icons[name]);
      svg.append(path);
      parent.prepend(svg);
    }

    function button(parent, cls, text, handler, symbol) {
      const b = node(parent, 'button', cls, text);
      b.type = 'button';
      b.onclick = handler;
      if (symbol) icon(b, symbol);
      return b;
    }

    function surface(host) {
      const shadow = host.attachShadow({ mode: 'closed' });
      shadow.adoptedStyleSheets = [sheet];
      for (const type of ['click', 'change', 'input', 'keydown']) {
        shadow.addEventListener(type, event => {
          event.stopPropagation();
          if (type === 'keydown' && event.key === 'Escape' && active) collapse(true);
        });
      }
      return shadow;
    }

    function eligible(p) {
      if (!p?.isConnected || p.isContentEditable || p.closest(excluded + ',a') || p.querySelector(selector)) return false;
      const text = p.textContent;
      return (text.match(/[a-z]+/gi)?.length ?? 0) >= 8 &&
        text.replace(/[^a-z]/gi, '').length > text.replace(/[^\p{L}]/gu, '').length * .65;
    }

    // Keep references to individual text nodes. The article's inline links and
    // markup must remain intact when toggling evidence or copying a selection.
    function read(p, positions) {
      let raw = '';
      function walk(el) {
        if (el.matches(excluded)) return;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
        if (el.tagName === 'BR') raw += ' ';
        for (const child of el.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) {
            raw += child.data;
            if (positions) {
              for (let i = 0; i < child.length; i++) {
                if (!/\s/.test(child.data[i])) positions.push([child, i]);
              }
            }
          } else if (child.nodeType === Node.ELEMENT_NODE && !child.hasAttribute('data-ew-trigger')) walk(child);
        }
      }
      walk(p);
      return raw.replace(/\s+/g, ' ').trim();
    }

    function clearProof() {
      CSS.highlights?.delete(highlight);
      if (active) active.proof = null;
    }

    function showProof(g, index) {
      const reset = g.proof === index;
      clearProof();
      g.body.querySelectorAll('.proof').forEach(b => b.setAttribute('aria-pressed', 'false'));
      if (reset) return;
      const positions = [];
      if (read(g.p, positions) !== g.text) return alertStatus(g, '原文已变化，无法定位依据。');
      const flat = value => value.replace(/\s+/g, '');
      const text = flat(g.text);
      const ranges = [];
      let offset = 0;
      g.exercise.sentences.forEach((s, j) => {
        const sentence = flat(s);
        const start = text.indexOf(sentence, offset);
        if (start < 0 || !sentence) return;
        offset = start + sentence.length;
        if (!g.results[index].refs.includes(j)) return;
        const range = document.createRange();
        range.setStart(...positions[start]);
        const [last, i] = positions[offset - 1];
        range.setEnd(last, i + 1);
        ranges.push(range);
      });
      if (!ranges.length || !CSS.highlights) return alertStatus(g, '无法定位依据，请对照上方原文阅读。');
      if (!document.adoptedStyleSheets.includes(proofSheet)) document.adoptedStyleSheets.push(proofSheet);
      CSS.highlights.set(highlight, new Highlight(...ranges));
      g.proof = index;
      g.body.querySelectorAll('.proof')[index].setAttribute('aria-pressed', 'true');
      if (ranges[0].getBoundingClientRect().top < 8) g.p.scrollIntoView({ block: 'nearest' });
    }

    function updateTrigger() {
      if (!focused) return;
      const { trigger, host, results, busy, exercise } = focused;
      const label = results ? '看解析' : exercise || busy ? '继续练' : '练这段';
      if (trigger.textContent !== label || !trigger.firstElementChild) {
        trigger.textContent = label;
        icon(trigger, 'pen');
      }
      host.hidden = focused === active || selecting || !window.getSelection().isCollapsed;
    }

    function focusParagraph(p) {
      const g = groups.get(p);
      if (!g || !eligible(p) || g === focused) return;
      if (focused) focused.host.hidden = true;
      focused = g;
      if (!g.host) {
        g.host = node(p, 'span');
        g.host.setAttribute('data-ew-trigger', '');
        g.trigger = button(surface(g.host), 'trigger', '练这段', () => expand(g));
      }
      updateTrigger();
    }

    function collapse(restore) {
      const g = active;
      if (!g) return;
      clearProof();
      active = null;
      g.panel.remove();
      if (restore) {
        focusParagraph(g.p);
        updateTrigger();
        g.trigger.focus({ preventScroll: true });
        g.p.scrollIntoView({ block: 'nearest' });
      }
    }

    function expand(g) {
      if (active === g || selecting || !window.getSelection().isCollapsed || !eligible(g.p)) return;
      const text = read(g.p);
      collapse(false);
      if (text !== g.text || g.url !== location.href) {
        g.text = text;
        g.url = location.href;
        resetExercise(g);
      }
      active = g;
      updateTrigger();
      g.panel = document.createElement('div');
      g.panel.setAttribute('data-panel', '');
      g.panel.setAttribute('data-ew-practice', '');
      g.p.after(g.panel);
      g.body = surface(g.panel);
      if (!g.exercise && !g.busy && !g.error) generate(g);
      else {
        render(g);
        if (g.results) sync(g);
      }
      g.body.querySelector('h2').focus({ preventScroll: true });
      g.panel.scrollIntoView({ block: 'nearest' });
    }

    function cancelGeneration(g) {
      clearTimeout(g.pollTimer);
      clearTimeout(g.generationTimer);
      g.generationTimer = null;
    }

    function resetExercise(g) {
      cancelGeneration(g);
      // crypto.randomUUID is restricted to secure contexts. Ordinary HTTP
      // articles still have getRandomValues and need the same v4 retry identity.
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const requestId = Array.from(bytes, (b, i) =>
        ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
      Object.assign(g, {
        requestId, answers: [null, null], busy: null, results: null, exercise: null,
        error: '', expired: false, saving: new Set(), syncing: false, undo: null, revision: 0, proof: null,
      });
    }

    async function send(g, action, payload, extra) {
      const requestId = g.requestId;
      const result = await chrome.runtime.sendMessage({ kind: 'practice/' + action, siteId, payload, ...extra })
        .catch(() => null);
      if (signal.aborted || requestId !== g.requestId || groups.get(g.p) !== g) return;
      if (result?.disconnected) {
        stop(true);
        return;
      }
      return result || { error: '连接失败，请稍后重试。' };
    }

    function failure(result) {
      if (result.unsupported) return '当前学习站点暂不支持段落练习，仍可右键查词。';
      if (result.status === 404) return '练习已过期，请重新练习。';
      if (result.status === 429) {
        if (result.error === '已达到 AI 使用限额，请联系管理员调整或等待额度恢复') return quotaHint;
        if (result.error === 'AI服务繁忙，请稍后重试' || result.error === '请求过于频繁，请一分钟后再试') {
          return result.error + '。';
        }
        return '请求较多，请稍后重试。';
      }
      return /[\u4e00-\u9fff]/.test(result.error) ? result.error : '请求失败，请稍后重试。';
    }

    function generate(g) {
      if (g.busy) return;
      if (g.text.length > 6000 || (g.text.match(/[a-z]+/gi)?.length ?? 0) < 30 ||
        [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(g.text)].length < 2) {
        g.error = '请选择信息更充分的英文段落，至少 30 个单词、两句话，最多 6000 个字符。';
        return render(g);
      }
      g.busy = 'generate';
      g.error = '';
      render(g);
      // Keep the wait in the article, not in a long-lived service worker fetch.
      // Each check goes through the worker's current site and account checks.
      const requestId = g.requestId;
      const deadline = Date.now() + generationWaitMs;
      const timeout = { error: '等待出题超时，可能已消耗 AI 额度。请勿连续重试。' };
      const timer = setTimeout(() => finish(timeout), generationWaitMs);
      g.generationTimer = timer;

      function current() {
        if (g.generationTimer !== timer) return false;
        if (g.p.isConnected && g.url === location.href) return true;
        forget(g);
        mark(g.p);
        return false;
      }

      function finish(result) {
        if (!current()) return;
        cancelGeneration(g);
        completeGeneration(g, result);
      }

      async function request(poll) {
        if (!current()) return;
        if (Date.now() >= deadline) return finish(timeout);
        const result = poll
          ? await send(g, 'generation', { requestId })
          : await send(g, 'generate', { text: g.text, requestId });
        if (!result || !current()) return;
        if (Date.now() >= deadline) return finish(timeout);
        if (result.data?.pending === true) g.pollTimer = setTimeout(() => request(true), pollIntervalMs);
        else finish(result);
      }
      request(false);
    }

    function completeGeneration(g, result) {
      g.busy = null;
      if (result.data?.questions?.length === 2 && result.data.sessionId &&
          Array.isArray(result.data.sentences) && result.data.questions.every((q, i) =>
            q.id && q.stem && Array.isArray(q.options) && q.options.length === (i ? 3 : 4))) g.exercise = result.data;
      else g.error = failure(result);
      render(g);
    }

    async function grade(g) {
      if (g.busy || g.results || g.answers.includes(null)) return;
      g.busy = 'grade';
      g.error = '';
      render(g);
      const result = await send(g, 'grade', { sessionId: g.exercise.sessionId, answers: [...g.answers] });
      if (!result) return;
      g.busy = null;
      if (result.data?.results?.length === 2 && result.data.results.every((r, i) =>
        r.id === g.exercise.questions[i].id && Array.isArray(r.refs))) {
        g.results = result.data.results;
        g.answers = g.results.map(item => item.choice);
      } else {
        g.error = failure(result);
        g.expired = result.status === 404;
      }
      render(g);
      if (g === active && g.results) {
        g.body.querySelector('h2').focus({ preventScroll: true });
        g.panel.scrollIntoView({ block: 'nearest' });
      }
    }

    async function sync(g) {
      if (!g.results || g.saving.size || g.expired || g.syncing) return;
      g.syncing = true;
      const revision = ++g.revision;
      const result = await send(g, 'status', { sessionId: g.exercise.sessionId });
      if (!result) return;
      g.syncing = false;
      if (g.revision !== revision) return;
      if (Array.isArray(result.data?.savedIds)) {
        for (const row of g.results) row.saved = result.data.savedIds.includes(row.id);
        if (g.undo != null && g.results[g.undo].saved) g.undo = null;
        g.error = '';
      } else {
        g.error = failure(result);
        g.expired = result.status === 404;
      }
      updateSaved(g);
    }

    async function save(g, index) {
      if (g.saving.has(index) || g.expired) return;
      const row = g.results[index];
      const saved = !row.saved;
      const extra = {};
      if (saved && location.href === g.url) {
        extra.includeSource = true;
        if (/^[\w-]{1,64}$/.test(g.p.id) && document.querySelectorAll('[id="' + g.p.id + '"]').length === 1) {
          extra.anchor = g.p.id;
        }
      }
      g.revision++;
      g.saving.add(index);
      g.error = '';
      updateSaved(g);
      const result = await send(g, 'save', { sessionId: g.exercise.sessionId, questionId: row.id, saved }, extra);
      if (!result) return;
      g.saving.delete(index);
      if (result.data?.saved === saved) {
        row.saved = saved;
        g.undo = saved ? null : index;
      } else {
        g.error = failure(result);
        g.expired = result.status === 404;
      }
      updateSaved(g);
    }

    function alertStatus(g, text) {
      if (g !== active) return;
      const status = g.body.querySelector('.status');
      status.textContent = text;
      if (g.expired) {
        button(status, '', '重新练习', () => {
          clearProof();
          resetExercise(g);
          generate(g);
        });
      }
    }

    function updateSaved(g) {
      if (g !== active) return;
      const scope = '收藏将把本题、原段、作答记录和安全的原文链接保存到本人账号。';
      g.body.querySelectorAll('.star').forEach((b, i) => {
        const { saved } = g.results[i];
        b.disabled = g.saving.has(i) || g.expired;
        b.textContent = g.saving.has(i) ? (saved ? '取消中…' : '收藏中…') : saved ? '已收藏' : '收藏';
        b.title = saved ? '取消收藏，保留作答记录' : scope;
        b.setAttribute('aria-label', (saved ? '已收藏，点击取消收藏' : '收藏') + '，第 ' + (i + 1) + ' 题');
        b.setAttribute('aria-pressed', String(saved));
        icon(b, 'star');
      });
      const hint = g.body.querySelector('.hint');
      const count = g.results.filter(item => item.saved).length;
      hint.textContent = count ? '已收藏 ' + count + ' 题' : scope;
      if (g.undo != null) {
        hint.textContent = '已取消收藏，作答记录保留';
        button(hint, '', '撤销', () => save(g, g.undo));
      }
      if (count) button(hint, '', '去网站复习', () => send(g, 'library'));
      alertStatus(g, g.error);
    }

    function renderQuestion(g, panel, q, i) {
      const field = node(panel, 'fieldset');
      field.lang = 'en';
      field.disabled = !!g.busy || g.expired;
      const legend = node(field, 'legend');
      node(legend, 'span', 'n', (i + 1) + '.');
      legend.append(q.stem);
      const list = node(field, 'div', i ? 'choices tf' : 'choices');
      q.options.forEach((text, j) => {
        const label = node(list, 'label');
        const input = node(label, 'input');
        input.type = 'radio';
        input.name = 'question' + i;
        input.value = String(j);
        input.checked = g.answers[i] === j;
        node(label, 'span', 'letter', i ? '' : 'ABCD'[j]);
        label.append(text);
        input.onchange = () => {
          g.answers[i] = j;
          updateCount(g);
        };
      });
    }

    function updateCount(g) {
      const count = g.answers.filter(v => v != null).length;
      g.body.querySelector('.hint').textContent = count === 2 ? '已答完，可以修改选择' : '已答 ' + count + ' / 2';
      g.body.querySelector('.submit').disabled = count < 2 || !!g.busy || g.expired;
    }

    function renderResult(g, panel, q, i) {
      const { choice, key, why } = g.results[i];
      const item = node(panel, 'section', 'review ' + q.type);
      const meta = node(item, 'div', 'meta');
      node(meta, 'b', '', '第 ' + (i + 1) + ' 题');
      node(meta, 'small', '', i ? '判断题' : '单选题');
      button(meta, 'star', '', () => save(g, i));
      const proof = button(meta, 'proof', '看依据', () => showProof(g, i), 'proof');
      proof.setAttribute('aria-pressed', 'false');
      proof.setAttribute('aria-label', '看依据，第 ' + (i + 1) + ' 题');
      node(item, 'h3', '', q.stem).lang = 'en';
      const answers = node(item, 'div', 'answers');
      function answer(j, text) {
        const row = node(answers, 'div', j === key ? 'answer' : 'answer wrong');
        icon(node(row, 'span', '', text), j === key ? 'check' : 'cross');
        row.append((i ? '' : 'ABCD'[j] + '. ') + q.options[j]);
      }
      if (choice !== key) answer(choice, '你的答案');
      answer(key, choice === key ? '答对了' : '正确答案');
      node(item, 'p', 'explanation', why);
    }

    function render(g) {
      if (g !== active) return;
      const retainFocus = g.body.activeElement;
      g.body.replaceChildren();
      const panel = node(g.body, 'section', 'panel');
      const bar = node(panel, 'header');
      icon(bar, 'book');
      const heading = node(bar, 'h2', '', g.results ? '练习结果' : '段落练习');
      heading.tabIndex = -1;
      if (retainFocus) heading.focus({ preventScroll: true });
      const score = g.results?.filter(r => r.choice === r.key).length;
      node(bar, 'small', '', g.results ? '答对 ' + score + ' / 2 题' : '雅思阅读 · 2 题');
      button(bar, 'collapse', '收起', () => collapse(true), 'up');
      const content = node(panel, 'div', g.results ? 'content reviewed' : 'content');
      if (!g.exercise) {
        const loading = g.busy === 'generate';
        const status = node(content, 'div', loading ? 'status' : 'status error', loading ? '正在出题，可继续阅读。' : g.error);
        status.setAttribute('role', 'status');
        if (!loading) button(status, '', g.error === quotaHint ? '额度恢复后重试' : '重试', () => generate(g));
        return;
      }
      g.exercise.questions.forEach((q, i) => {
        if (g.results) renderResult(g, content, q, i);
        else renderQuestion(g, content, q, i);
      });
      node(content, 'div', 'status error').setAttribute('role', 'status');
      const actions = node(content, 'footer');
      node(actions, 'div', 'hint').setAttribute('role', 'status');
      if (g.results) {
        button(actions, 'submit', '继续阅读', () => {
          const next = [...groups.keys()].find(p => g.p.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
          collapse(!next);
          if (next) {
            next.focus({ preventScroll: true });
            next.scrollIntoView({ block: 'nearest' });
          }
        }, 'forward');
        updateSaved(g);
      } else {
        button(actions, 'submit', g.busy ? '提交中…' : g.error ? '重试提交' : '提交答案', () => grade(g));
        updateCount(g);
        alertStatus(g, g.error);
      }
    }

    function mark(p) {
      if (!eligible(p) || groups.has(p)) return;
      const addedTab = !p.hasAttribute('tabindex');
      if (addedTab) p.tabIndex = 0;
      groups.set(p, { p, addedTab });
    }

    function forget(g) {
      cancelGeneration(g);
      if (g === active) collapse(false);
      if (g === focused) focused = null;
      if (g.addedTab && g.p.getAttribute('tabindex') === '0') g.p.removeAttribute('tabindex');
      g.host?.remove();
      groups.delete(g.p);
    }

    const observer = new MutationObserver(changes => {
      for (const change of changes) {
        const changed = change.target instanceof Element ? change.target : change.target.parentElement;
        if (changed) {
          const p = changed.closest(selector);
          const g = groups.get(p);
          if (g && ((g.host && !g.host.isConnected) || (g.text && read(p) !== g.text))) forget(g);
          if (p) mark(p);
        }
        for (const child of change.addedNodes) {
          if (!(child instanceof Element)) continue;
          if (child.matches(selector)) mark(child);
          child.querySelectorAll(selector).forEach(mark);
        }
      }
      if (changes.some(change => change.removedNodes.length)) {
        for (const g of groups.values()) if (!g.p.isConnected) forget(g);
      }
    });
    document.querySelectorAll(selector).forEach(mark);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    function onEnter(event) {
      if (selecting || !(event.target instanceof Element)) return;
      const p = event.target.closest(selector);
      if (p && groups.has(p)) focusParagraph(p);
      else if (focused && !focused.p.contains(event.target)) {
        focused.host.hidden = true;
        focused = null;
      }
    }
    document.addEventListener('pointerover', onEnter, { signal });
    document.addEventListener('focusin', onEnter, { signal });
    document.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.target.closest(selector) || event.target === focused?.host) return;
      selecting = true;
      updateTrigger();
    }, { signal });
    for (const type of ['pointerup', 'pointercancel']) {
      document.addEventListener(type, () => { selecting = false; updateTrigger(); }, { signal });
    }
    document.addEventListener('selectionchange', updateTrigger, { signal });
    // Switching tabs can fire visibilitychange and focus together, or just
    // one of them. Refresh only the open result, never a page being read.
    function scheduleSync() {
      const g = active;
      if (!g?.results || document.hidden || g.syncing) return;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => { if (active === g && !document.hidden) sync(g); }, 75);
    }
    window.addEventListener('focus', scheduleSync, { signal });
    document.addEventListener('visibilitychange', scheduleSync, { signal });
    window.addEventListener('pagehide', () => {
      for (const g of [...groups.values()]) {
        if (g.busy !== 'generate') continue;
        forget(g);
        mark(g.p);
      }
    }, { signal });
    window.addEventListener('pageshow', async event => {
      if (!event.persisted) return;
      const state = await chrome.runtime.sendMessage({ kind: 'practice/init' }).catch(() => null);
      if (state?.siteId !== siteId) stop(false);
      else scheduleSync();
    }, { signal });
    function onMessage(message) {
      if (message?.kind === 'reading-reset' || (message?.kind === 'practice-stop' && message.siteId === siteId)) stop(false);
    }
    chrome.runtime.onMessage.addListener(onMessage);
    function stop(disconnected) {
      const p = active?.p;
      clearTimeout(syncTimer);
      abort.abort();
      observer.disconnect();
      chrome.runtime.onMessage.removeListener(onMessage);
      for (const g of groups.values()) forget(g);
      if (document.adoptedStyleSheets?.includes(proofSheet)) {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== proofSheet);
      }
      delete globalThis.englishWorldPractice;
      if (p && disconnected) {
        const box = document.createElement('div');
        p.after(box);
        const notice = node(surface(box), 'div', 'notice', '段落练习授权已失效，请重新连接学习账号。');
        button(notice, '', '账号设置', () => chrome.runtime.sendMessage({ kind: 'open-settings' }));
        button(notice, '', '关闭', () => box.remove());
      }
    }
  }
})();
