import { useState, useRef, useEffect } from "react";
import {
  ReadOutlined,
  LeftOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
} from "@ant-design/icons";
import { modes, taskIds, wordCount, timeText } from "./model";
import { TaskPicker, Modal, Topic, IconBtn } from "./ui";
import { Consent } from "./setup";
import { useDraft } from "./useDraft";
import { useWritingFocus } from "../WritingFocus";
import { useApi, type Draft } from "./api";
import type { Attempt, Question, Evaluation } from "./types";
export function Exam({
  run,
  leave,
  expand,
  complete,
  reload,
  criterion,
}: {
  run: Attempt;
  leave: () => void;
  expand: (q: Question) => void;
  complete: (record: Attempt, local: Draft) => void;
  reload: () => void;
  criterion: number;
}) {
  useWritingFocus(true);
  const { confirmedAi, phase, locked, draft, patch, send, flush, remaining, blocker, allowedRef } =
    useDraft(run, complete);
  const { task, answers } = draft;
  const { mode, qs, rewrite } = run;
  const q = qs[task]!;
  const api = useApi();
  const [dialog, setDialog] = useState(false),
    [showQ, setShowQ] = useState(false);
  const [original, setOriginal] = useState(false);
  const [advice, setAdvice] = useState(criterion);
  const [previous, setPrevious] = useState<Evaluation>();
  const box = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!run.parentId) return;
    const controller = new AbortController();
    api
      .read(run.parentId, controller.signal)
      .then((record) => {
        if (!controller.signal.aborted) setPrevious(record.evaluation);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [run.parentId, api]);
  useEffect(() => {
    const visual = window.visualViewport;
    const resize = () => {
      if (viewport.current && visual && visual.scale === 1) {
        viewport.current.style.height = visual.height + "px";
        viewport.current.style.top = visual.offsetTop + "px";
      }
    };
    resize();
    visual?.addEventListener("resize", resize);
    visual?.addEventListener("scroll", resize);
    return () => {
      visual?.removeEventListener("resize", resize);
      visual?.removeEventListener("scroll", resize);
    };
  }, []);
  const selected = previous?.tasks[task]?.feedback[advice];
  function findSentence() {
    const el = box.current;
    if (!el || !selected?.quote) return;
    const begin = answers[task].indexOf(selected.quote);
    if (begin < 0) return;
    setShowQ(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(begin, begin + selected.quote.length);
      const mirror = document.createElement("div"),
        style = getComputedStyle(el);
      Object.assign(mirror.style, {
        position: "absolute",
        visibility: "hidden",
        font: style.font,
        lineHeight: style.lineHeight,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        width: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + "px",
      });
      mirror.textContent = el.value.slice(0, begin);
      document.body.append(mirror);
      el.scrollTop = Math.max(0, mirror.offsetHeight - el.clientHeight * 0.33);
      mirror.remove();
    });
  }
  const setText = (v: string) => patch({ answers: { ...answers, [task]: v } });
  async function exit() {
    if (locked) return;
    if (await flush()) {
      allowedRef.current = true;
      leave();
    }
  }
  const authorizationPending = confirmedAi !== draft.ai;
  const authorizationStatus = (
    <div
      role={authorizationPending ? "alert" : "status"}
      className={authorizationPending ? "pending-grant" : "muted grant"}
    >
      {authorizationPending ? (
        <>
          <span>
            AI 授权变更待确认。服务器上次确认{confirmedAi ? "开启" : "关闭"}。
            {!rewrite &&
              (confirmedAi
                ? "若断网或到时前未能同步，作文仍可能发给 AI。"
                : "若到时前未能同步，将只保存作文。")}
          </span>
          {phase === "failed" && (
            <button className="btn" onClick={flush}>
              重试授权变更
            </button>
          )}
        </>
      ) : (
        <>AI 估分 · 服务器已确认{confirmedAi ? "开启" : "关闭"}</>
      )}
    </div>
  );
  const left = remaining <= 300;
  const count = wordCount(answers[task]),
    min = modes[task].min;
  return (
    <section ref={viewport} tabIndex={-1} className="exam">
      <header className="exam-header">
        <button className="btn quiet" onClick={exit} disabled={locked}>
          <ArrowLeftOutlined />
          <span>退出{rewrite ? "修改" : "练习"}</span>
        </button>
        <h1>
          {rewrite ? "修改重写" : "雅思写作"} <span>· {modes[mode].label}</span>
        </h1>
        <span className="spacer" />
        {left && (
          <span className="deadline" role="status">
            {remaining ? "即将交卷" : "时间到"}
          </span>
        )}
        {!rewrite && (
          <span
            className={"clock" + (left ? " late" : "")}
            aria-label={"剩余时间 " + timeText(remaining)}
          >
            <ClockCircleOutlined />
            {timeText(remaining)}
          </span>
        )}
        <button className="btn primary" onClick={() => setDialog(true)} disabled={locked}>
          {rewrite ? "保存修订" : "交卷"}
        </button>
      </header>
      <div className="exam-grid">
        <section className={"source-pane" + (showQ ? " opened" : "")}>
          <header className="row">
            {mode === 3 ? (
              <TaskPicker
                value={task}
                onChange={(t) => {
                  patch({ task: t });
                  setOriginal(false);
                  setAdvice(0);
                }}
              />
            ) : (
              <h2>
                {modes[task].type} · {modes[task].label}
              </h2>
            )}
            {rewrite && (
              <button className="btn quiet" onClick={() => setOriginal(!original)}>
                {original ? "查看题目" : "对照原稿"}
              </button>
            )}
            <button className="btn quiet mobile-only" onClick={() => setShowQ(false)}>
              返回写作 <ArrowRightOutlined />
            </button>
          </header>
          <div className="pane-scroll" key={task}>
            {selected && (
              <section className="revision-note">
                <header className="row">
                  <h3>批改建议</h3>
                  <div className="inline">
                    <IconBtn label="上一条建议" onClick={() => setAdvice((advice + 3) % 4)}>
                      <LeftOutlined />
                    </IconBtn>
                    <small>{advice + 1} / 4</small>
                    <IconBtn label="下一条建议" onClick={() => setAdvice((advice + 1) % 4)}>
                      <ArrowRightOutlined />
                    </IconBtn>
                  </div>
                </header>
                <button
                  className="locate"
                  disabled={!selected.quote || !answers[task].includes(selected.quote)}
                  onClick={findSentence}
                  title="在修订稿中选择原句"
                  lang="en"
                >
                  {selected.quote ? "“" + selected.quote + "”" : "对照题目要求"}
                </button>
                <p>{selected.why}</p>
                <h4>建议改写</h4>
                <p className="rewrite" lang="en">
                  {selected.rewrite}
                </p>
                <button
                  className="btn quiet"
                  disabled={!selected.quote || !answers[task].includes(selected.quote)}
                  onClick={findSentence}
                >
                  {!selected.quote
                    ? "原稿缺少对应内容"
                    : answers[task].includes(selected.quote)
                      ? "在修订稿中选中原句"
                      : "原句已改动"}
                </button>
              </section>
            )}
            {original ? (
              <div className="question" lang="en">
                {run.previous?.[task] || "原稿为空"}
              </div>
            ) : (
              <>
                <Topic q={q} expand={expand} />
                <p className="instruction">Write at least {min} words.</p>
              </>
            )}
          </div>
        </section>
        <section className={"answer-pane" + (showQ ? " hidden-small" : "")}>
          <header className="row">
            <button className="btn quiet mobile-only" onClick={() => setShowQ(true)}>
              <ReadOutlined />
              {rewrite ? "对照" : "看题"}
            </button>
            {mode === 3 ? (
              <TaskPicker
                value={task}
                onChange={(t) => {
                  patch({ task: t });
                  setOriginal(false);
                  setAdvice(0);
                }}
              />
            ) : (
              <h2>我的{rewrite ? "修订稿" : "作文"}</h2>
            )}
            <small className="wide-only">{rewrite ? "不限时" : "离开后继续计时"}</small>
          </header>
          <textarea
            key={task}
            ref={box}
            className="essay"
            name="answer"
            maxLength={20000}
            readOnly={locked}
            aria-label={"Task " + task + " 作文正文"}
            lang="en"
            placeholder="Start writing here…"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onChange={(e) => setText(e.target.value)}
            value={answers[task]}
          />
          {answers[task].length >= 20000 && (
            <p role="alert" className="error">
              已达到 20000 个字符上限。
            </p>
          )}
          {!dialog && !locked && authorizationPending && authorizationStatus}
          <footer className="row editor-footer">
            <span role="status" className={phase === "failed" ? "error" : "muted"}>
              {phase === "saved" ? (
                <>
                  <CheckCircleOutlined /> 已保存
                </>
              ) : phase === "saving" ? (
                "保存中…"
              ) : phase === "failed" ? (
                <button className="error" onClick={flush}>
                  尚未同步，请勿关闭 · 重试保存
                </button>
              ) : phase === "submitting" ? (
                "交卷中…"
              ) : (
                "未确认"
              )}
            </span>{" "}
            <span className="muted">
              <b>{count}</b> 词（参考） <span className="separator">·</span>{" "}
              {count >= min ? "已达要求" : "还差 " + (min - count) + " 词"}
            </span>
          </footer>
        </section>
      </div>
      {dialog && !locked && (
        <Modal
          title={rewrite ? "保存修订稿？" : "确认交卷？"}
          close={() => setDialog(false)}
          actions={
            <>
              <button className="btn" onClick={() => setDialog(false)}>
                继续写作
              </button>
              <button className="btn primary" disabled={authorizationPending} onClick={send}>
                {rewrite ? "确认保存" : draft.ai ? "确认交卷并申请批改" : "确认交卷"}
              </button>
            </>
          }
        >
          {taskIds(mode).map((t) => (
            <p key={t} className="row confirm-count">
              <strong>
                Task {t} · {modes[t].label}
              </strong>
              <span>
                {wordCount(answers[t])} / {modes[t].min} 词
                {wordCount(answers[t]) < modes[t].min ? "（未达要求）" : "（已达要求）"}
              </span>
            </p>
          ))}
          <p className="muted">
            {rewrite
              ? "另存一个新版本，限时原稿保持不变。"
              : "交卷后原稿将锁定，可以在报告中另开修订稿。"}
          </p>
          <Consent disabled={authorizationPending} value={draft.ai} onChange={(v) => patch({ ai: v })} />
          {authorizationStatus}
          {draft.ai && qs[1]?.img && !qs[1]?.table?.trim() && (
            <p className="muted">仅有图片，无法批改这篇小作文。</p>
          )}
        </Modal>
      )}
      {phase === "uncertain" && (
        <Modal
          title="交卷待确认"
          actions={
            <button className="btn primary" onClick={send}>
              重新确认交卷
            </button>
          }
        >
          <p>连接中断，正文已锁定。请保留此页，联网后重新确认。若已超时，以截止前保存的版本为准。</p>
          {authorizationPending && (
            <p role="alert" className="error">
              AI 授权变更尚未确认。服务器上次确认{confirmedAi ? "开启，作文仍可能发给 AI。" : "关闭。"}
            </p>
          )}
          <LocalText run={run} draft={draft} />
        </Modal>
      )}
      {(phase === "conflict" || phase === "gone") && (
        <Modal
          title={phase === "gone" ? "本次练习已删除" : "另一页面已有更新"}
          actions={
            <button
              className="btn primary"
              onClick={
                phase === "gone"
                  ? () => {
                      allowedRef.current = true;
                      leave();
                    }
                  : reload
              }
            >
              {phase === "gone" ? "已复制，返回练习" : "放弃本页修改，读取最新版本"}
            </button>
          }
        >
          <p>已停止保存。请先复制需要保留的内容。</p>
          {authorizationPending && (
            <p role="alert" className="error">
              AI 授权变更尚未确认。服务器上次确认{confirmedAi ? "开启，作文仍可能发给 AI。" : "关闭。"}
            </p>
          )}
          <LocalText run={run} draft={draft} />
        </Modal>
      )}
      {blocker.state === "blocked" && (
        <Modal
          title="仍有未确认的内容"
          close={blocker.reset}
          actions={
            <>
              <button className="btn" onClick={blocker.proceed}>
                放弃并离开
              </button>
              <button className="btn primary" onClick={blocker.reset}>
                留在本页
              </button>
            </>
          }
        >
          <p>离开将丢失本页尚未保存的文字。限时写作的倒计时不会暂停。</p>
        </Modal>
      )}
    </section>
  );
}
export function LocalText({ run, draft }: { run: Attempt; draft: Draft }) {
  return (
    <>
      {taskIds(run.mode).map((t) => (
        <label key={t}>
          Task {t} 本页内容
          <textarea
            aria-label={"Task " + t + " 本页内容"}
            readOnly
            onFocus={(e) => e.target.select()}
            rows={3}
            value={draft.answers[t]}
          />
        </label>
      ))}
    </>
  );
}
