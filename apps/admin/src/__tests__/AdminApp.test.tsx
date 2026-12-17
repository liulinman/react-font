import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminApp } from "../AdminApp";

const requestMock = vi.hoisted(() => vi.fn());

vi.mock("@font/api", () => ({ default: requestMock, getApiBaseUrl: () => "/api" }));

describe("AdminApp", () => {
  let userStatus: "active" | "banned";
  let failedActionUrl: string | undefined;

  beforeEach(() => {
    window.history.replaceState(null, "", "/admin/");
    userStatus = "active";
    failedActionUrl = undefined;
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
    requestMock.mockImplementation((request: { url: string }) => {
      if (request.url === "/admin/me") return Promise.reject(new Error("401"));
      if (request.url === "/admin/login") return Promise.resolve({ username: "admin" });
      if (request.url === "/admin/users") {
        return Promise.resolve({
          page: 1,
          pageSize: 50,
          total: 1,
          list: [{ id: 7, username: "alice", status: userStatus }],
        });
      }
      if (request.url === "/admin/notification-schedules") {
        return Promise.resolve({ list: [], total: 0 });
      }
      if (request.url === "/admin/notifications") {
        return Promise.resolve({
          page: 1,
          pageSize: 50,
          total: 2,
          list: [
            {
              id: 12,
              title: "可撤回公告",
              body: "正文",
              category: "announcement",
              priority: "normal",
              sourceType: "manual",
              status: "published",
              publishedAt: "2026-07-29T08:00:00.000Z",
            },
            {
              id: 13,
              title: "已撤回公告",
              body: "正文",
              category: "announcement",
              priority: "normal",
              sourceType: "manual",
              status: "withdrawn",
              publishedAt: "2026-07-29T07:00:00.000Z",
            },
          ],
        });
      }
      if (request.url === "/admin/users/7/ban") {
        if (failedActionUrl === request.url) return Promise.reject(new Error("request failed"));
        userStatus = "banned";
        return Promise.resolve({ id: 7, status: "banned" });
      }
      if (request.url === "/admin/users/7/unban") {
        if (failedActionUrl === request.url) return Promise.reject(new Error("request failed"));
        userStatus = "active";
        return Promise.resolve({ id: 7, status: "active" });
      }
      if (request.url === "/admin/users/7") {
        if (failedActionUrl === request.url) return Promise.reject(new Error("request failed"));
        return Promise.resolve({ id: 7, username: "alice", deleted: true });
      }
      if (request.url === "/admin/notifications/12/withdraw") {
        return Promise.resolve({ id: 12, status: "withdrawn" });
      }
      return Promise.resolve({ list: [], total: 0 });
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const login = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText("账号"), "admin");
    await user.type(screen.getByLabelText("密码"), "password");
    await user.click(screen.getByRole("button", { name: "登录后台" }));
    await screen.findByRole("button", { name: /用户管理/ });
    await screen.findByText("alice");
    expect(screen.getByText("Freewing")).toBeInTheDocument();
    expect(document.querySelector(".admin-brand-mark img")).toHaveAttribute("src", "/admin/brand/freewing-symbol.png");
  };

  it("restores the selected section after refresh and follows browser history", async () => {
    window.history.replaceState(null, "", "/admin/?section=schedules");
    requestMock.mockImplementation(async ({ url }: { url: string }) => {
      if (url === "/admin/me") return { username: "admin" };
      return { list: [], total: 0 };
    });
    const user = userEvent.setup();
    const view = render(<AdminApp />);
    expect(await screen.findByRole("heading", { name: "定时任务", level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /历史记录/ }));
    expect(new URLSearchParams(window.location.search).get("section")).toBe("history");
    view.unmount();
    render(<AdminApp />);
    expect(await screen.findByRole("heading", { name: "历史记录", level: 1 })).toBeInTheDocument();
    window.history.replaceState(null, "", "/admin/?section=schedules");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByRole("heading", { name: "定时任务", level: 1 })).toBeInTheDocument();
  });

  it("restores the administrator-only PRD section", async () => {
    window.history.replaceState(null, "", "/admin/?section=product-requirements");
    requestMock.mockImplementation(async () => ({ username: "admin", list: [], total: 0 }));
    render(<AdminApp />);
    expect(await screen.findByRole("heading", { name: "产品需求", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "交付产线" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "需求全文" }));
    expect(screen.getByTitle("产品需求阅读器")).toHaveAttribute("src", "/api/admin/prd/");
  });

  it("falls back to user management for old assignment links and offers no teacher controls", async () => {
    window.history.replaceState(null, "", "/admin/?section=practices");
    requestMock.mockResolvedValueOnce({ username: "admin" });
    const user = userEvent.setup();
    render(<AdminApp />);

    expect(await screen.findByRole("heading", { name: "用户管理", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /阅读练习/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /雅思听力材料/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /AI 服务管理/ })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "更多操作：alice" }));
    expect(await screen.findByRole("menuitem", { name: "永久删除" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /教师/ })).not.toBeInTheDocument();
    expect(requestMock.mock.calls.some(([request]) =>
      /^\/admin\/(classrooms|reading-practices)/.test(request.url),
    )).toBe(false);
  });

  it("still allows running a normal scheduled notification after confirmation", async () => {
    window.history.replaceState(null, "", "/admin/?section=schedules");
    requestMock.mockImplementation(async ({ url }: { url: string }) => {
      if (url === "/admin/me") return { username: "admin" };
      if (url === "/admin/notification-schedules") return {
        total: 1,
        list: [{ id: 4, name: "每日提醒", category: "announcement", cadence: "daily", aiMode: "off" }],
      };
      return { list: [], total: 0 };
    });
    const user = userEvent.setup();
    render(<AdminApp />);
    expect(await screen.findByText("每日提醒")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /每日提醒.*普通公告/ })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "最近生成" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "立即执行" }));
    const runRequest = expect.objectContaining({
      url: "/admin/notification-schedules/4/run-now",
      method: "POST",
      data: { requestUid: expect.stringMatching(/^schedule-/) },
    });
    expect(requestMock).not.toHaveBeenCalledWith(runRequest);
    await user.click(screen.getByRole("button", { name: "确认立即执行" }));
    expect(requestMock).toHaveBeenCalledWith(runRequest);
  });

  const completeSecondConfirmation = async (
    user: ReturnType<typeof userEvent.setup>,
    finalButtonName: string,
  ) => {
    await user.click(screen.getByRole("button", { name: "继续确认" }));
    const finalButton = screen.getByRole("button", { name: finalButtonName });
    expect(finalButton).toBeDisabled();
    await user.type(screen.getByLabelText("输入用户名以确认"), "alic");
    expect(finalButton).toBeDisabled();
    await user.type(screen.getByLabelText("输入用户名以确认"), "e");
    expect(finalButton).toBeEnabled();
    await user.click(finalButton);
  };

  it("logs into the standalone admin console and exposes notification controls", async () => {
    const user = userEvent.setup();
    render(<AdminApp />);

    expect(await screen.findByRole("heading", { name: "后台登录" })).toBeInTheDocument();

    await login(user);

    expect(screen.getByRole("button", { name: /公告发布/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /定时任务/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /定时任务/ }));
    await user.click(screen.getByRole("button", { name: /新建任务/ }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("任务名称")).toBeInTheDocument();
    expect(screen.getByLabelText("执行频率")).toBeInTheDocument();
  });

  it("waits for an exact second confirmation before banning a user", async () => {
    const user = userEvent.setup();
    render(<AdminApp />);
    await login(user);

    await user.click(screen.getByRole("button", { name: "封禁 alice" }));
    expect(requestMock.mock.calls.some(([request]) => request.url === "/admin/users/7/ban")).toBe(
      false,
    );

    await completeSecondConfirmation(user, "确认封禁");

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/admin/users/7/ban",
          method: "POST",
          data: { reason: "管理员封禁", confirmUsername: "alice" },
        }),
      ),
    );
  });

  it("sends the exact username when unbanning a user", async () => {
    userStatus = "banned";
    const user = userEvent.setup();
    render(<AdminApp />);
    await login(user);

    await user.click(screen.getByRole("button", { name: "解封 alice" }));
    await completeSecondConfirmation(user, "确认解封");

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/admin/users/7/unban",
          method: "POST",
          data: { confirmUsername: "alice" },
        }),
      ),
    );
  });

  it("warns about deleted user records and sends the exact username when deleting", async () => {
    const user = userEvent.setup();
    render(<AdminApp />);
    await login(user);

    expect(screen.queryByRole("button", { name: "永久删除 alice" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "更多操作：alice" }));
    await user.click(await screen.findByRole("menuitem", { name: "永久删除" }));
    expect(screen.getByText(/单词、背词、练习和通知记录/)).toBeInTheDocument();
    expect(requestMock.mock.calls.some(([request]) => request.url === "/admin/users/7")).toBe(false);

    await completeSecondConfirmation(user, "确认永久删除");

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/admin/users/7",
          method: "DELETE",
          data: { confirmUsername: "alice" },
        }),
      ),
    );
  });

  it("does not send a user action when the first deletion confirmation is cancelled", async () => {
    const user = userEvent.setup();
    render(<AdminApp />);
    await login(user);

    expect(screen.queryByRole("button", { name: "永久删除 alice" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "更多操作：alice" }));
    await user.click(await screen.findByRole("menuitem", { name: "永久删除" }));
    await user.click(screen.getByRole("button", { name: /取\s*消/ }));

    expect(requestMock.mock.calls.some(([request]) => request.url.startsWith("/admin/users/7"))).toBe(
      false,
    );
  });

  it("keeps the confirmation modal open when a user action request fails", async () => {
    failedActionUrl = "/admin/users/7/ban";
    const user = userEvent.setup();
    render(<AdminApp />);
    await login(user);

    await user.click(screen.getByRole("button", { name: "封禁 alice" }));
    await completeSecondConfirmation(user, "确认封禁");

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({ url: "/admin/users/7/ban" }),
      ),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("withdraws a published announcement from history", async () => {
    const user = userEvent.setup();
    render(<AdminApp />);

    await login(user);

    await user.click(await screen.findByRole("button", { name: /历史记录/ }));
    expect(await screen.findByText("可撤回公告")).toBeInTheDocument();
    expect(screen.getByText("已撤回公告")).toBeInTheDocument();
    expect(screen.getByText("已撤回")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "撤回公告" }));
    expect(requestMock.mock.calls.some(([request]) => request.url === "/admin/notifications/12/withdraw")).toBe(false);
    expect(screen.getByRole("dialog")).toHaveTextContent("可撤回公告");
    await user.click(screen.getByRole("button", { name: "确认撤回" }));

    await waitFor(() =>
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/admin/notifications/12/withdraw",
          method: "POST",
        }),
      ),
    );
  });
});
