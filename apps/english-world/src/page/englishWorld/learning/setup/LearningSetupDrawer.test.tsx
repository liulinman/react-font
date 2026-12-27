import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { LearningPlanPreviewV1 } from "../contracts/learning-session";
import { LearningSetupDrawer } from "./LearningSetupDrawer";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("@font/api", async () => {
  const actual = await vi.importActual<typeof import("@font/api")>("@font/api");
  return { ...actual, default: requestMock, request: requestMock };
});

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="当前位置">{location.pathname}</output>;
}

function adaptedPreview(wordIds: number[]): LearningPlanPreviewV1 {
  return {
    wordCount: wordIds.length,
    estimatedSeconds: wordIds.length * 35,
    modeCapabilities: [{ mode: "listening", status: "enabled" }],
    words: wordIds.map((wordId, sourceOrder) => ({
      wordId,
      sourceOrder,
      primaryMode: "listening",
      eligibleModes: ["listening"],
      audioEligibility: "eligible",
      adaptationStatus: "adapted",
    })),
    blocks: [
      {
        mode: "listening",
        wordIds,
        items: wordIds.map((wordId, sourceOrder) => ({
          wordId,
          sourceOrder,
          itemType: "listening_spelling",
        })),
        answerItemCount: wordIds.length,
        estimatedSeconds: wordIds.length * 35,
      },
    ],
  };
}

function renderDrawer(wordIds = [7, 9]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/englishWorld/words"]}>
        <LearningSetupDrawer
          open
          scope={{
            kind: "selection",
            wordIds,
            count: wordIds.length,
            masteryFilterLabel: "已选词条（不限掌握程度）",
          }}
          onClose={vi.fn()}
        />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LearningSetupDrawer", () => {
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
    requestMock.mockReset();
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return {
          modes: [
            {
              mode: "root_family",
              status: "coming_soon",
              reason: "LEARNING_MODE_COMING_SOON:root_family",
            },
            {
              mode: "micro_scene",
              status: "coming_soon",
              reason: "LEARNING_MODE_COMING_SOON:micro_scene",
            },
            {
              mode: "confusion",
              status: "coming_soon",
              reason: "LEARNING_MODE_COMING_SOON:confusion",
            },
            { mode: "listening", status: "enabled" },
            {
              mode: "output",
              status: "coming_soon",
              reason: "LEARNING_MODE_COMING_SOON:output",
            },
          ],
        };
      }
      if (descriptor.url === "/learning-session/preview") {
        return adaptedPreview((descriptor.data as { wordIds: number[] }).wordIds);
      }
      if (descriptor.url === "/learning-session/create") {
        return { sessionId: 31, status: "active", sessionVersion: 1, currentItemId: 101 };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows the exact scope, five capabilities and an enabled default listening plan", async () => {
    const user = userEvent.setup();
    renderDrawer();

    expect(screen.getByRole("dialog", { name: "选择练习方式" })).toBeVisible();
    expect(screen.getByText("本次 2 个词")).toBeInTheDocument();
    expect(screen.getByText("已选词条（不限掌握程度）")).toBeInTheDocument();
    const listeningMode = screen.getByRole("checkbox", { name: "单词听写" });
    await waitFor(() => expect(listeningMode).toBeChecked());
    expect(screen.getByRole("checkbox", { name: "词根与词族" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "语境用词" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "易混词辨析" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "看提示写词" })).toBeDisabled();
    await waitFor(() => expect(listeningMode).toBeEnabled());
    expect(screen.queryByText(/LEARNING_MODE_COMING_SOON/)).not.toBeInTheDocument();
    expect(await screen.findByText("预计 1 分 10 秒")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "开始听写" }));
    await waitFor(() => {
      expect(screen.getByLabelText("当前位置")).toHaveTextContent(
        "/englishWorld/learn/session/31",
      );
    });

    const createCall = requestMock.mock.calls.find(
      ([descriptor]) => descriptor.url === "/learning-session/create",
    )?.[0] as { data: { wordIds: number[]; selectedModes: string[]; requestUid: string } };
    expect(createCall.data.wordIds).toEqual([7, 9]);
    expect(createCall.data.selectedModes).toEqual(["listening"]);
    expect(createCall.data.requestUid).toEqual(expect.any(String));
  });

  it("waits for capabilities, then keeps every enabled mode selectable in stable order", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return {
          modes: [
            { mode: "root_family", status: "enabled" },
            { mode: "micro_scene", status: "enabled" },
            { mode: "confusion", status: "enabled" },
            { mode: "listening", status: "enabled" },
            { mode: "output", status: "enabled" },
          ],
        };
      }
      if (descriptor.url === "/learning-session/preview") {
        return adaptedPreview((descriptor.data as { wordIds: number[] }).wordIds);
      }
      if (descriptor.url === "/learning-session/create") {
        return { sessionId: 31, status: "active", sessionVersion: 1, currentItemId: 101 };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer();

    const root = await screen.findByRole("checkbox", { name: "词根与词族" });
    const micro = screen.getByRole("checkbox", { name: "语境用词" });
    const confusion = screen.getByRole("checkbox", { name: "易混词辨析" });
    const listening = screen.getByRole("checkbox", { name: "单词听写" });
    const output = screen.getByRole("checkbox", { name: "看提示写词" });
    await waitFor(() => {
      expect(micro).not.toBeChecked();
      expect(listening).toBeChecked();
      expect(root).toBeEnabled();
    });
    await user.click(micro);
    await user.click(root);
    await user.click(confusion);
    await user.click(output);
    await waitFor(() => expect(screen.getByRole("button", { name: "开始组合练习" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "开始组合练习" }));

    let createCall: { data?: { selectedModes: string[] } } | undefined;
    await waitFor(() => {
      createCall = requestMock.mock.calls.find(
        ([descriptor]) => descriptor.url === "/learning-session/create",
      )?.[0] as { data?: { selectedModes: string[] } } | undefined;
      expect(createCall).toBeDefined();
    });
    expect(createCall!.data?.selectedModes).toEqual([
      "listening",
      "root_family",
      "micro_scene",
      "confusion",
      "output",
    ]);
  });

  it.each([
    [1, "1 个词暂无可用发音，仅跳过对应的听写，其他练习照常进行。"],
    [2, "2 个词都暂无可用发音，本轮不含听写，其他练习照常进行。"],
  ] as const)("warns without revealing or dropping words in a mixed round with %i missing recordings", async (count, message) => {
    const user = userEvent.setup();
    requestMock.mockImplementation(async ({ url, data }) => {
      if (url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }, { mode: "output", status: "enabled" }] };
      }
      if (url === "/learning-session/preview") {
        const preview = adaptedPreview(data.wordIds);
        const canWrite = data.selectedModes.includes("output");
        return {
          ...preview,
          words: preview.words.map((word, index) => index < count ? {
            ...word,
            word: "never-display-an-adapted-answer",
            audioEligibility: "ineligible",
            eligibleModes: canWrite ? ["output"] : [],
            adaptationStatus: canWrite ? "adapted" : "unadapted",
          } : word),
        };
      }
      throw new Error(`unexpected request: ${url}`);
    });
    renderDrawer();
    const output = screen.getByRole("checkbox", { name: "看提示写词" });
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByText(/全部词条已通过预览/)).not.toBeInTheDocument();
    expect(screen.queryByText("never-display-an-adapted-answer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始组合练习" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "单词听写" }));
    expect(await screen.findByText(/全部词条已通过预览/)).toBeVisible();
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(requestMock.mock.calls.at(-1)?.[0].data).toEqual({ wordIds: [7, 9], selectedModes: ["output"] });
  });

  it("offers another mode instead of skipping every unavailable word", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }, { mode: "output", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        const { wordIds, selectedModes } = descriptor.data as { wordIds: number[]; selectedModes: string[] };
        if (selectedModes.includes("output")) return adaptedPreview(wordIds);
        return {
          ...adaptedPreview(wordIds),
          words: adaptedPreview(wordIds).words.map((word) => ({
            ...word,
            word: word.wordId === 7 ? "detect" : "probe",
            primaryMode: undefined,
            eligibleModes: [],
            adaptationStatus: "unadapted" as const,
            audioEligibility: "ineligible" as const,
            reason: "LEARNING_SELECTED_MODES_UNAVAILABLE",
          })),
        };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer();

    expect(await screen.findByText("detect")).toBeVisible();
    expect(screen.getByText("probe")).toBeVisible();
    expect(screen.queryByRole("button", { name: /跳过/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始听写" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "换种练法" }));
    const output = screen.getByRole("checkbox", { name: "看提示写词" });
    expect(output).toHaveFocus();
    await user.click(output);
    expect(await screen.findByText("预计 1 分 10 秒")).toBeVisible();
    expect(screen.getByRole("button", { name: "开始练习" })).toBeEnabled();
    expect(requestMock.mock.calls.at(-1)?.[0].data).toEqual({ wordIds: [7, 9], selectedModes: ["output"] });
  });

  it("keeps create disabled until each unadapted word is explicitly excluded and re-previewed", async () => {
    const user = userEvent.setup();
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        const wordIds = (descriptor.data as { wordIds: number[] }).wordIds;
        if (wordIds.includes(9)) {
          return {
            ...adaptedPreview(wordIds),
            words: adaptedPreview(wordIds).words.map((word) =>
              word.wordId === 9
                ? {
                    ...word,
                    word: "probe",
                    primaryMode: undefined,
                    eligibleModes: [],
                    adaptationStatus: "unadapted" as const,
                    audioEligibility: "ineligible" as const,
                    reason: "LEARNING_SELECTED_MODES_UNAVAILABLE",
                  }
                : word,
            ),
          };
        }
        return adaptedPreview(wordIds);
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer();

    const createButton = await screen.findByRole("button", { name: "开始听写" });
    expect(await screen.findByText("probe")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("暂无可用发音");
    expect(screen.getByRole("alert")).toHaveTextContent("不会删除");
    expect(screen.queryByText(/词条 #9/)).not.toBeInTheDocument();
    expect(createButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "跳过 probe，练剩下 1 个词" }));
    await waitFor(() => expect(createButton).toBeEnabled());
    const previewCalls = requestMock.mock.calls.filter(
      ([descriptor]) => descriptor.url === "/learning-session/preview",
    );
    expect(previewCalls.at(-1)?.[0].data).toEqual({
      wordIds: [7],
      selectedModes: ["listening"],
    });
    expect(screen.getByText("本次 2 个词")).toBeVisible();
    expect(screen.getByText("已跳过 1 个（probe），本轮练习 1 个")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "恢复全部词条" }));
    expect(await screen.findByText("probe")).toBeVisible();
    expect(createButton).toBeDisabled();
    expect(requestMock.mock.calls.at(-1)?.[0].data.wordIds).toEqual([7, 9]);
  });

  it("reuses the create request UID for a retry of the unchanged payload", async () => {
    const user = userEvent.setup();
    let createAttempts = 0;
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "listening", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        return adaptedPreview((descriptor.data as { wordIds: number[] }).wordIds);
      }
      if (descriptor.url === "/learning-session/create") {
        createAttempts += 1;
        if (createAttempts === 1) throw { code: "CORS_ERROR", message: "offline" };
        return { sessionId: 31, status: "active", sessionVersion: 1, currentItemId: 101 };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer([7]);
    const button = await screen.findByRole("button", { name: "开始听写" });
    await waitFor(() => expect(button).toBeEnabled());

    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("创建失败，请重试");
    await user.click(button);

    const createCalls = requestMock.mock.calls.filter(
      ([descriptor]) => descriptor.url === "/learning-session/create",
    );
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0][0].data.requestUid).toBe(createCalls[1][0].data.requestUid);
    expect(createCalls[0][0].data).toEqual(createCalls[1][0].data);
  });

  it("shows explicit micro-story generation progress and blocks duplicate closing actions", async () => {
    const user = userEvent.setup();
    let resolveCreate!: (value: unknown) => void;
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "micro_scene", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        return adaptedPreview((descriptor.data as { wordIds: number[] }).wordIds);
      }
      if (descriptor.url === "/learning-session/create") {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer([7]);
    const start = await screen.findByRole("button", { name: "开始练习" });
    await waitFor(() => expect(start).toBeEnabled());

    await user.click(start);

    expect(screen.getByRole("status", { name: "微短文生成进度" })).toHaveTextContent(
      "正在生成微短文，通常需要 5–15 秒",
    );
    expect(start).toBeDisabled();
    expect(screen.getByRole("button", { name: /取\s*消/ })).toBeDisabled();
    resolveCreate({ sessionId: 31, status: "active", sessionVersion: 1, currentItemId: 101 });
    await waitFor(() =>
      expect(screen.getByLabelText("当前位置")).toHaveTextContent(
        "/englishWorld/learn/session/31",
      ),
    );
  });

  it("shows the stable micro-story generation error and reuses the request identity", async () => {
    const user = userEvent.setup();
    let createAttempts = 0;
    requestMock.mockImplementation(async (descriptor: { url: string; data?: unknown }) => {
      if (descriptor.url === "/learning-session/capabilities") {
        return { modes: [{ mode: "micro_scene", status: "enabled" }] };
      }
      if (descriptor.url === "/learning-session/preview") {
        return adaptedPreview((descriptor.data as { wordIds: number[] }).wordIds);
      }
      if (descriptor.url === "/learning-session/create") {
        createAttempts += 1;
        if (createAttempts === 1) {
          throw {
            errorCode: "LEARNING_CONTENT_GENERATION_FAILED",
            message: "upstream detail must stay hidden",
          };
        }
        return { sessionId: 31, status: "active", sessionVersion: 1, currentItemId: 101 };
      }
      throw new Error(`unexpected request: ${descriptor.url}`);
    });
    renderDrawer([7]);
    const start = await screen.findByRole("button", { name: "开始练习" });
    await waitFor(() => expect(start).toBeEnabled());

    await user.click(start);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "微短文生成失败，请重试",
    );
    await user.click(start);

    const createCalls = requestMock.mock.calls.filter(
      ([descriptor]) => descriptor.url === "/learning-session/create",
    );
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0][0].data.requestUid).toBe(createCalls[1][0].data.requestUid);
  });

  it("blocks a scope over twenty words without previewing or creating it", async () => {
    const user = userEvent.setup();
    renderDrawer(Array.from({ length: 21 }, (_, index) => index + 1));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "一次最多 20 个单词",
    );
    const createButton = screen.getByRole("button", { name: "开始练习" });
    expect(createButton).toBeDisabled();
    await user.click(createButton);

    await waitFor(() => {
      expect(
        requestMock.mock.calls.some(
          ([descriptor]) => descriptor.url === "/learning-session/capabilities",
        ),
      ).toBe(true);
    });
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
});
