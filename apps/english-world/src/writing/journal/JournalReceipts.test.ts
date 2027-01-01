import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Entry } from "./journalApi";
import { useJournal } from "./useJournal";

vi.mock("react-router-dom", () => ({
  useBlocker: () => ({ state: "unblocked" }),
}));
vi.mock("@font/api", () => ({ getApiBaseUrl: () => "/api" }));

const date = "2025-03-03";
const original = {
  date,
  title: "Spring",
  body: "Crocus",
  version: 3,
  exists: true,
};
const draft = {
  body: "Garden",
  format: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Garden" }] },
    ],
  },
};
const ok = (data: unknown) => Response.json({ code: 200, data });
const error = (status: number) => new Response(null, { status });
let record: Entry;
const read = vi.fn<() => Promise<Response>>();
const write = vi.fn<(entry: Entry) => Promise<Response>>();
beforeEach(() => {
  record = { ...original };
  read.mockReset().mockImplementation(async () => ok(record));
  write.mockReset().mockImplementation(async (entry) => {
    record = entry;
    return ok(entry);
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url, "http://local");
    if (path.pathname.endsWith("/journal")) return ok({ entries: [] });
    if (init.method === "GET") return read();
    const data =
      init.method === "DELETE"
        ? {
            title: "",
            body: "",
            version: Number(path.searchParams.get("version")),
          }
        : JSON.parse(String(init.body));
    if (data.version !== record.version) return error(409);
    return write({
      ...data,
      date,
      version: data.version + 1,
      exists: init.method === "PUT",
    });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function visit() {
  const { result } = renderHook(() => useJournal(19, date, false));
  await act(async () => {});
  return result;
}
async function loseReceipt() {
  const state = await visit();
  act(() => state.current.edit(draft));
  write.mockImplementationOnce(async (entry) => {
    record = entry;
    throw Error("lost receipt");
  });
  await act(async () => {
    await state.current.save();
  });
  return state;
}

it("compares the entire document after a lost receipt, including MySQL JSON key reordering", async () => {
  const state = await loseReceipt();
  record.format = { content: draft.format.content, type: "doc" };
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.error).toBe("");
  expect(state.current.saved.version).toBe(4);
  expect(state.current.dirty).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
});

it("drains the acknowledged version before saving later input on leaving", async () => {
  const state = await loseReceipt();
  act(() => state.current.edit({ title: "Edited while offline" }));
  let moved = false;
  await act(async () => {
    moved = await state.current.move();
  });
  expect(moved).toBe(true);
  expect(record).toMatchObject({
    version: 5,
    title: "Edited while offline",
    ...draft,
  });
});

it("does not mistake undo back to the earlier text for a clean draft", async () => {
  const state = await loseReceipt();
  act(() => state.current.edit({ body: original.body, format: undefined }));
  expect(state.current.dirty).toBe(true);
  await act(async () => {
    await state.current.save();
  });
  expect(record).toMatchObject({ body: original.body, version: 5 });
});

async function withdrawBeforeCommit() {
  const state = await visit();
  act(() => state.current.edit({ title: "Withdrawn" }));
  write.mockRejectedValueOnce(new Error("response timeout"));
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.error).toBe("storage");
  act(() => state.current.edit({ title: original.title }));
  return state;
}

it.each(["manual", "move", "verify", "verify-twice"])(
  "advances the version on undo while an earlier PUT can still arrive (%s)",
  async (mode) => {
    const state = await withdrawBeforeCommit();
    if (mode.startsWith("verify")) {
      await act(async () => {
        await state.current.verify();
        if (mode === "verify-twice") await state.current.verify();
      });
      expect(state.current.dirty).toBe(true);
      expect(write).toHaveBeenCalledTimes(1);
    }
    await act(async () => {
      const success = await (mode === "move"
        ? state.current.move()
        : state.current.save());
      expect(success).toBe(true);
    });
    expect(record).toEqual({ ...original, version: 4 });
    expect(write).toHaveBeenCalledTimes(2);
    expect(state.current.saved).toEqual(record);
    expect(state.current.dirty).toBe(false);
  },
);

it("keeps the withdrawal and compares the other tab if it writes after verification", async () => {
  const state = await withdrawBeforeCommit();
  read.mockImplementationOnce(async () => {
    const prior = ok(record);
    record = { ...original, version: 4, title: "Another tab" };
    return prior;
  });
  await act(async () => {
    expect(await state.current.move()).toBe(false);
  });
  expect(state.current.error).toBe("conflict");
  expect(state.current.dirty).toBe(true);
  expect(state.current.draft.title).toBe(original.title);
  expect(state.current.comparison).toEqual(record);
  expect(write).toHaveBeenCalledTimes(1);
});

it("does not silently confirm a failed first write after clearing the draft", async () => {
  record = { ...original, version: 0, title: "", body: "", exists: false };
  const state = await visit();
  act(() => state.current.edit({ body: "Not sent" }));
  write.mockRejectedValueOnce(new Error("response timeout"));
  await act(async () => {
    await state.current.save();
  });
  act(() => state.current.edit({ body: "" }));
  await act(async () => {
    expect(await state.current.move()).toBe(false);
  });
  expect(write).toHaveBeenCalledTimes(1);
  expect(state.current.error).toBe("empty");
  expect(state.current.dirty).toBe(true);
  expect(record.exists).toBe(false);
});

it("does not issue a third PUT if the withdrawal was committed without a receipt", async () => {
  const state = await withdrawBeforeCommit();
  write.mockImplementationOnce(async (entry) => {
    record = entry;
    throw Error("second timeout");
  });
  await act(async () => {
    expect(await state.current.save()).toBe(false);
  });
  expect(state.current.dirty).toBe(true);
  await act(async () => {
    expect(await state.current.save()).toBe(true);
  });
  expect(record).toEqual({ ...original, version: 4 });
  expect(write).toHaveBeenCalledTimes(2);
  expect(state.current.dirty).toBe(false);
});

it("keeps a newer edit while the withdrawal is being saved", async () => {
  const state = await withdrawBeforeCommit();
  write.mockImplementationOnce(async (entry) => {
    state.current.edit({ title: "New after undo" });
    record = entry;
    return ok(entry);
  });
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.draft.title).toBe("New after undo");
  expect(record).toEqual({ ...original, version: 4 });
  expect(state.current.dirty).toBe(true);
  await act(async () => {
    expect(await state.current.move()).toBe(true);
  });
  expect(record).toMatchObject({ title: "New after undo", version: 5 });
});

it.each([true, false])(
  "recovers only the matching write that wins between the GET and retry (undo %s)",
  async (undo) => {
    const state = await withdrawBeforeCommit();
    if (!undo) act(() => state.current.edit({ title: "Withdrawn" }));
    read.mockImplementationOnce(async () => {
      const before = ok(record);
      record = { ...original, title: "Withdrawn", version: 4 };
      return before;
    });
    await act(async () => {
      expect(await state.current.move()).toBe(true);
    });
    expect(state.current.error).toBe("");
    expect(state.current.dirty).toBe(false);
    expect(state.current.saved).toEqual(record);
    expect(record).toEqual(undo
      ? { ...original, version: 5 }
      : { ...original, title: "Withdrawn", version: 4 });
    expect(write).toHaveBeenCalledTimes(undo ? 2 : 1);
  },
);

it("stops at a second competing write even after the late first receipt matches", async () => {
  const state = await withdrawBeforeCommit();
  read.mockImplementationOnce(async () => {
    const before = ok(record);
    record = { ...original, title: "Withdrawn", version: 4 };
    return before;
  }).mockImplementationOnce(async () => {
    const before = ok(record);
    record = { ...original, title: "Separate edit", version: 5 };
    return before;
  });
  await act(async () => {
    expect(await state.current.save()).toBe(false);
  });
  expect(state.current.error).toBe("conflict");
  expect(state.current.comparison?.title).toBe("Separate edit");
  expect(state.current.saved.version).toBe(4);
  expect(state.current.draft.title).toBe("Spring");
  expect(write).toHaveBeenCalledTimes(1);
});

it("does not write through a failed identity check while recovering the conflicting PUT", async () => {
  const state = await withdrawBeforeCommit();
  read.mockImplementationOnce(async () => {
    const before = ok(record);
    record = { ...original, title: "Withdrawn", version: 4 };
    return before;
  }).mockResolvedValueOnce(error(401));
  await act(async () => {
    expect(await state.current.save()).toBe(false);
  });
  expect(state.current.locked).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  expect(state.current.dirty).toBe(true);
});

it("does not mistake matching text with a different format for the timed-out request", async () => {
  const state = await withdrawBeforeCommit();
  read.mockImplementationOnce(async () => {
    const before = ok(record);
    record = { ...original, title: "Withdrawn", version: 4, format: {
      type: "doc", content: [{ type: "paragraph", content: [
        { type: "text", text: "Crocus", marks: [{ type: "bold" }] },
      ] }],
    } };
    return before;
  });
  await act(async () => {
    expect(await state.current.save()).toBe(false);
  });
  expect(state.current.error).toBe("conflict");
  expect(state.current.comparison).toEqual(record);
  expect(state.current.draft.title).toBe("Spring");
  expect(write).toHaveBeenCalledTimes(1);
});

it("never adopts another tab's formatting, even with the same title, text and next version", async () => {
  const state = await loseReceipt();
  record.format = {
    type: "doc",
    content: [{ type: "heading", content: draft.format.content[0].content }],
  };
  act(() => state.current.edit({ title: "This tab" }));
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.error).toBe("conflict");
  expect(state.current.draft.title).toBe("This tab");
  expect(state.current.comparison?.format).toEqual(record.format);
  expect(write).toHaveBeenCalledTimes(1);
});

it("keeps local input and the comparison action when two conflict reads fail", async () => {
  const state = await visit();
  act(() => state.current.edit(draft));
  record = { ...original, version: 4, body: "Other tab" };
  read.mockResolvedValueOnce(error(503)).mockResolvedValueOnce(error(503));
  await act(async () => {
    await state.current.save();
  });
  await act(async () => {
    await state.current.verify();
  });
  expect.soft(state.current.error).toBe("conflict");
  await act(async () => {
    await state.current.verify();
  });
  expect(state.current.comparison).toEqual(record);
  expect(state.current.draft.body).toBe(draft.body);
  expect(write).not.toHaveBeenCalled();
});

it("does not treat a failed GET for another date as a write conflict today", async () => {
  const state = await visit();
  read.mockResolvedValueOnce(error(409));
  await act(async () => {
    await state.current.move("2025-03-02");
  });
  expect(state.current.error).toBe("load");
  expect(state.current.saved).toEqual(original);
  expect(read).toHaveBeenCalledTimes(2);
});

it("does not replace today's page with a wrong-date reply", async () => {
  const state = await visit();
  read.mockResolvedValueOnce(
    ok({ ...original, date: "2025-03-01", body: "Wrong" }),
  );
  await act(async () => {
    await state.current.move("2025-03-02");
  });
  expect(state.current.saved).toEqual(original);
  expect(state.current.error).toBe("load");
});

it("verifies a lost delete receipt and resets undo only for a confirmed deletion", async () => {
  const state = await visit();
  write.mockImplementationOnce(async (entry) => {
    record = entry;
    return error(502);
  });
  await act(async () => {
    await state.current.remove();
  });
  expect(state.current.saved).toMatchObject({ version: 4, exists: false });
  expect(state.current.editorGeneration).toBe(1);
  expect(state.current.entries[date]).toBeUndefined();
  expect(write).toHaveBeenCalledTimes(1);
});

it("never retries deletion against a replacement written after the lost response", async () => {
  const state = await visit();
  write.mockImplementationOnce(async () => {
    record = { ...original, title: "Recreated", version: 5 };
    return error(502);
  });
  await act(async () => {
    await state.current.remove();
  });
  expect(state.current.error).toBe("conflict");
  expect(state.current.comparison?.title).toBe("Recreated");
  expect(write).toHaveBeenCalledTimes(1);
});

it("does not carry a queued write through a rejected account check", async () => {
  const state = await loseReceipt();
  act(() => state.current.edit({ title: "New version" }));
  read.mockResolvedValueOnce(error(401));
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.locked).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  await act(async () => {
    await state.current.verify();
  });
  expect(state.current.locked).toBe(false);
  expect(state.current.draft.title).toBe("New version");
  expect(state.current.saved.version).toBe(4);
  expect(state.current.error).not.toBe("conflict");
});

it("rejects a successful response that silently dropped the rich document", async () => {
  const state = await visit();
  act(() => state.current.edit(draft));
  write.mockImplementationOnce(async (entry) =>
    ok({ ...entry, format: undefined }),
  );
  await act(async () => {
    await state.current.save();
  });
  expect(state.current.error).toBe("storage");
  expect(state.current.saved).toEqual(original);
  expect(state.current.draft.format).toEqual(draft.format);
  expect(state.current.dirty).toBe(true);
});
