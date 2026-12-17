import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftOutlined, ArrowRightOutlined, BookOutlined, CheckCircleOutlined,
  ClockCircleOutlined, HighlightOutlined, RedoOutlined, StarFilled,
} from "@ant-design/icons";
import { requestUid } from "@/aiListening/api";
import { getQuestion, getReview, submitAttempt, type Question, type Review, type Summary } from "./api";
import { SourceLink } from "./SourceLink";

type Props = {
  item: Summary;
  initialReview: boolean;
  onBack: () => void;
  onCount: (id: string, count: number) => void;
  onError: (error: unknown) => string | undefined;
  onChange: (item: Summary, state: { saved: boolean } | { mastered: boolean }) => void;
  saving: boolean;
  round: { progress: string; last: boolean; advance: () => void } | null;
};

const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium" });

function answer(question: Question, index: number) {
  return (question.type === "single" ? "ABCD"[index] + ". " : "") + question.options[index];
}

function History({ review }: { review: Review }) {
  return (
    <details className="rf-panel rf-history" open>
      <summary><ClockCircleOutlined /> 作答记录 · {review.attempts.length} 次</summary>
      <ol>
        {review.attempts.map(({ at, choice }, index) => (
          <li key={index}>
            <div>{index === 0 ? "首次作答" : `第 ${index} 次重做`} <strong lang="en">{answer(review, choice)}</strong></div>
            {choice === review.key ? <span className="rf-correct">正确</span> : <span className="rf-wrong">错误</span>}
            <time dateTime={at}>{dateFormat.format(new Date(at))}</time>
          </li>
        )).reverse()}
      </ol>
    </details>
  );
}

export function FavoriteQuestion({ item, initialReview, onBack, onCount, onError, onChange, saving, round }: Props) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [showProof, setShowProof] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [load, setLoad] = useState({ review: initialReview });
  const pending = useRef<AbortController | undefined>(undefined);
  const attemptId = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const proof = useRef<HTMLSpanElement>(null);
  const busy = submitting || saving;
  const latest = review?.attempts[review.attempts.length - 1];

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const failed = (e: unknown) => {
      if (!signal.aborted) setError(onError(e) ?? "");
    };
    if (load.review) {
      void getReview(item.id, signal).then(data => {
        if (signal.aborted) return;
        setQuestion(data);
        setReview(data);
      }, failed);
    } else {
      // Only the question endpoint is allowed when retrying, even after viewing a solution.
      void getQuestion(item.id, signal).then(data => {
        if (!signal.aborted) setQuestion(data);
      }, failed);
    }
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [item.id, load, onError]);

  useEffect(() => {
    if (question) heading.current?.focus();
  }, [question, review]);

  function retry() {
    setReview(null);
    setQuestion(null);
    setChoice(null);
    attemptId.current = undefined;
    setShowProof(true);
    setError("");
    setLoad({ review: false });
  }

  async function submit() {
    if (choice === null || pending.current || busy || review) return;
    const controller = new AbortController();
    pending.current = controller;
    setSubmitting(true);
    setError("");
    // A lost response must not turn the next click into a second attempt.
    attemptId.current ??= requestUid();
    try {
      const data = await submitAttempt(item.id, choice, attemptId.current, controller.signal);
      if (controller.signal.aborted) return;
      setReview(data);
      onCount(item.id, data.attempts.length);
    } catch (e) {
      if (!controller.signal.aborted) setError(onError(e) ?? "");
    } finally {
      pending.current = undefined;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  return (
    <>
      <div className="rf-heading">
        <button type="button" className="rf-button plain" disabled={busy} onClick={onBack}><ArrowLeftOutlined aria-hidden="true" /> 好题收藏</button>
        {round && <span className="rf-muted">{round.progress}</span>}
        <button type="button" className="rf-button" disabled={busy} title="取消收藏，保留作答记录"
          aria-label="已收藏，点击取消收藏" onClick={() => onChange(item, { saved: false })}>
          <StarFilled aria-hidden="true" /> 已收藏
        </button>
      </div>
      {!question ? error ? (
        <div className="rf-alert" role="alert">
          {error}
          <button type="button" onClick={() => { setError(""); setLoad({ ...load }); }}>重试</button>
        </div>
      ) : <p role="status">正在读取题目…</p> : (
        <>
          <div className="rf-workspace">
            <section className="rf-panel rf-sheet">
              <div className="rf-origin">
                <h2><BookOutlined aria-hidden="true" /> 收藏时的原段</h2>
                <SourceLink url={question.url} />
              </div>
              <p lang="en" className="rf-prose">
                {question.sentences.map((sentence, index) => (
                  <span key={index} ref={review?.refs[0] === index ? proof : undefined}>
                    {index > 0 && " "}
                    {review && showProof && review.refs.includes(index) ? <mark>{sentence}</mark> : sentence}
                  </span>
                ))}
              </p>
            </section>
            <div>
              <section className="rf-panel rf-sheet">
                <div className="rf-meta">
                  <strong>{review ? "原题解析" : "重做原题"}</strong>
                  <span className={`rf-type ${question.type}`}>{question.type === "single" ? "单选题" : "判断题"}</span>
                  {review && item.mastered && <span className="rf-correct">已掌握</span>}
                </div>
                <h1 id="rf-stem" lang="en" ref={heading} tabIndex={-1}>{question.stem}</h1>
                {review ? (
                  <>
                    <div className="rf-answers">
                      {latest && latest.choice !== review.key &&
                        <div className="rf-wrong">你的答案 <strong lang="en">{answer(question, latest.choice)}</strong></div>}
                      <div className="rf-correct">{latest?.choice === review.key ? "答对了" : "正确答案"} <strong lang="en">{answer(question, review.key)}</strong></div>
                    </div>
                    <div className="rf-origin">
                      <h2>思路解析</h2>
                      <button type="button" aria-pressed={showProof} onClick={() => {
                        if (!showProof) proof.current?.scrollIntoView?.({ block: "nearest" });
                        setShowProof(!showProof);
                      }}>
                        <HighlightOutlined aria-hidden="true" /> {showProof ? "隐藏依据" : "看依据"}
                      </button>
                    </div>
                    <p className="rf-why">{review.why}</p>
                    <div className="rf-summary">
                      <button type="button" className="rf-button" disabled={busy} aria-pressed={item.mastered}
                        onClick={() => onChange(item, { mastered: !item.mastered })}>
                        <CheckCircleOutlined aria-hidden="true" /> {item.mastered ? "恢复待复习" : "标记掌握"}
                      </button>
                      <div className="rf-actions">
                        <button type="button" className={`rf-button ${round ? "plain" : "primary"}`} disabled={busy} onClick={retry}>
                          <RedoOutlined aria-hidden="true" /> 重做原题
                        </button>
                        {round && <button type="button" className="rf-button primary" disabled={busy} onClick={round.advance}>
                          {round.last ? "完成复习" : "下一题"} <ArrowRightOutlined aria-hidden="true" />
                        </button>}
                      </div>
                    </div>
                  </>
                ) : (
                  <form autoComplete="off" onSubmit={event => { event.preventDefault(); void submit(); }}>
                    <fieldset aria-labelledby="rf-stem" disabled={busy}>
                      {question.options.map((option, index) => (
                        <label className="rf-option" key={index} lang="en">
                          <input type="radio" name="choice" value={index} checked={choice === index}
                            onChange={() => { setChoice(index); attemptId.current = undefined; setError(""); }} />
                          <span className="rf-letter">{"ABCD"[index]}</span>
                          {option}
                        </label>
                      ))}
                    </fieldset>
                    {error && <p className="rf-alert" role="alert">{error}</p>}
                    <button type="submit" className="rf-button primary" disabled={choice === null || busy}>
                      {submitting ? "正在提交…" : "提交答案"}
                    </button>
                  </form>
                )}
              </section>
              {review && <History review={review} />}
            </div>
          </div>
          <p className="rf-tip">{review ? "只看解析不会增加作答次数。" : "提交前可以改选，提交后记为一次重做。"}</p>
        </>
      )}
    </>
  );
}
