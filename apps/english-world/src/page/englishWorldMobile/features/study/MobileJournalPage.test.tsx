import "antd-mobile/es/global";
import "@testing-library/jest-dom/vitest";
import { createContext, useContext } from "react";
import { EditorView } from "prosemirror-view";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AccountLock } from "@/contexts/AuthContext";
import type { Entry } from "@/writing/journal/journalApi";
import { MobileJournalPage } from "@/writing/journal/JournalPage";
import { MobileAppShell } from "../../app/MobileAppShell";
import { MobileProtectedRoute } from "../../app/MobileProtectedRoute";
import { MobileToolsPage } from "./MobileToolsPage";

const Lock = createContext<AccountLock | null>(null);
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => {
    const accountLock = useContext(Lock);
    return { user: { id: 7 }, isAuthenticated: !accountLock, accountLock };
  },
}));
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));
vi.mock("../../pwa/PwaUpdateContext", () => ({ PwaUpdatePrompt: () => null }));

function mount() {
  const router = createMemoryRouter(
    [
      {
        path: "/mobile",
        element: (
          <MobileProtectedRoute>
            <MobileAppShell />
          </MobileProtectedRoute>
        ),
        children: [
          { path: "tools", element: <MobileToolsPage /> },
          { path: "tools/journal", element: <MobileJournalPage /> },
        ],
      },
    ],
    { initialEntries: ["/mobile/tools"] },
  );
  const app = (lock: AccountLock | null) => (
    <Lock.Provider value={lock}>
      <RouterProvider router={router} />
    </Lock.Provider>
  );
  const { rerender } = render(app(null));
  fireEvent.click(screen.getByText("英文日记"));
  return { router, lock: (value: AccountLock | null) => rerender(app(value)) };
}

const today = new Date();
const date = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0"),
].join("-");
const format = (body: string) => ({
  type: "doc",
  content: body
    .split("\n")
    .map((text) =>
      text
        ? { type: "paragraph", content: [{ type: "text", text }] }
        : { type: "paragraph" },
    ),
});
let entry: Entry;
const respond = (data: unknown) => Response.json({ code: 200, data });
const api = vi.fn(async (path: string, init: RequestInit) => {
  if (path === "/api/writing/journal") return respond({ entries: [] });
  if (path === "/api/writing/journal/suggestions")
    return respond({
      suggestions: [
        { word: "winding", meaning: "蜿蜒的", reason: "这里形容道路。" },
      ],
    });
  if (path !== "/api/writing/journal/" + date)
    return new Response(null, { status: 404 });
  if (init.method === "PUT") {
    const data = JSON.parse(String(init.body));
    if (entry.version !== data.version)
      return new Response(null, { status: 409 });
    entry = { ...entry, ...data, version: entry.version + 1 };
  }
  return respond(entry);
});
const writes = () => api.mock.calls.filter(([, req]) => req.method !== "GET");
const body = () => screen.getByRole("textbox", { name: "日记正文" });
async function type(text: string) {
  await act(async () => {
    const p = document.createElement("p");
    p.textContent = text;
    body().replaceChildren(p);
    fireEvent.input(body());
  });
}
beforeEach(() => {
  const text = "A 曲折 road.\n\nA lovely day.";
  entry = {
    date,
    title: "Trip",
    body: text,
    exists: true,
    version: 4,
    format: format(text),
  };
  vi.stubGlobal("fetch", api);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  api.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("continues today's web entry from Tools and saves only ordinary paragraphs after pasting styled text", async () => {
  const { router } = mount();
  await screen.findByText("已保存");
  expect(router.state.location.pathname).toBe("/mobile/tools/journal");
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "加粗" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "插入图片" }),
  ).not.toBeInTheDocument();
  expect(body().querySelectorAll("p")).toHaveLength(3);
  fireEvent.paste(body(), {
    clipboardData: {
      getData: (type: string) =>
        type === "text/plain" ? "From home.\n" : "<b>From home.</b>",
      files: [],
    },
  });
  await waitFor(() => expect(entry.version).toBe(5), { timeout: 2500 });
  const expected = "From home.\nA 曲折 road.\n\nA lovely day.";
  expect(entry).toMatchObject({
    title: "Trip",
    body: expected,
    format: format(expected),
  });
  expect(writes()).toHaveLength(1);
  expect(writes()[0][1].headers).toMatchObject({
    "X-Requested-With": "journal/7",
  });
  await type("New text.");
  fireEvent.click(screen.getByLabelText("返回工具"));
  await screen.findByRole("heading", { name: "学习工具" });
  expect(entry).toMatchObject({
    body: "New text.",
    title: "Trip",
    version: 6,
    format: format("New text."),
  });
});

it.each(["bold", "hard break", "unknown attribute", "attachment"])(
  "keeps an entry with %s entirely read-only on a phone",
  async (kind) => {
    entry.body = "Hello";
    if (kind === "attachment")
      entry.assets = [
        { id: "img", name: "a.png", type: "image/png", size: 123 },
      ];
    entry.format = format("Hello");
    if (kind === "bold")
      entry.format.content = [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Hello", marks: [{ type: "strong" }] },
          ],
        },
      ];
    if (kind === "hard break") {
      entry.body = "Hello\n";
      entry.format.content = [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Hello" }, { type: "hard_break" }],
        },
      ];
    }
    if (kind === "unknown attribute") entry.format.newMetadata = "keep";
    mount();
    await screen.findByText(/请在电脑或 iPad 上编辑/);
    expect(body()).toHaveAttribute("contenteditable", "false");
    expect(screen.getByLabelText("日记标题（可选）")).toHaveAttribute(
      "readonly",
    );
    expect(screen.getByRole("button", { name: "AI 用词" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "删除日记" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "保存" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("返回工具"));
    await screen.findByRole("heading", { name: "学习工具" });
    expect(writes()).toHaveLength(0);
  },
);

it("closes the suggestion on Back before leaving the journal without sending anything", async () => {
  const { router } = mount();
  await screen.findByText("已保存");
  fireEvent.click(screen.getByText("曲折"));
  await screen.findByRole("button", { name: "获取建议" });
  await act(async () => {
    await router.navigate(-1);
  });
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(router.state.location.pathname).toBe("/mobile/tools/journal");
  expect(writes()).toHaveLength(0);
  await act(async () => {
    await router.navigate(-1);
  });
  await screen.findByRole("heading", { name: "学习工具" });
});

it("retains the local draft on a conflict when returning to Tools", async () => {
  mount();
  await screen.findByText("已保存");
  await type("Mobile draft.");
  entry = {
    ...entry,
    body: "New desktop version.",
    version: 5,
    format: format("New desktop version."),
  };
  fireEvent.click(screen.getByLabelText("返回工具"));
  await screen.findByText(/其他页面已保存/);
  expect(body()).toHaveTextContent("Mobile draft.");
  expect(entry.body).toBe("New desktop version.");
  expect(writes()).toHaveLength(1);
});

it("hides the private DOM on account change and recovers the unsaved draft after verification", async () => {
  const { lock } = mount();
  await screen.findByText("已保存");
  await type("Mobile draft.");
  lock("changed");
  expect(screen.getByText("当前登录的账号已变化")).toBeInTheDocument();
  expect(screen.queryByText("Mobile draft.")).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue("Trip")).not.toBeInTheDocument();
  expect(writes()).toHaveLength(0);
  lock(null);
  await screen.findByText("Mobile draft.");
  await waitFor(() => expect(entry.body).toBe("Mobile draft."), {
    timeout: 2500,
  });
});

it("uses only the approved sentence and preserves the other lines, including the blank paragraph", async () => {
  // jsdom has no text-range geometry for the editor's undo/redo scroll.
  vi.spyOn(EditorView.prototype, "coordsAtPos").mockReturnValue({
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  });
  const viewport = Object.assign(new EventTarget(), {
    width: 390,
    height: 844,
    scale: 1,
    offsetTop: 0,
    offsetLeft: 0,
  });
  vi.stubGlobal("visualViewport", viewport);
  mount();
  await screen.findByText("已保存");
  viewport.height = 375;
  act(() => {
    viewport.dispatchEvent(new Event("resize"));
  });
  expect(
    document.querySelector(".mobile-app-shell")?.getAttribute("style"),
  ).toContain("--jr-visible-height: 375px");
  fireEvent.click(screen.getByText("曲折"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveClass("jr-hint-sheet");
  expect(dialog).toHaveStyle({ maxHeight: "363px" });
  expect(dialog).not.toHaveTextContent("A lovely day");
  expect(writes()).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole("button", { name: "获取建议" }));
  const option = await within(dialog).findByRole("button", { name: /winding/ });
  expect(writes()).toHaveLength(1);
  const [path, request] = writes()[0];
  expect(path).toBe("/api/writing/journal/suggestions");
  expect(request.method).toBe("POST");
  expect(JSON.parse(String(request.body))).toEqual({
    sentence: "A 曲折 road.",
    start: 2,
    end: 4,
  });
  fireEvent.click(option);
  expect(body()).toHaveTextContent("A winding road.");
  fireEvent.click(screen.getByLabelText("撤销替换"));
  expect(body()).toHaveTextContent("A 曲折 road.");
  expect(writes()).toHaveLength(1);
  fireEvent.click(screen.getByLabelText("重做"));
  fireEvent.click(screen.getByLabelText("返回工具"));
  await screen.findByRole("heading", { name: "学习工具" });
  const expected = "A winding road.\n\nA lovely day.";
  expect(entry).toMatchObject({
    body: expected,
    format: format(expected),
    title: "Trip",
    version: 5,
  });
  expect(writes()).toHaveLength(2);
});

it("dismisses an unconfirmed whole-diary check on phone Back and account lock", async () => {
  const { router, lock } = mount();
  await screen.findByText("已保存");
  fireEvent.click(screen.getByRole("button", { name: "AI 检查" }));
  fireEvent.click(screen.getByRole("button", { name: "整篇正文" }));
  await act(async () => {
    await router.navigate(-1);
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/mobile/tools/journal");
  fireEvent.click(screen.getByRole("button", { name: "AI 检查" }));
  expect(screen.getByRole("button", { name: "当前句" })).toHaveAttribute("aria-pressed", "true");
  lock({} as AccountLock);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(api.mock.calls.some(([path]) => path.endsWith("/proofread"))).toBe(false);
});
