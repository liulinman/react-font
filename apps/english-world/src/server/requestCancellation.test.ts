import request from "@font/api";
import { wordFindList } from "./word/word";
import { expect, it, vi } from "vitest";

it("keeps a cancelled word list request distinct from a cross-origin failure", async () => {
  const controller = new AbortController();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await expect(
      request({
        ...wordFindList(),
        config: {
          signal: controller.signal,
          adapter: async (config) => {
            controller.abort();
            return { config, data: {}, headers: {}, status: 200, statusText: "OK" };
          },
        },
      }),
    ).rejects.toMatchObject({ code: "ERR_CANCELED" });
    expect(error).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
