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
import type { Entry } from "./journalApi";
import JournalPage from "./JournalPage";

const Account = createContext(3);
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: useContext(Account) } }),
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
const area = () => screen.getByLabelText<HTMLTextAreaElement>("日记正文");
const write = (value: string) =>
  fireEvent.change(area(), { target: { value } });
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
  write("Hello.\n今天有风。");
  await screen.findByText("已保存", {}, { timeout: 2500 });
  expect(entries.get(day)).toMatchObject({
    body: "Hello.\n今天有风。",
    version: 1,
    title: "",
  });
  expect(screen.getByText("无标题")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("前一天"));
  await screen.findByText("回到今天");
  expect(area().value).toEqual("");
  write("A day earlier");
  fireEvent.click(screen.getByText("回到今天"));
  await waitFor(() => expect(area().value).toBe("Hello.\n今天有风。"));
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
  write("Unsynced draft");
  server.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByText("退出日记"));
  await screen.findByText("重试保存");
  expect(router.state.location.pathname).toBe("/");
  expect(area().value).toBe("Unsynced draft");
  fireEvent.click(screen.getByText("退出日记"));
  await screen.findByText("主页");
  expect(entries.get(day)?.body).toBe("Unsynced draft");
});

it("waits for the most recent edit when switching days during an older save", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  let release!: () => void;
  server.mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    const entry = {
      date: day,
      title: "",
      body: "First",
      version: 1,
      exists: true,
    };
    entries.set(day, entry);
    return reply(entry);
  });
  write("First");
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("保存中");
  write("First and second");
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
  write("");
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
  entries.set(day, {
    date: day,
    title: "",
    body: "New elsewhere",
    version: 3,
    exists: true,
  });
  write("My text");
  fireEvent.click(screen.getByText("保存"));
  fireEvent.click(await screen.findByText("查看最新版本"));
  expect(screen.getByText("New elsewhere")).toBeTruthy();
  expect(area().value).toBe("My text");
  expect(entries.get(day)?.body).toBe("New elsewhere");
});

it("hides text on session expiry and permits the original account to retry", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  write("Private");
  server.mockResolvedValueOnce(new Response(null, { status: 401 }));
  fireEvent.click(screen.getByText("保存"));
  const retry = await screen.findByText("重新验证");
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  fireEvent.click(retry);
  await waitFor(() => expect(area().value).toBe("Private"));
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
  write("Unsaved");
  server.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByText("保存"));
  await screen.findByText("重试保存");
  const previousRequests = server.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "放弃修改" }));
  fireEvent.click(document.querySelector(".jr-confirm .danger")!);
  await screen.findByText("上次同步的版本");
  expect(area().value).toBe("Original");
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
  write("Unsynced");
  entries.clear();
  page.rerender(pageFor(7));
  await screen.findByText("输入后自动保存");
  expect(area().value).toBe("");
  expect(screen.queryByText("Hidden title")).toBeNull();
  expect(server.mock.calls.some(([, init]) => init.method === "PUT")).toBe(
    false,
  );
});

it("keeps an unsent draft editable when account verification fails offline and is retried", async () => {
  mount();
  await screen.findByText("输入后自动保存");
  write("Still here");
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
  await waitFor(() => expect(area().value).toBe("Still here"));
  expect(area().readOnly).toBe(false);
});

it("keeps the chosen local date across midnight and handles keyboard save from the title", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2024, 1, 29, 23, 59, 50));
  await act(async () => {
    mount();
  });
  const title = screen.getByLabelText("日记标题（可选）");
  fireEvent.change(title, { target: { value: "Notes" } });
  write("Still February");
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
  expect(area().value).toBe("");
});
