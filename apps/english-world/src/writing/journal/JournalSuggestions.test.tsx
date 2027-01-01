import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { EditorView } from "prosemirror-view";
import { EditorState, TextSelection } from "prosemirror-state";
import JournalEditor, { restore } from "./JournalEditor";
import {
  currentPhrase,
  replacePhrase,
  targetAt,
  wordHints,
} from "./journalHints";
import { journalApi, type Draft } from "./journalApi";

vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));
// jsdom has no layout engine. ProseMirror measures the cursor on undo.
const measurements = ["getClientRects", "getBoundingClientRect"] as const;
const missing = measurements.filter((method) => !(method in Range.prototype));
beforeAll(() => {
  for (const method of missing)
    Object.defineProperty(Range.prototype, method, {
      configurable: true,
      value: () => (method === "getClientRects" ? [] : new DOMRect()),
    });
});
afterAll(() => {
  for (const method of missing) Reflect.deleteProperty(Range.prototype, method);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const examples = [
  { word: "winding", meaning: "蜿蜒的", reason: "形容道路弯曲的形状。" },
  { word: "twisty", meaning: "弯道很多的", reason: "在口语里更常见。" },
];
const response = (suggestions = examples) =>
  Response.json({ code: 200, data: { suggestions } });
function editor(
  body = "Before. The road was 曲折. After.\nThis trip was full of 曲折.",
) {
  const draft: Draft = {
    body,
    title: "Not for AI",
    assets: [{ id: "note", name: "private.txt", type: "text/plain", size: 4 }],
  };
  const edits = vi.fn(),
    lock = vi.fn();
  const props = {
    draft,
    saved: draft,
    date: "2026-06-01",
    area: { current: null },
    onEdit: edits,
    onLock: lock,
    onBusy: vi.fn(),
    onSave: vi.fn(),
    readOnly: false,
    api: journalApi(7),
    children: null,
  };
  const ui = render(<JournalEditor {...props} />);
  const word = () => ui.container.querySelector<HTMLElement>(".jr-chinese")!;
  const request = () =>
    fireEvent.click(screen.getByRole("button", { name: "获取建议" }));
  const dismiss = () =>
    fireEvent.click(screen.getByRole("button", { name: "关闭用词建议" }));
  return { word, request, dismiss, edits, lock, props, ...ui };
}
it("only sends the exact preview on confirmation and replaces just one duplicate", async () => {
  const network = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => response(),
  );
  vi.stubGlobal("fetch", network);
  const { word, request, edits } = editor();
  fireEvent.click(word());
  expect(screen.getByRole("dialog").querySelector("mark")?.textContent).toBe(
    "曲折",
  );
  expect(screen.getByRole("dialog").textContent).not.toMatch(
    /Before|After|private|Not for AI|trip/,
  );
  fireEvent.click(screen.getByText("取消"));
  expect(network).not.toHaveBeenCalled();
  fireEvent.click(word());
  request();
  const candidate = await screen.findByText("蜿蜒的");
  expect(network).toHaveBeenCalledTimes(1);
  const [url, init] = network.mock.calls[0];
  expect(url).toBe("/api/writing/journal/suggestions");
  expect(init).toMatchObject({
    cache: "no-store",
    method: "POST",
    redirect: "error",
    credentials: "include",
    headers: { "X-Requested-With": "journal/7" },
  });
  expect(JSON.parse(String(init.body))).toEqual({
    sentence: "The road was 曲折.",
    start: 13,
    end: 15,
  });
  expect(edits).not.toHaveBeenCalled();
  fireEvent.click(candidate);
  expect(edits.mock.calls[edits.mock.calls.length - 1]?.[0].body).toBe(
    "Before. The road was winding. After.\nThis trip was full of 曲折.",
  );
  fireEvent.click(screen.getByLabelText("撤销替换"));
  expect(edits.mock.calls[edits.mock.calls.length - 1]?.[0].body).toBe(
    "Before. The road was 曲折. After.\nThis trip was full of 曲折.",
  );
  expect(network).toHaveBeenCalledTimes(1);
});
it("previews the whole-body warning, asks again after failure and does not auto-apply", async () => {
  const network = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(response([]));
  vi.stubGlobal("fetch", network);
  const { word, request, edits } = editor("The road was 曲折.");
  fireEvent.click(word());
  expect(screen.getByText(/全部正文/)).toBeTruthy();
  request();
  fireEvent.click(await screen.findByText("重试"));
  expect(network).toHaveBeenCalledTimes(1);
  request();
  await screen.findByText(/没有更合适/);
  expect(network).toHaveBeenCalledTimes(2);
  expect(edits).not.toHaveBeenCalled();
});
it.each(["close", "replace", "readOnly", "unmount"])(
  "discards a late response after %s",
  async (action) => {
    let resolve!: (r: Response) => void;
    const network = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal("fetch", network);
    const { word, request, dismiss, edits, props, rerender, unmount } =
      editor();
    fireEvent.click(word());
    request();
    if (action === "close") dismiss();
    if (action === "replace")
      rerender(
        <JournalEditor {...props} draft={{ body: "New text", title: "" }} />,
      );
    if (action === "readOnly") rerender(<JournalEditor {...props} readOnly />);
    if (action === "unmount") unmount();
    expect(network.mock.calls[0][1].signal?.aborted).toBe(true);
    await act(async () => resolve(response()));
    expect(screen.queryByText("蜿蜒的")).toBeNull();
    expect(edits).not.toHaveBeenCalled();
  },
);
it("locks the editor on an identity mismatch", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 401 })),
  );
  const { word, request, lock } = editor();
  fireEvent.click(word());
  request();
  await waitFor(() => expect(lock).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("keeps decimal dates and emoji intact but excludes nearby sentences and hard breaks", () => {
  const text = "Skip。 🌱 2027.01.01 was 曲折! Keep.";
  const i = text.indexOf("曲折");
  const { sentence, start, end } = currentPhrase(text, i, i)!.input;
  expect(sentence).toBe("🌱 2027.01.01 was 曲折!");
  expect(sentence.slice(start, end)).toBe("曲折");
  for (const p of [
    ".",
    "…",
    "．",
    "｡",
    "﹒",
    "﹖",
    "﹗",
    "?",
    "!",
    "。",
    "！",
    "？",
    "\n",
    "\u2028",
  ]) {
    const value = "Keep" + p + " road";
    expect(currentPhrase(value, 0, value.length)).toBeUndefined();
    expect(
      currentPhrase(value, value.length, value.length)?.input.sentence,
    ).toBe("road");
  }
  expect(currentPhrase("a".repeat(401), 0, 1)).toBeUndefined();
  expect(currentPhrase("a".repeat(61), 0, 61)).toBeUndefined();
  expect(currentPhrase("x\tfoo", 2, 5)).toBeUndefined();
});
it("maps English selections through inline formatting and preserves the selected mark", () => {
  const text = "I was very tired.";
  const doc = restore({
    title: "",
    body: text,
    format: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "I was " },
            { type: "text", marks: [{ type: "strong" }], text: "very tired" },
            { type: "text", text: "." },
          ],
        },
      ],
    },
  })!;
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, 7, 17),
  });
  const target = targetAt(state)!;
  expect(target.input).toEqual({ sentence: text, start: 6, end: 16 });
  const tr = replacePhrase(state, target, "exhausted")!;
  expect(tr.doc.textContent).toBe("I was exhausted.");
  expect(tr.doc.child(0).child(1).marks[0].type.name).toBe("strong");
  expect(tr.selection.from).toBe(16);
});

it("opens the tapped Chinese word even when touch selectionchange is still pending", () => {
  const doc = restore({ body: "Very tired. The road was 曲折.", title: "" })!;
  const open = vi.fn();
  const view = new EditorView(document.body, {
    state: EditorState.create({
      doc,
      selection: TextSelection.create(doc, 1, 11),
      plugins: [wordHints(open)],
    }),
  });
  try {
    document.getSelection()?.removeAllRanges();
    expect(view.state.selection.empty).toBe(false);
    fireEvent.click(view.dom.querySelector(".jr-chinese")!);
    expect(open).toHaveBeenCalledTimes(1);
    const pos = open.mock.calls[0][1];
    expect(targetAt(view.state, pos)?.input).toEqual({
      sentence: "The road was 曲折.",
      start: 13,
      end: 15,
    });
    expect(view.state.selection.empty).toBe(true);
  } finally {
    view.destroy();
  }
});
