import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import IeltsWritingPage from "./IeltsWritingPage";
import { wordCount, quoteRanges, validateQuestion } from "./model";
import { remainingSeconds } from "./useDraft";

import type { Attempt, Criterion } from "./types";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 15 } }) }));
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const imageQuestion = {
  source: "own",
  title: "Population",
  prompt: "Summarise the main features.",
  img: "data:image/png;base64,xyz",
} as const;
function record(): Attempt {
  return {
    id: "a",
    mode: 3,
    task: 1,
    title: "Practice",
    qs: {
      1: { ...imageQuestion, img: undefined, table: "A 20%\nB 45%" },
      2: { source: "own", title: "Discussion", prompt: "Discuss both views." },
    },
    answers: { 1: "", 2: "" },
    ai: false,
    rewrite: false,
    version: 1,
    started: 100,
    end: 3600100,
    submitted: null,
    status: "writing",
    timeout: false,
    serverNow: 100,
  };
}
function reply(data: unknown) {
  return Response.json({ code: 200, data });
}
function mount(server: (url: string, init: RequestInit) => Promise<Response>, path = "/?attempt=a") {
  const fetcher = vi.fn(server);
  vi.stubGlobal("fetch", fetcher);
  const router = createMemoryRouter([{ path: "/", element: <IeltsWritingPage /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return fetcher;
}
const area = () => screen.getByLabelText<HTMLTextAreaElement>(/作文正文/);
const write = (value: string) => fireEvent.change(area(), { target: { value } });
const click = (text: string) => fireEvent.click(screen.getByText(text));

it("counts individual English words and uses the server deadline across background pauses", () => {
  expect(wordCount("Don't  run-down, ’ – ….. O’Reilly 1998.")).toBe(4);
  expect(wordCount("...  —  中文")).toBe(0);
  expect(remainingSeconds(3600100, 100, 1200050)).toBe(2400);
  expect(remainingSeconds(3600100, 100, 9999999)).toBe(0);
  expect(remainingSeconds(null, 100, 9999999)).toBe(Infinity);
});
it("requires usable Task 1 materials but permits an image for practice without review", () => {
  expect(validateQuestion(1, { ...imageQuestion, img: undefined, table: "  " })).toBeTruthy();
  expect(validateQuestion(1, imageQuestion)).toBe("");
  expect(validateQuestion(2, { ...imageQuestion, prompt: "   " })).toBeTruthy();
  expect(validateQuestion(2, { ...imageQuestion, prompt: "a".repeat(2001) })).toBeTruthy();
});
it("does not duplicate text when two criteria point to overlapping or missing evidence", () => {
  const feedback: Criterion[] = ["A B", "B C", "D", "", "not present"].map((quote) => ({
    quote,
    why: "",
    rewrite: "",
  }));
  expect(quoteRanges("A B C D", feedback, 1).map((x) => x.quote)).toEqual(["B C", "D"]);
  expect(quoteRanges("A B C D", feedback, 0).map((x) => x.quote)).toEqual(["A B", "D"]);
});
it("does not generate a question until requested, retains it on failure, and keeps personal input local", async () => {
  const r = record();
  let count = 0;
  const api = mount(async (url) => {
    if (url.endsWith("/generate"))
      return ++count === 1
        ? reply({ ...r.qs[1], source: "generated" })
        : Response.json({ message: "出题失败" }, { status: 503 });
    return reply({ active: null, rows: [] });
  }, "/");
  await screen.findByText("生成题目");
  expect(api).toHaveBeenCalledTimes(1);
  click("生成题目");
  await screen.findByText("换一题");
  click("换一题");
  await screen.findByText(/已保留原题/);
  expect(screen.getByText("Summarise the main features.")).toBeTruthy();
  click("自带题目");
  fireEvent.change(screen.getByPlaceholderText("The graph below shows…"), {
    target: { value: "A graph" },
  });
  click("开始写作");
  await screen.findByText(/请补充题图/);
  expect(api).toHaveBeenCalledTimes(3);
});
it("keeps both tasks separate and submits once without consent unless explicitly requested", async () => {
  const r = record();
  const api = mount(async (url, init) => {
    if (url.endsWith("/submit"))
      return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved", submitted: 200 });
    return reply(r);
  });
  await screen.findByLabelText(/Task 1 作文正文/);
  write("a ".repeat(149));
  expect(screen.getByText(/还差 1 词/)).toBeTruthy();
  fireEvent.click(screen.getAllByText("Task 2")[0]);
  expect(area().value).toBe("");
  write("b ".repeat(250));
  expect(screen.getByText(/已达要求/)).toBeTruthy();
  click("交卷");
  click("继续写作");
  expect(area().value).toBe("b ".repeat(250));
  click("交卷");
  click("确认交卷");
  await screen.findByText("原稿已保存");
  const submits = api.mock.calls.filter(([url]) => url.endsWith("/submit"));
  expect(submits).toHaveLength(1);
  const init = submits[0][1];
  expect(init.headers).toMatchObject({ "X-Requested-With": "writing/15" });
  expect(init.cache).toBe("no-store");
  expect(JSON.parse(String(init.body))).toMatchObject({
    ai: false,
    answers: { 1: "a ".repeat(149), 2: "b ".repeat(250) },
  });
  expect(api.mock.calls.some(([url]) => url.endsWith("/review"))).toBe(false);
});
it("serializes a manual submit behind a pending autosave while keeping later keystrokes", async () => {
  const r = record();
  let resolve!: (resp: Response) => void;
  const saving = new Promise<Response>((done) => (resolve = done));
  const api = mount(async (url, init) => {
    if (init.method === "PUT") return saving;
    if (url.endsWith("/submit"))
      return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved" });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("Alpha");
  await waitFor(() => expect(api.mock.calls.some(([, init]) => init.method === "PUT")).toBe(true), {
    timeout: 2500,
  });
  write("Alpha beta");
  click("交卷");
  click("确认交卷");
  expect(api.mock.calls.some(([url]) => url.endsWith("/submit"))).toBe(false);
  resolve(reply({ ...r, version: 2 }));
  await screen.findByText("原稿已保存");
  const init = api.mock.calls.find(([url]) => url.endsWith("/submit"))![1];
  expect(JSON.parse(String(init.body))).toMatchObject({ version: 2, answers: { 1: "Alpha beta" } });
});
it("retains an unsynchronised draft after conflict instead of overwriting a newer version", async () => {
  const api = mount(async (_url, init) =>
    init.method === "GET" ? reply(record()) : new Response(null, { status: 409 }),
  );
  await screen.findByLabelText(/作文正文/);
  write("offline");
  click("交卷");
  click("确认交卷");
  await screen.findByText("另一页面已有更新");
  expect(area().readOnly).toBeTruthy();
  expect(area().value).toBe("offline");
  expect(api).toHaveBeenCalledTimes(2);
});
it("lets the user recover the local text independently when timeout settled the server copy", async () => {
  const r = record();
  mount(async (url) =>
    url.endsWith("/submit") ? reply({ ...r, status: "saved", timeout: true }) : reply(r),
  );
  await screen.findByLabelText(/作文正文/);
  write("Unsynced copy");
  click("交卷");
  click("确认交卷");
  await screen.findByText("另存非限时修订稿");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Task 1 本页内容").value).toBe("Unsynced copy");
});
it("shows trial feedback without a score and never invents a missing quotation", async () => {
  const r = record();
  const feedback = ["Here", "Here we", "go", ""].map((quote) => ({
    quote,
    why: "Reason",
    rewrite: "Suggestion",
  }));
  mount(async () =>
    reply({
      ...r,
      status: "ready",
      answers: { 1: "Here we go", 2: "" },
      evaluation: { tasks: { 1: { priority: "Next", feedback } } },
    }),
  );
  await screen.findByText(/试用反馈，分数校准中/);
  expect(document.querySelector(".original")?.textContent).toBe("Here we go");
  click("连贯与衔接");
  expect(document.querySelector(".quote[aria-pressed=true]")?.textContent).toBe("Here we");
  click("语法多样性与准确性");
  expect(screen.getByText(/对照题目要求/)).toBeTruthy();
  expect(document.querySelector(".band")).toBeNull();
});

it("only calls the post-submission review endpoint after confirmation", async () => {
  const r = record();
  const saved = { ...r, status: "saved", answers: { 1: "A short text", 2: "" } };
  const api = mount(async (url) =>
    reply(url.endsWith("/review") ? { ...saved, status: "pending" } : saved),
  );
  await screen.findByText("申请整套估分");
  click("申请整套估分");
  click("取消");
  expect(api).toHaveBeenCalledTimes(1);
  click("申请整套估分");
  click("确认申请");
  await screen.findByText("已交卷，待评分");
  const reviews = api.mock.calls.filter(([url]) => url.endsWith("/review"));
  expect(reviews).toHaveLength(1);
  expect(reviews[0][1].body).toBe("{}");
});

it("locks on an interrupted submit and retries only the same draft", async () => {
  const r = record();
  let attempts = 0;
  const api = mount(async (url, init) => {
    if (!url.endsWith("/submit")) return reply(r);
    if (!attempts++) throw new TypeError("offline");
    return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved" });
  });
  await screen.findByLabelText(/作文正文/);
  write("Ready");
  click("交卷");
  click("确认交卷");
  await screen.findByText("交卷待确认");
  expect(area().readOnly).toBe(true);
  fireEvent(window, new Event("online"));
  await screen.findByText("原稿已保存");
  const bodies = api.mock.calls.filter(([url]) => url.endsWith("/submit")).map(([, init]) => init.body);
  expect(bodies).toHaveLength(2);
  expect(bodies[0]).toBe(bodies[1]);
});

it("locks automatically when the server deadline passes while a confirmation dialog is open", async () => {
  const r = { ...record(), end: 450 };
  const api = mount(async (url) =>
    reply(url.endsWith("/submit") ? { ...r, status: "saved", timeout: true } : r),
  );
  await screen.findByLabelText(/作文正文/);
  click("交卷");
  await screen.findByText(/时间到，已自动交卷/, {}, { timeout: 2500 });
  expect(screen.queryByText("继续写作")).toBeNull();
  const requests = api.mock.calls.filter(([url]) => url.endsWith("/submit"));
  expect(requests).toHaveLength(1);
  expect(JSON.parse(String(requests[0][1].body)).ai).toBe(false);
});

it("creates a new untimed revision of the selected task without resending the graded text", async () => {
  const r = { ...record(), status: "saved", answers: { 1: "Old sentence", 2: "" } };
  const revision = {
    ...r,
    id: "b",
    parentId: "a",
    rewrite: true,
    end: null,
    status: "writing",
    previous: r.answers,
  };
  const api = mount(async (url, init) =>
    reply(init.method === "POST" || url.endsWith("/b") ? revision : r),
  );
  await screen.findByText("修改重写");
  click("修改重写");
  await screen.findByText("保存修订");
  const request = api.mock.calls.find(([, init]) => init.method === "POST")!;
  expect(JSON.parse(String(request[1].body))).toEqual({ parentId: "a", task: 1, ai: false });
  expect(area().value).toBe("Old sentence");
  expect(document.querySelector(".clock")).toBeNull();
  click("对照原稿");
  expect(document.querySelector(".source-pane .question")?.textContent).toBe("Old sentence");
});

it("conceals a restored tab, preserves unsynced text while offline and discards it on account change", async () => {
  const r = record();
  let online = false,
    id = 15;
  mount(async (url) => {
    if (url.endsWith("/getCurrentUser")) {
      if (!online) throw new TypeError("offline");
      return reply({ id });
    }
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("Private text");
  fireEvent(window, new Event("pagehide"));
  expect(screen.queryByRole("textbox", { name: /作文正文/ })).toBeNull();
  fireEvent(window, new Event("pageshow"));
  await screen.findByText("重新验证");
  online = true;
  click("重新验证");
  await screen.findByRole("textbox", { name: /作文正文/ });
  expect(area().value).toBe("Private text");
  id = 4;
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  await screen.findByText(/登录状态已变化/);
  expect(screen.queryByDisplayValue("Private text")).toBeNull();
});

it("honours a consent withdrawal before submission", async () => {
  const r = { ...record(), ai: true };
  const api = mount(async (url, init) => {
    if (url.endsWith("/submit"))
      return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved" });
    if (init.method === "PUT") return reply({ ...r, ...JSON.parse(String(init.body)), version: 2 });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("A response");
  click("交卷");
  fireEvent.click(screen.getByRole("checkbox"));
  await screen.findByText(/服务器已确认关闭/);
  click("确认交卷");
  await screen.findByText("原稿已保存");
  const request = api.mock.calls.find(([url]) => url.endsWith("/submit"))!;
  expect(JSON.parse(String(request[1].body))).toMatchObject({ ai: false, version: 2 });
});

it("asks before deleting a submitted paper and sends the displayed version", async () => {
  const r = { ...record(), status: "saved", version: 7 };
  const api = mount(async (url, init) => {
    if (init.method === "DELETE") return reply({ deleted: true });
    if (url.endsWith("/attempts")) return reply({ active: null, rows: [] });
    return reply(r);
  });
  await screen.findByText("删除记录");
  click("删除记录");
  click("取消");
  expect(api.mock.calls.some(([, init]) => init.method === "DELETE")).toBe(false);
  click("删除记录");
  click("确认删除");
  await screen.findByText("生成题目");
  const calls = api.mock.calls.filter(([, init]) => init.method === "DELETE");
  expect(calls).toHaveLength(1);
  expect(calls[0][0]).toBe("/api/writing/attempts/a?version=7");
});

it("retains pending input across a 401 save, a 4001 verification and same-user recovery", async () => {
  const r = record();
  let loggedIn = false;
  const requests = mount(async (url, init) => {
    if (url.endsWith("/getCurrentUser"))
      return loggedIn ? reply({ id: 15 }) : Response.json({ code: 4001 });
    if (init.method === "PUT")
      return loggedIn
        ? reply({ ...r, ...JSON.parse(String(init.body)), version: 2 })
        : new Response(null, { status: 401 });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("Unsaved private draft");
  click("退出练习");
  await screen.findByText("新标签页登录原账号");
  expect(screen.queryByRole("textbox", { name: /作文正文/ })).toBeNull();
  click("重新验证");
  await screen.findByText("新标签页登录原账号");
  loggedIn = true;
  click("重新验证");
  await screen.findByRole("textbox", { name: /作文正文/ });
  expect(area().value).toBe("Unsaved private draft");
  await screen.findByText("已保存");
  expect(requests.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(2);
});

it("warns when consent cannot be withdrawn before the deadline and blocks manual submission until confirmed", async () => {
  const r = { ...record(), ai: true };
  let online = false;
  const requests = mount(async (url, init) => {
    if (init.method === "PUT") {
      if (!online) throw new TypeError("offline");
      return reply({ ...r, ...JSON.parse(String(init.body)), version: 2 });
    }
    if (url.endsWith("/submit"))
      return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved" });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("Example");
  click("交卷");
  expect(screen.getByText(/服务器已确认开启/)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  await screen.findByText("重试授权变更");
  expect(screen.getByText(/作文仍可能发给 AI/)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "确认交卷" }).disabled).toBe(true);
  click("确认交卷");
  expect(requests.mock.calls.some(([url]) => url.endsWith("/submit"))).toBe(false);
  online = true;
  click("重试授权变更");
  await screen.findByText(/服务器已确认关闭/);
  click("确认交卷");
  await screen.findByText("原稿已保存");
});

it("explains which consent the server applied when the time limit beats a failed withdrawal", async () => {
  const r = { ...record(), ai: true, end: 700, answers: { 1: "Already saved", 2: "" } };
  const requests = mount(async (url, init) => {
    if (init.method === "PUT") throw new TypeError("offline");
    if (url.endsWith("/submit")) return reply({ ...r, status: "pending", timeout: true });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  click("交卷");
  fireEvent.click(screen.getByRole("checkbox"));
  await screen.findByText("重试授权变更");
  click("继续写作");
  expect(screen.getByText(/服务器上次确认开启/)).toBeTruthy();
  await screen.findByText(/撤回授权未及时送达/, {}, { timeout: 2500 });
  expect(requests.mock.calls.filter(([url]) => url.endsWith("/submit"))).toHaveLength(1);
  expect(requests.mock.calls.some(([url]) => url.endsWith("/review"))).toBe(false);
});

it("does not block submitting a draft when the text save failed but consent is unchanged", async () => {
  const r = record();
  const requests = mount(async (url, init) => {
    if (init.method === "PUT") throw new TypeError("offline");
    if (url.endsWith("/submit"))
      return reply({ ...r, ...JSON.parse(String(init.body)), status: "saved" });
    return reply(r);
  });
  await screen.findByLabelText(/作文正文/);
  write("Not saved yet");
  click("退出练习");
  await screen.findByText(/重试保存/);
  click("交卷");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "确认交卷" }).disabled).toBe(false);
  click("确认交卷");
  await screen.findByText("原稿已保存");
  const submitted = requests.mock.calls.find(([url]) => url.endsWith("/submit"));
  expect(JSON.parse(String(submitted?.[1].body))).toMatchObject({
    ai: false,
    answers: { 1: "Not saved yet" },
  });
});
