import { useState } from "react";
import { Alert, Button, Drawer, Input, Select, Switch } from "antd";
import { aiFetch, secureKeyEntry, type AiConfig } from "./api/aiServices";
import { providerNames, voices } from "./aiServiceDisplay";

export function AiProviderEditor({
  initial,
  cancel,
  saved,
}: {
  initial: AiConfig;
  cancel: () => void;
  saved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const secure = secureKeyEntry();
  const { provider, configured } = initial;
  const voice = provider === "doubao";
  const name = providerNames[provider];
  const edit = (field: keyof AiConfig, value: string | boolean) =>
    setDraft((d) => ({ ...d, [field]: value }));
  async function perform(action: "save" | "import" | "clear") {
    if (busy) return;
    if (
      action === "clear" &&
      !window.confirm(`确定清除${name}密钥？清除后无法生成新内容，已有缓存仍可播放。`)
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (action === "clear") await aiFetch(`/${provider}/key`, "DELETE");
      else if (action === "import") await aiFetch("/deepseek/import-environment", "POST");
      else {
        if (secret && !secure) throw new Error("请从安全地址保存密钥");
        const { enabled, baseUrl, model, resourceId, speaker, secondSpeaker } = draft;
        await aiFetch(`/${provider}`, "PUT", {
          enabled,
          baseUrl,
          model,
          resourceId,
          speaker,
          secondSpeaker,
          ...(secret.trim() ? { apiKey: secret } : {}),
        });
      }
      setSecret("");
      await saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      title={`配置${name}`}
      open
      width={500}
      onClose={() => {
        if (!busy) cancel();
      }}
      footer={
        <div className="ai-editor-actions">
          {configured && (
            <Button danger type="text" disabled={busy} onClick={() => void perform("clear")}>
              清除密钥
            </Button>
          )}
          <Button disabled={busy} onClick={cancel}>
            取消
          </Button>
          <Button type="primary" loading={busy} onClick={() => void perform("save")}>
            保存配置
          </Button>
        </div>
      }
    >
      <div className="ai-editor">
        {error && <Alert type="error" message={error} showIcon />}
        {!secure && (
          <Alert type="warning" message="当前为不安全地址，请使用 HTTPS 或本机管理入口填写密钥。" />
        )}
        <label className="ai-onoff">
          启用{name}
          <Switch
            checked={draft.enabled}
            disabled={busy}
            aria-label={`启用${name}`}
            onChange={(value) => edit("enabled", value)}
          />
        </label>
        <div className="ai-editor-field">
          <label htmlFor="ai-account-key">API 密钥</label>
          <Input.Password
            id="ai-account-key"
            aria-label={`${provider} API Key`}
            autoComplete="new-password"
            disabled={!secure || busy}
            placeholder={configured ? "留空保留已保存的密钥" : `输入${name} API Key`}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
          {configured && <small>已配置 {initial.keyMask}，只在更换时填写。</small>}
          {!voice && !configured && (
            <small>导入后将使用服务器上的 DeepSeek 密钥并启用文本生成。</small>
          )}
          {!voice && (
            <Button disabled={busy || !secure} type="link" onClick={() => void perform("import")}>
              导入服务器密钥
            </Button>
          )}
        </div>
        {voice && (
          <div className="ai-editor-note">
            <strong>雅思听力 · 豆包 3.0</strong>
            <p>英式男声 Tobias 和女声 Stokie 使用上面的密钥。下方设置只影响单词和场景听力。</p>
          </div>
        )}
        {(voice
          ? (["resourceId", "speaker", "secondSpeaker"] as const)
          : (["baseUrl", "model"] as const)
        ).map((field) => (
          <label key={field} className="ai-editor-field">
            {
              {
                resourceId: "常规语音资源 ID",
                speaker: "主音色",
                secondSpeaker: "第二音色（可选）",
                baseUrl: "接口地址",
                model: "模型",
              }[field]
            }
            {field === "speaker" || field === "secondSpeaker" ? (
              <Select
                aria-label={field === "speaker" ? "主音色" : "第二音色"}
                value={draft[field] || ""}
                disabled={busy}
                options={
                  field === "speaker" ? voices : [{ value: "", label: "沿用主音色" }, ...voices]
                }
                onChange={(value) => edit(field, value)}
              />
            ) : (
              <Input
                disabled={busy}
                value={draft[field] || ""}
                onChange={(e) => edit(field, e.target.value)}
              />
            )}
          </label>
        ))}
      </div>
    </Drawer>
  );
}
