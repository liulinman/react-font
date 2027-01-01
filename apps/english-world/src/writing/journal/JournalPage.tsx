import { useEffect, useMemo, useLayoutEffect, useRef, useState } from "react";
import {
  CalendarOutlined,
  FullscreenOutlined,
  FullscreenExitOutlined,
  PlusOutlined,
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

import { Link } from "react-router-dom";
import { sameDraft } from "./journalVersions";
import { useAuth } from "@/contexts/AuthContext";
import { useJournal } from "./useJournal";
import JournalEditor, { restore } from "./JournalEditor";
import { useWritingFocus } from "../WritingFocus";
import type { Draft, Summary } from "./journalApi";
import "./journal.css";
import "./journalEditor.css";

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
  historyStatus,
  readHistory,
  open,
}: {
  day: string;
  month: string;
  setMonth: (month: string) => void;
  today: string;
  entries: Record<string, Summary>;
  historyStatus: ReturnType<typeof useJournal>["historyStatus"];
  readHistory: () => void;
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
          <LeftOutlined aria-hidden />
        </button>
        <button
          className="jr-icon-btn"
          aria-label="下个月"
          disabled={month >= today.slice(0, 7)}
          onClick={() => change(1)}
        >
          <RightOutlined aria-hidden />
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
          <HistoryOutlined aria-hidden /> 日记历史
        </strong>
        {historyStatus === "loading" && <p role="status">正在读取历史…</p>}
        {historyStatus === "failed" && (
          <div className="jr-history-retry">
            <p role="alert">暂时无法更新历史。{history.length > 0 && "下方记录可能不完整。"}</p>
            <button className="jr-btn" onClick={readHistory}>重新读取历史</button>
          </div>
        )}
        {historyStatus === "loaded" && history.length === 0 && <p>写下第一篇日记后，可以在这里回看。</p>}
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
                <span>
                  {title ||
                    local(key).toLocaleDateString("zh-CN", {
                      weekday: "long",
                    }) + "的日记"}
                </span>
                <RightOutlined aria-hidden />
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

export function MobileJournalPage() {
  return <JournalPage mobile />;
}

export default function JournalPage({ mobile = false }: { mobile?: boolean }) {
  const { user } = useAuth();
  return user ? <Journal key={user.id} userId={user.id} mobile={mobile} /> : null;
}

// Compare the stored format with exactly what a plain-text edit could
// reconstruct. Parsing alone can silently drop unknown properties.
function mobileCanEdit(saved: Draft) {
  if (saved.assets?.length) return false;
  if (saved.format == null) return true;
  const plainDoc = restore({ title: saved.title, body: saved.body });
  return !!plainDoc && sameDraft(saved, { ...saved, format: plainDoc.toJSON() });
}

function Journal({ userId, mobile }: { userId: number; mobile: boolean }) {
  const [initialDay] = useState(() => keyOf(new Date()));
  const [today, setToday] = useState(initialDay);
  const [month, setMonth] = useState(initialDay.slice(0, 7));
  const [compactOpen, setCompactOpen] = useState(false);
  const [confirm, setConfirm] = useState<"" | "delete" | "discard">("");
  const [copied, setCopied] = useState("");
  const area = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [adding, setAdding] = useState(false);
  const [focus, setFocus] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const journal = useJournal(userId, initialDay, !!confirm, mobile);
  const { accountLock } = useAuth();
  const suspended = !!accountLock;
  const wasSuspended = useRef(false);
  const { lock, verify } = journal;
  useLayoutEffect(() => {
    if (suspended === wasSuspended.current) return;
    wasSuspended.current = suspended;
    if (suspended) lock();
    else void verify();
  }, [suspended, lock, verify]);
  const {
    saved,
    uploading,
    draft,
    comparison,
    entries,
    historyStatus,
    readHistory,
    failedDay,
    error,
    dirty,
    moving,
    saving,
    locked,
    connected,
    save,
  } = journal;
  const day = saved.date;
  const supported = useMemo(() => !!restore(saved), [saved]);
  const mobileReadOnly = useMemo(
    () => mobile && (!supported || !mobileCanEdit(saved)),
    [mobile, saved, supported],
  );
  const readOnly = moving || error === "load" || !supported || mobileReadOnly;
  useWritingFocus(focus && !locked);
  useEffect(() => {
    if (!focus) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !document.querySelector("dialog[open]")
      )
        setFocus(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [focus]);
  useEffect(() => {
    if (adding) titleRef.current?.focus();
  }, [adding]);
  useLayoutEffect(() => {
    const title = titleRef.current;
    if (
      !title ||
      (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content"))
    )
      return;
    const resize = () => {
      title.style.height = "auto";
      title.style.height = title.scrollHeight + "px";
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draft.title, adding, locked, focus]);
  const hasBody = !!draft.body.trim();
  const words = draft.body.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length || 0;

  function edit(fields: Partial<Draft>) {
    if (readOnly) return;
    setCopied("");
    journal.edit(fields);
  }

  async function open(date: string) {
    setCopied("");
    setCompactOpen(false);
    if (await journal.move(date)) {
      setAdding(false);
      setMonth(date.slice(0, 7));
    }
  }

  function accept() {
    setCopied("");
    setAdding(false);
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
      if (area.current) window.getSelection()?.selectAllChildren(area.current);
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
  if (suspended) return null;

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
    length: "正文超过 20,000 个字符，请缩短后保存。",
    invalid: "日记过大或格式无效，请检查附件和排版后重试。",
    load: failedDay && failedDay !== day
      ? `未能打开${dateText(failedDay)}的日记。当前仍是${dateText(day)}。`
      : "暂时无法读取日记，请检查网络后重试。",
    delete: "删除失败，日记仍在当前页面。可以重新确认删除。",
    conflict: "其他页面已保存或删除这篇日记。请对照最新版本，当前输入已保留。",
    empty: saved.exists
      ? "清空正文不会删除已保存的日记。可以继续写，或放弃修改。"
      : "写下正文后才能保存。",
  }[error];
  return (
    <div className={mobile ? "jr-root jr-mobile" : focus ? "jr-root focusing" : "jr-root"} translate="no">
      <div className="jr-heading">
        {mobile && (
          <Link className="jr-back" to="/mobile/tools" replace aria-label="返回工具">
            <LeftOutlined aria-hidden /> 工具
          </Link>
        )}
        <h1>英文日记</h1>
        {!mobile && (
          <span className="jr-private">
            <LockOutlined aria-hidden /> 仅自己可见
          </span>
        )}
        <button
          aria-label={compactOpen ? "收起日历与历史" : "日历与历史"}
          className="jr-btn jr-calendar-trigger"
          aria-controls="jr-sidebar"
          aria-expanded={compactOpen}
          onClick={() => setCompactOpen(!compactOpen)}
        >
          <CalendarOutlined aria-hidden /> {compactOpen ? "收起" : mobile ? "日历" : "日历与历史"}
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
              <LeftOutlined aria-hidden />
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
              <RightOutlined aria-hidden />
            </button>
            {day !== today && (
              <button className="jump" aria-label="回到今天" onClick={() => open(today)}>
                {mobile ? "今天" : "回到今天"}
              </button>
            )}
            <div className="grow" />
            {!mobileReadOnly && !draft.title && !adding && (
              <button
                type="button"
                className="add-title"
                aria-label="添加标题"
                disabled={readOnly}
                onClick={() => setAdding(true)}
              >
                <PlusOutlined aria-hidden /> {mobile ? "标题" : "添加标题"}
              </button>
            )}
            {!mobile && <button
              type="button"
              className="expand"
              aria-label={focus ? "退出专注" : "专注写作"}
              onClick={() => setFocus((v) => !v)}
              title={focus ? "退出专注 (Esc)" : "专注写作"}
            >
              {focus ? <FullscreenExitOutlined aria-hidden /> : <FullscreenOutlined aria-hidden />}
              <span>{focus ? "退出专注" : "专注写作"}</span>
            </button>}
          </div>
          {mobileReadOnly && (
            <p className="jr-readonly" role="status">
              这篇日记包含手机暂不支持的格式或附件，仅供查看。请在电脑或 iPad 上编辑。
            </p>
          )}
          {supported ? (
            <JournalEditor
              mobile={mobile}
              key={day + "-" + journal.editorGeneration}
              draft={draft}
              saved={saved}
              date={day}
              api={journal.api}
              conflict={error === "conflict" || !!confirm || compactOpen}
              area={area}
              onEdit={edit}
              onLock={journal.lock}
              onBusy={journal.setUploading}
              readOnly={readOnly}
              onSave={() => {
                if (hasBody && !readOnly) void save();
              }}
            >
              {(draft.title || adding) && (
                <textarea
                  ref={titleRef}
                  className="jr-title entry-title"
                  rows={1}
                  autoComplete="off"
                  name="journal-title"
                  placeholder="写个标题…"
                  aria-label="日记标题（可选）"
                  maxLength={200}
                  readOnly={readOnly}
                  spellCheck={false}
                  value={draft.title}
                  onBlur={() => {
                    setAdding(false);
                    if (draft.title && !draft.title.trim()) edit({ title: "" });
                  }}
                  onChange={(e) =>
                    edit({ title: e.target.value.replace(/[\r\n]+/g, " ") })
                  }
                  onKeyDown={(e) => {
                    if (
                      (e.key === "Enter" || e.key === "Escape") &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      area.current?.focus();
                    }
                  }}
                />
              )}
            </JournalEditor>
          ) : (
            <div className="writing-scroll">
              <div className="paper-column">
                {!mobile && (
                  <p role="alert">
                    这篇日记使用了当前版本无法编辑的格式，暂时只读。请更新网站后重试。
                  </p>
                )}
                <h2>{saved.title}</h2>
                <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {saved.body}
                </p>
              </div>
            </div>
          )}
          {message && (
            <div className="jr-error">
              <p role="alert">{message}</p>
              {error === "load" && (
                <button
                  className="jr-btn"
                  onClick={() => void open(failedDay ?? day)}
                  disabled={moving}
                >
                  {failedDay && failedDay !== day ? "重试打开" : "重新读取"}
                </button>
              )}
              {error === "load" && journal.opened && failedDay !== day && (
                <button className="jr-btn quiet" onClick={journal.continueDay} disabled={moving}>
                  继续写当前日记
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
                    <CopyOutlined aria-hidden />
                    复制修改
                  </button>
                  <button
                    className="jr-btn quiet"
                    disabled={
                      moving ||
                      uploading ||
                      saving ||
                      (error === "conflict" && !comparison)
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
            {saved.exists && !mobileReadOnly && (
              <button
                className="jr-icon-btn jr-delete"
                title="删除日记"
                disabled={
                  readOnly || uploading || saving || error === "conflict"
                }
                aria-label="删除日记"
                onClick={() => setConfirm("delete")}
              >
                <DeleteOutlined aria-hidden />
              </button>
            )}
            <span className="jr-count">{words} 词</span>
            <span className="jr-status" role="status">
              {mobileReadOnly ? (
                "仅供查看"
              ) : uploading ? (
                saved.exists && !dirty && connected ? (
                  "正文已保存，附件上传中"
                ) : (
                  "附件上传中"
                )
              ) : moving ? (
                "同步中…"
              ) : saving ? (
                <>
                  <LoadingOutlined aria-hidden />
                  保存中
                </>
              ) : error === "load" ? (
                "读取失败"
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
                  <CheckCircleOutlined aria-hidden />
                  已保存
                </>
              ) : (
                "输入后自动保存"
              )}
            </span>
            {!mobileReadOnly && <button
              className="jr-btn primary"
              disabled={
                !dirty || readOnly || !hasBody || saving || error === "conflict"
              }
              onClick={() => save()}
            >
              <SaveOutlined aria-hidden />
              {error === "storage" ? "重试保存" : "保存"}
            </button>}
          </div>
        </section>
        <aside
          className={"jr-panel jr-calendar" + (compactOpen ? " jr-open" : "")}
          id="jr-sidebar"
          hidden={mobile && !compactOpen}
          aria-label="日历与历史"
        >
          <Calendar {...{ day, month, setMonth, today, entries, open, historyStatus, readHistory }} />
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
            ? "的日记、附件和未保存的修改将被删除，无法恢复。"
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
