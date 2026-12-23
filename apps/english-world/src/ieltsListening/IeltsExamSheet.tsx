import { ListeningTaskCenter } from "./ListeningTaskCenter";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  FlagOutlined,
  SoundOutlined,
} from "@ant-design/icons";
import { IeltsPartPaper } from "./IeltsPartPaper";
import { questionStops, type QuestionStop } from "./sheetLayout";
import type { Attempt } from "./types";
import type { useAttemptAudio } from "./useAttemptAudio";
import type { useAttemptDraft } from "./useAttemptDraft";
import "./IeltsExamSheet.css";

type SheetProps = {
  attempt: Attempt;
  audioPart?: number;
  playback: ReturnType<typeof useAttemptAudio>;
  draft: ReturnType<typeof useAttemptDraft>;
  busy: string;
  run: (label: string, action: () => Promise<unknown>) => Promise<void>;
  error: string;
  clearError: () => void;
  onReturn: () => void;
};

function SubmitDialog({
  missing,
  flagged,
  frozen,
  early,
  close,
  submit,
}: {
  missing: number;
  flagged: number;
  frozen: boolean;
  early: boolean;
  close: () => void;
  submit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    if (el.showModal) el.showModal();
    else el.setAttribute("open", "");
    return () => el.close?.();
  }, []);
  return (
    <dialog
      className="ielts-confirm"
      ref={dialog}
      onCancel={close}
      aria-labelledby="ielts-check-title"
    >
      <h2 id="ielts-check-title">
        {frozen ? "重新提交已冻结的答案" : "检查后交卷"}
      </h2>
      <p>
        还有 {missing} 题未答。{flagged > 0 && `已标记 ${flagged} 处。`}
        交卷后本次答案和分数将保存。
      </p>
      {early && <p>录音尚未播完，提前交卷将标记为中断。</p>}
      <div>
        <button onClick={close}>返回检查</button>
        <button className="ielts-primary" onClick={submit}>
          确认交卷
        </button>
      </div>
    </dialog>
  );
}

function focusQuestion(scroll: HTMLElement, id: number) {
  const target = document.getElementById(`ielts-answer-${id}`);
  if (!target || !scroll.contains(target)) return;
  target.focus({ preventScroll: true });
  const group = target.closest(".ielts-group");
  const viewport = scroll.getBoundingClientRect();
  const groupBox = group?.getBoundingClientRect();
  if (groupBox && groupBox.height + 30 <= viewport.height) {
    if (groupBox.top < viewport.top || groupBox.bottom > viewport.bottom)
      scroll.scrollTop += groupBox.top - viewport.top - 12;
    return;
  }
  const box = target.getBoundingClientRect();
  const header =
    target.closest("table")?.querySelector("thead")?.getBoundingClientRect()
      .height ?? 0;
  if (box.top < viewport.top + header + 10 || box.bottom > viewport.bottom - 10)
    scroll.scrollTop +=
      box.top - viewport.top - Math.max(header + 14, viewport.height * 0.35);
}

export function IeltsExamSheet({
  attempt,
  playback,
  audioPart,
  draft,
  busy,
  run,
  error,
  clearError,
  onReturn,
}: SheetProps) {
  const { sections } = attempt.material;
  const stops = sections.flatMap(questionStops);
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<number, { top: number; active: number }>());
  const [cursor, setCursor] = useState(() => ({
    part: playback.playingPart ?? sections[0].part,
    active:
      stops.find((s) => s.part === playback.playingPart)?.id ?? stops[0].id,
  }));
  const [confirm, setConfirm] = useState(false);
  const [large, setLarge] = useState(false);
  const lastAudioPart = useRef(playback.playingPart);
  const pending = useRef<{ question?: number; top?: number } | null>(null);
  const section = sections.find((s) => s.part === cursor.part)!;
  const activeIndex = stops.findIndex((stop) =>
    stop.ids.includes(cursor.active),
  );
  const active = stops[activeIndex];
  const ids = section.groups.flatMap((g) => g.questions.map((q) => q.id));
  const {
    answers,
    flags,
    submissionFrozen,
    submitting,
    saveStatus,
    remaining,
    draftError,
    versionConflict,
  } = draft;
  const { audioReady, audioError, playing, slow } = playback;
  const ready = attempt.status === "ready";
  const training = attempt.mode === "training";
  const locked = submissionFrozen || remaining === 0 || versionConflict;
  const disabled = ready || locked;
  const answered = (id: number) => !!answers[id]?.trim();
  const marked = (stop: QuestionStop) =>
    stop.ids.some((id) => flags.includes(id));
  const unfinished = stops
    .flatMap((s) => s.ids)
    .filter((n) => !answered(n)).length;
  const follow =
    audioPart !== undefined &&
    audioPart !== cursor.part &&
    attempt.status === "playing";
  const status = playback.buffering ? "正在缓冲下一段" : playing
    ? "音频正在播放"
    : audioError
      ? "音频不可用"
      : !audioReady
        ? "音频准备中"
        : ready
          ? "音频已就绪"
          : attempt.status === "checking"
            ? "录音已结束"
            : "播放已暂停";

  function navigate(part: number, question?: number) {
    positions.current.set(cursor.part, {
      active: cursor.active,
      top: scroll.current?.scrollTop ?? 0,
    });
    const previous = positions.current.get(part);
    pending.current =
      question === undefined ? { top: previous?.top ?? 0 } : { question };
    setCursor({
      part,
      active:
        question ?? previous?.active ?? stops.find((s) => s.part === part)!.id,
    });
  }

  // Follow new audio only from the part it was playing. Manual previews,
  // ongoing edits and the submission dialog take precedence.
  useLayoutEffect(() => {
    if (audioPart == null || lastAudioPart.current === audioPart) return;
    const previous = lastAudioPart.current;
    lastAudioPart.current = audioPart;
    if (
      cursor.part !== previous ||
      confirm ||
      locked ||
      scroll.current?.contains(document.activeElement)
    )
      return;
    navigate(audioPart);
  });

  useLayoutEffect(() => {
    const action = pending.current;
    const pane = scroll.current;
    if (!action || !pane) return;
    pending.current = null;
    if (action.question !== undefined) focusQuestion(pane, action.question);
    else pane.scrollTop = action.top ?? 0;
  }, [cursor]);

  function jump(stop: QuestionStop) {
    navigate(stop.part, stop.id);
  }
  const canPlay = !busy && audioReady && !locked;
  return (
    <div className="ielts-exam">
      <header className="ielts-exam-top">
        <div className="ielts-brand">
          <img src="/brand/freewing-favicon.png" alt="" />
          Freewing
        </div>
        <h1>Listening</h1>
        <span className="ielts-mode">{training ? "专项训练" : "考试模拟"}</span>
        <div className="ielts-session-status">
          {attempt.interrupted && !training && <span>已中断 · 可继续练习</span>}
          {remaining !== null && (
            <strong role="timer">
              检查时间 {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")}
            </strong>
          )}
          <span aria-live="polite">{saveStatus}</span>
          <span role="status">
            <SoundOutlined aria-hidden="true" /> {status}
          </span>
        </div>
        <ListeningTaskCenter compact />
        <button aria-pressed={large} onClick={() => setLarge(!large)}>
          {large ? "文字 100%" : "文字 125%"}
        </button>
        <button onClick={onReturn} disabled={submitting}>
          返回材料与记录
        </button>
      </header>
      <div className="ielts-part-banner">
        <h2>Part {cursor.part}</h2>
        <p lang="en">
          Listen and answer questions {ids[0]}–{ids.at(-1)}.
        </p>
        <span className="ielts-part-count">
          已答 {ids.filter(answered).length} / {ids.length}
        </span>
        <div className="ielts-audio-actions">
          {follow && (
            <button
              className="ielts-follow"
              onClick={() => navigate(audioPart)}
            >
              回到录音 Part {audioPart}
            </button>
          )}
          {ready ? (
            <>
              <span>
                {training
                  ? "可暂停、重听和慢速播放"
                  : "录音只播放一次，结束后有 2 分钟检查"}
              </span>
              <button
                className="ielts-primary"
                disabled={!canPlay}
                onClick={() => run("准备播放", playback.start)}
              >
                开始听力
              </button>
            </>
          ) : (
            !locked && (
              <>
                {!playing && attempt.status === "playing" && (
                  <button
                    disabled={!canPlay}
                    onClick={() => run("继续播放", playback.start)}
                  >
                    {training ? "继续播放" : "继续播放（标记中断）"}
                  </button>
                )}
                {training && (
                  <>
                    {playing && <button onClick={playback.pause}>暂停</button>}
                    <button
                      disabled={!canPlay}
                      onClick={() => run("重听", playback.replay)}
                    >
                      重听当前段
                    </button>
                    <button
                      aria-pressed={slow}
                      disabled={!canPlay}
                      onClick={() => run("切换语速", playback.toggleSlow)}
                    >
                      {slow ? "恢复1.0×" : "0.8× 慢速"}
                    </button>
                  </>
                )}
              </>
            )
          )}
        </div>
      </div>
      {(error ||
        audioError ||
        draftError ||
        (submissionFrozen && !submitting)) && (
        <div className="ielts-feedback ielts-exam-feedback">
          {!!draftError && <span role="alert">{draftError}</span>}
          {draft.canRetrySave && (
            <button onClick={draft.retrySave}>重试保存</button>
          )}
          {submissionFrozen && !submitting && !versionConflict && (
            <>
              <span>答案已冻结，等待提交</span>
              <button onClick={draft.submit}>重新交卷</button>
            </>
          )}
          {versionConflict && (
            <button onClick={() => window.location.reload()}>
              重新读取记录
            </button>
          )}
          {audioError && !locked && (
            <>
              <span role="alert">{audioError}</span>
              <button
                onClick={() => {
                  clearError();
                  playback.retryAudio();
                }}
              >
                重新加载音频
              </button>
            </>
          )}
          {error && !audioError && (
            <>
              <span role="alert">{error}</span>
              <button onClick={clearError}>关闭</button>
            </>
          )}
        </div>
      )}
      <div
        ref={scroll}
        className={`ielts-paper-scroll${large ? " is-large" : ""}`}
        aria-label={`Part ${cursor.part} 题纸`}
        role="region"
      >
        <IeltsPartPaper
          key={cursor.part}
          groups={section.groups}
          answers={answers}
          onChange={draft.change}
          active={active.id}
          onActive={(id) => setCursor({ part: cursor.part, active: id })}
          disabled={disabled}
        />
      </div>
      <footer className="ielts-question-nav">
        <nav className="ielts-number-list" aria-label="题号导航">
          {sections.map((s) => (
            <div className="ielts-part-nav" key={s.part}>
              <button
                className="ielts-part-tab"
                aria-expanded={s.part === cursor.part}
                onClick={() => navigate(s.part)}
              >
                Part {s.part}
              </button>
              {s.part === cursor.part &&
                stops
                  .filter((stop) => stop.part === cursor.part)
                  .map((stop) => {
                    const count = stop.ids.filter(answered).length;
                    const done = count === stop.ids.length;
                    const flag = marked(stop);
                    return (
                      <button
                        key={stop.id}
                        className={`ielts-number${done ? " is-answered" : count ? " is-partial" : ""}${active === stop ? " is-current" : ""}`}
                        aria-label={`第${stop.label}题${flag ? " 已标记" : ""}${done ? " 已答" : count ? " 部分已答" : " 未答"}`}
                        aria-current={active === stop ? "step" : undefined}
                        onClick={() => jump(stop)}
                      >
                        {stop.label}
                        {flag && <FlagOutlined aria-hidden="true" />}
                      </button>
                    );
                  })}
            </div>
          ))}
        </nav>
        <div className="ielts-nav-actions">
          <button
            disabled={disabled}
            aria-pressed={marked(active)}
            onClick={() => draft.toggleFlag(active.id)}
          >
            <FlagOutlined aria-hidden="true" />{" "}
            {marked(active) ? "取消标记" : "标记"}
          </button>
          <button
            className="ielts-arrow"
            aria-label="上一题"
            disabled={activeIndex === 0}
            onClick={() => jump(stops[activeIndex - 1])}
          >
            <ArrowLeftOutlined />
          </button>
          <button
            className="ielts-arrow"
            aria-label="下一题"
            disabled={activeIndex === stops.length - 1}
            onClick={() => jump(stops[activeIndex + 1])}
          >
            <ArrowRightOutlined />
          </button>
          <button
            className="ielts-primary"
            disabled={ready || submitting || versionConflict || !!busy}
            onClick={() => setConfirm(true)}
          >
            检查并交卷
          </button>
        </div>
      </footer>
      {confirm && !submitting && (
        <SubmitDialog
          missing={unfinished}
          flagged={stops.filter(marked).length}
          frozen={submissionFrozen}
          early={!training && attempt.status === "playing"}
          close={() => setConfirm(false)}
          submit={() => {
            setConfirm(false);
            void draft.submit();
          }}
        />
      )}
    </div>
  );
}
