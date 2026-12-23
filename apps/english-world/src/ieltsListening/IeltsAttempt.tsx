import { ListeningTaskCenter } from "./ListeningTaskCenter";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { listeningFetch } from "@/aiListening/api";
import { useAttemptAudio } from "./useAttemptAudio";
import { useAttemptDraft } from "./useAttemptDraft";
import { IeltsExamSheet } from "./IeltsExamSheet";
import { IeltsReviewAnswers } from "./IeltsReviewAnswers";
import type { Attempt, Material } from "./types";

type AttemptProps = {
  id: string;
  initialAttempt?: Attempt;
  opening: boolean;
  openError: string;
  clearOpenError: () => void;
  onReturn: () => void;
  onRepeat: (material: Material, mode: Attempt["mode"]) => void;
  onSimilar: (attempt: Attempt) => void;
};

// This component is keyed by the URL record. One response queue, draft and
// media element belong to one visit, including when revisiting the same ID.
export function IeltsAttempt({
  id,
  initialAttempt,
  opening,
  openError,
  clearOpenError,
  onReturn,
  onRepeat,
  onSimilar,
}: AttemptProps) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [readError, setReadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [reflectionStatus, setReflectionStatus] = useState("");
  const [reviewTab, setReviewTab] = useState<
    "answers" | "transcript" | "audio"
  >("answers");
  const [audioPart, setAudioPart] = useState<number>();
  const created = useRef(initialAttempt);
  const current = useRef<Attempt | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const path = `/ielts-listening/attempts/${encodeURIComponent(id)}`;

  const update = useCallback(
    (event: string, extra: Record<string, unknown> = {}) => {
      // Read the latest revision when this request gets its turn, even if the
      // preceding save or playback event was in flight at the time of the click.
      const task = queue.current
        .catch(() => {})
        .then(async () => {
          const record = current.current;
          if (!record) throw new Error("已离开该记录，本次操作已取消");
          const next = await listeningFetch<Attempt>(path, {
            revision: record.revision,
            event,
            ...extra,
          });
          if (next.id !== id || current.current !== record)
            throw new Error("记录已切换");
          current.current = next;
          setAttempt(next);
          return next;
        });
      queue.current = task;
      return task;
    },
    [path, id],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        // POST /attempts already returns the same snapshot as GET. A subsequent
        // visit or explicit retry must still load the latest server revision.
        const data = !retry && created.current?.id === id
          ? created.current
          : await listeningFetch<Attempt>(path, undefined, signal);
        if (signal.aborted) return;
        if (
          data?.id !== id ||
          (!data.result &&
            (!data.material.sections.length ||
              data.material.sections.some(
                (section) =>
                  !section.groups.length ||
                  section.groups.some((group) => !group.questions.length),
              )))
        )
          throw new Error("作答记录缺少题目，请返回材料与记录");
        current.current = data;
        setAttempt(data);
        if (!data.result && data.status !== "ready" && !data.interrupted)
          await update("interrupt");
      } catch (e) {
        if (!signal.aborted) {
          const message = e instanceof Error ? e.message : "记录读取失败";
          if (current.current) setError(message);
          else setReadError(message);
        }
      }
    })();
    return () => {
      controller.abort();
      current.current = null;
    };
  }, [id, path, retry, update]);

  const run = useCallback(
    async (label: string, action: () => Promise<unknown>) => {
      setError("");
      setBusy(label);
      try {
        await action();
      } catch (e) {
        setError(e instanceof Error ? e.message : "操作失败，请重试");
      } finally {
        setBusy("");
      }
    },
    [],
  );
  const playback = useAttemptAudio({
    attempt,
    update,
    onPartChange: setAudioPart,
    setError,
  });
  const draft = useAttemptDraft({
    attempt,
    update,
    onFreeze: playback.stop,
    onSubmitted: playback.stop,
  });
  if (!attempt)
    return (
      <div className="ielts-listening is-review">
        <header className="ielts-top">
          <h1>雅思听力</h1>
          <button onClick={onReturn}>返回材料与记录</button>
        </header>
        {readError ? (
          <div className="ielts-error" role="alert">
            {readError}
            <button
              onClick={() => {
                setReadError("");
                setRetry((value) => value + 1);
              }}
            >
              重新读取
            </button>
          </div>
        ) : (
          <p role="status" className="ielts-record-loading">
            正在读取作答记录…
          </p>
        )}
      </div>
    );

  const invalidSim =
    attempt.mode === "simulation" &&
    (attempt.interrupted ||
      attempt.assists.replays > 0 ||
      attempt.assists.slow);
  const { audioReady, audioError, retryAudio, playing } = playback;
  function reflect(questionId: number, cause: string) {
    void run("保存复盘", async () => {
      setReflectionStatus(`第${questionId}题错因保存中…`);
      try {
        await update("reflect", { questionId, cause });
        setReflectionStatus(`第${questionId}题错因已保存`);
      } catch (error) {
        setReflectionStatus(`第${questionId}题错因尚未保存，请重新选择重试`);
        throw error;
      }
    });
  }
  return (
    <>
      <audio key={id} {...playback.audioProps} />
      {!attempt.result ? (
        <IeltsExamSheet
          attempt={attempt}
          audioPart={audioPart}
          playback={playback}
          draft={draft}
          busy={busy}
          run={run}
          error={error}
          clearError={() => setError("")}
          onReturn={onReturn}
        />
      ) : (
        <div className="ielts-listening is-review">
          <header className="ielts-top">
            <div>
              <h1>雅思听力</h1>
              <p>{attempt.material.title}</p>
            </div>
            <ListeningTaskCenter compact />
            <button onClick={onReturn}>返回材料与记录</button>
          </header>
          {(error || openError || reflectionStatus) &&
            createPortal(
              <div className="ielts-feedback">
                {(error || openError) && (
                  <div className="ielts-error" role="alert">
                    {error || openError}
                    <button
                      onClick={() => {
                        setError("");
                        clearOpenError();
                      }}
                      aria-label="关闭错误提示"
                    >
                      关闭
                    </button>
                  </div>
                )}
                {reflectionStatus && (
                  <p
                    className="ielts-reflection-status"
                    role="status"
                    aria-live="polite"
                  >
                    {reflectionStatus}
                  </p>
                )}
              </div>,
              document.body,
            )}

          <section className="ielts-results">
            <h2>
              本次结果 {attempt.result.score} / {attempt.result.total}
            </h2>
            <p>
              {attempt.mode === "training"
                ? "专项训练"
                : invalidSim
                  ? "已中断模拟，不计严格一次听成绩"
                  : "一次播放模拟（按播放器记录）"}{" "}
              · 原创练习成绩，不是官方 Band。
              {attempt.assists.replays > 0
                ? ` 重听 ${attempt.assists.replays} 次。`
                : ""}
              {attempt.assists.slow ? " 使用过慢速。" : ""}
            </p>
            <div className="ielts-result-actions">
              <button
                className="ielts-primary"
                disabled={!!busy || opening}
                onClick={() => onRepeat(attempt.material, attempt.mode)}
              >
                同题再练（保留本次成绩）
              </button>
              <button onClick={() => onSimilar(attempt)}>生成同类新题</button>
              <Link to="/englishWorld/words">前往词库收集生词</Link>
              <Link to="/englishWorld/knowledge-notes">整理复盘笔记</Link>
            </div>
            <nav className="ielts-review-tabs" aria-label="复盘内容">
              {(
                [
                  ["answers", "答题解析"],
                  ["transcript", "原文"],
                  ["audio", "回听"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={reviewTab === id}
                  onClick={() => {
                    playback.stop();
                    setReviewTab(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </nav>
            {reviewTab === "answers" && (
              <IeltsReviewAnswers
                attempt={attempt}
                result={attempt.result}
                busy={!!busy}
                onReflect={reflect}
              />
            )}
            {reviewTab === "transcript" && (
              <section aria-label="原文">
                <h2>听力原文</h2>
                {attempt.result.sections.map((s) => (
                  <details key={s.part}>
                    <summary>
                      Part {s.part} · {s.title}
                    </summary>
                    <p className="ielts-transcript">
                      {s.transcript?.trim() ||
                        "本部分原文暂不可用，请使用整段回听。"}
                    </p>
                  </details>
                ))}
              </section>
            )}
            {reviewTab === "audio" && (
              <section aria-label="回听">
                <h2>音频回听</h2>
                <p>当前提供整段回听；尚无经核实的逐题时间定位。</p>
                <div className="ielts-replay-list">
                  {attempt.material.sections.map((section) => (
                    <button
                      key={section.part}
                      disabled={!audioReady || !!busy}
                      onClick={() => {
                        setError("");
                        void playback.reviewPart(section.part);
                      }}
                    >
                      回听第{section.part}段
                    </button>
                  ))}
                </div>
                {audioError && (
                  <div role="alert" className="ielts-error">
                    {audioError}
                    <button onClick={retryAudio}>重新加载音频</button>
                  </div>
                )}
                {playback.buffering && <p role="status">正在缓冲录音…</p>}
                <button disabled={!playing && !playback.buffering} onClick={playback.stop}>
                  停止播放
                </button>
              </section>
            )}
          </section>
        </div>
      )}
    </>
  );
}
