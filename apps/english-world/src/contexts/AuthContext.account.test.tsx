import "@testing-library/jest-dom/vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthContext";
const captureRequest = vi.hoisted(() => vi.fn());
vi.mock("@font/api", async () => {
  const { useMemo } = await import("react");
  return {
    useMutation: (
      descriptor: (data?: unknown) => { url: string },
      options: { onSuccess?: (result: unknown) => void },
    ) =>
      useMemo(
        () => ({
          mutateAsync: async (data?: unknown) => {
            const request = descriptor(data);
            captureRequest(request);
            const { url } = request;
            if (url === "/user/logout") throw new Error("offline");
            const result =
              url === "/user/login"
                ? { user: { id: 1, username: "learner" } }
                : null;
            options.onSuccess?.(result);
            return result;
          },
        }),
        [],
      ),
  };
});
afterEach(() => {
  cleanup();
  captureRequest.mockClear();
  window.history.replaceState(null, "", "/");
});
it.each([
  ["/login", true],
  ["/login/?from=words", true],
  ["/englishWorld/words", false],
  ["/mobile", false],
] as const)("only silences login session checks at %s", async (path, silent) => {
  window.history.replaceState(null, "", path);
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  const request = captureRequest.mock.calls[0][0];
  expect(request.url).toBe("/user/getCurrentUser");
  expect(!!request.config?.suppressErrorMessage).toBe(silent);
  expect(result.current.isAuthenticated).toBe(false);
});
it("clears local authentication even if logout transport fails after server password revocation", async () => {
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(() =>
    result.current.login("learner", "password1", {
      captchaId: "id",
      captchaCode: "code",
    }),
  );
  expect(result.current.isAuthenticated).toBe(true);
  await act(async () => {
    await expect(result.current.logout()).rejects.toThrow("offline");
  });
  expect(result.current.isAuthenticated).toBe(false);
});
