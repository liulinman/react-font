import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Attempt } from "./types";
import { useAttemptDraft } from "./useAttemptDraft";

const record = (overrides: Partial<Attempt> = {}): Attempt => ({
  id: "a",
  revision: 4,
  material: {
    id: "material",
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
            questions: [
              { id: 1, prompt: "Day" },
              { id: 2, prompt: "Time" },
            ],
          },
        ],
      },
    ],
  },
  mode: "training",
  status: "playing",
  answers: {},
  flags: [],
  played: 0,
  interrupted: false,
  assists: { replays: 0, slow: false },
  result: null,
  ...overrides,
});
const submitted = () =>
  record({
    status: "submitted",
    revision: 6,
    result: { score: 1, total: 2, items: [], sections: [] },
  });
const local = (id = "a") => JSON.parse(sessionStorage.getItem(`freewing:ielts:${id}`) || "null");
const advance = async (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const reconnect = async () =>
  act(async () => {
    window.dispatchEvent(new Event("online"));
  });

function mount(initialProps: Attempt | null = record()) {
  const update = vi
    .fn<(event: string, extra?: Record<string, unknown>) => Promise<Attempt>>()
    .mockImplementation(async (event, extra) =>
      event === "submit" ? submitted() : record({ revision: 5, ...extra }),
    );
  const onFreeze = vi.fn(),
    onSubmitted = vi.fn();
  const view = renderHook(
    (attempt: Attempt | null) => useAttemptDraft({ attempt, update, onFreeze, onSubmitted }),
    { initialProps },
  );
  return { ...view, update, onFreeze, onSubmitted };
}

describe("useAttemptDraft", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("debounces both inputs and flags, with no writes for playback updates or clean loads", async () => {
    const { result, update, rerender } = mount();
    await advance(700);
    expect(update).not.toHaveBeenCalled();
    act(() => result.current.change(1, " Monday "));
    await advance(600);
    act(() => result.current.toggleFlag(2));
    await advance(600);
    rerender(record({ revision: 5, played: 1 }));
    expect(update).not.toHaveBeenCalled();
    expect(local()).toMatchObject({ answers: { 1: " Monday " }, flags: [2], frozen: false });
    await advance(50);
    expect(update).toHaveBeenCalledExactlyOnceWith("save", { answers: { 1: " Monday " }, flags: [2] });
    expect(result.current.saved).toBe(true);
    expect(local()).toBeNull();
  });

  it("keeps newer input dirty while a previous save is acknowledged", async () => {
    const { result, update } = mount();
    let finish!: (a: Attempt) => void;
    update.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => result.current.change(1, "M"));
    await advance(650);
    expect(result.current.saveStatus).toBe("保存中…");
    act(() => result.current.change(1, "Monday"));
    await act(async () => finish(record({ revision: 5, answers: { 1: "M" } })));
    expect(result.current.saved).toBe(false);
    expect(local().answers).toEqual({ 1: "Monday" });
    await advance(650);
    expect(update).toHaveBeenLastCalledWith("save", { answers: { 1: "Monday" }, flags: [] });
    expect(local()).toBeNull();
  });

  it("coalesces edits behind a slow save and keeps its snapshot available on reload", async () => {
    const { result, update } = mount();
    let finish!: (a: Attempt) => void;
    update.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => result.current.change(1, "M"));
    await advance(650);
    act(() => result.current.change(1, "Mo"));
    await advance(1000);
    act(() => result.current.change(1, "Monday"));
    await advance(1000);
    expect(update).toHaveBeenCalledTimes(1);
    expect(local().sent.answers).toEqual({ 1: "M" });
    await act(async () => finish(record({ revision: 5, answers: { 1: "M" } })));
    await advance(1);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith("save", { answers: { 1: "Monday" }, flags: [] });
  });

  it("restores unsaved edits across an interrupt and a lost save response", async () => {
    const first = mount();
    first.update.mockRejectedValueOnce(new Error("网络中断"));
    act(() => first.result.current.change(1, "Monday"));
    await advance(650);
    expect(first.result.current.canRetrySave).toBe(true);
    act(() => first.result.current.change(2, "10 am"));
    first.unmount();
    const next = mount(record({ revision: 7, answers: { 1: "Monday" }, interrupted: true }));
    expect(next.result.current.answers).toEqual({ 1: "Monday", 2: "10 am" });
    await advance(650);
    expect(next.update).toHaveBeenCalledExactlyOnceWith("save", {
      answers: { 1: "Monday", 2: "10 am" },
      flags: [],
    });
  });

  it("never replays another tab's stale draft over newer server answers or flags", async () => {
    const first = mount();
    act(() => first.result.current.change(1, "Monday"));
    first.unmount();
    const next = mount(record({ revision: 6, answers: { 2: "9 am" }, flags: [2] }));
    expect(next.result.current.answers).toEqual({ 2: "9 am" });
    expect(next.result.current.flags).toEqual([2]);
    expect(next.result.current.draftError).toMatch(/其他页面/);
    expect(local()).toBeNull();
    await advance(1000);
    await reconnect();
    expect(next.update).not.toHaveBeenCalled();
  });

  it("blocks retries on a stale revision until the record is reloaded", async () => {
    const { result, update } = mount();
    update.mockRejectedValueOnce(Object.assign(new Error("记录已更新，请刷新后继续"), { status: 409 }));
    act(() => result.current.toggleFlag(1));
    await advance(650);
    expect(result.current.versionConflict).toBe(true);
    expect(result.current.canRetrySave).toBe(false);
    await reconnect();
    await act(async () => result.current.submit());
    expect(update).toHaveBeenCalledTimes(1);
    expect(local().flags).toEqual([1]);
  });

  it("does not discard later typing if a lost save response causes the next revision conflict", async () => {
    const first = mount();
    first.update
      .mockRejectedValueOnce(new Error("网络中断"))
      .mockRejectedValueOnce(new Error("记录已更新，请刷新后继续"));
    act(() => first.result.current.change(1, "Mon"));
    await advance(650);
    act(() => first.result.current.change(1, "Monday"));
    await advance(650);
    expect(first.result.current.versionConflict).toBe(true);
    first.unmount();
    const restored = mount(record({ revision: 5, answers: { 1: "Mon" } }));
    expect(restored.result.current.answers).toEqual({ 1: "Monday" });
    await advance(650);
    expect(restored.update).toHaveBeenCalledExactlyOnceWith("save", {
      answers: { 1: "Monday" },
      flags: [],
    });
  });

  it("retries a failed save on reconnect or by hand, clearing only acknowledged drafts", async () => {
    const { result, update } = mount();
    update.mockRejectedValueOnce(new Error("保存失败")).mockRejectedValueOnce(new Error("网络中断"));
    act(() => result.current.toggleFlag(2));
    await advance(650);
    expect(result.current.draftError).toBe("保存失败");
    await reconnect();
    expect(result.current.draftError).toBe("网络中断");
    expect(local().flags).toEqual([2]);
    await act(async () => result.current.retrySave());
    expect(result.current.draftError).toBe("");
    expect(local()).toBeNull();
  });

  it("freezes synchronously, ignores double clicks and keeps the frozen snapshot on a late save", async () => {
    const { result, update, onFreeze, onSubmitted } = mount();
    let finish!: (a: Attempt) => void;
    update.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    act(() => result.current.change(1, "M"));
    await advance(650);
    update.mockRejectedValueOnce(new Error("网络中断"));
    await act(async () => {
      result.current.change(1, "Monday");
      result.current.toggleFlag(1);
      const submit = result.current.submit();
      void result.current.submit();
      result.current.change(1, "Tuesday");
      result.current.toggleFlag(2);
      await submit;
    });
    expect(update).toHaveBeenCalledTimes(2);
    expect(onFreeze).toHaveBeenCalledOnce();
    expect(result.current.submissionFrozen).toBe(true);
    expect(result.current.draftError).toBe("网络中断");
    await act(async () => finish(record({ revision: 5, answers: { 1: "M" } })));
    expect(local()).toMatchObject({ answers: { 1: "Monday" }, flags: [1], frozen: true });
    await reconnect();
    expect(update).toHaveBeenLastCalledWith("submit", { answers: { 1: "Monday" }, flags: [1] });
    expect(onSubmitted).toHaveBeenCalledOnce();
    expect(local()).toBeNull();
    await advance(1000);
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("keeps a failed manual submit read-only after refresh and retries on reconnect", async () => {
    const first = mount();
    first.update.mockRejectedValueOnce(new Error("网络中断"));
    act(() => first.result.current.change(1, "Monday"));
    await act(async () => first.result.current.submit());
    first.unmount();
    const restored = mount(record({ revision: 5, interrupted: true }));
    expect(restored.result.current.submissionFrozen).toBe(true);
    act(() => restored.result.current.change(1, "Tuesday"));
    await advance(1000);
    expect(restored.update).not.toHaveBeenCalled();
    await reconnect();
    expect(restored.update).toHaveBeenCalledExactlyOnceWith("submit", {
      answers: { 1: "Monday" },
      flags: [],
    });
    expect(local()).toBeNull();
  });

  it("retries once when connectivity returns before the failed request settles", async () => {
    const { result, update } = mount();
    let fail!: () => void;
    update.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = () => reject(new Error("网络中断"));
        }),
    );
    act(() => {
      result.current.change(1, "Monday");
      void result.current.submit();
    });
    await reconnect();
    expect(update).toHaveBeenCalledOnce();
    await act(async () => fail());
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith("submit", { answers: { 1: "Monday" }, flags: [] });
    expect(local()).toBeNull();
  });

  it("uses the exact deadline even between ticks and retries an expired frozen draft on reload", async () => {
    const exam = record({ mode: "simulation", status: "checking", deadline: Date.now() + 1100 });
    const first = mount(exam);
    first.update.mockRejectedValueOnce(new Error("网络中断"));
    await advance(1099);
    expect(first.result.current.remaining).toBe(1);
    act(() => first.result.current.change(1, "Monday"));
    await advance(1);
    expect(first.result.current.remaining).toBe(0);
    expect(first.result.current.submissionFrozen).toBe(true);
    act(() => first.result.current.change(1, "Tuesday"));
    await advance(4000);
    expect(first.update).toHaveBeenCalledExactlyOnceWith("submit", {
      answers: { 1: "Monday" },
      flags: [],
    });
    first.unmount();
    const next = mount(exam);
    await advance(1);
    expect(next.update).toHaveBeenCalledExactlyOnceWith("submit", {
      answers: { 1: "Monday" },
      flags: [],
    });
    expect(local()).toBeNull();
  });

  it("ignores late replies and stale callbacks after navigating to another record", async () => {
    const { result, update, rerender, onSubmitted } = mount();
    let finish!: (a: Attempt) => void;
    update.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const old = result.current;
    act(() => {
      old.change(1, "Monday");
      void old.submit();
    });
    rerender(null);
    expect(result.current.answers).toEqual({});
    rerender(record({ id: "b", answers: { 1: "Wednesday" } }));
    act(() => {
      old.change(1, "Tuesday");
      result.current.toggleFlag(1);
    });
    await act(async () => finish(submitted()));
    expect(result.current.answers).toEqual({ 1: "Wednesday" });
    expect(result.current.submissionFrozen).toBe(false);
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(local("b").flags).toEqual([1]);
    expect(local("a").frozen).toBe(true);
  });

  it("prevents edits before start and after submission, including malformed storage", async () => {
    sessionStorage.setItem("freewing:ielts:a", "{");
    const { result, rerender, update } = mount(record({ status: "ready" }));
    act(() => result.current.change(1, "Monday"));
    await act(async () => result.current.submit());
    expect(result.current.answers).toEqual({});
    rerender(record());
    act(() => result.current.toggleFlag(1));
    rerender(submitted());
    act(() => result.current.toggleFlag(2));
    await advance(700);
    expect(update).not.toHaveBeenCalled();
    expect(local()).toBeNull();
  });

  it("ignores an invalid frozen snapshot instead of submitting unknown question IDs", async () => {
    sessionStorage.setItem(
      "freewing:ielts:a",
      JSON.stringify({
        frozen: true,
        revision: 4,
        base: { answers: {}, flags: [] },
        answers: { 77: "invalid" },
        flags: [77],
      }),
    );
    const { result, update } = mount();
    await reconnect();
    expect(result.current.answers).toEqual({});
    expect(result.current.submissionFrozen).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(local()).toBeNull();
  });

  it("still saves through the API and warns if browser storage is disabled", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("disabled");
    });
    const { result, update } = mount();
    act(() => result.current.change(1, "Monday"));
    expect(result.current.draftError).toMatch(/本地草稿/);
    await advance(650);
    expect(update).toHaveBeenCalledExactlyOnceWith("save", { answers: { 1: "Monday" }, flags: [] });
    expect(result.current.saved).toBe(true);
    expect(result.current.draftError).toBe("");
  });
});
