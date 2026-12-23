import { useEffect, useRef, useState } from "react";
import {
  EyeInvisibleOutlined,
  EyeOutlined,
  LeftOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation } from "@font/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  accountCaptcha,
  accountEmailCode,
  accountResetPassword,
  userRegister,
} from "@/server/user/user";
import "../englishWorldMobile/styles/mobile-tokens.css";
import "./Login.css";
import "./DesktopLogin.css";
import { readableError, validPassword } from "@/server/user/account-validation";
export type LocationState = {
  from?: { pathname?: string; search?: string; hash?: string };
};
export function isMobileLoginSurface(state: LocationState | null): boolean {
  return (
    !!state?.from?.pathname?.startsWith("/mobile") ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches)
  );
}
export function resolveAfterLoginPath(
  state: LocationState | null,
  mobile: boolean,
): string {
  const fallback = mobile ? "/mobile" : "/englishWorld/words";
  const from = state?.from;
  if (!from?.pathname) return fallback;
  const path = from.pathname;
  const full = `${path}${from.search ?? ""}${from.hash ?? ""}`;
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    Array.from(full).some((char) => char === "\\" || char <= " ") ||
    /^\/login(?:[/?#]|$)/i.test(path)
  )
    return fallback;
  try {
    const decoded = decodeURIComponent(
      new URL(path, "https://freewing.invalid").pathname,
    );
    if (
      decoded.startsWith("//") ||
      decoded.includes("\\") ||
      /^\/login(?:[/?#]|$)/i.test(decoded)
    )
      return fallback;
  } catch {
    return fallback;
  }
  return full;
}
function captchaLoadError(error: unknown) {
  if (
    error && typeof error === "object" &&
    !("code" in error && error.code === "CORS_ERROR") &&
    "message" in error && typeof error.message === "string" &&
    /\p{Script=Han}/u.test(error.message)
  ) {
    return error.message;
  }
  return "图形验证码加载失败，请点击右侧刷新。";
}

type Mode = "login" | "register" | "forgot" | "reset" | "success";
export default function Login() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [captchaBusy, setCaptchaBusy] = useState(true);
  const [captchaError, setCaptchaError] = useState("");
  const [captcha, setCaptcha] = useState<{
    captchaId: string;
    imageDataUrl: string;
  } | null>(null);
  const [challenge, setChallenge] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const epoch = useRef(0);
  const lock = useRef(false);
  const captchaEpoch = useRef(0);
  const currentCaptcha = useRef("");
  const title = useRef<HTMLHeadingElement>(null);
  const { mutateAsync: getCaptcha } = useMutation(
    (data: Parameters<typeof accountCaptcha>[0]) => ({
      ...accountCaptcha(data),
      config: { suppressErrorMessage: true },
    }),
  );
  const { mutateAsync: sendCode } = useMutation(accountEmailCode);
  const { mutateAsync: register } = useMutation(userRegister);
  const { mutateAsync: reset } = useMutation(accountResetPassword);
  const requiresCaptcha = mode === "login" || mode === "register" || mode === "forgot";
  const mobile = isMobileLoginSurface(location.state);
  const target = resolveAfterLoginPath(location.state, mobile);
  async function refresh() {
    const n = ++captchaEpoch.current;
    setCaptchaBusy(true);
    setCaptchaError("");
    setCode("");
    try {
      const result = await getCaptcha({
        previousCaptchaId: currentCaptcha.current || undefined,
      });
      if (n === captchaEpoch.current) {
        currentCaptcha.current = result.captchaId;
        setCaptcha(result);
      }
    } catch (e) {
      if (n === captchaEpoch.current) {
        setCaptcha(null);
        setCaptchaError(captchaLoadError(e));
      }
    } finally {
      if (n === captchaEpoch.current) setCaptchaBusy(false);
    }
  }
  useEffect(() => {
    // 首次挂载被回放，或用户已切换表单时，跳过过期的验证码请求。
    const initialEpoch = captchaEpoch.current;
    queueMicrotask(() => {
      if (captchaEpoch.current === initialEpoch) void refresh();
    });
    return () => {
      epoch.current++;
      captchaEpoch.current++;
    };
  }, []);
  useEffect(() => {
    if (auth.isAuthenticated) navigate(target, { replace: true });
  }, [auth.isAuthenticated, navigate, target]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(
      () => setCooldown((c) => Math.max(0, c - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    title.current?.focus();
  }, [mode]);
  function change(next: Mode) {
    if (lock.current && mode === "login") return;
    epoch.current++;
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
    setConfirm("");
    setEmailCode("");
    setChallenge("");
    setCode("");
    setVisible(false);
    if (["login", "register", "forgot"].includes(next)) void refresh();
  }
  async function sendResetCode() {
    if (!captcha || captchaBusy) throw new Error("请先刷新图形验证码");
    return sendCode({
      purpose: "reset",
      email: email.trim().toLowerCase(),
      captchaId: captcha.captchaId,
      captchaCode: code,
    });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    setError("");
    setNotice("");
    if ((mode === "register" || mode === "reset") && !validPassword(password)) {
      setError("密码应为 8～64 个字符");
      document.getElementById("account-register-password")?.focus();
      return;
    }
    if ((mode === "register" || mode === "reset") && password !== confirm) {
      setError("两次输入的密码不一致");
      document.getElementById("account-register-confirm-password")?.focus();
      return;
    }
    if (
      mode === "register" &&
      !/^[\p{Script=Han}a-zA-Z0-9_]{3,20}$/u.test(username.trim())
    ) {
      setError("用户名为 3～20 位字母、数字、下划线或汉字");
      document.getElementById("account-register-username")?.focus();
      return;
    }
    lock.current = true;
    setBusy(true);
    const n = epoch.current;
    try {
      if (mode === "login") {
        if (!captcha) throw new Error("请刷新图形验证码");
        await auth.login(username.trim(), password, {
          captchaId: captcha.captchaId,
          captchaCode: code,
        });
        if (n === epoch.current) navigate(target, { replace: true });
      } else if (mode === "register") {
        if (!captcha) throw new Error("请刷新图形验证码");
        await register({
          username: username.trim(),
          password,
          captchaId: captcha.captchaId,
          captchaCode: code,
        });
        if (n !== epoch.current) return;
        change("success");
        setNotice("注册成功，请使用新账号登录。");
      } else if (mode === "forgot") {
        const result = await sendResetCode();
        if (n !== epoch.current) return;
        setEmail(email.trim().toLowerCase());
        setChallenge(result.challengeId);
        setCooldown(result.retryAfter);
        setMode("reset");
        setCode("");
        setNotice("如果邮箱可用于此操作，验证码将发送至该邮箱，请查收。");
        void refresh();
      } else if (mode === "reset") {
        await reset({ email, password, challengeId: challenge, emailCode });
        if (n !== epoch.current) return;
        change("success");
        setNotice("密码已重置，请重新登录。所有学习设备已退出。");
      }
    } catch (e) {
      if (n === epoch.current) {
        setError(readableError(e));
        if (requiresCaptcha) void refresh();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function resend() {
    if (lock.current || cooldown > 0) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const n = epoch.current;
    try {
      const result = await sendResetCode();
      if (n === epoch.current) {
        setChallenge(result.challengeId);
        setCooldown(result.retryAfter);
        setNotice("如果邮箱可用于此操作，验证码将发送至该邮箱，请查收。");
        setEmailCode("");
        void refresh();
      }
    } catch (e) {
      if (n === epoch.current) {
        setError(readableError(e));
        void refresh();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const forgotLink = (
    <button
      type="button"
      className="link-button"
      disabled={busy}
      onClick={() => change("forgot")}
    >
      忘记密码？
    </button>
  );
  function field(
    label: string,
    value: string,
    set: (v: string) => void,
    options: {
      type?: string;
      auto?: string;
      cy?: string;
      pattern?: string;
    } = {},
  ) {
    const id = `account-${options.cy ?? label}`;
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <div className={options.type === "password" ? "input-wrap" : ""}>
          <input
            id={id}
            data-cy={options.cy}
            value={value}
            onChange={(e) => set(e.target.value)}
            type={
              options.type === "password" && visible
                ? "text"
                : (options.type ?? "text")
            }
            autoComplete={options.auto}
            required
            disabled={busy}
            pattern={options.pattern}
          />
          {options.type === "password" && (
            <button
              className="eye"
              type="button"
              onClick={() => setVisible((v) => !v)}
              aria-label={`${visible ? "隐藏" : "显示"}${label}`}
              aria-controls={id}
            >
              {mobile ? (
                visible ? "隐藏" : "显示"
              ) : visible ? (
                <EyeInvisibleOutlined />
              ) : (
                <EyeOutlined />
              )}
            </button>
          )}
        </div>
        {!mobile && mode === "login" && options.type === "password" && forgotLink}
      </div>
    );
  }
  const captchaField = (
    <div className="field">
      <label htmlFor="account-captcha">图形验证码</label>
      <div className="captcha-row">
        <input
          id="account-captcha"
          data-cy="login-captcha"
          required={requiresCaptcha}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          disabled={busy || captchaBusy}
        />
        <div className="captcha-image">
          {!mobile && !captcha && !captchaBusy && <span>未加载</span>}
          {captcha && !captchaBusy && (
            <img src={captcha.imageDataUrl} alt="图形验证码" />
          )}
        </div>
        <button
          type="button"
          className="refresh"
          aria-label="刷新图形验证码"
          data-cy="account-captcha-refresh"
          aria-describedby={captchaError ? "captcha-load-error" : undefined}
          disabled={busy || captchaBusy}
          onClick={() => void refresh()}
        >
          {mobile ? "↻" : <ReloadOutlined spin={captchaBusy} />}
        </button>
      </div>
      {captchaError && (
        <div id="captcha-load-error" className="message" role="alert">
          {captchaError}
        </div>
      )}
    </div>
  );
  return (
    <div
      className={mobile ? "account-access account-access-mobile" : "desktop-login"}
    >
      <header className="site-header">
        <a className="brand" href="/login">
          <img src="/brand/freewing-symbol.png" alt="" />
          <span>Freewing</span>
        </a>
        <span className="header-note">让英语学习，自由发生。</span>
      </header>
      <main className="workspace">
        <section className="form-column" aria-label="账号操作">
          {(mode === "login" || mode === "register") && (
            <nav className="switcher" aria-label="账号操作方式">
              <button
                type="button"
                className={mode === "login" ? "active" : ""}
                aria-current={mode === "login" ? "page" : undefined}
                disabled={busy}
                onClick={() => change("login")}
              >
                登录账号
              </button>
              <button
                type="button"
                className={mode === "register" ? "active" : ""}
                aria-current={mode === "register" ? "page" : undefined}
                disabled={busy}
                onClick={() => change("register")}
              >
                注册账号
              </button>
            </nav>
          )}
          {(mode === "forgot" || mode === "reset") && (
            <button
              className="back"
              type="button"
              onClick={() => change("login")}
            >
              {!mobile && <LeftOutlined aria-hidden />}
              返回登录
            </button>
          )}
          <h1 ref={title} tabIndex={-1}>
            {
              {
                login: "欢迎回来",
                register: "创建你的账号",
                forgot: "找回密码",
                reset: "重置密码",
                success: "操作成功",
              }[mode]
            }
          </h1>
          <p className="subtitle">
            {mode === "login"
              ? mobile ? "接着上次，继续学。" : "登录后继续学习，查看你的词库和练习记录。"
              : mode === "register"
                ? "注册后使用用户名和密码登录。"
                : mode === "forgot"
                  ? "通过账号已绑定的邮箱验证身份，设置新密码。"
                  : mode === "success"
                    ? notice
                    : `验证码已发送请求至 ${email}`}
          </p>
          {error && (
            <div className="message" role="alert">
              {error}
            </div>
          )}
          {notice && mode !== "success" && (
            <div className="message notice" role="status">
              {notice}
            </div>
          )}
          {mode === "success" ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() => change("login")}
            >
              返回登录
            </button>
          ) : (
            <form onSubmit={submit}>
              {(mode === "login" || mode === "register") &&
                field("用户名", username, setUsername, {
                  auto: "username",
                  cy: mode === "login" ? "login-username" : "register-username",
                })}
              {mode === "forgot" &&
                field("邮箱", email, setEmail, {
                  type: "email",
                  auto: "email",
                  cy: "register-email",
                })}
              {mode === "reset" &&
                field("邮箱验证码", emailCode, setEmailCode, {
                  auto: "one-time-code",
                  pattern: "[0-9]{6}",
                  cy: "email-code",
                })}
              {(mode === "login" || mode === "register" || mode === "reset") &&
                field(
                  mode === "reset" ? "新密码" : "密码",
                  password,
                  setPassword,
                  {
                    type: "password",
                    auto:
                      mode === "login" ? "current-password" : "new-password",
                    cy:
                      mode === "login" ? "login-password" : "register-password",
                  },
                )}
              {(mode === "register" || mode === "reset") && (
                <>
                  {field("确认密码", confirm, setConfirm, {
                    type: "password",
                    auto: "new-password",
                    cy: "register-confirm-password",
                  })}
                  <p className="field-note">
                    8～64 个字符，支持空格与粘贴，无需特定组合。
                  </p>
                </>
              )}
              {requiresCaptcha && captchaField}
              {mode === "reset" && (
                <>
                  <p className="field-note">
                    验证码 10 分钟内有效，请勿透露给他人。
                  </p>
                  {cooldown <= 0 && captchaField}
                  <div className="resend-row">
                    <span>未收到邮件？</span>
                    <button
                      className="link-button"
                      type="button"
                      disabled={busy || cooldown > 0}
                      onClick={() => void resend()}
                    >
                      {cooldown > 0 ? `${cooldown} 秒后重发` : "重新发送验证码"}
                    </button>
                  </div>
                </>
              )}
              {mobile && mode === "login" && (
                <div className="field-bottom">{forgotLink}</div>
              )}
              <button
                className="primary"
                data-cy={mode === "login" ? "login-submit" : "register-submit"}
                type="submit"
                disabled={
                  busy ||
                  (requiresCaptcha && (!captcha || captchaBusy))
                }
              >
                {busy
                  ? "正在处理…"
                  : {
                      login: "登录",
                      register: "创建账号",
                      forgot: "发送验证码",
                      reset: "重置密码",
                      success: "",
                    }[mode]}
              </button>
            </form>
          )}
        </section>
        <aside className="companion" aria-label={mobile ? "帮助与学习" : "Freewing"}>
          <img
            src="/brand/freewing-logo-transparent.png"
            className="brand-art"
            alt="Freewing 品牌图案"
          />
          {mobile && (
            <div className="companion-copy">
              <h2>接着上次，继续学。</h2>
              <p>你的词库、阅读和学习记录，都属于同一个账号。</p>
            </div>
          )}
        </aside>
      </main>
      {mobile && (
        <footer className="page-footer">
          Freewing · Learn freely. Explore the world.
        </footer>
      )}
    </div>
  );
}
