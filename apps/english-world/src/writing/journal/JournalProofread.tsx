import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckOutlined,
  CloseOutlined,
  FileDoneOutlined,
  LeftOutlined,
  LockOutlined,
  RightOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { closeHistory, undo } from "prosemirror-history";
import { TextSelection, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { JournalError, type journalApi, type ProofIssue } from "./journalApi";
import {
  correction,
  locate,
  paperFor,
  previewError,
  sentenceAt,
  shiftIssue,
} from "./proofreadText";
import "./journalProofread.css";

type Review = {
  items: (ProofIssue & { id: number })[];
  index: number;
  partial: boolean;
  end: number;
  skipped: number[];
  accepted: number;
  previous?: { review: Review; doc: EditorState["doc"] };
};
type Props = {
  api: ReturnType<typeof journalApi>;
  view: EditorView;
  state: EditorState;
  onLock: () => void;
  close: () => void;
};

const kinds = {
  grammar: "语法",
  spelling: "拼写",
  format: "格式",
  style: "表达 · 可以保留",
};
const visible = (s: string) => s.replace(/ /g, "·");

function Difference({
  issue,
  text,
  start,
  end,
}: {
  issue: ProofIssue;
  text: string;
  start: number;
  end: number;
}) {
  const spaces =
    issue.original.trim() === issue.replacement.trim() ||
    issue.original.replace(/ /g, "") === issue.replacement.replace(/ /g, "");
  const label = spaces ? visible : (s: string) => s;
  return (
    <>
      <div className="jp-diff" lang="en">
        <del>{label(issue.original)}</del>
        <span aria-hidden>→</span>
        <ins>{label(issue.replacement) || "删除"}</ins>
      </div>
      {spaces && <small>中点 · 表示空格</small>}
      <p>{issue.reason}</p>
      <small>仅修改这一处</small>
      <p lang="en" className="jp-sample">
        {text.slice(start, issue.start)}
        <strong>{issue.replacement}</strong>
        {text.slice(issue.end, end)}
      </p>
    </>
  );
}

export default function JournalProofread({
  view,
  state,
  api,
  close,
  onLock,
}: Props) {
  const panel = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const expected = useRef(state.doc);
  const request = useRef<AbortController | null>(null);
  const [whole, setWhole] = useState(false);
  const [phase, setPhase] = useState<"preview" | "busy" | "failed">("preview");
  const [review, setReview] = useState<Review>();
  const paper = useMemo(() => paperFor(state.doc), [state.doc]);
  const { from, to } = state.selection;
  const sentence =
    state.selection instanceof TextSelection
      ? sentenceAt(paper, from, to)
      : undefined;
  const start = whole ? 0 : (sentence?.start ?? 0);
  const text = whole ? paper.text : (sentence?.text ?? "");
  const error = previewError(text, whole);
  const issue = review?.items[review.index];
  const next =
    review && !whole && paper.sentences.find((s) => s.start >= review.end);
  const contextStart = issue
    ? (paper.sentences.find(
        (s) => s.start <= issue.start && s.end > issue.start,
      )?.start ?? issue.start)
    : 0;
  const contextEnd = issue
    ? (paper.sentences.find((s) => s.start < issue.end && s.end >= issue.end)
        ?.end ?? issue.end)
    : 0;
  const change = issue && correction(state, paper, issue);
  const active = () =>
    !view.isDestroyed &&
    view.editable &&
    !view.composing &&
    expected.current === view.state.doc;

  useLayoutEffect(() => {
    const box = panel.current!;
    box.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]:not([data-journal-proofread])")
      ) {
        event.preventDefault();
        close();
      }
    };
    view.dom.addEventListener("compositionstart", close);
    window.addEventListener("keydown", escape, true);
    return () => {
      view.dom.removeEventListener("compositionstart", close);
      window.removeEventListener("keydown", escape, true);
      request.current?.abort();
      request.current = null;
    };
  }, [view, close]);
  useLayoutEffect(() => {
    if (state.doc !== expected.current) close();
  }, [state.doc, close]);

  // The overlays are view props, never document marks or part of autosave.
  useLayoutEffect(() => {
    if (view.isDestroyed || state.doc !== expected.current) return;
    const ranges: Decoration[] = [];
    if (!review && !whole && sentence)
      ranges.push(
        Decoration.inline(sentence.from, sentence.from + sentence.text.length, {
          class: "jp-sentence",
        }),
      );
    for (const item of review?.items ?? []) {
      const place = locate(paper, item);
      if (place)
        ranges.push(
          Decoration.inline(place.from, place.to, {
            class: item === issue ? "jp-match jp-active" : "jp-match",
          }),
        );
    }
    const highlights = DecorationSet.create(state.doc, ranges);
    view.setProps({
      decorations: (current) => (current.doc === state.doc ? highlights : null),
    });
    const scroll = view.dom.closest<HTMLElement>(".writing-scroll");
    const mark = view.dom.querySelector<HTMLElement>(
      ".jp-active, .jp-sentence",
    );
    function reveal() {
      if (!scroll || !panel.current) return;
      const bounds = scroll.getBoundingClientRect();
      const top = bounds.top;
      const box = panel.current.getBoundingClientRect();
      const bottom = Math.min(
        bounds.bottom,
        box.left < bounds.right ? box.top : Infinity,
      );
      scroll.style.setProperty(
        "--jp-clearance",
        Math.max(0, bounds.bottom - bottom) + "px",
      );
      if (!mark) return;
      const rect = mark.getBoundingClientRect();
      if (bottom > top && (rect.bottom > bottom - 8 || rect.top < top + 8))
        scroll.scrollTop +=
          rect.top - top - Math.max(10, (bottom - top - rect.height) / 2);
    }
    reveal();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
    observer?.observe(panel.current!);
    return () => {
      observer?.disconnect();
      scroll?.style.removeProperty("--jp-clearance");
      if (!view.isDestroyed) view.setProps({ decorations: undefined });
    };
  }, [view, state.doc, whole, paper, sentence, review, issue]);
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [issue, phase, whole, review]);

  async function send() {
    if (
      !active() ||
      request.current ||
      phase !== "preview" ||
      review ||
      error ||
      !view.state.selection.eq(state.selection)
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    setPhase("busy");
    try {
      const result = await api.proofread(
        { scope: whole ? "body" : "sentence", text },
        controller.signal,
      );
      if (request.current !== controller || !active()) return;
      setReview({
        items: result.issues.map((i, id) => ({ ...shiftIssue(i, start), id })),
        index: 0,
        partial: result.partial,
        end: start + text.length,
        skipped: [],
        accepted: 0,
      });
    } catch (e) {
      if (request.current !== controller || !active()) return;
      if (e instanceof JournalError && (e.status === 401 || e.status === 403))
        onLock();
      else setPhase("failed");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function resolve(accept: boolean) {
    if (!issue || !review || !active() || view.state !== state) return;
    const items = review.items.filter((i) => i !== issue);
    const index = Math.min(review.index, Math.max(0, items.length - 1));
    if (!accept) {
      setReview({
        ...review,
        items,
        index,
        skipped: [...review.skipped, issue.id],
      });
      return;
    }
    if (!change) return;
    const delta = issue.replacement.length - issue.original.length;
    expected.current = change.doc;
    view.dispatch(change);
    view.dispatch(closeHistory(view.state.tr));
    setReview({
      ...review,
      index,
      end: review.end + delta,
      accepted: review.accepted + 1,
      previous: { review, doc: state.doc },
      items: items.map((i) =>
        i.start >= issue.end ? { ...shiftIssue(i, delta), id: i.id } : i,
      ),
    });
  }
  function revert() {
    if (!review?.previous || !active()) return;
    const previous = review.previous;
    undo(view.state, (tr) => {
      if (!tr.doc.eq(previous.doc)) return;
      expected.current = tr.doc;
      view.dispatch(tr);
      const items = previous.review.items.filter(
        (i) => !review.skipped.includes(i.id),
      );
      const index = items.indexOf(previous.review.items[previous.review.index]);
      setReview({ ...previous.review, items, index, skipped: review.skipped });
    });
  }
  function advance() {
    if (!next || !active()) return;
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(state.doc, next.from)),
    );
    setReview(undefined);
    setPhase("preview");
  }
  const body = (
    <dialog
      open
      data-journal-proofread=""
      className="jr-panel jr-proof"
      ref={panel}
      tabIndex={-1}
      aria-labelledby="jp-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="jp-title">
          <FileDoneOutlined aria-hidden /> AI 检查
        </h2>
        <button type="button" aria-label="关闭检查" onClick={close}>
          <CloseOutlined />
        </button>
      </header>
      <div className="jp-scroll" ref={content} aria-live="polite">
        {review ? (
          <>
            {review.partial && (
              <p className="jp-note">
                仅返回部分建议，仍有内容未确认。可选中句子单独检查。
              </p>
            )}
            {issue ? (
              <>
                <div className="jp-row">
                  <strong
                    className={
                      issue.kind === "style" ? "jp-optional" : "jp-error"
                    }
                  >
                    {kinds[issue.kind]}
                  </strong>
                  <button
                    type="button"
                    aria-label="上一处"
                    disabled={review.items.length < 2}
                    onClick={() =>
                      setReview({
                        ...review,
                        index:
                          (review.index + review.items.length - 1) %
                          review.items.length,
                      })
                    }
                  >
                    <LeftOutlined />
                  </button>
                  <span>
                    {review.index + 1} / {review.items.length}
                  </span>
                  <button
                    type="button"
                    aria-label="下一处"
                    disabled={review.items.length < 2}
                    onClick={() =>
                      setReview({
                        ...review,
                        index: (review.index + 1) % review.items.length,
                      })
                    }
                  >
                    <RightOutlined />
                  </button>
                </div>
                <Difference
                  issue={issue}
                  text={paper.text}
                  start={contextStart}
                  end={contextEnd}
                />
                {!change && (
                  <p className="jp-note">
                    这处修改可能影响原有格式或正文长度，请保留原文或手动调整。
                  </p>
                )}
                <small>
                  {whole ? "整篇正文" : "当前句"} · 还有 {review.items.length}{" "}
                  处待看
                </small>
              </>
            ) : (
              <>
                <strong className="jp-done">
                  {review.accepted + review.skipped.length
                    ? "这次检查已完成"
                    : review.partial
                      ? "本次检查不完整"
                      : "没有发现明显问题"}
                </strong>
                <p>
                  {review.accepted + review.skipped.length
                    ? "采纳 " +
                      review.accepted +
                      " 处，忽略 " +
                      review.skipped.length +
                      " 处。"
                    : "未修改原文。"}
                </p>
              </>
            )}
          </>
        ) : phase === "preview" ? (
          <>
            <div className="jp-switch" role="group" aria-label="检查范围">
              <button
                type="button"
                aria-pressed={!whole}
                onClick={() => setWhole(false)}
              >
                当前句
              </button>
              <button
                type="button"
                aria-pressed={whole}
                onClick={() => setWhole(true)}
              >
                整篇正文
              </button>
            </div>
            {error ? (
              <p>{error}</p>
            ) : (
              <>
                <small>
                  {whole
                    ? "将发送以下正文 · " + text.length + " 个字符"
                    : "将发送以下一句 · 可点原文换句"}
                </small>
                <blockquote lang="en" tabIndex={0}>
                  {text}
                </blockquote>
                <p className="jp-caption">
                  检查语法、拼写、大小写、标点和空格。你可以逐条决定是否修改。
                </p>
              </>
            )}
          </>
        ) : phase === "busy" ? (
          <p role="status">{whole ? "正在检查正文…" : "正在检查这句话…"}</p>
        ) : (
          <>
            <p role="alert">这次没能完成检查，原文已保留。</p>
            <small>重新预览后，由你决定是否再次发送。</small>
          </>
        )}
      </div>
      {review ? (
        <footer>
          {review.previous && (
            <button type="button" className="jp-undo" onClick={revert}>
              <UndoOutlined aria-hidden />
              撤销
            </button>
          )}
          {issue ? (
            <>
              <button type="button" onClick={() => resolve(false)}>
                忽略
              </button>
              <button
                type="button"
                className="jp-primary"
                disabled={!change}
                onClick={() => resolve(true)}
              >
                <CheckOutlined aria-hidden />
                采纳
              </button>
            </>
          ) : (
            <>
              {next && (
                <button type="button" onClick={advance}>
                  预览下一句
                </button>
              )}
              <button type="button" className="jp-primary" onClick={close}>
                返回日记
              </button>
            </>
          )}
        </footer>
      ) : phase === "preview" ? (
        <>
          {!error && (
            <small className="jp-consent">
              <LockOutlined aria-hidden />
              <span>
                {whole
                  ? "发送整篇正文。"
                  : paper.text.trim() === text
                    ? "这句话就是全部正文。"
                    : "只发当前句。"}
                不含标题、小标题、图片、图注或附件。AI
                服务商可能保留发送的文字。
              </span>
            </small>
          )}
          <footer>
            <button type="button" onClick={close}>
              取消
            </button>
            <button
              type="button"
              disabled={!!error}
              className="jp-primary"
              onClick={send}
            >
              {whole ? "发送正文并检查" : "发送本句并检查"}
            </button>
          </footer>
        </>
      ) : (
        <footer>
          <button type="button" onClick={close}>
            {phase === "busy" ? "取消检查" : "关闭"}
          </button>
          {phase === "failed" && (
            <button
              type="button"
              className="jp-primary"
              onClick={() => {
                setWhole(false);
                setPhase("preview");
              }}
            >
              重新预览
            </button>
          )}
        </footer>
      )}
    </dialog>
  );
  const layout = view.dom.closest(".jr-layout");
  return layout ? createPortal(body, layout) : body;
}
