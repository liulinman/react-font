import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";

const api = vi.hoisted(() => vi.fn());
vi.mock("@font/api", async () => {
  const { useState } = await import("react");
  return {
    useMutation: (
      descriptor: (input?: unknown) => { url: string },
      options?: { onSuccess?: (data: unknown) => void },
    ) =>
      useState(() => ({
          mutateAsync: async (data?: unknown) => {
            const result = await api(descriptor(data).url);
            options?.onSuccess?.(result);
            return result;
          },
        }))[0],
  };
});
const a = { id: 11, username: "first-demo" };
const b = { id: 22, username: "second-demo" };
const key = "freewing:session-change";
function signal() {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue: String(Math.random()) }));
}
function delayed() {
  let resolve!: (data: unknown) => void;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}
beforeEach(() => {
  window.history.replaceState(null, "", "/englishWorld/journal");
  api.mockResolvedValue(a);
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  api.mockReset();
  vi.restoreAllMocks();
});
async function mount() {
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.user?.id).toBe(a.id));
  return result;
}
it("ignores a late current-user response after logout", async () => {
  const result = await mount();
  const stale = delayed();
  api.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(null);
  let check!: Promise<void>;
  act(() => { check = result.current.checkAuth(); });
  await act(async () => result.current.logout());
  await act(async () => { stale.resolve(a); await check; });
  expect(result.current.user).toBeNull();
  expect(result.current.isAuthenticated).toBe(false);
});
it("does not undo a newer login or broadcast either identity", async () => {
  const pending = delayed();
  api.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ user: b });
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await act(async () => { await result.current.login(b.username, "unused"); });
  await act(async () => { pending.resolve(a); await pending.promise; });
  expect(result.current.user?.id).toBe(b.id);
  expect(result.current.loading).toBe(false);
  expect(localStorage.getItem(key)).toMatch(/^[a-f0-9]{32}$/);
});
it.each(["/englishWorld/journal", "/mobile/tools/journal"])("hides %s on a cross-window signal until the owner is confirmed", async (path) => {
  window.history.replaceState(null, "", path);
  const result = await mount();
  const wait = delayed();
  api.mockReturnValueOnce(wait.promise);
  act(signal);
  expect(result.current.isAuthenticated).toBe(false);
  await act(async () => { wait.resolve(b); await wait.promise; });
  expect(result.current.accountLock).toBe("changed");
  expect(result.current.user?.id).toBe(a.id);
  api.mockRejectedValueOnce({ code: "CORS_ERROR" });
  await act(async () => result.current.checkAuth());
  expect(result.current.isAuthenticated).toBe(false);
  await act(async () => result.current.checkAuth());
  expect(result.current.isAuthenticated).toBe(true);
  expect(result.current.accountLock).toBeNull();
});
it("rejects stale verification after another account change", async () => {
  const result = await mount();
  const stale = delayed();
  api.mockReturnValueOnce(stale.promise).mockRejectedValueOnce({ code: 4001 });
  act(signal);
  await act(async () => { signal(); });
  await act(async () => { stale.resolve(a); await stale.promise; });
  expect(result.current.accountLock).toBe("expired");
  expect(result.current.isAuthenticated).toBe(false);
});
it("checks on focus even without visibilitychange, keeping current work on a network error", async () => {
  const result = await mount();
  api.mockRejectedValueOnce({ code: "CORS_ERROR" });
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(result.current.isAuthenticated).toBe(true);
  api.mockResolvedValueOnce(b);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(result.current.isAuthenticated).toBe(false);
  expect(result.current.accountLock).toBe("changed");
});
it("recovers on the same account even if storage is blocked", async () => {
  const result = await mount();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  api.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: a });
  await act(async () => result.current.logout());
  expect(result.current.user).toBeNull();
  await act(async () => { await result.current.login(a.username, "unused"); });
  expect(result.current.user?.id).toBe(a.id);
});
