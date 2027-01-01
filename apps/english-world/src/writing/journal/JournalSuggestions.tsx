import { useLayoutEffect, useRef, useState } from "react";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { CloseOutlined, EditOutlined } from "@ant-design/icons";
import { matchesSnapshot, type WordTarget } from "./journalHints";
import { JournalError, type journalApi, type Suggestion } from "./journalApi";
import "./journalSuggestions.css";

export type HintSession = {
  snapshot: EditorState;
  target?: WordTarget;
};

type Props = {
  view: EditorView;
  session: HintSession;
  api: ReturnType<typeof journalApi>;
  close: (focus: boolean) => void;
  onLock: () => void;
  apply: (target: WordTarget, word: string) => void;
  mobile?: boolean;
};

function position(
  box: HTMLDialogElement,
  view: EditorView,
  target: WordTarget | undefined,
  mobile: boolean,
) {
  const vv = window.visualViewport;
  const left = vv?.offsetLeft ?? 0,
    top = vv?.offsetTop ?? 0;
  const width = vv?.width ?? window.innerWidth,
    height = vv?.height ?? window.innerHeight;
  const sheet = mobile || width <= 600;
  box.classList.toggle("jr-hint-sheet", sheet);
  box.style.maxHeight = Math.max(0, height - 12) + "px";
  box.style.width = (sheet ? width : Math.min(440, width - 32)) + "px";
  const h = box.offsetHeight,
    w = box.offsetWidth;
  let x = left + (width - w) / 2,
    y = top + (height - h) / 2;
  if (sheet) y = top + height - h;
  else if (
    target &&
    !view.isDestroyed &&
    typeof Range.prototype.getClientRects === "function"
  ) {
    const a = view.coordsAtPos(target.from),
      b = view.coordsAtPos(target.to);
    if (b.bottom + h + 22 <= top + height) {
      x = a.left - 34;
      y = b.bottom + 12;
    } else if (a.top - h - 22 >= top) {
      x = a.left - 34;
      y = a.top - h - 12;
    } else if (
      a.top === b.top &&
      (b.right + w + 32 <= left + width || a.left - w - 32 >= left)
    ) {
      x = b.right + w + 32 <= left + width ? b.right + 16 : a.left - w - 16;
      y = a.top - h * 0.25;
    }
  }
  box.style.left =
    (sheet ? left : Math.max(left + 12, Math.min(left + width - w - 12, x))) +
    "px";
  box.style.top = Math.max(top + 6, Math.min(top + height - h, y)) + "px";
}

type Result =
  | { phase: "preview" | "waiting" }
  | { phase: "failed"; message: string }
  | { phase: "ready"; items: Suggestion[] };

export default function JournalSuggestions({
  view,
  session,
  api,
  close,
  apply,
  onLock,
  mobile,
}: Props) {
  const { target, snapshot } = session;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Result>({ phase: "preview" });
  const { sentence = "", start = 0, end = 0 } = target?.input ?? {};
  const prefix = sentence.slice(0, start),
    suffix = sentence.slice(end);
  useLayoutEffect(() => {
    const box = dialog.current!;
    if (box.showModal) box.showModal();
    else box.setAttribute("open", "");
    const place = () => position(box, view, target, !!mobile);
    const resize =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    resize?.observe(box);
    const vv = window.visualViewport;
    window.addEventListener("resize", place);
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    return () => {
      operation.current?.abort();
      operation.current = null;
      resize?.disconnect();
      window.removeEventListener("resize", place);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
      box.close?.();
    };
  }, [mobile, view, target]);
  useLayoutEffect(() => {
    const box = dialog.current!;
    position(box, view, target, !!mobile);
    box.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [result, view, target, mobile]);
  // The sole network trigger is the consent button. A retry returns to preview.
  async function request() {
    if (!target || operation.current || result.phase !== "preview") return;
    if (!matchesSnapshot(view, snapshot)) {
      close(false);
      return;
    }
    const task = new AbortController();
    operation.current = task;
    setResult({ phase: "waiting" });
    const valid = () => !task.signal.aborted && matchesSnapshot(view, snapshot);
    try {
      const items = await api.suggest(target.input, task.signal);
      if (valid()) setResult({ phase: "ready", items });
    } catch (error) {
      if (!valid()) return;
      const code = error instanceof JournalError ? error.status : 0;
      if (code === 401) {
        close(false);
        onLock();
        return;
      }
      setResult({
        phase: "failed",
        message:
          code === 429
            ? "请求较多，请稍后再试。"
            : code === 400
              ? "请选择同一句里的一个词或短语。"
              : "暂时无法获取建议，原文已保留。",
      });
    } finally {
      if (operation.current === task) operation.current = null;
    }
  }
  return (
    <dialog
      ref={dialog}
      className="jr-hint"
      data-journal-suggestion=""
      aria-labelledby="jr-hint-heading"
      onCancel={(e) => {
        e.preventDefault();
        close(true);
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < b.left ||
          e.clientX > b.right ||
          e.clientY < b.top ||
          e.clientY > b.bottom
        )
          close(true);
      }}
    >
      <div className="jr-hint-head">
        <EditOutlined aria-hidden />
        <h2 ref={heading} tabIndex={-1} id="jr-hint-heading">
          AI 用词
        </h2>
        <button
          type="button"
          aria-label="关闭用词建议"
          onClick={() => close(true)}
        >
          <CloseOutlined />
        </button>
      </div>
      {!target ? (
        <p>
          点正文中带虚线的中文，或在同一句里选中一个词或短语后点「AI
          用词」。选词最多 60 个字符，整句最多 400 个字符。
        </p>
      ) : (
        <>
          <p className="jr-hint-quote" lang="en">
            {prefix}
            <mark>{sentence.slice(start, end)}</mark>
            {suffix}
          </p>
          <div aria-live="polite">
            {result.phase === "preview" && (
              <>
                {target.entireBody && (
                  <strong className="jr-hint-warning">
                    这篇日记只有一句，发送范围包括全部正文。
                  </strong>
                )}
                <p>
                  仅向 AI
                  发送上面这句话和标出的位置。标题、其他句子和附件不会发送。
                </p>
                <p>这句话可能含有个人信息，AI 服务商可能保留收到的内容。</p>
                <div className="jr-hint-actions">
                  <button type="button" onClick={() => close(true)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="jr-hint-primary"
                    onClick={request}
                  >
                    获取建议
                  </button>
                </div>
              </>
            )}
            {result.phase === "waiting" && <p>正在根据这句话找合适的表达…</p>}
            {result.phase === "failed" && (
              <>
                <p>{result.message}</p>
                <div className="jr-hint-actions">
                  <button type="button" onClick={() => close(true)}>
                    继续写
                  </button>
                  <button
                    type="button"
                    className="jr-hint-primary"
                    onClick={() => setResult({ phase: "preview" })}
                  >
                    重试
                  </button>
                </div>
              </>
            )}
            {result.phase === "ready" &&
              (result.items.length === 0 ? (
                <>
                  <p>没有更合适的建议，可以保留原来的表达。</p>
                  <div className="jr-hint-actions">
                    <button type="button" onClick={() => close(true)}>
                      继续写
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>选择合适的表达</p>
                  <div className="jr-hint-results">
                    {result.items.map(({ word, meaning, reason }, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => apply(target, word)}
                      >
                        <span className="jr-hint-copy">
                          <b lang="en">{word}</b>
                          <span>{meaning}</span>
                          <span className="jr-hint-reason">{reason}</span>
                          <span lang="en" className="jr-hint-sample">
                            {prefix}
                            <strong>{word}</strong>
                            {suffix}
                          </span>
                        </span>
                        <span className="jr-hint-replace">替换</span>
                      </button>
                    ))}
                  </div>
                  <small>只改这一处，替换后可以撤销</small>
                </>
              ))}
          </div>
        </>
      )}
    </dialog>
  );
}
