import { createContext, useContext, useSyncExternalStore } from "react";
import { fullPaperProgress } from "@font/ui";
import { listeningFetch, requestUid } from "@/aiListening/api";
import type { Attempt, Material } from "./types";

type Mode = Attempt["mode"];
export type ListeningTask = {
  material: Material;
  phase: "running" | "waiting" | "paused" | "failed" | "ready";
  label: string;
  until?: number;
  mode?: Mode;
  canPause?: boolean;
};
const path = "/ielts-listening/materials";

function stage(m: Material) {
  const paper = fullPaperProgress(m);
  if (paper) return paper.active;
  const part = m.requestedParts[m.completedParts];
  if (m.audioProgress) {
    const { completed, total } = m.audioProgress;
    return `Part ${part} 配音已完成 ${completed}/${total} 段`;
  }
  return (m.reviewedParts ?? 0) > m.completedParts
    ? `正在配音 Part ${part}`
    : `出题与审核 Part ${part}`;
}

function checkpoint(m: Material, mode?: Mode): ListeningTask {
  const task = { material: m, mode };
  if (m.status === "ready") return { ...task, phase: "ready", label: "可开始作答" };
  if (m.generationExhausted || m.status === "failed")
    return {
      ...task,
      phase: "failed",
      label: m.generationExhausted ? "已达生成次数上限" : m.error || "准备失败",
    };
  if (m.status === "preparing" && !m.canResume)
    return { ...task, phase: "running", label: stage(m), canPause: false };
  return { ...task, phase: "paused", label: stage(m) };
}

const priority = { running: 0, waiting: 1, failed: 2, paused: 3, ready: 4 };
type Job = { paused: boolean; wake?: () => void };
type Snapshot = { materials: Material[]; tasks: ListeningTask[] };

// A session outlives individual desktop routes. Only the caller starts a
// billable request. Mounting, refreshing and restoring use read-only requests.
export function createSession(userId: number | undefined) {
  const key = userId == null ? null : `ielts-tasks:${userId}`;
  const tracked = new Map<string, Mode>();
  if (key) {
    try {
      for (const [id, mode] of JSON.parse(sessionStorage.getItem(key) || "[]"))
        if (typeof id === "string" && (mode === "training" || mode === "simulation"))
          tracked.set(id, mode);
    } catch {
      /* Storage may be blocked. */
    }
  }
  function remember() {
    if (!key) return;
    try {
      if (tracked.size) sessionStorage.setItem(key, JSON.stringify([...tracked]));
      else sessionStorage.removeItem(key);
    } catch {
      /* The current tab still has the live list. */
    }
  }

  let snapshot: Snapshot = { materials: [], tasks: [] };
  const listeners = new Set<() => void>();
  const running = new Map<string, Job>();
  let lifetime = new AbortController();
  let revision = 0;
  let poll: number | undefined;

  function publish(materials: Material[], tasks: ListeningTask[]) {
    revision++;
    snapshot = { materials, tasks: tasks.sort((a, b) => priority[a.phase] - priority[b.phase]) };
    for (const notify of listeners) notify();
    window.clearTimeout(poll);
    // A request from before a refresh or from a different tab is still in flight.
    if (materials.some((m) => m.status === "preparing" && !m.canResume && !running.has(m.id)))
      poll = window.setTimeout(refresh, 3000);
  }

  async function load() {
    const stamp = ++revision;
    const { signal } = lifetime;
    const list = await listeningFetch<Material[]>(path, undefined, signal);
    if (signal.aborted || stamp !== revision) return;
    const tasks: ListeningTask[] = [];
    // Drop the marker once its material is no longer in the library.
    for (const id of tracked.keys()) {
      if (!running.has(id) && !list.some((m) => m.id === id)) tracked.delete(id);
    }
    for (const m of list) {
      if (running.has(m.id) || m.owner === false || m.canPrepare === false) continue;
      if (tracked.has(m.id) || (m.canPrepare && m.status !== "ready")) {
        const task = checkpoint(m, tracked.get(m.id));
        tasks.push(task);
        if (task.phase === "running") tracked.set(m.id, task.mode ?? "training");
      }
    }
    const active = snapshot.tasks.filter((t) => running.has(t.material.id));
    publish(
      [...active.map((t) => t.material), ...list.filter((m) => !running.has(m.id))],
      [...active, ...tasks],
    );
    remember();
  }

  function refresh() {
    void load().catch(() => {
      if (!lifetime.signal.aborted && snapshot.materials.some((m) => m.status === "preparing")) {
        window.clearTimeout(poll);
        poll = window.setTimeout(refresh, 5000);
      }
    });
  }

  function update(task: ListeningTask) {
    const { material } = task;
    publish(
      [material, ...snapshot.materials.filter((m) => m.id !== material.id)],
      [task, ...snapshot.tasks.filter((t) => t.material.id !== material.id)],
    );
  }

  async function resume(m: Material, mode = tracked.get(m.id) ?? "training") {
    const { signal } = lifetime;
    const id = m.id;
    if (
      signal.aborted ||
      running.has(id) ||
      m.generationExhausted ||
      m.canPrepare === false ||
      m.owner === false ||
      (m.status === "preparing" && !m.canResume)
    )
      return;
    const job: Job = { paused: false };
    running.set(id, job);
    tracked.set(id, mode);
    remember();
    let current = { ...m, canPrepare: true, owner: true };
    const retryUid = m.status === "failed" ? requestUid() : undefined;
    try {
      while (current.status !== "ready" && !current.generationExhausted) {
        const textDelay = current.status === "draft" ? (current.textRetryAfterMs ?? 0) : 0;
        const delay = textDelay || current.audioProgress?.retryAfterMs || 0;
        const label = stage(current);
        if (delay > 0) {
          update({
            material: current,
            mode,
            phase: "waiting",
            until: Date.now() + delay,
            label: textDelay ? "出题已达每分钟请求上限" : label,
          });
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, delay);
            job.wake = () => {
              window.clearTimeout(timer);
              resolve();
            };
          });
          job.wake = undefined;
          if (signal.aborted) return;
          if (job.paused) break;
        }
        update({ material: current, mode, phase: "running", label });
        const next = await listeningFetch<Material>(
          path + "/" + encodeURIComponent(id) + "/prepare",
          { retryUid },
          signal,
        );
        if (signal.aborted) return;
        current = { ...next, canPrepare: true, owner: true, completed: m.completed };
        if (job.paused || current.status === "failed") break;
      }
      update(checkpoint(current, mode));
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : "准备失败，请稍后重试";
      update({
        material: { ...current, status: "failed", error: message },
        mode,
        phase: "failed",
        label: message,
      });
    } finally {
      running.delete(id);
      if (!signal.aborted) refresh();
    }
  }

  function pause(id: string) {
    const job = running.get(id);
    const task = snapshot.tasks.find((t) => t.material.id === id);
    if (!job || !task) return;
    job.paused = true;
    if (job.wake) job.wake();
    else update({ ...task, label: "当前请求结束后暂停", canPause: false });
  }
  function dismiss(id: string) {
    if (running.has(id)) return;
    tracked.delete(id);
    remember();
    publish(
      snapshot.materials,
      snapshot.tasks.filter((t) => t.material.id !== id),
    );
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    connect() {
      lifetime = new AbortController();
      if (tracked.size) refresh();
      return () => {
        lifetime.abort();
        window.clearTimeout(poll);
        for (const job of running.values()) job.wake?.();
        running.clear();
      };
    },
    load,
    resume,
    pause,
    dismiss,
  };
}

export const Session = createContext<ReturnType<typeof createSession> | null>(null);
const empty: Snapshot = { materials: [], tasks: [] };
const emptySnapshot = () => empty;
const noSubscription = () => () => {};
export function useListeningTasks() {
  const session = useContext(Session);
  const read = session?.getSnapshot ?? emptySnapshot;
  const data = useSyncExternalStore(session?.subscribe ?? noSubscription, read, read);
  return session ? { ...data, ...session } : null;
}
