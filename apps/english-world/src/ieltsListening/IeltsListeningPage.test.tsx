import "@testing-library/jest-dom/vitest";
import {
  render,
  act,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
const request = vi.hoisted(() => vi.fn());
const audioRequest=vi.hoisted(()=>vi.fn());
vi.mock("@/aiListening/api", () => ({
  listeningFetch: request,
  audioFetch: audioRequest,
  requestUid: () => crypto.randomUUID(),
}));
import Page from "./IeltsListeningPage";
import { ListeningTasksProvider } from "./ListeningTasksProvider";
function IeltsListeningPage() {
  return <ListeningTasksProvider userId={1}><Page /></ListeningTasksProvider>;
}
import type {Attempt} from "./types";
const initial = ():Attempt => ({
  id: "attempt-1",
  revision: 0,
  material: {
    id: "material-1",
    title: "Booking",
    status: "ready",
    source: "AI原创模拟",
    requestedParts: [1],
    completedParts: 1,
    sections: [
      {
        part: 1,
        title: "Booking",
        audioCount: 1,
        groups: [
          {
            kind: "completion",
            title: "Booking form",
            instruction: "ONE WORD ONLY",
            questions: [{ id: 1, prompt: "Day", before: "Day:" }],
          },
        ],
      },
    ],
  },
  mode: "training",
  status: "ready",
  answers: {},
  flags: [],
  played: 0,
  interrupted: false,
  assists: { replays: 0, slow: false },
  result: null,
});
describe("IELTS attempt recovery", () => {
  let state: Attempt, submissionFailure: boolean, savingFailure: boolean, reflectionFailure: boolean;
  beforeEach(() => {
    sessionStorage.clear();
    request.mockClear();
    state = initial();
    audioRequest.mockReset().mockResolvedValue(new Blob(["audio"],{type:"audio/mpeg"}));
    submissionFailure = false;
    savingFailure = false;
    reflectionFailure = false;
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:fixture");
    URL.revokeObjectURL = vi.fn();
    request.mockImplementation(async (path: string, body?: {event:string;answers:Record<string,string>;flags:number[];questionId:number;cause:string}) => {
      if (path.endsWith("/attempts/attempt-1")) {
        if (!body) return structuredClone(state);
        if (body.event === "reflect") {
          if (reflectionFailure) throw new Error("复盘网络失败");
          state.reflections = {...state.reflections, [body.questionId]: body.cause};
        } else if (body.event === "submit") {
          if (submissionFailure) throw new Error("网络中断");
          state.result = {
            score: 1,
            total: 1,
            items: [
              {
                id: 1,
                answer: body.answers[1],
                accepted: ["Monday"],
                correct: true,
                reason: "正确",
                evidence: "On Monday.",
                explanation: "录音明确说明预约在星期一。",
              },
            ],
            sections: [{ part: 1, title: "Booking", transcript: "On Monday." }],
          };
          state.status = "submitted";
        } else if (body.event === "start") state.status = "playing";
        else if (body.event === "save") {
          if (savingFailure) throw new Error("保存失败");
          state.answers = body.answers;
          state.flags = body.flags;
        } else if (body.event === "interrupt") state.interrupted = true;
        state.revision++;
        return structuredClone(state);
      }
      if(path.endsWith("/attempts"))return [{id:state.id,title:"Booking",mode:"training",status:"ready",interrupted:false,createdAt:0}];
      return [];
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const mount = () =>
    render(
      <MemoryRouter
        initialEntries={["/englishWorld/ielts-listening?attempt=attempt-1"]}
      >
        <IeltsListeningPage />
      </MemoryRouter>,
    );
  it("reports the summed minutes and seconds of long recordings", async () => {
    state.material.sections[0].audioSeconds = 915.696;
    request.mockImplementation(async (path: string) => path.endsWith("/materials") ? [state.material] : []);
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    expect(await screen.findByText(/15 分 16 秒/)).toBeVisible();
  });

  it("resumes at the first unreviewed part, then prepares audio before enabling a full attempt", async () => {
    const draft = {
      ...initial().material, status: "failed", canPrepare: true,
      requestedParts: [1, 2, 3, 4], reviewedParts: 2, completedParts: 0, sections: [],
    };
    let current = draft;
    let release!: () => void;
    const prepare = vi.fn(() => new Promise<typeof draft>((resolve) => {
      release = () => {
        const review = current.reviewedParts < 4;
        current = {
          ...current,
          reviewedParts: current.reviewedParts + Number(review),
          completedParts: current.completedParts + Number(!review),
          status: current.completedParts === 3 ? "ready" : "draft",
        };
        resolve(current);
      };
    }));
    request.mockImplementation(async (path: string) => {
      if (path.endsWith("/prepare")) return prepare();
      return path.endsWith("/materials") ? [current] : [];
    });
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    expect(await screen.findByText(/已审核 2\/4 部分/)).toBeVisible();
    expect(screen.queryByText(/0题 ·/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /重试准备/ }));
    for (const stage of ["出题与审核 Part 3 / 4", "出题与审核 Part 4 / 4",
      "配音 Part 1 / 4", "配音 Part 2 / 4", "配音 Part 3 / 4", "配音 Part 4 / 4"]) {
      expect(screen.getByRole("status")).toHaveTextContent(stage);
      expect(screen.queryByRole("button", { name: "开始作答" })).toBeNull();
      await act(async () => { release(); });
    }
    expect(screen.getByRole("button", { name: "开始作答" })).toBeEnabled();
    const retries = request.mock.calls.filter(([url]) => url.endsWith("/prepare")).map(([, body]) => body.retryUid);
    expect(retries).toHaveLength(6);
    expect(retries[0]).toBeTruthy();
    expect(new Set(retries).size).toBe(1);
  });

  it.each([false, true])("waits only for a draft text quota and keeps the retry identity (unmount %s)", async (leave) => {
    const failed = {
      ...initial().material, status: "failed", canPrepare: true, sections: [],
      requestedParts: [1, 2, 3, 4], reviewedParts: 2, completedParts: 0,
      textRetryAfterMs: 1_250,
    };
    const prepare = vi.fn()
      .mockResolvedValueOnce({ ...failed, status: "draft" })
      .mockResolvedValueOnce(failed)
      .mockRejectedValue(new Error("unexpected retry"));
    request.mockImplementation(async (path: string, body?: { retryUid?: string }) => {
      if (path.endsWith("/prepare")) return prepare(body?.retryUid);
      return path.endsWith("/materials") ? [failed] : [];
    });
    const view = render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    const retry = await screen.findByRole("button", { name: /重试准备/ });
    vi.useFakeTimers();
    try {
      await act(async () => { fireEvent.click(retry); });
      expect(prepare).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status")).toHaveTextContent("出题已达每分钟请求上限，约 2 秒后自动继续");
      expect(screen.getByText(/已审核 2\/4 部分/)).toBeVisible();
      if (leave) view.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(1_249); });
      expect(prepare).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(prepare).toHaveBeenCalledTimes(leave ? 1 : 2);
      if (!leave) {
        expect(prepare.mock.calls[0][0]).toBeTruthy();
        expect(prepare.mock.calls[1][0]).toBe(prepare.mock.calls[0][0]);
        expect(screen.getByRole("button", { name: /重试准备/ })).toBeEnabled();
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(prepare).toHaveBeenCalledTimes(2);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([false, true])("waits for the next quota window and stops when leaving (unmount %s)", async (leave) => {
    const draft = { ...initial().material, sections: [], completedParts: 0, status: "draft" };
    const prepare = vi.fn()
      .mockResolvedValueOnce({ ...draft, audioProgress: { completed: 10, total: 15, retryAfterMs: 40_000 } })
      .mockResolvedValueOnce(initial().material);
    request.mockImplementation(async (path: string, body?: unknown) => {
      if (path.endsWith("/prepare")) return prepare();
      return path.endsWith("/materials") && body ? draft : [];
    });
    vi.useFakeTimers();
    try {
      const view = render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
      fireEvent.click(screen.getByRole("button", { name: "新建材料" }));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "生成原创材料" })); });
      expect(screen.getByText(/配音已完成 10\/15 段，约 40 秒后自动继续/)).toBeInTheDocument();
      if (leave) view.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(39_999); });
      expect(prepare).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(prepare).toHaveBeenCalledTimes(leave ? 1 : 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pairs the original stems, choices and interactive map with the submitted marks", async () => {
    state.status = "submitted";
    state.material.sections[0].groups[0].questions[0].prompt = "Preferred appointment day";
    state.material.sections[0].groups.push(
      {
        kind: "map",
        title: "Heritage walk",
        instruction: "Label the map.",
        questions: [{ id: 2, prompt: "Old Almshouse" }, { id: 3, prompt: "The library" }],
        options: [{ id: "A", text: "A" }, { id: "B", text: "B" }],
        map: {
          nodes: [{ id: "A", x: 10, y: 50 }, { id: "B", x: 90, y: 50 }],
          landmarks: [{ label: "Town Hall", x: 50, y: 50 }],
          paths: [],
        },
      },
      {
        kind: "single",
        title: "Survey",
        instruction: "Choose one letter.",
        questions: [{ id: 4, prompt: "Why was the survey delayed?" }],
        options: [{ id: "A", text: "A public holiday" }, { id: "B", text: "Bad weather" }],
      },
    );
    const mark = { correct: true, reason: "正确", evidence: "On Monday.", explanation: "时间为周一。录音依据：“On Monday.”。" };
    state.result = {
      score: 3, total: 4, sections: [],
      items: [
        { ...mark, id: 1, answer: "Monday", accepted: ["Monday"] },
        { ...mark, id: 2, answer: "A", accepted: ["B"], correct: false, reason: "答案不符" },
        { ...mark, id: 3, answer: "A", accepted: ["A"] },
        { ...mark, id: 4, answer: "B", accepted: ["B"] },
      ],
    };
    mount();
    const map = await screen.findByRole("img", { name: "Heritage walk 地图" });
    expect(map).toHaveTextContent("Town Hall");
    expect(screen.getByText("Old Almshouse")).toBeVisible();
    expect(screen.getByText("ONE WORD ONLY")).toBeVisible();
    expect(screen.getByText(/Day:/)).toBeVisible();
    expect(screen.getByText("Preferred appointment day")).toBeVisible();
    expect(screen.getByText("Why was the survey delayed?")).toBeVisible();
    expect(screen.getByText("A public holiday")).toBeVisible();
    expect(screen.getAllByText("中文解释：时间为周一。")).toHaveLength(4);
    expect(screen.queryByText(/录音依据：“On Monday/)).toBeNull();
    expect(map.querySelector('[data-map-node="B"]')).toHaveAttribute("data-review", "correct");
    expect(map.querySelector('[data-map-node="A"]')).toHaveAttribute("data-review", "incorrect");
    fireEvent.click(screen.getByRole("button", { name: "放大地图" }));
    expect(map.style.width).toBe("125%");
    fireEvent.click(screen.getByRole("button", { name: "在地图中定位第3题" }));
    expect(map.querySelector('[data-map-node="A"]')).toHaveAttribute("data-review", "correct");
    expect(map.querySelector('[data-map-node="B"]')).not.toHaveAttribute("data-review");
    fireEvent.click(screen.getByRole("button", { name: "只看错题与未答" }));
    expect(screen.queryByText("The library")).toBeNull();
    expect(map).toBeVisible();
    expect(map.querySelector('[data-map-node="B"]')).toHaveAttribute("data-review", "correct");
    expect(screen.getByLabelText("第2题 自选错因")).toBeEnabled();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("keeps numbered map markers, table context and a shared multi-select prompt in review", async () => {
    state.status = "submitted";
    state.material.sections[0].groups = [
      {
        kind: "map",
        title: "Campus",
        instruction: "ONE WORD ONLY",
        questions: [{ id: 1, prompt: "Building at position 1" }],
        map: { nodes: [{ id: "1", x: 50, y: 50 }], landmarks: [], paths: [] },
      },
      {
        kind: "completion",
        format: "table",
        title: "Service summary",
        instruction: "ONE WORD AND A NUMBER",
        questions: [{ id: 2, prompt: "Appointment date", category: "Appointment", before: "Book for", after: "in the morning" }],
      },
      {
        kind: "multiple",
        title: "What to bring",
        instruction: "Choose TWO letters.",
        questions: [3, 4].map(id => ({ id, prompt: "Which TWO things should visitors bring?" })),
        options: [{id: "A", text: "Pencil"}, {id: "B", text: "Notebook"}, {id: "C", text: "Camera"}],
      },
    ];
    const mark = { correct: true, reason: "正确", evidence: "Bring a pencil.", explanation: "应携带铅笔。" };
    state.result = {
      score: 3, total: 4, sections: [],
      items: [
        { ...mark, id: 1, answer: "library", accepted: ["library"] },
        { ...mark, id: 2, answer: "", accepted: ["12 May"], correct: false, reason: "未作答" },
        { ...mark, id: 3, answer: "B", accepted: ["A", "B"] },
        { ...mark, id: 4, answer: "A", accepted: ["A", "B"] },
      ],
    };
    mount();
    const map = await screen.findByRole("img", { name: "Campus 地图" });
    expect(map.querySelector('[data-map-node="1"]')).toHaveAttribute("data-review", "correct");
    expect(screen.getByText("Appointment")).toBeVisible();
    expect(screen.getByText("Appointment date")).toBeVisible();
    expect(screen.getByText(/Book for/)).toHaveTextContent("in the morning");
    expect(screen.getByText("Which TWO things should visitors bring?")).toBeVisible();
    expect(screen.getByText("Camera")).toBeVisible();
    expect(screen.getByText("错题 0 · 未答 1")).toBeVisible();
    expect(screen.getByRole("link", { name: "在词库查找并收集 library" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "在词库查找并收集 A" })).toBeNull();
  });
  it("hides the previous result while navigating back to the material library", async () => {
    state.status = "submitted";
    state.result = {score: 0, total: 1, items: [], sections: [{part: 1, title: "Booking", transcript: "SECRET OLD TRANSCRIPT"}]};
    mount();
    await screen.findByText("本次结果 0 / 1");
    fireEvent.click(screen.getByRole("button", {name: "返回材料与记录"}));
    expect(screen.queryByText("本次结果 0 / 1")).not.toBeInTheDocument();
  });
  it("keeps transcript and replay in separate post-submit panels", async () => {
    state.status = "submitted";
    state.result = {score: 0, total: 1, items: [], sections: [{part: 1, title: "Booking", transcript: "SECRET OLD TRANSCRIPT"}]};
    mount();
    await screen.findByText("本次结果 0 / 1");
    expect(screen.queryByText("SECRET OLD TRANSCRIPT")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", {name: "回听第1段"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name: "原文"}));
    expect(screen.getByText("SECRET OLD TRANSCRIPT")).toBeInTheDocument();
    expect(screen.queryByRole("button", {name: "回听第1段"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name: "回听"}));
    expect(screen.queryByText("SECRET OLD TRANSCRIPT")).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name: "回听第1段"})).toBeInTheDocument();
  });
  it("keeps the playing status steady while advancing between audio segments", async () => {
    state.material.sections[0].audioCount = 2;
    const view = mount();
    const start = await screen.findByRole("button", {name: "开始听力"});
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    await screen.findByText("音频正在播放");
    const media = view.container.querySelector("audio")!;
    fireEvent.ended(media);
    fireEvent.pause(media);
    expect(screen.getByText("音频正在播放")).toBeInTheDocument();
    expect(screen.queryByText("连接下一段…")).not.toBeInTheDocument();
    await waitFor(() => expect(request.mock.calls.some(([, body]) => body?.event === "segment-ended")).toBe(true));
  });
  it("does not restart the next segment after a pause during a pending transition", async () => {
    state.material.sections[0].audioCount = 2;
    const handler = request.getMockImplementation()!;
    let resolveTransition: ((value: Attempt) => void) | undefined;
    request.mockImplementation((path, body) => body?.event === "segment-ended"
      ? new Promise(resolve => {resolveTransition = resolve;}) : handler(path, body));
    const view = mount();
    const start = await screen.findByRole("button", {name: "开始听力"});
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    await screen.findByText("音频正在播放");
    const media = view.container.querySelector("audio")!;
    fireEvent.ended(media);
    await waitFor(() => expect(resolveTransition).toBeDefined());
    const playsBeforePause = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    fireEvent.click(screen.getByRole("button", {name: "暂停"}));
    await act(async () => { resolveTransition!(structuredClone(state)); });
    expect(vi.mocked(HTMLMediaElement.prototype.play)).toHaveBeenCalledTimes(playsBeforePause);
    expect(screen.queryByText("音频正在播放")).not.toBeInTheDocument();
  });
  it("freezes and retains a failed submit across refresh, then permits retry", async () => {
    mount();
    const startButton = await screen.findByRole("button", { name: "开始听力" });
    await waitFor(() => expect(startButton).toBeEnabled());
    fireEvent.click(startButton);
    await waitFor(() =>
      expect(screen.getByLabelText("第1题 Day")).not.toBeDisabled(),
    );
    fireEvent.change(screen.getByLabelText("第1题 Day"), {
      target: { value: "Monday" },
    });
    fireEvent.click(screen.getByRole("button", { name: "检查并交卷" }));
    submissionFailure = true;
    fireEvent.click(screen.getByRole("button", { name: "确认交卷" }));
    await screen.findByText("网络中断");
    expect(screen.getByRole("alert").closest(".ielts-listening")).toBeNull();
    expect(screen.getByRole("alert").parentElement).toHaveClass("ielts-feedback");
    const stored = JSON.parse(
      sessionStorage.getItem("freewing:ielts:attempt-1")!,
    );
    expect(stored.answers["1"]).toBe("Monday");
    expect(stored.frozen).toBe(true);
    expect(screen.getByLabelText("第1题 Day")).toBeDisabled();
    cleanup();
    submissionFailure = false;
    mount();
    await waitFor(() =>
      expect(screen.getByLabelText("第1题 Day")).toHaveValue("Monday"),
    );
    fireEvent.click(screen.getByRole("button", { name: "检查并交卷" }));
    fireEvent.click(screen.getByRole("button", { name: "确认交卷" }));
    await screen.findByText("本次结果 1 / 1");
    expect(sessionStorage.getItem("freewing:ielts:attempt-1")).toBeNull();
  });
  it("freezes the latest unsaved input at deadline and retries that snapshot after refresh", async () => {
    state.mode = "simulation";
    state.status = "checking";
    state.deadline = Date.now() + 1800;
    savingFailure = true;
    submissionFailure = true;
    mount();
    const input = await screen.findByLabelText("第1题 Day");
    fireEvent.change(input, { target: { value: "Monday" } });
    await screen.findByText("保存失败");
    await screen.findByText("网络中断", {}, {timeout: 4000});
    expect(input).toBeDisabled();
    expect(JSON.parse(sessionStorage.getItem("freewing:ielts:attempt-1")!).answers).toEqual({"1":"Monday"});
    cleanup();
    submissionFailure = false;
    savingFailure = false;
    mount();
    await screen.findByText("本次结果 1 / 1", {}, {timeout: 4000});
    expect(state.result?.items[0].answer).toBe("Monday");
    expect(state.interrupted).toBe(true);
    expect(screen.getByText(/不计严格一次听成绩/)).toBeInTheDocument();
  });
  it("waits for freshly downloaded audio when reopening the same record",async()=>{
    let finish:((blob:Blob)=>void)|undefined;
    audioRequest.mockReset().mockResolvedValueOnce(new Blob(["first"],{type:"audio/mpeg"})).mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finish=resolve;}));
    mount();await waitFor(()=>expect(screen.getByRole("button",{name:"开始听力"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"返回材料与记录"}));
    fireEvent.click(await screen.findByRole("button",{name:"继续作答"}));
    await waitFor(()=>expect(audioRequest).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button",{name:"开始听力"})).toBeDisabled();
    finish?.(new Blob(["second"],{type:"audio/mpeg"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"开始听力"})).toBeEnabled());
  });
  it("saves only self-selected reflections, preserves scores and reports retryable failures", async () => {
    state.status = "submitted";
    state.result = {score: 0, total: 1, items: [{id: 1, answer: "", correct: false, reason: "未作答", accepted: ["Monday"], evidence: "On Monday.", explanation: "录音明确说明预约在星期一。"}], sections: []};
    const original = structuredClone(state.result);
    mount();
    expect(await screen.findByText("中文解释：录音明确说明预约在星期一。")).toBeInTheDocument();
    const reflection = screen.getByLabelText("第1题 自选错因");
    expect(reflection).toHaveValue("");
    fireEvent.change(reflection, {target: {value: "词不认识"}});
    await screen.findByText("第1题错因已保存");
    expect(screen.getByText("第1题错因已保存").closest(".ielts-listening")).toBeNull();
    expect(state.reflections).toEqual({"1":"词不认识"});
    expect(state.result).toEqual(original);
    cleanup(); mount();
    await waitFor(() => expect(screen.getByLabelText("第1题 自选错因")).toHaveValue("词不认识"));
    reflectionFailure = true;
    fireEvent.change(screen.getByLabelText("第1题 自选错因"), {target: {value: "跟丢"}});
    await screen.findByText("复盘网络失败");
    expect(screen.getByText("第1题错因尚未保存，请重新选择重试")).toBeInTheDocument();
    expect(state.reflections).toEqual({"1":"词不认识"});
    reflectionFailure = false;
    fireEvent.change(screen.getByLabelText("第1题 自选错因"), {target: {value: ""}});
    await screen.findByText("第1题错因已保存");
    expect(state.reflections?.["1"]).toBe("");
    expect(state.result).toEqual(original);
  });
  it("explicitly marks an unavailable transcript instead of displaying an empty review", async () => {
    state.result = {score: 0, total: 1, items: [], sections: [{part: 1, title: "Booking", transcript: ""}]};
    state.status = "submitted";
    mount();
    fireEvent.click(await screen.findByRole("button", {name: "原文"}));
    expect(await screen.findByText("本部分原文暂不可用，请使用整段回听。" )).toBeInTheDocument();
  });
  it("prefills the original generation settings even when a mixed material happened to use one kind",async()=>{
    state.status="submitted";
    state.mode="simulation";
    state.material.topic="Campus interviews";
    state.material.kind="mixed";
    state.result={score:0,total:1,items:[],sections:[]};
    mount();
    fireEvent.click(await screen.findByRole("button",{name:"生成同类新题"}));
    expect(screen.getByLabelText("题型")).toHaveValue("mixed");
    expect(screen.getByLabelText("主题（选填）")).toHaveValue("Campus interviews");
    expect(screen.getByLabelText("作答模式")).toHaveValue("simulation");
    expect(request.mock.calls.some(([path,body])=>path.endsWith("/materials") && body)).toBe(false);
  });

  it("prioritises the unfinished attempt, switches to history and resumes without creating an attempt", async () => {
    const history = [
      { id: "completed", title: "Campus tour", mode: "simulation", status: "submitted", score: 8, total: 10 },
      { id: state.id, materialId: state.material.id, title: "Booking", mode: "training", status: "ready" },
    ];
    request.mockImplementation(async (path: string) => {
      if (path.endsWith("/attempts")) return history;
      if (path.endsWith("/attempts/" + state.id)) return structuredClone(state);
      return [state.material];
    });
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    const recent = await screen.findByRole("region", { name: "最近练习" });
    expect(recent).toHaveTextContent("Booking");
    expect(recent).toHaveTextContent("未交卷");
    expect(screen.getByRole("button", { name: "新建材料" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: "练习范围" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "继续作答" })).toHaveLength(2);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "重新练习" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("作答会保留"));
    confirm.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: /作答记录/ }));
    const records = screen.getByRole("region", { name: "作答记录" });
    expect(records).toHaveTextContent("答对 8/10 题");
    expect(within(records).getByRole("button", { name: "查看结果" })).toBeVisible();
    expect(within(records).getByRole("button", { name: "继续作答" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "重新练习" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /听力材料/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "继续作答" })[1]);
    expect(await screen.findByText("Booking form")).toBeVisible();
    expect(request).toHaveBeenCalledWith("/ielts-listening/attempts/attempt-1", undefined, expect.any(AbortSignal));
    expect(request.mock.calls.some(([path, body]) => path.endsWith("/attempts") && body)).toBe(false);
  });

  it("keeps the simulation choice for starting a material with the creation form closed", async () => {
    request.mockImplementation(async (path: string, body?: unknown) => {
      if (path.endsWith("/materials")) return [state.material];
      if (path.endsWith("/attempts") && body) return { ...state, mode: "simulation" };
      return [];
    });
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    const start = await screen.findByRole("button", { name: "开始作答" });
    fireEvent.change(screen.getByLabelText("作答模式"), { target: { value: "simulation" } });
    fireEvent.click(start);
    expect(await screen.findByText("Booking form")).toBeVisible();
    expect(request).toHaveBeenCalledWith("/ielts-listening/attempts", {
      requestId: expect.any(String), materialId: state.material.id, mode: "simulation",
    });
    expect(request.mock.calls.some(([path, body]) => path.endsWith("/materials") && body)).toBe(false);
  });

  it("starts with an optional blank topic and Part 1 mixed training, creates without a fabricated topic and closes settings", async () => {
    const material = initial().material;
    request.mockImplementation(async (path: string, body?: unknown) => path.endsWith("/materials") ? body ? material : [] : []);
    render(<MemoryRouter initialEntries={["/englishWorld/ielts-listening"]}><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("暂无材料，生成一份原创材料开始练习。");
    expect(screen.queryByText("更多筛选")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "新建材料" }));
    expect(screen.getByRole("button", { name: "收起设置" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("主题（选填）")).toHaveValue("");
    expect(screen.getByRole("button", {name: "Part 1 生活对话 · 10题"})).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("题型")).toHaveValue("mixed");
    expect(screen.getByLabelText("作答模式")).toHaveValue("training");
    const create = screen.getByRole("button", {name: "生成原创材料"});
    expect(create).toBeEnabled(); fireEvent.click(create);
    await waitFor(() => expect(request.mock.calls.some(([path, body]) => path.endsWith("/materials") && body?.parts === "single" && body?.part === 1 && body?.kind === "mixed" && !Object.prototype.hasOwnProperty.call(body, "topic"))).toBe(true));
    expect(await screen.findByRole("button", { name: "新建材料" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("主题（选填）")).toBeNull();
  });
  it("preserves the optional topic and full-paper selection when settings are collapsed and reopened", async () => {
    request.mockImplementation(async (path: string, body?: unknown) => path.endsWith("/materials") ? body ? initial().material : [] : []);
    render(<MemoryRouter initialEntries={["/englishWorld/ielts-listening"]}><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("暂无材料，生成一份原创材料开始练习。");
    fireEvent.click(screen.getByRole("button", { name: "新建材料" }));
    fireEvent.click(screen.getByRole("button", {name: "四部分 完整模拟 · 40题"}));
    expect(screen.getByRole("button", {name: "四部分 完整模拟 · 40题"})).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("主题（选填）"), {target:{value:"  校园参观  "}});
    fireEvent.click(screen.getByRole("button", { name: "收起设置" }));
    expect(screen.queryByLabelText("主题（选填）")).toBeNull();
    expect(request.mock.calls.some(([path, body]) => path.endsWith("/materials") && body)).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "新建材料" }));
    expect(screen.getByLabelText("主题（选填）")).toHaveValue("  校园参观  ");
    expect(screen.getByRole("button", {name: "四部分 完整模拟 · 40题"})).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", {name: "生成原创材料"}));
    await waitFor(() => expect(request.mock.calls.some(([path, body]) => path.endsWith("/materials") && body?.parts === "full" && body?.topic === "校园参观")).toBe(true));
  });
  it("filters topics independently of titles and uses explicit server completion without guessing unknown history", async () => {
    const a = {...initial().material, id: "one", title: "Northern tour", topic: "harbour survey", completed: true};
    const b = {...initial().material, id: "two", title: "Southern tour", topic: "library visit", completed: false};
    const unknown = {...initial().material, id: "three", title: "Unknown history"};
    request.mockImplementation(async (path: string) => path.endsWith("/materials") ? [a,b,unknown] : []);
    render(<MemoryRouter initialEntries={["/englishWorld/ielts-listening"]}><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("Northern tour");
    const filters = screen.getByText("更多筛选").closest("details")!;
    expect(filters).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("更多筛选"));
    expect(filters).toHaveAttribute("open");
    fireEvent.change(screen.getByLabelText("搜索材料或主题"), {target: {value: "harbour"}});
    expect(screen.getByText("Northern tour")).toBeInTheDocument();
    expect(screen.queryByText("Southern tour")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("搜索材料或主题"), {target: {value: ""}});
    fireEvent.change(screen.getByLabelText("完成状态"), {target: {value: "uncompleted"}});
    expect(screen.getByText("Southern tour")).toBeInTheDocument();
    expect(screen.queryByText("Northern tour")).not.toBeInTheDocument();
    expect(screen.queryByText("Unknown history")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("完成状态"), {target: {value: "completed"}});
    expect(screen.getByText("Northern tour")).toBeInTheDocument();
    expect(screen.queryByText("Southern tour")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("搜索材料或主题"), {target: {value: "library"}});
    expect(screen.getByText("没有符合筛选条件的材料。")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "清空筛选" }));
    expect(screen.getByLabelText("搜索材料或主题")).toHaveValue("");
    expect(screen.getByLabelText("完成状态")).toHaveValue("");
    expect(screen.getByText("Unknown history")).toBeVisible();
  });
  it("blocks retries when generation is exhausted but leaves a recoverable failure available", async () => {
    const failed = { ...initial().material, status: "failed", completedParts: 0, canPrepare: true, owner: true };
    const exhausted = { ...failed, id: "blocked", generationExhausted: true, canResume: false };
    request.mockImplementation(async (path: string) => path.endsWith("/materials") ? [exhausted, failed] : []);
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    expect(await screen.findByText(/生成次数已达上限，请新建材料或联系管理员/)).toBeVisible();
    const buttons = screen.getAllByRole("button", { name: /重试准备/ });
    expect(buttons[0]).toBeDisabled();
    expect(buttons[1]).toBeEnabled();
    fireEvent.click(buttons[0]);
    expect(request.mock.calls.some(([path]) => path.endsWith("/prepare"))).toBe(false);
  });
  it("stops auto-preparation when a response reports the generation limit", async () => {
    const draft = { ...initial().material, status: "draft", completedParts: 0, canPrepare: true };
    const exhausted = { ...draft, status: "failed", generationExhausted: true };
    const prepare = vi.fn().mockResolvedValueOnce(exhausted).mockRejectedValue(new Error("unexpected retry"));
    request.mockImplementation(async (path: string, body?: unknown) => {
      if (path.endsWith("/prepare")) return prepare();
      if (path.endsWith("/materials")) return body ? draft : prepare.mock.calls.length ? [exhausted] : [];
      return [];
    });
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("暂无材料，生成一份原创材料开始练习。");
    fireEvent.click(screen.getByRole("button", { name: "新建材料" }));
    fireEvent.click(screen.getByRole("button", { name: "生成原创材料" }));
    fireEvent.click(await screen.findByRole("button", { name: "新建材料" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "生成原创材料" })).toBeEnabled());
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /重试准备/ })).toBeDisabled();
  });
  it("shows preparation after refresh and lets the owner delete only after confirmation", async () => {
    const pending = {...initial().material, status: "preparing", owner: true, canPrepare: true, canResume: false, completedParts: 0};
    request.mockImplementation(async (path: string) => path.endsWith("/materials") ? [pending] : []);
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("正在准备，页面会自动更新");
    expect(screen.getByRole("button", {name:"删除"})).toBeDisabled();
    cleanup();
    const ready = {...pending, status: "ready", completedParts: 1};
    request.mockImplementation(async (path: string) => path.endsWith("/materials") ? [ready] : []);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<MemoryRouter><IeltsListeningPage /></MemoryRouter>);
    await screen.findByText("Booking");
    fireEvent.click(screen.getByRole("button", {name:"删除"}));
    await waitFor(() => expect(request).toHaveBeenCalledWith("/ielts-listening/materials/material-1/delete", {}));
  });
  it("does not expose transcript or standards until a persisted result exists", async () => {
    mount();
    await screen.findByText("Booking form");
    expect(screen.queryByText("On Monday.")).not.toBeInTheDocument();
    expect(screen.queryByText("标准答案")).not.toBeInTheDocument();
  });

  it("stops the spinner on a broken link and lets the learner reload the record", async () => {
    request.mockRejectedValueOnce(new Error("无法读取记录"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("无法读取记录");
    expect(screen.queryByText("正在读取作答记录…")).toBeNull();
    fireEvent.click(screen.getByRole("button", {name:"重新读取"}));
    expect(await screen.findByLabelText("第1题 Day")).toBeDisabled();
  });

  it("preloads again after a failed audio request without creating another attempt", async () => {
    audioRequest.mockRejectedValueOnce(new Error("音频服务暂不可用"));
    mount();
    await screen.findByText("音频服务暂不可用");
    expect(screen.getByRole("button", { name:"开始听力" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", {name:"重新加载音频"}));
    await waitFor(() => expect(screen.getByRole("button", {name:"开始听力"})).toBeEnabled());
    expect(request.mock.calls.some(([path]) => path.endsWith("/attempts"))).toBe(false);
  });

  function addPart(part: number) {
    state.material.requestedParts.push(part);
    state.material.sections.push({
      part, title:"Planning", audioCount:1,
      groups:[{...state.material.sections[0].groups[0], questions:[{id:10*part-9,prompt:"Venue"}]}],
    });
  }

  it("follows a new playback part, preserves a manual preview and offers a return without seeking", async () => {
    addPart(2); addPart(3); addPart(4);
    const view = mount();
    const media = () => view.container.querySelector("audio")!;
    const start = await screen.findByRole("button", {name:"开始听力"});
    await waitFor(()=>expect(start).toBeEnabled());
    fireEvent.click(start);
    await screen.findByText("音频正在播放");
    fireEvent.ended(media());
    await screen.findByLabelText("第11题 Venue");
    fireEvent.click(screen.getByRole("button", {name:"Part 4"}));
    fireEvent.ended(media());
    const back = await screen.findByRole("button",{name:"回到录音 Part 3"});
    expect(screen.getByLabelText("第31题 Venue")).toBeVisible();
    const times = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    fireEvent.click(back);
    expect(screen.getByLabelText("第21题 Venue")).toBeVisible();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(times);
    act(()=>screen.getByLabelText("第21题 Venue").focus());
    fireEvent.ended(media());
    await screen.findByRole("button",{name:"回到录音 Part 4"});
    expect(screen.getByLabelText("第21题 Venue")).toHaveFocus();
  });

  it("treats a shared multi-select as one navigation stop and counts all scoring positions", async () => {
    state.status="playing";
    addPart(2);
    const group = state.material.sections[1].groups[0];
    Object.assign(group, {kind:"multiple", title:"Activities", instruction:"Choose TWO letters.",
      questions:[{ id:11, prompt:"Which two?" },{ id:12, prompt:"Which two?" }],
      options:[{id:"A",text:"Art"},{id:"B",text:"Music"},{id:"C",text:"Dance"}]});
    mount();
    const next = await screen.findByRole("button",{name:"下一题"});
    fireEvent.click(next);
    expect(screen.queryByRole("button",{name:/第1题 /})).not.toBeInTheDocument();
    expect(screen.getByRole("button",{name:"第11–12题 未答"})).toHaveAttribute("aria-current","step");
    expect(next).toBeDisabled();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(screen.getByRole("button",{name:"第11–12题 部分已答"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"检查并交卷"}));
    expect(screen.getByRole("dialog")).toHaveTextContent("还有 2 题未答");
    fireEvent.click(screen.getByRole("button",{name:"返回检查"}));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(screen.getByText("已答 2 / 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"标记"}));
    fireEvent.click(screen.getByRole("button",{name:"上一题"}));
    expect(screen.getByLabelText("第1题 Day")).toHaveFocus();
    fireEvent.click(next);
    expect(screen.getByRole("button",{name:"第11–12题 已标记 已答"})).toBeInTheDocument();
  });
});
