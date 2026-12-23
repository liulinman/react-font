import "./aiServices.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Skeleton, Tabs } from "antd";
import {
  CustomerServiceOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SoundOutlined,
} from "@ant-design/icons";
import {
  aiFetch,
  secureKeyEntry,
  testAudio,
  type AiConfig,
  type AiDashboard,
  type Provider,
} from "./api/aiServices";
import { AiAccount } from "./AiAccount";
import { timeLabel, voiceName } from "./aiServiceDisplay";
import { useBalance } from "./useAiBalance";
import { AiProviderEditor } from "./AiProviderEditor";
import { AiLimits, AiUsageTable } from "./AiLimits";

type Test = Provider | "doubao3";
const providers = ["deepseek", "doubao"] as const;
const tests = ["doubao3", "doubao", "deepseek"] as const;
function VoicePreview({ blob, label, volume = 1 }: { blob: Blob; label: string; volume?: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    const url = URL.createObjectURL(blob);
    audio.volume = volume;
    audio.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob, volume]);
  return (
    <div>
      <span>{label}</span>
      <audio ref={ref} aria-label={`${label}试听`} controls />
    </div>
  );
}

function TestRow({
  type,
  config,
  testing,
  onTest,
}: {
  type: Test;
  config: AiConfig;
  testing: Test | null;
  onTest: (test: Test) => Promise<Blob[]>;
}) {
  const ielts = type === "doubao3";
  const regular = type === "doubao";
  const meta = ielts
    ? {
        icon: <CustomerServiceOutlined />,
        title: "雅思听力",
        model: "豆包 3.0",
        detail: "英式英语 · Tobias 男声 / Stokie 女声",
        action: "测试雅思双音色",
      }
    : regular
      ? {
          icon: <SoundOutlined />,
          title: "常规语音",
          model: config.resourceId,
          detail: `单词与场景 · ${[config.speaker, config.secondSpeaker].filter(Boolean).map(voiceName).join(" / ") || "未选择音色"}`,
          action: "测试常规音色",
        }
      : {
          icon: <FileTextOutlined />,
          title: "文本生成",
          model: config.model,
          detail: "DeepSeek · 出题、校验与解析",
          action: "测试连接",
        };
  const [clips, setClips] = useState<Blob[]>([]);
  const [error, setError] = useState("");
  const running = testing === type;
  const status = error
    ? "failed"
    : ielts
      ? config.ieltsTestStatus
      : config.testStatus || config.status;
  const testedAt = ielts ? config.ieltsTestedAt : config.testedAt;
  const lastMessage = ielts ? config.ieltsTestMessage : config.testMessage;
  const state = running ? "testing" : !config.configured ? "unconfigured" : status || "untested";
  const label =
    (
      {
        ready: "可用",
        failed: "测试失败",
        unconfigured: "请先配置密钥",
        disabled: "已停用",
        untested: "待测试",
        testing: "测试中…",
      } as Record<string, string>
    )[state] || "待测试";
  async function test() {
    setError("");
    setClips([]);
    try {
      const result = await onTest(type);
      setClips(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "测试失败，请重试");
    }
  }
  const message = error || lastMessage;
  return (
    <section className="ai-check" aria-label={meta.title}>
      <div className="ai-check-row">
        <span className="ai-check-icon">{meta.icon}</span>
        <div className="ai-check-text">
          <h3>
            {meta.title}
            <span>{meta.model}</span>
          </h3>
          <p>{meta.detail}</p>
        </div>
        <div className="ai-check-status" aria-live="polite">
          <span className={`ai-status ${state}`}>{label}</span>
          {testedAt && !running && !error && <time dateTime={testedAt}>{timeLabel(testedAt)}</time>}
        </div>
        <Button
          icon={type === "deepseek" ? undefined : <PlayCircleOutlined />}
          loading={running}
          disabled={!!testing || !config.configured}
          onClick={() => void test()}
        >
          {meta.action}
        </Button>
      </div>
      {!running && config.configured && (message || clips.length > 0) && (
        <div className="ai-check-result">
          {message && (
            <p
              className={state === "failed" ? "ai-failure" : ""}
              role={state === "failed" ? "alert" : "status"}
            >
              {message}
            </p>
          )}
          {clips.length > 0 && (
            <>
              {ielts && <p>请核对男声中的 12 May、9 am 和女声中的 £35 是否读全。</p>}
              <div className="ai-voice-previews">
                <VoicePreview
                  label={ielts ? "Tobias 男声" : "主音色"}
                  blob={clips[0]}
                  volume={ielts ? 0.42 : 1}
                />
                {clips[1] && (
                  <VoicePreview label={ielts ? "Stokie 女声" : "第二音色"} blob={clips[1]} />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function AiServicesPanel() {
  const [data, setData] = useState<AiDashboard>();
  const [revision, refreshBalances] = useState(0);
  const [editor, setEditor] = useState<Provider>();
  const [busy, setBusy] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  const [testing, setTesting] = useState<Test | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const deepseek = useBalance("deepseek", revision);
  const doubao = useBalance("doubao", revision);
  const locked = busy || !!testing;
  const load = useCallback(async () => {
    const result = await aiFetch<AiDashboard>("");
    setData(result);
  }, []);
  const run = useCallback(
    async (action?: () => Promise<void>, message = "") => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        await action?.();
        await load();
        setNotice(message);
      } catch (e) {
        setError(e instanceof Error ? e.message : "请求失败，请重试");
      } finally {
        setBusy(false);
      }
    },
    [load],
  );
  useEffect(() => {
    let active = true;
    void aiFetch<AiDashboard>("")
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "请求失败，请重试");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const test = async (type: Test) => {
    setTesting(type);
    setNotice("");
    setError("");
    try {
      const result = await aiFetch<{
        ok: boolean;
        message: string;
        audioId?: string;
        secondAudioId?: string;
      }>(`/${type}/test`, "POST");
      await load();
      if (!result.ok) throw new Error(result.message);
      if (type === "deepseek") return [];
      if (!result.audioId || (type === "doubao3" && !result.secondAudioId))
        throw new Error("试听音频不完整，请重新测试");
      return await Promise.all([
        testAudio(result.audioId),
        ...(result.secondAudioId ? [testAudio(result.secondAudioId)] : []),
      ]);
    } finally {
      setTesting(null);
    }
  };
  const saved = async () => {
    await load();
    setEditor(undefined);
    setError("");
    setNotice("配置已更新。");
    refreshBalances((r) => r + 1);
  };
  return (
    <div className="ai-services-page" ref={container}>
      {!secureKeyEntry() && (
        <Alert
          type="warning"
          message="当前为不安全地址，禁止输入密钥。请使用 HTTPS 或本机管理入口。"
          showIcon
        />
      )}
      <Tabs
        activeKey={tab}
        onChange={(key) => {
          container.current?.querySelectorAll("audio").forEach((audio) => {
            if (!audio.paused) audio.pause();
          });
          setTab(key);
          setNotice("");
        }}
        tabBarExtraContent={
          <Button
            icon={<ReloadOutlined />}
            loading={busy}
            disabled={!!testing}
            onClick={() => {
              refreshBalances((r) => r + 1);
              void run();
            }}
          >
            刷新数据
          </Button>
        }
        items={[
          { key: "overview", label: "服务概览" },
          { key: "limits", label: "使用限制" },
          { key: "usage", label: "今日用量" },
        ].map((item) => ({
          ...item,
          children: (
            <>
              {tab === item.key && error && <Alert type="error" message={error} showIcon />}
              {tab === item.key && notice && (
                <Alert type="success" message={notice} showIcon closable />
              )}
              {!data && busy && <Skeleton active />}
              {data && item.key === "overview" && (
                <>
                  <div className="ai-grid">
                    {providers.map((provider) => (
                      <AiAccount
                        key={provider}
                        config={data[provider]}
                        busy={locked}
                        balance={provider === "doubao" ? doubao : deepseek}
                        edit={() => {
                          setNotice("");
                          setEditor(provider);
                        }}
                      />
                    ))}
                  </div>
                  <section className="ai-checks ai-card">
                    <header>
                      <h2>连接与试听</h2>
                      <p>使用已保存的密钥，测试会消耗服务用量。</p>
                    </header>
                    {tests.map((type) => {
                      const config = type === "deepseek" ? data.deepseek : data.doubao;
                      return (
                        <TestRow
                          key={type + config.version}
                          type={type}
                          config={config}
                          testing={testing}
                          onTest={test}
                        />
                      );
                    })}
                  </section>
                </>
              )}
              {data && item.key === "limits" && <AiLimits data={data} busy={locked} onSave={run} />}
              {data && item.key === "usage" && <AiUsageTable data={data} />}
            </>
          ),
        }))}
      />
      {data && editor && (
        <AiProviderEditor
          initial={data[editor]}
          cancel={() => setEditor(undefined)}
          saved={saved}
        />
      )}
    </div>
  );
}
