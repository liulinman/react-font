import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  HistoryOutlined,
  LeftOutlined,
  LoadingOutlined,
  LockOutlined,
  RightOutlined,
  SaveOutlined,
} from '@ant-design/icons';

const STORE = 'fw-writing-demo-journal-v1';
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
const local = (key) => new Date(key + 'T12:00:00');
const shift = (key, days) => {
  const d = local(key);
  d.setDate(d.getDate() + days);
  return keyOf(d);
};
const dateText = (key) =>
  local(key).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const blank = { title: '', body: '', rev: '' };
const examples = (() => {
  const now = keyOf(new Date());
  return {
    [shift(now, -1)]: {
      title: 'The long way home',
      rev: 'example-a',
      body: 'I missed the bus this afternoon and decided to walk home along the river. A little boy was teaching his father how to skip stones. The father was terrible at it.\n\nI usually think of walking as a way to get somewhere. Today I was quite glad to be late.',
    },
    [shift(now, -4)]: {
      title: 'A seat by the window',
      rev: 'example-b',
      body: 'The café was almost empty when I arrived. I sat by the window with a cup of tea and finally finished the book I started last month.\n\nI want to make more room for mornings like this.',
    },
  };
})();

function readEntries() {
  const raw = localStorage.getItem(STORE);
  if (raw === null) return examples;
  const entries = JSON.parse(raw);
  if (
    !entries ||
    Array.isArray(entries) ||
    typeof entries !== 'object' ||
    Object.values(entries).some(
      (e) => !e || typeof e.title !== 'string' || typeof e.body !== 'string' || typeof e.rev !== 'string',
    )
  ) {
    throw new Error('Unreadable journal');
  }
  return entries;
}

function Calendar({ day, month, setMonth, today, entries, open }) {
  const [year, m] = month.split('-').map(Number);
  const days = new Date(year, m, 0).getDate();
  const offset = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const change = (step) => setMonth(keyOf(new Date(year, m - 1 + step, 1)).slice(0, 7));
  const history = Object.keys(entries).sort().reverse();
  return (
    <>
      <div className="jr-month">
        <strong aria-live="polite">
          {year} 年 {m} 月
        </strong>
        <button className="icon-btn" aria-label="上个月" onClick={() => change(-1)}>
          <LeftOutlined />
        </button>
        <button
          className="icon-btn"
          aria-label="下个月"
          disabled={month >= today.slice(0, 7)}
          onClick={() => change(1)}
        >
          <RightOutlined />
        </button>
      </div>
      <div className="jr-grid">
        {Array.from('一二三四五六日', (d) => (
          <span key={d} aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = month + '-' + pad(i + 1);
          const label = dateText(key) + (entries[key] ? '，有日记' : '');
          return (
            <button
              key={key}
              style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
              onClick={() => open(key)}
              aria-label={label}
              title={label}
              disabled={key > today}
              aria-current={key === today ? 'date' : undefined}
              aria-pressed={key === day}
              className={entries[key] ? 'jr-has-entry' : ''}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="jr-history">
        <strong>
          <HistoryOutlined /> 日记历史
        </strong>
        {history.length === 0 && <p>写下第一篇日记后，可以在这里回看。</p>}
        <div className="jr-history-list">
          {history.map((key) => {
            const title = entries[key].title.trim();
            return (
              <button
                key={key}
                onClick={() => open(key)}
                className="jr-history-item"
                aria-pressed={key === day}
                title={dateText(key) + (title ? ' · ' + title : '')}
              >
                <time dateTime={key}>
                  {key.slice(0, 4) === today.slice(0, 4)
                    ? key.slice(5).replace('-', '/')
                    : key.replaceAll('-', '/')}
                </time>
                <span>{title || '无标题'}</span>
                <RightOutlined />
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export default function Journal() {
  const [today, setToday] = useState(() => keyOf(new Date()));
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(day.slice(0, 7));
  const [entries, setEntries] = useState(() => {
    try {
      return readEntries();
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState(entries?.[day] || blank);
  const [error, setError] = useState(entries ? '' : 'storage');
  const [compactOpen, setCompactOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState('');
  const area = useRef(null);
  const dialog = useRef(null);
  const editor = useRef(null);
  const current = entries?.[day] || blank;
  const dirty = draft.title !== current.title || draft.body !== current.body;
  const hasBody = !!draft.body.trim();
  const words = draft.body.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length || 0;

  function useDay(key, next) {
    setDay(key);
    setMonth(key.slice(0, 7));
    setCompactOpen(false);
    setEntries(next);
    setDraft(next[key] || blank);
    setError('');
    setCopied('');
    setNotice('');
    if (area.current) area.current.scrollTop = 0;
  }

  function save(remove = false) {
    if (!remove && !dirty && !error) return entries;
    if (!remove && !dirty && error === 'storage' && !draft.rev) return null;
    if (!remove && !hasBody) {
      setError('empty');
      return null;
    }
    try {
      const latest = readEntries();
      if ((latest[day]?.rev || '') !== draft.rev) {
        setEntries(latest);
        setError('conflict');
        return null;
      }
      const next = { ...latest };
      if (remove) delete next[day];
      else next[day] = { ...draft, rev: Date.now() + '-' + Math.random() };
      localStorage.setItem(STORE, JSON.stringify(next));
      setEntries(next);
      setDraft(next[day] || blank);
      setError('');
      setCopied('');
      setNotice(remove ? '日记已删除' : '已保存到本机');
      return next;
    } catch {
      setError('storage');
      return null;
    }
  }

  function open(key) {
    if (key > today) return;
    const next = dirty || error === 'conflict' ? save() : entries;
    if (next) useDay(key, next);
    else if (!dirty && !entries) {
      setDay(key);
      setMonth(key.slice(0, 7));
      setCompactOpen(false);
    } else setCompactOpen(false);
  }

  function edit(field, value) {
    setDraft((d) => ({ ...d, [field]: value }));
    setCopied('');
    setNotice('');
    if (error === 'empty') setError('');
  }

  function accept() {
    dialog.current.close();
    if (confirm === 'delete') save(true);
    else {
      try {
        useDay(day, readEntries());
      } catch {
        useDay(day, entries || {});
        setError('storage');
      }
    }
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText([draft.title, draft.body].filter(Boolean).join('\n\n'));
      setCopied('已复制');
    } catch {
      area.current.focus();
      area.current.select();
      setCopied('已选中正文，请手动复制');
    }
  }

  useEffect(() => {
    if (confirm && !dialog.current.open) dialog.current.showModal();
  }, [confirm]);

  useEffect(() => {
    const timer = setInterval(() => setToday(keyOf(new Date())), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!dirty || error === 'conflict' || (!hasBody && !current.rev)) return;
    const timer = setTimeout(() => save(), 600);
    return () => clearTimeout(timer);
  }, [day, draft, dirty]);

  useEffect(() => {
    const update = (event) => {
      if (event.key !== STORE && event.key !== null) return;
      try {
        const next = readEntries();
        setEntries(next);
        if ((next[day]?.rev || '') !== draft.rev) {
          if (dirty) setError('conflict');
          else {
            setDraft(next[day] || blank);
            setNotice('已同步本机最新内容');
          }
        }
      } catch {
        setError('storage');
      }
    };
    const leave = (event) => {
      if (dirty && !save()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const outside = (event) => {
      if (!dirty || editor.current?.contains(event.target) || !event.target.closest('button,a')) return;
      if (!save()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('storage', update);
    window.addEventListener('beforeunload', leave);
    document.addEventListener('click', outside, true);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('click', outside, true);
    };
  }, [day, draft, dirty, entries]);

  const message =
    error === 'storage'
      ? '浏览器存储不可用。请重试或先复制日记。'
      : error === 'conflict'
        ? '其他页面已保存或删除这篇日记。你的修改还在，未覆盖新版本。'
        : error === 'empty'
          ? current.rev
            ? '清空正文不会删除已保存的日记。可以继续写，或放弃修改。'
            : '写下正文后才能保存。'
          : '';
  return (
    <div className="jr-root" ref={editor}>
      <div className="jr-heading">
        <h1>英文日记</h1>
        <span className="jr-private">
          <LockOutlined /> 仅保存在此浏览器
        </span>
        <button
          className="btn jr-calendar-trigger"
          aria-controls="jr-sidebar"
          aria-expanded={compactOpen}
          onClick={() => setCompactOpen(!compactOpen)}
        >
          <CalendarOutlined /> {compactOpen ? '收起' : '日历与历史'}
        </button>
      </div>
      <div className="jr-layout">
        <section className="panel jr-paper" aria-label="写日记">
          <div className="jr-date">
            <button
              className="icon-btn"
              aria-label="前一天"
              title="前一天"
              onClick={() => open(shift(day, -1))}
            >
              <LeftOutlined />
            </button>
            <span className="jr-date-label">
              <strong>{dateText(day)}</strong>{' '}
              <span>{local(day).toLocaleDateString('zh-CN', { weekday: 'long' })}</span>
            </span>
            <button
              className="icon-btn"
              aria-label="后一天"
              title="后一天"
              disabled={day >= today}
              onClick={() => open(shift(day, 1))}
            >
              <RightOutlined />
            </button>
            {day !== today && (
              <button className="btn quiet" onClick={() => open(today)}>
                回到今天
              </button>
            )}
          </div>
          <div className="jr-sheet">
            <input
              type="text"
              className="jr-title"
              autoComplete="off"
              name="journal-title"
              placeholder="标题（可选）"
              aria-label="日记标题（可选）"
              value={draft.title}
              onChange={(e) => edit('title', e.target.value)}
            />
            <textarea
              lang="en"
              name="journal-entry"
              autoComplete="off"
              ref={area}
              aria-label="日记正文"
              spellCheck={false}
              placeholder="What stayed with you today?"
              value={draft.body}
              onChange={(e) => edit('body', e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  if (hasBody) save();
                }
              }}
            />
          </div>
          {message && (
            <div className="jr-error">
              <p role="alert">{message}</p>
              {error === 'conflict' && (
                <details>
                  <summary>查看最新版本</summary>
                  <p>
                    {current.rev
                      ? [current.title, current.body].filter(Boolean).join('\n\n')
                      : '这篇日记已被删除。'}
                  </p>
                </details>
              )}
              {dirty && (
                <>
                  <button className="btn" onClick={copyDraft}>
                    <CopyOutlined />
                    复制修改
                  </button>
                  <button className="btn quiet" onClick={() => setConfirm('discard')}>
                    放弃修改
                  </button>
                </>
              )}
              <span role="status">{copied}</span>
            </div>
          )}
          <div className="jr-actions">
            {current.rev && (
              <button
                className="icon-btn jr-delete"
                title="删除日记"
                aria-label="删除日记"
                onClick={() => setConfirm('delete')}
              >
                <DeleteOutlined />
              </button>
            )}
            <span className="jr-count">{words} 词</span>
            <span className="jr-status" role="status">
              {error ? (
                '未保存'
              ) : dirty && !hasBody ? (
                '写正文后自动保存'
              ) : dirty ? (
                <>
                  <LoadingOutlined />
                  保存中
                </>
              ) : notice || current.rev ? (
                <>
                  <CheckCircleOutlined />
                  {notice || '已保存到本机'}
                </>
              ) : (
                '输入后自动保存'
              )}
            </span>
            <button
              className="btn primary"
              disabled={!hasBody || error === 'conflict'}
              onClick={() => save()}
            >
              <SaveOutlined />
              {error === 'storage' ? '重试保存' : '保存'}
            </button>
          </div>
        </section>
        <aside
          className={'panel jr-calendar' + (compactOpen ? ' jr-open' : '')}
          id="jr-sidebar"
          aria-label="日历与历史"
        >
          <Calendar {...{ day, month, setMonth, today, entries: entries || {}, open }} />
        </aside>
      </div>
      <dialog
        className="jr-confirm"
        ref={dialog}
        aria-labelledby="jr-question"
        onClose={() => setConfirm('')}
      >
        <h2 id="jr-question">{confirm === 'delete' ? '删除这篇日记？' : '放弃本次修改？'}</h2>
        <p>
          {dateText(day)}
          {confirm === 'delete' ? '的日记将从此浏览器删除，无法恢复。' : '尚未保存的内容将丢失。'}
        </p>
        <div>
          <button className="btn" onClick={() => dialog.current.close()}>
            取消
          </button>
          <button className="btn danger" onClick={accept}>
            {confirm === 'delete' ? '确认删除' : '放弃修改'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
