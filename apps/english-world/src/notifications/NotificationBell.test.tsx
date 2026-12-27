import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBell } from "./NotificationBell";

const markReadMock = vi.hoisted(() => vi.fn());
const markAllReadMock = vi.hoisted(() => vi.fn());
const openCenterMock = vi.hoisted(() => vi.fn());
const closeCenterMock = vi.hoisted(() => vi.fn());

const today = new Date();
today.setHours(8, 0, 0, 0);
const yesterday = new Date(today);
yesterday.setDate(yesterday.getDate() - 1);

vi.mock("./NotificationContext", () => ({
  useNotifications: () => ({
    unreadCount: 2,
    loading: false,
    countKnown: true,
    hasMore: false,
    centerOpen: true,
    openCenter: openCenterMock,
    closeCenter: closeCenterMock,
    items: [
      {
        id: 12,
        title: "今日雅思表达",
        body: "mitigate = reduce risk",
        category: "ielts_daily",
        priority: "important",
        sourceType: "manual",
        publishedAt: today.toISOString(),
        readAt: null,
      },
      {
        id: 10,
        title: "词汇复习",
        body: "slope",
        category: "exam_vocabulary",
        priority: "normal",
        sourceType: "manual",
        publishedAt: yesterday.toISOString(),
        readAt: null,
      },
      {
        id: 11,
        title: "维护公告",
        body: "今晚维护",
        category: "announcement",
        priority: "urgent",
        sourceType: "manual",
        publishedAt: null,
        createTime: "2021-07-28T08:00:00.000Z",
        readAt: "2021-07-28T09:00:00.000Z",
      },
    ],
    markRead: markReadMock,
    markAllRead: markAllReadMock,
  }),
}));

describe("NotificationBell", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("opens an inbox drawer and marks notifications read", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "通知，2 条未读" }));

    expect(screen.getByRole("dialog", { name: "通知中心" })).toBeInTheDocument();
    expect(screen.getByText("今日雅思表达")).toBeInTheDocument();
    expect(screen.getByText("mitigate = reduce risk")).toBeInTheDocument();
    expect(screen.getByText("紧急")).toBeInTheDocument();

    await user.click(screen.getByText("今日雅思表达"));
    expect(markReadMock).toHaveBeenCalledWith(12);

    await user.click(screen.getByRole("button", { name: "返回列表" }));
    await user.click(screen.getByRole("button", { name: "全部已读" }));
    expect(markAllReadMock).toHaveBeenCalledTimes(1);
  });

  it("groups notifications into today and earlier sections", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "通知，2 条未读" }));

    expect(screen.getByText("今天")).toBeInTheDocument();
    expect(screen.getByText("昨天")).toBeInTheDocument();
    expect(screen.getByText("更早")).toBeInTheDocument();
  });

  it("only labels urgent priority so routine notices stay quiet", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "通知，2 条未读" }));

    expect(screen.queryByText("重要")).not.toBeInTheDocument();
    expect(screen.queryByText("普通")).not.toBeInTheDocument();
    expect(screen.getByText("紧急")).toBeInTheDocument();
  });

  it("uses concise relative dates instead of raw locale timestamps", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "通知，2 条未读" }));

    expect(screen.getAllByText("08:00")).toHaveLength(2);
    expect(screen.getByText("2021年7月28日")).toBeInTheDocument();
  });

  it("opens the shared notification center from the bell", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);

    await user.click(screen.getByRole("button", { name: "通知，2 条未读" }));

    expect(openCenterMock).toHaveBeenCalledTimes(1);
  });

  it("exposes each notification as a keyboard-operable button", () => {
    render(<NotificationBell />);

    expect(
      screen.getByRole("button", { name: /今日雅思表达/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /维护公告/ }),
    ).toBeInTheDocument();
  });

  it("opens a dedicated detail with the keyboard and restores row focus", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    const notice = screen.getByRole("button", { name: /今日雅思表达/ });
    notice.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("article")).toHaveTextContent("mitigate = reduce risk");
    expect(screen.queryByText("维护公告")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "返回列表" })).toHaveFocus();
    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: /今日雅思表达/ })).toHaveFocus();
    expect(screen.queryByText("展开")).not.toBeInTheDocument();
  });

  it("filters without changing read state and retains scope after returning", async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(screen.getByRole("button", { name: /^未读.*2/ }));
    expect(screen.queryByText("维护公告")).not.toBeInTheDocument();
    expect(markReadMock).not.toHaveBeenCalled();
    await user.click(screen.getByText("词汇复习"));
    await user.click(screen.getByText("返回列表"));
    expect(screen.getByRole("button", { name: /^未读.*2/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("维护公告")).not.toBeInTheDocument();
  });

  it("does not lose the second receipt while an earlier request is slow", async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    markReadMock.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<NotificationBell />);
    await user.click(screen.getByText("今日雅思表达"));
    await user.click(screen.getByText("返回列表"));
    expect(screen.getByText("全部已读")).toBeDisabled();
    await user.click(screen.getByText("词汇复习"));
    expect(markReadMock.mock.calls).toEqual([[12], [10]]);
    await act(async () => finish());
    await user.click(screen.getByText("返回列表"));
    expect(screen.getByText("全部已读")).toBeEnabled();
  });

  it("distinguishes single and bulk receipt retries", async () => {
    const user = userEvent.setup();
    markReadMock.mockRejectedValueOnce(new Error("offline"));
    markAllReadMock.mockRejectedValueOnce(new Error("offline"));
    render(<NotificationBell />);
    await user.click(screen.getByText("今日雅思表达"));
    await user.click(await screen.findByText("重试标为已读"));
    expect(markReadMock.mock.calls).toEqual([[12], [12]]);
    await user.click(screen.getByText("返回列表"));
    await user.click(screen.getByText("全部已读"));
    await user.click(await screen.findByText("重试全部已读"));
    expect(markAllReadMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
