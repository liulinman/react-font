import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationProvider, useNotifications } from "./NotificationContext";

const account = vi.hoisted(() => ({ id: 1 }));
const notificationDestroyMock = vi.hoisted(() => vi.fn());
const native = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/native/runtime", () => ({ isNativeApp: () => native.enabled }));

const requestMock = vi.hoisted(() => vi.fn());
const notificationOpenMock = vi.hoisted(() => vi.fn());
const notificationErrorMock = vi.hoisted(() => vi.fn());
const checkAuthMock = vi.hoisted(() => vi.fn());
const logoutMock = vi.hoisted(() => vi.fn());
const locationAssignMock = vi.hoisted(() => vi.fn());

vi.mock("@font/api", () => ({
  default: requestMock,
  getApiBaseUrl: () => "/api",
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    user: { id: account.id },
    logout: logoutMock,
    checkAuth: checkAuthMock,
  }),
}));

vi.mock("antd", async () => {
  const actual = await vi.importActual<typeof import("antd")>("antd");
  return {
    ...actual,
    notification: {
      open: notificationOpenMock,
      destroy: notificationDestroyMock,
      error: notificationErrorMock,
    },
  };
});

class MockEventSource {
  static instances: MockEventSource[] = [];
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();

  constructor(
    public url: string,
    public init?: EventSourceInit,
  ) {
    MockEventSource.instances.push(this);
  }

  emit(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const notice = (id: number) => ({
  id,
  title: "消息" + id,
  body: "正文",
  category: "system",
  priority: "normal",
  readAt: null,
});

async function renderInbox() {
  const hook = renderHook(() => useNotifications(), {
    wrapper: NotificationProvider,
  });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

function Probe() {
  const notifications = useNotifications();
  return (
    <div>
      <span data-testid="count">{notifications.unreadCount}</span>
      <span data-testid="center-state">
        {notifications.centerOpen ? "open" : "closed"}
      </span>
      {notifications.items.map((item) => (
        <span key={item.id}>{item.title}</span>
      ))}
    </div>
  );
}

describe("NotificationProvider", () => {
  beforeEach(() => {
    requestMock.mockImplementation((request: { url: string }) => {
      if (request.url === "/notifications") {
        return Promise.resolve({ list: [], nextCursor: null });
      }
      if (request.url === "/notifications/unread-count") {
        return Promise.resolve({ count: 0 });
      }
      return Promise.resolve({});
    });
    logoutMock.mockResolvedValue(undefined);
    MockEventSource.instances = [];
    vi.stubGlobal("EventSource", MockEventSource);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: locationAssignMock },
    });
  });

  afterEach(() => {
    cleanup();
    native.enabled = false;
    account.id = 1;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("loads the 21st and 47th messages using server cursors and skips duplicates and empty pages", async () => {
    const cursors: (string | undefined)[] = [];
    requestMock.mockImplementation(({ url, data }) => {
      if (url === "/notifications/unread-count")
        return Promise.resolve({ count: 47 });
      cursors.push(data.cursor);
      expect(data.limit).toBe(20);
      const rows = (start: number, end: number) =>
        Array.from({ length: end - start + 1 }, (_, index) =>
          notice(start + index),
        );
      if (data.cursor === "805")
        return Promise.resolve({ list: [], nextCursor: "790" });
      if (data.cursor === "790")
        return Promise.resolve({ list: rows(20, 39), nextCursor: "713" });
      if (data.cursor === "713")
        return Promise.resolve({ list: rows(40, 47), nextCursor: null });
      return Promise.resolve({ list: rows(1, 20), nextCursor: "805" });
    });
    const { result } = await renderInbox();
    expect(result.current.items).toHaveLength(20);
    expect(result.current.hasMore).toBe(true);
    await act(async () => {
      await Promise.all([result.current.loadMore(), result.current.loadMore()]);
    });
    expect(result.current.items[20].id).toBe(21);
    await act(async () => {
      await result.current.loadMore();
    });
    expect(cursors).toEqual([undefined, "805", "790", "713"]);
    expect(result.current.items.map((item) => item.id)).toEqual(
      Array.from({ length: 47 }, (_, i) => i + 1),
    );
    expect(result.current.hasMore).toBe(false);
    expect(result.current.unreadCount).toBe(47);
  });

  it("preserves the list and retries the failed cursor, even after an initial load failure", async () => {
    let initialFailed = false;
    let moreFailed = false;
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/notifications/unread-count") return { count: 2 };
      if (!initialFailed) {
        initialFailed = true;
        throw new Error("initial network error");
      }
      if (!data.cursor) return { list: [notice(10)], nextCursor: "1011" };
      expect(data.cursor).toBe("1011");
      if (!moreFailed) {
        moreFailed = true;
        throw new Error("more network error");
      }
      return { list: [notice(2)], nextCursor: null };
    });
    const { result } = await renderInbox();
    expect(result.current.loadError).toBe("initial");
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.loadError).toBeNull();
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.loadError).toBe("more");
    expect(result.current.items.map((item) => item.id)).toEqual([10]);
    expect(result.current.hasMore).toBe(true);
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items.map((item) => item.id)).toEqual([10, 2]);
    expect(result.current.loadError).toBeNull();
  });

  it("keeps read receipts and incoming events when a later page arrives and does not resurrect withdrawals", async () => {
    const page = createDeferred<unknown>();
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/notifications/unread-count") return { count: 2 };
      if (url === "/notifications/11/read") return { unreadCount: 2 };
      if (data.cursor) return page.promise;
      return { list: [notice(11)], nextCursor: "905" };
    });
    const { result } = await renderInbox();
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.loadMore();
    });
    expect(result.current.loadingMore).toBe(true);
    const source = MockEventSource.instances[0];
    await act(async () => {
      source.emit({ type: "notification", data: notice(12) });
      source.emit({ type: "notification", data: notice(12) });
      await result.current.markRead(11);
      source.emit({ type: "notification-withdrawn", data: { id: 10 } });
      page.resolve({
        list: [notice(11), notice(10), notice(9)],
        nextCursor: null,
      });
      await pending;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([12, 11, 9]);
    expect(result.current.items[1].readAt).toBeTruthy();
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.unreadCount).toBe(2);
    expect(notificationOpenMock).toHaveBeenCalledTimes(1);
  });

  it("preserves incoming messages when an older read-all response and a stale page arrive", async () => {
    const page = createDeferred<unknown>();
    const all = createDeferred<unknown>();
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/notifications/unread-count") return { count: 2 };
      if (url === "/notifications/read-all") return all.promise;
      if (data.cursor) return page.promise;
      return { list: [notice(9)], nextCursor: "801" };
    });
    const { result } = await renderInbox();
    await act(async () => {
      const loading = result.current.loadMore();
      const reading = result.current.markAllRead();
      MockEventSource.instances[0].emit({
        type: "notification",
        data: notice(10),
      });
      all.resolve({ unreadCount: 0 });
      await reading;
      page.resolve({ list: [notice(8)], nextCursor: null });
      await loading;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([10, 9, 8]);
    expect(
      result.current.items
        .filter((item) => !item.readAt)
        .map((item) => item.id),
    ).toEqual([10]);
    expect(result.current.unreadCount).toBe(1);
  });

  it("retains live deliveries, earlier receipts and the true unread total across an in-flight refresh", async () => {
    const page = createDeferred<unknown>();
    const count = createDeferred<unknown>();
    requestMock.mockImplementation(async ({ url }) =>
      url === "/notifications/unread-count"
        ? { count: 1 }
        : { list: [notice(9)], nextCursor: null },
    );
    const { result } = await renderInbox();
    requestMock.mockImplementation(async ({ url }) => {
      if (url === "/notifications/unread-count") return count.promise;
      if (url === "/notifications/9/read") return { unreadCount: 0 };
      return page.promise;
    });
    await act(async () => {
      const loading = result.current.refresh();
      await result.current.markRead(9);
      MockEventSource.instances[0].emit({
        type: "notification",
        data: notice(10),
      });
      page.resolve({ list: [notice(10), notice(9)], nextCursor: null });
      count.resolve({ count: 2 });
      await loading;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([10, 9]);
    expect(result.current.items[1].readAt).toBeTruthy();
    expect(result.current.unreadCount).toBe(1);
  });

  it("allows paging when the count is unavailable and stops at a repeated cursor", async () => {
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/notifications/unread-count")
        throw new Error("count failed");
      if (!data.cursor) return { list: [notice(1)], nextCursor: "808" };
      return { list: [notice(2)], nextCursor: "808" };
    });
    const { result } = await renderInbox();
    expect(result.current.countKnown).toBe(false);
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.hasMore).toBe(true);
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items).toHaveLength(2);
    expect(result.current.hasMore).toBe(false);
  });

  it("serializes read requests, recovers after a failure and keeps the latest count", async () => {
    const first = createDeferred<unknown>();
    const writes: string[] = [];
    requestMock.mockImplementation(async ({ url, method }) => {
      if (url === "/notifications/unread-count") return { count: 3 };
      if (method === "GET")
        return { list: [notice(3), notice(2), notice(1)], nextCursor: null };
      writes.push(url);
      if (url === "/notifications/3/read") return first.promise;
      if (url === "/notifications/2/read") throw new Error("read failed");
      return { unreadCount: 1 };
    });
    const { result } = await renderInbox();
    let pending!: Promise<PromiseSettledResult<void>[]>;
    await act(async () => {
      pending = Promise.allSettled(
        [3, 2, 1].map((id) => result.current.markRead(id)),
      );
      await Promise.resolve();
    });
    expect(writes).toEqual(["/notifications/3/read"]);
    await act(async () => {
      first.resolve({ unreadCount: 2 });
      expect((await pending).map((entry) => entry.status)).toEqual([
        "fulfilled",
        "rejected",
        "fulfilled",
      ]);
    });
    expect(writes).toEqual(
      [3, 2, 1].map((id) => "/notifications/" + id + "/read"),
    );
    expect(result.current.unreadCount).toBe(1);
    expect(
      result.current.items
        .filter((item) => !item.readAt)
        .map((item) => item.id),
    ).toEqual([2]);
  });

  it("does not post queued read requests using a different account", async () => {
    const receipt = createDeferred<unknown>();
    const writes: string[] = [];
    requestMock.mockImplementation(async ({ url, method }) => {
      if (url === "/notifications/unread-count") return { count: 2 };
      if (method === "GET")
        return { list: [notice(3), notice(2)], nextCursor: null };
      writes.push(url);
      return receipt.promise;
    });
    const { result, rerender } = await renderInbox();
    const pending = Promise.all([
      result.current.markRead(3),
      result.current.markRead(2),
    ]);
    await waitFor(() => expect(writes).toHaveLength(1));
    account.id = 2;
    rerender();
    await act(async () => {
      receipt.resolve({ unreadCount: 1 });
      await pending;
    });
    expect(writes).toEqual(["/notifications/3/read"]);
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.items.every((item) => !item.readAt)).toBe(true);
  });

  it("keeps ordinary notices quiet during practice while urgent and account alerts still work", async () => {
    const { result } = await renderInbox();
    const source = MockEventSource.instances[0];
    const { setFocused, loadMore } = result.current;
    act(() => source.emit({ type: "notification", data: notice(1) }));
    act(() => setFocused(true));
    expect(notificationDestroyMock).toHaveBeenCalledWith(
      "english-world-live-notification",
    );
    notificationOpenMock.mockClear();
    act(() => {
      source.emit({ type: "notification", data: notice(2) });
      source.emit({
        type: "notification",
        data: { ...notice(3), priority: "important" },
      });
    });
    expect(result.current.unreadCount).toBe(3);
    expect(result.current.items).toHaveLength(3);
    expect(result.current.setFocused).toBe(setFocused);
    expect(result.current.loadMore).toBe(loadMore);
    expect(notificationOpenMock).not.toHaveBeenCalled();
    act(() =>
      source.emit({
        type: "notification",
        data: { ...notice(4), priority: "urgent" },
      }),
    );
    expect(notificationOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({ role: "alert" }),
    );
    act(() => setFocused(false));
    act(() => source.emit({ type: "notification", data: notice(5) }));
    expect(notificationOpenMock).toHaveBeenCalledTimes(2);
    act(() => setFocused(true));
    await act(async () =>
      source.emit({ type: "account-banned", data: { reason: "账号提示" } }),
    );
    expect(notificationErrorMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the quiet mode active until both the exam and focused layout exit", async () => {
    const { result } = await renderInbox();
    const source = MockEventSource.instances[0];
    const { setFocused } = result.current;
    act(() => {
      setFocused(true);
      setFocused(true, "exam");
      setFocused(false);
      source.emit({ type: "notification", data: notice(6) });
      setFocused(true);
      setFocused(false, "exam");
      source.emit({ type: "notification", data: notice(7) });
    });
    expect(result.current.unreadCount).toBe(2);
    expect(notificationOpenMock).not.toHaveBeenCalled();
    act(() => {
      setFocused(false);
      source.emit({ type: "notification", data: notice(8) });
    });
    expect(notificationOpenMock).toHaveBeenCalledOnce();
  });

  it("ignores late requests and old stream events after account changes", async () => {
    const stale = createDeferred<unknown>();
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/notifications/unread-count")
        return { count: account.id === 1 ? 7 : 1 };
      if (data.cursor) return stale.promise;
      return {
        list: [notice(account.id)],
        nextCursor: account.id === 1 ? "99" : null,
      };
    });
    const { result, rerender } = await renderInbox();
    const source = MockEventSource.instances[0];
    let pending!: Promise<void>;
    act(() => {
      result.current.openCenter();
      pending = result.current.loadMore();
    });
    account.id = 2;
    rerender();
    expect(result.current.centerOpen).toBe(false);
    await waitFor(() => expect(result.current.items[0]?.id).toBe(2));
    await act(async () => {
      source.emit({ type: "notification", data: notice(3) });
      stale.resolve({ list: [notice(4)], nextCursor: "98" });
      await pending;
    });
    expect(result.current.items.map((item) => item.id)).toEqual([2]);
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.hasMore).toBe(false);
  });

  it("polls native notifications without opening a cross-site EventSource and stops after unmount", async () => {
    native.enabled = true;
    vi.useFakeTimers();
    const view = render(<NotificationProvider><Probe /></NotificationProvider>);
    await act(async () => { await Promise.resolve(); });
    expect(MockEventSource.instances).toHaveLength(0);
    requestMock.mockClear();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({ url: "/notifications/unread-count" }));
    view.unmount();
    requestMock.mockClear();
    await vi.advanceTimersByTimeAsync(30000);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("rechecks native authentication when the session expires, but preserves auth on network errors", async () => {
    native.enabled = true;
    requestMock.mockRejectedValue({ code: 4001 });
    const view = render(<NotificationProvider><Probe /></NotificationProvider>);
    await waitFor(() => expect(checkAuthMock).toHaveBeenCalledOnce());
    view.unmount();
    checkAuthMock.mockClear();
    requestMock.mockRejectedValue({ code: 'CORS_ERROR' });
    render(<NotificationProvider><Probe /></NotificationProvider>);
    await act(async () => { await Promise.resolve(); });
    expect(checkAuthMock).not.toHaveBeenCalled();
  });

  it("connects to SSE and shows a top-right toast for incoming notifications", async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    expect(MockEventSource.instances[0].url).toBe("/api/notifications/events");
    expect(MockEventSource.instances[0].init).toEqual({
      withCredentials: true,
    });

    MockEventSource.instances[0].emit({
      type: "notification",
      data: {
        id: 12,
        title: "今日雅思表达",
        body: "mitigate = reduce risk",
        category: "ielts_daily",
        priority: "normal",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:00:00.000Z",
      },
    });

    expect(await screen.findByText("今日雅思表达")).toBeInTheDocument();
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(notificationOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "english-world-live-notification",
        message: "今日雅思表达",
        description: "mitigate = reduce risk",
        placement: "topRight",
        duration: 4.5,
        role: "status",
      }),
    );
  });

  it("keeps urgent live notifications visible with alert semantics", async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    MockEventSource.instances[0].emit({
      type: "notification",
      data: {
        id: 13,
        title: "系统维护",
        body: "请立即保存学习进度",
        category: "system",
        priority: "urgent",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:00:00.000Z",
      },
    });

    expect(await screen.findByText("系统维护")).toBeInTheDocument();
    expect(notificationOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: 0,
        role: "alert",
      }),
    );
  });

  it("gives important live notifications more reading time without making them persistent", async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    MockEventSource.instances[0].emit({
      type: "notification",
      data: {
        id: 14,
        title: "学习计划调整",
        body: "今日复习任务已更新",
        category: "announcement",
        priority: "important",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:00:00.000Z",
      },
    });

    expect(await screen.findByText("学习计划调整")).toBeInTheDocument();
    expect(notificationOpenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        duration: 8,
        role: "status",
      }),
    );
  });

  it("opens the notification center from the live notification action", async () => {
    const user = userEvent.setup();
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    MockEventSource.instances[0].emit({
      type: "notification",
      data: {
        id: 15,
        title: "新的复习任务",
        body: "有 12 个单词进入今日复习",
        category: "exam_vocabulary",
        priority: "normal",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:00:00.000Z",
      },
    });

    await screen.findByText("新的复习任务");
    const toastOptions = notificationOpenMock.mock.calls[0][0];
    render(toastOptions.actions);
    await user.click(screen.getByRole("button", { name: "查看通知" }));

    expect(screen.getByTestId("center-state")).toHaveTextContent("open");
  });

  it("summarizes additional notifications instead of stacking live toasts", async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    const source = MockEventSource.instances[0];
    source.emit({
      type: "notification",
      data: {
        id: 16,
        title: "第一条消息",
        body: "第一条正文",
        category: "custom",
        priority: "normal",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:00:00.000Z",
      },
    });
    source.emit({
      type: "notification",
      data: {
        id: 17,
        title: "第二条消息",
        body: "第二条正文",
        category: "custom",
        priority: "normal",
        sourceType: "manual",
        publishedAt: "2026-07-29T08:01:00.000Z",
      },
    });

    await screen.findByText("第二条消息");
    const latestToastOptions = notificationOpenMock.mock.calls[1][0];
    render(latestToastOptions.description);

    expect(screen.getByText("另有 1 条通知")).toBeInTheDocument();
  });

  it("removes withdrawn notifications from the visible list", async () => {
    let withdrawn = false;
    requestMock.mockImplementation((request: { url: string }) => {
      if (request.url === "/notifications") {
        return Promise.resolve({
          list: withdrawn
            ? []
            : [
                {
                  id: 12,
                  title: "临时公告",
                  body: "正文",
                  category: "announcement",
                  priority: "normal",
                  sourceType: "manual",
                  publishedAt: "2026-07-29T08:00:00.000Z",
                  readAt: null,
                },
              ],
          nextCursor: null,
        });
      }
      if (request.url === "/notifications/unread-count") {
        return Promise.resolve({ count: withdrawn ? 0 : 1 });
      }
      return Promise.resolve({});
    });

    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    expect(await screen.findByText("临时公告")).toBeInTheDocument();
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));

    withdrawn = true;
    MockEventSource.instances[0].emit({
      type: "notification-withdrawn",
      data: { id: 12 },
    });

    await waitFor(() =>
      expect(screen.queryByText("临时公告")).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("closes the stream and handles repeated account revocation events once", async () => {
    const logoutDeferred = createDeferred<void>();
    logoutMock.mockReturnValue(logoutDeferred.promise);
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));

    MockEventSource.instances[0].emit({
      type: "account-deleted",
      data: { username: "alice" },
    });

    expect(MockEventSource.instances[0].close).toHaveBeenCalledTimes(1);
    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(
      MockEventSource.instances[0].close.mock.invocationCallOrder[0],
    ).toBeLessThan(logoutMock.mock.invocationCallOrder[0]);
    await waitFor(() => expect(notificationErrorMock).toHaveBeenCalled());
    expect(notificationErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "账号已被删除",
        description: "账号永久删除后无法恢复",
        placement: "topRight",
      }),
    );
    expect(locationAssignMock).not.toHaveBeenCalled();

    MockEventSource.instances[0].emit({
      type: "account-deleted",
      data: { username: "alice" },
    });
    MockEventSource.instances[0].emit({
      type: "account-banned",
      data: { reason: "重复终态事件" },
    });

    expect(notificationErrorMock).toHaveBeenCalledTimes(1);
    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(MockEventSource.instances[0].close).toHaveBeenCalledTimes(1);
    expect(locationAssignMock).not.toHaveBeenCalled();

    logoutDeferred.resolve();
    await waitFor(() =>
      expect(locationAssignMock).toHaveBeenCalledTimes(1),
    );
    expect(locationAssignMock).toHaveBeenCalledWith("/login");
  });

  it("keeps the banned account revocation flow and redirects after logout", async () => {
    const logoutDeferred = createDeferred<void>();
    logoutMock.mockReturnValue(logoutDeferred.promise);
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    MockEventSource.instances[0].emit({
      type: "account-banned",
      data: { reason: "违规操作" },
    });

    expect(MockEventSource.instances[0].close).toHaveBeenCalledTimes(1);
    expect(notificationErrorMock).toHaveBeenCalledWith({
      message: "账号已被封禁",
      description: "违规操作",
      placement: "topRight",
    });
    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(locationAssignMock).not.toHaveBeenCalled();

    logoutDeferred.resolve();
    await waitFor(() =>
      expect(locationAssignMock).toHaveBeenCalledTimes(1),
    );
    expect(locationAssignMock).toHaveBeenCalledWith("/login");
  });

  it("redirects even when logout rejects", async () => {
    const logoutDeferred = createDeferred<void>();
    logoutMock.mockReturnValue(logoutDeferred.promise);
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    MockEventSource.instances[0].emit({
      type: "account-deleted",
      data: { username: "alice" },
    });

    expect(locationAssignMock).not.toHaveBeenCalled();
    logoutDeferred.reject(new Error("logout failed"));

    await waitFor(() =>
      expect(locationAssignMock).toHaveBeenCalledTimes(1),
    );
    expect(locationAssignMock).toHaveBeenCalledWith("/login");
  });
});
