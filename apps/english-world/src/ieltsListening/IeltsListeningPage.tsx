import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseOutlined,
  CustomerServiceOutlined,
  DeleteOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  FilterOutlined,
  HistoryOutlined,
  MessageOutlined,
  PlayCircleFilled,
  PlusOutlined,
  ReadOutlined,
  SearchOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import { fullPaperProgress } from "@font/ui";
import { listeningFetch, requestUid } from "@/aiListening/api";
import { TaskCountdown } from "./TaskCountdown";
import { useListeningTasks } from "./ListeningTasks";
import { IeltsAttempt } from "./IeltsAttempt";
import type { Attempt, History, Material } from "./types";
import "./IeltsListeningPage.css";
const root = "/ielts-listening";
const kinds = [
  ["mixed", "混合题型"],
  ["completion", "表单 / 笔记 / 表格 / 流程填空"],
  ["map", "地图 / 平面图标注"],
  ["sentence", "句子填空"],
  ["short", "简答"],
  ["single", "单选"],
  ["multiple", "多选"],
  ["matching", "配对"],
];
const ranges = [
  { value: "1", title: "Part 1", topic: "生活对话", Icon: MessageOutlined },
  { value: "2", title: "Part 2", topic: "场所介绍", Icon: EnvironmentOutlined },
  { value: "3", title: "Part 3", topic: "学习讨论", Icon: TeamOutlined },
  { value: "4", title: "Part 4", topic: "学术独白", Icon: ReadOutlined },
  { value: "full", title: "四部分", topic: "完整模拟", Icon: FileTextOutlined },
];
const emptyFilter = { part: "", kind: "", keyword: "", status: "", source: "", completion: "" };

type LibraryFilter = typeof emptyFilter;

function LibraryFilters({
  materials,
  filter,
  onChange,
}: {
  materials: Material[];
  filter: LibraryFilter;
  onChange: (next: LibraryFilter) => void;
}) {
  const extraCount = [filter.source, filter.completion, filter.status].filter(Boolean).length;
  function select(
    key: Exclude<keyof LibraryFilter, "keyword">,
    label: string,
    all: string,
    options: string[][],
  ) {
    return (
      <label>
        <span className={key === "part" || key === "kind" ? "ielts-sr-only" : undefined}>
          {label}
        </span>
        <select
          value={filter[key]}
          onChange={(e) => onChange({ ...filter, [key]: e.target.value })}
        >
          <option value="">{all}</option>
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="ielts-library-tools">
      <div className="ielts-library-primary">
        <label className="ielts-search">
          <span className="ielts-sr-only">搜索材料或主题</span>
          <SearchOutlined aria-hidden />
          <input
            type="search"
            placeholder="搜索材料或主题"
            value={filter.keyword}
            onChange={(e) => onChange({ ...filter, keyword: e.target.value })}
          />
        </label>
        {select(
          "part",
          "筛选部分",
          "所有部分",
          ranges.slice(0, 4).map(({ value, title }) => [value, title]),
        )}
        {select(
          "kind",
          "筛选题型",
          "所有题型",
          kinds.filter(([id]) => id !== "mixed"),
        )}
      </div>
      <details className="ielts-extra-filters">
        <summary>
          <FilterOutlined aria-hidden />
          更多筛选{extraCount > 0 ? `（${extraCount}）` : ""}
        </summary>
        <div className="ielts-form-grid">
          {select(
            "source",
            "来源",
            "所有来源",
            [...new Set(materials.map((m) => m.source))].map((source) => [source, source]),
          )}
          {select("completion", "完成状态", "全部完成状态", [
            ["completed", "已完成"],
            ["uncompleted", "未完成"],
          ])}
          {select("status", "材料状态", "全部状态", [
            ["ready", "可作答"],
            ["incomplete", "准备中 / 生成失败"],
          ])}
        </div>
      </details>
    </div>
  );
}

function materialSummary(material: Material) {
  if (material.status !== "ready") {
    return (
      fullPaperProgress(material)?.summary ??
      `已准备 ${material.completedParts}/${material.requestedParts.length} 部分`
    );
  }
  const count = material.sections.reduce(
    (n, s) => n + s.groups.reduce((v, g) => v + g.questions.length, 0),
    0,
  );
  const seconds = Math.round(material.sections.reduce((n, s) => n + (s.audioSeconds || 0), 0));
  const duration =
    seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
  return (
    <>
      {count} 题
      {seconds > 0 && (
        <span>
          <ClockCircleOutlined aria-hidden /> {duration}
        </span>
      )}
    </>
  );
}

function RecentAttempt({
  record,
  busy,
  onOpen,
}: {
  record: History;
  busy: boolean;
  onOpen: () => void;
}) {
  const submitted = record.status === "submitted";
  return (
    <section className="ielts-recent" aria-label="最近练习">
      <CustomerServiceOutlined className="ielts-headphones" aria-hidden />
      <div>
        <p>
          {submitted ? "上次练习" : "未交卷"} ·{" "}
          {record.mode === "simulation" ? "考试模拟" : "专项训练"}
          {record.interrupted && " · 已中断"}
          {submitted &&
            record.total != null &&
            record.score != null &&
            ` · 答对 ${record.score}/${record.total} 题`}
        </p>
        <h2>{record.title}</h2>
      </div>
      <svg viewBox="0 0 240 76" aria-hidden="true">
        {[
          5, 10, 17, 9, 19, 25, 14, 8, 16, 32, 51, 39, 28, 11, 22, 34, 53, 67, 39, 18, 11, 21, 30,
          16, 9, 17, 40, 52, 28, 14, 9, 20, 29, 16, 6, 13, 20, 10, 5,
        ].map((height, index) => (
          <rect
            key={index}
            x={index * 6 + 4}
            y={(76 - height) / 2}
            width="3.5"
            height={height}
            rx="2"
          />
        ))}
      </svg>
      <button disabled={busy} onClick={onOpen}>
        {submitted ? <HistoryOutlined aria-hidden /> : <PlayCircleFilled aria-hidden />}
        {submitted ? "查看结果" : "继续作答"}
      </button>
    </section>
  );
}

export default function IeltsListeningPage() {
  const [params, setParams] = useSearchParams();
  const attemptId = params.get("attempt");
  const targetId = params.get("material");
  const { materials, tasks, load, resume, dismiss } = useListeningTasks()!;
  const [history, setHistory] = useState<History[]>([]);
  const [view, setView] = useState<"materials" | "history" | "create">("materials");
  const [loading, setLoading] = useState(true);
  const creating = view === "create";
  const showingHistory = view === "history";
  const recent = history.find((record) => record.status !== "submitted") ?? history[0];
  const createToggle = useRef<HTMLButtonElement>(null);
  const [created, setCreated] = useState<Attempt>();
  const target = useRef<HTMLLIElement>(null);
  const targetAvailable = materials.some((m) => m.id === targetId);
  const generating = tasks.some(
    (task) => (task.phase === "running" || task.phase === "waiting") && task.canPause !== false,
  );
  const [topic, setTopic] = useState(""),
    [kind, setKind] = useState("mixed"),
    [parts, setParts] = useState("1"),
    [mode, setMode] = useState<"training" | "simulation">("training");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const createRequest = useRef<string | null>(null);
  const attemptRequest = useRef<{ key: string; id: string } | null>(null);
  const [filter, setFilter] = useState(emptyFilter);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const [, h] = await Promise.all([
        load(),
        listeningFetch<History[]>(root + "/attempts", undefined, signal),
      ]);
      if (!signal?.aborted) setHistory(h);
    },
    [load],
  );
  const run = useCallback(
    async (label: string, fn: () => Promise<unknown>) => {
      setBusy(label);
      setError("");
      try {
        await fn();
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "操作失败，请重试");
        await refresh().catch(() => {});
      } finally {
        setBusy("");
      }
    },
    [refresh],
  );

  useEffect(() => {
    if (attemptId) {
      return () => setCreated((a) => (a?.id === attemptId ? undefined : a));
    }
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (!controller.signal.aborted) return refresh(controller.signal);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      setError("");
    };
  }, [attemptId, refresh]);
  // Task links locate the row without creating an attempt or starting audio.
  const [openedFrom, setOpenedFrom] = useState<string>();
  const { key, pathname } = useLocation();
  const desktop = !pathname.startsWith("/mobile");
  if (targetId && openedFrom !== key) {
    setOpenedFrom(key);
    setFilter(emptyFilter);
    setView("materials");
    setMode(params.get("mode") === "simulation" ? "simulation" : "training");
  }
  useEffect(() => {
    if (!targetId || !targetAvailable) return;
    const frame = window.requestAnimationFrame(() => {
      target.current?.scrollIntoView?.({ block: "center" });
      target.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [targetId, targetAvailable, key]);

  const remove = (type: "materials" | "attempts", id: string, title: string) => {
    const message =
      type === "materials"
        ? `删除材料「${title}」？已有作答记录会保留，材料本身无法恢复。`
        : `删除这条「${title}」作答记录？删除后无法恢复。`;
    if (!window.confirm(message)) return;
    void run("删除中", async () => {
      await listeningFetch(`${root}/${type}/${id}/delete`, {});
      if (type === "materials") dismiss(id);
      await refresh();
    });
  };
  const create = () =>
    run("创建材料", async () => {
      createRequest.current ||= requestUid();
      const m = await listeningFetch<Material>(root + "/materials", {
        requestId: createRequest.current,
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        kind,
        parts: parts === "full" ? "full" : "single",
        part: Number(parts) || 1,
      });
      createRequest.current = null;
      setFilter(emptyFilter);
      setView("materials");
      createToggle.current?.focus();
      void resume(m, mode);
    });
  const openMaterial = (m: Material, selectedMode = mode) =>
    run("创建作答记录", async () => {
      const key = m.id + ":" + selectedMode;
      if (attemptRequest.current?.key !== key) attemptRequest.current = { key, id: requestUid() };
      const a = await listeningFetch<Attempt>(root + "/attempts", {
        requestId: attemptRequest.current.id,
        materialId: m.id,
        mode: selectedMode,
      });
      attemptRequest.current = null;
      if (a.status === "ready" && a.material?.sections?.length) setCreated(a);
      setParams({ attempt: a.id });
    });

  if (attemptId)
    return (
      <IeltsAttempt
        key={attemptId}
        id={attemptId}
        initialAttempt={created?.id === attemptId ? created : undefined}
        opening={!!busy}
        openError={error}
        clearOpenError={() => setError("")}
        onReturn={() => {
          setError("");
          setParams({});
        }}
        onRepeat={openMaterial}
        onSimilar={({ material, mode }) => {
          const types = new Set(
            material.sections.flatMap((section) => section.groups.map((group) => group.kind)),
          );
          setView("create");
          setKind(material.kind ?? (types.size === 1 ? [...types][0] : "mixed"));
          setTopic(material.topic ?? "");
          setMode(mode);
          setParts(
            material.requestedParts.length > 1 ? "full" : String(material.requestedParts[0]),
          );
          createRequest.current = null;
          setParams({});
        }}
      />
    );

  // History is newest first, as in the recent-attempt banner.
  const unfinishedByMaterial = new Map<string, History>();
  for (const record of history) {
    if (record.materialId && record.status !== "submitted" && !unfinishedByMaterial.has(record.materialId)) {
      unfinishedByMaterial.set(record.materialId, record);
    }
  }
  const filteredMaterials = materials.filter(
    (m) =>
      (!filter.keyword ||
        `${m.title} ${m.topic || ""}`.toLowerCase().includes(filter.keyword.toLowerCase())) &&
      (!filter.part || m.requestedParts.includes(Number(filter.part))) &&
      (!filter.kind || m.sections.some((s) => s.groups.some((g) => g.kind === filter.kind))) &&
      (!filter.source || m.source === filter.source) &&
      (!filter.completion || m.completed === (filter.completion === "completed")) &&
      (!filter.status || (filter.status === "ready" ? m.status === "ready" : m.status !== "ready")),
  );
  const modeField = (
    <label className="ielts-mode">
      <span>作答模式</span>
      <select
        aria-label="作答模式"
        value={mode}
        onChange={(e) => setMode(e.target.value as typeof mode)}
      >
        <option value="training">专项训练 · 可重听、慢速</option>
        <option value="simulation">考试模拟 · 音频一次播放</option>
      </select>
    </label>
  );
  return (
    <div className="ielts-listening is-preparation">
      <header className="ielts-library-header">
        <h1>雅思听力</h1>
        <button
          ref={createToggle}
          className={creating ? "" : "ielts-primary"}
          aria-expanded={creating}
          aria-controls="ielts-create"
          onClick={() => setView(creating ? "materials" : "create")}
        >
          {creating ? <CloseOutlined aria-hidden /> : <PlusOutlined aria-hidden />}
          {creating ? "收起设置" : "新建材料"}
        </button>
      </header>
      {error &&
        createPortal(
          <div className="ielts-feedback">
            <div className="ielts-error" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="关闭错误提示">
                关闭
              </button>
            </div>
          </div>,
          document.body,
        )}
      {busy && (
        <p role="status" className="ielts-progress">
          {busy}…
        </p>
      )}
      {recent && view === "materials" && (
        <RecentAttempt
          record={recent}
          busy={!!busy}
          onOpen={() => setParams({ attempt: recent.id })}
        />
      )}
      <section
        id="ielts-create"
        hidden={!creating}
        className="ielts-create"
        aria-labelledby="ielts-prepare-title"
      >
        {creating && (
          <>
            <h2 id="ielts-prepare-title">准备一份听力材料</h2>
            <fieldset className="ielts-part-picker">
              <legend className="ielts-sr-only">练习范围</legend>
              <div className="ielts-part-options">
                {ranges.map(({ value, title, topic, Icon }) => {
                  const description = `${topic} · ${value === "full" ? 40 : 10}题`;
                  return (
                    <button
                      type="button"
                      key={value}
                      aria-label={`${title} ${description}`}
                      aria-pressed={parts === value}
                      onClick={() => {
                        setParts(value);
                        createRequest.current = null;
                      }}
                    >
                      <Icon aria-hidden />
                      <strong>{title}</strong>
                      <small>{description}</small>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="ielts-setup-fields">
              <label>
                题型
                <select
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value);
                    createRequest.current = null;
                  }}
                >
                  {kinds.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {modeField}
              <label>
                主题（选填）
                <input
                  value={topic}
                  maxLength={80}
                  placeholder="例如校园参观，留空由 AI 选择"
                  onChange={(event) => {
                    setTopic(event.target.value);
                    createRequest.current = null;
                  }}
                />
              </label>
            </div>
            <div className="ielts-prepare-action">
              <p>
                生成题目和配音会消耗用量。
                {parts === "full"
                  ? "四个部分全部审核通过后才会开始配音。"
                  : desktop ? "可在右上角查看雅思听力生成进度。" : "进度可在右上角任务中心查看。"}
              </p>
              <div className="ielts-create-controls">
                {generating && <span>已有任务进行中，可先做其他练习</span>}
                <button className="ielts-primary" disabled={!!busy || generating} onClick={create}>
                  {generating ? "正在生成" : "生成原创材料"}
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      <div className="ielts-collection">
        <div className="ielts-collection-bar">
          <div role="group" aria-label="材料与记录" className="ielts-library-switch">
            <button aria-pressed={!showingHistory} onClick={() => setView("materials")}>
              听力材料 <span>{materials.length}</span>
            </button>
            <button aria-pressed={showingHistory} onClick={() => setView("history")}>
              作答记录 <span>{history.length}</span>
            </button>
          </div>
          {view === "materials" && modeField}
        </div>
        {showingHistory ? (
          <section className="ielts-history" aria-label="作答记录">
            {!history.length && <p className="ielts-empty">完成或中断的作答会保留在这里。</p>}
            <ul className="ielts-records">
              {history.map((h) => (
                <li key={h.id}>
                  <span className="ielts-cover" data-done={h.status === "submitted"}>
                    {h.status === "submitted" ? (
                      <CheckCircleFilled aria-hidden />
                    ) : (
                      <HistoryOutlined aria-hidden />
                    )}
                  </span>
                  <div className="ielts-record-body">
                    <strong>{h.title}</strong>
                    <p className="ielts-meta">
                      {h.mode === "simulation" ? "考试模拟" : "专项训练"}
                      {h.createdAt > 0 && (
                        <span>
                          {new Date(h.createdAt).toLocaleString("zh-CN", {
                            year: "numeric",
                            month: "2-digit",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                      {h.interrupted && <span>已中断</span>}
                    </p>
                  </div>
                  <span className="ielts-state" data-done={h.status === "submitted"}>
                    {h.status !== "submitted"
                      ? "未交卷"
                      : h.score != null && h.total != null
                        ? `答对 ${h.score}/${h.total} 题`
                        : "已交卷"}
                  </span>
                  <div className="ielts-record-actions">
                    <button disabled={!!busy} onClick={() => setParams({ attempt: h.id })}>
                      {h.status === "submitted" ? "查看结果" : "继续作答"}
                    </button>
                    <button
                      className="ielts-delete"
                      aria-label="删除"
                      title="删除作答记录"
                      disabled={!!busy}
                      onClick={() => remove("attempts", h.id, h.title)}
                    >
                      <DeleteOutlined aria-hidden />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="ielts-library" aria-labelledby="ielts-library-title">
            <h2 className="ielts-sr-only" id="ielts-library-title">
              我的材料与公共题库
            </h2>
            {materials.length > 0 && (
              <LibraryFilters materials={materials} filter={filter} onChange={setFilter} />
            )}
            {!materials.length && !busy && (
              <div className="ielts-empty">
                {loading ? (
                  "正在读取材料…"
                ) : error ? (
                  <button onClick={() => void run("读取材料", refresh)}>重新读取材料</button>
                ) : (
                  <>
                    <CustomerServiceOutlined aria-hidden />
                    <p>暂无材料，生成一份原创材料开始练习。</p>
                    {!creating && (
                      <button
                        onClick={() => {
                          setView("create");
                          createToggle.current?.focus();
                        }}
                      >
                        选择练习范围
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {!filteredMaterials.length && materials.length > 0 && (
              <div className="ielts-empty">
                <p>没有符合筛选条件的材料。</p>
                <button onClick={() => setFilter(emptyFilter)}>清空筛选</button>
              </div>
            )}
            <ul className="ielts-records">
              {filteredMaterials.map((m) => {
                const part = m.requestedParts.length === 1 ? String(m.requestedParts[0]) : "full";
                const range = ranges.find((r) => r.value === part) ?? ranges[4];
                const unfinished = unfinishedByMaterial.get(m.id);
                const task = tasks.find((t) => t.material.id === m.id);
                const working = task?.phase === "running" || task?.phase === "waiting";
                return (
                  <li
                    key={m.id}
                    ref={targetId === m.id ? target : undefined}
                    className={targetId === m.id ? "ielts-linked-material" : undefined}
                    tabIndex={targetId === m.id ? -1 : undefined}
                  >
                    <span className="ielts-cover" data-range={range.value}>
                      <range.Icon aria-hidden />
                    </span>
                    <div className="ielts-record-body">
                      <strong>{m.title}</strong>
                      <p className="ielts-meta">
                        <span>
                          {range.title} · {range.topic}
                        </span>
                        <span>{m.source}</span>
                        <span>{materialSummary(m)}</span>
                        {desktop && unfinished && !!unfinished.createdAt && (
                          <span>上次开始于 {new Date(unfinished.createdAt).toLocaleString("zh-CN", {
                            month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
                          })}</span>
                        )}
                      </p>
                      {m.generationExhausted ? (
                        <p className="ielts-error-text" id={`ielts-limit-${m.id}`}>
                          本材料的生成次数已达上限，请新建材料或联系管理员调整上限。
                        </p>
                      ) : (
                        m.error && <p className="ielts-error-text">{m.error}</p>
                      )}
                    </div>
                    {m.status === "ready" && (
                      <span className="ielts-state" data-done={m.completed}>
                        {unfinished && (desktop || !m.completed)
                          ? "未交卷"
                          : m.completed === true
                            ? "已完成"
                            : m.completed === false
                              ? "未完成"
                              : "可作答"}
                      </span>
                    )}
                    <div className="ielts-record-actions">
                      {m.status === "ready" && desktop && unfinished ? (
                        <>
                          <button disabled={!!busy} onClick={() => setParams({ attempt: unfinished.id })}>
                            <PlayCircleFilled aria-hidden />继续作答
                          </button>
                          <button disabled={!!busy} onClick={() => {
                            if (window.confirm("重新开始这份听力？上次的作答会保留，可在作答记录中继续。")) {
                              void openMaterial(m);
                            }
                          }}>重新练习</button>
                        </>
                      ) : m.status === "ready" ? (
                        <button
                          disabled={!!busy}
                          title={unfinished ? "保留原记录，另开一次练习" : undefined}
                          onClick={() => openMaterial(m)}
                        >
                          {unfinished ? (
                            <PlusOutlined aria-hidden />
                          ) : (
                            <PlayCircleFilled aria-hidden />
                          )}
                          {unfinished ? "另开练习" : "开始作答"}
                        </button>
                      ) : working && !(m.status === "preparing" && !m.canResume) ? (
                        <span role="status" className="ielts-task-status">
                          {task.label}
                          {task.until && <TaskCountdown key={task.until} until={task.until} />}
                        </span>
                      ) : m.status === "preparing" && !m.canResume ? (
                        <span role="status">正在准备，页面会自动更新</span>
                      ) : m.canPrepare ? (
                        <button
                          disabled={
                            !!busy || working || m.generationExhausted || m.canResume === false
                          }
                          aria-describedby={
                            m.generationExhausted ? `ielts-limit-${m.id}` : undefined
                          }
                          onClick={() => void resume(m, mode)}
                        >
                          {m.generationExhausted
                            ? "重试准备"
                            : m.status === "failed"
                              ? "重试准备（可能新增用量）"
                              : "继续准备"}
                        </button>
                      ) : null}
                      {m.owner && (
                        <button
                          className="ielts-delete"
                          aria-label="删除"
                          title="删除材料"
                          disabled={!!busy || working || m.status === "preparing"}
                          onClick={() => remove("materials", m.id, m.title)}
                        >
                          <DeleteOutlined aria-hidden />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
      <p className="ielts-library-note">
        {showingHistory
          ? "显示最近 50 次作答，同题重练会保留每次记录。"
          : "显示最近 50 份个人和公共材料。原创模拟的时长与难度可能与正式考试不同。"}
      </p>
    </div>
  );
}
