import { useEffect, useRef, useState } from "react";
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
} from "@ant-design/icons";

import { useAuth } from "@/contexts/AuthContext";
import { useJournal } from "./useJournal";
import type { Summary } from "./journalApi";
import "./journal.css";

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
const local = (key: string) => new Date(key + "T12:00:00");
const shift = (key: string, days: number) => {
  const d = local(key);
  d.setDate(d.getDate() + days);
  return keyOf(d);
};
const dateText = (key: string) =>
  local(key).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
function Calendar({
  day,
  month,
  setMonth,
  today,
  entries,
  open,
}: {
  day: string;
  month: string;
  setMonth: (month: string) => void;
  today: string;
  entries: Record<string, Summary>;
  open: (date: string) => void;
}) {
  const [year, m] = month.split("-").map(Number);
  const days = new Date(year, m, 0).getDate();
  const offset = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const change = (step: number) =>
    setMonth(keyOf(new Date(year, m - 1 + step, 1)).slice(0, 7));
  const history = Object.keys(entries).sort().reverse();
  return (
    <>
      <div className="jr-month">
        <strong aria-live="polite">
          {year} 年 {m} 月
        </strong>
        <button
          className="jr-icon-btn"
          aria-label="上个月"
          onClick={() => change(-1)}
        >
          <LeftOutlined />
        </button>
        <button
          className="jr-icon-btn"
          aria-label="下个月"
          disabled={month >= today.slice(0, 7)}
          onClick={() => change(1)}
        >
          <RightOutlined />
        </button>
      </div>
      <div className="jr-grid">
        {Array.from("一二三四五六日", (d) => (
          <span key={d} aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const key = month + "-" + pad(i + 1);
          const label = dateText(key) + (entries[key] ? "，有日记" : "");
          return (
            <button
              key={key}
              style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
              onClick={() => open(key)}
              aria-label={label}
              title={label}
              disabled={key > today && !entries[key]}
              aria-current={key === today ? "date" : undefined}
              aria-pressed={key === day}
              className={entries[key] ? "jr-has-entry" : ""}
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
                title={dateText(key) + (title ? " · " + title : "")}
              >
                <time dateTime={key}>
                  {key.slice(0, 4) === today.slice(0, 4)
                    ? key.slice(5).replace("-", "/")
                    : key.split("-").join("/")}
                </time>
                <span>{title || "无标题"}</span>
                <RightOutlined />
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export default function JournalPage() {
  const { user } = useAuth();
  return user ? <Journal key={user.id} userId={user.id} /> : null;
}

function Journal({ userId }: { userId: number }) {
  const [initialDay] = useState(() => keyOf(new Date()));
  const [today, setToday] = useState(initialDay);
  const [month, setMonth] = useState(initialDay.slice(0, 7));
  const [compactOpen, setCompactOpen] = useState(false);
  const [confirm, setConfirm] = useState<"" | "delete" | "discard">("");
  const [copied, setCopied] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const journal = useJournal(userId, initialDay, !!confirm);
  const {
    saved,
    draft,
    comparison,
    entries,
    error,
    dirty,
    moving,
    saving,
    locked,
    connected,
    save,
  } = journal;
  const day = saved.date;
  const hasBody = !!draft.body.trim();
  const words = draft.body.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length || 0;

  function edit(field: "body" | "title", value: string) {
    setCopied("");
    journal.edit(field, value);
  }

  async function open(date: string) {
    setCopied("");
    setCompactOpen(false);
    if (await journal.move(date)) setMonth(date.slice(0, 7));
  }

  function accept() {
    setCopied("");
    dialog.current?.close();
    if (confirm === "delete") void journal.remove();
    else journal.discard();
  }
  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(
        [draft.title, draft.body].filter(Boolean).join("\n\n"),
      );
      setCopied("已复制");
    } catch {
      area.current?.focus();
      area.current?.select();
      setCopied("已选中正文，请手动复制");
    }
  }

  useEffect(() => {
    if (confirm && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [confirm]);

  useEffect(() => {
    const timer = setInterval(() => setToday(keyOf(new Date())), 30000);
    return () => clearInterval(timer);
  }, []);

  if (locked && confirm) setConfirm("");

  if (locked)
    return (
      <div className="jr-root">
        <div className="jr-panel jr-locked">
          <h1>英文日记</h1>
          <p role="status">
            {moving
              ? "正在确认登录账号…"
              : "日记已隐藏。请确认网络及登录账号，使用原账号继续。"}
          </p>
          <button className="jr-btn" onClick={journal.verify} disabled={moving}>
            重新验证
          </button>
          {!moving && (
            <a
              className="jr-btn quiet"
              href="/login"
              target="_blank"
              rel="noopener noreferrer"
            >
              在新标签页登录原账号
            </a>
          )}
        </div>
      </div>
    );

  const message = {
    "": "",
    storage: "保存失败，修改仍在当前页面。请重试或先复制。",
    load: "暂时无法读取日记，请检查网络后重试。",
    delete: "删除失败，日记仍在当前页面。可以重新确认删除。",
    conflict: "其他页面已保存或删除这篇日记。请对照最新版本，当前输入已保留。",
    empty: saved.exists
      ? "清空正文不会删除已保存的日记。可以继续写，或放弃修改。"
      : "写下正文后才能保存。",
  }[error];
  return (
    <div className="jr-root" translate="no">
      <div className="jr-heading">
        <h1>英文日记</h1>
        <span className="jr-private">
          <LockOutlined /> 仅自己可见
        </span>
        <button
          className="jr-btn jr-calendar-trigger"
          aria-controls="jr-sidebar"
          aria-expanded={compactOpen}
          onClick={() => setCompactOpen(!compactOpen)}
        >
          <CalendarOutlined /> {compactOpen ? "收起" : "日历与历史"}
        </button>
      </div>
      <div className="jr-layout">
        <section className="jr-panel jr-paper" aria-label="写日记">
          <div className="jr-date">
            <button
              className="jr-icon-btn"
              aria-label="前一天"
              title="前一天"
              onClick={() => open(shift(day, -1))}
            >
              <LeftOutlined />
            </button>
            <span className="jr-date-label">
              <strong>{dateText(day)}</strong>{" "}
              <span>
                {local(day).toLocaleDateString("zh-CN", { weekday: "long" })}
              </span>
            </span>
            <button
              className="jr-icon-btn"
              aria-label="后一天"
              title="后一天"
              disabled={day >= today}
              onClick={() => open(shift(day, 1))}
            >
              <RightOutlined />
            </button>
            {day !== today && (
              <button className="jr-btn quiet" onClick={() => open(today)}>
                回到今天
              </button>
            )}
          </div>
          <div
            className="jr-sheet"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                if (hasBody && !moving && error !== "load") void save();
              }
            }}
          >
            <input
              type="text"
              className="jr-title"
              autoComplete="off"
              name="journal-title"
              placeholder="标题（可选）"
              aria-label="日记标题（可选）"
              maxLength={200}
              readOnly={moving || error === "load"}
              spellCheck={false}
              value={draft.title}
              onChange={(e) => edit("title", e.target.value)}
            />
            <textarea
              lang="en"
              name="journal-entry"
              autoComplete="off"
              ref={area}
              aria-label="日记正文"
              spellCheck={false}
              placeholder="What stayed with you today?"
              maxLength={20000}
              readOnly={moving || error === "load"}
              value={draft.body}
              onChange={(e) => edit("body", e.target.value)}
            />
          </div>
          {message && (
            <div className="jr-error">
              <p role="alert">{message}</p>
              {error === "load" && (
                <button
                  className="jr-btn"
                  onClick={journal.reload}
                  disabled={moving}
                >
                  重新读取
                </button>
              )}
              {error === "conflict" && !comparison && (
                <button
                  className="jr-btn"
                  onClick={journal.verify}
                  disabled={moving || saving}
                >
                  重新对照
                </button>
              )}
              {error === "conflict" && comparison && (
                <details>
                  <summary>查看最新版本</summary>
                  <p>
                    {comparison.exists
                      ? [comparison.title, comparison.body]
                          .filter(Boolean)
                          .join("\n\n")
                      : "这篇日记已被删除。"}
                  </p>
                </details>
              )}
              {error === "conflict" && !dirty && comparison && (
                <button
                  className="jr-btn"
                  onClick={journal.discard}
                  disabled={moving || saving}
                >
                  载入最新版本
                </button>
              )}
              {dirty && (
                <>
                  <button className="jr-btn" onClick={copyDraft}>
                    <CopyOutlined />
                    复制修改
                  </button>
                  <button
                    className="jr-btn quiet"
                    disabled={
                      moving || saving || (error === "conflict" && !comparison)
                    }
                    onClick={() => setConfirm("discard")}
                  >
                    放弃修改
                  </button>
                </>
              )}
              <span role="status">{copied}</span>
            </div>
          )}
          <div className="jr-actions">
            {saved.exists && (
              <button
                className="jr-icon-btn jr-delete"
                title="删除日记"
                disabled={
                  moving || saving || error === "conflict" || error === "load"
                }
                aria-label="删除日记"
                onClick={() => setConfirm("delete")}
              >
                <DeleteOutlined />
              </button>
            )}
            <span className="jr-count">{words} 词</span>
            <span className="jr-status" role="status">
              {moving ? (
                "同步中…"
              ) : saving ? (
                <>
                  <LoadingOutlined />
                  保存中
                </>
              ) : error ? (
                "未保存"
              ) : dirty ? (
                hasBody ? (
                  "等待保存"
                ) : (
                  "写正文后自动保存"
                )
              ) : saved.exists && !connected ? (
                "上次同步的版本"
              ) : saved.exists ? (
                <>
                  <CheckCircleOutlined />
                  已保存
                </>
              ) : (
                "输入后自动保存"
              )}
            </span>
            <button
              className="jr-btn primary"
              disabled={
                !dirty ||
                !hasBody ||
                saving ||
                moving ||
                error === "conflict" ||
                error === "load"
              }
              onClick={() => save()}
            >
              <SaveOutlined />
              {error === "storage" ? "重试保存" : "保存"}
            </button>
          </div>
        </section>
        <aside
          className={"jr-panel jr-calendar" + (compactOpen ? " jr-open" : "")}
          id="jr-sidebar"
          aria-label="日历与历史"
        >
          <Calendar {...{ day, month, setMonth, today, entries, open }} />
        </aside>
      </div>
      <dialog
        className="jr-confirm"
        ref={dialog}
        aria-labelledby="jr-question"
        onClose={() => setConfirm("")}
      >
        <h2 id="jr-question">
          {confirm === "delete" ? "删除这篇日记？" : "放弃本次修改？"}
        </h2>
        <p>
          {dateText(day)}
          {confirm === "delete"
            ? "的日记和本次未保存的修改将被删除，无法恢复。"
            : " 的未保存修改将丢失。"}
        </p>
        <div>
          <button className="jr-btn" onClick={() => dialog.current?.close()}>
            取消
          </button>
          <button className="jr-btn danger" onClick={accept}>
            {confirm === "delete" ? "确认删除" : "放弃修改"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
