import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ConfigProvider } from "antd";
import { EnglishStats } from "./EnglishStats";

const { statsMock, chartOptions } = vi.hoisted(() => ({
  statsMock: vi.fn(),
  chartOptions: [] as Array<{
    series?: Array<{ itemStyle?: { color?: string } }>;
    xAxis?: { data?: string[] };
    dataZoom?: unknown[];
  }>,
}));

vi.mock("@font/api", () => ({
  useMutation: () => ({ mutateAsync: statsMock }),
}));

vi.mock("echarts-for-react", () => ({
  default: ({
    option,
  }: {
    option: {
      series?: Array<{ itemStyle?: { color?: string } }>;
      xAxis?: { data?: string[] };
      dataZoom?: unknown[];
    };
  }) => {
    chartOptions.push(option);
    return <div data-testid="chart">{option.series?.length ?? 0}</div>;
  },
}));

describe("EnglishStats", () => {
  beforeAll(() => {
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
    statsMock.mockReset();
    chartOptions.length = 0;
  });

  it("shows a deliberate empty state instead of empty charts", async () => {
    statsMock.mockResolvedValue({
      levelCount: 0,
      percentage: 0,
      totalCount: 0,
      dailyStats: [],
      partSpeechStatisticalClass: {},
    });

    render(
      <ConfigProvider theme={{ token: { colorPrimary: "#6f4bf2" } }}>
        <MemoryRouter>
          <EnglishStats />
        </MemoryRouter>
      </ConfigProvider>,
    );

    expect(await screen.findByText("还没有学习数据")).toBeInTheDocument();
    expect(screen.queryByText("学习反馈")).not.toBeInTheDocument();
    expect(screen.queryByText("每日新增单词")).not.toBeInTheDocument();
    expect(screen.queryByTestId("chart")).not.toBeInTheDocument();
  });

  it("keeps the summary and charts when learning data exists", async () => {
    statsMock.mockResolvedValue({
      levelCount: 1,
      percentage: 50,
      totalCount: 2,
      dailyStats: [{ date: "2026-07-15", count: 2 }],
      partSpeechStatisticalClass: { 1: 2 },
    });

    render(
      <ConfigProvider theme={{ token: { colorPrimary: "#6f4bf2" } }}>
        <MemoryRouter>
          <EnglishStats />
        </MemoryRouter>
      </ConfigProvider>,
    );

    expect(await screen.findByText("新增单词趋势")).toBeInTheDocument();
    expect(screen.getByText("词性分布")).toBeInTheDocument();
    expect(screen.getAllByTestId("chart")).toHaveLength(2);
    expect(chartOptions[0]?.series?.[0]?.itemStyle?.color).toBe("#6f4bf2");
  });

  it("distinguishes a failed request from an empty library and supports retry", async () => {
    statsMock.mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce({
      levelCount: 1,
      percentage: 50,
      totalCount: 2,
      dailyStats: [],
      partSpeechStatisticalClass: {},
    });
    render(<MemoryRouter><EnglishStats /></MemoryRouter>);
    const retry = await screen.findByRole("button", { name: "重新加载" });
    expect(screen.queryByText("还没有学习数据")).not.toBeInTheDocument();
    await userEvent.click(retry);
    expect(await screen.findByText("暂无词性标注")).toBeInTheDocument();
    expect(statsMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByTestId("chart")).toHaveLength(1);
  });

  it("shows readable counts and shares for terms with multiple parts of speech", async () => {
    statsMock.mockResolvedValue({
      levelCount: 1,
      percentage: 50,
      totalCount: 2,
      dailyStats: [{ date: "2026-07-15", count: 2 }],
      partSpeechStatisticalClass: { 1: 2, 2: 1 },
    });
    render(<MemoryRouter><EnglishStats /></MemoryRouter>);
    expect(await screen.findByText("一般词条占比")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    const verb = screen.getByRole("button", { name: /动词.*2.*66.7%/ });
    expect(verb).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(verb);
    expect(verb).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("33.3%")).toBeInTheDocument();
  });

  it("defaults a year of history to a readable monthly view and keeps every granularity available", async () => {
    const user = userEvent.setup();
    const dailyStats = Array.from({ length: 365 }, (_, index) => ({
      date: new Date(Date.UTC(2025, 0, index + 1))
        .toISOString()
        .slice(0, 10),
      count: 1,
    }));
    statsMock.mockResolvedValue({
      levelCount: 100,
      percentage: 50,
      totalCount: 365,
      dailyStats,
      partSpeechStatisticalClass: { 1: 365 },
    });

    render(
      <ConfigProvider theme={{ token: { colorPrimary: "#6f4bf2" } }}>
        <MemoryRouter>
          <EnglishStats />
        </MemoryRouter>
      </ConfigProvider>,
    );

    expect(await screen.findByRole("radio", { name: "月" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "日" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "周" })).toBeInTheDocument();

    const monthlyOption = chartOptions.filter((option) => option.xAxis).at(-1);
    expect(monthlyOption?.xAxis?.data).toHaveLength(12);
    expect(monthlyOption?.dataZoom).toHaveLength(0);

    await user.click(screen.getByTitle("日"));

    const dailyOption = chartOptions.filter((option) => option.xAxis).at(-1);
    expect(dailyOption?.xAxis?.data).toHaveLength(365);
    expect(dailyOption?.dataZoom).toHaveLength(2);
  });
});
