import { Link } from "react-router-dom";
import React, { useState, useRef, useEffect } from "react";
import {
  LeftOutlined,
  EditOutlined,
  ArrowLeftOutlined,
  LoadingOutlined,
  FileSearchOutlined,
} from "@ant-design/icons";
import { modes, taskIds, wordCount, quoteRanges } from "./model";
import { TaskPicker, Tabs, Topic, IconBtn } from "./ui";
import type { Attempt, Criterion, Task, Question } from "./types";

function Annotations({
  text,
  feedback,
  current,
  choose,
}: {
  text: string;
  feedback: Criterion[];
  current: number;
  choose: (n: number) => void;
}) {
  const mark = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (current == null || !mark.current) return;
    const pane = mark.current.closest(".pane-scroll");
    if (!pane) return;
    const dy = mark.current.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    if (dy < 24 || dy > pane.clientHeight - 100) pane.scrollTop += dy - 70;
  }, [current, text]);
  const ranges = quoteRanges(text, feedback, current);
  const endOf = (index: number) => (index < 0 ? 0 : ranges[index].index + ranges[index].quote.length);
  return (
    <article className="original" lang="en">
      {ranges.map(({ id, index, quote }, position) => {
        const before = text.slice(endOf(position - 1), index);
        return (
          <React.Fragment key={id}>
            {before}
            <button
              ref={id === current ? mark : null}
              type="button"
              aria-pressed={current === id}
              className="quote"
              onClick={() => {
                choose(id);
                if (window.matchMedia?.("(max-width:740px)").matches)
                  requestAnimationFrame(() =>
                    document
                      .querySelector(".ew-ielts-writing .comment")
                      ?.scrollIntoView?.({ block: "center" }),
                  );
              }}
            >
              {quote}
            </button>
          </React.Fragment>
        );
      })}
      {text.slice(endOf(ranges.length - 1))}
    </article>
  );
}
const reasons: Record<string, string> = {
  MATERIAL: "仅有图片，未提供可核对的数据或图意说明，无法批改小作文。",
  UNASSESSABLE: "题目或作文提供的信息不足，无法可靠估分。可以补充内容后重新练习。",
  EMPTY: "这篇没有作答，可以另开修订稿补写。",
  RETRY: "暂时无法取得完整反馈，原稿已保留，可以重试。",
};
export function Report({
  r,
  back,
  review,
  restart,
  expand,
  remove,
  busy,
}: {
  r: Attempt;
  back: () => void;
  review: () => void;
  restart: (r: Attempt, task: Task, criterion: number) => void;
  expand: (q: Question) => void;
  remove: (r: Attempt) => void;
  busy: boolean;
}) {
  const [task, setTask] = useState(r.task),
    [current, setCurrent] = useState(0),
    [view, setView] = useState("answer");
  const [wide, setWide] = useState("feedback");
  const text = r.answers[task] || "",
    q = r.qs[task]!,
    result = r.evaluation?.tasks[task],
    parts = result?.feedback || [],
    part = parts[current],
    reason =
      r.evaluation?.errors?.[task] ||
      (!text.trim() ? "EMPTY" : q.img && !q.table?.trim() ? "MATERIAL" : ""),
    labels = [task === 1 ? "任务完成度" : "任务回应度", "连贯与衔接", "词汇资源", "语法多样性与准确性"];
  const loading = r.status === "pending";
  const retry =
    r.status === "failed" || taskIds(r.mode).some((t) => r.evaluation?.errors?.[t] === "RETRY");
  const canReview =
    retry ||
    (!r.evaluation &&
      taskIds(r.mode).some((t) => r.answers[t].trim() && (!r.qs[t]?.img || r.qs[t]?.table?.trim())));
  function focus(i: number) {
    setCurrent(i);
    setView("answer");
  }
  return (
    <>
      <header className="row heading report-head">
        <div className="inline">
          <IconBtn label="返回雅思写作" onClick={back}>
            <ArrowLeftOutlined />
          </IconBtn>
          <h1>{result ? "写作批改" : loading ? "正在准备反馈" : "作文记录"}</h1>
          {r.mode === 3 && (
            <TaskPicker
              value={task}
              onChange={(t) => {
                setTask(t);
                setCurrent(0);
                setView("answer");
              }}
            />
          )}
        </div>
        <button className="btn primary" disabled={busy} onClick={() => restart(r, task, current)}>
          <EditOutlined />
          修改重写
        </button>
      </header>
      {r.timeout && (
        <p className="notice" role="status">
          时间到，已自动交卷。可以查看截止时保存的原稿。
        </p>
      )}
      <div className="mobile-only report-switch">
        <Tabs
          label="对照查看"
          value={wide}
          onChange={setWide}
          items={[
            ["answer", "我的作文"],
            ["feedback", result ? "批改反馈" : "提交状态"],
          ]}
        />
      </div>
      <section className="panel report">
        <div className={"report-paper " + (wide === "feedback" ? "hidden-small" : "")}>
          <header className="row">
            <Tabs
              label="查看内容"
              value={view}
              onChange={setView}
              items={[
                ["answer", r.rewrite ? "修订稿" : "原稿"],
                ["question", "题目"],
                ...(r.previous ? [["before", "上个版本"] as [string, string]] : []),
              ]}
            />
            <small>
              {modes[task].type} · {wordCount(text)} 词
            </small>
          </header>
          <div className="pane-scroll" key={view + task}>
            {view === "question" ? (
              <Topic q={q} expand={expand} />
            ) : view === "before" ? (
              <div className="original" lang="en">
                {r.previous?.[task] || "未作答"}
              </div>
            ) : text.trim() ? (
              <Annotations
                text={text}
                feedback={parts}
                current={current}
                choose={(n) => {
                  focus(n);
                  setWide("feedback");
                }}
              />
            ) : (
              <p className="empty">这篇没有作答，可通过「修改重写」补写。</p>
            )}
          </div>
        </div>
        <section className={"feedback " + (wide === "answer" ? "hidden-small" : "")}>
          {result && part ? (
            <>
              <div className={"score-head" + (result.score == null ? " text-only" : "")}>
                {result.score == null ? (
                  <div className="eyeline">AI 试用反馈，分数校准中</div>
                ) : (
                  <div>
                    <div className="eyeline">AI 练习估分</div>
                    <strong className="band">{result.score.toFixed(1)}</strong>
                    <span> / 9</span>
                  </div>
                )}
                <div className="priority">
                  <b>优先修改</b>
                  <p>{result.priority}</p>
                </div>
              </div>
              {r.mode === 3 && (
                <p className="muted">
                  {r.evaluation?.score != null
                    ? "整套 AI 练习估分 " + r.evaluation.score.toFixed(1) + "，两篇按 1∶2 加权。"
                    : !r.evaluation?.tasks[task === 1 ? 2 : 1]
                      ? "另一篇尚无有效反馈，未计算整套分数。"
                      : ""}
                </p>
              )}
              {wordCount(text) < modes[task].min && <small>未达建议词数，反馈仅供参考。</small>}
              <div className="criteria" role="group" aria-label="评分维度">
                {parts.map((x, i) => (
                  <button
                    key={i}
                    className={x.score == null ? "text-only" : ""}
                    aria-pressed={current === i}
                    onClick={() => focus(i)}
                  >
                    <span>{labels[i]}</span>
                    {x.score != null ? (
                      <>
                        <span className="track">
                          <i style={{ width: (x.score / 9) * 100 + "%" }} />
                        </span>
                        <b>{x.score.toFixed(1)}</b>
                      </>
                    ) : (
                      <span>查看依据</span>
                    )}
                  </button>
                ))}
              </div>
              <div className="comment" key={current} aria-live="polite">
                <h3>{labels[current]}</h3>
                {part.quote && text.includes(part.quote) ? (
                  <button
                    className="locate"
                    onClick={() => {
                      setView("answer");
                      setWide("answer");
                      requestAnimationFrame(() =>
                        document
                          .querySelector(".ew-ielts-writing .quote[aria-pressed=true]")
                          ?.scrollIntoView?.({ block: "center" }),
                      );
                    }}
                    title="在原稿中定位"
                    lang="en"
                  >
                    “{part.quote}”
                  </button>
                ) : (
                  <button
                    className="locate"
                    onClick={() => {
                      setView("question");
                      setWide("answer");
                    }}
                  >
                    原稿未覆盖 · 对照题目要求
                  </button>
                )}
                <p>{part.why}</p>
                <h4>建议改写</h4>
                <div lang="en" className="rewrite">
                  {part.rewrite}
                </div>
              </div>
              <small className="disclaimer">AI 反馈仅供练习参考，不代表官方成绩。</small>
            </>
          ) : (
            <div className="no-score" role="status">
              {loading ? <LoadingOutlined /> : <FileSearchOutlined />}
              <h2>
                {loading
                  ? "已交卷，待评分"
                  : reason || r.status === "failed"
                    ? "暂未取得估分"
                    : "原稿已保存"}
              </h2>
              <p>
                {loading
                  ? "可离开页面，稍后从练习记录查看。"
                  : reasons[reason] ||
                    (r.status === "failed"
                      ? reasons.RETRY
                      : "未申请 AI 估分。你可以随时回来查看原稿或申请批改。")}
              </p>
              {!loading && canReview && (
                <button className="btn" disabled={busy} onClick={review}>
                  {retry ? "重试批改" : r.mode === 3 ? "申请整套估分" : "申请估分"}
                </button>
              )}
            </div>
          )}
        </section>
      </section>
      <div className="row report-foot">
        <button className="btn quiet" onClick={back}>
          <LeftOutlined />
          返回练习
        </button>
        {r.parentId && (
          <Link className="btn quiet" to={{ search: "?attempt=" + encodeURIComponent(r.parentId) }}>
            查看上版报告
          </Link>
        )}
        {!loading && (
          <button className="btn quiet" disabled={busy} onClick={() => remove(r)}>
            删除记录
          </button>
        )}
      </div>
    </>
  );
}
