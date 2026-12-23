import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router-dom";
import Login, { resolveAfterLoginPath } from "./Login";
const mocks = vi.hoisted(() => ({ login: vi.fn(), api: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ login: mocks.login, isAuthenticated: false }),
}));
vi.mock("@font/api", () => ({
  useMutation: (descriptor: (data: unknown) => unknown) => ({
    mutateAsync: (data: unknown) => mocks.api(descriptor(data)),
  }),
}));
beforeEach(() => {
  mocks.login.mockReset();
  mocks.api.mockReset();
  mocks.api.mockImplementation(async ({ url }: { url: string }) =>
    url === "/user/captcha"
      ? {
          captchaId: "challenge",
          imageDataUrl: "data:image/png;base64,AA",
          expiresIn: 120,
        }
      : { challengeId: "email-challenge", retryAfter: 60 },
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("starts at the word library and preserves an existing personal exercise link", () => {
  expect(resolveAfterLoginPath(null, false)).toBe("/englishWorld/words");
  const from = { pathname: "/englishWorld/reading-practices", search: "?mode=exam&taskId=12" };
  expect(resolveAfterLoginPath({ from }, false)).toBe(from.pathname + from.search);
  expect(resolveAfterLoginPath(null, true)).toBe("/mobile");
});
it("rejects external, backslash and login-loop return routes", () => {
  for (const pathname of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/hello there",
    "/hello\u0000there",
    "/login",
    "/login/",
    "/safe/../login",
  ])
    expect(resolveAfterLoginPath({ from: { pathname } }, false)).toBe(
      "/englishWorld/words",
    );
});
it("keeps username and password adjacent in the keyboard order", async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  await screen.findByAltText("图形验证码");
  await user.click(screen.getByLabelText("用户名"));
  await user.tab();
  expect(screen.getByLabelText("密码")).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "显示密码" }));
  expect(screen.getByLabelText("密码")).toHaveAttribute("type", "text");
  expect(screen.getByRole("button", { name: "隐藏密码" })).toBeEnabled();
});

it("loads one captcha when React replays the mount effect", async () => {
  render(
    <StrictMode>
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    </StrictMode>,
  );
  await screen.findByAltText("图形验证码");
  expect(mocks.api).toHaveBeenCalledTimes(1);
});

it.each([
  new Error("Request failed with status code 500"),
  { code: "CORS_ERROR", message: "跨域请求失败，请检查后端 CORS 配置" },
  "Bad Gateway",
])("shows one actionable captcha error and clears it on retry (%#)", async (failure) => {
  mocks.api.mockRejectedValueOnce(failure);
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  const refresh = screen.getByRole("button", { name: "刷新图形验证码" });
  const submit = screen.getByRole("button", { name: "登录" });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "图形验证码加载失败，请点击右侧刷新。",
  );
  expect(mocks.api).toHaveBeenCalledWith(expect.objectContaining({
    url: "/user/captcha",
    config: { suppressErrorMessage: true },
  }));
  expect(submit).toBeDisabled();
  expect(refresh).toBeEnabled();
  fireEvent.click(refresh);
  await screen.findByAltText("图形验证码");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(submit).toBeEnabled();
});

it("preserves login feedback through a captcha rate limit and retry", async () => {
  mocks.login.mockRejectedValue({ message: "用户名或密码错误" });
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  await screen.findByAltText("图形验证码");
  mocks.api.mockRejectedValueOnce({ message: "获取验证码过于频繁，请稍后再试" });
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByText("获取验证码过于频繁，请稍后再试");
  fireEvent.click(screen.getByRole("button", { name: "刷新图形验证码" }));
  await screen.findByAltText("图形验证码");
  expect(screen.getByRole("alert")).toHaveTextContent("用户名或密码错误");
});

it("shows the approved full logo and sends a real captcha with login; failed login refreshes it", async () => {
  mocks.login.mockRejectedValue({ message: "用户名或密码错误" });
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  expect(screen.getByAltText("Freewing 品牌图案")).toHaveAttribute(
    "src",
    "/brand/freewing-logo-transparent.png",
  );
  await screen.findByAltText("图形验证码");
  fireEvent.change(screen.getByLabelText("用户名"), {
    target: { value: "learner" },
  });
  fireEvent.change(screen.getByLabelText("密码"), {
    target: { value: "password1" },
  });
  fireEvent.change(screen.getByLabelText("图形验证码"), {
    target: { value: "ABCDE" },
  });
  fireEvent.submit(container.querySelector("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "用户名或密码错误",
  );
  expect(mocks.login).toHaveBeenCalledWith("learner", "password1", {
    captchaId: "challenge",
    captchaCode: "ABCDE",
  });
  await waitFor(() =>
    expect(
      mocks.api.mock.calls.filter(([d]) => d.url === "/user/captcha"),
    ).toHaveLength(2),
  );
});
it("shows unavailable email service without falsely advancing and allows retry", async () => {
  mocks.api.mockImplementation(async ({ url }: { url: string }) => {
    if (url === "/user/email-code")
      throw { message: "邮件服务暂不可用，请稍后重试" };
    return { captchaId: "challenge", imageDataUrl: "data:image/png;base64,AA" };
  });
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "忘记密码？" }));
  await screen.findByAltText("图形验证码");
  fireEvent.change(screen.getByLabelText("邮箱"), {
    target: { value: "a@test.com" },
  });
  fireEvent.change(screen.getByLabelText("图形验证码"), {
    target: { value: "ABCDE" },
  });
  fireEvent.submit(container.querySelector("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "邮件服务暂不可用",
  );
  expect(screen.getByLabelText("邮箱")).toHaveValue("a@test.com");
  expect(screen.queryByLabelText("邮箱验证码")).not.toBeInTheDocument();
});
it("does not let a late email response overwrite a new screen", async () => {
  let resolve: (v: unknown) => void = () => {};
  mocks.api.mockImplementation(({ url }: { url: string }) =>
    url === "/user/email-code"
      ? new Promise((r) => {
          resolve = r;
        })
      : Promise.resolve({
          captchaId: "challenge",
          imageDataUrl: "data:image/png;base64,AA",
        }),
  );
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "忘记密码？" }));
  await screen.findByAltText("图形验证码");
  fireEvent.change(screen.getByLabelText("邮箱"), {
    target: { value: "a@test.com" },
  });
  fireEvent.change(screen.getByLabelText("图形验证码"), {
    target: { value: "ABCDE" },
  });
  fireEvent.submit(container.querySelector("form")!);
  fireEvent.click(screen.getByRole("button", { name: "返回登录" }));
  resolve({ challengeId: "late", retryAfter: 60 });
  await waitFor(() =>
    expect(
      screen.getByRole("heading", { name: "欢迎回来" }),
    ).toBeInTheDocument(),
  );
  expect(screen.queryByLabelText("邮箱验证码")).not.toBeInTheDocument();
});
it("resets with the email proof and returns to login without authenticating", async () => {
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "忘记密码？" }));
  await screen.findByAltText("图形验证码");
  fireEvent.change(screen.getByLabelText("邮箱"), {
    target: { value: "A@Test.com" },
  });
  fireEvent.change(screen.getByLabelText("图形验证码"), {
    target: { value: "ABCDE" },
  });
  fireEvent.submit(container.querySelector("form")!);
  await screen.findByLabelText("邮箱验证码");
  for (const [label, value] of [
    ["邮箱验证码", "123456"],
    ["新密码", "🌍".repeat(8)],
    ["确认密码", "🌍".repeat(8)],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.submit(container.querySelector("form")!);
  expect(
    await screen.findByRole("heading", { name: "操作成功" }),
  ).toBeInTheDocument();
  expect(mocks.api).toHaveBeenCalledWith(
    expect.objectContaining({
      url: "/user/reset-password",
      data: {
        email: "a@test.com",
        password: "🌍".repeat(8),
        challengeId: "email-challenge",
        emailCode: "123456",
      },
    }),
  );
  expect(mocks.login).not.toHaveBeenCalled();
});
it("registers with a graphical challenge without requesting email or signing in", async () => {
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "注册账号" }));
  await screen.findByAltText("图形验证码");
  expect(screen.queryByLabelText("邮箱")).not.toBeInTheDocument();
  for (const [label, value] of [
    ["用户名", "learner"],
    ["密码", "password1"],
    ["确认密码", "password1"],
    ["图形验证码", "ABCDE"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.submit(container.querySelector("form")!);
  expect(
    await screen.findByRole("heading", { name: "操作成功" }),
  ).toBeInTheDocument();
  expect(mocks.api).toHaveBeenCalledWith(
    expect.objectContaining({
      url: "/user/register",
      data: {
        username: "learner",
        password: "password1",
        captchaId: "challenge",
        captchaCode: "ABCDE",
      },
    }),
  );
  expect(mocks.api.mock.calls.some(([d]) => d.url === "/user/email-code")).toBe(false);
  expect(mocks.login).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "返回登录" }));
  expect(screen.getByLabelText("用户名")).toHaveValue("learner");
  expect(screen.getByLabelText("密码")).toHaveValue("");
  expect(screen.getByLabelText("图形验证码")).toHaveValue("");
  await screen.findByAltText("图形验证码");
});

it("allows final email proof submission after the 60-second resend cooldown without an unused captcha", async () => {
  vi.useFakeTimers();
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "忘记密码？" }));
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("邮箱"), {
    target: { value: "a@test.com" },
  });
  fireEvent.change(screen.getByLabelText("图形验证码"), {
    target: { value: "ABCDE" },
  });
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
  for (let n = 0; n < 60; n++)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
  for (const [label, value] of [
    ["邮箱验证码", "123456"],
    ["新密码", "password1"],
    ["确认密码", "password1"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  expect(container.querySelector("form")!.checkValidity()).toBe(true);
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
  expect(screen.getByRole("heading", { name: "操作成功" })).toBeInTheDocument();
});
it("prevents switching account task while a delayed login is pending", async () => {
  let resolve: (v: unknown) => void = () => {};
  mocks.login.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const { container } = render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>,
  );
  await screen.findByAltText("图形验证码");
  for (const [label, value] of [
    ["用户名", "learner"],
    ["密码", "password1"],
    ["图形验证码", "ABCDE"],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.submit(container.querySelector("form")!);
  expect(screen.getByRole("button", { name: "注册账号" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "忘记密码？" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "注册账号" }));
  expect(screen.getByRole("heading", { name: "欢迎回来" })).toBeInTheDocument();
  await act(async () => {
    resolve({ id: 1 });
  });
});
