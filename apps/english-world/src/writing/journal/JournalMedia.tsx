import { useSyncExternalStore, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  CloseOutlined,
  DownloadOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  FileTextOutlined,
  FileExcelOutlined,
  FilePptOutlined,
  DeleteOutlined,
  ExpandOutlined,
  PaperClipOutlined,
} from "@ant-design/icons";

import type { Node as DocNode, NodeSpec } from "prosemirror-model";
import type { NodeViewConstructor } from "prosemirror-view";
import { JournalError, type JournalAsset } from "./journalApi";

const MB = 1024 * 1024;
const imageTypes = ["jpeg", "jpg", "png", "webp"];
const docTypes = ["pdf", "txt", "md", "docx", "xlsx", "pptx"];
export const images = imageTypes.map((k) => "." + k).join(",");
export const documents = docTypes.map((k) => "." + k).join(",");
const ext = (file: { name: string }) =>
  file.name.split(".").pop()!.toLowerCase();
const size = (n: number) =>
  n >= MB
    ? (n / MB).toFixed(1) + " MB"
    : Math.max(1, Math.ceil(n / 1024)) + " KB";
export type MediaContext = {
  assets: Map<string, JournalAsset>;
  detached: Set<string>;
  listeners: Set<() => void>;
  read: (id: string, signal: AbortSignal, preview?: boolean) => Promise<Blob>;
  lock: () => void;
  readOnly: () => boolean;
};
export const mediaSpec: NodeSpec = {
  group: "block",
  atom: true,
  selectable: true,
  isolating: true,
  attrs: {
    id: { validate: "string" },
    caption: { default: "", validate: "string" },
    bytes: { default: 0, validate: "number" },
  },
  // Do not put object data, tokenized URLs or filenames on the clipboard.
  toDOM: () => ["p", "[附件]"],
};
export function validateSize(doc: DocNode, file: File) {
  let count = 0,
    total = file.size;
  doc.descendants((n) => {
    if (n.type.name === "asset") {
      count++;
      total += n.attrs.bytes;
    }
  });
  if (count >= 9 || total > 50 * MB)
    throw Error("每篇最多 9 个附件，合计不超过 50 MB。请移除部分附件再试。");

  const suffix = ext(file),
    image = imageTypes.includes(suffix);
  if (!file.size) throw Error("这个文件是空的，请重新选择。");
  if (!image && !docTypes.includes(suffix))
    throw Error(
      ["heic", "heif"].includes(suffix)
        ? "请将这张照片导出为 JPEG 或 PNG 后再添加。"
        : "暂不支持这种格式。可添加 JPG、PNG、WebP、PDF、TXT、MD、DOCX、XLSX 或 PPTX。",
    );
  if (file.size > (image ? 10 : 20) * MB)
    throw Error(
      image
        ? "图片超过 10 MB，请先压缩。"
        : "文件超过 20 MB，请换个小一点的文件。",
    );
}
const icons: Record<string, typeof FilePdfOutlined> = {
  pdf: FilePdfOutlined,
  docx: FileWordOutlined,
  xlsx: FileExcelOutlined,
  pptx: FilePptOutlined,
};

type PreviewProps = {
  ctx: MediaContext;
  id: string;
  caption: string;
  change: (caption: string) => void;
  remove: () => void;
};
function Preview({ ctx, id, caption, change, remove }: PreviewProps) {
  const file = ctx.assets.get(id);
  const detached = useSyncExternalStore(
    (listener) => {
      ctx.listeners.add(listener);
      return () => {
        ctx.listeners.delete(listener);
      };
    },
    () => ctx.detached.has(id),
  );
  const [full, setFull] = useState<string>();
  const [url, setUrl] = useState<string>();
  const [attempt, retry] = useState(0);
  const [error, failed] = useState(false);
  const [downloading, setBusy] = useState(false);
  const modal = useRef<HTMLDialogElement>(null),
    confirm = useRef<HTMLDialogElement>(null);
  const type = file ? ext(file) : "";
  const photo =
    !!file &&
    imageTypes.includes(type) &&
    ["image/jpeg", "image/webp", "image/png"].includes(file.type);
  const request = useRef<AbortController | null>(null);
  function fail(reason: unknown) {
    if (reason instanceof JournalError && reason.status === 401) ctx.lock();
    else failed(true);
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    let current: string | undefined;
    if (detached) {
      setUrl(undefined);
      failed(false);
      return;
    }
    if (photo)
      ctx
        .read(id, signal, true)
        .then((blob) => {
          if (signal.aborted) return;
          current = URL.createObjectURL(blob);
          setUrl(current);
        })
        .catch((reason) => {
          if (!signal.aborted) fail(reason);
        });
    return () => {
      controller.abort();
      if (current) URL.revokeObjectURL(current);
    };
  }, [ctx, id, attempt, photo, detached]);
  useEffect(
    () => () => {
      if (full) URL.revokeObjectURL(full);
    },
    [full],
  );
  async function expand() {
    modal.current?.showModal();
    const signal = request.current?.signal;
    if (!signal || signal.aborted || full) return;
    try {
      const blob = await ctx.read(id, signal);
      if (!signal.aborted && modal.current?.open)
        setFull(URL.createObjectURL(blob));
    } catch (reason) {
      if (
        !signal.aborted &&
        reason instanceof JournalError &&
        reason.status === 401
      )
        ctx.lock();
    }
  }
  async function downloadFile() {
    const signal = request.current?.signal;
    if (!file || !signal || downloading) return;
    setBusy(true);
    try {
      const data = await ctx.read(id, signal);
      if (signal.aborted) return;
      const local = URL.createObjectURL(
        new Blob([data], { type: "application/octet-stream" }),
      );
      const link = document.createElement("a");
      link.download = file.name;
      link.href = local;
      link.click();
      setTimeout(() => URL.revokeObjectURL(local), 1000);
    } catch (reason) {
      if (!signal.aborted) fail(reason);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  const Icon = icons[type] || FileTextOutlined;
  const download = (
    <button
      type="button"
      className="asset-op"
      disabled={downloading}
      onClick={downloadFile}
      title="下载"
      aria-label={"下载 " + file?.name}
    >
      <DownloadOutlined />
    </button>
  );
  const del = (
    <button
      type="button"
      className="asset-op remove"
      title="移除附件"
      aria-label={"移除 " + (file?.name || "附件")}
      onClick={() => {
        if (!ctx.readOnly()) confirm.current?.showModal();
      }}
    >
      <DeleteOutlined />
    </button>
  );
  return (
    <>
      {detached ? (
        <div role="status" className="file-line">
          日记保存后恢复附件预览。{del}
        </div>
      ) : photo && !url && !error ? (
        <div role="status" className="file-line">
          正在读取附件…
        </div>
      ) : !file || error ? (
        <div className="file-line" role="status">
          <PaperClipOutlined />
          暂时无法读取附件
          <button
            className="jump"
            onClick={() => {
              failed(false);
              setUrl(undefined);
              retry((n) => n + 1);
            }}
          >
            重试
          </button>
          {del}
        </div>
      ) : photo ? (
        <figure className="photo">
          <button
            className="picture"
            type="button"
            aria-label="查看大图"
            onClick={expand}
          >
            <img
              onError={() => failed(true)}
              src={url}
              draggable="false"
              alt={caption || file.name}
            />
            <ExpandOutlined />
          </button>
          <figcaption>
            <input
              aria-label="图片说明"
              name="caption"
              maxLength={120}
              autoComplete="off"
              value={caption}
              placeholder="添加图片说明…"
              onChange={(e) => change(e.target.value)}
            />
            {download}
            {del}
          </figcaption>
          <dialog
            className="viewer"
            ref={modal}
            onClose={() => setFull(undefined)}
            aria-label="图片预览"
          >
            <div>
              <span>{caption || file.name}</span>
              {download}
              <button
                type="button"
                className="asset-op"
                aria-label="关闭图片预览"
                onClick={() => modal.current?.close()}
              >
                <CloseOutlined />
              </button>
            </div>
            <img src={full ?? url} alt={caption || file.name} />
          </dialog>
        </figure>
      ) : (
        <div className="file-line">
          <Icon className={"file-icon f-" + type} />
          <div className="file-name">
            <strong title={file.name}>{file.name}</strong>
            <small>
              {type.toUpperCase()} · {size(file.size)}
            </small>
          </div>
          {download}
          {del}
        </div>
      )}
      <dialog className="jr-confirm" ref={confirm} aria-label="移除附件">
        <h2>从这篇日记移除附件？</h2>
        <p>{file?.name || "附件"} 将从正文中移除。其他文字和附件会保留。</p>
        <div>
          <button className="jr-btn" onClick={() => confirm.current?.close()}>
            取消
          </button>
          <button
            className="jr-btn danger"
            onClick={() => {
              confirm.current?.close();
              remove();
            }}
          >
            确认移除
          </button>
        </div>
      </dialog>
    </>
  );
}
export const mediaView =
  (ctx: MediaContext): NodeViewConstructor =>
  (initial, view, pos) => {
    const dom = document.createElement("div");
    dom.className = "journal-asset";
    dom.contentEditable = "false";
    const root = createRoot(dom);
    function render(node: DocNode) {
      const update = (caption?: string) => {
        if (ctx.readOnly() || view.isDestroyed) return;
        const offset = pos();
        if (
          offset == null ||
          view.state.doc.nodeAt(offset)?.attrs.id !== node.attrs.id
        )
          return;
        const tr = view.state.tr;
        if (caption === undefined) tr.delete(offset, offset + node.nodeSize);
        else tr.setNodeMarkup(offset, null, { ...node.attrs, caption });
        view.dispatch(tr);
      };
      root.render(
        <Preview
          ctx={ctx}
          id={node.attrs.id}
          caption={node.attrs.caption}
          change={update}
          remove={() => update()}
        />,
      );
    }
    render(initial);
    return {
      dom,
      stopEvent: () => true,
      ignoreMutation: () => true,
      update(node) {
        if (node.type !== initial.type || node.attrs.id !== initial.attrs.id)
          return false;
        render(node);
        return true;
      },
      destroy() {
        queueMicrotask(() => root.unmount());
      },
    };
  };
