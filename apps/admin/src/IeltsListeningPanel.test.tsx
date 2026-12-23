import "@testing-library/jest-dom/vitest";
import { act, render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));
import { IeltsListeningPanel } from "./IeltsListeningPanel";
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});
describe("IELTS material administration", () => {
  afterEach(() => {cleanup(); vi.useRealTimers(); vi.unstubAllGlobals();});
  it("shows full-paper review, then audio progress, and blocks publishing until ready", async () => {
    const draft = {
      id: "draft-1", title: "Booking", status: "draft", visibility: "private",
      source: "管理员原创材料", completedParts: 0, reviewedParts: 3, requestedParts: [1, 2, 3, 4],
    };
    const reviewed = { ...draft, reviewedParts: 4 };
    const ready = { ...reviewed, status: "ready", completedParts: 4 };
    let approve!: () => void, finish!: () => void;
    const prepare = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { approve = () => resolve(reviewed); }))
      .mockReturnValueOnce({ ...reviewed, completedParts: 2, audioProgress: { completed: 5, total: 14, retryAfterMs: 0 } })
      .mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(ready); }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ code: 200, data: url.endsWith("/prepare") ? await prepare() : [prepare.mock.calls.length ? ready : draft] }),
    })));
    render(<IeltsListeningPanel />);
    expect(await screen.findByText(/已审核 3\/4 部分/)).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "准备并配音" })); });
    expect(screen.getByRole("status")).toHaveTextContent("审核 Part 4 / 4");
    await act(async () => { approve(); });
    expect(screen.getByRole("status")).toHaveTextContent(/配音 Part 3 \/ 4.*5\/14 段/);
    expect(screen.getByText(/已配音 2\/4 部分/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /发\s*布/ })).toBeNull();
    await act(async () => { finish(); });
    expect(screen.getByRole("button", { name: /发\s*布/ })).toBeEnabled();
  });
  it("does not retry a paper when generation is exhausted", async () => {
    const failed = {
      id: "exhausted", title: "Booking", status: "failed", visibility: "private", generationExhausted: true,
      source: "AI原创模拟", completedParts: 0, reviewedParts: 2, requestedParts: [1, 2, 3, 4],
    };
    vi.stubGlobal("fetch", vi.fn(async () => ({ok: true, json: async () => ({code: 200, data: [failed]})})));
    render(<IeltsListeningPanel />);
    expect(await screen.findByText(/生成次数已达上限/)).toBeVisible();
    expect(screen.getByRole("button", { name: /重试准备/ })).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([true, false])("waits for the minute limit before resuming synthesis, mounted = %s", async (mounted) => {
    const draft = {
      id: "draft-1", title: "Booking", status: "draft", visibility: "private",
      source: "Original", completedParts: 0, requestedParts: [1],
    };
    const prepare = vi.fn()
      .mockReturnValueOnce({ ...draft, audioProgress: { completed: 10, total: 15, retryAfterMs: 5000 } })
      .mockReturnValue({ ...draft, status: "ready", completedParts: 1 });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ code: 200, data: url.endsWith("/prepare") ? prepare() : [draft] }),
    })));
    const { unmount } = render(<IeltsListeningPanel />);
    const button = await screen.findByRole("button", { name: "准备并配音" });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole("status")).toHaveTextContent("10/15 段");
    expect(screen.getByRole("status")).toHaveTextContent("5 秒后自动继续");
    if (!mounted) unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
    expect(prepare).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(prepare).toHaveBeenCalledTimes(mounted ? 2 : 1);
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("keeps invalid import text and gives a recoverable error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ code: 200, data: [] }),
      }),
    );
    render(<IeltsListeningPanel />);
    await screen.findByText("导入原创材料");
    fireEvent.change(screen.getByLabelText("材料包 JSON"), {
      target: { value: "invalid" },
    });
    fireEvent.click(screen.getByRole("button", { name: "校验并导入" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("JSON"),
    );
    expect(screen.getByLabelText("材料包 JSON")).toHaveValue("invalid");
  });
  it("loads a published version, cancels safely and creates a separate revision draft", async () => {
    const original = {id: "published-1", title: "Original", status: "ready", visibility: "public", source: "Original", completedParts: 1, requestedParts: [1]};
    const payload = {title: "Original", sections: [{part: 1, transcript: "Original recording", groups: []}]};
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => ({ok: true, json: async () => ({code: 200, data: url.endsWith("/edit") ? payload : options?.method === "POST" ? {id: "new-draft", status: "draft", previousMaterialId: original.id} : [original]})}));
    vi.stubGlobal("fetch", fetchMock);
    render(<IeltsListeningPanel />);
    fireEvent.click(await screen.findByRole("button", {name: "创建修订"}));
    await screen.findByText("修订已发布材料");
    expect(screen.getByLabelText("材料包 JSON")).toHaveValue(JSON.stringify(payload, null, 2));
    expect(screen.getByRole("status")).toHaveTextContent("不覆盖原材料或历史作答");
    fireEvent.click(screen.getByRole("button", {name: "取消修订"}));
    expect(screen.getByLabelText("材料包 JSON")).toHaveValue("");
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
    fireEvent.click(screen.getByRole("button", {name: "创建修订"}));
    await waitFor(() => expect(screen.getByRole("button", {name: /校验并创建新版本/})).toBeEnabled());
    const revised = {...payload, title: "Revised"};
    fireEvent.change(screen.getByLabelText("材料包 JSON"), {target: {value: JSON.stringify(revised)}});
    fireEvent.click(screen.getByRole("button", {name: /校验并创建新版本/}));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, options]) => url.endsWith("/materials/published-1/revisions") && options?.method === "POST")).toBe(true));
    const [, options] = fetchMock.mock.calls.find(([url, options]) => url.endsWith("/revisions") && options?.method === "POST")!;
    expect(JSON.parse(options!.body as string)).toMatchObject(revised);
    expect(JSON.parse(options!.body as string).requestId).toBeTruthy();
    await screen.findByText("导入原创材料");
    expect(screen.getByLabelText("材料包 JSON")).toHaveValue("");
  });

});
