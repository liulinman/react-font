import { ClockCircleOutlined, FileTextOutlined, SearchOutlined } from "@ant-design/icons";
import request from "@font/api";
import { Button, Input } from "antd";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { getPathForNav } from "../navigation";
import { contextLabDetail, contextLabHistory } from "../server/learning";
import type { ContextLabHistoryResponse, ContextLabTask } from "../types/learning";
import { stripGeneratedMarkdownEmphasis } from "./articleText";
import { ContextLabExam } from "./ContextLabExam";
import { examStorageKey, restoreExamDraft } from "./ieltsExamState";

const PAGE_SIZE = 10;

type ExamMaterial = ContextLabTask & Required<Pick<ContextLabTask, "article" | "questions">>;

function isExamMaterial(task: ContextLabTask): task is ExamMaterial {
  return task.status === "succeeded" && task.mode !== "micro" &&
    !!task.article?.trim() && !!task.questions?.length;
}

function articleHeading(task: ExamMaterial) {
  const firstLine = stripGeneratedMarkdownEmphasis(task.article.trim().split("\n", 1)[0])
    .replace(/^#+\s*/, "").trim();
  if (firstLine && firstLine.length <= 110) return firstLine;
  if (task.words.length) return task.words.slice(0, 5).join(" · ");
  return firstLine ? firstLine.slice(0, 105) + "…" : `阅读文章 ${task.taskId}`;
}

function examProgress(userId: number, task: ExamMaterial) {
  try {
    const saved = localStorage.getItem(examStorageKey(userId, task.taskId));
    if (!saved) return null;
    const draft = restoreExamDraft(saved, task);
    if (draft.startedAt === null || draft.deadline === null) return null;
    if (draft.result) {
      return { action: "查看结果", detail: `答对 ${draft.result.correctCount} / ${task.questions.length} 题`, active: false };
    }
    if (draft.endedAt !== null || draft.deadline <= Date.now()) {
      return { action: "返回考场", detail: "作答已结束，待交卷", active: true };
    }
    return {
      action: "继续作答",
      detail: `已答 ${Object.keys(draft.answers).length} / ${task.questions.length} 题`,
      active: true,
    };
  } catch {
    // Private browsing can block access to saved answers. The exam still works in memory.
    return null;
  }
}

export function PracticeTimerLink({ task }: { task: ContextLabTask }) {
  const { user } = useAuth();
  if (!isExamMaterial(task)) return null;
  const progress = user?.id ? examProgress(user.id, task) : null;
  const label = progress?.action === "继续作答" ? "继续计时作答"
    : progress?.action === "查看结果" ? "计时结果" : progress?.action ?? "用这篇计时";
  return <Link className="ew-practice-timer" onClick={event => event.stopPropagation()}
    to={getPathForNav("readingExam") + "&taskId=" + task.taskId}>{label}</Link>;
}

function ExamSession({ taskId, onExit }: { taskId: number; onExit: () => void }) {
  const [task, setTask] = useState<ContextLabTask>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void request(contextLabDetail({ taskId })).then((detail) => {
      if (!current) return;
      if (detail.taskId === taskId && isExamMaterial(detail)) setTask(detail);
      else setError("这篇文章暂时无法用于考试，请重新选文。");
    }).catch(() => {
      if (current) setError("未能读取考试文章，请重试或重新选文。");
    });
    return () => { current = false; };
  }, [taskId, retry]);

  if (task) return <ContextLabExam desktop task={task} onExit={onExit} />;
  return <div className="reading-exam-library reading-exam-message">
    {error ? <>
      <p role="alert">{error}</p>
      <Button onClick={() => { setError(""); setRetry(retry + 1); }}>重试</Button>
    </> : <p role="status">正在读取考试文章…</p>}
    <Button onClick={onExit}>返回选文</Button>
  </div>;
}

export function ReadingExamLibrary() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const taskId = Number(params.get("taskId"));
  const inExam = Number.isSafeInteger(taskId) && taskId > 0;
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const userId = user?.id;
  const query = JSON.stringify([userId, page, keyword, retry]);
  const [result, setResult] = useState<{ query: string; data: ContextLabHistoryResponse | null }>();
  const history = result?.query === query ? result.data : undefined;

  useEffect(() => {
    if (!userId || inExam) return;
    let current = true;
    void request(contextLabHistory({
      page, pageSize: PAGE_SIZE, status: "succeeded", ...(keyword ? { keyword } : {}),
    })).then((data) => {
      if (current) setResult({ query, data });
    }).catch(() => {
      if (current) setResult({ query, data: null });
    });
    return () => { current = false; };
  }, [page, keyword, userId, inExam, query]);

  const materials = useMemo(() => {
    if (!userId || inExam) return [];
    return (history?.list ?? []).filter(isExamMaterial)
      .map(task => ({ task, progress: examProgress(userId, task) }))
      .sort((a, b) => Number(!!b.progress?.active) - Number(!!a.progress?.active));
  }, [history, userId, inExam]);

  if (!userId) return null;
  function selectTask(id?: number) {
    const next = new URLSearchParams(params);
    if (id) next.set("taskId", String(id));
    else next.delete("taskId");
    setParams(next, { replace: true });
  }
  if (inExam) return <ExamSession key={taskId} taskId={taskId} onExit={() => selectTask()} />;

  const pages = Math.ceil((history?.total ?? 0) / PAGE_SIZE);
  const showPaging = page > 1 || pages > 1;
  const empty = history && !materials.length && !keyword && !showPaging;

  return <section aria-labelledby="exam-library-title" className="reading-exam-library">
    <header>
      <h2 id="exam-library-title">选择考试文章</h2>
      {!empty && <form role="search" onSubmit={event => {
        event.preventDefault();
        setPage(1);
        setKeyword(search.trim());
      }}>
        <Input allowClear value={search} aria-label="搜索考试文章" placeholder="搜索正文或单词"
          onChange={event => {
            setSearch(event.target.value);
            if (!event.target.value.trim()) { setPage(1); setKeyword(""); }
          }} />
        <Button htmlType="submit" aria-label="搜索" icon={<SearchOutlined />} />
      </form>}
    </header>
    {history === null ? <div className="reading-exam-message">
      <p role="alert">未能读取文章列表。</p>
      <Button onClick={() => setRetry(retry + 1)}>重新加载</Button>
    </div> : !history ? <div className="reading-exam-message" role="status">正在读取文章…</div>
      : !materials.length && <div className="reading-exam-message">
        <FileTextOutlined aria-hidden />
        <h3>{showPaging ? "本页没有可用的考试文章" : keyword ? "没有匹配的文章" : "还没有可用的考试文章"}</h3>
        {empty && <p>先选词或粘贴文章出题，生成练习后就能在这里计时作答。</p>}
        {keyword && <Button onClick={() => { setKeyword(""); setSearch(""); setPage(1); }}>清空搜索</Button>}
      </div>}
    {materials.map(({ task, progress }) => (
      <article key={task.taskId} className={progress?.active ? "is-active" : undefined}>
        {progress?.active ? <ClockCircleOutlined aria-hidden /> : <FileTextOutlined aria-hidden />}
        <div>
          <h3>{articleHeading(task)}</h3>
          <p>
            <span>{task.article.trim().split(/\s+/).length} 词</span>
            <span>{task.questions.length} 题</span>
            {progress && <strong>{progress.detail}</strong>}
          </p>
        </div>
        <Button type={progress?.active ? "primary" : "default"} onClick={() => selectTask(task.taskId)}>
          {progress?.action ?? "设置时长"}
        </Button>
      </article>
    ))}
    <footer>
      <Link to={getPathForNav("readingPersonal")}>去生成文章</Link>
      {history && showPaging && <nav aria-label="考试文章分页">
        <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</Button>
        <span>第 {page} 页</span>
        <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页</Button>
      </nav>}
    </footer>
  </section>;
}
