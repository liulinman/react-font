import { getApiBaseUrl } from "@font/api";

export type Draft = { title: string; body: string };
export type Summary = { date: string; title: string; version: number };
export type Entry = Summary & Draft & { exists: boolean };

export class JournalError extends Error {
  constructor(readonly status: number) {
    super("日记请求未完成");
  }
}

// Use the application's API base, cookie and response envelope. The general
// Axios error interceptor logs the request object, which can include private text.
export function journalApi(userId: number) {
  async function request<T>(
    suffix: string,
    method = "GET",
    data?: Draft & { version: number },
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(
        getApiBaseUrl() + "/writing/journal" + suffix,
        {
          method,
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            "X-Requested-With": "journal/" + userId,
            ...(data && { "Content-Type": "application/json" }),
          },
          body: data && JSON.stringify(data),
        },
      );
      if (!response.ok) throw new JournalError(response.status);
      const result = await response.json();
      if (result.code !== 200 || !result.data)
        throw new JournalError(result.code === 4001 ? 401 : result.code);
      return result.data as T;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    list: () => request<{ entries: Summary[] }>(""),
    get: (date: string) => request<Entry>("/" + date),
    save: (entry: Entry, draft: Draft) =>
      request<Entry>("/" + entry.date, "PUT", {
        title: draft.title,
        body: draft.body,
        version: entry.version,
      }),
    remove: (entry: Entry) =>
      request<Entry>("/" + entry.date + "?version=" + entry.version, "DELETE"),
  };
}
