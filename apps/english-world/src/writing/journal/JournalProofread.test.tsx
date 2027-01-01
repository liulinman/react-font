import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import JournalEditor, { restore } from "./JournalEditor";
import { journalApi, type Draft } from "./journalApi";
import { EditorState } from "prosemirror-state";
import {
  correction,
  paperFor,
  sentenceAt,
  previewError,
} from "./proofreadText";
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
const draftText = "Yesterday,I go for a walk.\n\nWe stoped on the bridge.";
function setup(body = draftText, mobile = false) {
  const draft: Draft = {
    title: "off limits",
    body,
    assets: [{ id: "5", name: "secret.txt", type: "text/plain", size: 4 }],
  };
  const props = {
    draft,
    saved: draft,
    mobile,
    date: "2027-01-01",
    area: { current: null },
    onEdit: vi.fn(),
    onBusy: vi.fn(),
    onLock: vi.fn(),
    onSave: vi.fn(),
    readOnly: false,
    api: journalApi(5),
    children: null,
  };
  const ui = render(<JournalEditor {...props} />);
  const click = (name: string) =>
    fireEvent.click(
      (name === "AI 检查"
        ? screen
        : within(screen.getByRole("dialog"))
      ).getByRole("button", { name }),
    );
  click("AI 检查");
  return { ui, props, click };
}
const makeIssue = (start: number, original: string, replacement: string) => ({
  original,
  replacement,
  start,
  end: start + original.length,
  kind: "grammar",
  reason: "过去时。",
});
const reply = (issues: ReturnType<typeof makeIssue>[] = [], partial = false) =>
  Response.json({ code: 200, data: { issues, partial } });

it("sends only the confirmed preview and resets on reopening", async () => {
  const fetcher = vi.fn<(url: string, req: RequestInit) => Promise<Response>>(
    async () => reply(),
  );
  vi.stubGlobal("fetch", fetcher);
  const { click, props } = setup(draftText, true);
  const preview = () =>
    screen.getByRole("dialog").querySelector("blockquote")?.textContent;
  expect(preview()).toBe("Yesterday,I go for a walk.");
  click("整篇正文");
  expect(preview()).toBe(draftText);
  click("取消");
  click("AI 检查");
  expect(preview()).toBe("Yesterday,I go for a walk.");
  click("整篇正文");
  expect(fetcher).not.toHaveBeenCalled();
  click("发送正文并检查");
  await screen.findByText("没有发现明显问题");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toBe("/api/writing/journal/proofread");
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { "X-Requested-With": "journal/5" },
    body: JSON.stringify({ scope: "body", text: draftText }),
  });
  expect(props.onEdit).not.toHaveBeenCalled();
});

it("keeps repeated text anchored across edits, ignore and undo", async () => {
  const body = "🌿 We go. We go. We go.";
  const start = body.indexOf("go");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      reply([
        makeIssue(start, "go", "went"),
        makeIssue(start + 7, "go", "went"),
        makeIssue(start + 14, "go", "went"),
      ]),
    ),
  );
  const { click, props } = setup(body);
  click("整篇正文");
  click("发送正文并检查");
  await screen.findByText("采纳");
  click("采纳");
  click("忽略");
  click("采纳");
  const edited = () =>
    props.onEdit.mock.calls[props.onEdit.mock.calls.length - 1]?.[0].body;
  expect(edited()).toBe("🌿 We went. We go. We went.");
  click("撤销");
  expect(edited()).toBe("🌿 We went. We go. We go.");
  click("撤销");
  expect(edited()).toBe(body);
  expect(screen.getByRole("dialog").textContent).toContain("还有 2 处待看");
});

it("requires selecting the whole entry again after a failed request", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  const { click, props } = setup();
  click("整篇正文");
  click("发送正文并检查");
  await screen.findByText("重新预览");
  click("重新预览");
  expect(
    screen.getByRole("button", { name: "当前句" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    screen.getByRole("dialog").querySelector("blockquote")?.textContent,
  ).toBe("Yesterday,I go for a walk.");
  expect(screen.queryByText("发送正文并检查")).toBeNull();
  click("取消");
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(props.onEdit).not.toHaveBeenCalled();
});

it("does not retry on preview, cancel or stale completion", async () => {
  let resolve!: (value: Response) => void;
  const network = vi
    .fn<(url: string, req: RequestInit) => Promise<Response>>(
      async () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    )
    .mockRejectedValueOnce(new Error("oops"));
  vi.stubGlobal("fetch", network);
  const { click, props, ui } = setup();
  click("发送本句并检查");
  await screen.findByText("重新预览");
  click("重新预览");
  expect(network).toHaveBeenCalledTimes(1);
  click("发送本句并检查");
  expect(JSON.parse(network.mock.calls[1][1].body as string)).toEqual({
    scope: "sentence",
    text: "Yesterday,I go for a walk.",
  });
  ui.rerender(
    <JournalEditor {...props} draft={{ ...props.draft, body: "Different." }} />,
  );
  await waitFor(() =>
    expect(network.mock.calls[1][1].signal?.aborted).toBe(true),
  );
  await act(async () => resolve(reply([makeIssue(12, "go", "went")])));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(props.onEdit).not.toHaveBeenCalled();
});

it("maps hard breaks, decimal numbers and excludes non-body nodes", () => {
  const doc = restore({
    body: "Title\nHi.\nIt is 1.2. Next.",
    title: "private",
    format: {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "Title" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hi." },
            { type: "hard_break" },
            { type: "text", text: "It is 1.2. Next." },
          ],
        },
      ],
    },
  })!;
  const paper = paperFor(doc);
  expect(paper.text).toBe("Hi.\nIt is 1.2. Next.");
  expect(
    sentenceAt(paper, doc.content.size - 1, doc.content.size - 1)?.text,
  ).toBe("Next.");
  expect(sentenceAt(paper, 1, 1)).toBeUndefined();
  expect(paper.sentences.map((s) => s.text)).toEqual([
    "Hi.",
    "It is 1.2.",
    "Next.",
  ]);
});

it("rejects invalid ranges, overlapping edits, cross-line changes and unsafe model output", async () => {
  const request = { scope: "body" as const, text: "We go.\nWe go." };
  const good = makeIssue(3, "go", "went");
  for (const issues of [
    [good, good],
    [{ ...good, start: 2 }],
    [makeIssue(0, "You", "I")],
    [makeIssue(5, ".\nW", "x")],
    [{ ...good, replacement: "<img>" }],
    [{ ...good, reason: "\ud800" }],
    [{ ...good, end: 12 }],
    [{ ...good, kind: "other" }],
  ]) {
    vi.stubGlobal("fetch", async () => reply(issues));
    await expect(
      journalApi(10).proofread(request, new AbortController().signal),
    ).rejects.toMatchObject({ status: 502 });
  }
});

it("guards empty, excessive and malformed previews without modifying valid newlines", () => {
  expect(previewError("", false)).toBeTruthy();
  expect(previewError("a".repeat(401), false)).toBeTruthy();
  expect(previewError("a".repeat(20001), true)).toBeTruthy();
  expect(previewError("a\nb", false)).toBeTruthy();
  expect(previewError("a\n\nb", true)).toBeUndefined();
  expect(previewError("\ud800\n\udc00", true)).toBeTruthy();
  expect(previewError("a".repeat(20000), true)).toBeUndefined();
});

it("does not flatten mixed styles, and supports a marked replacement and a deletion", () => {
  const doc = restore({
    body: "go go",
    title: "",
    format: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "go ", marks: [{ type: "strong" }] },
            { type: "text", text: "go" },
          ],
        },
      ],
    },
  })!;
  const paper = paperFor(doc);
  const state = EditorState.create({ doc });
  const change = (start: number, original: string, replacement: string) =>
    correction(state, paper, {
      ...makeIssue(start, original, replacement),
      kind: "grammar",
    });
  expect(change(0, "go go", "went")).toBeUndefined();
  expect(
    change(0, "go", "went")?.doc.firstChild?.firstChild?.marks[0].type.name,
  ).toBe("strong");
  expect(change(3, "go", "")?.doc.textContent).toBe("go ");
});
it("does not keep reviewing a conflicted draft and locks on authentication loss", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", fetcher);
  const { click, props, ui } = setup();
  click("发送本句并检查");
  await waitFor(() => expect(props.onLock).toHaveBeenCalledTimes(1));
  ui.rerender(<JournalEditor {...props} conflict />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    screen.getByRole("button", { name: "AI 检查" }).hasAttribute("disabled"),
  ).toBe(true);
  expect(props.onEdit).not.toHaveBeenCalled();
});
