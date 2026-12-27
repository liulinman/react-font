import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 7 } }),
}));
vi.mock("./audio", () => ({
  playListeningAudio: vi.fn(),
  stopListeningAudio: vi.fn(),
}));
vi.mock("./api", () => ({
  requestUid: () => "uid-test",
  listeningFetch: vi.fn(),
}));
import { listeningFetch } from "./api";
import { playListeningAudio } from "./audio";
import AiListeningPage from "./AiListeningPage";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("shows off-page library names immediately and refreshes the labels from server data", async () => {
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path === "/english/filterWordList"
      ? { list: [{ id: 1, englishWord: "detect", englishChinese: "察觉" }], total: 30 }
      : { sessions: [], reviewWordIds: [] },
  );
  render(
    <MemoryRouter initialEntries={[{
      pathname: "/englishWorld/ai-listening",
      search: "?wordIds=25,1",
      state: { listeningSelection: {
        userId: 7,
        names: { 25: "probe", 1: "detec", 24: "unselected" },
      } },
    }]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole("button", { name: "移除 probe" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "移除 detect" })).toBeTruthy();
  expect(screen.queryByText("unselected")).toBeNull();
  expect(screen.queryByText("单词 #25")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "移除 probe" }));
  expect(screen.queryByText("probe")).toBeNull();
  expect(screen.getByText("1 / 10")).toBeTruthy();
  expect(vi.mocked(listeningFetch).mock.calls.some(([path]) => path === "/ai-learning/sessions")).toBe(false);
});

it("does not restore another account's selection from browser history", () => {
  vi.mocked(listeningFetch).mockResolvedValue({ sessions: [], reviewWordIds: [] });
  render(
    <MemoryRouter initialEntries={[{
      pathname: "/englishWorld/ai-listening",
      search: "?wordIds=25",
      state: { listeningSelection: { userId: 8, names: { 25: "probe" } } },
    }]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  expect(screen.queryByText("probe")).toBeNull();
  expect(screen.getByText("0 / 10")).toBeTruthy();
  expect((screen.getByRole("button", { name: "先复习单词" }) as HTMLButtonElement).disabled).toBe(true);
});

it("reviews selected words then hides answer text in listening phase", async () => {
  let current = {
    id: "s1",
    status: "review",
    words: [
      {
        id: 1,
        word: "postpone",
        meaning: "推迟",
        validation: { status: "valid", reason: "通过" },
      },
    ],
    questions: [],
    createdAt: "2026-10-22",
  };
  vi.mocked(listeningFetch).mockImplementation(async (path) => {
    if (path === "/english/filterWordList")
      return {
        list: [{ id: 1, englishWord: "postpone", englishChinese: "推迟" }],
        total: 1,
      };
    if (path === "/ai-learning/history")
      return { sessions: [], reviewWordIds: [] };
    if (path.endsWith("/ready"))
      current = {
        ...current,
        status: "listening",
        words: [],
        questions: [
          {
            id: "q1",
            wordId: 1,
            scene: "改期",
            gap: "We must ______ it.",
            status: "ready",
            played: 0,
            slow: 0,
            revealed: false,
          },
        ] as never[],
      };
    return current;
  });
  render(
    <MemoryRouter initialEntries={["/englishWorld/ai-listening?wordIds=1"]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "先复习单词" }),
  );
  expect(await screen.findByRole("heading", { name: "看词复习" })).toBeTruthy();
  await userEvent.click(
    screen.getByRole("button", { name: "生成听力填空" }),
  );
  await screen.findByText("We must ______ it.");
  expect(screen.queryByText("postpone")).toBeNull();
  expect(
    (screen.getByRole("button", { name: "提交" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(listeningFetch).toHaveBeenCalledWith(
    "/ai-learning/sessions",
    {
      wordIds: [1],
      requestUid: "uid-test",
    },
    expect.any(AbortSignal),
  );
});
it("restores session without creating a paid request", async () => {
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path === "/ai-learning/history"
      ? { sessions: [], reviewWordIds: [] }
      : path === "/english/filterWordList"
        ? { list: [], total: 0 }
        : {
            id: "existing",
            status: "listening",
            words: [],
            questions: [],
            createdAt: "2026-10-22",
          },
  );
  render(
    <MemoryRouter initialEntries={["/mobile/ai-listening?sessionId=existing"]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  await waitFor(() =>
    expect(listeningFetch).toHaveBeenCalledWith(
      "/ai-learning/sessions/existing",
      undefined,
      expect.any(AbortSignal),
    ),
  );
  expect(
    vi
      .mocked(listeningFetch)
      .mock.calls.some(([p, b]) => p === "/ai-learning/sessions" && b),
  ).toBe(false);
});
it("keeps unvalidated words readable but forbids scene creation", async () => {
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path === "/ai-learning/history"
      ? { sessions: [], reviewWordIds: [] }
      : path === "/english/filterWordList"
        ? { list: [], total: 0 }
        : {
            id: "pending",
            status: "review",
            words: [{ id: 2, word: "record", meaning: "记录" }],
            questions: [],
            createdAt: "2026-10-22",
          },
  );
  render(
    <MemoryRouter initialEntries={["/mobile/ai-listening?sessionId=pending"]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  await screen.findByText("record");
  expect(screen.getByText(/尚未校验/)).toBeTruthy();
  expect(
    (
      screen.getByRole("button", {
        name: "看完了，生成场景",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
it("shows attempts without replacing first feedback and supports retry input", async () => {
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path === "/ai-learning/history"
      ? { sessions: [], reviewWordIds: [] }
      : path === "/english/filterWordList"
        ? { list: [], total: 0 }
        : {
            id: "s",
            status: "completed",
            words: [],
            questions: [
              {
                id: "q",
                wordId: 1,
                scene: "场景",
                gap: "Please ______.",
                status: "submitted",
                played: 1,
                audioMode: "dual",
                feedback: {
                  userAnswer: "recod",
                  answer: "record",
                  correct: false,
                  independent: false,
                  transcript: "Please record.",
                  explanation: "检查拼写",
                  synonyms: "",
                },
                attempts: [
                  {
                    sequence: 2,
                    answer: "record",
                    correct: true,
                    played: 2,
                    slow: 1,
                    revealed: false,
                  },
                ],
              },
            ],
            createdAt: "2026-10-22",
          },
  );
  render(
    <MemoryRouter initialEntries={["/mobile/ai-listening?sessionId=s"]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  await userEvent.click(await screen.findByRole("button", {name:"场景 1 · 回答错误"}));
  await screen.findByText(/双声对话/);
  expect(screen.getByText(/首次答错/)).toBeTruthy();
  expect(screen.getByText(/回答正确.*本次再练/)).toBeTruthy();
  expect(screen.getByText(/第 2 次/)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "再练本题" }));
  expect(screen.getByRole("textbox", { name: "场景 1 答案" })).toBeTruthy();
});
it("ignores session load that returns after page unmount", async () => {
  let resolve!: (value: unknown) => void;
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path.includes("/sessions/")
      ? new Promise((r) => {
          resolve = r;
        })
      : path.includes("history")
        ? { sessions: [], reviewWordIds: [] }
        : { list: [], total: 0 },
  );
  const view = render(
    <MemoryRouter initialEntries={["/mobile/ai-listening?sessionId=old"]}>
      <AiListeningPage />
    </MemoryRouter>,
  );
  view.unmount();
  resolve({ id: "old", status: "review", words: [], questions: [] });
  await Promise.resolve();
  expect(screen.queryByText("看词复习")).toBeNull();
});
it("hides Chinese context until requested and offers an icon play control", async () => {
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path === "/ai-learning/history"
      ? { sessions: [], reviewWordIds: [] }
      : path === "/english/filterWordList"
        ? { list: [], total: 0 }
        : {
            id: "hint",
            status: "listening",
            words: [],
            createdAt: "2026-10-22",
            questions: [
              {
                id: "q",
                wordId: 1,
                scene: "水壶里有很多水垢",
                gap: "The ______ of the water.",
                status: "ready",
                played: 0,
              },
            ],
          },
  );
  render(
    <MemoryRouter
      initialEntries={["/englishWorld/ai-listening?sessionId=hint"]}
    >
      <AiListeningPage />
    </MemoryRouter>,
  );
  await screen.findByText("The ______ of the water.");
  expect(screen.queryByText("水壶里有很多水垢")).toBeNull();
  const play = screen.getByRole("button", { name: "播放完整句子" });
  expect(play.textContent).toBe("");
  await userEvent.click(play);
  const options = vi.mocked(playListeningAudio).mock.calls.slice(-1)[0]![1]!;
  expect(screen.getByRole("button", {name:"正在准备音频"}).getAttribute("aria-busy")).toBe("true");
  expect(screen.queryByText("正在准备音频，请稍候…")).toBeNull();
  act(() => options.onStateChange?.("playing"));
  expect(screen.getByRole("button", {name:"正在播放，点击停止"})).toBeTruthy();
  act(() => options.onStateChange?.("idle"));
  expect(screen.getByRole("button", {name:"播放完整句子"})).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "查看中文提示" }));
  expect(screen.getByText("水壶里有很多水垢")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "隐藏中文提示" }));
  expect(screen.queryByText("水壶里有很多水垢")).toBeNull();
});
it("treats quota failure as unavailable validation, including legacy sessions, without suggesting word edits", async () => {
  const reason = "今日AI用量已达上限，请明天再试";
  vi.mocked(listeningFetch).mockImplementation(async (path) =>
    path.endsWith("/history")
      ? { sessions: [], reviewWordIds: [] }
      : path.includes("filterWordList")
        ? { list: [], total: 0 }
        : {
            id: "quota",
            status: "review",
            error: reason,
            words: [
              {
                id: 1,
                word: "hard",
                meaning: "硬的",
                validation: { status: "uncertain", reason },
              },
            ],
            questions: [],
            createdAt: "2026-10-22",
          },
  );
  render(
    <MemoryRouter
      initialEntries={["/englishWorld/ai-listening?sessionId=quota"]}
    >
      <AiListeningPage />
    </MemoryRouter>,
  );
  await screen.findByText("hard");
  expect(screen.getByText("校验服务暂不可用")).toBeTruthy();
  expect(screen.queryByText("! 词条需要确认")).toBeNull();
  expect(
    screen.queryByRole("link", { name: "前往词库修改，再重新校验" }),
  ).toBeNull();
  expect(
    (
      screen.getByRole("button", {
        name: "生成听力填空",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

it("keeps a removable selection across pages and searches, with a bounded quick selection", async () => {
 const user = userEvent.setup();
 vi.mocked(listeningFetch).mockImplementation(async (path, body) => {
  if(path.includes('history')) return {sessions:[],reviewWordIds:[]};
  const query = body as {page:number;englishWord?:string};
  const start = query.englishWord ? 41 : query.page === 2 ? 21 : 1;
  return {list:Array.from({length:20},(_,i)=>({id:start+i,englishWord:`word${start+i}`,englishChinese:'释义'})),total:40};
 });
 render(<MemoryRouter><AiListeningPage /></MemoryRouter>);
 await screen.findByText('word1');
 await user.click(screen.getByRole('button',{name:'快速选 5 词'}));
 expect(screen.getByRole('button',{name:'移除 word1'})).toBeTruthy();
 await user.click(screen.getByRole('button',{name:'下一页'}));
 await screen.findByText('word21');
 expect(screen.getByRole('button',{name:'移除 word1'})).toBeTruthy();
 await user.click(screen.getByRole('button',{name:'快速选 5 词'}));
 expect(screen.getByRole('button',{name:'移除 word21'})).toBeTruthy();
 expect((screen.getByRole('button',{name:'快速选 5 词'}) as HTMLButtonElement).disabled).toBe(true);
 await user.click(screen.getByRole('button',{name:'移除 word1'}));
 await user.type(screen.getByRole('textbox',{name:'搜索单词'}),'test');
 await screen.findByText('word41');
 expect(screen.getByRole('button',{name:'移除 word21'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'移除 word1'})).toBeNull();
 await user.click(screen.getByRole('button',{name:'清空选择'}));
 expect((screen.getByRole('button',{name:'先复习单词'}) as HTMLButtonElement).disabled).toBe(true);
 expect(vi.mocked(listeningFetch).mock.calls.every(([path])=>path !== '/ai-learning/sessions')).toBe(true);
});

it('shows an explicit wrong result and reachable round feedback without completing remaining questions', async () => {
 const questions=[{id:'q1',wordId:1,scene:'场景',gap:'One ______.',status:'submitted',played:1,feedback:{userAnswer:'bad',answer:'good',correct:false,independent:false,transcript:'One good.',explanation:'解释',synonyms:''}},{id:'q2',wordId:2,scene:'场景2',gap:'Two ______.',status:'ready',played:0}];
 vi.mocked(listeningFetch).mockImplementation(async path=>path.includes('history')?{sessions:[],reviewWordIds:[]}:path.includes('filterWordList')?{list:[],total:0}:{id:'s',status:'listening',words:[],questions,createdAt:'2026-10-23'});
 render(<MemoryRouter initialEntries={['/englishWorld/ai-listening?sessionId=s']}><AiListeningPage/></MemoryRouter>);
 await screen.findByText('Two ______.');
 await userEvent.click(screen.getByRole('button',{name:'前往场景 1'}));
 expect(screen.getByText('✕ 回答错误').closest('[role=status]')?.className).toContain('ai-result-wrong');
 expect(screen.queryByText('Two ______.')).toBeNull();
 await userEvent.click(screen.getByRole('button',{name:'学习反馈'}));
 expect(screen.getByText('本轮学习进度')).toBeTruthy();
 await userEvent.click(screen.getByRole('button',{name:'继续未完成的题目'}));
 expect(screen.getByText('Two ______.')).toBeTruthy();
});
it('paginates history and only requests removal after explicit confirmation',async()=>{
 let sessions=Array.from({length:5},(_,i)=>({id:`h${i}`,status:'review',createdAt:'2026-10-23',words:[],questions:[]}));
 vi.mocked(listeningFetch).mockImplementation(async(path)=>{if(path.endsWith('/remove')){sessions=sessions.slice(1);return{removed:true}}return path.includes('history')?{sessions,reviewWordIds:[]}:{list:[],total:0}});
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);render(<MemoryRouter><AiListeningPage/></MemoryRouter>);
 await screen.findAllByRole('button',{name:'删除记录'});expect(screen.getAllByRole('button',{name:'删除记录'})).toHaveLength(4);
 await userEvent.click(screen.getAllByRole('button',{name:'删除记录'})[0]);
 expect(vi.mocked(listeningFetch).mock.calls.some(([p])=>p.endsWith('/remove'))).toBe(false);
 confirm.mockReturnValue(true);await userEvent.click(screen.getAllByRole('button',{name:'删除记录'})[0]);
 await waitFor(()=>expect(listeningFetch).toHaveBeenCalledWith('/ai-learning/sessions/h0/remove',{confirmed:true},expect.any(AbortSignal)));
 confirm.mockRestore();
});
