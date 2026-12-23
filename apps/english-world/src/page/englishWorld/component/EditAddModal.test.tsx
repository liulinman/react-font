import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@testing-library/jest-dom/vitest";
import { createElement } from "react";
import type { ModalProps } from "antd";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { EditAddModal } from "./EditAddModal";

const { requestMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
}));

vi.mock("@font/api", () => ({
  default: requestMock,
}));

vi.mock("antd", async () => {
  const actual = await vi.importActual<typeof import("antd")>("antd");
  return {
    ...actual,
    Modal: (props: ModalProps) =>
      createElement(actual.Modal, {
        ...props,
        transitionName: "",
        maskTransitionName: "",
      }),
  };
});

vi.mock("@/server", () => ({
  uploadFile: vi.fn((data: FormData) => ({
    url: "/upload/file",
    method: "POST",
    data,
  })),
}));

describe("EditAddModal AI completion", () => {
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
  });

  beforeEach(() => {
    requestMock.mockResolvedValue({
      words: [
        {
          word: "confront",
          inputStatus: "exact",
          correctionReason: "",
          phonetic: "/kənˈfrʌnt/",
          meaning: "面对；对抗",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    requestMock.mockReset();
  });

  it("protects a dirty word note when navigating back within the app", async () => {
    const router = createMemoryRouter([
      {path:"/previous",element:<p>previous</p>},
      {path:"/words",element:<EditAddModal isModalVisible type="edit" currentRecord={{id:7, englishWord:"find", englishLevel:0, englishType:0, englishNote:"原笔记"}} onOk={vi.fn()} onCancel={vi.fn()} />}
    ], {initialEntries:["/previous","/words"]});
    render(<RouterProvider router={router}/>);
    await waitFor(()=>expect(screen.getByLabelText("笔记")).toHaveValue("原笔记"));
    fireEvent.change(screen.getByLabelText("笔记"),{target:{value:"重要修改"}});
    await act(()=>router.navigate(-1));
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button",{name:"继续编辑"}));
    expect(screen.getByLabelText("笔记")).toHaveValue("重要修改");
  });

  it("keeps the complete form draft while editing a long note in focus mode", async () => {
    const onOk = vi.fn().mockResolvedValue(true);
    render(<EditAddModal isModalVisible type="edit" currentRecord={{id:7, englishWord:"find", englishLevel:0, englishType:0, englishChinese:"原释义", englishNote:"第一行\n第二行"}} onOk={onOk} onCancel={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText("中文")).toHaveValue("原释义"));
    fireEvent.change(screen.getByLabelText("中文"), {target:{value:"新释义"}});
    const verb = screen.getByRole("button", { name: "动词" });
    fireEvent.click(verb);
    expect(verb).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(verb);
    expect(verb).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button",{name:"展开编辑"}));
    expect(screen.getByText(/返回表单后，点击“保存词条”/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("完整笔记"),{target:{value:"修改后\n完整的长笔记"}});
    expect(onOk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"返回表单"}));
    expect(screen.getByLabelText("中文")).toHaveValue("新释义");
    expect(screen.getByLabelText("笔记")).toHaveValue("修改后\n完整的长笔记");
    fireEvent.click(screen.getByRole("button",{name:"保存词条"}));
    await waitFor(()=>expect(onOk).toHaveBeenCalledWith(expect.objectContaining({englishChinese:"新释义",englishNote:"修改后\n完整的长笔记"}),"edit"));
  });

  it("auto-fills empty add-word fields from AI after the word input settles", async () => {
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "confront" },
    });

    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(requestMock).toHaveBeenCalledWith({
      url: "/word-agent/query",
      config: { suppressErrorMessage: true },
      method: "POST",
      data: { word: "confront" },
      __responseType: undefined,
    });

    await waitFor(() => {
      expect(screen.getByLabelText("音标")).toHaveValue("/kənˈfrʌnt/");
      expect(screen.getByLabelText("中文")).toHaveValue("面对；对抗");
    });
    expect(screen.getByRole("button", { name: "动词" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not query AI for consonant-only gibberish", async () => {
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "dfjdfj" },
    });

    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(requestMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.getByLabelText("中文")).toHaveValue("");
  });

  it("ignores AI completion when the returned word does not match the input", async () => {
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "hello",
          inputStatus: "exact",
          correctionReason: "",
          phonetic: "/həˈləʊ/",
          meaning: "你好，喂",
          partOfSpeech: [8],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "illustrate" },
    });

    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(requestMock).toHaveBeenCalledWith({
      url: "/word-agent/query",
      config: { suppressErrorMessage: true },
      method: "POST",
      data: { word: "illustrate" },
      __responseType: undefined,
    });
    expect(screen.getByLabelText("单词名")).toHaveValue("illustrate");
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.getByLabelText("中文")).toHaveValue("");
    expect(screen.getByRole("button", { name: "感叹词" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows an inflection decision and applies it only after explicit use", async () => {
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "这是 run 的现在分词",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(screen.getByText(/running → run/)).toBeVisible();
    expect(screen.getByLabelText("单词名")).toHaveValue("running");
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.getByLabelText("中文")).toHaveValue("");

    fireEvent.change(screen.getByLabelText("中文"), {
      target: { value: "手填含义" },
    });
    fireEvent.click(screen.getByRole("button", { name: "使用建议" }));

    expect(screen.getByLabelText("单词名")).toHaveValue("run");
    expect(screen.getByLabelText("音标")).toHaveValue("/rʌn/");
    expect(screen.getByLabelText("中文")).toHaveValue("手填含义");
    expect(screen.queryByText(/running → run/)).not.toBeInTheDocument();
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it("labels a spelling correction before the user chooses an action", async () => {
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "receive",
          inputStatus: "misspelled",
          correctionReason: "i 和 e 的顺序错误",
          phonetic: "/rɪˈsiːv/",
          meaning: "收到",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "recieve" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(screen.getByText(/可能拼写错误/)).toHaveTextContent(
      "recieve → receive",
    );
    expect(screen.getByLabelText("单词名")).toHaveValue("recieve");
  });

  it("keeps the original word and queries it again after the input changes away and back", async () => {
    const runningResponse = {
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "这是 run 的现在分词",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    };
    requestMock
      .mockResolvedValueOnce(runningResponse)
      .mockResolvedValueOnce({
        words: [
          {
            word: "confront",
            inputStatus: "uncertain",
            correctionReason: "",
            phonetic: "/unused/",
            meaning: "不应填充",
            partOfSpeech: [1],
            examples: [],
            ieltsCase: null,
          },
        ],
      })
      .mockResolvedValueOnce(runningResponse);
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    fireEvent.click(screen.getByRole("button", { name: "保留原词" }));

    expect(screen.getByLabelText("单词名")).toHaveValue("running");
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.queryByText(/running → run/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "confront" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(requestMock).toHaveBeenCalledTimes(3);
    expect(screen.getByText(/running → run/)).toBeVisible();
  });

  it("submits the original word while a correction decision is pending", async () => {
    const onOk = vi.fn();
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "这是 run 的现在分词",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={onOk}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    expect(screen.getByText(/running → run/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "保存词条" }));
    await waitFor(() =>
      expect(onOk).toHaveBeenCalledWith(
        expect.objectContaining({ englishWord: "running" }),
        "add",
      ),
    );
  });

  it("keeps a rejected AI lookup non-blocking", async () => {
    requestMock.mockRejectedValueOnce(new Error("AI 暂时不可用"));
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(await screen.findByText("AI 暂时不可用")).toBeVisible();
    expect(screen.queryByRole("button", { name: "使用建议" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("单词名")).toHaveValue("running");
    expect(screen.getByRole("button", { name: "保存词条" })).toBeEnabled();
  });

  it("does not query AI when the word changes in edit mode", async () => {
    render(
      <EditAddModal
        isModalVisible
        type="edit"
        currentRecord={
          {
            id: 1,
            englishWord: "confront",
            englishLevel: 0,
            englishType: 0,
          } as never
        }
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(requestMock).not.toHaveBeenCalled();
  });

  it.each([
    { input: "confront", returnedWord: "confront", expectedPhonetic: "/legacy/" },
    { input: "illustrate", returnedWord: "hello", expectedPhonetic: "" },
  ])(
    "safely handles a legacy response for $input",
    async ({ input, returnedWord, expectedPhonetic }) => {
      requestMock.mockResolvedValueOnce({
        words: [{
          word: returnedWord,
          phonetic: "/legacy/",
          meaning: "旧响应",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        }],
      });
      render(
        <EditAddModal
          isModalVisible
          type="add"
          onOk={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      fireEvent.change(screen.getByLabelText("单词名"), {
        target: { value: input },
      });
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      await waitFor(() =>
        expect(screen.getByLabelText("音标")).toHaveValue(expectedPhonetic),
      );
    },
  );

  it("ignores a stale correction response after a newer lookup completes", async () => {
    type Deferred = {
      promise: Promise<unknown>;
      resolve: (value: unknown) => void;
    };
    const deferred = (): Deferred => {
      let resolve!: (value: unknown) => void;
      const promise = new Promise((resolvePromise) => {
        resolve = resolvePromise;
      });
      return { promise, resolve };
    };
    const running = deferred();
    const recieve = deferred();
    requestMock
      .mockReturnValueOnce(running.promise)
      .mockReturnValueOnce(recieve.promise);
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "recieve" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    recieve.resolve({
      words: [{
        word: "receive",
        inputStatus: "misspelled",
        correctionReason: "i 和 e 的顺序错误",
        phonetic: "/rɪˈsiːv/",
        meaning: "收到",
        partOfSpeech: [1],
        examples: [],
        ieltsCase: null,
      }],
    });
    expect(await screen.findByText(/recieve → receive/)).toBeVisible();

    running.resolve({
      words: [{
        word: "run",
        inputStatus: "inflected",
        correctionReason: "这是 run 的现在分词",
        phonetic: "/rʌn/",
        meaning: "跑；运行",
        partOfSpeech: [1],
        examples: [],
        ieltsCase: null,
      }],
    });
    await waitFor(() => {
      expect(screen.getByText(/recieve → receive/)).toBeVisible();
      expect(screen.queryByText(/running → run/)).not.toBeInTheDocument();
    });
  });

  it("ignores an uncertain response without filling metadata", async () => {
    requestMock.mockResolvedValueOnce({
      words: [{
        word: "color",
        inputStatus: "uncertain",
        correctionReason: "",
        phonetic: "/ˈkʌlər/",
        meaning: "颜色",
        partOfSpeech: [2],
        examples: [],
        ieltsCase: null,
      }],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "colour" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(screen.queryByRole("button", { name: "使用建议" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("单词名")).toHaveValue("colour");
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.getByLabelText("中文")).toHaveValue("");
    expect(screen.getByRole("button", { name: "名词" })).toHaveAttribute("aria-pressed", "false");
  });

  it("ignores an unrecognized runtime status without exposing correction actions", async () => {
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "receive",
          inputStatus: "invalid-status",
          correctionReason: "不可信的运行时状态",
          phonetic: "/rɪˈsiːv/",
          meaning: "收到",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "recieve" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));

    expect(
      screen.queryByRole("button", { name: "使用建议" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("单词名")).toHaveValue("recieve");
    expect(screen.getByLabelText("音标")).toHaveValue("");
    expect(screen.getByLabelText("中文")).toHaveValue("");
  });

  it("clears a pending add suggestion when the modal switches to edit mode", async () => {
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "这是 run 的现在分词",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    const { rerender } = render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    expect(screen.getByText(/running → run/)).toBeVisible();

    rerender(
      <EditAddModal
        isModalVisible
        type="edit"
        currentRecord={{
          id: 42,
          englishWord: "existing",
          englishLevel: 0,
          englishType: 0,
        }}
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.queryByText(/running → run/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "使用建议" }),
    ).not.toBeInTheDocument();
  });

  it("invalidates an in-flight lookup when add initial values reset the modal", async () => {
    let resolveLookup!: (value: unknown) => void;
    const lookupResponse = new Promise((resolve) => {
      resolveLookup = resolve;
    });
    requestMock.mockReturnValueOnce(lookupResponse);
    const { rerender } = render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    expect(requestMock).toHaveBeenCalledTimes(1);

    rerender(
      <EditAddModal
        isModalVisible
        type="add"
        addInitialValues={{
          englishWord: "running",
          englishLevel: 0,
          englishType: 0,
          englishChinese: "预填含义",
        }}
        onOk={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await act(async () => {
      resolveLookup({
        words: [
          {
            word: "run",
            inputStatus: "inflected",
            correctionReason: "这是 run 的现在分词",
            phonetic: "/rʌn/",
            meaning: "跑；运行",
            partOfSpeech: [1],
            examples: [],
            ieltsCase: null,
          },
        ],
      });
      await lookupResponse;
    });

    expect(screen.queryByText(/running → run/)).not.toBeInTheDocument();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(screen.getByLabelText("单词名")).toHaveValue("running");
    expect(screen.getByLabelText("中文")).toHaveValue("预填含义");
  });

  it("submits the default word type when accepting a valid suggestion", async () => {
    const onOk = vi.fn();
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "建议使用词典原形 run",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={onOk}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    expect(screen.getByText(/running → run/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "使用建议" }));
    fireEvent.click(screen.getByRole("button", { name: "保存词条" }));

    await waitFor(() =>
      expect(onOk).toHaveBeenCalledWith(
        expect.objectContaining({
          englishWord: "run",
          englishType: 0,
        }),
        "add",
      ),
    );
  });

  it("preserves an explicitly selected word type when applying a suggestion", async () => {
    const onOk = vi.fn();
    requestMock.mockResolvedValueOnce({
      words: [
        {
          word: "run",
          inputStatus: "inflected",
          correctionReason: "建议使用词典原形 run",
          phonetic: "/rʌn/",
          meaning: "跑；运行",
          partOfSpeech: [1],
          examples: [],
          ieltsCase: null,
        },
      ],
    });
    render(
      <EditAddModal
        isModalVisible
        type="add"
        onOk={onOk}
        onCancel={vi.fn()}
      />,
    );
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    fireEvent.change(screen.getByLabelText("单词名"), {
      target: { value: "running" },
    });
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    expect(screen.getByText(/running → run/)).toBeVisible();
    fireEvent.mouseDown(screen.getByLabelText("类型"));
    fireEvent.click(await screen.findByText("句子"));
    fireEvent.click(screen.getByRole("button", { name: "使用建议" }));
    fireEvent.click(screen.getByRole("button", { name: "保存词条" }));

    await waitFor(() =>
      expect(onOk).toHaveBeenCalledWith(
        expect.objectContaining({
          englishWord: "run",
          englishType: 2,
        }),
        "add",
      ),
    );
  });
});
