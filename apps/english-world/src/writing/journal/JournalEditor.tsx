import {
  mediaView,
  mediaSpec,
  images,
  documents,
  validateSize,
  type MediaContext,
} from "./JournalMedia";
import { JournalError, type Draft, type journalApi } from "./journalApi";
import type {
  MarkType,
  Node as DocNode,
  NodeType,
  MarkSpec,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";
import type { ReactNode, RefObject } from "react";
import "prosemirror-view/style/prosemirror.css";
import { useCallback, useLayoutEffect, useState, useRef } from "react";
import {
  FileDoneOutlined,
  BoldOutlined,
  EditOutlined,
  PictureOutlined,
  PaperClipOutlined,
  CloseOutlined,
  ItalicOutlined,
  UnderlineOutlined,
  HighlightOutlined,
  OrderedListOutlined,
  UnorderedListOutlined,
  DownOutlined,
  UndoOutlined,
  RedoOutlined,
} from "@ant-design/icons";
import { Fragment, Schema, Slice } from "prosemirror-model";
import JournalProofread from "./JournalProofread";
import JournalSuggestions, { type HintSession } from "./JournalSuggestions";
import {
  matchesSnapshot,
  replacePhrase,
  targetAt,
  wordHints,
} from "./journalHints";
import { schema as basic } from "prosemirror-schema-basic";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { closeHistory, history, undo, redo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { toggleMark, setBlockType, baseKeymap } from "prosemirror-commands";
import {
  addListNodes,
  liftListItem,
  wrapInList,
  splitListItem,
} from "prosemirror-schema-list";

const tag = (name: string): MarkSpec => ({
  parseDOM: [{ tag: name }],
  toDOM: () => [name, 0],
});
const schema = new Schema({
  nodes: addListNodes(
    basic.spec.nodes
      .addToEnd("asset", mediaSpec)
      .remove("image")
      .remove("blockquote")
      .remove("code_block")
      .remove("horizontal_rule")
      .update("heading", {
        parseDOM: [{ tag: "h2" }],
        toDOM: () => ["h2", 0],
        group: "block",
        content: "inline*",
        defining: true,
      }),
    "paragraph block*",
    "block",
  ),
  marks: {
    strong: basic.spec.marks.get("strong")!,
    em: basic.spec.marks.get("em")!,
    underline: tag("u"),
    highlight: tag("mark"),
  },
});
const { nodes, marks } = schema;
export const plain = (doc: DocNode) =>
  doc.textBetween(0, doc.content.size, "\n", (n) =>
    n.type === nodes.hard_break ? "\n" : "",
  );
export function restore({ body, format }: Draft) {
  if (format) {
    try {
      const doc = schema.nodeFromJSON(format);
      doc.check();
      if (doc.type === nodes.doc && plain(doc) === body) return doc;
    } catch {
      // Never submit a lossy reconstruction over an unknown or damaged format.
    }
    return null;
  }
  return nodes.doc.create(
    null,
    body
      .split("\n")
      .map((line) =>
        nodes.paragraph.create(null, line ? schema.text(line) : null),
      ),
  );
}
// Block native editing-menu formatting as well as keyboard shortcuts. A
// phone must never turn a simple entry into a document it cannot reopen.
const plainEditing = new Plugin({
  props: {
    handleDOMEvents: {
      beforeinput(_view, event) {
        if (
          !/^(format|insert(?:OrderedList|UnorderedList))/.test(event.inputType)
        )
          return false;
        event.preventDefault();
        return true;
      },
    },
  },
  filterTransaction(tr) {
    if (!tr.docChanged) return true;
    let safe = true;
    tr.doc.descendants((node) => {
      if ((node.type !== nodes.paragraph && !node.isText) || node.marks.length)
        safe = false;
      return safe;
    });
    return safe;
  },
});
const activeMark = (state: EditorState, type: MarkType) => {
  const { empty, $from, from, to } = state.selection;
  return empty
    ? !!type.isInSet(state.storedMarks || $from.marks())
    : state.doc.rangeHasMark(from, to, type);
};
function listAt(state: EditorState) {
  const { $from } = state.selection;
  for (let i = $from.depth; i > 0; i--) {
    const type = $from.node(i).type;
    if (type === nodes.bullet_list || type === nodes.ordered_list)
      return { type, pos: $from.before(i) };
  }
}
const listCommand =
  (type: NodeType): Command =>
  (state, dispatch) => {
    const list = listAt(state);
    if (!list) return wrapInList(type)(state, dispatch);
    if (list.type === type)
      return liftListItem(nodes.list_item)(state, dispatch);
    if (dispatch)
      dispatch(state.tr.setNodeMarkup(list.pos, type).scrollIntoView());
    return true;
  };
const keys: Record<string, Command> = {
  "Mod-b": toggleMark(marks.strong),
  "Mod-i": toggleMark(marks.em),
  "Mod-u": toggleMark(marks.underline),
  "Mod-z": undo,
  "Shift-Mod-z": redo,
  "Mod-y": redo,
  Enter: splitListItem(nodes.list_item),
  "Shift-Enter": (state, dispatch) => {
    dispatch?.(
      state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView(),
    );
    return true;
  },
};
const tools = [
  [BoldOutlined, "加粗", "strong", "B"],
  [ItalicOutlined, "斜体", "em", "I"],
  [UnderlineOutlined, "下划线", "underline", "U"],
  [HighlightOutlined, "高亮", "highlight"],
] as const;
const mod = /Mac|iPad|iPhone/.test(navigator.platform) ? "⌘" : "Ctrl+";

type Props = {
  mobile?: boolean;
  conflict?: boolean;
  draft: Draft;
  saved: Draft;
  date: string;
  area: RefObject<HTMLElement | null>;
  onEdit: (fields: Partial<Draft>) => void;
  children: ReactNode;
  onSave: () => void;
  onBusy: (active: boolean) => void;
  readOnly: boolean;
  onLock: () => void;
  api: ReturnType<typeof journalApi>;
};
type UploadState = {
  message?: string;
  name?: string;
  file?: File;
  retry?: boolean;
};
export default function JournalEditor(props: Props) {
  const { draft, date, api, area, children, onSave, onBusy, readOnly, onLock } =
    props;
  const mount = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null);
  const [state, update] = useState<EditorState | null>(null);
  const [checking, setChecking] = useState(false);
  const closeCheck = useCallback(() => setChecking(false), []);
  const checkDisabled = readOnly || props.conflict || !state;
  useLayoutEffect(() => {
    if (checkDisabled) closeCheck();
  }, [checkDisabled, closeCheck]);
  const [hint, setHint] = useState<HintSession | null>(null);
  const [replaced, setReplaced] = useState<DocNode | null>(null);
  const mobile = !!props.mobile;
  const latest = useRef(props);
  latest.current = props;
  const picture = useRef<HTMLInputElement>(null),
    fileButton = useRef<HTMLInputElement>(null);
  const active = useRef<{ controller: AbortController; pos: number } | null>(
    null,
  );
  const [upload, status] = useState<UploadState | null>(null);
  const [ctx] = useState<MediaContext>(() => ({
    assets: new Map(),
    detached: new Set(),
    listeners: new Set(),
    read: (id, signal, preview) => api.readAsset(date, id, signal, preview),
    lock: onLock,
    readOnly: () => latest.current.readOnly,
  }));
  for (const asset of draft.assets ?? []) ctx.assets.set(asset.id, asset);
  // A removed attachment is unreadable until a successful save binds it again.
  // Wait for that acknowledgement when undo brings its node back.
  const bound = useRef(new Set<string>());
  useLayoutEffect(() => {
    const next = new Set((props.saved.assets ?? []).map((asset) => asset.id));
    for (const id of bound.current) if (!next.has(id)) ctx.detached.add(id);
    for (const id of next) ctx.detached.delete(id);
    bound.current = next;
    for (const listener of ctx.listeners) listener();
  }, [props.saved, ctx]);
  function openHint(v: EditorView, pos?: number) {
    if (v.composing || !v.editable || latest.current.readOnly) return;
    closeCheck();
    setReplaced(null);
    if (
      pos == null &&
      !v.hasFocus() &&
      v.state.selection.empty &&
      v.state.selection.from === 1
    ) {
      const first = v.dom.querySelector<HTMLElement>("[data-jr-word]");
      if (first) pos = Number(first.dataset.jrWord);
    }
    setHint({ snapshot: v.state, target: targetAt(v.state, pos) });
  }
  useLayoutEffect(() => {
    if (
      hint &&
      (readOnly ||
        !view.current ||
        !matchesSnapshot(view.current, hint.snapshot))
    )
      setHint(null);
  }, [hint, state, readOnly]);
  useLayoutEffect(() => {
    if (!replaced) return;
    const timeout = setTimeout(() => setReplaced(null), 5000);
    return () => clearTimeout(timeout);
  }, [replaced]);
  function cancelUpload() {
    active.current?.controller.abort();
    active.current = null;
    status(null);
    onBusy(false);
  }
  async function insert(files: FileList | File[] | null, at?: number) {
    const v = view.current;
    if (!files?.length || active.current || !v || ctx.readOnly()) return;
    if (files.length > 1) {
      status({ message: "每次请选择一个文件。" });
      return;
    }
    const file = files[0];
    try {
      validateSize(v.state.doc, file);
    } catch (error) {
      status({
        message: error instanceof Error ? error.message : "请选择支持的文件。",
        file,
      });
      return;
    }
    const pending = {
      controller: new AbortController(),
      pos: at ?? v.state.selection.to,
    };
    active.current = pending;
    onBusy(true);
    status({ name: file.name });
    try {
      const info = await api.upload(date, file, pending.controller.signal);
      if (view.current !== v || active.current !== pending || ctx.readOnly())
        return;
      ctx.assets.set(info.id, info);
      const node = nodes.asset.create({
        id: info.id,
        caption: "",
        bytes: info.size,
      });
      const tr = v.state.tr;
      tr.replaceRangeWith(pending.pos, pending.pos, node);
      if (!tr.docChanged) throw Error();
      if (tr.doc.lastChild?.type === nodes.asset)
        tr.insert(tr.doc.content.size, nodes.paragraph.create());
      // Leave the caret after the new block, keeping consecutive uploads in order.
      if (v.state.selection.to === pending.pos || at != null) {
        tr.doc.descendants((child, pos) => {
          if (child.type === nodes.asset && child.attrs.id === info.id) {
            tr.setSelection(
              TextSelection.near(tr.doc.resolve(pos + child.nodeSize)),
            );
          }
        });
      }
      v.dispatch(tr.scrollIntoView());
      v.focus();
      status(null);
    } catch (error) {
      if (view.current !== v || active.current !== pending) return;
      if (error instanceof JournalError && error.status === 401) {
        onLock();
        return;
      }
      const invalid =
        error instanceof JournalError &&
        [400, 403, 413, 415, 422].includes(error.status);
      status({
        message: invalid
          ? "文件未通过检查，请确认文件格式、大小和可用空间。"
          : "上传失败，正文已保留。请检查网络后重试。",
        file,
        retry: !invalid,
      });
    } finally {
      if (active.current === pending) {
        active.current = null;
        onBusy(false);
      }
    }
  }
  useLayoutEffect(() => {
    const instance = new EditorView(mount.current!, {
      state: EditorState.create({
        doc: restore(draft)!,
        plugins: [
          history(),
          ...(mobile ? [plainEditing] : []),
          wordHints(openHint),
          keymap(
            mobile
              ? {
                  "Mod-z": undo,
                  "Shift-Mod-z": redo,
                  "Mod-y": redo,
                  "Mod-b": () => true,
                  "Mod-i": () => true,
                  "Mod-u": () => true,
                  "Shift-Enter": baseKeymap.Enter,
                }
              : keys,
          ),
          keymap(baseKeymap),
        ],
      }),
      nodeViews: { asset: mediaView(ctx) },
      editable: () => !ctx.readOnly(),
      handlePaste(v, event) {
        if (mobile) {
          const text = event.clipboardData?.getData("text/plain");
          if (text) {
            const blocks = text
              .split(/\r\n?|\n/)
              .map((line) =>
                nodes.paragraph.create(null, line ? schema.text(line) : null),
              );
            v.dispatch(
              v.state.tr
                .replaceSelection(new Slice(Fragment.fromArray(blocks), 1, 1))
                .scrollIntoView(),
            );
          }
          return true;
        }
        const files = event.clipboardData?.files;
        if (!files?.length) return false;
        insert(files);
        return true;
      },
      handleDrop(v, event) {
        if (mobile) return true;
        if (!event.dataTransfer?.files.length) return false;
        const position = v.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        insert(event.dataTransfer.files, position?.pos);
        return true;
      },
      attributes: {
        role: "textbox",
        "aria-label": "日记正文",
        "aria-multiline": "true",
        "aria-placeholder": "What stayed with you today?",
        lang: "en",
        spellcheck: "false",
        autocapitalize: "sentences",
      },
      dispatchTransaction(this: EditorView, tr) {
        if (tr.docChanged && ctx.readOnly()) return;
        const next = this.state.apply(tr);
        if (tr.docChanged) setReplaced(null);
        if (active.current)
          active.current.pos = tr.mapping.map(active.current.pos, -1);
        this.updateState(next);
        update(next);
        if (tr.docChanged) {
          const assets: Draft["assets"] = [];
          next.doc.descendants((node) => {
            if (node.type === nodes.asset) {
              const info = ctx.assets.get(node.attrs.id);
              if (info) assets.push(info);
            }
          });
          latest.current.onEdit({
            body: plain(next.doc),
            format: next.doc.toJSON(),
            assets,
          });
        }
      },
    });
    view.current = instance;
    area.current = instance.dom;
    update(instance.state);
    return () => {
      active.current?.controller.abort();
      active.current = null;
      area.current = null;
      view.current = null;
      instance.destroy();
    };
  }, []);
  useLayoutEffect(() => {
    view.current?.setProps({ editable: () => !readOnly });
  }, [readOnly]);
  // Never reset selection or history on a save acknowledgment.
  useLayoutEffect(() => {
    const instance = view.current;
    const incoming = restore(draft);
    if (instance && incoming && !instance.state.doc.eq(incoming)) {
      const next = EditorState.create({
        doc: incoming,
        plugins: instance.state.plugins,
      });
      instance.updateState(next);
      update(next);
    }
  }, [draft.body, draft.format]);
  function run(cmd: Command) {
    const v = view.current;
    if (!v || readOnly) return;
    cmd(v.state, v.dispatch, v);
    v.focus();
  }
  function btn(
    Icon: typeof BoldOutlined,
    label: string,
    cmd: Command,
    active?: boolean | null,
    shortcut?: string | null,
    kind = "",
    disabled = false,
  ) {
    return (
      <button
        type="button"
        key={label}
        title={label + (shortcut ? "  " + mod + shortcut : "")}
        aria-label={label}
        aria-pressed={active ?? undefined}
        className={"tool " + kind}
        disabled={disabled || readOnly}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run(cmd)}
      >
        <Icon />
      </button>
    );
  }
  const block =
    state?.selection.$from.parent.type === nodes.heading
      ? "heading"
      : "paragraph";
  return (
    <>
      <div className="format-bar" role="group" aria-label="正文格式">
        {!mobile && (
          <>
            <label className="type-pick">
              <select
                aria-label="段落样式"
                value={block}
                disabled={readOnly || (!!state && !!listAt(state))}
                onChange={(e) => run(setBlockType(nodes[e.target.value]))}
              >
                <option value="paragraph">正文</option>
                <option value="heading">小标题</option>
              </select>
              <DownOutlined />
            </label>
            <i className="rule" />
            {tools.map(([icon, label, name, shortcut]) =>
              btn(
                icon,
                label,
                toggleMark(marks[name]),
                !!state && activeMark(state, marks[name]),
                shortcut,
                name,
              ),
            )}
            <i className="rule" />
            {btn(
              UnorderedListOutlined,
              "项目列表",
              listCommand(nodes.bullet_list),
              state && listAt(state)?.type === nodes.bullet_list,
              null,
              "",
              block === "heading",
            )}
            {btn(
              OrderedListOutlined,
              "编号列表",
              listCommand(nodes.ordered_list),
              state && listAt(state)?.type === nodes.ordered_list,
              null,
              "",
              block === "heading",
            )}
            <i className="rule" />
            <input
              ref={picture}
              type="file"
              hidden
              aria-label="选择图片"
              accept={images}
              onChange={(e) => {
                insert(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={fileButton}
              type="file"
              hidden
              aria-label="选择附件"
              accept={documents}
              onChange={(e) => {
                insert(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              title="插入图片 · JPG / PNG / WebP，最多 10 MB"
              aria-label="插入图片"
              className="tool"
              disabled={readOnly || !!upload?.name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => picture.current?.click()}
            >
              <PictureOutlined />
            </button>
            <button
              type="button"
              title="添加附件 · PDF / TXT / MD / DOCX / XLSX / PPTX，最多 20 MB"
              aria-label="添加附件"
              className="tool"
              disabled={readOnly || !!upload?.name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => fileButton.current?.click()}
            >
              <PaperClipOutlined />
            </button>
            <i className="rule" />
          </>
        )}
        <span className="jr-ai-tools">
          <button
            type="button"
            aria-haspopup="dialog"
            className="tool jr-hint-open"
            title="点带虚线的中文，或选中一个词后获取用词建议"
            disabled={readOnly || !state}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (view.current) openHint(view.current);
            }}
          >
            <EditOutlined aria-hidden />
            AI 用词
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={checking}
            className="tool jr-check-open"
            title="检查语法、拼写和格式，先预览发送范围"
            disabled={checkDisabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!view.current || view.current.composing) return;
              setHint(null);
              setReplaced(null);
              setChecking(!checking);
            }}
          >
            <FileDoneOutlined aria-hidden />
            AI 检查
          </button>
        </span>
        <div className="grow" />
        <span className="jr-edit-history">
          {btn(
            UndoOutlined,
            "撤销",
            undo,
            undefined,
            "Z",
            "",
            !state || !undo(state),
          )}
          {btn(
            RedoOutlined,
            "重做",
            redo,
            undefined,
            "Shift+Z",
            "",
            !state || !redo(state),
          )}
        </span>
      </div>
      {checking && !checkDisabled && state && view.current && (
        <JournalProofread
          view={view.current}
          state={state}
          api={api}
          close={closeCheck}
          onLock={onLock}
        />
      )}
      {hint &&
        !readOnly &&
        view.current &&
        matchesSnapshot(view.current, hint.snapshot) && (
          <JournalSuggestions
            view={view.current}
            session={hint}
            api={api}
            mobile={mobile}
            close={(focus) => {
              setHint(null);
              if (focus) view.current?.focus();
            }}
            onLock={onLock}
            apply={(target, word) => {
              const v = view.current;
              setHint(null);
              if (
                !v ||
                !matchesSnapshot(v, hint.snapshot) ||
                latest.current.readOnly
              )
                return;
              const tr = replacePhrase(v.state, target, word);
              if (!tr) return;
              v.dispatch(tr);
              v.dispatch(closeHistory(v.state.tr));
              v.focus();
              setReplaced(v.state.doc);
            }}
          />
        )}
      {replaced && replaced === state?.doc && !readOnly && (
        <div className="file-status" role="status">
          <span>已替换用词</span>
          <button
            type="button"
            className="jump"
            aria-label="撤销替换"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(undo)}
          >
            撤销
          </button>
        </div>
      )}
      {upload && (
        <div className="file-status" role={upload.message ? "alert" : "status"}>
          {upload.message ? (
            <>
              <span>{upload.message}</span>
              {upload.file && (
                <button
                  className="jump"
                  onClick={() => {
                    if (!upload.file) return;
                    if (upload.retry) {
                      insert([upload.file]);
                      return;
                    }
                    const choose = upload.file.type.startsWith("image/")
                      ? picture
                      : fileButton;
                    choose.current?.click();
                  }}
                >
                  {upload.retry ? "重试" : "重新选择"}
                </button>
              )}
              <button
                className="asset-op"
                aria-label="关闭提示"
                onClick={() => status(null)}
              >
                <CloseOutlined />
              </button>
            </>
          ) : (
            <>
              <span>正在上传 {upload.name}…</span>
              <button className="jump" onClick={cancelUpload}>
                取消上传
              </button>
            </>
          )}
        </div>
      )}
      <div
        className="writing-scroll"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            onSave();
          }
        }}
      >
        <div className="paper-column">
          {children}
          <div
            ref={mount}
            className={
              "rich-area" +
              (!draft.body &&
              block === "paragraph" &&
              state &&
              !listAt(state) &&
              state.doc.childCount === 1
                ? " is-empty"
                : "")
            }
          />
        </div>
      </div>
    </>
  );
}
