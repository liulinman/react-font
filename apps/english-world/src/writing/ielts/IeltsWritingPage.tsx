import { useMemo, useEffect, useRef, useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeftOutlined, LoadingOutlined } from "@ant-design/icons";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiContext,
  PrivacyContext,
  createWritingApi,
  useApi,
  message,
  WritingError,
  type Draft,
  type Start,
  type Library,
} from "./api";
import type { Attempt, Question, Summary } from "./types";
import { modes, taskIds, timeText } from "./model";
import { History, IconBtn, Modal, Topic } from "./ui";
import { disclosure, Setup } from "./setup";
import { useRemaining, useGuard } from "./useDraft";
import { Exam, LocalText } from "./Exam";
import { Report } from "./Report";
import "./writing.css";

type OpenAttempt = (r: Summary, criterion?: number) => void;

function Resume({
  active,
  open,
  remove,
  refresh,
}: {
  active: Attempt;
  open: OpenAttempt;
  remove: (r: Summary) => void;
  refresh: () => void;
}) {
  const remaining = useRemaining(active);
  useEffect(() => {
    if (remaining === 0) refresh();
  }, [remaining, refresh]);
  return (
    <>
      <header className="row heading">
        <h1>雅思写作</h1>
      </header>
      <section className="panel resume row">
        <div>
          <small>
            {modes[active.mode].label} ·{" "}
            {active.rewrite
              ? "非限时修订"
              : remaining === 0
                ? "正在确认交卷…"
                : "剩余 " + timeText(remaining)}
          </small>
          <h2>{active.title}</h2>
        </div>
        <div className="actions">
          <button className="btn quiet" disabled={!remaining} onClick={() => remove(active)}>
            放弃本次
          </button>
          <button className="btn primary" onClick={() => open(active)}>
            {remaining ? "继续写作" : "查看原稿"}
          </button>
        </div>
      </section>
    </>
  );
}

function Recovery({
  r,
  local,
  open,
  dismiss,
}: {
  r: Attempt;
  local: Draft;
  open: OpenAttempt;
  dismiss: () => void;
}) {
  const api = useApi();
  const { blocker, allowedRef } = useGuard(true);
  const revision = useRef<Attempt | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function recover() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const draft =
        revision.current ?? (await api.start({ parentId: r.id, task: local.task, ai: false }));
      revision.current = draft;
      const updated = await api.write(draft.id, draft.version, { ...local, ai: false });
      allowedRef.current = true;
      open(updated);
    } catch (e) {
      setError(message(e) + " 请先复制本页内容。");
      setSaving(false);
    }
  }
  return (
    <Modal
      title="本页有未同步的文字"
      actions={
        <>
          <button className="btn" disabled={saving} onClick={dismiss}>
            放弃未同步文字
          </button>
          <button className="btn primary" disabled={saving} onClick={recover}>
            另存非限时修订稿
          </button>
        </>
      }
    >
      <p>交卷已确认，原稿采用服务器最后保存的内容。以下文字与原稿不同，离开前请另存或复制。</p>
      <LocalText run={r} draft={local} />
      <details>
        <summary>对照已交原稿</summary>
        {taskIds(r.mode).map((t) => (
          <p key={t} className="question">
            {r.answers[t] || "未作答"}
          </p>
        ))}
      </details>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {blocker.state === "blocked" && (
        <button className="btn" onClick={blocker.reset}>
          留在本页，处理未保存内容
        </button>
      )}
    </Modal>
  );
}

function WritingRoute({ id, all, criterion }: { id: string; all: boolean; criterion: number }) {
  const api = useApi();
  const [, navigate] = useSearchParams();
  const [library, setLibrary] = useState<Library>();
  const [record, setRecord] = useState<Attempt>();
  const [loadError, setLoadError] = useState("");
  const [generation, setGeneration] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expanded, expand] = useState<Question>();
  const [deleting, remove] = useState<Summary>();
  const [reviewing, review] = useState(false);
  const [authorizationWarning, warn] = useState("");
  const [local, retain] = useState<Draft>();
  const alive = useRef(false);
  const home = () => navigate({});
  const open = (row: Summary, part = 0) =>
    navigate({ attempt: row.id, ...(part ? { criterion: String(part) } : {}) });
  const refresh = useCallback(() => setGeneration((i) => i + 1), []);
  const pending = record?.status === "pending" || library?.rows.some((row) => row.status === "pending");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        if (id) {
          const fresh = await api.read(id, controller.signal);
          if (!controller.signal.aborted) setRecord(fresh);
        } else {
          const fresh = await api.list(controller.signal);
          if (!controller.signal.aborted) setLibrary(fresh);
        }
        if (!controller.signal.aborted) setLoadError("");
      } catch (e) {
        if (!controller.signal.aborted) setLoadError(message(e));
      }
    }
    void read();
    return () => controller.abort();
  }, [api, id, generation]);
  useEffect(() => {
    if (!pending || busy || loadError) return;
    const timer = setTimeout(refresh, 3000);
    return () => clearTimeout(timer);
  }, [pending, busy, loadError, record, library, refresh]);

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function start(data: Start, part = 0) {
    return perform(async () => {
      const result = await api.start(data);
      if (alive.current) open(result, part);
    });
  }
  function confirmReview() {
    if (!record) return;
    void perform(async () => {
      const next = await api.review(record.id);
      setRecord(next);
      review(false);
    });
  }
  function confirmDelete() {
    if (!deleting) return;
    void perform(async () => {
      await api.remove(deleting);
      if (!alive.current) return;
      remove(undefined);
      if (id) navigate({}, { replace: true });
      else refresh();
    });
  }
  function close() {
    if (!busy) {
      remove(undefined);
      review(false);
      setError("");
    }
  }
  function complete(r: Attempt, draft: Draft) {
    if (taskIds(r.mode).some((t) => draft.answers[t] !== r.answers[t])) retain(draft);
    if (r.ai !== draft.ai)
      warn(
        r.ai ? "撤回授权未及时送达，交卷时 AI 估分仍开启。" : "授权未及时送达，交卷时 AI 估分未开启。",
      );
    setRecord(r);
    expand(undefined);
  }
  const confirmActions = (
    <>
      <button className="btn" disabled={busy} onClick={close}>
        取消
      </button>
      <button
        className={"btn primary" + (deleting ? " danger" : "")}
        disabled={busy}
        onClick={deleting ? confirmDelete : confirmReview}
      >
        {deleting ? (deleting.status === "writing" ? "确认放弃" : "确认删除") : "确认申请"}
      </button>
    </>
  );
  const problem = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  return (
    <>
      {loadError && (
        <div className="row notice" role="alert">
          <span>{loadError}</span>
          <div className="inline">
            {id && (
              <button className="btn" onClick={home}>
                返回练习
              </button>
            )}
            <button className="btn" onClick={refresh}>
              重新加载
            </button>
          </div>
        </div>
      )}
      {!loadError && !record && !library && (
        <p className="empty" role="status">
          <LoadingOutlined /> 正在读取练习…
        </p>
      )}
      {!deleting && !reviewing && error && (
        <div className="notice row">
          {problem}
          <button
            className="btn"
            onClick={() => {
              setError("");
              refresh();
            }}
          >
            刷新记录
          </button>
        </div>
      )}
      {library && (
        <>
          {all ? (
            <header className="row heading">
              <div className="inline">
                <IconBtn label="返回雅思写作" onClick={home}>
                  <ArrowLeftOutlined />
                </IconBtn>
                <h1>雅思写作</h1>
              </div>
            </header>
          ) : library.active ? (
            <Resume
              key={library.active.id}
              active={library.active}
              open={open}
              remove={remove}
              refresh={refresh}
            />
          ) : (
            <Setup start={(data) => void start(data)} busy={busy} expand={expand} />
          )}
          <History
            rows={library.rows}
            open={open}
            remove={remove}
            all={all}
            showAll={() => navigate({ history: "1" })}
          />
        </>
      )}
      {authorizationWarning && (
        <p className="notice" role="alert">
          {authorizationWarning}
        </p>
      )}
      {record &&
        (record.status === "writing" ? (
          <Exam
            key={record.version}
            criterion={criterion}
            run={record}
            leave={home}
            expand={expand}
            complete={complete}
            reload={() => {
              setRecord(undefined);
              refresh();
            }}
          />
        ) : (
          <Report
            r={record}
            busy={busy}
            back={home}
            expand={expand}
            remove={remove}
            review={() => review(true)}
            restart={(r, task, part) => void start({ parentId: r.id, task, ai: false }, part)}
          />
        ))}
      {expanded && (
        <Modal
          wide
          title="题目与材料"
          close={() => {
            expand(undefined);
            if (record?.status === "writing")
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLTextAreaElement>(".ew-ielts-writing .essay")
                  ?.focus({ preventScroll: true }),
              );
          }}
        >
          <Topic q={expanded} />
        </Modal>
      )}
      {deleting && (
        <Modal
          title={deleting.status === "writing" ? "放弃本次练习？" : "删除练习记录？"}
          close={close}
          actions={confirmActions}
        >
          <p>
            将永久删除「{deleting.title}
            」的题目、图片、作文和批改报告。其他独立修订稿及其中的上版快照仍会保留。
          </p>
          {problem}
        </Modal>
      )}
      {reviewing && (
        <Modal title="申请 AI 练习估分？" close={close} actions={confirmActions}>
          <p>{disclosure}</p>
          <p>只批改尚无反馈且材料完整的作文。可以稍后从记录查看结果。</p>
          {problem}
        </Modal>
      )}
      {record && local && (
        <Recovery r={record} local={local} open={open} dismiss={() => retain(undefined)} />
      )}
    </>
  );
}

// Keep the editor and its deadline mounted during account verification. Never
// reuse the visible material in a restored tab until the cookie owner matches.
function PrivateSession({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [status, setStatus] = useState<"ready" | "checking" | "offline" | "expired" | "changed">("ready");
  const api = useMemo(
    () =>
      createWritingApi(userId, () =>
        setStatus((current) => (current === "changed" ? current : "expired")),
      ),
    [userId],
  );
  const checking = useRef<AbortController | null>(null);
  const retry = useCallback(async () => {
    if (document.hidden || checking.current) return;
    const request = (checking.current = new AbortController());
    setStatus("checking");
    try {
      const same = await api.verify(request.signal);
      if (!request.signal.aborted) setStatus(same ? "ready" : "changed");
    } catch (e) {
      const expired = e instanceof WritingError && [401, 403, 4001].includes(e.status);
      if (!request.signal.aborted) setStatus(expired ? "expired" : "offline");
    } finally {
      if (checking.current === request) checking.current = null;
    }
  }, [api]);
  useEffect(() => {
    if (status === "changed") return;
    function hide() {
      checking.current?.abort();
      checking.current = null;
      setStatus("checking");
    }
    function visible() {
      if (document.hidden) hide();
      else void retry();
    }
    function online() {
      if (status === "offline" && !document.hidden) void retry();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", visible);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visible);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
    };
  }, [retry, status]);
  useEffect(() => () => checking.current?.abort(), []);
  if (status === "changed")
    return <p className="empty">登录状态已变化，已清除上一账号的内容。请刷新后继续。</p>;
  const concealed = status !== "ready";
  return (
    <>
      <ApiContext.Provider value={api}>
        <PrivacyContext.Provider value={concealed}>
          <div hidden={concealed} aria-hidden={concealed}>
            {children}
          </div>
        </PrivacyContext.Provider>
      </ApiContext.Provider>
      {concealed && (
        <div className="empty" role="status">
          {status === "checking" ? (
            "正在核验账号…"
          ) : (
            <>
              {status === "expired" ? (
                <p>
                  登录已失效。请在
                  <a href="/login" target="_blank" rel="noopener noreferrer">
                    新标签页登录原账号
                  </a>
                  后重新验证。
                </p>
              ) : (
                <p>暂时无法验证账号，请检查网络后重试。</p>
              )}
              <p>
                本页输入已临时保留，请勿刷新或关闭。限时练习仍在计时，到时按服务器最后保存的正文和 AI
                授权交卷。
              </p>
              <button className="btn" onClick={retry}>
                重新验证
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function IeltsWritingPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const [params] = useSearchParams();

  const id = params.get("attempt") || "";
  const all = params.get("history") === "1";
  const criterion = Number(params.get("criterion"));
  return (
    <section className="ew-ielts-writing" aria-label="雅思写作">
      {!userId ? (
        <p className="empty">登录状态已变化，请刷新后重新登录。</p>
      ) : (
        <PrivateSession key={userId} userId={String(userId)}>
          <WritingRoute
            key={JSON.stringify([userId, id, all])}
            id={id}
            all={all}
            criterion={[1, 2, 3].includes(criterion) ? criterion : 0}
          />
        </PrivateSession>
      )}
    </section>
  );
}
