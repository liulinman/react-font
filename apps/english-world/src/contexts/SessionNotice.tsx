import { LockOutlined } from "@ant-design/icons";
import { Button } from "antd";
import { useAuth } from "./AuthContext";

export function SessionNotice({ writing }: { writing: boolean }) {
  const { accountLock, checkAuth } = useAuth();
  if (!accountLock) return null;
  const checking = accountLock === "checking";
  const title = {
    checking: "正在确认登录账号…",
    offline: "暂时无法确认账号",
    expired: "需要重新登录",
    changed: "当前登录的账号已变化",
  }[accountLock];
  return (
    <main style={{
      position: "fixed", inset: 0, overflow: "auto", display: "grid", placeItems: "center",
      background: "var(--ew-page-bg, #f5f7fb)", color: "var(--ew-text, #172440)", padding: 24,
    }}>
      <section style={{ maxWidth: 456, fontSize: 16, lineHeight: 1.75 }}>
        <h1 role="status" style={{ fontSize: 22, margin: "0 0 12px" }}><LockOutlined /> {title}</h1>
        {!checking && (
          <>
            <p>为保护学习记录，已隐藏本页。请在新标签页确认已登录原账号，再回到这里重新验证。</p>
            {writing && <p>如有未保存的文字，请保留本页。</p>}
            {writing && /\/ielts-writing\/?$/i.test(window.location.pathname) && <p>限时练习的截止时间不变。</p>}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 20 }}>
              <Button type="primary" size="large" onClick={() => void checkAuth()}>重新验证</Button>
              <Button href="/login" target="_blank" rel="noopener noreferrer" size="large">新标签页确认账号</Button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
