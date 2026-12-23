import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSession } from "./ListeningTasks";
import type { Material } from "./types";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/aiListening/api", () => ({ listeningFetch: request, requestUid: () => "retry-a" }));

const draft: Material = {
  id: "a",
  status: "draft",
  title: "Campus library",
  source: "AI原创模拟",
  requestedParts: [1, 2, 3, 4],
  reviewedParts: 0,
  completedParts: 0,
  sections: [],
  owner: true,
  canPrepare: true,
  canResume: true,
};
const ready = { ...draft, status: "ready", reviewedParts: 4, completedParts: 4 };
const url = "/ielts-listening/materials/a/prepare";
const count = () => request.mock.calls.filter(([p]) => p === url).length;
let close: () => void;
let session: ReturnType<typeof createSession>;

beforeEach(() => {
  sessionStorage.clear();
  request.mockReset();
  session = createSession(1);
  close = session.connect();
});
afterEach(() => {
  close();
  vi.useRealTimers();
});

it("keeps one job across route changes and ignores an older list result", async () => {
  let finish!: (value: Material) => void;
  let finishList!: (value: Material[]) => void;
  request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishList = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce(ready)
    .mockResolvedValue([ready]);
  const stale = session.load();
  const leaveRoute = session.subscribe(() => {});
  const work = session.resume(draft, "simulation");
  await session.resume(draft);
  leaveRoute();
  expect(count()).toBe(1);
  finishList([]);
  await stale;
  expect(session.getSnapshot().tasks[0].phase).toBe("running");
  finish({ ...draft, reviewedParts: 1 });
  await work;
  expect(count()).toBe(2);
  expect(session.getSnapshot().tasks[0]).toMatchObject({ phase: "ready", mode: "simulation" });
  expect(JSON.stringify(sessionStorage)).not.toContain("Campus library");
  session.dismiss("a");
  await session.load();
  expect(session.getSnapshot()).toMatchObject({ tasks: [], materials: [ready] });
});

it("stops after the submitted request and retains the current checkpoint", async () => {
  const next = { ...draft, reviewedParts: 2 };
  let finish!: (value: Material) => void;
  request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue([next]);
  const work = session.resume(draft);
  session.pause(draft.id);
  expect(session.getSnapshot().tasks[0].canPause).toBe(false);
  finish(next);
  await work;
  expect(count()).toBe(1);
  expect(session.getSnapshot().tasks[0]).toMatchObject({ phase: "paused", material: next });
});

it("cancels a quota timer on pause and leaves a failed retry under user control", async () => {
  vi.useFakeTimers();
  const failed = { ...draft, status: "failed", error: "材料校验失败" };
  request.mockResolvedValueOnce([draft]).mockResolvedValueOnce(failed).mockResolvedValue([failed]);
  const work = session.resume({ ...draft, textRetryAfterMs: 30000 });
  expect(session.getSnapshot().tasks[0].phase).toBe("waiting");
  session.pause("a");
  await work;
  await vi.advanceTimersByTimeAsync(36000);
  expect(count()).toBe(0);
  await session.resume(failed);
  await vi.advanceTimersByTimeAsync(90000);
  expect(count()).toBe(1);
  expect(request).toHaveBeenCalledWith(url, { retryUid: "retry-a" }, expect.any(AbortSignal));
  expect(session.getSnapshot().tasks[0]).toMatchObject({ phase: "failed", label: "材料校验失败" });
});

it("polls an in-flight server task read-only, even after remount, then stops", async () => {
  vi.useFakeTimers();
  const preparing = { ...draft, status: "preparing", canResume: false };
  request
    .mockResolvedValueOnce([preparing])
    .mockResolvedValueOnce([preparing])
    .mockResolvedValue([ready]);
  await session.load();
  close();
  session = createSession(1);
  close = session.connect();
  await vi.advanceTimersByTimeAsync(6200);
  expect(session.getSnapshot().tasks[0].phase).toBe("ready");
  expect(request).toHaveBeenCalledTimes(3);
  expect(count()).toBe(0);
});

it("does not expose account tasks to another user, or continue after logout", async () => {
  vi.useFakeTimers();
  const work = session.resume({ ...draft, textRetryAfterMs: 3200 });
  close();
  session = createSession(2);
  close = session.connect();
  await work;
  await vi.advanceTimersByTimeAsync(6500);
  expect(request).not.toHaveBeenCalled();
  expect(session.getSnapshot().tasks).toEqual([]);
  request.mockResolvedValue([{ ...draft, owner: false, canPrepare: false }]);
  await session.load();
  expect(session.getSnapshot().tasks).toEqual([]);
  await session.resume({ ...draft, owner: false });
  await session.resume({ ...draft, generationExhausted: true });
  expect(count()).toBe(0);
});
