import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./api/aiServices", () => ({
  aiFetch: vi.fn(),
  secureKeyEntry: vi.fn(),
  testAudio: vi.fn(),
}));
import { aiFetch, secureKeyEntry, testAudio, type AiDashboard } from "./api/aiServices";
import { AiServicesPanel } from "./AiServicesPanel";

const sharedLimits = {
  requestsPerMinute: 10,
  requestsPerDay: 100,
  providerConcurrency: 4,
  userConcurrency: 2,
};
const configured = {
  version: 1,
  configured: true,
  enabled: true,
  status: "ready",
};
const data: AiDashboard = {
  deepseek: {
    ...configured,
    provider: "deepseek",
    keyMask: "***mask",
    baseUrl: "https://api.deepseek.com",
    model: "deepseek-flash",
    speaker: "",
    secondSpeaker: "",
    resourceId: "",
  },
  doubao: {
    ...configured,
    provider: "doubao",
    keyMask: "***voice",
    baseUrl: "",
    model: "seed-tts-2.0",
    resourceId: "seed-tts-2.0",
    speaker: "en_female_zendaya_p1_uranus_bigtts",
    secondSpeaker: "ICL_uranus_en_male_michael_tob",
  },
  limits: { ...sharedLimits, globalConcurrency: 4, maxSceneAttempts: 3, maxAudioAttempts: 3 },
  limitsSource: "inherited",
  providerLimits: {
    deepseek: { ...sharedLimits, tokensPerDay: 500000, maxSceneAttempts: 3 },
    doubao: { ...sharedLimits, charactersPerDay: 300000, maxAudioAttempts: 3 },
  },
  usage: [
    { provider: "deepseek", requests: 8, tokens: 45789, characters: 99, failures: 1, cacheHits: 0 },
    { provider: "doubao", requests: 12, characters: 12000, tokens: 0, failures: 2, cacheHits: 3 },
  ],
};

// The dashboard and both balances load concurrently. Responses are keyed by endpoint.
type ApiRoutes = Record<string, (body?: unknown) => unknown>;
function mockApi(overrides: ApiRoutes = {}) {
  const routes: ApiRoutes = {
    "": () => data,
    "/deepseek/balance": () => ({
      status: "ok",
      balances: [
        { currency: "CNY", total: "1234.0567", granted: "0.0567", toppedUp: "1234" },
        { currency: "USD", total: "2.1" },
      ],
    }),
    "/doubao/balance": () => ({ status: "unconfigured" }),
    "/deepseek": () => ({}),
    ...overrides,
  };
  vi.mocked(aiFetch).mockImplementation(async (path, _method, body) => {
    const handler = routes[path];
    if (!handler) throw new Error("Unexpected endpoint " + path);
    return handler(body);
  });
}

function mockAudio(first: string, second: string) {
  vi.mocked(testAudio).mockResolvedValue(new Blob(["sound"]));
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
      static revokeObjectURL = revoke;
    },
  );
  return revoke;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.mocked(secureKeyEntry).mockReturnValue(true);
  mockApi();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

async function openEditor(provider: "deepseek" | "doubao") {
  const label = provider === "deepseek" ? "配置DeepSeek" : "配置豆包语音";
  fireEvent.click(await screen.findByLabelText(label));
  const drawer = await screen.findByRole("dialog");
  return within(drawer).getByLabelText(provider + " API Key");
}

it("separates balances by provider and currency, and keeps usage and secrets out of the overview", async () => {
  render(<AiServicesPanel />);
  const text = within(await screen.findByRole("region", { name: "DeepSeek" }));
  expect(screen.getByRole("tab", { name: "服务概览", selected: true })).toBeVisible();
  expect(text.getByText("¥1,234.0567")).toBeVisible();
  expect(text.getByText("充值 ¥1,234.00 · 赠送 ¥0.0567")).toBeVisible();
  expect(text.getByText("US$2.10")).toBeVisible();
  const voice = within(screen.getByRole("region", { name: "豆包语音" }));
  expect(voice.getByText("未接入余额查询")).toBeVisible();
  expect(voice.getByText("语音密钥无查账权限")).toBeVisible();
  expect(voice.queryByText(/[¥$]/)).not.toBeInTheDocument();
  expect(voice.getByRole("link", { name: /剩余字数/ })).toHaveAttribute(
    "href",
    "https://console.volcengine.com/speech/new/setting/activate?projectName=default",
  );
  expect(voice.getByRole("link", { name: /费用中心/ })).toHaveAttribute(
    "href",
    expect.stringContaining("/finance/"),
  );
  expect(screen.queryByLabelText(/API Key/)).not.toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(
    vi
      .mocked(aiFetch)
      .mock.calls.map(([path]) => path)
      .sort(),
  ).toEqual(["", "/deepseek/balance", "/doubao/balance"].sort());
});

it("clears a stale balance on refresh failure without confusing a genuine zero or hiding speech tests", async () => {
  let offline = false;
  mockApi({
    "/deepseek/balance": () => {
      if (offline) throw new Error("raw upstream failure");
      return { status: "ok", balances: [{ currency: "CNY", total: "18" }] };
    },
    "/doubao/balance": () => ({ status: "ok", balances: [{ currency: "CNY", total: "0" }] }),
  });
  render(<AiServicesPanel />);
  expect(await screen.findByText("¥18.00")).toBeVisible();
  offline = true;
  fireEvent.click(screen.getByRole("button", { name: /刷新数据/ }));
  expect(await screen.findByText("暂时无法查询")).toBeVisible();
  expect(screen.queryByText("¥18.00")).not.toBeInTheDocument();
  expect(screen.queryByText("raw upstream failure")).not.toBeInTheDocument();
  expect(screen.getByText("¥0.00")).toBeVisible();
  expect(screen.getByRole("button", { name: /测试雅思双音色/ })).toBeEnabled();
  offline = false;
  fireEvent.click(screen.getByRole("button", { name: /刷新数据/ }));
  expect(await screen.findByText("¥18.00")).toBeVisible();
});

it("keeps the last service configuration readable while a failed refresh can be retried", async () => {
  let offline = false;
  mockApi({
    "": () => {
      if (offline) throw new Error("服务配置读取失败");
      return data;
    },
  });
  render(<AiServicesPanel />);
  await screen.findByLabelText("配置DeepSeek");
  offline = true;
  fireEvent.click(screen.getByRole("button", { name: /刷新数据/ }));
  expect(await screen.findByText("服务配置读取失败")).toBeVisible();
  expect(screen.getByLabelText("配置豆包语音")).toBeEnabled();
  offline = false;
  fireEvent.click(screen.getByRole("button", { name: /刷新数据/ }));
  await waitFor(() => expect(screen.queryByText("服务配置读取失败")).not.toBeInTheDocument());
  expect(screen.getByText("豆包 3.0")).toBeVisible();
});

it("never fills password with mask; saving blank keeps existing secret", async () => {
  render(<AiServicesPanel />);
  const input = await openEditor("deepseek");
  expect(input).toHaveValue("");
  expect(screen.getByText(/已配置 \*\*\*mask/)).toBeVisible();
  expect(screen.queryByLabelText("doubao API Key")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "保存配置" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(aiFetch).toHaveBeenCalledWith(
    "/deepseek",
    "PUT",
    expect.objectContaining({ enabled: true }),
  );
  const call = vi.mocked(aiFetch).mock.calls.find(([, method]) => method === "PUT");
  expect(call?.[2]).not.toHaveProperty("apiKey");
});

it("clears password after saving and never returns it on refresh", async () => {
  render(<AiServicesPanel />);
  const input = await openEditor("deepseek");
  fireEvent.change(input, { target: { value: "test-only-not-real" } });
  fireEvent.click(screen.getByRole("button", { name: "保存配置" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(aiFetch).toHaveBeenCalledWith(
    "/deepseek",
    "PUT",
    expect.objectContaining({ apiKey: "test-only-not-real" }),
  );
  expect(await openEditor("deepseek")).toHaveValue("");
});

it("blocks secret entry on public HTTP", async () => {
  vi.mocked(secureKeyEntry).mockReturnValue(false);
  render(<AiServicesPanel />);
  expect(await openEditor("deepseek")).toBeDisabled();
  expect(within(screen.getByRole("dialog")).getByText(/当前为不安全地址/)).toBeVisible();
});

it("loads separate audio controls for both tested voices", async () => {
  mockApi({
    "/doubao/test": () => ({ ok: true, message: "两声可用", audioId: "one", secondAudioId: "two" }),
  });
  mockAudio("blob:one", "blob:two");
  render(<AiServicesPanel />);
  fireEvent.click(await screen.findByRole("button", { name: /测试常规音色/ }));
  expect(await screen.findByLabelText("主音色试听")).toBeInTheDocument();
  expect(screen.getByLabelText("第二音色试听")).toBeInTheDocument();
  expect(testAudio).toHaveBeenCalledWith("two");
  expect(aiFetch).toHaveBeenCalledWith("/doubao/test", "POST");
  expect(
    within(screen.getByRole("region", { name: "雅思听力" })).getByText("待测试"),
  ).toBeVisible();
});

it("saves DeepSeek limits independently and preserves Doubao configuration", async () => {
  let current = data;
  mockApi({
    "": () => current,
    "/limits/deepseek": (body) => {
      current = {
        ...current,
        limitsSource: "saved",
        providerLimits: { ...data.providerLimits!, deepseek: body as Record<string, number> },
      };
    },
  });
  render(<AiServicesPanel />);
  await screen.findByLabelText("配置DeepSeek");
  fireEvent.click(screen.getByRole("tab", { name: "使用限制" }));
  const tokenLimit = /^DeepSeek\s*每用户每服务每日 Token$/;
  const field = await screen.findByLabelText(tokenLimit);
  expect(field).toHaveValue("500000");
  expect(screen.getByText("每日 Token")).toBeVisible();
  expect(screen.getByText("每日字符")).toBeVisible();
  await userEvent.clear(field);
  await userEvent.type(field, "0");
  expect(screen.getByText("未保存")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "今日用量" }));
  const table = await screen.findByRole("table", { name: "今日用量" });
  const usageCells = (name: RegExp) =>
    within(within(table).getByRole("row", { name }))
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
  expect(usageCells(/DeepSeek/)).toEqual(["8", "45,789 Token", "0", "1"]);
  expect(usageCells(/豆包语音/)).toEqual(["12", "12,000 字符", "3", "2"]);
  fireEvent.click(screen.getByRole("tab", { name: "使用限制" }));
  expect(screen.getByLabelText(tokenLimit)).toHaveValue("0");
  fireEvent.click(screen.getByRole("button", { name: "保存DeepSeek限制" }));
  const limits = within(screen.getByRole("tabpanel", { name: "使用限制" }));
  expect(await limits.findByText("DeepSeek使用限制已保存")).toBeVisible();
  expect(aiFetch).toHaveBeenCalledWith(
    "/limits/deepseek",
    "PUT",
    expect.objectContaining({ tokensPerDay: 0 }),
  );
  expect(screen.getByLabelText("豆包语音 每用户每服务每日字符")).toHaveValue("300000");
  const payload = vi.mocked(aiFetch).mock.calls.find(([path]) => path === "/limits/deepseek")?.[2];
  expect(payload).not.toHaveProperty("charactersPerDay");
  expect(payload).not.toHaveProperty("maxAudioAttempts");
  expect(payload).not.toHaveProperty("globalConcurrency");
});

it("tests the two IELTS voices separately with the saved Doubao key and releases both previews", async () => {
  let tested = false;
  mockApi({
    "": () =>
      tested
        ? {
            ...data,
            doubao: {
              ...data.doubao,
              testMessage: "常规语音连接成功",
              ieltsTestStatus: "ready",
              ieltsTestMessage: "雅思双音色连接成功",
            },
          }
        : data,
    "/doubao3/test": () => {
      tested = true;
      return { ok: true, message: "试听已生成", audioId: "male", secondAudioId: "female" };
    },
  });
  const revoke = mockAudio("blob:male", "blob:female");
  const { unmount } = render(<AiServicesPanel />);
  const input = await openEditor("doubao");
  fireEvent.change(input, { target: { value: "draft" } });
  fireEvent.click(screen.getByRole("button", { name: /取\s*消/ }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(vi.mocked(aiFetch).mock.calls.some(([, method]) => method === "PUT")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /测试雅思双音色/ }));
  const male = (await screen.findByLabelText("Tobias 男声试听")) as HTMLAudioElement;
  const female = screen.getByLabelText("Stokie 女声试听") as HTMLAudioElement;
  expect(aiFetch).toHaveBeenCalledWith("/doubao3/test", "POST");
  expect(aiFetch).not.toHaveBeenCalledWith("/doubao/test", "POST");
  expect(testAudio).toHaveBeenNthCalledWith(1, "male");
  expect(testAudio).toHaveBeenNthCalledWith(2, "female");
  expect(male.src).toBe("blob:male");
  expect(male.volume).toBeCloseTo(0.42);
  expect(female.src).toBe("blob:female");
  expect(female.volume).toBe(1);
  expect(screen.getByText(/12 May、9 am 和女声中的 £35/)).toBeVisible();
  expect(screen.queryByLabelText("主音色试听")).not.toBeInTheDocument();
  expect(screen.getByText("常规语音连接成功")).toBeVisible();
  expect(screen.getByText("雅思双音色连接成功")).toBeVisible();
  unmount();
  expect(revoke).toHaveBeenCalledWith("blob:male");
  expect(revoke).toHaveBeenCalledWith("blob:female");
});

it("does not treat an ordinary voice test as IELTS authorisation", async () => {
  mockApi({ "/doubao3/test": () => ({ ok: false, message: "请开通语音合成 3.0" }) });
  render(<AiServicesPanel />);
  const ielts = within(await screen.findByRole("region", { name: "雅思听力" }));
  expect(ielts.getByText("待测试")).toBeVisible();
  fireEvent.click(ielts.getByRole("button", { name: /测试雅思双音色/ }));
  expect(await ielts.findByRole("alert")).toHaveTextContent("请开通语音合成 3.0");
  expect(ielts.getByText("测试失败")).toBeVisible();
  expect(testAudio).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Tobias 男声试听")).not.toBeInTheDocument();
});

it("requires a saved key for the IELTS voice test", async () => {
  mockApi({ "": () => ({ ...data, doubao: { ...data.doubao, configured: false } }) });
  render(<AiServicesPanel />);
  expect(await screen.findByRole("button", { name: /测试雅思双音色/ })).toBeDisabled();
});
