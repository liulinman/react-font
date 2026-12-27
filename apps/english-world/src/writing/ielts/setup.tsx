import { useEffect, useRef, useState } from "react";
import {
  LoadingOutlined,
  SyncOutlined,
  ArrowRightOutlined,
  CheckCircleFilled,
  UploadOutlined,
  ClockCircleOutlined,
  CloseOutlined,
} from "@ant-design/icons";
import { modes, taskIds, validateQuestion } from "./model";
import { Topic, TaskPicker, Tabs, IconBtn } from "./ui";
import type { Task, Question, Attempt } from "./types";
import { useApi, message, type Start } from "./api";
export const disclosure =
  "仅向 AI 发送本次题干、图表数据或文字说明和对应作文，不发送上传的图片。试用反馈，分数校准中。";

export function Consent({
  value,
  onChange,
  disabled = false,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="consent">
      <input
        type="checkbox"
        disabled={disabled}
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        交卷后申请 AI 估分<small>{disclosure}</small>
      </span>
    </label>
  );
}
function Custom({
  task,
  q,
  change,
  expand,
  setLoading,
}: {
  task: Task;
  q: Question;
  change: (patch: Partial<Question>) => void;
  expand: (q: Question) => void;
  setLoading: (value: boolean) => void;
}) {
  const [error, setError] = useState(""),
    ref = useRef<HTMLInputElement>(null),
    seq = useRef(0);
  useEffect(
    () => () => {
      seq.current++;
      setLoading(false);
    },
    [setLoading],
  );
  const add = (file?: File) => {
    if (!file) return;
    const id = ++seq.current;
    setLoading(false);
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > Math.floor(1.2 * 1024 * 1024)
    )
      return setError("请选择不超过 1.2 MB 的 PNG、JPG 或 WebP 图片，也可粘贴表格。");
    setLoading(true);
    const fail = () => {
      if (id === seq.current) {
        setError("无法读取题图，请重新选择。");
        setLoading(false);
      }
    };
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (id !== seq.current) return;
        if (
          img.naturalWidth < 2 ||
          img.naturalHeight < 2 ||
          img.naturalWidth * img.naturalHeight > 16000000
        )
          return fail();
        change({ img: String(reader.result) });
        setLoading(false);
        setError("");
      };
      img.onerror = fail;
      img.src = String(reader.result);
    };
    reader.onerror = fail;
    reader.readAsDataURL(file);
  };
  return (
    <div
      className="custom"
      onPaste={(e) => {
        const f = e.clipboardData?.files?.[0];
        if (f && task === 1) {
          e.preventDefault();
          add(f);
        }
      }}
    >
      <label>
        我的题目 · 英文题干
        <textarea
          autoComplete="off"
          spellCheck={false}
          lang="en"
          name="prompt"
          rows={task === 1 ? 4 : 8}
          onChange={(e) => change({ prompt: e.target.value })}
          value={q.prompt}
          placeholder={task === 1 ? "The graph below shows…" : "Some people believe that…"}
        />
      </label>
      {task === 1 && (
        <>
          <div className="row">
            <strong>题图或数据表</strong>
            <input
              ref={ref}
              hidden
              type="file"
              aria-label="选择题图"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                add(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button className="btn quiet" onClick={() => ref.current?.click()}>
              <UploadOutlined />
              {q.img ? "替换题图" : "上传题图"}
            </button>
          </div>
          {q.img && (
            <div className="figureblock">
              <img className="attachment" alt="小作文题图预览" src={q.img} />
              <IconBtn
                label="移除题图"
                onClick={() => {
                  seq.current++;
                  setLoading(false);
                  change({ img: undefined });
                }}
              >
                <CloseOutlined />
              </IconBtn>
            </div>
          )}
          <small>
            可粘贴或上传题图（PNG、JPG、WebP，最大 1.2
            MB）。仅凭图片可以练习，需补充图表数据或图意说明才能批改小作文。
          </small>
          <textarea
            name="table"
            aria-label="题图或数据表"
            value={q.table ?? ""}
            onChange={(e) => change({ table: e.target.value })}
            placeholder="在此粘贴表格数据，或用英文描述图中信息…"
            rows={3}
          />
          <button className="btn quiet" onClick={() => expand(q)} disabled={!q.img && !q.table?.trim()}>
            预览题目与材料
          </button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
function empty(): Question {
  return { source: "own", title: "", prompt: "" };
}
export function Setup({
  start,
  expand,
  busy,
}: {
  start: (s: Start) => void;
  expand: (q: Question) => void;
  busy: boolean;
}) {
  const api = useApi();
  const [mode, setMode] = useState<Attempt["mode"]>(1);
  const [task, setTask] = useState<Task>(1);
  const [ai, setAi] = useState(false);
  const [sources, setSources] = useState<Record<Task, string>>({ 1: "auto", 2: "auto" });
  const [custom, setCustom] = useState({ 1: empty(), 2: empty() });
  const [topics, setTopics] = useState({ 1: "", 2: "" });
  const [generated, setGenerated] = useState<Attempt["qs"]>({});
  const [error, setError] = useState("");
  const [genError, setGenError] = useState("");
  const [loading, setLoading] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  function pick(t: Task, m = mode) {
    active.current?.abort();
    setLoading(false);
    setError("");
    setGenError("");
    setTask(t);
    setMode(m);
  }
  const TaskIcon = modes[task].Icon;
  const auto = sources[task] === "auto",
    preview = generated[task];
  async function generate() {
    if (loading) return;
    setLoading(true);
    setGenError("");
    setError("");
    const request = (active.current = new AbortController());
    try {
      const result = await api.generate(task, topics[task], request.signal);
      if (!request.signal.aborted) setGenerated((prev) => ({ ...prev, [task]: result }));
    } catch (e) {
      if (!request.signal.aborted) setGenError(message(e));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }
  function begin() {
    const qs: Attempt["qs"] = {};
    for (const i of taskIds(mode)) {
      const q = sources[i] === "auto" ? generated[i] : custom[i];
      const err = validateQuestion(i, q);
      if (err || !q) {
        pick(i);
        setError(err);
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLTextAreaElement>(
              ".ew-ielts-writing .custom textarea[name=" +
                (!q?.prompt.trim() || q.prompt.length > 2000 ? "prompt" : "table") +
                "]",
            )
            ?.focus(),
        );
        return;
      }
      qs[i] = q.source === "own" ? { ...q, table: q.table?.trim() ? q.table : undefined } : q;
    }
    start({ mode, qs, ai });
  }
  return (
    <>
      <header className="row heading">
        <div className="inline">
          <h1>雅思写作</h1>
          <span className="level">学术类</span>
        </div>
        <small>限时练习 · 计时开始后无法暂停</small>
      </header>
      <section className="panel setup">
        <div className="options">
          <h2>选择练习</h2>
          <div className="choices" role="group" aria-label="练习类型">
            {([1, 2, 3] as const).map((i) => {
              const { Icon, type, label, time, min } = modes[i];
              return (
                <button
                  key={i}
                  className="choice"
                  aria-pressed={i === mode}
                  onClick={() => pick(i === 3 ? 1 : i, i)}
                >
                  <Icon />
                  <span>
                    <b>{label}</b> <em>{type}</em>
                    <small>
                      {time} 分钟 <span>·</span> {min ? "至少 " + min + " 词" : "两篇共用"}
                    </small>
                  </span>
                  {mode === i ? <CheckCircleFilled /> : <i />}
                </button>
              );
            })}
          </div>
          <h2>题目来源{mode === 3 ? " · Task " + task : ""}</h2>
          <Tabs
            value={sources[task]}
            label="题目来源"
            onChange={(v) => {
              pick(task);
              setSources({ ...sources, [task]: v });
            }}
            items={[
              ["auto", "网站出题"],
              ["own", "自带题目"],
            ]}
          />
        </div>
        <div className={"preview" + (!auto ? " own" : "")}>
          <header className="row">
            {mode === 3 ? (
              <TaskPicker value={task} onChange={(t) => pick(t)} />
            ) : (
              <h2>{auto ? "题目预览" : "粘贴题目"}</h2>
            )}
            {auto && (
              <button className="btn quiet" disabled={busy || loading} onClick={generate}>
                {loading ? <LoadingOutlined /> : <SyncOutlined />}
                {loading ? "出题中…" : genError ? "重试" : preview ? "换一题" : "生成题目"}
              </button>
            )}
          </header>
          {auto && (
            <label className="topic-field">
              主题（选填）
              <input
                maxLength={100}
                name="topic"
                placeholder={task === 1 ? "例如，城市交通" : "例如，科技与教育"}
                value={topics[task]}
                disabled={loading}
                onChange={(e) => setTopics({ ...topics, [task]: e.target.value })}
              />
            </label>
          )}
          {genError && (
            <p role="alert" className="error">
              {genError}
              {preview ? " 已保留原题。" : " 可重试或改用自带题目。"}
            </p>
          )}
          {auto ? (
            <div
              aria-busy={loading}
              className={"preview-body" + (loading ? " busy" : "") + (task === 2 ? " essay-topic" : "")}
            >
              {preview ? (
                <Topic q={preview} expand={expand} />
              ) : (
                <div className="topic-empty" role="status">
                  {loading ? <LoadingOutlined /> : <TaskIcon />}
                  <h3>{loading ? "正在准备原创练习…" : task === 1 ? "图表小作文" : "议论文"}</h3>
                  <p>
                    {modes[task].time} 分钟 · 至少 {modes[task].min} 词
                  </p>
                  <p>点击「生成题目」后，AI 会按所选任务和主题出题。</p>
                </div>
              )}
            </div>
          ) : (
            <Custom
              key={task}
              q={custom[task]}
              task={task}
              expand={expand}
              setLoading={setReceiving}
              change={(patch) => {
                setError("");
                setCustom((prev) => ({ ...prev, [task]: { ...prev[task], ...patch } }));
              }}
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="setup-action row">
          <Consent value={ai} onChange={setAi} disabled={busy} />
          <div className="inline">
            <span className="muted timer-info">
              <ClockCircleOutlined /> 开始后计时
            </span>
            <button className="btn primary" disabled={busy || loading || receiving} onClick={begin}>
              {busy ? "正在开始…" : "开始写作"} <ArrowRightOutlined />
            </button>
          </div>
        </footer>
      </section>
    </>
  );
}
