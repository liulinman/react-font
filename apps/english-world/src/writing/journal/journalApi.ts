import { getApiBaseUrl } from "@font/api";

export type JournalAsset = {
  id: string;
  name: string;
  type: string;
  size: number;
};
export type Draft = {
  title: string;
  body: string;
  format?: Record<string, unknown> | null;
  assets?: JournalAsset[];
};
export type Summary = { date: string; title: string; version: number };
export type Entry = Summary & Draft & { exists: boolean };

export class JournalError extends Error {
  constructor(readonly status: number) {
    super("日记请求未完成");
  }
}

// Keep private content out of the application's general Axios error logging.
export function journalApi(userId: number) {
  async function request<T>(
    suffix: string,
    method = "GET",
    data?: (Draft & { version: number }) | FormData,
    signal?: AbortSignal,
    binary = false,
  ) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, signal ? 90000 : 15000);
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
            ...(data &&
              !(data instanceof FormData) && {
                "Content-Type": "application/json",
              }),
          },
          body: data instanceof FormData ? data : data && JSON.stringify(data),
        },
      );
      if (!response.ok) throw new JournalError(response.status);
      if (
        binary &&
        !response.headers.get("Content-Type")?.includes("application/json")
      )
        return (await response.blob()) as T;
      const result = await response.json();
      if (result.code !== 200 || !result.data || binary)
        throw new JournalError(result.code === 4001 ? 401 : result.code);
      return result.data as T;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
  return {
    list: () => request<{ entries: Summary[] }>(""),
    get: (date: string) => request<Entry>("/" + date),
    save: (entry: Entry, draft: Draft) =>
      request<Entry>("/" + entry.date, "PUT", {
        title: draft.title,
        body: draft.body,
        format: draft.format ?? undefined,
        version: entry.version,
      }),
    remove: (entry: Entry) =>
      request<Entry>("/" + entry.date + "?version=" + entry.version, "DELETE"),
    upload: (date: string, file: File, signal: AbortSignal) => {
      const data = new FormData();
      data.append("file", file);
      return request<JournalAsset>(
        "/" + date + "/assets",
        "POST",
        data,
        signal,
      );
    },
    readAsset: (
      date: string,
      id: string,
      signal: AbortSignal,
      preview = false,
    ) =>
      request<Blob>(
        "/" +
          date +
          "/assets/" +
          encodeURIComponent(id) +
          (preview ? "?preview=1" : ""),
        "GET",
        undefined,
        signal,
        true,
      ),
  };
}
