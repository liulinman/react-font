import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { DailyCoachSummary, MemoryMapOverview } from "../types/learning";
import { LearningCockpitPage } from "./LearningCockpitPage";

const requestMock = vi.hoisted(() => vi.fn());
vi.mock("@font/api", () => ({ default: requestMock }));

const summary: DailyCoachSummary = {
  totalWords: 513,
  todayNewWords: 4,
  reciteAccuracy: 84,
  levelDistribution: [
    { level: 0, count: 10 },
    { level: 1, count: 47 },
    { level: 2, count: 355 },
    { level: 3, count: 101 },
  ],
  weakWords: [
    { id: 1, word: "urban farming", meaning: "城市农业", level: 0 },
    { id: 2, word: "culinary", meaning: "烹饪的", level: 1 },
    { id: 3, word: "steady", meaning: "稳定的", level: 1 },
  ],
  suggestedActions: [
    { type: "review", title: "复查昨日错词", description: "先复查昨天答错的词。", wordIds: [1, 3], estimatedMinutes: 4 },
    { type: "context", title: "进入语境练习", description: "练习这些词", wordIds: [2], estimatedMinutes: 6 },
  ],
};

const memory: MemoryMapOverview = {
  levels: [],
  dueWords: [],
  weakWords: [],
  recentMistakes: [],
  streakLikeStats: { recentSessions: 25, recentAccuracy: 84 },
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}{location.search}</div>;
}

function renderHome(
  daily: DailyCoachSummary | null = summary,
  overview: MemoryMapOverview | null = memory,
) {
  requestMock.mockImplementation(async ({ url, data }) => {
    if (url === "/daily-coach/summary" && daily) return daily;
    if (url === "/memory-map/overview" && overview) return overview;
    if (url === "/learning-session/capabilities") {
      return { modes: [{ mode: "listening", status: "enabled" }] };
    }
    if (url === "/learning-session/preview") {
      return {
        wordCount: data.wordIds.length,
        estimatedSeconds: 70,
        words: data.wordIds.map((wordId: number) => ({ wordId, adaptationStatus: "adapted" })),
      };
    }
    if (url === "/learning-session/create") return { sessionId: 79 };
    throw new Error("offline");
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/englishWorld"]}>
        <LearningCockpitPage />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("LearningCockpitPage", () => {
  afterEach(() => {
    cleanup();
    requestMock.mockReset();
  });

  it("shows one daily recommendation and the actual weekly data", async () => {
    renderHome();
    const snapshot = await screen.findByRole("region", { name: "学习概览" });
    expect(within(snapshot).getByText("84%")).toBeInTheDocument();
    expect(within(snapshot).getByText("355")).toBeInTheDocument();
    expect(screen.getByText("约 4 分钟")).toBeInTheDocument();
    expect(screen.getByText("先复查昨天答错的词。")).toBeInTheDocument();
    expect(screen.getAllByText("culinary")).toHaveLength(1);
    expect(screen.getByText("烹饪的")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "查看单词复习进度" })).toHaveAttribute("href", "/englishWorld/memory-map");
    expect(screen.getByRole("link", { name: "词库统计" })).toHaveAttribute("href", "/englishWorld/stats");
    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
      url: "/daily-coach/summary",
      data: { days: 7, timezoneOffsetMinutes: -new Date().getTimezoneOffset() },
    }));
    expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
      url: "/memory-map/overview", data: { days: 7 },
    }));
  });

  it("opens a word search and sends only the intended subset to context practice", async () => {
    const user = renderHome();
    const word = await screen.findByRole("link", { name: "在词库中查询 urban farming" });
    await user.click(word);
    expect(screen.getByTestId("location")).toHaveTextContent("/englishWorld/words?englishWord=urban+farming");
    await user.click(screen.getByRole("link", { name: "语境练习" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/englishWorld/context-lab?source=cockpit&words=culinary");
  });

  it("previews the recommended words in listening mode and only creates a session on confirmation", async () => {
    const user = renderHome();
    await user.click(await screen.findByRole("button", { name: "听写与练习" }));
    const drawer = await screen.findByRole("dialog", { name: "选择练习方式" });
    expect(within(drawer).getByText("范围：今日推荐")).toBeInTheDocument();
    expect(within(drawer).getByText("本次 2 个词")).toBeInTheDocument();
    const start = await within(drawer).findByRole("button", { name: "开始听写" });
    await waitFor(() => expect(start).toBeEnabled());
    expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
      url: "/learning-session/preview",
      data: { wordIds: [1, 3], selectedModes: ["listening"] },
    }));
    expect(requestMock).not.toHaveBeenCalledWith(expect.objectContaining({ url: "/learning-session/create" }));
    expect(screen.getByTestId("location").textContent).toBe("/englishWorld");
    await user.click(start);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/englishWorld/learn/session/79"));
  });

  it("offers direct library selection when no words are due", async () => {
    const user = renderHome({ ...summary, weakWords: [], suggestedActions: [] });
    await user.click(await screen.findByRole("link", { name: "去词库选词" }));
    expect(screen.getByTestId("location").textContent).toBe("/englishWorld/words");
    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  it("offers import for an empty library without a fictional duration or accuracy", async () => {
    renderHome(
      { totalWords: 0, todayNewWords: 0, reciteAccuracy: 0, weakWords: [], suggestedActions: [], levelDistribution: [] },
      { ...memory, streakLikeStats: { recentSessions: 0, recentAccuracy: 0 } },
    );
    expect(await screen.findByRole("link", { name: "批量导入" })).toHaveAttribute("href", "/englishWorld/bulk-import");
    expect(screen.queryByText(/分钟|0%/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "听写与练习" })).not.toBeInTheDocument();
  });

  it("retries loading without reloading the page or showing demo values", async () => {
    const user = renderHome(null);
    expect(await screen.findByText("今日任务暂不可用")).toBeInTheDocument();
    expect(screen.queryByText("词库总量")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "打开词库" })).toHaveAttribute("href", "/englishWorld/words");
    requestMock.mockResolvedValueOnce(summary);
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("词库总量")).toBeInTheDocument();
  });

  it("keeps practice and daily metrics available if the memory map is offline", async () => {
    renderHome(summary, null);
    expect(await screen.findByText("单词复习进度暂不可用")).toBeInTheDocument();
    expect(screen.getByText("84%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "听写与练习" })).toBeEnabled();
  });
});
