import { createContext, useContext } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AccountLock } from "@/contexts/AuthContext";
import type { Entry } from "./journalApi";
import JournalPage from "./JournalPage";

const Account = createContext(3);
const SessionLock = createContext<AccountLock | null>(null);
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: useContext(Account) },
    accountLock: useContext(SessionLock),
  }),
}));
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));

function mount() {
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <>
          <Link to="/home">退出日记</Link>
          <JournalPage />
        </>
      ),
    },
    { path: "/home", element: <span>主页</span> },
  ]);
  const result = render(<RouterProvider router={router} />);
  return { router, ...result };
}
const entries = new Map<string, Entry>();
const format = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const day = format(new Date());
const area = () => screen.getByRole("textbox", { name: "日记正文" });
const text = () =>
  Array.from(area().querySelectorAll("p"), (p) => p.textContent).join("\n");
const write = async (value: string) => {
  // Simulate browser edits. ProseMirror watches DOM changes with a MutationObserver.
  await act(async () => {
    const elements = value.split("\n").map((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    });
    area().replaceChildren(...elements);
    fireEvent.input(area());
  });
};
function reply(data: unknown) {
  return Response.json({ code: 200, data });
}

const server = vi.fn(async (url: string, init: RequestInit) => {
  const endpoint = new URL(url, "http://local");
  const date = endpoint.pathname.split("/").pop()!;
  if (date === "journal")
    return reply({
      entries: [...entries.values()]
        .filter((e) => e.exists)
        .map(({ date, title, version }) => ({ date, title, version })),
    });
  const entry = entries.get(date) ?? {
    date,
    title: "",
    body: "",
    version: 0,
    exists: false,
  };
  if (init.method === "GET") return reply(entry);
  const deletion = init.method === "DELETE";
  const params = deletion
    ? {
        version: Number(endpoint.searchParams.get("version")),
        title: "",
        body: "",
      }
    : JSON.parse(String(init.body));
  if (params.version !== entry.version)
    return new Response(null, { status: 409 });
  const next = {
    ...params,
    date,
    version: entry.version + 1,
    exists: !deletion,
  };
  entries.set(date, next);
  return reply(next);
});

beforeEach(() => {
  vi.stubGlobal("fetch", server);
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
  entries.clear();
  server.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("writes no empty records, saves mixed lines by local day, and restores history", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  expect(entries.size).toBe(0);
  await write("Hello.\n今天有风。");
  await screen.findByText("已保存", {}, { timeout: 2500 });
  expect(entries.get(day)).toMatchObject({
    body: "Hello.\n今天有风。",
    version: 1,
    title: "",
  });
  expect(screen.getByText(/星期.的日记/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("前一天"));
  await screen.findByText("回到今天");
  expect(text()).toEqual("");
  await write("A day earlier");
  fireEvent.click(screen.getByText("回到今天"));
  await waitFor(() => expect(text()).toBe("Hello.\n今天有风。"));
  expect(entries.size).toBe(2);
  expect(
    server.mock.calls.every(
      ([path, init]) =>
        path.startsWith("/api/writing/journal") &&
        (init.headers as Record<string, string>)["X-Requested-With"] ===
          "journal/3" &&
        init.cache === "no-store",
    ),
  ).toBe(true);
});

it("retains unsynced input on failed navigation, then saves before leaving", async () => {
  const { router } = mount();
  await screen.findByText("输入后自动保存");
  await write("Unsynced draft");
  server.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByText("退出日记"));
  await screen.findByText("重试保存");
  expect(router.state.location.pathname).toBe("/");
  expect(text()).toBe("Unsynced draft");
  fireEvent.click(screen.getByText("退出日记"));
  await screen.findByText("主页");
  expect(entries.get(day)?.body).toBe("Unsynced draft");
});

it("waits for the most recent edit when switching days during an older save", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  let release!: () => void;
  server.mockImplementationOnce(async (_, init) => {
    const sent = JSON.parse(String(init.body));
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    const entry = {
      date: day,
      title: "",
      body: "First",
      format: sent.format,
      version: 1,
      exists: true,
    };
    entries.set(day, entry);
    return reply(entry);
  });
  await write("First");
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("保存中");
  await write("First and second");
  fireEvent.click(screen.getByLabelText("前一天"));
  release();
  await screen.findByText("回到今天");
  expect(entries.get(day)).toMatchObject({
    version: 2,
    body: "First and second",
  });
});

it("protects deleted versions and keeps conflicting drafts separate", async () => {
  entries.set(day, {
    date: day,
    title: "An entry",
    body: "Before",
    version: 1,
    exists: true,
  });
  mount();
  await screen.findByText("已保存");
  await write("");
  fireEvent.click(screen.getByLabelText("前一天"));
  await screen.findByText(/清空正文不会删除/);
  expect(entries.get(day)?.body).toBe("Before");
  fireEvent.click(screen.getByLabelText("删除日记"));
  fireEvent.click(await screen.findByText("确认删除"));
  await screen.findByText("输入后自动保存");
  expect(entries.get(day)).toMatchObject({
    version: 2,
    body: "",
    exists: false,
  });
  expect(screen.queryByText("An entry")).toBeNull();
  expect(screen.getByLabelText<HTMLButtonElement>("撤销").disabled).toBe(true);
  entries.set(day, {
    date: day,
    title: "",
    body: "New elsewhere",
    version: 3,
    exists: true,
  });
  await write("My text");
  fireEvent.click(screen.getByText("保存"));
  fireEvent.click(await screen.findByText("查看最新版本"));
  expect(screen.getByText("New elsewhere")).toBeTruthy();
  expect(text()).toBe("My text");
  expect(entries.get(day)?.body).toBe("New elsewhere");
});

it("hides text on session expiry and permits the original account to retry", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  await write("Private");
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  fireEvent.click(screen.getByText("保存"));
  const retry = await screen.findByText("重新验证");
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  fireEvent.click(retry);
  await waitFor(() => expect(text()).toBe("Private"));
});

it("keeps a preview identity failure locked across a late day read and visibility changes", async () => {
  const img = {
    id: "d60c0a1e-0550-4729-9145-a6e1ab959c93",
    type: "image/png",
    name: "image.png",
    size: 17,
  };
  let preview!: (value: Response) => void;
  let read!: (value: Response) => void;
  server
    .mockResolvedValueOnce(
      reply({
        date: day,
        title: "",
        version: 1,
        exists: true,
        body: "Private",
        format: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Private" }] },
            { type: "asset", attrs: { id: img.id, caption: "", bytes: 17 } },
          ],
        },
        assets: [img],
      }),
    )
    .mockResolvedValueOnce(reply({ entries: [] }))
    .mockImplementationOnce(
      () => new Promise((resolve) => { preview = resolve; }),
    );
  mount();
  await waitFor(() => expect(preview).toBeDefined());
  server.mockImplementationOnce(
    () => new Promise((resolve) => { read = resolve; }),
  );
  fireEvent.click(screen.getByLabelText("前一天"));
  await waitFor(() => expect(read).toBeDefined());
  await act(async () => preview(new Response(null, { status: 401 })));
  expect(screen.queryByText("重新验证")).toBeTruthy();
  await act(async () => {
    read(reply({
      date: "2024-02-28",
      title: "",
      body: "Older",
      version: 1,
      exists: true,
    }));
  });
  expect(screen.queryByText("重新验证")).toBeTruthy();
  await act(async () => {
    fireEvent(window, new Event("pagehide"));
    fireEvent(window, new Event("pageshow"));
  });
  expect(screen.queryByText("重新验证")).toBeTruthy();
  fireEvent.click(screen.getByText("重新验证"));
  await screen.findByText("输入后自动保存");
});

it("cancels a day change when the page locks while saving the draft", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  await write("Private draft");
  let finish!: (value: Response) => void;
  server.mockImplementationOnce(
    () => new Promise((resolve) => { finish = resolve; }),
  );
  fireEvent.click(screen.getByLabelText("前一天"));
  await waitFor(() => expect(finish).toBeDefined());
  fireEvent(window, new Event("pagehide"));
  const calls = server.mock.calls.length;
  entries.set(day, {
    date: day,
    title: "",
    body: "Private draft",
    version: 1,
    exists: true,
  });
  await act(async () => finish(reply(entries.get(day))));
  expect(server.mock.calls.length).toBe(calls);
  expect(screen.queryByText("重新验证")).toBeTruthy();
  fireEvent(window, new Event("pageshow"));
  await waitFor(() => expect(text()).toBe("Private draft"));
});

it("allows explicit offline discard without a second read or a lost saved copy", async () => {
  entries.set(day, {
    date: day,
    title: "An entry",
    body: "Original",
    version: 1,
    exists: true,
  });
  mount();
  await screen.findByText("已保存");
  await write("Unsaved");
  server.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("重试保存");
  const previousRequests = server.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "放弃修改" }));
  fireEvent.click(document.querySelector(".jr-confirm .danger")!);
  await screen.findByText("上次同步的版本");
  expect(text()).toBe("Original");
  expect(server.mock.calls).toHaveLength(previousRequests);
});

it("clears the previous account's title, body and pending autosave when the account changes", async () => {
  entries.set(day, {
    date: day,
    title: "Hidden title",
    body: "Private",
    version: 1,
    exists: true,
  });
  const router = createMemoryRouter([{ path: "/", element: <JournalPage /> }]);
  const pageFor = (id: number) => (
    <Account.Provider value={id}>
      <RouterProvider router={router} />
    </Account.Provider>
  );
  const page = render(pageFor(3));
  await screen.findByText("已保存");
  await write("Unsynced");
  entries.clear();
  page.rerender(pageFor(7));
  await screen.findByText("输入后自动保存");
  expect(text()).toBe("");
  expect(screen.queryByText("Hidden title")).toBeNull();
  expect(server.mock.calls.some(([, init]) => init.method === "PUT")).toBe(
    false,
  );
});

it("waits for the original session before resuming an unsynced draft after a cross-tab lock", async () => {
  const router = createMemoryRouter([{ path: "/", element: <JournalPage /> }]);
  const pageFor = (lock: AccountLock | null) => (
    <SessionLock.Provider value={lock}>
      <RouterProvider router={router} />
    </SessionLock.Provider>
  );
  const page = render(pageFor(null));
  await screen.findByText("输入后自动保存");
  await write("Draft in this tab");
  const calls = server.mock.calls.length;
  page.rerender(pageFor("checking"));
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  page.rerender(pageFor("changed"));
  await act(async () => {
    fireEvent(window, new Event("pagehide"));
    fireEvent(window, new Event("pageshow"));
    fireEvent(document, new Event("visibilitychange"));
  });
  expect(server.mock.calls.length).toBe(calls);
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  page.rerender(pageFor(null));
  await waitFor(() => expect(text()).toBe("Draft in this tab"));
  expect(server.mock.calls.slice(calls).map(([, init]) => init.method)).toEqual([
    "GET",
    "GET",
  ]);
});

it("keeps an unsent draft editable when account verification fails offline and is retried", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  await write("Still here");
  fireEvent(window, new Event("pagehide"));
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  server.mockRejectedValueOnce(new Error("offline"));
  fireEvent(window, new Event("pageshow"));
  await waitFor(() =>
    expect((screen.getByText("重新验证") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByText("重新验证"));
  await waitFor(() => expect(text()).toBe("Still here"));
  expect(area().getAttribute("contenteditable")).toBe("true");
});

it("keeps the chosen local date across midnight and handles keyboard save from the title", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2024, 1, 29, 23, 59, 50));
  await act(async () => {
    mount();
  });
  fireEvent.click(screen.getByLabelText("添加标题"));
  const title = screen.getByLabelText("日记标题（可选）");
  fireEvent.change(title, { target: { value: "Notes" } });
  await write("Still February");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(31000);
  });
  expect(screen.getByText("回到今天")).toBeTruthy();
  await act(async () => {
    fireEvent.keyDown(title, { key: "s", metaKey: true });
  });
  expect(entries.get("2024-02-29")).toMatchObject({
    title: "Notes",
    body: "Still February",
  });
  expect(entries.has("2024-03-01")).toBe(false);
  await act(async () => {
    fireEvent.click(screen.getByText("回到今天"));
  });
  expect(text()).toBe("");
});

it("keeps old literal text and any empty lines, formats a selection and persists format-only edits", async () => {
  const body = "**literal** <em>tag</em>\n\nTwo lines apart.";
  entries.set(day, {
    date: day,
    title: "An old page",
    version: 2,
    body,
    exists: true,
  });
  mount();
  await screen.findByText("已保存");
  expect(text()).toBe(body);
  expect(area().querySelector("em,strong")).toBeNull();
  const select = async () => {
    await act(async () => {
      const range = document.createRange();
      range.selectNodeContents(area().firstElementChild!);
      area().focus();
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    });
  };
  await select();
  fireEvent.click(screen.getByLabelText("加粗"));
  await waitFor(() =>
    expect(area().querySelector("strong")?.textContent).toBe(
      body.split("\n")[0],
    ),
  );
  fireEvent.click(screen.getByLabelText("专注写作"));
  fireEvent.click(screen.getByLabelText("退出专注"));
  fireEvent.click(screen.getByLabelText("前一天"));
  await screen.findByText("回到今天");
  expect(entries.get(day)).toMatchObject({ body, version: 3 });
  fireEvent.click(screen.getByText("回到今天"));
  await waitFor(() =>
    expect(area().querySelector("strong")?.textContent).toBe(
      body.split("\n")[0],
    ),
  );
  await select();
  fireEvent.click(screen.getByLabelText("高亮"));
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("已保存");
  expect(entries.get(day)).toMatchObject({ body, version: 4 });
  expect(area().querySelector("mark")?.textContent).toBe(body.split("\n")[0]);
});

it("shows an unfamiliar document as read-only text without overwriting it", async () => {
  entries.set(day, {
    date: day,
    title: "Future format",
    body: "Keep original",
    version: 3,
    exists: true,
    format: { type: "doc", content: [{ type: "future" }] },
  });
  mount();
  await screen.findByText(/暂时只读/);
  expect(screen.getByText("Keep original")).toBeTruthy();
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  expect(server.mock.calls.every(([, init]) => init.method === "GET")).toBe(
    true,
  );
});

it("blocks invalid formats locally and keeps the text, then saves only the asset id, caption, and byte count", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  await write("Keep the text");
  const choose = (name: string, type: string) =>
    fireEvent.change(screen.getByLabelText("选择附件"), {
      target: { files: [new File(["Test"], name, { type })] },
    });
  choose("run.exe", "application/x-msdownload");
  expect(await screen.findByText(/暂不支持这种格式/)).toBeTruthy();
  expect(text()).toBe("Keep the text");
  expect(server).toHaveBeenCalledTimes(2);
  const metadata = {
    id: "0dcc27d8-f526-4464-bbc2-b8608433e57c",
    name: "Personal notes.txt",
    type: "text/plain",
    size: 4,
  };
  server.mockImplementationOnce(async () => reply(metadata));
  choose(metadata.name, metadata.type);
  await screen.findByText(metadata.name);
  const [suffix, init] = server.mock.calls.find(
    ([, init]) => init.method === "POST",
  )!;
  expect(suffix).toBe("/api/writing/journal/" + day + "/assets");
  expect(init.body).toBeInstanceOf(FormData);
  expect((init.body as FormData).get("file")).toMatchObject({
    name: metadata.name,
  });
  expect(init.headers).toEqual({ "X-Requested-With": "journal/3" });
  expect(screen.getByText("3 词")).toBeTruthy();
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("已保存");
  const payload = JSON.parse(
    String(
      server.mock.calls.find(([, init]) => init.method === "PUT")![1].body,
    ),
  );
  expect(payload.format.content).toContainEqual({
    type: "asset",
    attrs: { id: metadata.id, bytes: 4, caption: "" },
  });
  expect(JSON.stringify(payload)).not.toContain(metadata.name);
  expect(JSON.stringify(payload)).not.toContain("base64");
});

it("cancels an in-flight upload before moving dates and ignores its late result", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  let complete!: (value: Response) => void;
  server.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  fireEvent.change(screen.getByLabelText("选择附件"), {
    target: {
      files: [new File(["Hello"], "private.txt", { type: "text/plain" })],
    },
  });
  await screen.findByText("取消上传");
  fireEvent.click(screen.getByLabelText("前一天"));
  expect(screen.queryByText("回到今天")).toBeNull();
  fireEvent.click(screen.getByText("取消上传"));
  fireEvent.click(screen.getByLabelText("前一天"));
  await screen.findByText("回到今天");
  await act(async () => {
    complete(
      reply({ id: "late", name: "private.txt", type: "text/plain", size: 5 }),
    );
  });
  expect(screen.queryByText("private.txt")).toBeNull();
  expect(entries.size).toBe(0);
});

it("waits for the saved binding before fetching an image restored with Undo", async () => {
  const img = {
    id: "d60c0a1e-0550-4729-9145-a6e1ab959c93",
    type: "image/png",
    name: "image.png",
    size: 17,
  };
  const format = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "One line." }] },
      { type: "asset", attrs: { id: img.id, caption: "Caption", bytes: 17 } },
    ],
  };
  entries.set(day, {
    date: day,
    title: "",
    version: 1,
    exists: true,
    body: "One line.",
    format,
    assets: [img],
  });
  const previousCreate = URL.createObjectURL,
    previousRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  try {
    server
      .mockResolvedValueOnce(reply(entries.get(day)))
      .mockResolvedValueOnce(reply({ entries: [] }))
      .mockResolvedValueOnce(
        new Response("image", { headers: { "content-type": img.type } }),
      );
    mount();
    const preview = () =>
      server.mock.calls.filter(([path]) =>
        path.endsWith(img.id + "?preview=1"),
      );
    await screen.findByLabelText("图片说明");
    expect(preview()).toHaveLength(1);
    fireEvent.click(screen.getByLabelText("移除 image.png"));
    fireEvent.click(await screen.findByText("确认移除"));
    fireEvent.click(screen.getByText("保存"));
    await screen.findByText("已保存");
    expect(screen.queryByLabelText("图片说明")).toBeNull();
    fireEvent.click(screen.getByLabelText("撤销"));
    await screen.findByText(/日记保存后恢复附件预览/);
    expect(preview()).toHaveLength(1);
    server
      .mockResolvedValueOnce(
        reply({ ...entries.get(day), format, version: 3, assets: [img] }),
      )
      .mockResolvedValueOnce(
        new Response("image", { headers: { "content-type": img.type } }),
      );
    fireEvent.click(screen.getByText("保存"));
    await screen.findByLabelText("图片说明");
    expect(preview()).toHaveLength(2);
    fireEvent(window, new Event("pagehide"));
    await waitFor(() =>
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test"),
    );
    expect(screen.queryByLabelText("图片说明")).toBeNull();
  } finally {
    URL.createObjectURL = previousCreate;
    URL.revokeObjectURL = previousRevoke;
  }
});
