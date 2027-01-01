import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Entry } from "./journalApi";
import JournalPage from "./JournalPage";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 19 }, accountLock: null }),
}));
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));

const today: Entry = {
  date: "2024-03-01",
  title: "Field notes",
  body: "The first crocus opened.",
  version: 2,
  exists: true,
};
const yesterday: Entry = {
  ...today,
  date: "2024-02-29",
  title: "Leap day",
  body: "Yesterday it snowed.",
};

const reply = (data: unknown) => Response.json({ code: 200, data });
const failure = (status: number) => new Response(null, { status });
const history = () =>
  reply({
    entries: [today, yesterday].map(({ date, title, version }) => ({
      date,
      title,
      version,
    })),
  });
const readHistory = vi.fn<() => Promise<Response>>();
const readDay = vi.fn<(date: string) => Promise<Response>>();
const writeDay =
  vi.fn<(date: string, init: RequestInit) => Promise<Response>>();

function holdHistory() {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  readHistory.mockReturnValueOnce(pending);
  return async (value: Response) => {
    await act(async () => finish(value));
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2024, 2, 1, 12));
  readHistory.mockReset().mockImplementation(async () => history());
  readDay.mockReset().mockImplementation(async (date) => {
    if (date === today.date) return reply(today);
    if (date === yesterday.date) return reply(yesterday);
    throw new Error("Unexpected journal date");
  });
  writeDay.mockReset().mockImplementation(async (date, init) => {
    const deletion = init.method === "DELETE";
    return reply({
      ...(deletion ? { title: "", body: "" } : JSON.parse(String(init.body))),
      date,
      version: today.version + 1,
      exists: !deletion,
    });
  });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const { pathname } = new URL(url, "http://local");
    const base = "/api/writing/journal";
    if (pathname === base && init.method === "GET") return readHistory();
    if (!pathname.startsWith(base + "/")) throw new Error("Unexpected request");
    const date = pathname.slice(base.length + 1);
    return init.method === "GET" ? readDay(date) : writeDay(date, init);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount() {
  const router = createMemoryRouter([{ path: "/", element: <JournalPage /> }]);
  await act(async () => {
    render(<RouterProvider router={router} />);
  });
}
const area = () => screen.getByRole("textbox", { name: "日记正文" });
const button = (name: string) =>
  screen.queryByLabelText(name, { selector: "button" }) ??
  screen.getByText(name);
async function click(name: string) {
  await act(async () => {
    fireEvent.click(button(name));
  });
}
async function write(text: string) {
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  await act(async () => {
    area().replaceChildren(paragraph);
    fireEvent.input(area());
  });
}

it("retries history alone without clearing the current text or saving it", async () => {
  readHistory.mockResolvedValueOnce(failure(503));
  await mount();
  expect(area().textContent).toBe(today.body);
  expect(area().getAttribute("contenteditable")).toBe("true");
  expect(screen.queryByText(/写下第一篇日记后/)).toBeNull();
  await write("Keep this unsaved line.");
  await click("重新读取历史");
  expect(screen.getByText(yesterday.title)).toBeTruthy();
  expect(area().textContent).toBe("Keep this unsaved line.");
  expect(screen.queryByText("已保存")).toBeNull();
  expect(readHistory).toHaveBeenCalledTimes(2);
  expect(readDay).toHaveBeenCalledTimes(1);
  expect(writeDay).not.toHaveBeenCalled();
});

it("lets the learner save while history is slow and keeps the new title when it arrives", async () => {
  const finish = holdHistory();
  await mount();
  expect(area().getAttribute("contenteditable")).toBe("true");
  expect(screen.queryByText(/写下第一篇日记后/)).toBeNull();
  fireEvent.change(screen.getByLabelText("日记标题（可选）"), {
    target: { value: "Spring at last" },
  });
  await click("保存");
  expect(writeDay).toHaveBeenCalledTimes(1);
  expect(screen.getByText("已保存")).toBeTruthy();
  await finish(history());
  expect(screen.getByText("Spring at last", { selector: "span" })).toBeTruthy();
  expect(screen.queryByText(today.title)).toBeNull();
  expect(screen.getByText(yesterday.title)).toBeTruthy();
});

it("never brings back a deleted day from an older history response", async () => {
  const finish = holdHistory();
  await mount();
  expect(area().textContent).toBe(today.body);
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new Event("close"));
  };
  await click("删除日记");
  await click("确认删除");
  expect(writeDay).toHaveBeenCalledWith(
    today.date,
    expect.objectContaining({ method: "DELETE" }),
  );
  await finish(history());
  expect(screen.getByText(yesterday.title)).toBeTruthy();
  expect(screen.queryByText(today.title)).toBeNull();
  expect(screen.queryByLabelText("2024年3月1日，有日记")).toBeNull();
  expect(area().textContent).toBe("");
});

it("hides private content on late history denial and recovers the original draft only after verification", async () => {
  const finish = holdHistory();
  await mount();
  expect(area().textContent).toBe(today.body);
  await write("Only in this tab.");
  await finish(failure(401));
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  expect(screen.queryByLabelText("日记标题（可选）")).toBeNull();
  expect(screen.queryByText(today.title)).toBeNull();
  expect(writeDay).not.toHaveBeenCalled();
  await click("重新验证");
  expect(area().textContent).toBe("Only in this tab.");
  expect(readDay).toHaveBeenCalledTimes(2);
});

it("honours a history denial even when the entry request has already failed", async () => {
  const finish = holdHistory();
  readDay.mockResolvedValueOnce(failure(503));
  await mount();
  await finish(failure(401));
  expect(screen.queryByLabelText("日记正文")).toBeNull();
  expect(button("重新验证")).toBeTruthy();
});

it("retries the selected date across a month boundary without reopening today", async () => {
  await mount();
  expect(area().textContent).toBe(today.body);
  readDay.mockResolvedValueOnce(failure(503));
  await click("前一天");
  expect(area().textContent).toBe(today.body);
  expect(screen.queryByText("重试打开")).toBeTruthy();
  await click("重试打开");
  expect(readDay.mock.calls.map(([date]) => date)).toEqual([
    today.date,
    yesterday.date,
    yesterday.date,
  ]);
  expect(area().textContent).toBe(yesterday.body);
  expect(screen.getByText("回到今天")).toBeTruthy();
  expect(screen.getByText("2024 年 2 月")).toBeTruthy();
  expect(writeDay).not.toHaveBeenCalled();
});

it("lets the learner continue the loaded entry after a failed switch without an extra read", async () => {
  await mount();
  readDay.mockResolvedValueOnce(failure(503));
  await click("前一天");
  expect(screen.queryByText("未保存")).toBeNull();
  await click("继续写当前日记");
  expect(area().getAttribute("contenteditable")).toBe("true");
  expect(area().textContent).toBe(today.body);
  expect(readDay).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("已保存")).toBeNull();
  await write("Still the first of March.");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
  });
  expect(writeDay.mock.calls[0][0]).toBe(today.date);
});

it("does not offer to edit a placeholder when no day has loaded", async () => {
  readDay.mockResolvedValue(failure(503));
  await mount();
  await click("前一天");
  expect(screen.queryByText("继续写当前日记")).toBeNull();
  expect(area().getAttribute("contenteditable")).toBe("false");
  expect(writeDay).not.toHaveBeenCalled();
});
