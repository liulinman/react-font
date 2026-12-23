import { useState } from "react";
import { Button, InputNumber } from "antd";
import { aiFetch, type AiDashboard, type Provider } from "./api/aiServices";
import { providerNames } from "./aiServiceDisplay";

const providers = ["deepseek", "doubao"] as const;
type Scope = Provider | "global";
const perUser = [
  { key: "requestsPerMinute", title: "每分钟请求", label: "每用户每分钟请求", min: 0, max: 10000 },
  { key: "requestsPerDay", title: "每日请求", label: "每用户每服务每日请求", min: 0, max: 1000000 },
];
const dailyVolume = {
  deepseek: {
    key: "tokensPerDay",
    title: "每日 Token",
    label: "每用户每服务每日 Token",
    min: 0,
    max: 1000000000,
  },
  doubao: {
    key: "charactersPerDay",
    title: "每日字符",
    label: "每用户每服务每日字符",
    min: 0,
    max: 1000000000,
  },
};
const userFields = (provider: Provider) => [...perUser, dailyVolume[provider]];
const concurrency = [
  { key: "providerConcurrency", title: "服务并发", label: "单服务并发", min: 1, max: 64 },
  { key: "userConcurrency", title: "每人并发", label: "单用户并发", min: 1, max: 64 },
];
const attempts = {
  deepseek: {
    key: "maxSceneAttempts",
    title: "单轮场景尝试",
    label: "单轮场景最多尝试",
    min: 1,
    max: 20,
  },
  doubao: {
    key: "maxAudioAttempts",
    title: "单段配音尝试",
    label: "单个音频最多尝试",
    min: 1,
    max: 20,
  },
};
const globalLimit = {
  key: "globalConcurrency",
  title: "全局并发",
  label: "全局并发",
  min: 1,
  max: 64,
};
type Field = typeof globalLimit;
const fields = (scope: Scope) =>
  scope === "global" ? [globalLimit] : [...userFields(scope), ...concurrency, attempts[scope]];

export function AiLimits({
  data,
  busy,
  onSave,
}: {
  data: AiDashboard;
  busy: boolean;
  onSave: (fn: () => Promise<void>, notice: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Partial<Record<Scope, Record<string, number | null>>>>({});
  const saved = (scope: Scope) =>
    (scope !== "global" && data.providerLimits?.[scope]) || data.limits || {};
  function value(scope: Scope, key: string) {
    const changes = draft[scope];
    return changes && key in changes ? changes[key] : saved(scope)[key];
  }
  function invalid(scope: Scope) {
    return fields(scope).some(({ key, min, max }) => {
      const v = value(scope, key);
      return v == null || !Number.isInteger(v) || v < min || v > max;
    });
  }
  function save(scope: Scope) {
    const body = Object.fromEntries(fields(scope).map(({ key }) => [key, value(scope, key)]));
    void onSave(
      async () => {
        await aiFetch(`/limits/${scope}`, "PUT", body);
        setDraft((d) => ({ ...d, [scope]: undefined }));
      },
      scope === "global" ? "公共并发设置已保存" : `${providerNames[scope]}使用限制已保存`,
    );
  }
  const input = (scope: Scope, field: Field) => (
    <label key={field.key} className="ai-limit-input">
      {field.title}
      <InputNumber
        aria-label={scope === "global" ? field.label : `${providerNames[scope]} ${field.label}`}
        value={value(scope, field.key)}
        min={field.min}
        max={field.max}
        precision={0}
        disabled={busy}
        onChange={(v) => setDraft((d) => ({ ...d, [scope]: { ...d[scope], [field.key]: v } }))}
      />
    </label>
  );
  if (!data.limits) return <p>使用限制暂时无法读取，请刷新重试。</p>;
  return (
    <div className="ai-limits">
      <p className="ai-intro">
        本站按服务端日期重置每日用量。修改上限会保留今日用量，供应商余额不受影响。
      </p>
      <div className="ai-grid">
        {providers.map((p) => (
          <section className="ai-card ai-limit-card" key={p}>
            <header>
              <h2>{providerNames[p]}</h2>
              <span className="ai-pill">
                {data.limitsSource === "saved"
                  ? "已保存的配置"
                  : data.limitsSource === "inherited"
                    ? "沿用已有配置"
                    : "默认值"}
              </span>
              {draft[p] && <span className="ai-draft">未保存</span>}
            </header>
            <h3>每人用量上限</h3>
            <div className="ai-limit-grid">{userFields(p).map((f) => input(p, f))}</div>
            <p>
              填 0 表示不限。
              {p === "deepseek"
                ? "输入和输出合计，达到上限后停止新请求。"
                : "常规语音和雅思听力共用朗读字符额度。"}
            </p>
            <h3>并发与尝试次数</h3>
            <div className="ai-limit-grid">
              {[...concurrency, attempts[p]].map((f) => input(p, f))}
            </div>
            <p>并发为同时进行的请求数（1–64），尝试次数含首次和重试（1–20）。</p>
            <footer>
              <Button type="primary" disabled={busy || invalid(p)} onClick={() => save(p)}>
                保存{providerNames[p]}限制
              </Button>
            </footer>
          </section>
        ))}
      </div>
      <section className="ai-card ai-global-limit">
        <div>
          <h2>公共并发设置</h2>
          <p>
            所有服务同时处理的请求总数，允许 1–64 个。
            {draft.global && <span className="ai-draft">未保存</span>}
          </p>
        </div>
        {input("global", globalLimit)}
        <Button disabled={busy || invalid("global")} onClick={() => save("global")}>
          保存公共设置
        </Button>
      </section>
    </div>
  );
}

export function AiUsageTable({ data }: { data: AiDashboard }) {
  return (
    <section className="ai-card ai-usage">
      <h2>今日用量</h2>
      <p>
        汇总今天所有用户的请求。DeepSeek
        统计输入和输出，豆包统计常规语音和雅思听力的朗读字符。实际费用以供应商账单为准。
      </p>
      <div className="ai-table-scroll">
        <table aria-label="今日用量">
          <thead>
            <tr>
              <th>服务</th>
              <th>请求次数</th>
              <th>用量</th>
              <th>缓存命中</th>
              <th>失败次数</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((provider) => {
              const usage = data.usage.find((item) => item.provider === provider);
              const count = (
                key: "tokens" | "characters" | "requests" | "cacheHits" | "failures",
              ) => Number(usage?.[key] ?? 0).toLocaleString("zh-CN");
              return (
                <tr key={provider}>
                  <th scope="row">{providerNames[provider]}</th>
                  <td>{count("requests")}</td>
                  <td>
                    {provider === "deepseek"
                      ? count("tokens") + " Token"
                      : count("characters") + " 字符"}
                  </td>
                  <td>{count("cacheHits")}</td>
                  <td>{count("failures")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
