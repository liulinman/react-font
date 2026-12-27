import { createContext, useContext } from "react";
import { getApiBaseUrl } from "@font/api";
import type { Attempt, Task, Question, Summary } from "./types";

export type Draft = Pick<Attempt, "answers" | "task" | "ai">;
export type Library = { active: Attempt | null; rows: Summary[] };
export type Start = Pick<Attempt, "mode" | "qs" | "ai"> | { parentId: string; task: Task; ai: boolean };
export class WritingError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function message(e: unknown) {
  return e instanceof WritingError ? e.message : "网络连接中断，请稍后重试。";
}
export function createWritingApi(userId: string, unauthorised: () => void) {
  let verifyFirst = false;
  async function request<T>(
    path: string,
    method = "GET",
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    if (verifyFirst && path !== "/user/getCurrentUser") throw new WritingError(401, "请先验证登录账号。");
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = setTimeout(abort, path === "/generate" ? 100000 : 15000);
    signal?.addEventListener("abort", abort);
    try {
      if (signal?.aborted) abort();
      const response = await fetch(
        getApiBaseUrl() + (path === "/user/getCurrentUser" ? path : "/writing" + path),
        {
          method,
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            "X-Requested-With": "writing/" + userId,
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.code !== 200) {
        const status = response.ok || data?.code === 4001 ? data?.code : response.status;
        if (!signal?.aborted && (status === 401 || status === 403 || status === 4001)) {
          verifyFirst = true;
          unauthorised();
        }
        throw new WritingError(
          status,
          typeof data?.message === "string" ? data.message : "请求失败，请稍后重试。",
        );
      }
      return data.data;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
  }
  const detail = (id: string) => "/attempts/" + encodeURIComponent(id);
  return {
    verify: async (signal: AbortSignal) => {
      const user = await request<{ id: number }>("/user/getCurrentUser", "POST", undefined, signal);
      if (user?.id == null) throw new WritingError(401, "请先登录。");
      const same = String(user.id) === userId;
      if (!signal.aborted) verifyFirst = !same;
      return same;
    },
    list: (signal?: AbortSignal) => request<Library>("/attempts", "GET", undefined, signal),
    read: (id: string, signal?: AbortSignal) => request<Attempt>(detail(id), "GET", undefined, signal),
    generate: (task: Task, topic: string, signal?: AbortSignal) =>
      request<Question>("/generate", "POST", { task, topic: topic.trim() || undefined }, signal),
    start: (data: Start) => request<Attempt>("/attempts", "POST", data),
    write: (id: string, version: number, { task, answers, ai }: Draft, submit = false) =>
      request<Attempt>(detail(id) + (submit ? "/submit" : ""), submit ? "POST" : "PUT", {
        version,
        task,
        answers,
        ai,
      }),
    review: (id: string) => request<Attempt>(detail(id) + "/review", "POST", {}),
    remove: ({ id, version }: Summary) =>
      request<{ deleted: true }>(detail(id) + "?version=" + version, "DELETE"),
  };
}
export const ApiContext = createContext<ReturnType<typeof createWritingApi> | null>(null);
export function useApi() {
  return useContext(ApiContext)!;
}

export const PrivacyContext = createContext(false);
