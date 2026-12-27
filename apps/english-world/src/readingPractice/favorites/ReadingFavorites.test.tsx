import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import request from "@font/api";
import { EnglishHeader } from "@/page/englishWorld/component/EnglishHeader";
import ReadingPracticePage from "../ReadingPracticePage";
import { SourceLink } from "./SourceLink";
import type { Question, Review, Summary } from "./api";

const auth = vi.hoisted(() => ({ user: { id: 17 } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@font/api", () => ({ default: vi.fn() }));
vi.mock("@/page/englishWorld/contextLab/ContextLabPage", () => ({
  ContextLabPage: () => <p>普通练习区</p>,
}));

const api = vi.mocked(request);
const account = "/user/getCurrentUser";
const root = "/browser-reading/favorites";
const personal = "/englishWorld/reading-practices?mode=practice&source=personal";
const favorites = personal + "&view=favorites";
const first: Summary = {
  id: "7d9faa58-c486-4cc1-9b12-2122ef315796", type: "tfng",
  stem: "Most pass holders previously drove to work.",
  savedAt: "2026-12-16T10:01:00Z", mastered: false, attemptCount: 1,
  sentences: ["420 employees activated a pass.", "Parking entries fell by 300."],
  url: "https://reader.example/story?id=9#commuting",
};
const second: Summary = {
  ...first, id: "4a7fa151-3d54-48f8-b22c-95260cf05bcf", type: "single", mastered: true,
  stem: "What has made the benefits difficult to assess?", sentences: ["Traders reported higher sales."],
  url: null,
};
const original: Question = { ...first, options: ["TRUE", "FALSE", "NOT GIVEN"] };
const review: Review = {
  ...original, why: "车次数量无法证明这些人的通勤方式。", key: 2, refs: [1],
  attempts: [{ choice: 1, at: first.savedAt }],
};
const submitted: Review = {
  ...review, attempts: [...review.attempts, { choice: 2, at: "2026-12-17T08:00:00Z" }],
};
const questionPath = root + "/" + first.id;
const saved = { saved: true, mastered: false };
const library = { items: [first, second] };
const page = (path = favorites) => <MemoryRouter initialEntries={[path]}><EnglishHeader activeKey="readingPractices" /><ReadingPracticePage /></MemoryRouter>;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const calls = () => api.mock.calls.filter(([config]) => config.url !== account);
const urls = () => calls().map(([config]) => config.url);

beforeEach(() => {
  auth.user = { id: 17 };
  api.mockReset().mockResolvedValueOnce(auth.user);
});
afterEach(cleanup);

it("links personal practice to the exact desktop query and filters by status and snapshot text", async () => {
  const user = userEvent.setup();
  api.mockResolvedValue(library);
  render(page(personal));
  const link = await screen.findByRole("link", { name: "好题收藏" });
  expect(link).toHaveAttribute("href", favorites);
  expect(api).not.toHaveBeenCalled();
  await user.click(link);
  // The first navigation loads the lazy reading workspace and its stylesheet.
  expect(await screen.findByText(first.stem, {}, { timeout: 8000 })).toBeVisible();
  expect(screen.getByText(second.stem)).toBeVisible();
  expect(urls()).toEqual([root]);
  expect(api.mock.calls.map(([config]) => config.url)).toEqual([account, root]);
  expect(calls()[0][0].method).toBe("GET");
  await user.click(button(/已掌握 1/));
  expect(screen.queryByText(first.stem)).toBeNull();
  await user.type(screen.getByRole("searchbox"), "PARKING");
  expect(screen.getByText("没有匹配的收藏题")).toBeVisible();
  await user.click(button(/全部 2/));
  expect(screen.getByText(first.stem)).toBeVisible();
  expect(screen.queryByText(second.stem)).toBeNull();
  expect(screen.queryByText(review.why)).toBeNull();
  const article = screen.getByRole("link", { name: "阅读原文" });
  expect(article).toHaveAttribute("href", first.url);
  expect(article).toHaveAttribute("target", "_blank");
  expect(article).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(article).toHaveAttribute("rel", "noopener noreferrer");
  expect(urls()).toEqual([root]);
  await user.click(screen.getByRole("link", { name: "阅读出题与练习" }));
  expect(await screen.findByText("普通练习区")).toBeVisible();
});

it("opens review without an attempt and removes evidence, history, old choice and mastery on redo", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce(review)
    .mockResolvedValueOnce({ ...saved, mastered: true }).mockResolvedValueOnce(saved)
    .mockResolvedValueOnce(original);
  render(page());
  await user.click(await screen.findByRole("button", { name: "看解析" }));
  expect(await screen.findByText(review.why)).toBeVisible();
  expect(screen.getByText("首次作答")).toBeVisible();
  expect(screen.getByText(first.sentences[1]).tagName).toBe("MARK");
  expect(urls()).toEqual([root, questionPath + "/review"]);
  await user.click(button("隐藏依据"));
  expect(document.querySelector("mark")).toBeNull();
  await user.click(button("看依据"));
  expect(document.querySelector("mark")).toHaveTextContent(first.sentences[1]);
  await user.click(button("标记掌握"));
  await user.click(await screen.findByRole("button", { name: "恢复待复习" }));
  expect(calls().slice(2).map(([options]) => options.data)).toEqual([{ mastered: true }, { mastered: false }]);
  await user.click(button("重做原题"));
  const options = await screen.findAllByRole("radio");
  expect(options).toHaveLength(3);
  for (const option of options) expect(option).not.toBeChecked();
  expect(screen.queryByText(review.why)).toBeNull();
  expect(screen.queryByText(/首次作答|正确答案|已掌握|思路解析|作答记录 ·/)).toBeNull();
  expect(document.querySelector("details,mark")).toBeNull();
  expect(button("提交答案")).toBeDisabled();
  expect(urls()).toEqual([root, questionPath + "/review", questionPath + "/state", questionPath + "/state", questionPath]);
  await user.click(button("好题收藏"));
  expect(screen.getByText("已作答 1 次")).toBeVisible();
});

it("reuses an attempt UUID after a lost response, retaining selection and counting only successful attempts", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce(original)
    .mockRejectedValueOnce(new Error("请求超时，请重试")).mockResolvedValueOnce(submitted);
  render(page());
  await user.click(await screen.findByRole("button", { name: "重做原题" }));
  const option = await screen.findByRole("radio", { name: /NOT GIVEN/ });
  await user.click(option);
  expect(screen.getByRole("link", { name: "阅读原文" })).toHaveAttribute("href", first.url);
  await user.click(button("提交答案"));
  expect(await screen.findByRole("alert")).toHaveTextContent("请求超时");
  expect(option).toBeChecked();
  await user.click(button("提交答案"));
  expect(await screen.findByText("答对了")).toBeVisible();
  expect(screen.getByText("作答记录 · 2 次")).toBeVisible();
  expect(screen.getByText("第 1 次重做")).toBeVisible();
  expect(screen.getByText("首次作答")).toBeVisible();
  expect(screen.getByText("错误")).toBeVisible();
  expect(screen.getByText("正确")).toBeVisible();
  expect(urls()).toEqual([root, questionPath, questionPath + "/attempt", questionPath + "/attempt"]);
  const payload = calls()[2][0].data;
  expect(payload).toEqual({ choice: 2, requestId: expect.stringMatching(/^[\da-f-]{36}$/i) });
  expect(calls()[3][0].data).toEqual(payload);
  await user.click(button("好题收藏"));
  expect(screen.getByText("已作答 2 次")).toBeVisible();
});

it("removes a favorite, undoes it without grading and keeps its attempt count", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce({ ...saved, saved: false }).mockResolvedValueOnce(saved);
  render(page());
  await user.click(await screen.findByRole("button", { name: /取消收藏/ }));
  expect(await screen.findByText("还没有收藏的题目")).toBeVisible();
  expect(screen.queryByText(first.stem)).toBeNull();
  await user.click(button("撤销"));
  expect(await screen.findByText(first.stem)).toBeVisible();
  expect(screen.getByText("已作答 1 次")).toBeVisible();
  expect(urls()).toEqual([root, questionPath + "/state", questionPath + "/state"]);
  expect(calls().slice(1).map(([config]) => config.data)).toEqual([{ saved: false }, { saved: true }]);
});

it("keeps a choice across article visits, but clears private work when a different account returns", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce(original)
    .mockResolvedValueOnce(auth.user).mockResolvedValueOnce(library).mockResolvedValueOnce({ id: 25 });
  render(page());
  await user.click(await screen.findByRole("button", { name: "复习待练 1 题" }));
  const answer = await screen.findByRole("radio", { name: /FALSE/ });
  await user.click(answer);
  await act(async () => { fireEvent.focus(window); });
  expect(api.mock.calls.map(([config]) => config.url)).toEqual([account, root, questionPath, account, root]);
  expect(answer).toBeChecked();
  await act(async () => { fireEvent.focus(window); });
  expect(await screen.findByRole("alert")).toHaveTextContent("重新登录");
  expect(screen.queryByText(first.stem)).toBeNull();
  expect(screen.queryByText(first.sentences[0])).toBeNull();
});

it("does not leak an old account's pending response to the new owner", async () => {
  let finish!: (value: unknown) => void;
  api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ id: 18 }).mockResolvedValueOnce({ items: [second] });
  const { rerender } = render(page());
  await waitFor(() => expect(urls()).toEqual([root]));
  auth.user = { id: 18 };
  rerender(page());
  expect(await screen.findByText(second.stem)).toBeVisible();
  await act(async () => { finish({ items: [first] }); });
  expect(screen.queryByText(first.stem)).toBeNull();
  expect(within(screen.getByRole("list")).getByText("仅存原段")).toBeVisible();
});

it("refuses to load favorites when another tab signed into a different account before opening the library", async () => {
  const user = userEvent.setup();
  api.mockReset().mockResolvedValueOnce({ id: 18 }).mockResolvedValueOnce(library);
  render(page(personal));
  await user.click(await screen.findByRole("link", { name: "好题收藏" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("重新登录");
  expect(api.mock.calls.map(([config]) => config.url)).toEqual([account]);
  expect(screen.queryByText(first.stem)).toBeNull();
});

it("clears the original passage, review and attempts when the refocused account is banned", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce(review)
    .mockRejectedValueOnce({ code: 4003, message: "账号已被封禁" });
  render(page());
  await user.click(await screen.findByRole("button", { name: "看解析" }));
  expect(await screen.findByText(review.why)).toBeVisible();
  await act(async () => { fireEvent.focus(window); });
  expect(await screen.findByRole("alert")).toHaveTextContent("重新登录");
  expect(screen.queryByText(first.sentences[0])).toBeNull();
  expect(screen.queryByText(review.why)).toBeNull();
  expect(screen.queryByText("首次作答")).toBeNull();
  expect(urls()).toEqual([root, questionPath + "/review"]);
});

it("clears the question and pending answer when the session expires during submission", async () => {
  const user = userEvent.setup();
  api.mockResolvedValueOnce({ items: [first] }).mockResolvedValueOnce(original)
    .mockRejectedValueOnce({ code: 4001, message: "未登录" });
  render(page());
  await user.click(await screen.findByRole("button", { name: "重做原题" }));
  await user.click(await screen.findByRole("radio", { name: /FALSE/ }));
  await user.click(button("提交答案"));
  expect(await screen.findByRole("link", { name: "重新登录" })).toHaveAttribute("href", "/login");
  expect(screen.queryByText(first.stem)).toBeNull();
  expect(screen.queryByText(first.sentences[0])).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("reviews pending questions in order without leaking choices between them", async () => {
  const user = userEvent.setup();
  const single = { ...second, mastered: false, options: ["Income", "Traffic", "Timing", "Price"] };
  const result = { ...single, key: 2, refs: [0], why: "两件事情同时发生。", attempts: [{ choice: 0, at: second.savedAt }] };
  api.mockResolvedValueOnce({ items: [first, { ...second, mastered: false }] })
    .mockResolvedValueOnce(original).mockResolvedValueOnce(submitted)
    .mockResolvedValueOnce(single).mockResolvedValueOnce(result);
  render(page());
  await user.click(await screen.findByRole("button", { name: "复习待练 2 题" }));
  await user.click(await screen.findByRole("radio", { name: /NOT GIVEN/ }));
  await user.click(button("提交答案"));
  await user.click(await screen.findByRole("button", { name: "下一题" }));
  expect(await screen.findByText("本轮复习 2 / 2")).toBeVisible();
  expect(await screen.findByText(second.stem)).toBeVisible();
  expect(screen.queryByText(review.why)).toBeNull();
  expect(document.querySelector("mark, details, :checked")).toBeNull();
  await user.click(button("提交答案"));
  expect(urls()).toHaveLength(4);
  await user.click(screen.getByRole("radio", { name: /Income/ }));
  await user.click(button("提交答案"));
  expect(await screen.findByText(result.why)).toBeVisible();
  expect(urls()[4]).toBe(root + "/" + second.id + "/attempt");
  expect(calls()[4][0].data).toMatchObject({ choice: 0 });
  await user.click(button("完成复习"));
  expect(screen.getByRole("list", { name: "收藏题目" })).toBeVisible();
});

it("keeps ordinary author paths and parameters along with the paragraph anchor", () => {
  const url = "https://authors.example/authors/read?author=Sam#p3";
  render(<SourceLink url={url} />);
  expect(screen.getByRole("link", { name: "阅读原文" })).toHaveAttribute("href", url);
});

it.each([null, "data:text/plain,hello", "https://user:pass@site.example/", "https://site.example/?access_token=bad",
  "https://example.test/article;jsessionid=demo", "https://example.test/article?PHPSESSID=demo",
  "https://example.test/#ASP.NET_SessionId=demo", "https://example.test/?session_id=demo",
  "https://example.test/?SESSIONTOKEN=demo", "https://example.test/?sessionKey=demo",
  "https://example.test/?app_session_id=demo", "https://example.test/?siteSessionKey=demo",
  "https://example.test/?MySiteSESSID=demo",
  "https://example.test/?sessid=demo", "https://example.test/article/asp.net_sessionid/demo",
  "https://example.test/jsessionid/demo", "https://example.test/sessid:demo", "https://example.test/phpSessId/demo",
  "https://example.test/?sid=demo", "https://example.test/article%3Bjsessionid%3Ddemo",
  "https://site.example/?expires=1600000000", "https://site.example/?next=https%3A%2F%2Fother.example%2F%3Ftoken%3Dbad",
  "https://site.example/#section?api_key=bad", "https://site.example/?%74oken=bad", "javascript:alert(1)", "/secret"])("keeps an absent or unsafe source unlinked (%s)", url => {
  render(<SourceLink url={url} />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("仅存原段")).toBeVisible();
});
