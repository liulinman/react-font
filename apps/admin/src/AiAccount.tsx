import {
  AudioOutlined,
  ApiOutlined,
  ExportOutlined,
  InfoCircleOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { Button, Popover } from "antd";
import type { AiConfig } from "./api/aiServices";
import type { AccountBalance } from "./useAiBalance";
import { providerNames, timeLabel } from "./aiServiceDisplay";

function currency(value: string, unit: string) {
  // Keep the decimal string returned by the provider, including fractions of a cent.
  const [whole, fraction] = value.split(".");
  return (
    (unit === "USD" ? "US$" : "¥") +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." +
    (fraction || "").padEnd(2, "0")
  );
}

export function AiAccount({
  config,
  balance,
  edit,
  busy,
}: {
  config: AiConfig;
  balance?: AccountBalance;
  edit: () => void;
  busy: boolean;
}) {
  const { provider, configured, enabled } = config;
  const voice = provider === "doubao";
  const name = providerNames[provider];
  const hasBalance = balance?.status === "ok" && !!balance.balances?.length;
  const needsSetup = balance?.status === "unconfigured";
  return (
    <section className={`ai-account ai-card ${provider}`} aria-label={name}>
      <header>
        <span className="ai-account-icon">{voice ? <AudioOutlined /> : <ApiOutlined />}</span>
        <h2>{name}</h2>
        <span className={`ai-pill ${configured && enabled ? "positive" : ""}`}>
          {!configured
            ? balance?.source === "environment"
              ? "密钥待导入"
              : "未配置"
            : enabled
              ? "已启用"
              : "已停用"}
        </span>
        <Button
          icon={<SettingOutlined />}
          disabled={busy}
          aria-label={`配置${name}`}
          onClick={edit}
        >
          配置
        </Button>
      </header>
      <div className="ai-account-caption">
        {voice ? "火山引擎可用余额" : "账户可用余额"}
        {voice && (
          <Popover
            trigger={["hover", "focus", "click"]}
            title="火山引擎账户余额"
            content={
              <div className="ai-balance-help">
                账户余额以元为单位。点击「剩余字数」，在开通管理的「语音合成 3.0」卡片查看可用字数。
                {needsSetup && (
                  <>
                    <p>
                      请使用有账户余额查询权限的火山引擎 IAM
                      子账号，在后端配置以下两个环境变量并重启服务。
                    </p>
                    <code>VOLCENGINE_BILLING_ACCESS_KEY_ID</code>
                    <br />
                    <code>VOLCENGINE_BILLING_SECRET_ACCESS_KEY</code>
                    <p>
                      <a
                        href="https://docs.volcengine.com/docs/billing-center/permission-management?lang=zh"
                        target="_blank"
                        rel="noreferrer"
                      >
                        查看费用中心只读权限 <ExportOutlined />
                      </a>
                    </p>
                  </>
                )}
              </div>
            }
          >
            <button className="ai-info" aria-label="火山引擎余额接入说明">
              <InfoCircleOutlined />
              {needsSetup && "如何接入"}
            </button>
          </Popover>
        )}
      </div>
      <div aria-live="polite" className="ai-balance-value">
        {hasBalance ? (
          balance.balances!.map((entry, i) => (
            <div key={entry.currency + i}>
              <strong>{currency(entry.total, entry.currency)}</strong>
              {entry.toppedUp !== undefined && entry.granted !== undefined && (
                <span>
                  充值 {currency(entry.toppedUp, entry.currency)} · 赠送{" "}
                  {currency(entry.granted, entry.currency)}
                </span>
              )}
            </div>
          ))
        ) : (
          <span>
            {!balance
              ? "查询中…"
              : needsSetup
                ? voice
                  ? "未接入余额查询"
                  : "请先配置密钥"
                : "暂时无法查询"}
          </span>
        )}
      </div>
      <div className="ai-balance-footer">
        <span>
          {hasBalance ? (
            <>
              {balance.available === false && <b>余额不足 · </b>}
              {balance.source === "environment" && "服务器密钥 · "}
              {balance.checkedAt && `${timeLabel(balance.checkedAt)} 更新`}
            </>
          ) : !balance ? (
            "正在读取账户信息"
          ) : voice && needsSetup ? (
            "语音密钥无查账权限"
          ) : (
            balance.message || "请稍后刷新"
          )}
        </span>
        <div>
          {voice && (
            <a
              target="_blank"
              rel="noreferrer"
              href="https://console.volcengine.com/speech/new/setting/activate?projectName=default"
            >
              剩余字数 <ExportOutlined />
            </a>
          )}
          <a
            target="_blank"
            rel="noreferrer"
            href={
              voice
                ? "https://console.volcengine.com/finance/account-overview"
                : "https://platform.deepseek.com/usage"
            }
          >
            {voice ? "费用中心" : "账户详情"} <ExportOutlined />
          </a>
        </div>
      </div>
    </section>
  );
}
