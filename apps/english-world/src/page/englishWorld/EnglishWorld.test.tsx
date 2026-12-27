import "@testing-library/jest-dom/vitest";
import type React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { message } from "antd";
import type { WordList } from "@/server/word/word.type";
import EnglishWorld from "./EnglishWorld";
import * as reviewDownload from "./wordReview/reviewDownloadApi";

const { requestMock, tablePropsMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  tablePropsMock: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location" data-state={JSON.stringify(location.state)}>
      {`${location.pathname}${location.search}`}
    </div>
  );
}

function LeaveWordLibraryButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate("/englishWorld/stats")}>离开词库</button>;
}

function makeWordList(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    englishWord: `word-${index + 1}`,
    englishType: 0,
    englishLevel: index % 4,
  }));
}

vi.mock("antd", async () => {
  const actual = await vi.importActual<typeof import("antd")>("antd");
  return {
    ...actual,
    Table: (props: Record<string, unknown>) => {
      tablePropsMock(props);
      const columns = (props.columns ?? []) as Array<{ title?: unknown }>;
      const dataSource = (props.dataSource ?? []) as WordList[];
      const rowSelection = props.rowSelection as
        | {
            selectedRowKeys?: React.Key[];
            onChange?: (keys: React.Key[]) => void;
          }
        | undefined;
      const locale = props.locale as { emptyText?: React.ReactNode } | undefined;
      return (
        <div data-testid="word-table">
          {columns.map((column, index) =>
            typeof column.title === "string" ? (
              <span key={`${column.title}-${index}`}>{column.title}</span>
            ) : null,
          )}
          {dataSource.map((word) => (
            <label key={word.id}>
              <input
                aria-label={`选择 ${word.englishWord}`}
                type="checkbox"
                checked={rowSelection?.selectedRowKeys?.includes(word.id) ?? false}
                onChange={(event) =>
                  rowSelection?.onChange?.(
                    event.target.checked
                      ? [...(rowSelection.selectedRowKeys ?? []), word.id]
                      : (rowSelection.selectedRowKeys ?? []).filter((id) => id !== word.id),
                  )
                }
              />
              {word.englishWord}
            </label>
          ))}
          {locale?.emptyText}
        </div>
      );
    },
  };
});

vi.mock("@font/api", () => ({
  default: requestMock,
  useMutation: () => ({
    mutateAsync: vi.fn(() => Promise.resolve(false)),
    isPending: false,
  }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: 7, username: "tester" },
    logout: vi.fn(),
  }),
}));

vi.mock("./cockpit/LearningCockpitPage", () => ({
  LearningCockpitPage: () => <div>Mock Cockpit</div>,
}));

vi.mock("./component/EnglishStats", () => ({
  EnglishStats: () => <div>Mock Stats</div>,
}));

vi.mock("./component/WordAgentTab", () => ({
  WordAgentTab: () => <div>Mock AI Word Query</div>,
}));

vi.mock("./contextLab/ContextLabPage", () => ({
  ContextLabPage: () => <div>Mock Context Lab</div>,
}));

vi.mock("./memoryMap/MemoryMapPage", () => ({
  MemoryMapPage: () => <div>Mock Memory Map</div>,
}));

describe("EnglishWorld ToC routing", () => {
  beforeEach(() => {
    requestMock.mockReset();
    requestMock.mockResolvedValue({
      list: [],
      total: 0,
      totalPages: 0,
    });
    tablePropsMock.mockClear();
  });

  beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("renders the word library when pathname is /englishWorld/words", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "我的单词" })).toBeInTheDocument();
    expect(screen.getByText("全部词条")).toBeInTheDocument();
    expect(screen.queryByText("词汇资产")).not.toBeInTheDocument();
    expect(
      screen.queryByText("集中管理释义、音标、掌握程度和学习来源。"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("保留筛选字段、表格列和添加/编辑单词字段"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "AI 查词" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "单词复习进度" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下载单词" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "更多工具" })).not.toBeInTheDocument();
    expect(screen.queryByText("制作复习手册")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "中文" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "英文" })).toBeInTheDocument();
    expect(screen.queryByText("Mock Cockpit")).not.toBeInTheDocument();

    // 高级筛选默认收起，展开后可见时间/音标等字段
    await user.click(screen.getByRole("button", { name: /更多筛选/ }));
    expect(await screen.findByText("时间范围")).toBeInTheDocument();
    expect(screen.getAllByText("音标").length).toBeGreaterThan(0);
    expect(screen.getAllByText("类型").length).toBeGreaterThan(0);
    expect(screen.getAllByText("掌握程度").length).toBeGreaterThan(0);
  });

  it("opens a download preview directly for selected words", async () => {
    const user = userEvent.setup();
    requestMock.mockResolvedValue({ list: makeWordList(2), total: 2, totalPages: 1 });
    const preview = vi.spyOn(reviewDownload, "previewReview").mockResolvedValue({
      count: 1, rows: [["word-2", "示例释义", "线索"]], revision: "1",
    });
    try {
      render(
        <MemoryRouter initialEntries={["/englishWorld/words"]}>
          <EnglishWorld />
        </MemoryRouter>,
      );

      await user.click(await screen.findByRole("checkbox", { name: "选择 word-2" }));
      expect(preview).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "下载单词" }));
      const dialog = await screen.findByRole("dialog", { name: "下载单词" });
      expect(await within(dialog).findByText("示例释义")).toBeInTheDocument();
      expect(preview).toHaveBeenCalledWith(
        { scope: "selected", ids: [2] },
        expect.any(AbortSignal),
      );
    } finally {
      preview.mockRestore();
    }
  });

  it("opens mixed-memory setup only from an explicit word selection", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/english/filterWordList") {
        return { list: makeWordList(2), total: 2, totalPages: 1 };
      }
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        const wordIds = (descriptor.data as { wordIds: number[] }).wordIds;
        return {
          wordCount: wordIds.length,
          estimatedSeconds: 35,
          modeCapabilities: [{ mode: "listening", status: "enabled" }],
          words: wordIds.map((wordId, sourceOrder) => ({
            wordId,
            sourceOrder,
            primaryMode: "listening",
            eligibleModes: ["listening"],
            audioEligibility: "eligible",
            adaptationStatus: "adapted",
          })),
          blocks: [],
        };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/englishWorld/words"]}>
          <EnglishWorld />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const startButton = await screen.findByRole("button", { name: "听写与练习" });
    expect(startButton).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "选择 word-1" }));
    expect(startButton).toBeEnabled();
    await user.click(startButton);

    expect(screen.getByRole("dialog", { name: "选择练习方式" })).toBeVisible();
    expect(screen.getByText("本次 1 个词")).toBeInTheDocument();
    const previewCall = await waitFor(() => {
      const call = requestMock.mock.calls.find(
        ([descriptor]) => descriptor.url === "/learning-session/preview",
      );
      expect(call).toBeDefined();
      return call;
    });
    expect(previewCall?.[0].data.wordIds).toEqual([1]);
  });

  it("keeps a named selection across searches, page changes and views, removes one or clears all", async () => {
    const words = ["probe", "detect", "magnetic"].map((englishWord, i) => ({ id: i + 1, englishWord }));
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/english/filterWordList") {
        const match = data.englishWord
          ? words.filter(w => w.englishWord === data.englishWord)
          : data.page === 2 ? [words[2]] : words.slice(0, 2);
        return { list: match, total: data.englishWord ? match.length : 11, totalPages: 2 };
      }
      if (url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }] };
      }
      if (url === "/learning-session/preview") {
        return { wordCount: data.wordIds.length, estimatedSeconds: 70, words: [], blocks: [] };
      }
      return [];
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/englishWorld/words"]}><EnglishWorld /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByLabelText("选择 probe"));
    const input = screen.getByPlaceholderText("搜索单词或短语");
    fireEvent.change(input, { target: { value: "detect" } });
    await waitFor(() => expect(screen.queryByLabelText("选择 probe")).toBeNull());
    fireEvent.click(screen.getByLabelText("选择 detect"));
    fireEvent.change(input, { target: { value: "missing" } });
    fireEvent.click(await screen.findByText("清空筛选"));
    expect(await screen.findByLabelText("选择 probe")).toBeChecked();
    fireEvent.click(screen.getByTitle("2"));
    await screen.findByLabelText("选择 magnetic");
    fireEvent.click(screen.getByLabelText("全选当前页"));
    expect(screen.getByText("已选 3 个词")).toBeVisible();
    fireEvent.click(screen.getByLabelText("全选当前页"));
    expect(screen.getByText("已选 2 个词")).toBeVisible();
    fireEvent.click(screen.getByLabelText("选择 magnetic"));
    fireEvent.click(screen.getByText("表格"));
    fireEvent.click(screen.getByLabelText("查看已选词"));
    const list = await screen.findByRole("dialog", { name: "已选 3 个词" });
    expect(within(list).getByRole("button", { name: "移除 magnetic" })).toBeEnabled();
    expect(within(list).getByRole("button", { name: "移除 probe" })).toBeEnabled();
    fireEvent.click(within(list).getByRole("button", { name: "移除 detect" }));
    fireEvent.click(within(list).getByRole("button", { name: "完成" }));
    fireEvent.click(screen.getByLabelText("听写与练习"));
    await waitFor(() => expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
      url: "/learning-session/preview", data: expect.objectContaining({ wordIds: [1, 3] }),
    })));
    expect(requestMock.mock.calls.some(([config]) => config.url === "/learning-session/create")).toBe(false);
  });

  it("previews and modifies only checked words on this page, leaving off-page selections untouched", async () => {
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/english/updateEnglishWordLevel") return true;
      if (url !== "/english/filterWordList") return [];
      return { list: [makeWordList(2)[data.page - 1]], total: 11, totalPages: 2 };
    });
    render(<MemoryRouter initialEntries={["/englishWorld/words"]}><EnglishWorld /></MemoryRouter>);
    fireEvent.click(await screen.findByLabelText("选择 word-1"));
    fireEvent.click(screen.getByTitle("2"));
    fireEvent.click(await screen.findByLabelText("选择 word-2"));
    fireEvent.click(screen.getByText("表格"));
    fireEvent.click(screen.getByLabelText("批量设为精通"));
    const modal = await screen.findByRole("dialog", {name: "将本页已选的 1 个词设为「精通」？"});
    expect(within(modal).getByText("word-2")).toBeInTheDocument();
    expect(within(modal).queryByText("word-1")).not.toBeInTheDocument();
    const writes = () => requestMock.mock.calls.filter(([call]) => call.url === "/english/updateEnglishWordLevel");
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(modal).getByRole("button", { name: "确认修改" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0].data).toEqual({ id: 2, englishLevel: 3 });
    expect(screen.getByText("已选 2 个词")).toBeVisible();
  });

  it("passes only account-scoped names to listening for words selected across pages", async () => {
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url !== "/english/filterWordList") return [];
      const word = data.page === 2
        ? { id: 25, englishWord: "probe" }
        : { id: 1, englishWord: "detect" };
      return { list: [{ ...word, englishNote: "private" }], total: 11, totalPages: 2 };
    });
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
        <LocationProbe />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByLabelText("选择 detect"));
    fireEvent.click(screen.getByTitle("2"));
    fireEvent.click(await screen.findByLabelText("选择 probe"));
    fireEvent.click(screen.getByText("表格"));
    fireEvent.click(screen.getByText("选词听力填空（1～10词）"));
    const destination = screen.getByTestId("location");
    expect(destination.textContent).toBe("/englishWorld/ai-listening?wordIds=1,25");
    expect(JSON.parse(destination.dataset.state!)).toEqual({
      listeningSelection: { userId: 7, names: { 1: "detect", 25: "probe" } },
    });
  });

  it("blocks more than twenty selected words before setup or preview", async () => {
    requestMock.mockResolvedValue({
      list: makeWordList(21),
      total: 21,
      totalPages: 1,
    });
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );
    await screen.findByRole("checkbox", { name: "选择 word-21" });
    fireEvent.click(screen.getByText("表格"));
    await screen.findByTestId("word-table");
    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      rowSelection?: { onChange?: (keys: React.Key[]) => void };
    };

    act(() => {
      tableProps.rowSelection?.onChange?.(
        Array.from({ length: 21 }, (_, index) => index + 1),
      );
    });

    expect(screen.getByRole("alert")).toHaveTextContent("一次最多 20 个单词");
    expect(screen.getByRole("button", { name: "听写与练习" })).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "选择练习方式" })).not.toBeInTheDocument();
    expect(
      requestMock.mock.calls.some(
        ([descriptor]) => descriptor.url === "/learning-session/preview",
      ),
    ).toBe(false);
    expect(
      requestMock.mock.calls.some(
        ([descriptor]) => descriptor.url === "/learning-session/create",
      ),
    ).toBe(false);
  });

  it("fills and automatically searches the word from the URL", async () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/englishWorld/words?englishWord=urban+farming",
        ]}
      >
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("textbox", { name: "英文" })).toHaveValue(
      "urban farming",
    );

    await waitFor(() => {
      const filterCalls = requestMock.mock.calls.filter(
        ([config]) => config.url === "/english/filterWordList",
      );
      expect(filterCalls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          url: "/english/filterWordList",
          method: "POST",
          data: {
            englishWord: "urban farming",
            page: 1,
            pageSize: 10,
          },
        }),
      );
    });

    expect(screen.getByRole("textbox", { name: "中文" })).toHaveValue("");
  });

  it("uses the shared collapsible shell without hiding the word library", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "收起侧栏" }));

    expect(container.querySelector(".english-world-shell-collapsed")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "我的单词" })).toBeInTheDocument();
  });

  it("shows a useful Chinese empty state for a new word library", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("表格"));
    expect(await screen.findByText("添加第一个单词，之后就能练听写")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加第一个单词" })).toBeInTheDocument();
  });

  it("submits trimmed searches with Enter and keeps extra filters collapsed", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={["/englishWorld/words"]}><EnglishWorld /></MemoryRouter>);
    expect(screen.queryByText("时间范围")).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("搜索单词或短语"), "  apple  {Enter}");
    await waitFor(() => expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ englishWord: "apple", page: 1 }),
    })));
  });

  it("preserves advanced filters when collapsed and submitted again", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={["/englishWorld/words"]}><EnglishWorld /></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: /更多筛选/ }));
    await user.click(screen.getByLabelText("类型"));
    await user.click(screen.getByText("短语", { selector: ".ant-select-item-option-content" }));
    await user.click(screen.getByRole("button", { name: /收起筛选/ }));
    await user.click(screen.getByRole("button", { name: /查\s*询/ }));
    await waitFor(() => expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ englishType: 1 }) })));
  });

  it("renders the word filters as a compact management toolbar", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    const filterPanel = screen.getByLabelText("词库筛选");
    const filterForm = container.querySelector(".english-world-filter-form");

    expect(filterPanel).toHaveClass("english-world-filter-panel");
    expect(filterForm).toHaveClass("english-world-filter-form-compact");
    expect(
      container.querySelector(".english-world-filter-grid"),
    ).toBeInTheDocument();
    expect(
      container.querySelector(".english-world-filter-actions"),
    ).toBeInTheDocument();
  });

  it("uses page scrolling for small pages and virtual rendering for large pages", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));
    let tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      virtual?: boolean;
      scroll?: { x?: number; y?: number | string };
      pagination?: { pageSizeOptions?: string[]; onChange?: (page: number, size: number) => void };
    };

    expect(tableProps).toBeDefined();
    expect(tableProps.virtual).toBe(false);
    expect(tableProps.scroll?.y).toBeUndefined();
    act(() => tableProps.pagination?.onChange?.(1, 50));
    tableProps = tablePropsMock.mock.calls.at(-1)?.[0];
    expect(tableProps.virtual).toBe(true);
    expect(tableProps.scroll).toEqual(
      expect.objectContaining({ x: 1118, y: expect.any(Number) }),
    );
    expect(tableProps.pagination?.pageSizeOptions).toContain("500");
  });

  it("exposes notes through expandable table rows beside the word", async () => {
    const user = userEvent.setup();
    const record: WordList = {
      id: 7,
      englishWord: "preserve",
      englishPhonetic: "/prɪˈzɜːv/",
      englishChinese: "保护；保存",
      englishType: 0,
      englishLevel: 1,
      englishNote: "first line\nsecond line",
    };

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));

    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{ dataIndex?: string }>;
      expandable?: {
        expandRowByClick?: boolean;
        rowExpandable?: (word: WordList) => boolean;
        expandedRowRender?: (word: WordList) => React.ReactNode;
        expandIcon?: (props: {
          expanded: boolean;
          onExpand: (word: WordList, event: React.MouseEvent) => void;
          record: WordList;
        }) => React.ReactNode;
      };
    };

    expect(
      tableProps.columns?.some(
        (column) => column.dataIndex === "englishNote",
      ),
    ).toBe(false);
    expect(tableProps.expandable?.expandRowByClick).toBe(false);
    expect(tableProps.expandable?.rowExpandable?.(record)).toBe(true);
    expect(
      tableProps.expandable?.rowExpandable?.({
        ...record,
        englishNote: "  \n ",
      }),
    ).toBe(false);

    render(<>{tableProps.expandable?.expandedRowRender?.(record)}</>);
    expect(screen.getByText("first line second line")).toBeInTheDocument();

    const onExpand = vi.fn();
    render(
      <>{
        tableProps.expandable?.expandIcon?.({
          expanded: false,
          onExpand,
          record,
        })
      }</>,
    );
    await user.click(
      screen.getByRole("button", { name: "展开 preserve 的笔记" }),
    );
    expect(onExpand).toHaveBeenCalledWith(record, expect.anything());

    await user.click(
      screen.getByRole("button", { name: "编辑 preserve 的笔记" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "preserve · 编辑笔记" }),
    ).toBeInTheDocument();
  });

  it("marks note-bearing words next to the word instead of in a remote column", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));

    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{
        dataIndex?: string;
        render?: (
          value: string,
          record: WordList,
          index: number,
        ) => React.ReactNode;
      }>;
    };
    const wordColumn = tableProps.columns?.find(
      (column) => column.dataIndex === "englishWord",
    );
    const record: WordList = {
      id: 8,
      englishWord: "insect",
      englishType: 0,
      englishLevel: 0,
      englishNote: "原始词形：insects",
    };

    const noteWord = render(
      <MemoryRouter>{wordColumn?.render?.("insect", record, 0)}</MemoryRouter>,
    );
    expect(screen.getByText("有笔记")).toHaveClass("word-note-indicator");
    noteWord.unmount();

    render(
      <MemoryRouter>
        {wordColumn?.render?.(
          "insect",
          { ...record, englishNote: "  \n " },
          0,
        )}
      </MemoryRouter>,
    );
    expect(screen.queryByText("有笔记")).not.toBeInTheDocument();
  });

  it("renders note text directly inside card view", async () => {
    const user = userEvent.setup();
    requestMock.mockResolvedValue({
      list: [
        {
          id: 9,
          englishWord: "preserve",
          englishPhonetic: "/prɪˈzɜːv/",
          englishChinese: "保护；保存",
          englishType: 0,
          englishLevel: 1,
          englishPartSpeech: [1],
          englishNote: "常见搭配 preserve food / preserve evidence",
        },
      ],
      total: 1,
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));

    expect(await screen.findByText("我的笔记")).toBeInTheDocument();
    expect(
      screen.getByText("常见搭配 preserve food / preserve evidence"),
    ).toBeInTheDocument();
    expect(screen.queryByText("有笔记")).not.toBeInTheDocument();
  });

  it("renders context lab references as readable source buttons in the table", () => {
    window.localStorage.setItem(
      "english-world:word-table-columns",
      JSON.stringify(["englishWord", "englishReference"]),
    );
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));

    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{
        title?: string;
        dataIndex?: string;
        render?: (value: string) => React.ReactNode;
      }>;
    };
    const referenceColumn = tableProps.columns?.find(
      (column) => column.dataIndex === "englishReference",
    );

    expect(referenceColumn).toBeDefined();
    render(
      <MemoryRouter>
        {referenceColumn?.render?.(
          "/englishWorld/context-lab?taskId=12&word=urban+farming",
        )}
      </MemoryRouter>,
    );

    const referenceButton = screen.getByRole("button", {
      name: "来自阅读 · 练习包 #12",
    });
    expect(referenceButton).toHaveClass("word-reference-link-internal");
  });

  it("opens a context lab reference in the word library instead of routing immediately", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation((config) => {
      if (config.url === "/context-lab/detail") {
        return Promise.resolve({
          id: 12,
          taskId: 12,
          status: "succeeded",
          sourceType: "custom",
          words: ["urban farming"],
          articleExerciseId: 88,
          article:
            "Urban Farming\n\nUrban farming improves local food supply.",
          questions: [
            {
              id: "q1",
              stem: "What is the passage about?",
              options: ["Urban farming", "Space travel"],
            },
          ],
        });
      }
      return Promise.resolve({ list: [], total: 0, totalPages: 0 });
    });

    window.localStorage.setItem(
      "english-world:word-table-columns",
      JSON.stringify(["englishWord", "englishReference"]),
    );
    const { container } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));

    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{
        dataIndex?: string;
        render?: (
          value: string,
          record?: Record<string, unknown>,
        ) => React.ReactNode;
      }>;
    };
    const referenceColumn = tableProps.columns?.find(
      (column) => column.dataIndex === "englishReference",
    );

    render(
      <MemoryRouter>
        {referenceColumn?.render?.(
          "/englishWorld/context-lab?taskId=12&word=urban+farming",
        )}
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "来自阅读 · 练习包 #12" }),
    );

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/context-lab/detail",
          method: "POST",
          data: { taskId: 12 },
        }),
      );
    });
    expect(screen.getByTestId("word-table")).toBeInTheDocument();
    const dialog = await screen.findByRole("dialog", {
      name: /单词来源文章/,
    });
    expect(dialog).toBeInTheDocument();
    expect(container).not.toHaveTextContent("Mock Context Lab");
    expect(
      within(dialog).getByRole("button", { name: "占满屏幕" }),
    ).toBeInTheDocument();
  });

  it("translates the source article and reuses the cached result when toggled", async () => {
    const user = userEvent.setup();
    const article =
      "Urban Farming\n\nUrban farming improves local food supply.\n\nIt also strengthens communities.\n\nLong-term planning remains essential.";
    requestMock.mockImplementation((config) => {
      if (config.url === "/context-lab/detail") {
        return Promise.resolve({
          id: 12,
          taskId: 12,
          status: "succeeded",
          sourceType: "custom",
          words: ["urban farming"],
          article,
          questions: [],
        });
      }
      if (config.url === "/context-lab/translate-article") {
        return Promise.resolve({
          translations: [
            "城市农业",
            "城市农业改善了当地的食品供应。",
            "它也增强了社区凝聚力。",
            "长期规划仍然至关重要。",
          ],
        });
      }
      return Promise.resolve({ list: [], total: 0, totalPages: 0 });
    });

    window.localStorage.setItem(
      "english-world:word-table-columns",
      JSON.stringify(["englishWord", "englishReference"]),
    );
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText("表格"));
    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{
        dataIndex?: string;
        render?: (value: string) => React.ReactNode;
      }>;
    };
    const referenceColumn = tableProps.columns?.find(
      (column) => column.dataIndex === "englishReference",
    );
    render(
      <MemoryRouter>
        {referenceColumn?.render?.(
          "/englishWorld/context-lab?taskId=12&word=urban+farming",
        )}
      </MemoryRouter>,
    );
    await user.click(
      screen.getByRole("button", { name: "来自阅读 · 练习包 #12" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: /单词来源文章/,
    });
    await user.click(
      within(dialog).getByRole("button", { name: "翻译全文" }),
    );
    expect(
      await within(dialog).findByText("城市农业改善了当地的食品供应。"),
    ).toBeInTheDocument();
    expect(
      requestMock.mock.calls.filter(
        ([config]) => config.url === "/context-lab/translate-article",
      ),
    ).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: "隐藏译文" }));
    expect(
      within(dialog).queryByText("城市农业改善了当地的食品供应。"),
    ).not.toBeInTheDocument();
  });

  it("shows a stale reference state when the source task has been deleted", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation((config) => {
      if (config.url === "/context-lab/detail") {
        return Promise.reject({
          code: 404,
          message: "生成任务不存在或无权限",
        });
      }
      return Promise.resolve({ list: [], total: 0, totalPages: 0 });
    });

    window.localStorage.setItem(
      "english-world:word-table-columns",
      JSON.stringify(["englishWord", "englishReference"]),
    );
    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("表格"));

    const tableProps = tablePropsMock.mock.calls.at(-1)?.[0] as {
      columns?: Array<{
        dataIndex?: string;
        render?: (
          value: string,
          record?: Record<string, unknown>,
        ) => React.ReactNode;
      }>;
    };
    const referenceColumn = tableProps.columns?.find(
      (column) => column.dataIndex === "englishReference",
    );

    render(
      <MemoryRouter>
        {referenceColumn?.render?.(
          "/englishWorld/context-lab?taskId=16&word=undergone",
          {
            id: 1,
            englishWord: "undergone",
            englishReference:
              "/englishWorld/context-lab?taskId=16&word=undergone",
          },
        )}
      </MemoryRouter>,
    );

    await user.click(
      screen.getByRole("button", { name: "来自阅读 · 练习包 #16" }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /单词来源文章/,
    });
    expect(within(dialog).getByText(/来源引用已失效/)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "开始练习" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "编辑词条" }),
    ).toBeInTheDocument();
  });

  it("switches the word library between dictionary, table and card views", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    // 默认词典视图（沿用「词库列表视图」标签）
    expect(screen.getByLabelText("词库列表视图")).toBeInTheDocument();
    expect(screen.queryByLabelText("词库表格视图")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("词库卡片视图")).not.toBeInTheDocument();

    await user.click(screen.getByText("表格"));
    expect(screen.getByLabelText("词库表格视图")).toBeInTheDocument();
    expect(screen.queryByLabelText("词库列表视图")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem("english-world:word-library-view"),
    ).toBe("table");

    await user.click(screen.getByText("卡片"));
    expect(screen.getByLabelText("词库卡片视图")).toBeInTheDocument();
    expect(screen.queryByLabelText("词库表格视图")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem("english-world:word-library-view"),
    ).toBe("card");

    await user.click(screen.getByText("词典"));
    expect(screen.getByLabelText("词库列表视图")).toBeInTheDocument();
    expect(
      window.localStorage.getItem("english-world:word-library-view"),
    ).toBe("dictionary");
  });

  it("keeps the legacy list preference on the dictionary view", () => {
    window.localStorage.setItem("english-world:word-library-view", "list");

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText("词库列表视图")).toBeInTheDocument();
    expect(screen.queryByLabelText("词库表格视图")).not.toBeInTheDocument();
  });

  it("restores the saved card view when the word library opens", () => {
    window.localStorage.setItem("english-world:word-library-view", "card");

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText("词库列表视图")).not.toBeInTheDocument();
    expect(screen.getByLabelText("词库卡片视图")).toBeInTheDocument();
  });

  it("only renders an image area in card view when a word has an image", async () => {
    const user = userEvent.setup();
    requestMock.mockResolvedValue({
      list: [
        {
          id: 1,
          englishWord: "memorable",
          englishPhonetic: "/ˈmem.ər.ə.bəl/",
          englishChinese: "难忘的、值得纪念的",
          englishType: 0,
          englishLevel: 0,
          englishPartSpeech: [3],
        },
      ],
      total: 1,
      totalPages: 1,
    });
    const { container } = render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("memorable");

    expect(screen.getByLabelText("词库卡片视图")).toBeInTheDocument();
    expect(container.querySelector(".word-card-image-placeholder")).toBeNull();
  });

  it("updates one card mastery level without opening the edit modal", async () => {
    const user = userEvent.setup();
    let persistedLevel = 1;
    requestMock.mockImplementation((config: {
      url?: string;
      data?: { englishLevel?: number };
    }) => {
      if (config.url === "/english/updateEnglishWordLevel") {
        persistedLevel = config.data?.englishLevel ?? persistedLevel;
        return Promise.resolve(true);
      }
      return Promise.resolve({
        list: [
          {
            id: 21,
            englishWord: "humor",
            englishChinese: "幽默",
            englishType: 0,
            englishLevel: persistedLevel,
            englishPartSpeech: [1],
          },
        ],
        total: 1,
        totalPages: 1,
      });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("humor");
    await user.click(
      screen.getByRole("button", {
        name: "修改 humor 的掌握程度，当前一般",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /熟练/ }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith({
        url: "/english/updateEnglishWordLevel",
        method: "POST",
        data: { id: 21, englishLevel: 2 },
        config: { suppressErrorMessage: true },
      });
    });
    await waitFor(() => {
      const listCalls = requestMock.mock.calls.filter(
        ([config]) => config.url === "/english/filterWordList",
      );
      expect(listCalls).toHaveLength(2);
    });
    expect(
      screen.getByRole("button", {
        name: "修改 humor 的掌握程度，当前熟练",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("selects the current card page and updates mastery in one batch", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/english/updateEnglishWordLevel") {
        return Promise.resolve(true);
      }
      return Promise.resolve({
        list: [
          {
            id: 21,
            englishWord: "humor",
            englishType: 0,
            englishLevel: 1,
          },
          {
            id: 22,
            englishWord: "march",
            englishType: 0,
            englishLevel: 0,
          },
        ],
        total: 2,
        totalPages: 1,
      });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("humor");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));

    expect(screen.getByText("已选 2 个词")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "批量设为精通" }));
    await user.click(await screen.findByRole("button", { name: "确认修改" }));

    await waitFor(() => {
      const levelCalls = requestMock.mock.calls.filter(
        ([config]) => config.url === "/english/updateEnglishWordLevel",
      );
      expect(levelCalls).toHaveLength(2);
      expect(levelCalls.map(([config]) => config.data)).toEqual(
        expect.arrayContaining([
          { id: 21, englishLevel: 3 },
          { id: 22, englishLevel: 3 },
        ]),
      );
    });
    await waitFor(() => {
      const listCalls = requestMock.mock.calls.filter(
        ([config]) => config.url === "/english/filterWordList",
      );
      expect(listCalls).toHaveLength(2);
    });
  });

  it("requires at least three cards before opening batch context generation", async () => {
    const user = userEvent.setup();
    requestMock.mockResolvedValue({
      list: makeWordList(2),
      total: 2,
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));

    expect(
      screen.getByRole("button", { name: "生成语境题" }),
    ).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "生成语境练习" })).toBeNull();
  });

  it("rejects more than twenty selected cards without opening the modal", async () => {
    const user = userEvent.setup();
    const warningSpy = vi
      .spyOn(message, "warning")
      .mockImplementation(() => undefined as never);
    requestMock.mockResolvedValue({
      list: makeWordList(21),
      total: 21,
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));
    await user.click(screen.getByRole("button", { name: "生成语境题" }));

    expect(warningSpy).toHaveBeenCalledWith(
      "每次最多选择 20 个词，请减少选择",
    );
    expect(screen.queryByRole("dialog", { name: "生成语境练习" })).toBeNull();
    expect(
      requestMock.mock.calls.filter(
        ([config]) => config.url === "/context-lab/generate-task",
      ),
    ).toHaveLength(0);
  }, 60_000);

  it("creates one configured custom task and navigates to its focused status", async () => {
    const user = userEvent.setup();
    const words = makeWordList(3);
    let resolveTask: ((value: unknown) => void) | undefined;
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/context-lab/generate-task") {
        return new Promise((resolve) => {
          resolveTask = resolve;
        });
      }
      return Promise.resolve({ list: words, total: 3, totalPages: 1 });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
        <LocationProbe />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));
    await user.click(screen.getByRole("button", { name: "生成语境题" }));

    const dialog = screen.getByRole("dialog", { name: "生成语境练习" });
    expect(within(dialog).getByText("已选 3/20")).toBeInTheDocument();
    expect(within(dialog).queryByText("生成模型")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/GPT/i)).not.toBeInTheDocument();
    const band = within(dialog).getByRole("spinbutton", {
      name: "目标难度（雅思参考）",
    });
    await user.clear(band);
    await user.type(band, "7.5");
    await user.click(within(dialog).getByRole("button", { name: "开始生成" }));
    await user.click(within(dialog).getByRole("button", { name: "开始生成" }));

    await waitFor(() => {
      expect(
        requestMock.mock.calls.filter(
          ([config]) => config.url === "/context-lab/generate-task",
        ),
      ).toHaveLength(1);
    });
    expect(requestMock).toHaveBeenCalledWith({
      url: "/context-lab/generate-task",
      method: "POST",
      data: {
        sourceType: "custom",
        words: ["word-1", "word-2", "word-3"],
        ieltsBand: 7.5,
        modelProvider: "deepseek",
      },
      __responseType: undefined,
    });

    resolveTask?.({
      id: 44,
      taskId: 44,
      status: "pending",
      sourceType: "custom",
      words: ["word-1", "word-2", "word-3"],
    });

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/englishWorld/context-lab?source=word-library&taskId=44",
      );
    });
  });

  it("keeps the batch modal and configuration after task creation fails", async () => {
    const user = userEvent.setup();
    const errorSpy = vi
      .spyOn(message, "error")
      .mockImplementation(() => undefined as never);
    const words = makeWordList(3);
    requestMock.mockImplementation((config: { url?: string }) =>
      config.url === "/context-lab/generate-task"
        ? Promise.reject(new Error("AI 服务暂不可用"))
        : Promise.resolve({ list: words, total: 3, totalPages: 1 }),
    );

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));
    await user.click(screen.getByRole("button", { name: "生成语境题" }));
    const dialog = screen.getByRole("dialog", { name: "生成语境练习" });
    const band = within(dialog).getByRole("spinbutton", {
      name: "目标难度（雅思参考）",
    });
    await user.clear(band);
    await user.type(band, "7.5");
    await user.click(within(dialog).getByRole("button", { name: "开始生成" }));

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("AI 服务暂不可用");
    });
    expect(screen.getByRole("dialog", { name: "生成语境练习" })).toBeVisible();
    expect(screen.getByText("已选 3/20")).toBeInTheDocument();
    expect(band).toHaveValue("7.5");
  });

  it("keeps the batch modal open when Escape is pressed during a failed creation", async () => {
    const user = userEvent.setup();
    const errorSpy = vi
      .spyOn(message, "error")
      .mockImplementation(() => undefined as never);
    const words = makeWordList(3);
    let rejectTask: ((reason?: unknown) => void) | undefined;
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/context-lab/generate-task") {
        return new Promise((_, reject) => {
          rejectTask = reject;
        });
      }
      return Promise.resolve({ list: words, total: 3, totalPages: 1 });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));
    await user.click(screen.getByRole("button", { name: "生成语境题" }));
    const dialog = screen.getByRole("dialog", { name: "生成语境练习" });
    const band = within(dialog).getByRole("spinbutton", {
      name: "目标难度（雅思参考）",
    });
    await user.clear(band);
    await user.type(band, "7.5");
    await user.click(within(dialog).getByRole("button", { name: "开始生成" }));

    await waitFor(() => {
      expect(
        requestMock.mock.calls.filter(
          ([config]) => config.url === "/context-lab/generate-task",
        ),
      ).toHaveLength(1);
    });
    fireEvent.keyDown(dialog.parentElement as HTMLElement, {
      code: "Escape",
      key: "Escape",
      keyCode: 27,
    });
    rejectTask?.(new Error("AI 服务暂不可用"));

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("AI 服务暂不可用");
    });
    expect(screen.getByRole("dialog", { name: "生成语境练习" })).toBeVisible();
    expect(screen.getByText("已选 3/20")).toBeInTheDocument();
    expect(screen.getByText("已选 3 个词")).toBeInTheDocument();
    expect(band).toHaveValue("7.5");
  });

  it("blocks context generation while a batch mastery update is in flight", async () => {
    const user = userEvent.setup();
    const words = makeWordList(3);
    let resolveLevelUpdate: (success: boolean) => void = () => undefined;
    const pendingLevelUpdate = new Promise<boolean>((resolve) => {
      resolveLevelUpdate = resolve;
    });
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/english/updateEnglishWordLevel") {
        return pendingLevelUpdate;
      }
      return Promise.resolve({ list: words, total: 3, totalPages: 1 });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    fireEvent.click(screen.getByText("批量管理"));
    fireEvent.click(screen.getByText("全选当前页"));
    await user.click(screen.getByLabelText("批量设为精通"));
    await user.click(await screen.findByRole("button", { name: "确认修改" }));

    const generateButton = screen.getByLabelText("生成语境题");
    expect(generateButton).toBeDisabled();
    await user.click(generateButton);
    expect(screen.queryByRole("dialog", { name: "生成语境练习" })).toBeNull();
    expect(
      requestMock.mock.calls.filter(
        ([config]) => config.url === "/context-lab/generate-task",
      ),
    ).toHaveLength(0);

    await act(async () => {
      resolveLevelUpdate(true);
    });
  });

  it("does not redirect or announce success when task creation resolves after navigation", async () => {
    const user = userEvent.setup();
    const successSpy = vi
      .spyOn(message, "success")
      .mockImplementation(() => undefined as never);
    const words = makeWordList(3);
    let resolveTask: (task: unknown) => void = () => undefined;
    const pendingTask = new Promise((resolve) => {
      resolveTask = resolve;
    });
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/context-lab/generate-task") return pendingTask;
      return Promise.resolve({ list: words, total: 3, totalPages: 1 });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
        <LocationProbe />
        <LeaveWordLibraryButton />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("卡片"));
    await screen.findByText("word-1");
    fireEvent.click(screen.getByText("批量管理"));
    fireEvent.click(screen.getByText("全选当前页"));
    await user.click(screen.getByLabelText("生成语境题"));
    await user.click(screen.getByLabelText("开始生成"));
    await waitFor(() => {
      expect(
        requestMock.mock.calls.filter(
          ([config]) => config.url === "/context-lab/generate-task",
        ),
      ).toHaveLength(1);
    });

    await user.click(screen.getByText("离开词库"));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/stats",
    );

    await act(async () => {
      resolveTask({
        id: 50,
        taskId: 50,
        status: "pending",
        sourceType: "custom",
        words: ["word-1", "word-2", "word-3"],
      });
    });

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/englishWorld/stats",
    );
    expect(successSpy).not.toHaveBeenCalledWith("语境练习任务已提交");
  });

  it("rolls back a failed card mastery update", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation((config: { url?: string }) => {
      if (config.url === "/english/updateEnglishWordLevel") {
        return Promise.resolve(false);
      }
      return Promise.resolve({
        list: [
          {
            id: 21,
            englishWord: "humor",
            englishType: 0,
            englishLevel: 1,
          },
        ],
        total: 1,
        totalPages: 1,
      });
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("humor");
    await user.click(
      screen.getByRole("button", {
        name: "修改 humor 的掌握程度，当前一般",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /熟练/ }));

    expect(
      await screen.findByRole("button", {
        name: "修改 humor 的掌握程度，当前一般",
      }),
    ).toBeInTheDocument();
  });

  it("keeps card selection across view changes until explicitly cleared", async () => {
    const user = userEvent.setup();
    requestMock.mockResolvedValue({
      list: [
        {
          id: 21,
          englishWord: "humor",
          englishType: 0,
          englishLevel: 1,
        },
      ],
      total: 1,
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    await user.click(screen.getByText("卡片"));
    await screen.findByText("humor");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("button", { name: "全选当前页" }));
    expect(screen.getByText("已选 1 个词")).toBeInTheDocument();

    await user.click(screen.getByText("词典"));
    await user.click(screen.getByText("卡片"));
    await user.click(screen.getByRole("button", { name: "批量管理" }));

    expect(screen.getByRole("checkbox", { name: "选择 humor" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "清空选择" }));
    expect(screen.getByRole("checkbox", { name: "选择 humor" })).not.toBeChecked();
  });

  it("renders stats when pathname is /englishWorld/stats", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld/stats"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByText("Mock Stats")).toBeInTheDocument();
    expect(screen.queryByText("Mock Cockpit")).not.toBeInTheDocument();
  });

  it("renders AI word query when pathname is /englishWorld/ai-word", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld/ai-word"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByText("Mock AI Word Query")).toBeInTheDocument();
    expect(screen.queryByText("Mock Cockpit")).not.toBeInTheDocument();
  });

  it("keeps legacy hash entries usable for list and stats", () => {
    render(
      <MemoryRouter initialEntries={["/englishWorld#list"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByText("全部词条")).toBeInTheDocument();

    cleanup();

    render(
      <MemoryRouter initialEntries={["/englishWorld#stat"]}>
        <EnglishWorld />
      </MemoryRouter>,
    );

    expect(screen.getByText("Mock Stats")).toBeInTheDocument();
  });
});
