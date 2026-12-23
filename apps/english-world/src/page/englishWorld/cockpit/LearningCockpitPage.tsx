import { useEffect, useState } from "react";
import { Button } from "antd";
import {
  ArrowRightOutlined,
  BarChartOutlined,
  ClockCircleOutlined,
  CustomerServiceOutlined,
  ReloadOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { Link } from "react-router-dom";
import request from "@font/api";
import {
  LearningSetupDrawer,
  MAX_LEARNING_WORDS,
  type LearningWordScope,
} from "../learning/setup/LearningSetupDrawer";
import { dailyCoachSummary, memoryMapOverview } from "../server/learning";
import type { DailyCoachSummary, MemoryMapOverview } from "../types/learning";
import { getLevelLabel } from "../utils/wordLabels";
import { LearningSnapshot } from "./LearningSnapshot";
import "./LearningCockpit.css";

const libraryPath = "/englishWorld/words";

function reviewPlan(summary: DailyCoachSummary) {
  const action = summary.suggestedActions.find((item) => item.type !== "context");
  const ids = action?.wordIds?.length
    ? action.wordIds
    : summary.weakWords.map((word) => word.id);
  const wordIds = [...new Set(ids)].slice(0, MAX_LEARNING_WORDS);
  const contextIds = summary.suggestedActions.find((item) => item.type === "context")?.wordIds;
  const contextWords = summary.weakWords
    .filter((word) => !contextIds?.length || contextIds.includes(word.id))
    .map(({ word }) => word)
    .slice(0, 8);
  const contextPath = contextWords.length
    ? `/englishWorld/context-lab?source=cockpit&words=${encodeURIComponent(contextWords.join(","))}`
    : "/englishWorld/context-lab";
  return { action, wordIds, contextPath };
}

function TodayReview({ summary }: { summary: DailyCoachSummary }) {
  const [scope, setScope] = useState<LearningWordScope | null>(null);
  const { action, wordIds, contextPath } = reviewPlan(summary);
  const hasWords = summary.totalWords > 0;
  const hasReview = hasWords && wordIds.length > 0;

  return (
    <section className="ew-today-panel ew-today-review" aria-label="今日复习">
      <div className="ew-today-plan">
        {hasReview ? (
          <>
            <div className="ew-today-time">
              <span>听写与记忆</span>
              {action && action.estimatedMinutes > 0 && (
                <span><ClockCircleOutlined aria-hidden />约 {action.estimatedMinutes} 分钟</span>
              )}
            </div>
            <h2>复习 <strong>{wordIds.length}</strong> 个词</h2>
            <p>{action?.description || "可以选择听写，也可以组合多种记忆方式。"}</p>
            <div className="ew-today-actions">
              <Button
                type="primary"
                icon={<CustomerServiceOutlined aria-hidden />}
                onClick={() => setScope({
                  kind: "daily",
                  wordIds,
                  count: wordIds.length,
                  masteryFilterLabel: action?.title || "薄弱词",
                })}
              >
                开始记忆
              </Button>
              <Link to={libraryPath}>自己选词<ArrowRightOutlined aria-hidden /></Link>
            </div>
          </>
        ) : (
          <>
            <h2>{hasWords ? "今天想练哪些词？" : "从第一个单词开始"}</h2>
            <p>{hasWords
              ? "暂无推荐复习的词条。去词库勾选单词，开始听写或其他练习。"
              : "在词库添加单词，之后就能用它们练习听写。"}</p>
            <div className="ew-today-actions">
              <Link className="ew-today-primary" to={libraryPath}>
                {hasWords ? "去词库选词" : "打开词库"}<ArrowRightOutlined aria-hidden />
              </Link>
              {!hasWords && <Link to="/englishWorld/bulk-import">批量导入</Link>}
            </div>
          </>
        )}
      </div>
      {summary.weakWords.length > 0 && (
        <div className="ew-today-words">
          <div className="ew-today-heading">
            <h2>今日薄弱词</h2>
            <Link to={contextPath}>语境练习<ArrowRightOutlined aria-hidden /></Link>
          </div>
          <ul>
            {summary.weakWords.map((word) => (
              <li key={word.id}>
                <Link
                  aria-label={`在词库中查询 ${word.word}`}
                  to={`${libraryPath}?${new URLSearchParams({ englishWord: word.word })}`}
                >
                  <strong lang="en">{word.word}</strong>
                  <span className="ew-today-meaning">{word.meaning}</span>
                  <span>{getLevelLabel(word.level).label}</span>
                  <RightOutlined aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {scope && <LearningSetupDrawer open scope={scope} onClose={() => setScope(null)} />}
    </section>
  );
}

export function LearningCockpitPage() {
  const [summary, setSummary] = useState<DailyCoachSummary | null>();
  const [memory, setMemory] = useState<MemoryMapOverview | null>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    void request(dailyCoachSummary({
      days: 7,
      timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
    }))
      .then((data) => { if (mounted) setSummary(data); })
      .catch(() => { if (mounted) setSummary(null); });
    void request(memoryMapOverview({ days: 7 }))
      .then((data) => { if (mounted) setMemory(data); })
      .catch(() => { if (mounted) setMemory(null); });
    return () => { mounted = false; };
  }, [attempt]);

  return (
    <div className="ew-today">
      <header className="ew-today-heading">
        <h1>今日学习</h1>
        <Link to="/englishWorld/stats"><BarChartOutlined aria-hidden />数据统计</Link>
      </header>
      {summary === undefined ? (
        <div className="ew-today-panel ew-today-notice" role="status">正在读取学习记录…</div>
      ) : summary === null ? (
        <section className="ew-today-panel ew-today-notice">
          <h2>今日任务暂不可用</h2>
          <p role="status">暂时无法加载学习数据，仍可到词库选词练习。</p>
          <div className="ew-today-actions">
            <Link className="ew-today-primary" to={libraryPath}>打开词库</Link>
            <Button
              icon={<ReloadOutlined aria-hidden />}
              onClick={() => {
                setSummary(undefined);
                setMemory(undefined);
                setAttempt((count) => count + 1);
              }}
            >
              重试
            </Button>
          </div>
        </section>
      ) : (
        <div className="ew-today-grid">
          <TodayReview summary={summary} />
          <LearningSnapshot summary={summary} memory={memory} />
        </div>
      )}
    </div>
  );
}
